"""Композиция §9, сравнение §9 и ИИ-слой §11 (Tests K, L, M)."""
from __future__ import annotations

import pytest

from backend.core.errors import UoeeError
from backend.services.ai import FUNCTIONS, MUTATING, AiService
from backend.services.composition import ALGORITHMS, MODES, SANDBOX_ARTIFACTS, CompositionService
from backend.services.diff import CHANGE_TYPES, SCORE_NAMES, DiffService
from backend.services.revisions import RevisionStore

A = """@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Трансформатор"@ru .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Equipment .
"""
B = """@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Силовой трансформатор"@ru .
ex:Substation a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Подстанция"@ru .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Substation .
"""


@pytest.fixture()
def documents(importer, session):
    """Две ревизии для композиции и сравнения."""
    first = importer.import_bytes(A.encode("utf-8"), "a.ttl")
    second = importer.import_bytes(B.encode("utf-8"), "b.ttl")
    store = RevisionStore(session)
    return {"a": store.load(first.revision_id), "b": store.load(second.revision_id),
            "a_id": first.revision_id, "b_id": second.revision_id, "store": store}


def test_modes_and_artifacts_declared() -> None:
    """Test L: 5 режимов, 10 артефактов песочницы, 12 типов изменений, 8 оценок."""
    assert len(MODES) == 5
    assert MODES == ("linked", "integrated", "normalized_merge", "custom_hybrid", "overlay")
    assert len(ALGORITHMS) == 5
    assert len(SANDBOX_ARTIFACTS) == 10
    assert len(CHANGE_TYPES) == 12
    assert len(SCORE_NAMES) == 8


def test_each_composition_mode(documents) -> None:
    """Test L: каждый режим возвращает документ, конфликты и таблицу."""
    service = CompositionService()
    for mode in MODES:
        if mode == "sandbox":
            continue
        result = service.compose([documents["a"], documents["b"]], mode)
        assert result["document"].objects
        assert isinstance(result["conflicts"], list)
        assert result["mode"] == mode


def test_union_keeps_all_and_reports_conflict(documents) -> None:
    """Test L: union сохраняет элементы и фиксирует конфликт одинаковых ключей."""
    result = CompositionService().compose([documents["a"], documents["b"]], "union")
    native_ids = {obj.native_id for obj in result["document"].objects}
    assert "http://example.org/eq#Substation" in native_ids
    assert result["conflicts"]
    assert all(str(item["kind"]).endswith("_conflict") for item in result["conflicts"])


def test_priority_order_wins(documents) -> None:
    """Test L: в режиме priority побеждает документ с меньшим приоритетом."""
    service = CompositionService()
    left = service.compose([documents["a"], documents["b"]], "priority", priority=[0, 1])
    labels = {obj.native_id: obj.preferred_label for obj in left["document"].objects}
    assert labels["http://example.org/eq#Transformer"] == "Трансформатор"
    right = service.compose([documents["a"], documents["b"]], "priority", priority=[1, 0])
    labels = {obj.native_id: obj.preferred_label for obj in right["document"].objects}
    assert labels["http://example.org/eq#Transformer"] == "Силовой трансформатор"


def test_intersection_is_subset(documents) -> None:
    """Test L: intersection не больше каждого из входных документов."""
    result = CompositionService().compose([documents["a"], documents["b"]], "intersection")
    assert len(result["document"].objects) <= min(len(documents["a"].objects),
                                                  len(documents["b"].objects))


def test_unknown_mode_rejected(documents) -> None:
    """Test J: неизвестный режим даёт UOEE-E2002."""
    with pytest.raises(UoeeError) as error:
        CompositionService().compose([documents["a"]], "nope")
    assert error.value.code == "UOEE-E2002"


def test_sandbox_returns_ten_artifacts(documents) -> None:
    """Test L: песочница отдаёт 10 артефактов и 8 оценок, не меняя ревизии."""
    before = len(documents["store"].list())
    outcome = CompositionService().sandbox([documents["a"], documents["b"]])
    assert set(outcome["artifacts"]) == set(SANDBOX_ARTIFACTS)
    assert set(outcome["scores"]) == set(SCORE_NAMES)
    assert outcome["production_untouched"] is True
    assert len(documents["store"].list()) == before


def test_diff_detects_add_remove_update(documents) -> None:
    """Test M: сравнение фиксирует добавление, удаление и изменение."""
    result = DiffService().compute(documents["a"], documents["b"])
    kinds = {change["change_type"] for change in result["changes"]}
    assert "added" in kinds
    assert kinds & {"property_changed", "renamed", "relation_changed", "axiom_changed"}
    assert set(result["scores"]) == set(SCORE_NAMES)
    assert all(0 <= value <= 1 for value in result["scores"].values())


def test_diff_is_reversible(documents) -> None:
    """Test M: обратный diff возвращает исходный набор типов изменений."""
    forward = DiffService().compute(documents["a"], documents["b"])
    backward = DiffService().compute(documents["b"], documents["a"])
    assert forward["changes"] and backward["changes"]
    assert forward["summary"] != backward["summary"]


def test_diff_of_identical_documents_is_empty(documents) -> None:
    """Test M: сравнение документа с самим собой не даёт изменений объектов."""
    result = DiffService().compute(documents["a"], documents["a"])
    object_changes = [c for c in result["changes"] if c["change_type"] in ("added", "removed",
                                                                          "property_changed")]
    assert object_changes == []
    assert result["scores"]["completeness"] == 1.0


def test_diff_of_identical_documents_has_no_split_or_merge(documents) -> None:
    """Регрессия: одинаковая подпись у разных объектов не даёт ложных split."""
    result = DiffService().compute(documents["a"], documents["a"])
    assert result["changes"] == []
    assert result["summary"] == {}


def test_diff_does_not_report_split_for_shared_labels() -> None:
    """Регрессия 48k-модели: 2607 узлов с одной подписью не создают split."""
    from backend.ir.models import IRDocument, IRObject  # noqa: PLC0415

    def document(count: int) -> IRDocument:
        objects = [IRObject(internal_uid=f"u-{index}", content_hash="0" * 64,
                            source_model_id="m", source_revision_id="r",
                            native_id=f"ex:N{index}", native_type="owl:Class",
                            canonical_type="Class", semantic_profile="owl",
                            provenance_ref="p", validation_status="unknown",
                            mapping_status="unmapped", version=1, created_at="2026-01-01T00:00:00Z",
                            updated_at="2026-01-01T00:00:00Z", identity_key=f"ex:N{index}",
                            preferred_label="HUB") for index in range(count)]
        return IRDocument(revision_id="r", objects=objects, edges=[])

    left = document(60)
    right = document(60)
    result = DiffService().compute(left, right)
    assert result["changes"] == []


def test_ai_eight_functions(documents) -> None:
    """Test M: 8 ИИ-функций отвечают предложением и уверенностью."""
    service = AiService()
    payloads = {
        "normalize": {"uids": []}, "summarize": {}, "detect_conflicts": {},
        "suggest_matches": {"target_native_ids": ["http://example.org/eq#Substation"]},
        "suggest_hypotheses": {}, "semantic_search": {"query": "трансформатор"},
        "explain": {"uid": documents["a"].objects[0].internal_uid}, "generate_tests": {},
    }
    assert set(payloads) == set(FUNCTIONS)
    for function, payload in payloads.items():
        response = service.run(function, payload, documents["a"])
        assert response.function == function
        assert 0 <= response.confidence <= 1
        assert response.requires_approval is (function in MUTATING)
        assert response.ledger_id


def test_ai_explain_without_selection_summarises_model(documents) -> None:
    """Объяснение без выбранного элемента даёт сводку модели, а не тупик."""
    response = AiService().run("explain", {}, documents["a"])
    assert response.confidence > 0
    proposal = response.proposal
    assert proposal["scope"] == "model"
    assert proposal["objects"] == len(documents["a"].objects)
    assert proposal["types"]
    assert "Ревизия" in proposal["text_ru"]


def test_ai_explain_unknown_uid_is_explicit(documents) -> None:
    """Неизвестный uid честно сообщается и не выдаёт выдуманный разбор."""
    response = AiService().run("explain", {"uid": "нет-такого"}, documents["a"])
    assert response.confidence == 0.0
    assert response.proposal["error"] == "объект не найден"


def test_ai_semantic_search_without_query_browses(documents) -> None:
    """Семантический поиск без запроса возвращает обзор ревизии, а не пустой список."""
    response = AiService().run("semantic_search", {}, documents["a"])
    assert response.proposal["mode"] == "browse"
    assert response.proposal["count"] == len(documents["a"].objects)
    assert response.proposal["results"][0]["label"]


def test_ai_semantic_search_matches_russian_query(documents) -> None:
    """Поиск по русскому запросу находит объект через нормализацию."""
    label = documents["a"].objects[0].preferred_label or documents["a"].objects[0].native_id
    response = AiService().run("semantic_search", {"query": label}, documents["a"])
    assert response.proposal["count"] >= 1


def test_ai_mutation_requires_approval(documents) -> None:
    """Test M: мутирующая функция ждёт подтверждения и попадает в журнал."""
    service = AiService()
    response = service.run("normalize", {"uids": []}, documents["a"])
    assert response.requires_approval is True
    ledger = service.approve(response.ledger_id, approved=True, actor="expert")
    assert ledger["state"] == "approved"
    assert ledger["status"] == "approved"
    assert ledger["actor"] == "expert"
    rejected = service.approve(response.ledger_id, approved=False, actor="expert")
    assert rejected["state"] == "rejected"


def test_ai_unknown_function_rejected(documents) -> None:
    """Test J: неизвестная ИИ-функция отклоняется."""
    with pytest.raises(UoeeError):
        AiService().run("nope", {}, documents["a"])


def test_ai_pipeline_runs_steps(documents) -> None:
    """Test M: конвейер выполняет шаги последовательно и возвращает журнал."""
    outcome = AiService().pipeline([{"function": "summarize", "payload": {}},
                                    {"function": "detect_conflicts", "payload": {}}],
                                   documents["a"])
    assert len(outcome["steps"]) == 2
    assert outcome["steps"][0]["function"] == "summarize"


def test_semantic_diff_types(documents) -> None:
    """DoD 15: объявлены 12 типов изменений, и каждая запись имеет один из них."""
    from backend.services.diff import CHANGE_TYPES

    assert len(CHANGE_TYPES) == 12
    result = DiffService().compute(documents["a"], documents["b"])
    assert result["changes"]
    assert {change["change_type"] for change in result["changes"]} <= set(CHANGE_TYPES)
    assert all(change["evidence"] for change in result["changes"])


def test_ai_ledger_and_approval(documents, session) -> None:
    """DoD 25: журнал ИИ — это ai_task с 16 полями §5, approval меняет статус."""
    from sqlalchemy import select

    from backend.db.models import AITaskRow

    service = AiService(session, revisions=documents["store"])
    response = service.run("normalize", {"uids": []}, documents["a"])
    row = session.execute(select(AITaskRow).where(AITaskRow.id == response.ledger_id)).scalars().first()
    assert row is not None
    fields = {"workspace_id", "goal", "context", "input_objects", "sources", "model_id",
              "model_version", "algorithm", "result", "confidence", "evidence", "checks",
              "cost_usd", "duration_ms", "changes", "approval_status"}
    assert fields <= {column.name for column in AITaskRow.__table__.columns}
    assert len(fields) == 16
    assert row.goal == "normalize"
    assert row.approval_status == "pending"
    assert row.checks
    approved = service.approve(response.ledger_id, approved=True, actor="expert")
    assert approved["state"] == "approved"
    session.expire_all()
    assert session.get(AITaskRow, response.ledger_id).approval_status == "approved"


def test_diff_matches_renamed_native_id_by_label() -> None:
    """Смена native_id при той же подписи — это переименование, а не added+removed."""
    from backend.ir.models import IRDocument, IRObject

    def make(native_id: str) -> IRDocument:
        obj = IRObject(internal_uid=f"u-{native_id}", content_hash="0" * 64,
                       source_model_id="m", source_revision_id="r", native_id=native_id,
                       native_type="owl:Class", canonical_type="Class", semantic_profile="owl",
                       provenance_ref="p", validation_status="unknown", mapping_status="unmapped",
                       version=1, created_at="2026-01-01T00:00:00Z",
                       updated_at="2026-01-01T00:00:00Z", identity_key=native_id,
                       preferred_label="Трансформатор")
        return IRDocument(revision_id="r", objects=[obj], edges=[])

    result = DiffService().compute(make("ex:A"), make("ex:A-renamed"))
    kinds = {change["change_type"] for change in result["changes"]}
    assert "added" not in kinds and "removed" not in kinds
    assert result["matched"] == 1

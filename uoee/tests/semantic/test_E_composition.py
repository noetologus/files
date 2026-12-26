"""Испытание E §21.2: сопоставление, композиция, ветки, diff и валидация результата.

Проверяется: кандидаты с типами соответствий; лексика не объявляется эквивалентностью;
конфликты видны; изоляция пространств имён; ветка не меняет основную линию; diff
показывает изменения; собранная версия проверяется валидацией.
"""
from __future__ import annotations

import io

from backend.services.composition import CompositionService
from backend.services.diff import DiffService
from backend.services.matching import MAPPING_TYPE_BY_TIER
from backend.services.revisions import RevisionStore
from backend.services.validation import ValidationService
from backend.graphindex.index import GraphIndex
from tests.semantic.support import export, passport_payload, upload, validate

SOURCE = """@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Трансформатор"@ru .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Equipment .
"""

TARGET = """@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Силовой трансформатор"@ru .
ex:Substation a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Подстанция"@ru .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Substation .
"""

FOREIGN = """@prefix grid: <http://foreign.example.net/grid#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
grid:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
grid:Transformer a owl:Class ; rdfs:subClassOf grid:Equipment ; rdfs:label "Трансформатор"@ru .
"""


def _import(client, name: str, text: str) -> dict:
    """Импорт текстовой онтологии через API."""
    return client.post("/api/v1/imports", files={
        "file": (name, io.BytesIO(text.encode("utf-8")), "text/turtle")}).json()


def _elements(client, revision_id: str, **params) -> list[dict]:
    """Все элементы страницы."""
    return client.get(f"/api/v1/revisions/{revision_id}/elements", params=params).json()["elements"]


def test_candidates_have_tiers_types_and_evidence(client) -> None:
    """E: каскад отдаёт кандидатов с типом соответствия и доказательством."""
    source = _import(client, "a.ttl", SOURCE)
    target = _import(client, "b.ttl", TARGET)
    report = client.post("/api/v1/matching/run", json={
        "source_revision_id": source["revision_id"],
        "target_revision_id": target["revision_id"]}).json()
    candidates = report["candidates"]
    assert candidates, "каскад обязан предложить кандидатов"
    for candidate in candidates:
        assert candidate["tier"] in MAPPING_TYPE_BY_TIER
        assert candidate["mapping_type"] == MAPPING_TYPE_BY_TIER[candidate["tier"]]
        assert candidate["evidence"], "кандидат без доказательства бесполезен"
        assert candidate["mapping_id"], "кандидат обязан сохраниться как Mapping"
    assert report["scores"]["matched"] == len(candidates)
    assert report["unmatched_target"], "новая подстанция не должна ни с чем слипнуться"


def test_lexical_similarity_is_not_equivalence(client) -> None:
    """E (негатив): совпадение подписи не даёт эквивалентности."""
    source = _import(client, "a.ttl", SOURCE)
    target = _import(client, "b.ttl", TARGET)
    report = client.post("/api/v1/matching/run", json={
        "source_revision_id": source["revision_id"],
        "target_revision_id": target["revision_id"]}).json()
    renamed = [item for item in report["candidates"]
               if "Силовой" in " ".join(item["evidence"]) or item["tier"] in {"S3", "S4", "S7"}]
    assert renamed, "переименованный класс обязан попасть в кандидаты"
    for candidate in renamed:
        assert candidate["mapping_type"] != "Equivalent", (
            "лексическая близость не подтверждает эквивалентность", candidate)
    same_iri = [item for item in report["candidates"] if item["tier"] in {"S1", "S2"}]
    assert same_iri, "совпавший идентификатор обязан найтись"
    assert {item["mapping_type"] for item in same_iri} <= {"Equivalent", "ExactMapping"}


def test_conflicts_and_decisions_are_recorded(client) -> None:
    """E: конфликт виден, решение по нему сохраняется в Mapping."""
    source = _import(client, "a.ttl", SOURCE)
    target = _import(client, "b.ttl", TARGET)
    report = client.post("/api/v1/matching/run", json={
        "source_revision_id": source["revision_id"],
        "target_revision_id": target["revision_id"]}).json()
    assert report["conflicts"], "разные диапазоны partOf обязаны дать конфликт"
    conflict = report["conflicts"][0]
    assert conflict["kind"] in {"type_mismatch", "cardinality", "datatype", "unit", "direction",
                                "provenance"}
    decided = client.post("/api/v1/matching/decide", json={
        "conflict_id": report["candidates"][0]["mapping_id"], "resolution": "manual",
        "note": "оставлено по решению агента"}).json()
    assert decided["status"] == "decided"
    stored = client.get("/api/v1/mappings").json()["mappings"]
    assert any(row["human_decision"] == "manual" for row in stored), stored[:3]


def test_namespace_isolation_in_composition(session, importer) -> None:
    """E: одинаковые локальные имена в разных пространствах имён не слипаются."""
    first = importer.import_bytes(SOURCE.encode("utf-8"), "eq.ttl")
    second = importer.import_bytes(FOREIGN.encode("utf-8"), "grid.ttl")
    store = RevisionStore(session)
    documents = [store.load(first.revision_id), store.load(second.revision_id)]
    composed = CompositionService().compose(documents, "union")
    iris = {obj.native_id for obj in composed["objects"] if obj.canonical_type == "Class"}
    assert "http://example.org/eq#Equipment" in iris
    assert "http://foreign.example.net/grid#Equipment" in iris, "чужой класс не должен исчезнуть"
    assert len([iri for iri in iris if iri.endswith("#Equipment")]) == 2, (
        "одинаковые подписи в разных пространствах имён не слипаются")


def test_composed_version_is_created_and_validated(session, importer) -> None:
    """E: интегрированная версия создаётся как ревизия и проходит валидацию."""
    first = importer.import_bytes(SOURCE.encode("utf-8"), "eq.ttl")
    second = importer.import_bytes(TARGET.encode("utf-8"), "b.ttl")
    store = RevisionStore(session)
    documents = [store.load(first.revision_id), store.load(second.revision_id)]
    composed = CompositionService().compose(documents, "union")
    revision = store.create(model_id=first.model_id, objects=composed["objects"],
                            edges=composed["edges"], remap_uids=True)
    assert revision.id != first.revision_id
    loaded = store.load(revision.id)
    assert loaded.objects, "интегрированная версия не может быть пустой"
    report = ValidationService(store).run_document(loaded, level="all")
    assert report.status in {"valid", "warning"}
    assert set(report.badges) == {"structural", "logical_open_world", "constraint_closed_world", "data"}


def test_branch_does_not_change_main_line(client) -> None:
    """E: правка в ветке не затрагивает основную линию."""
    source = _import(client, "a.ttl", SOURCE)
    revision_id = source["revision_id"]
    uid = _elements(client, revision_id, limit=1)[0]["uid"]
    branch = client.post(f"/api/v1/revisions/{revision_id}/branch",
                         json={"branch": "experiment", "label": "опыт"}).json()
    assert branch["branch"] == "experiment"
    patched = client.patch(f"/api/v1/revisions/{revision_id}/elements/{uid}",
                           json={"preferred_label": "Опытное имя", "branch": "experiment"}).json()
    assert patched["revision_id"] != revision_id
    main_uid_label = passport_payload(client, uid).get("value") or passport_payload(client, uid).get("iri")
    assert main_uid_label != "Опытное имя", "основная линия не должна меняться"
    branches = client.get(f"/api/v1/models/{source['model_id']}/branches").json()["branches"]
    names = {item["branch"] for item in branches}
    assert {"main", "experiment"} <= names


def test_diff_shows_changes_and_validation_runs(client) -> None:
    """E: diff между версиями виден, экспорт собранной версии доступен."""
    source = _import(client, "a.ttl", SOURCE)
    target = _import(client, "b.ttl", TARGET)
    diff = client.post("/api/v1/diff", json={
        "source_revision_id": source["revision_id"],
        "target_revision_id": target["revision_id"]}).json()
    assert diff["changes"], "между версиями обязаны быть изменения"
    assert {change["change_type"] for change in diff["changes"]} & {"added", "removed", "modified",
                                                                    "added_label", "removed_label"}
    report = validate(client, target["revision_id"], level="all")
    assert report["status"] in {"valid", "warning"}
    exported = export(client, target["revision_id"], "rdf.turtle")
    assert "Substation" in exported["content"]

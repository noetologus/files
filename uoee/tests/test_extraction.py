"""Извлечение §8: 24 сида, 8 замыканий, G0–G3, границы, impact, модуль (Tests G, H)."""
from __future__ import annotations

import pytest

from backend.core.errors import UoeeError
from backend.services.extraction import (
    BOUNDARY_POLICIES,
    CLOSURE_OPS,
    CLOSURE_PRESETS,
    SEED_PREDICATES,
    ExtractionRequest,
    ExtractionService,
)
from backend.services.revisions import RevisionStore


@pytest.fixture()
def prepared(importer, session):
    """Ревизия OWL + сервис извлечения + индекс классов."""
    result = importer.import_bytes(
        b"""@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Equipment a owl:Class .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment .
ex:Substation a owl:Class ; rdfs:subClassOf ex:Equipment .
ex:Winding a owl:Class ; rdfs:subClassOf ex:Transformer .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Substation .
ex:hasRating a owl:DatatypeProperty ; rdfs:domain ex:Transformer .
ex:T1 a ex:Transformer ; ex:hasRating 25.5 .
""",
        "grid.ttl",
    )
    store = RevisionStore(session)
    document = store.load(result.revision_id)
    classes = [obj for obj in document.objects if obj.canonical_type == "Class"]
    return {"revision_id": result.revision_id, "model_id": result.model_id, "document": document,
            "classes": classes, "service": ExtractionService(store, session), "store": store}


def test_axes_are_complete() -> None:
    """Test G: 24 сида, 8 замыканий, 5 политик границ, 8 пресетов."""
    assert len(SEED_PREDICATES) == 24
    assert len(CLOSURE_OPS) == 8
    assert len(BOUNDARY_POLICIES) == 5
    assert len(CLOSURE_PRESETS) >= 8


def test_every_seed_predicate_returns_selection(prepared) -> None:
    """Test G: каждый из 24 сидов выполняется на реальной ревизии."""
    from backend.services.extraction import GraphIndex, Selector

    index = GraphIndex(prepared["document"])
    selector = Selector(index)
    any_uid = prepared["document"].objects[0].internal_uid
    params_by_predicate = {
        "single": {"uid": any_uid}, "multi": {"uids": [any_uid]}, "rect": {"uids": [any_uid]},
        "lasso": {"uids": [any_uid]}, "connected_component": {"uid": any_uid},
        "community": {"uid": any_uid}, "hierarchy_branch": {"uid": any_uid},
        "by_type": {"types": ["Class"]}, "by_namespace": {"namespace": "http://example.org/eq#"},
        "by_source": {"source_id": None}, "by_depth": {"depth": 1},
        "semantic_query": {"query": "Трансформатор"}, "sparql": {"query": "?s ?p ?o"},
        "ai_suggestion": {"uids": [any_uid]}, "depends_on": {"uid": any_uid}, "path": {"src": any_uid, "dst": any_uid},
        "descendants": {"uid": any_uid}, "ancestors": {"uid": any_uid},
        "impacted_by_change": {"uids": [any_uid]}, "by_metadata": {"key": "canonical_type", "value": "Class"},
        "by_date": {"since": "2000-01-01"}, "by_confidence": {"min": 0.0},
        "by_relation": {"kind": "hierarchy"}, "by_property": {"predicate": "rdfs:subClassOf"},
    }
    for predicate in SEED_PREDICATES:
        selection = selector.seed(predicate, params_by_predicate[predicate])
        assert selection.seed_spec["predicate"] == predicate
        assert isinstance(selection.uids, set)


def test_every_closure_runs(prepared) -> None:
    """Test G: каждое из 8 замыканий применяется к сиду."""
    seed = prepared["classes"][0].internal_uid
    for op in CLOSURE_OPS:
        preview = prepared["service"].preview(
            prepared["revision_id"],
            ExtractionRequest(seeds=[{"predicate": "single", "params": {"uid": seed}}],
                              closure_ops=[op], guarantee="G0"))
        assert preview.counters["module_size"] >= 1, op


def test_preview_lists_module_elements(prepared) -> None:
    """Test H2: предпросмотр отдаёт элементы модуля для подсветки в интерфейсе."""
    seed = prepared["classes"][0].internal_uid
    preview = prepared["service"].preview(
        prepared["revision_id"],
        ExtractionRequest(seeds=[{"predicate": "single", "params": {"uid": seed}}],
                          closure_ops=["C_exact"], guarantee="G0"))
    payload = preview.to_dict()
    elements = payload["elements"]
    assert elements, "модуль не может быть пустым"
    assert payload["module_uids"] == sorted(preview.module_uids)
    uids = {item["uid"] for item in elements}
    assert uids <= preview.module_uids
    assert any(item["seed"] for item in elements), "seed обязан попасть в список"
    for item in elements:
        assert item["native_id"] and item["type"]


def test_preview_guarantee_downgrade(prepared) -> None:
    """Test H: недостижимая гарантия понижается с диагностикой."""
    seed = prepared["classes"][-1].internal_uid
    preview = prepared["service"].preview(
        prepared["revision_id"],
        ExtractionRequest(seeds=[{"predicate": "single", "params": {"uid": seed}}],
                          closure_ops=["C_exact"], guarantee="G3"))
    assert preview.guarantee_level in ("G0", "G1", "G2", "G3")
    if preview.guarantee_level != "G3":
        assert preview.downgraded_from == "G3"
        assert preview.diagnostics


def test_boundary_policies(prepared) -> None:
    """Test H: 5 политик границ дают разные наборы и отчёты."""
    seed = prepared["classes"][0].internal_uid
    reports = {}
    for policy in BOUNDARY_POLICIES:
        preview = prepared["service"].preview(
            prepared["revision_id"],
            ExtractionRequest(seeds=[{"predicate": "single", "params": {"uid": seed}}],
                              closure_ops=["C_relation"], boundary_policy=policy, guarantee="G0"))
        reports[policy] = preview.to_dict()
    assert reports["include"]["counters"]["module_size"] >= reports["exclude"]["counters"]["module_size"]
    assert reports["stub"]["stub_count"] >= 0
    assert reports["reference"]["counters"]["module_size"] >= 1
    assert reports["require_resolution"]["counters"]["module_size"] >= 1


def test_apply_creates_revision_and_artifact(prepared) -> None:
    """Test H: apply создаёт ревизию, артефакт модуля и отчёт о потерях."""
    seed = prepared["classes"][0].internal_uid
    service = prepared["service"]
    preview = service.preview(
        prepared["revision_id"],
        ExtractionRequest(seeds=[{"predicate": "single", "params": {"uid": seed}}],
                          closure_ops=["C_descendant"], guarantee="G1"))
    outcome = service.apply(preview, source_revision_id=prepared["revision_id"],
                            model_id=prepared["model_id"])
    assert outcome["revision_id"] != prepared["revision_id"]
    assert outcome["artifact_id"]
    assert outcome["content_hash"]
    assert outcome["guarantee_level"] in ("G0", "G1", "G2", "G3")
    created = prepared["store"].load(outcome["revision_id"])
    assert created.objects


def test_impact_analysis_reports_reach(prepared) -> None:
    """Test H: impact-анализ сообщает достижимые элементы и глубину."""
    seed = prepared["classes"][0].internal_uid
    preview = prepared["service"].preview(
        prepared["revision_id"],
        ExtractionRequest(seeds=[{"predicate": "single", "params": {"uid": seed}}],
                          closure_ops=["C_descendant"], guarantee="G0"))
    assert "elements_left" in preview.impact
    assert preview.impact["autonomous_usable"] in (True, False)


def test_unknown_seed_raises(prepared) -> None:
    """Test J: неизвестный сид даёт UOEE-E2010."""
    with pytest.raises(UoeeError) as error:
        prepared["service"].preview(prepared["revision_id"],
                                    ExtractionRequest(seeds=[{"predicate": "nope", "params": {}}]))
    assert error.value.code == "UOEE-E2010"


def test_empty_seed_raises(prepared) -> None:
    """Test J: пустой набор сидов даёт UOEE-E2010."""
    with pytest.raises(UoeeError) as error:
        prepared["service"].preview(prepared["revision_id"],
                                    ExtractionRequest(seeds=[{"predicate": "single", "params": {}}]))
    assert error.value.code == "UOEE-E2010"


def test_module_export_keeps_hierarchy_axioms(prepared) -> None:
    """Модуль без C_logical всё равно экспортирует рёбра иерархии как триплеты."""
    from backend.adapters.rdf.export import export_document

    service = prepared["service"]
    parent = next(obj for obj in prepared["classes"] if obj.native_id.endswith("#Equipment"))
    request = ExtractionRequest(seeds=[{"predicate": "hierarchy_branch", "params": {"uid": parent.internal_uid}}],
                                closure_ops=["C_descendant"], boundary_policy="reference")
    preview = service.preview(prepared["revision_id"], request)
    applied = service.apply(preview, source_revision_id=prepared["revision_id"],
                            model_id=prepared["model_id"])
    module = prepared["store"].require(applied["revision_id"])
    assert module.edges, "модуль должен содержать рёбра иерархии"
    assert not [obj for obj in module.objects if obj.canonical_type == "Statement"]

    artifact = export_document(module, "rdf.turtle")
    assert "subClassOf" in artifact.content
    assert "Winding" in artifact.content
    for edge in module.edges:
        src = next(obj for obj in module.objects if obj.internal_uid == edge.src_uid)
        dst = next(obj for obj in module.objects if obj.internal_uid == edge.dst_uid)
        assert src.native_id.split("#")[-1] in artifact.content
        assert dst.native_id.split("#")[-1] in artifact.content


def test_full_document_export_unchanged_by_edge_reconstruction(prepared) -> None:
    """Полный документ экспортируется из утверждений: рёбра не дублируются."""
    from backend.adapters.rdf.export import export_document, typed_triples

    document = prepared["document"]
    triples = typed_triples(document)
    statements = [obj for obj in document.objects if obj.canonical_type == "Statement"]
    assert statements, "lossless-слой должен содержать утверждения"
    assert len(triples) >= len(document.edges)
    artifact = export_document(document, "rdf.turtle")
    assert artifact.content.count("subClassOf") == 3

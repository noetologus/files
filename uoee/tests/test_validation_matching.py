"""Валидация §10 и сопоставление §9 (Tests I, K)."""
from __future__ import annotations

import pytest

from backend.core.errors import UoeeError
from backend.services.matching import CONFLICT_KINDS, RESOLUTIONS, TIERS, MatchingService
from backend.services.revisions import RevisionStore
from backend.services.validation import LABS, LEVELS, MECHANISMS, MECHANISM_LEVELS, ValidationService

TARGET = """@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Трансформатор"@ru .
ex:Winding a owl:Class ; rdfs:subClassOf ex:Transformer ; rdfs:label "Обмотка"@ru .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Transformer .
""".encode("utf-8")


@pytest.fixture()
def pair(importer, session):
    """Две ревизии: источник (grid.ttl из conftest) и цель."""
    source = importer.import_bytes(
        """@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Трансформатор"@ru .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Transformer .
""".encode("utf-8"),
        "src.ttl")
    target = importer.import_bytes(TARGET, "dst.ttl")
    store = RevisionStore(session)
    return {"source": store.load(source.revision_id), "target": store.load(target.revision_id),
            "source_revision": source.revision_id, "target_revision": target.revision_id,
            "store": store}


def test_axes_declared() -> None:
    """Test I: 4 механизма, 12 уровней, 10 лабораторий."""
    assert len(MECHANISMS) == 4
    assert len(LEVELS) == 12
    assert len(LABS) == 10
    assert set(MECHANISM_LEVELS) == set(MECHANISMS)


def test_validation_runs_each_mechanism(pair, session) -> None:
    """Test I: каждый механизм даёт отчёт с покрытыми уровнями."""
    service = ValidationService(pair["store"])
    for mechanism in MECHANISMS:
        report = service.run(pair["source_revision"], level="L11", mechanisms=[mechanism])
        assert report.status in ("valid", "warning", "invalid")
        assert report.mechanisms == [mechanism]
        assert report.covered or report.not_covered
        assert not (set(report.covered) & set(report.not_covered))
        if mechanism != "native":
            assert report.timings_ms.get(mechanism) is not None


def test_validation_all_levels(pair) -> None:
    """Test I: полный прогон L0–L11 покрывает все уровни или объясняет пропуски."""
    report = ValidationService(pair["store"]).run(pair["source_revision"], level="L11")
    payload = report.to_dict()
    assert set(payload["by_level"]) == set(LEVELS)
    assert payload["covered"] or payload["not_covered"]
    assert not (set(payload["covered"]) & set(payload["not_covered"]))


def test_validation_detects_dangling_reference(pair, session) -> None:
    """Test I: битая ссылка в рёбрах даёт находку L3."""
    document = pair["store"].load(pair["source_revision"])
    broken = pair["store"].load(pair["source_revision"])
    if broken.edges:
        broken.edges[0].dst_uid = "missing-uid"
    report = ValidationService(None).run_document(broken, level="L4",
                                                  mechanisms=["structural"])
    assert any(finding["level"] in ("L3", "L4") for finding in report.findings)
    assert document.objects


def test_validation_security_findings() -> None:
    """Test I: опасный payload помечается уровнем L11."""
    from backend.ir.models import IRDocument, make_object, payload_class

    obj = make_object(canonical_type="Class", native_id="http://x#A", native_type="owl:Class",
                      semantic_profile="owl2.dl",
                      payload={"iri": "http://x#A", "label": "<script>alert(1)</script>"},
                      source_model_id="m", source_revision_id="r", provenance_ref="p")
    report = ValidationService(None).run_document(
        IRDocument(revision_id="r", objects=[obj], edges=[]), level="L11",
        mechanisms=["structural"])
    assert any(finding["level"] == "L11" for finding in report.findings)


def test_matching_cascade(pair) -> None:
    """Test K: каскад S1–S8 находит соответствия и считает 8 метрик."""
    result = MatchingService().run(pair["source"], pair["target"], threshold=0.7)
    assert result["candidates"]
    assert set(result["scores"]["tier_distribution"]) == set(TIERS)
    assert 0 <= result["scores"]["auto_rate"] <= 1
    for card in result["candidates"]:
        assert card["tier"] in TIERS
        assert 0 <= card["score"] <= 1
        assert "evidence" in card


def test_matching_threshold_filters(pair) -> None:
    """Test K: повышение порога уменьшает число автосоответствий."""
    low = MatchingService().run(pair["source"], pair["target"], threshold=0.5)
    high = MatchingService().run(pair["source"], pair["target"], threshold=0.99)
    assert len(low["candidates"]) >= len(high["candidates"])


def test_matching_decision_recorded(pair) -> None:
    """Test K: решение агента по конфликту записывается."""
    service = MatchingService()
    result = service.run(pair["source"], pair["target"], threshold=0.5)
    assert set(RESOLUTIONS) >= {"A", "B", "both", "manual", "split", "new"}
    assert set(CONFLICT_KINDS) >= {"type_mismatch", "datatype", "direction"}
    conflict_id = result["conflicts"][0]["id"] if result["conflicts"] else "no-conflict"
    decision = service.decide(conflict_id, "both", note="объединить")
    assert decision["resolution"] == "both"
    assert decision["conflict_id"] == conflict_id


def test_matching_unknown_resolution_rejected() -> None:
    """Test J: неизвестное решение отклоняется."""
    with pytest.raises(UoeeError):
        MatchingService().decide("x", "nonsense")

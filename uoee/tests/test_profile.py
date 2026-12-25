"""Профиль онтологии §8.7: структура, семантика, выразительность, качество."""
from __future__ import annotations

from backend.services.profile import ProfileService, profile_document
from backend.services.revisions import RevisionStore

RICH = """@prefix ex: <http://example.org/rich#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
ex:Asset a owl:Class ; rdfs:label "Актив"@ru ; rdfs:comment "Верхний класс"@ru .
ex:Unit a owl:Class ; rdfs:subClassOf ex:Asset ; rdfs:label "Агрегат"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Unit ; rdfs:label "Трансформатор"@ru .
ex:Substation a owl:Class ; rdfs:subClassOf ex:Unit ; rdfs:label "Подстанция"@ru .
ex:Transformer owl:disjointWith ex:Substation .
ex:Asset owl:equivalentClass ex:Unit .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Unit ; rdfs:range ex:Asset ;
    rdfs:label "входит в"@ru ; a owl:TransitiveProperty .
ex:hasRating a owl:DatatypeProperty ; rdfs:domain ex:Transformer ; rdfs:range xsd:decimal .
ex:T1 a ex:Transformer ; rdfs:label "Т-1"@ru .
""".encode("utf-8")

SPARSE = """@prefix ex: <http://example.org/sparse#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:A a owl:Class .
ex:B a owl:Class ; rdfs:subClassOf ex:A .
ex:C a owl:Class .
""".encode("utf-8")


def test_profile_counts_and_hierarchy(importer, session) -> None:
    """Профиль считает классы, свойства, глубину иерархии и корни."""
    result = importer.import_bytes(RICH, "rich.ttl")
    profile = ProfileService(RevisionStore(session)).build(result.revision_id).to_dict()
    counts = profile["counts"]
    assert counts["classes"] == 4
    assert counts["properties"] == 2
    assert counts["by_type"]["Individual"] == 1
    assert profile["hierarchy"]["max_depth"] == 2
    assert profile["hierarchy"]["roots"] == 1
    assert profile["hierarchy"]["multi_parent"] == 0


def test_profile_semantics_and_expressivity(importer, session) -> None:
    """Семантика: аксиомы, характеристики свойств и честный вердикт по профилю."""
    result = importer.import_bytes(RICH, "rich.ttl")
    profile = profile_document(RevisionStore(session).load(result.revision_id))
    semantics = profile.semantics
    assert semantics["object_properties"] == 1
    assert semantics["data_properties"] == 1
    assert semantics["individuals"] == 1
    assert semantics["disjoint_classes"] >= 1
    assert "Transitive" in semantics["property_characteristics"]
    expressivity = profile.expressivity
    assert expressivity["profile"] in ("owl2.dl", "owl2.rl")
    assert expressivity["approximation"] is True
    assert expressivity["reasons"]


def test_profile_quality_and_score(importer, session) -> None:
    """Качество: покрытие подписей, описаний и композитная оценка с компонентами."""
    result = importer.import_bytes(RICH, "rich.ttl")
    profile = profile_document(RevisionStore(session).load(result.revision_id))
    quality = profile.quality
    assert 0.0 < quality["label_coverage"] <= 1.0
    assert 0.0 < quality["description_coverage"] <= 1.0
    assert 0.0 <= profile.score["value"] <= 1.0
    assert set(profile.score["components"]) == {"labels", "descriptions", "connectivity", "richness"}


def test_profile_reports_sparse_model(importer, session) -> None:
    """Разреженная модель: низкое покрытие подписей даёт предупреждение и низкую оценку."""
    result = importer.import_bytes(SPARSE, "sparse.ttl")
    profile = profile_document(RevisionStore(session).load(result.revision_id))
    assert profile.quality["label_coverage"] == 0.0
    assert any(item["message_ru"].startswith("Менее половины") for item in profile.warnings)
    assert profile.score["value"] < 0.6
    assert profile.counts["classes"] == 3


def test_profile_api_route(client, imported) -> None:
    """GET /api/v1/revisions/{id}/profile отдаёт профиль и работает для любой ревизии."""
    response = client.get(f"/api/v1/revisions/{imported['revision_id']}/profile")
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["revision_id"] == imported["revision_id"]
    assert payload["counts"]["classes"] >= 3
    assert payload["expressivity"]["profile"]
    assert payload["model_id"]


def test_profile_namespaces_are_ranked(importer, session) -> None:
    """Пространства имён отсортированы по числу объектов."""
    result = importer.import_bytes(RICH, "rich.ttl")
    profile = profile_document(RevisionStore(session).load(result.revision_id))
    assert profile.namespaces
    sizes = [item["objects"] for item in profile.namespaces]
    assert sizes == sorted(sizes, reverse=True)

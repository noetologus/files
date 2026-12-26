"""§9.7: шесть уровней семантического зума, девять линз и приёмы масштабирования."""
from __future__ import annotations

import io
from pathlib import Path

from backend.graphindex import zoom as zv

ROOT = Path(__file__).resolve().parents[1]

TTL = """@prefix ex: <http://example.org/zoom#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Asset a owl:Class ; rdfs:label "Актив"@ru .
ex:Unit a owl:Class ; rdfs:label "Агрегат"@ru .
ex:Pump a owl:Class ; rdfs:subClassOf ex:Unit ; rdfs:label "Насос"@ru .
ex:hasUnit a owl:ObjectProperty ; rdfs:domain ex:Asset ; rdfs:range ex:Unit .
ex:Asset owl:disjointWith ex:Unit .
"""


def _nodes():
    return [
        {"id": "n1", "native_id": "http://example.org/zoom#Asset", "label": "Актив",
         "type": "Class", "native_type": "owl:Class", "degree": 3},
        {"id": "n2", "native_id": "http://example.org/zoom#Unit", "label": "Агрегат",
         "type": "Class", "native_type": "owl:Class", "degree": 3},
        {"id": "n3", "native_id": "http://other.example/ns#Pump", "label": "Насос",
         "type": "Class", "native_type": "owl:Class", "degree": 1},
        {"id": "n4", "native_id": "http://example.org/zoom#ax1", "label": "Дизъюнкция",
         "type": "Axiom", "native_type": "owl:disjointWith", "degree": 2},
    ]


def _edges():
    return [
        {"id": "e1", "source": "n1", "target": "n2", "kind": "semantic_relation",
         "predicate": "owl:disjointWith", "weight": 1},
        {"id": "e2", "source": "n3", "target": "n2", "kind": "hierarchy",
         "predicate": "rdfs:subClassOf", "weight": 1},
        {"id": "e3", "source": "n3", "target": "n2", "kind": "hierarchy",
         "predicate": "rdfs:subClassOf", "weight": 1},
        {"id": "e4", "source": "n4", "target": "n1", "kind": "logical_assertion",
         "predicate": "owl:disjointWith", "weight": 1},
    ]


def test_six_zoom_levels_exist() -> None:
    """Уровней детализации ровно шесть, от общего обзора до аксиом."""
    assert zv.ZOOM_LEVELS == ("global", "domain", "cluster", "entity", "property", "axiom")
    catalog = zv.catalog()
    assert len(catalog["levels"]) == 6
    assert [item["id"] for item in catalog["levels"]] == list(zv.ZOOM_LEVELS)


def test_nine_lenses_exist() -> None:
    """Линз ровно девять, у каждой свои главные типы и классы рёбер."""
    assert len(zv.LENSES) == 9
    catalog = zv.catalog()
    assert [item["id"] for item in catalog["lenses"]] == list(zv.LENSES)
    for item in catalog["lenses"]:
        assert item["focus_types"], item["id"]


def test_global_and_domain_aggregate_nodes() -> None:
    """На уровнях global и domain узлы свёрнуты в группы со счётчиком."""
    global_view = zv.aggregate(_nodes(), _edges(), "global")
    assert len(global_view["nodes"]) == 1
    assert global_view["nodes"][0]["count"] == 4
    assert global_view["collapsed"] is True
    domain_view = zv.aggregate(_nodes(), _edges(), "domain")
    labels = sorted(node["native_id"] for node in domain_view["nodes"])
    assert labels == ["http://example.org/zoom#", "http://other.example/ns#"]
    counts = {node["native_id"]: node["count"] for node in domain_view["nodes"]}
    assert counts["http://example.org/zoom#"] == 3
    assert counts["http://other.example/ns#"] == 1


def test_cluster_groups_by_type_and_merges_edges() -> None:
    """Кластерный уровень группирует по каноническому типу и схлопывает дубли рёбер."""
    view = zv.aggregate(_nodes(), _edges(), "cluster")
    types = {node["native_id"]: node["count"] for node in view["nodes"]}
    assert types == {"Axiom": 1, "Class": 3}
    assert all(edge["source"] != edge["target"] for edge in view["edges"])
    assert len({(edge["source"], edge["target"], edge["kind"]) for edge in view["edges"]}) == len(view["edges"])


def test_axiom_level_keeps_only_axioms() -> None:
    """Уровень аксиом оставляет только аксиомы и связи между ними."""
    view = zv.aggregate(_nodes(), _edges(), "axiom")
    assert [node["id"] for node in view["nodes"]] == ["n4"]
    assert view["edges"] == []


def test_entity_level_does_not_copy_model() -> None:
    """Линза и зум не создают копию модели: идентификаторы узлов сохраняются."""
    base = _nodes()
    view = zv.view(base, _edges(), level="entity", lens="logical")
    assert [node["id"] for node in view["nodes"]] == [node["id"] for node in base]
    assert base[0].get("emphasis") is None


def test_lens_marks_emphasis_without_removing() -> None:
    """Линза помечает главные элементы, но не удаляет остальные."""
    view = zv.apply_lens(_nodes(), _edges(), "logical")
    assert len(view["nodes"]) == 4
    emphasised = {node["id"] for node in view["nodes"] if node["emphasis"]}
    assert emphasised == {"n4"}
    assert view["focused_nodes"] == 1
    assert view["focus_edge_kinds"] == sorted(zv.LENS_EDGE_KINDS["logical"])


def test_bundling_merges_parallel_edges() -> None:
    """Edge bundling: параллельные рёбра объединяются с весом."""
    bundled = zv.bundle(_edges())
    by_pair = {(edge["source"], edge["target"]): edge for edge in bundled}
    assert by_pair[("n2", "n3")]["count"] == 2
    assert by_pair[("n2", "n3")]["source"] == "n2"
    assert by_pair[("n2", "n3")]["kinds"] == ["hierarchy"]


def test_culling_and_progressive_budget() -> None:
    """Viewport culling и бюджет отрисовки сокращают выдачу без потери модели."""
    placed = [dict(node, x=10, y=10) for node in _nodes()[:2]] + [dict(node, x=5000, y=5000) for node in _nodes()[2:]]
    culled = zv.cull(placed, _edges(), 960, 560)
    assert [node["id"] for node in culled["nodes"]] == ["n1", "n2"]
    assert culled["culled"] == 2
    progressive = zv.progressive(_nodes(), budget=2)
    assert len(progressive["nodes"]) == 2
    assert progressive["deferred"] == 2
    assert progressive["nodes"][0]["degree"] >= progressive["nodes"][1]["degree"]


def test_scale_techniques_catalog_covers_spec() -> None:
    """Каталог приёмов масштабирования содержит все восемь пунктов §9.7."""
    techniques = {item["id"] for item in zv.catalog()["scale_techniques"]}
    assert techniques == {"progressive", "culling", "aggregation", "bundling", "incremental",
                          "virtualization", "minimap", "coordinates"}


def test_renderer_port_is_replaceable() -> None:
    """Визуализация отделена от графового ядра: рендерер подключается через порт."""
    assert zv.catalog()["renderer_port"] == "GraphRenderer"
    source = (ROOT / "frontend/static/screens-a.js").read_text(encoding="utf-8")
    assert "U.registerRenderer = registerRenderer" in source
    assert "U.GraphRenderers = RENDERERS" in source
    assert "activeRenderer()" in source


def test_unknown_level_and_lens_rejected() -> None:
    """Неизвестный уровень или линза — явная ошибка, а не молчаливый фолбэк."""
    for bad in ("galaxy", ""):
        try:
            zv.aggregate(_nodes(), _edges(), bad)
        except ValueError as error:
            assert "уровень" in str(error)
        else:  # pragma: no cover
            raise AssertionError(bad)
    try:
        zv.apply_lens(_nodes(), _edges(), "cosmic")
    except ValueError as error:
        assert "линза" in str(error)
    else:  # pragma: no cover
        raise AssertionError("линза не проверена")


def test_graph_endpoint_exposes_zoom_and_lens(client) -> None:
    """GET /graph?zoom=…&lens=… отдаёт сгруппированную проекцию с метаданными."""
    files = {"file": ("zoom.ttl", io.BytesIO(TTL.encode("utf-8")), "text/turtle")}
    imported = client.post("/api/v1/imports", files=files)
    assert imported.status_code == 200, imported.text
    revision_id = imported.json()["revision_id"]

    catalog = client.get("/api/v1/graph/catalog").json()
    assert len(catalog["levels"]) == 6 and len(catalog["lenses"]) == 9

    plain = client.get(f"/api/v1/revisions/{revision_id}/graph").json()
    assert plain["nodes"] and "view" not in plain

    clustered = client.get(f"/api/v1/revisions/{revision_id}/graph",
                           params={"zoom": "cluster", "lens": "logical"}).json()
    assert clustered["view"]["level"] == "cluster"
    assert clustered["view"]["lens"] == "logical"
    assert clustered["view"]["collapsed"] is True
    assert all(node["type"] == "Group" for node in clustered["nodes"])
    assert clustered["stats"]["objects"] == plain["stats"]["objects"]

    entities = client.get(f"/api/v1/revisions/{revision_id}/graph",
                          params={"zoom": "entity", "lens": "ontological"}).json()
    assert {node["id"] for node in entities["nodes"]} == {node["id"] for node in plain["nodes"]}

    bad = client.get(f"/api/v1/revisions/{revision_id}/graph", params={"zoom": "galaxy"})
    assert bad.status_code == 422
    assert bad.json()["code"] == "UOEE-E2002"

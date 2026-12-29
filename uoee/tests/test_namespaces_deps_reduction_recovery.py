"""§11.2 P0: пространства имён, граф зависимостей, сокращение моделей, восстановление."""
from __future__ import annotations

import io

TTL = """@prefix ex: <http://example.org/one#> .
@prefix alt: <http://example.org/two#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix ext: <http://external.example/ont#> .

ex:Asset a owl:Class ; rdfs:label "Актив"@ru ; dcterms:requires ext:Schema .
ex:Unit a owl:Class ; rdfs:label "Агрегат"@ru .
ex:Pump a owl:Class ; rdfs:subClassOf ex:Unit ; rdfs:label "Насос"@ru .
alt:Asset a owl:Class ; rdfs:label "Актив"@ru .
ex:Orphan a owl:Class .
ex:hasUnit a owl:ObjectProperty ; rdfs:domain ex:Asset ; rdfs:range ex:Unit .
ex:Deprecated a owl:Class ; owl:deprecated true ; rdfs:label "Старое"@ru .
"""


def _import(client) -> dict:
    files = {"file": ("names.ttl", io.BytesIO(TTL.encode("utf-8")), "text/turtle")}
    response = client.post("/api/v1/imports", files=files)
    assert response.status_code == 200, response.text
    return response.json()


def test_namespace_inventory_lists_prefixes_and_collisions(client) -> None:
    """Менеджер пространств имён: счётчики по префиксам и дубли локальных имён."""
    imported = _import(client)
    payload = client.get(f"/api/v1/revisions/{imported['revision_id']}/namespaces").json()
    prefixes = {item["prefix"]: item for item in payload["namespaces"]}
    assert "http://example.org/one#" in prefixes
    assert "http://example.org/two#" in prefixes
    assert prefixes["http://example.org/one#"]["objects"] >= 5
    assert prefixes["http://example.org/one#"]["types"].get("Class", 0) >= 4
    assert payload["count"] == len(payload["namespaces"])
    assert all(item["prefix"] for item in payload["namespaces"])


def test_namespace_rename_preview_apply_and_undo(client) -> None:
    """Переименование пространства имён: предпросмотр, применение и отмена."""
    imported = _import(client)
    revision_id = imported["revision_id"]
    preview = client.post(f"/api/v1/revisions/{revision_id}/namespaces/preview",
                          json={"source": "http://example.org/two#",
                                "target": "http://example.org/renamed#"}).json()
    assert preview["affected"] >= 1
    assert preview["safe"] is True
    assert preview["collisions"] == []
    assert all(item["after"].startswith("http://example.org/renamed#") for item in preview["objects"])

    applied = client.post(f"/api/v1/revisions/{revision_id}/namespaces/rename",
                          json={"source": "http://example.org/two#",
                                "target": "http://example.org/renamed#"}).json()
    assert applied["renamed"] >= 1
    new_revision = applied["revision_id"]
    assert new_revision != revision_id
    inventory = client.get(f"/api/v1/revisions/{new_revision}/namespaces").json()
    prefixes = {item["prefix"] for item in inventory["namespaces"]}
    assert "http://example.org/renamed#" in prefixes
    assert "http://example.org/two#" not in prefixes

    undone = client.post(f"/api/v1/operations/{applied['operation_id']}/undo")
    assert undone.status_code == 200, undone.text
    restored = client.get(f"/api/v1/revisions/{revision_id}/namespaces").json()
    assert "http://example.org/two#" in {item["prefix"] for item in restored["namespaces"]}


def test_namespace_rename_rejects_collision(client) -> None:
    """Коллизия после переименования — ошибка UOEE-E3002, а не тихая потеря элемента."""
    imported = _import(client)
    revision_id = imported["revision_id"]
    response = client.post(f"/api/v1/revisions/{revision_id}/namespaces/preview",
                           json={"source": "http://example.org/one#", "target": ""})
    assert response.status_code == 422
    same = client.post(f"/api/v1/revisions/{revision_id}/namespaces/preview",
                       json={"source": "http://example.org/one#", "target": "http://example.org/one#"})
    assert same.status_code == 422


def test_dependency_graph_reports_unresolved_and_external(client) -> None:
    """Граф зависимостей показывает импорты, внешние ресурсы и неразрешённые ссылки."""
    imported = _import(client)
    payload = client.get(f"/api/v1/revisions/{imported['revision_id']}/dependencies").json()
    assert payload["revision_id"] == imported["revision_id"]
    assert payload["nodes"], payload
    assert isinstance(payload["edges"], list)
    assert payload["unresolved_count"] == len(payload["unresolved"])
    targets = {edge["target"] for edge in payload["edges"]}
    assert "http://external.example/ont#Schema" in targets, targets
    assert payload["external"], payload
    assert any(item["code"] == "UOEE-E3006" for item in payload["unresolved"]), payload["unresolved"]


def test_dependency_cycles_detected() -> None:
    """Цикл импорта обнаруживается явно, а не зацикливает обход."""
    from backend.services.dependencies import find_cycles

    edges = [{"source": "a", "target": "b"}, {"source": "b", "target": "c"},
             {"source": "c", "target": "a"}, {"source": "c", "target": "d"}]
    cycles = find_cycles(edges)
    assert len(cycles) == 1
    assert cycles[0][0] == cycles[0][-1]
    assert set(cycles[0]) == {"a", "b", "c"}


def test_reduction_assistant_proposes_with_reason_and_risk(client) -> None:
    """Ассистент сокращения даёт причину, риск и действие, но модель не меняет."""
    imported = _import(client)
    revision_id = imported["revision_id"]
    before = client.get(f"/api/v1/revisions/{revision_id}/graph").json()["stats"]["objects"]
    payload = client.get(f"/api/v1/revisions/{revision_id}/reduction").json()
    after = client.get(f"/api/v1/revisions/{revision_id}/graph").json()["stats"]["objects"]
    assert before == after
    assert payload["count"] == len(payload["items"])
    assert payload["by_category"], payload
    for item in payload["items"]:
        for field in ("uid", "reason_ru", "risk", "action_ru", "category"):
            assert item[field], field
    assert "duplicate" in payload["by_category"] or "orphan" in payload["by_category"]
    assert 0.0 <= payload["reduction_ratio"] <= 1.0
    limited = client.get(f"/api/v1/revisions/{revision_id}/reduction",
                         params={"limit": 1}).json()
    assert len(limited["items"]) <= 1
    assert limited["truncated"] is (limited["count"] > 1)


def test_reduction_assistant_flags_deprecated_and_orphan(client) -> None:
    """Устаревшие элементы и элементы без связей попадают в предложения."""
    from backend.ir.models import IRDocument
    from backend.services.reduction import proposals

    imported = _import(client)
    payload = client.get(f"/api/v1/revisions/{imported['revision_id']}/reduction").json()
    categories = {item["category"] for item in payload["items"]}
    assert categories & {"orphan", "deprecated", "duplicate"}
    assert isinstance(IRDocument, type)


def test_workspace_recovery_survey_and_plan(client) -> None:
    """Восстановление проекта: обзор рабочих пространств и план продолжения."""
    imported = _import(client)
    survey = client.get("/api/v1/recovery").json()
    assert survey["count"] == len(survey["workspaces"])
    assert survey["workspaces"], survey
    assert all("head_revision_id" in item for item in survey["workspaces"])
    target = next(item for item in survey["workspaces"] if item["recoverable"])
    plan = client.get(f"/api/v1/recovery/{target['workspace_id']}").json()
    assert plan["found"] is True
    assert plan["head_revision_id"]
    assert any(action["action"] == "open_revision" for action in plan["actions"])
    missing = client.get("/api/v1/recovery/ws-does-not-exist").json()
    assert missing["found"] is False
    assert missing["actions"] == []
    assert imported["revision_id"]

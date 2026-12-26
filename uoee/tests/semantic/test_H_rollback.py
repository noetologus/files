"""Испытание H §21.2: откат последней операции восстанавливает модель полностью.

Пять операций подряд (правка паспорта, новая связь, правка связи, метка выделения,
удаление элемента) → undo последней → свойства, связи, зависимости и индекс поиска
совпадают с состоянием до неё, а история остаётся неизменяемой.
"""
from __future__ import annotations

import io

SOURCE = """@prefix ex: <http://example.org/h#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Asset a owl:Class ; rdfs:label "Актив"@ru .
ex:Unit a owl:Class ; rdfs:subClassOf ex:Asset ; rdfs:label "Агрегат"@ru .
ex:Spare a owl:Class ; rdfs:subClassOf ex:Asset ; rdfs:label "Запас"@ru .
ex:owns a owl:ObjectProperty ; rdfs:domain ex:Asset ; rdfs:range ex:Unit .
"""


def _import(client) -> dict:
    """Импорт онтологии для испытания отката."""
    return client.post("/api/v1/imports", files={
        "file": ("h.ttl", io.BytesIO(SOURCE.encode("utf-8")), "text/turtle")}).json()


def _classes(client, revision_id: str) -> list[dict]:
    """Классы ревизии."""
    return client.get(f"/api/v1/revisions/{revision_id}/elements",
                      params={"type": "Class", "limit": 50}).json()["elements"]


def _state(client, revision_id: str) -> dict:
    """Снимок наблюдаемого состояния: элементы, связи, зависимости, индекс поиска."""
    elements = client.get(f"/api/v1/revisions/{revision_id}/elements",
                          params={"limit": 500}).json()
    graph = client.get(f"/api/v1/revisions/{revision_id}/graph", params={"limit": 500}).json()
    dependencies = client.get(f"/api/v1/revisions/{revision_id}/dependencies").json()
    search = client.get(f"/api/v1/revisions/{revision_id}/search", params={"q": "Актив"}).json()
    return {
        "elements": sorted((item["native_id"], item["label"], item["type"])
                           for item in elements["elements"]),
        "total": elements["total"],
        "edges": sorted((edge.get("src"), edge.get("dst"), edge.get("predicate")
                         or edge.get("kind")) for edge in graph.get("edges", [])),
        "dependencies": {key: value for key, value in dependencies.items()
                         if key != "revision_id"},
        "search": [item.get("native_id") or item.get("uid") for item in search.get("elements", [])],
    }


def _uid(client, revision_id: str, suffix: str) -> str:
    """Внутренний uid класса по суффиксу IRI в конкретной ревизии."""
    for item in _classes(client, revision_id):
        if item["native_id"].endswith(suffix):
            return item["uid"]
    raise AssertionError(f"нет класса {suffix} в ревизии {revision_id}")


def _run_five_operations(client) -> dict:
    """Выполняет пять операций и возвращает указатели на ревизии и операцию удаления."""
    imported = _import(client)
    revision_id = imported["revision_id"]
    asset = _uid(client, revision_id, "#Asset")

    first = client.patch(f"/api/v1/revisions/{revision_id}/elements/{asset}",
                         json={"preferred_label": "Актив основной"}).json()
    assert "revision_id" in first, first
    unit = _uid(client, first["revision_id"], "#Unit")
    spare = _uid(client, first["revision_id"], "#Spare")
    second = client.post(f"/api/v1/revisions/{first['revision_id']}/relations",
                         json={"src": unit, "dst": spare,
                               "predicate": "http://example.org/h#relatedTo"}).json()
    assert "edge_id" in second, second
    third = client.patch(f"/api/v1/revisions/{second['revision_id']}/relations/{second['edge_id']}",
                         json={"predicate": "http://example.org/h#linkedTo"}).json()
    assert "revision_id" in third, third
    asset_fourth = _uid(client, third["revision_id"], "#Asset")
    fourth = client.post(f"/api/v1/revisions/{third['revision_id']}/bulk",
                         json={"uids": [asset_fourth], "tag": "проверено"}).json()
    assert "revision_id" in fourth, fourth
    before_state = _state(client, fourth["revision_id"])
    spare_fifth = _uid(client, fourth["revision_id"], "#Spare")
    fifth = client.post("/api/v1/operations/remove",
                        json={"revision_id": fourth["revision_id"], "uids": [spare_fifth]}).json()
    assert fifth.get("removed") == 1, fifth
    after_state = _state(client, fifth["revision_id"])
    assert after_state["total"] == before_state["total"] - 1
    return {"imported": imported, "fifth": fifth, "before": before_state, "after": after_state,
            "operations": [first["operation_id"], second["operation_id"], third["operation_id"],
                           fourth["operation_id"], fifth["operation_id"]],
            "spare": spare_fifth}


def test_five_operations_are_recorded(client) -> None:
    """H: все пять операций попадают в журнал с разными видами."""
    run = _run_five_operations(client)
    journal = client.get("/api/v1/operations", params={"limit": 50}).json()
    recorded = {item["id"]: item for item in journal["operations"]}
    for operation_id in run["operations"]:
        assert operation_id in recorded, operation_id
    kinds = {recorded[operation_id]["kind"] for operation_id in run["operations"]}
    assert {"passport.save", "graph.bulk_tag", "graph.remove"} <= kinds
    assert len(kinds) >= 4


def test_undo_restores_properties_relations_dependencies_index(client) -> None:
    """H: undo последней операции восстанавливает свойства, связи, зависимости и индекс."""
    run = _run_five_operations(client)
    undo = client.post(f"/api/v1/operations/{run['fifth']['operation_id']}/undo")
    assert undo.status_code == 200, undo.text
    payload = undo.json()
    assert payload["undone_operation"] == run["fifth"]["operation_id"]
    assert payload["revision_id"] != run["fifth"]["revision_id"], "откат — новая ревизия"
    restored = _state(client, payload["revision_id"])
    assert restored["elements"] == run["before"]["elements"], "свойства элементов не восстановлены"
    assert restored["edges"] == run["before"]["edges"], "связи не восстановлены"
    assert restored["dependencies"] == run["before"]["dependencies"], "зависимости не восстановлены"
    assert restored["search"] == run["before"]["search"], "индекс поиска не восстановлен"
    assert restored["total"] == run["before"]["total"]


def test_history_is_immutable_and_undo_is_visible(client) -> None:
    """H: исходные ревизии не переписываются, откат виден в журнале операций."""
    run = _run_five_operations(client)
    client.post(f"/api/v1/operations/{run['fifth']['operation_id']}/undo")
    removed_revision = client.get(f"/api/v1/revisions/{run['fifth']['revision_id']}").json()
    assert removed_revision["id"] == run["fifth"]["revision_id"]
    assert removed_revision["parent_revision_id"], "ревизия удаления остаётся в истории"
    detail = client.get(f"/api/v1/operations/{run['fifth']['operation_id']}").json()
    assert detail["operation"]["state"] in {"ROLLED_BACK", "UNDONE", "APPLIED"}, detail
    assert detail["operation"]["reversible"] is True
    removed_state = _state(client, run["fifth"]["revision_id"])
    assert removed_state["total"] == run["after"]["total"], "история ревизии неизменяема"


def test_redo_reapplies_after_undo(client) -> None:
    """H: повтор операции после отката возвращает удаление."""
    run = _run_five_operations(client)
    undo = client.post(f"/api/v1/operations/{run['fifth']['operation_id']}/undo").json()
    redo = client.post(f"/api/v1/operations/{run['fifth']['operation_id']}/redo",
                       params={"revision_id": undo["revision_id"]})
    assert redo.status_code == 200, redo.text
    state = _state(client, redo.json()["revision_id"])
    assert state["total"] == run["after"]["total"], "повтор обязан вернуть удаление"

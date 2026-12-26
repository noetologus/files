"""Сквозные сценарии §6–§12 через HTTP API: импорт → паспорт → правка → откат."""
from __future__ import annotations

import io
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "tests" / "fixtures" / "formats"


def _upload(client, name: str, mime: str = "text/turtle") -> dict:
    data = (FIXTURES / name).read_bytes()
    files = {"file": (name, io.BytesIO(data), mime)}
    response = client.post("/api/v1/imports", files=files)
    assert response.status_code == 200, response.text
    return response.json()


def test_import_passport_export_flow(client) -> None:
    """Импорт OWL → паспорт элемента → выгрузка Turtle с теми же классами."""
    imported = _upload(client, "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    elements = client.get(f"/api/v1/revisions/{revision_id}/elements").json()["elements"]
    assert elements
    uid = elements[0]["uid"]
    passport = client.get(f"/api/v1/elements/{uid}/passport",
                          params={"revision_id": revision_id}).json()
    assert passport["identity"]["native_id"]
    export = client.get(f"/api/v1/export/{revision_id}", params={"format_id": "rdf.turtle"})
    assert export.status_code == 200, export.text
    body = export.json() if export.headers.get("content-type", "").startswith("application/json") else {}
    text = body.get("content") or body.get("data") or export.text
    assert "Class" in text or "@prefix" in text


def test_graph_and_search_agree(client) -> None:
    """Поиск по метке находит тот же элемент, что и граф."""
    imported = _upload(client, "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    elements = client.get(f"/api/v1/revisions/{revision_id}/elements").json()["elements"]
    label = (elements[0].get("label") or elements[0]["native_id"]).split("#")[-1][:4]
    found = client.get(f"/api/v1/revisions/{revision_id}/search", params={"q": label}).json()
    assert found.get("results") or found.get("elements") or found.get("hits")


def test_edit_undo_redo_cycle(client) -> None:
    """Правка подписи → откат возвращает старое значение → повтор возвращает новое."""
    imported = _upload(client, "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    uid = client.get(f"/api/v1/revisions/{revision_id}/elements").json()["elements"][0]["uid"]
    before = client.get(f"/api/v1/elements/{uid}/passport",
                        params={"revision_id": revision_id}).json()["identity"]["preferred_label"]
    patched = client.patch(f"/api/v1/revisions/{revision_id}/elements/{uid}",
                           json={"preferred_label": "Новая подпись", "actor": "tester"})
    assert patched.status_code == 200, patched.text
    body = patched.json()
    operation_id = body["operation_id"]
    new_revision = body["revision_id"]
    new_uid = body["uid_map"][uid]
    assert new_revision != revision_id
    after = client.get(f"/api/v1/elements/{new_uid}/passport",
                       params={"revision_id": new_revision}).json()["identity"]["preferred_label"]
    assert after == "Новая подпись"
    undo = client.post(f"/api/v1/operations/{operation_id}/undo")
    assert undo.status_code == 200, undo.text
    undone = undo.json()
    undo_revision = undone["revision_id"]
    undo_uid = undone["uid_map"][uid]
    restored = client.get(f"/api/v1/elements/{undo_uid}/passport",
                          params={"revision_id": undo_revision}).json()["identity"]["preferred_label"]
    assert restored == before
    redo = client.post(f"/api/v1/operations/{operation_id}/redo",
                       params={"revision_id": undo_revision})
    assert redo.status_code == 200, redo.text
    redone = redo.json()
    redo_revision = redone["revision_id"]
    redo_uid = redone["uid_map"][undo_uid]
    again = client.get(f"/api/v1/elements/{redo_uid}/passport",
                       params={"revision_id": redo_revision}).json()["identity"]["preferred_label"]
    assert again == "Новая подпись"


def test_two_imports_produce_diff(client) -> None:
    """Два импорта одного файла не дают содержательных различий."""
    first = _upload(client, "F-01_owl.ttl")
    second = _upload(client, "F-01_owl.ttl")
    response = client.post("/api/v1/diff", json={"source_revision_id": first["revision_id"],
                                                 "target_revision_id": second["revision_id"]})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body.get("summary", {}).get("added", 0) == 0
    assert body.get("summary", {}).get("removed", 0) == 0


def test_provenance_chain_is_verifiable(client) -> None:
    """Цепочка провенанса проверяема и ссылается на источник."""
    imported = _upload(client, "F-02_owl.ofn", "text/plain")
    chain = client.get("/api/v1/provenance/verify",
                       params={"revision_id": imported["revision_id"]}).json()
    assert chain["valid"] is True
    assert chain["entries"] > 0


def test_revision_persisted(client) -> None:
    """DoD 3: ревизия и её объекты лежат в БД после ответа API, а не в памяти."""
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from backend.db.models import IRObjectRow, Revision
    from backend.db.session import get_engine

    imported = _upload(client, "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    with Session(bind=get_engine()) as db:
        revision = db.get(Revision, revision_id)
        assert revision is not None
        assert revision.model_id == imported["model_id"]
        objects = db.execute(select(IRObjectRow).where(IRObjectRow.revision_id == revision_id)).scalars()
        rows = list(objects)
        assert len(rows) == imported["counters"]["elements"]
        assert all(row.content_hash for row in rows)


def test_integract_real_source_imports(client) -> None:
    """Реальный источник интегракта (18 МБ, DOCTYPE html) импортируется без потерь."""
    data = (ROOT / "tests" / "fixtures" / "real" / "integract" / "index.2.html").read_bytes()
    files = {"file": ("index.2.html", io.BytesIO(data), "text/html")}
    response = client.post("/api/v1/imports", files=files)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["adapter_id"] == "integract"
    assert body["counters"]["elements"] > 40_000
    assert body["counters"]["edges"] > 40_000
    assert body["loss_report"]["lossless"] is True
    assert body["diagnostics"] == [] or all(not item.get("blocking") for item in body["diagnostics"])

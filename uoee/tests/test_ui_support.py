"""Поддержка интерфейса §13: рабочие области, настройки, кандидаты, отчёты, кластеры."""
from __future__ import annotations


def test_workspaces_default(client) -> None:
    """Test T: рабочая область по умолчанию создаётся лениво."""
    payload = client.get("/api/v1/workspaces").json()
    assert payload["count"] >= 1
    assert payload["workspaces"][0]["id"] == "ws-default"
    created = client.post("/api/v1/workspaces", json={"name": "Вторая", "settings": {"theme": "light"}})
    assert created.status_code == 200
    assert created.json()["name"] == "Вторая"


def test_settings_roundtrip_and_validation(client) -> None:
    """Test T: настройки сохраняются, неизвестный ключ отвергается."""
    saved = client.put("/api/v1/settings/ui", json={"values": {"theme": "light", "ui_mode": "compact"}})
    assert saved.status_code == 200
    assert client.get("/api/v1/settings/ui").json()["values"]["theme"] == "light"
    bad = client.put("/api/v1/settings/ui", json={"values": {"unknown": 1}})
    assert bad.status_code == 422


def test_candidates_between_identical_revisions(client, imported) -> None:
    """Test T: кандидаты сопоставления считаются на реальных ревизиях."""
    revision_id = imported["revision_id"]
    payload = client.get(f"/api/v1/revisions/{revision_id}/candidates",
                         params={"target_revision_id": revision_id}).json()
    assert payload["total"] >= 1
    assert {"src_uid", "dst_uid", "confidence", "tier"} <= set(payload["candidates"][0])


def test_cluster_operations(client, imported) -> None:
    """Test T: кластерные операции извлечения, скрытия и ветки работают."""
    revision_id = imported["revision_id"]
    graph = client.get(f"/api/v1/revisions/{revision_id}/graph").json()
    uids = [node["id"] for node in graph["nodes"] if node["type"] == "Class"]
    extracted = client.post("/api/v1/extraction/cluster",
                            json={"revision_id": revision_id, "op": "extract", "uids": uids[:1]})
    assert extracted.status_code == 200, extracted.text
    assert extracted.json()["artifact_id"]
    hidden = client.post("/api/v1/extraction/cluster",
                         json={"revision_id": revision_id, "op": "hide", "uids": uids[:1]}).json()
    assert hidden["hidden"] == 1
    branch = client.post("/api/v1/extraction/cluster",
                         json={"revision_id": revision_id, "op": "duplicate_to_branch"}).json()
    assert branch["branch"] == "experiment"
    assert client.post("/api/v1/extraction/cluster",
                       json={"revision_id": revision_id, "op": "nope"}).status_code == 422


def test_reports_and_query(client, imported) -> None:
    """Test T: отчёты валидации и сравнения отдаются как markdown, SPARQL работает."""
    revision_id = imported["revision_id"]
    validation = client.get(f"/api/v1/validation/{revision_id}/report")
    assert validation.status_code == 200
    assert validation.text.startswith("# Отчёт валидации")
    diff = client.get("/api/v1/diff/report", params={"source_revision_id": revision_id,
                                                    "target_revision_id": revision_id})
    assert diff.status_code == 200
    assert "## Оценки" in diff.text
    query = client.post("/api/v1/query/run", json={"revision_id": revision_id,
                                                  "body": "SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 2"})
    assert query.status_code == 200
    assert query.json()["kind"] == "select"


def test_help_feedback_and_glossary(client) -> None:
    """Test T: отзыв по справке пишется в аудит, глоссарий доступен."""
    feedback = client.post("/api/v1/help/feedback", json={"topic": "import", "message": "полезно"})
    assert feedback.status_code == 200
    audit = client.get("/api/v1/audit").json()
    actions = [item["action"] for item in audit.get("entries", audit.get("audit", []))]
    assert "help.feedback" in actions
    glossary = client.get("/api/v1/help/glossary").json()
    assert len(glossary["terms"]) >= 60

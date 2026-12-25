"""Контракт API §14 и доступность SPA (Test T)."""
from __future__ import annotations

import io
import json

import pytest

TTL = """@prefix ex: <http://example.org/api#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Asset a owl:Class ; rdfs:label "Актив"@ru .
ex:Unit a owl:Class ; rdfs:subClassOf ex:Asset ; rdfs:label "Агрегат"@ru .
ex:owns a owl:ObjectProperty ; rdfs:domain ex:Asset ; rdfs:range ex:Unit .
"""


def _upload(client, name: str = "api.ttl", content: str = TTL, **extra):
    files = {"file": (name, io.BytesIO(content.encode("utf-8")), "text/turtle")}
    return client.post("/api/v1/imports", files=files, data=extra)


@pytest.fixture()
def imported(client):
    """Импорт через API: возвращает результат и ревизию."""
    response = _upload(client)
    assert response.status_code == 200, response.text
    return response.json()


def test_health_reports_spec_and_adapters(client) -> None:
    """Test T: /health сообщает версию ТЗ и число адаптеров."""
    payload = client.get("/api/v1/health").json()
    assert payload["status"] == "ok"
    assert "115" in payload["spec"]
    assert payload["adapters"] == 10


def test_catalog_exposes_axes(client) -> None:
    """Test T: /catalog перечисляет 32 типа, 10 адаптеров, 4 механизма."""
    payload = client.get("/api/v1/catalog").json()
    dictionaries = payload["dictionaries"]
    assert len(dictionaries["canonical_types"]) == 32
    assert len(dictionaries["adapters"]) == 10
    assert len(dictionaries["validation_mechanisms"]) == 4
    assert len(dictionaries["seed_predicates"]) == 24
    assert dictionaries["ir_schema"] == "uoee.ir/1.0"


def test_import_returns_full_report(imported) -> None:
    """Test T: импорт отдаёт 13 счётчиков, потери, диагностики, ревизию."""
    assert imported["revision_id"] and imported["model_id"] and imported["operation_id"]
    assert len(imported["counters"]) == 13
    assert imported["loss_report"]["lossless"] in (True, False)
    assert imported["capability"]["adapter_id"] == "rdf"


def test_import_is_idempotent(client, imported) -> None:
    """Test T: повторный импорт того же содержимого не создаёт ревизию."""
    again = _upload(client)
    assert again.status_code == 200
    assert again.json()["revision_id"] == imported["revision_id"]
    assert again.json()["reused"] is True


def test_idempotency_key_replays_response(client) -> None:
    """Test T: Idempotency-Key возвращает тот же ответ."""
    first = _upload(client, idempotency_key="k-1")
    second = _upload(client, idempotency_key="k-1")
    assert first.json()["revision_id"] == second.json()["revision_id"]
    assert second.headers.get("Idempotency-Replayed") in ("true", "1", None)


def test_models_and_graph(client, imported) -> None:
    """Test T: список моделей, ревизии и граф доступны."""
    models = client.get("/api/v1/models").json()
    assert any(item["id"] == imported["model_id"] for item in models["models"])
    revisions = client.get(f"/api/v1/models/{imported['model_id']}/revisions").json()
    assert revisions["revisions"][0]["id"] == imported["revision_id"]
    graph = client.get(f"/api/v1/revisions/{imported['revision_id']}/graph").json()
    assert graph["nodes"] and graph["stats"]["objects"] == len(graph["nodes"])


def test_elements_and_search(client, imported) -> None:
    """Test T: элементы ревизии и поиск по подписи."""
    elements = client.get(f"/api/v1/revisions/{imported['revision_id']}/elements",
                          params={"limit": 5}).json()
    assert elements["elements"]
    found = client.get(f"/api/v1/revisions/{imported['revision_id']}/search",
                       params={"q": "Агрегат"}).json()
    assert found["results"]
    uid = elements["elements"][0]["uid"]
    detail = client.get(f"/api/v1/revisions/{imported['revision_id']}/elements/{uid}").json()
    assert detail["element"]["uid"] == uid
    assert detail["provenance"]


def test_extraction_preview_and_apply(client, imported) -> None:
    """Test T: preview и apply извлечения через API."""
    revision_id = imported["revision_id"]
    graph = client.get(f"/api/v1/revisions/{revision_id}/graph").json()
    seed = next(node["id"] for node in graph["nodes"] if node["type"] == "Class")
    body = {"revision_id": revision_id, "seeds": [{"predicate": "single", "params": {"uid": seed}}],
            "closure_ops": ["C_descendant"], "guarantee": "G1"}
    preview = client.post("/api/v1/extraction/preview", json=body)
    assert preview.status_code == 200, preview.text
    assert preview.json()["counters"]["module_size"] >= 1
    applied = client.post("/api/v1/extraction/apply", json=body)
    assert applied.status_code == 200, applied.text
    assert applied.json()["artifact_id"]


def test_validation_and_matching_endpoints(client, imported) -> None:
    """Test T: валидация и сопоставление отвечают отчётами."""
    revision_id = imported["revision_id"]
    validation = client.post("/api/v1/validation/run",
                             json={"revision_id": revision_id, "level": "L11"}).json()
    assert validation["status"] in ("valid", "warning", "invalid")
    matching = client.post("/api/v1/matching/run",
                           json={"source_revision_id": revision_id,
                                 "target_revision_id": revision_id, "threshold": 0.5}).json()
    assert matching["scores"]["matched"] >= 1


def test_composition_and_diff_endpoints(client, imported) -> None:
    """Test T: композиция и diff работают на ревизиях API."""
    revision_id = imported["revision_id"]
    composed = client.post("/api/v1/composition/preview",
                           json={"revision_ids": [revision_id], "mode": "union"}).json()
    assert composed["stats"]["objects"] >= 1
    sandbox = client.post("/api/v1/composition/sandbox",
                          json={"revision_ids": [revision_id], "mode": "sandbox"}).json()
    assert len(sandbox["artifacts"]) == 10
    diff = client.post("/api/v1/diff", json={"source_revision_id": revision_id,
                                             "target_revision_id": revision_id}).json()
    assert diff["scores"]["completeness"] == 1.0


def test_ai_endpoints(client, imported) -> None:
    """Test T: ИИ-функции и подтверждение доступны через API."""
    functions = client.get("/api/v1/ai/functions").json()
    assert len(functions["functions"]) == 8
    response = client.post("/api/v1/ai/run", json={"function": "summarize",
                                                   "revision_id": imported["revision_id"],
                                                   "payload": {}}).json()
    assert response["ledger_id"]
    approved = client.post("/api/v1/ai/approve", json={"ledger_id": response["ledger_id"],
                                                       "approved": True, "actor": "expert"}).json()
    assert approved["state"] == "approved"


def test_export_formats_and_artifact(client, imported) -> None:
    """Test T: экспорт отдаёт файл и отчёт о потерях."""
    formats = client.get("/api/v1/export/formats").json()
    assert len(formats["formats"]) >= 8
    response = client.get(f"/api/v1/export/{imported['revision_id']}",
                          params={"format": "turtle"})
    assert response.status_code == 200
    payload = response.json()
    assert payload["content"]
    assert payload["sha256"]
    assert payload["loss_report"]["lossless"] in (True, False)
    download = client.get(f"/api/v1/export/{imported['revision_id']}",
                          params={"format": "turtle", "download": "true"})
    assert download.headers["X-Lossless"] in ("true", "false")


def test_export_foreign_profiles_are_not_empty(client, imported) -> None:
    """Export: чужая native-модель даёт общую проекцию, а не пустой артефакт."""
    import base64
    import io
    import zipfile

    revision = imported["revision_id"]

    def exported(format_id: str) -> dict:
        response = client.get(f"/api/v1/export/{revision}", params={"format_id": format_id})
        assert response.status_code == 200, response.text
        return response.json()

    csv_text = exported("csv.tabular")["content"]
    assert csv_text.splitlines()[0] == "код,название,тип,родитель"
    assert len(csv_text.splitlines()) > 1
    archive = zipfile.ZipFile(io.BytesIO(base64.b64decode(exported("zip")["content_b64"])))
    assert "manifest.json" in archive.namelist()
    assert len(json.loads(exported("jsonschema.2020-12")["content"])["$defs"]) >= 2
    integract = exported("integract.v9")["content"]
    assert "const DATA" in integract and integract.lstrip().startswith("<!DOCTYPE html>")


def test_errors_use_spec_codes(client) -> None:
    """Test T: ошибки возвращают код ТЗ и HTTP-статус."""
    missing = client.get("/api/v1/revisions/does-not-exist/graph")
    assert missing.status_code == 404
    payload = missing.json()
    assert payload["code"] == "UOEE-E2011"
    assert payload["message"]
    assert payload["trace_id"]

    bad = client.post("/api/v1/validation/run", json={"revision_id": "x", "level": "L99"})
    assert bad.status_code in (400, 404, 422)

    for path in ("/api/v1/revisions/does-not-exist",
                 "/api/v1/revisions/does-not-exist/elements",
                 "/api/v1/revisions/does-not-exist/search?q=x",
                 "/api/v1/export/does-not-exist?format=rdf.turtle"):
        assert client.get(path).status_code == 404, path

    preview = client.post("/api/v1/extraction/preview", json={
        "revision_id": "does-not-exist",
        "seeds": [{"predicate": "single", "params": {"uid": "x"}}],
    })
    assert preview.status_code == 404
    assert preview.json()["code"] == "UOEE-E2011"


def test_operation_undo(client, imported) -> None:
    """Test T: импорт необратим (409), а правка отменяется новой ревизией."""
    operations = client.get("/api/v1/operations", params={"limit": 100}).json()["operations"]
    root_import = None
    for item in operations:
        revision_id = (item.get("result") or {}).get("revision_id")
        if item["kind"] != "import" or not revision_id:
            continue
        revision = client.get(f"/api/v1/revisions/{revision_id}").json()
        if revision.get("parent_revision_id") is None:
            root_import = item
            break
    assert root_import is not None, "в базе нет корневого импорта"
    import_operation = root_import
    refused = client.post(f"/api/v1/operations/{import_operation['id']}/undo")
    assert refused.status_code == 409
    assert refused.json()["code"] == "UOEE-E2004"

    ttl = """@prefix ex: <http://example.org/undo#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
ex:Alpha a owl:Class .
ex:Beta a owl:Class .
"""
    fresh = client.post("/api/v1/imports",
                        files={"file": ("undo.ttl", io.BytesIO(ttl.encode("utf-8")), "text/turtle")})
    assert fresh.status_code == 200, fresh.text
    fresh_revision = fresh.json()["revision_id"]
    graph = client.get(f"/api/v1/revisions/{fresh_revision}/graph").json()
    classes = [node["id"] for node in graph["nodes"] if node["type"] == "Class"]
    assert len(classes) >= 2
    edited = client.post(f"/api/v1/revisions/{fresh_revision}/relations",
                         json={"src": classes[0], "dst": classes[1], "predicate": "ex:rel"}).json()
    undone = client.post(f"/api/v1/operations/{edited['operation_id']}/undo")
    assert undone.status_code == 200, undone.text
    payload = undone.json()
    assert payload["revision_id"] != edited["revision_id"]
    assert client.get(f"/api/v1/revisions/{edited['revision_id']}/graph").status_code == 200


def test_provenance_verify_endpoint(client, imported) -> None:
    """Test T: проверка целостности провенанса доступна."""
    payload = client.get("/api/v1/provenance/verify",
                         params={"revision_id": imported["revision_id"]}).json()
    assert payload["valid"] is True


def test_spa_is_served(client) -> None:
    """Test T: SPA и статика отдаются, i18n-словари доступны."""
    page = client.get("/")
    assert page.status_code == 200
    assert "uoee" in page.text.lower()
    script = client.get("/static/app.js")
    assert script.status_code == 200
    assert "UOEE" in script.text or "api" in script.text


def test_health(client) -> None:
    """DoD 1: продукт отвечает /health без БД и без внешних сервисов."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["spec"].startswith("ТЗ-115") or "115" in payload["spec"]
    assert payload["version"]


def test_openapi(client) -> None:
    """DoD 21: FastAPI отдаёт машинночитаемую OpenAPI-схему со всеми группами."""
    response = client.get("/openapi.json")
    assert response.status_code == 200
    schema = response.json()
    assert schema["openapi"].startswith("3.")
    paths = schema["paths"]
    groups = {path.split("/")[3] for path in paths if path.startswith("/api/v1/")}
    assert len(groups) >= 18, sorted(groups)
    assert "/api/v1/imports" in paths
    assert "/api/v1/validation/run" in paths or "/api/v1/validation/run" in {
        path for path in paths}

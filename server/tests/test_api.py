import shutil

import pytest
from fastapi.testclient import TestClient

from mathesis_api.app import app


def bank() -> dict:
    return {
        "schema": "u3ve.bank/1.1",
        "symbols": {
            "gaz": {"role": "parameter", "unit": "MW", "range": True, "min": 0, "max": 10},
            "gain": {"role": "parameter", "unit": "EUR/MW", "range": True, "min": 0.1, "max": 2},
            "stoimost": {"role": "output", "unit": "EUR", "range": False, "min": 0, "max": 0},
        },
        "equations": [{"id": "e1", "lhs": "stoimost", "rhs": "gain*gaz", "target": "stoimost"}],
        "constraints": [],
    }


def test_health_and_version():
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["ok"] is True
        assert client.get("/api/version").json()["contract"] == "u3ve.bank/1.1"


def test_enrich_existing_bank_and_persist():
    with TestClient(app) as client:
        response = client.post("/api/analyze", json={
            "text": "Газ увеличивает стоимость.",
            "lang": "ru",
            "bank": bank(),
            "save": True,
        })
        assert response.status_code == 200
        data = response.json()
        assert data["ok"] is True
        assert data["saved"] is True
        assert data["bank"]["meta"]["deep"]["lang"] == "ru"
        assert data["summary"]["validation"]["conflicts"] == 0
        assert client.get("/api/runs").json()["items"]
        assert client.get("/api/banks/" + data["bank_id"]).status_code == 200


def test_validate_reports_conflict():
    broken = bank()
    broken["symbols"]["stoimost"]["range"] = True
    with TestClient(app) as client:
        response = client.post("/api/validate", json={"bank": broken})
        assert response.status_code == 200
        assert response.json()["ok"] is False
        assert response.json()["conflicts"]


def test_dutch_auto_detection_through_api():
    with TestClient(app) as client:
        response = client.post("/api/analyze", json={
            "text": "De nieuwe installatie verhoogt de kosten. De vraag bepaalt de prijs.",
            "lang": "auto",
            "bank": bank(),
            "save": False,
        })
        assert response.status_code == 200
        assert response.json()["lang"] == "nl"


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is needed for the headless Mathesis bridge")
def test_dutch_text_only_analyze_builds_a_bank():
    with TestClient(app) as client:
        response = client.post("/api/analyze", json={
            "text": "De nieuwe installatie verhoogt de kosten. De vraag bepaalt de prijs.",
            "lang": "auto",
            "save": False,
        })
        assert response.status_code == 200
        data = response.json()
        assert data["lang"] == "nl"
        assert data["source"] == "node"
        assert "kosten" in data["bank"]["symbols"]
        assert "prijs" in data["bank"]["symbols"]
        assert data["bank"]["equations"]

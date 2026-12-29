"""Тур §26.4: восемь шагов, демо-песочница и её идемпотентность."""
from __future__ import annotations

import json
from pathlib import Path

CONTRACTS = Path(__file__).resolve().parents[1] / "contracts"


def test_tour_contract_has_eight_steps() -> None:
    """Контракт тура: ровно восемь шагов с экраном, целью и русским текстом."""
    tour = json.loads((CONTRACTS / "tour.json").read_text(encoding="utf-8"))
    steps = tour["steps"]
    assert len(steps) == 8
    for step in steps:
        assert step["screen"] and step["target"]
        assert len(step["body_ru"]) >= 40, step["id"]
        assert len(step["body_en"]) >= 40, step["id"]


def test_demo_sandbox_is_idempotent(client) -> None:  # noqa: ANN001 - фикстура pytest
    """Демо-песочница создаётся один раз и живёт в отдельной рабочей области."""
    first = client.post("/api/v1/help/demo")
    assert first.status_code == 200
    payload = first.json()
    assert payload["created"] is True
    assert payload["workspace_id"] == "ws-demo"
    assert payload["objects"] >= 20

    second = client.post("/api/v1/help/demo").json()
    assert second["created"] is False
    assert second["revision_id"] == payload["revision_id"]


def test_demo_sandbox_does_not_touch_user_models(client) -> None:  # noqa: ANN001
    """Демо-импорт не попадает в пользовательский каталог моделей."""
    client.post("/api/v1/help/demo")
    models = client.get("/api/v1/models").json()["models"]
    assert all(model["workspace_id"] != "ws-demo" for model in models)
    demo_models = client.get("/api/v1/models", params={"workspace_id": "ws-demo"}).json()["models"]
    assert len(demo_models) == 1
    assert demo_models[0]["label"] == "Демо-тур (песочница)"

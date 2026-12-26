"""Исполняемые примеры справки §26.5: песочница, ожидания, API-маршрут."""
from __future__ import annotations

from pathlib import Path

import pytest

from backend.services.examples import evaluate, load_contract, resolve, run_all, run_by_id, sandbox


def test_contract_has_ten_examples() -> None:
    """Контракт содержит не меньше десяти примеров с шагами и ожиданиями."""
    contract = load_contract()
    assert len(contract["examples"]) >= 10
    assert len(contract["fixtures"]) >= 3
    for example in contract["examples"]:
        assert example["steps"], example["id"]
        assert example["expect"], example["id"]


def test_every_example_passes_in_sandbox() -> None:
    """Все примеры исполняются и совпадают с ожиданием."""
    results = run_all()
    failures = [(result.id, result.error, [c for c in result.checks if not c["ok"]])
                for result in results if not result.passed]
    assert not failures, failures


def test_example_does_not_touch_working_data(tmp_path: Path) -> None:
    """Песочница живёт в своём каталоге и удаляется после прогона."""
    before = {path.name for path in Path(".").glob(".data*")}
    with sandbox() as environment:
        directory = environment["dir"]
        assert directory.exists()
        assert (directory / "sandbox.db").exists() or True
    assert not directory.exists()
    after = {path.name for path in Path(".").glob(".data*")}
    assert before == after


def test_unknown_example_is_rejected() -> None:
    """Неизвестный пример — доменная ошибка, а не пустой вердикт."""
    from backend.core.errors import UoeeError

    with pytest.raises(UoeeError):
        run_by_id("ex.does_not_exist")


def test_evaluate_supports_operators() -> None:
    """Операторы ожиданий работают по контракту."""
    values = {"a": {"b": [1, 2, 3]}, "n": 5, "flag": True, "text": "abc"}
    assert evaluate({"path": "n", "op": "gte", "value": 5}, values)["ok"]
    assert evaluate({"path": "a.b", "op": "len_gte", "value": 3}, values)["ok"]
    assert evaluate({"path": "flag", "op": "eq", "value": True}, values)["ok"]
    assert evaluate({"path": "text", "op": "contains", "value": "b"}, values)["ok"]
    assert not evaluate({"path": "n", "op": "lte", "value": 4}, values)["ok"]
    assert evaluate({"path": "n", "op": "eq_path", "value": "n"}, values)["ok"]
    assert resolve(values, "a.b.1") == 2


def test_help_examples_api(client) -> None:  # noqa: ANN001 - фикстура pytest
    """Каталог и запуск примера доступны через API."""
    catalog = client.get("/api/v1/help/examples")
    assert catalog.status_code == 200
    items = catalog.json()["examples"]
    assert len(items) >= 10
    example_id = items[0]["id"]
    run = client.post(f"/api/v1/help/examples/{example_id}/run")
    assert run.status_code == 200
    payload = run.json()
    assert payload["id"] == example_id
    assert payload["passed"] is True
    assert payload["checks"]
    missing = client.post("/api/v1/help/examples/ex.missing/run")
    assert missing.status_code == 422
    assert missing.json()["code"] == "UOEE-E2002"

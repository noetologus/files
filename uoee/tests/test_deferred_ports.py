"""§1.4: граница объёма P0 — порты, ADR и честный отказ UOEE-E9010."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

from backend.core.errors import UoeeError
from backend.ports import deferred

ROOT = Path(__file__).resolve().parents[1]


def test_catalog_covers_every_deferred_rule() -> None:
    """Реестр отложенных правил и порты описывают один и тот же набор возможностей."""
    status = json.loads((ROOT / "contracts" / "registry-status.json").read_text(encoding="utf-8"))
    rules = [rule for rule in status["rules"] if rule["status"] == "deferred"]
    assert rules, "реестр потерял отложенные правила §1.4"
    assert all(rule["reason_ru"].strip() for rule in rules)
    assert all(rule["milestone"].strip() for rule in rules)
    catalog = deferred.catalog()
    assert catalog["count"] == len(deferred.CAPABILITIES) == 10
    assert {item["section"] for item in catalog["capabilities"]} == {"§1.4"}


def test_every_capability_refuses_with_domain_error() -> None:
    """Каждая отложенная возможность отказывает кодом UOEE-E9010/501."""
    for capability in deferred.CAPABILITIES:
        with pytest.raises(UoeeError) as caught:
            capability.refuse("invoke")
        error = caught.value
        assert error.code == "UOEE-E9010"
        assert error.http_status == 501
        assert capability.capability_id in error.message
        assert capability.section in error.message


def test_declared_ports_exist_and_are_protocols() -> None:
    """Объявленные порты существуют и являются Protocol-интерфейсами."""
    from typing import Protocol

    for capability_id, port_name in deferred.PORTS.items():
        assert capability_id in {item.capability_id for item in deferred.CAPABILITIES}
        port = getattr(deferred, port_name)
        assert Protocol in port.__mro__ or getattr(port, "_is_protocol", False)


def test_unknown_capability_is_rejected() -> None:
    """Неизвестная возможность не выдаёт себя за существующую."""
    with pytest.raises(UoeeError) as caught:
        deferred.by_id("quantum-orchestrator")
    assert caught.value.code == "UOEE-E2002"


def test_api_lists_capabilities(client) -> None:
    """API отдаёт реестр и паспорт отложенной возможности."""
    listing = client.get("/api/v1/capabilities").json()
    assert listing["count"] == 10
    item = client.get("/api/v1/capabilities/orchestrator").json()
    assert item["implemented"] is False
    assert item["adr"] == "ADR-0008-deferred-p0-capabilities.md"


def test_adr_mentions_every_capability() -> None:
    """ADR-0008 объясняет отложение каждой возможности."""
    text = (ROOT / "docs" / "adr" / "ADR-0008-deferred-p0-capabilities.md").read_text(encoding="utf-8")
    for capability in deferred.CAPABILITIES:
        assert capability.capability_id in text, capability.capability_id


def test_gate_is_green() -> None:
    """Гейт G0.4 проходит на текущем дереве."""
    result = subprocess.run([sys.executable, "tools/deferred_check.py"], cwd=ROOT,
                            capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "граница объёма P0 §1.4 подтверждена" in result.stdout

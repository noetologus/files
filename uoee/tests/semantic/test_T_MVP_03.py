"""T-MVP-03 · Импорт DTDL (MVP B · Import, §21.2).

Критерий приёмки MVP: специфические конструкции DTDL сохранены без потерь.
"""
from __future__ import annotations

import json

from tests.semantic.support import FIXTURES, elements, passport_payload, upload

FORMATS = FIXTURES / "formats"


def test_dtdl_constructs_are_kept_in_native_payload(client) -> None:
    """Интерфейс, свойства, телеметрия, команда, enum, компонент, отношение, схема."""
    imported = upload(client, FORMATS / "dtdl_v3.json")
    revision_id = imported["revision_id"]
    page = elements(client, revision_id, limit=200)
    native = {item.get("native_type") for item in page["elements"]}
    assert {"Interface", "Property", "Telemetry", "Command"} <= native, native
    payloads = [passport_payload(client, item["uid"]) for item in page["elements"]]
    text = json.dumps(payloads, ensure_ascii=False).lower()
    for construct in ("enum", "component", "request", "telemetry"):
        assert construct in text, f"конструкция DTDL «{construct}» не сохранена"

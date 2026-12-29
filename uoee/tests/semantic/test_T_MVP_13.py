"""T-MVP-13 · Validation (MVP E · Validation, §21.2).

Критерий приёмки MVP: получается диагностический отчёт.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, upload, validate

NEGATIVE = FIXTURES / "negative"


def test_validation_gives_diagnostic_report(client) -> None:
    """Валидация отдаёт 4 бейджа, механизмы и коды ошибок с русскими сообщениями."""
    broken = upload(client, NEGATIVE / "broken_06_dangling.ttl")
    report = validate(client, broken["revision_id"], level="all")
    assert set(report["badges"]) >= {"structural", "logical_open_world",
                                      "constraint_closed_world", "data"}
    assert report["mechanisms"], "механизмы не запускались"
    diagnostics = report["findings"]
    assert diagnostics, report.keys()
    first = diagnostics[0]
    assert str(first.get("code", "")).startswith("UOEE-E")
    assert first.get("message_ru"), "нет понятного русского сообщения"
    text = client.get(f"/api/v1/validation/{broken['revision_id']}/report")
    assert text.status_code == 200
    assert "Отчёт валидации" in text.text
    assert "UOEE" in text.text or "Находок: 0" in text.text

"""T-MVP-12 · Diff (MVP D · Integration, §21.2).

Критерий приёмки MVP: видны изменения между моделями.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, upload

FORMATS = FIXTURES / "formats"


def test_diff_between_models_is_visible(client) -> None:
    """Semantic Diff показывает типизированные изменения и доступен как отчёт."""
    first = upload(client, FORMATS / "F-01_owl.ttl", name="d1.ttl")
    second = upload(client, FORMATS / "F-08_cim.ttl", name="d2.ttl")
    diff = client.post("/api/v1/diff", json={"source_revision_id": first["revision_id"],
                                             "target_revision_id": second["revision_id"]}).json()
    assert diff["changes"], diff["summary"]
    assert {item["change_type"] for item in diff["changes"]}
    report = client.get("/api/v1/diff/report", params={"source_revision_id": first["revision_id"],
                                                       "target_revision_id": second["revision_id"]})
    assert report.status_code == 200, report.text[:300]
    assert report.text.strip()

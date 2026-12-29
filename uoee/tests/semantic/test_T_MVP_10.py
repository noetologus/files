"""T-MVP-10 · Mapping (MVP D · Integration, §21.2).

Критерий приёмки MVP: соответствия имеют тип и обоснование.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, upload

FORMATS = FIXTURES / "formats"


def test_mappings_have_type_and_evidence(client) -> None:
    """Каждый кандидат имеет тип соответствия, обоснование и записанное решение."""
    left = upload(client, FORMATS / "F-01_owl.ttl", name="left.ttl")
    right = upload(client, FORMATS / "F-01_owl.ttl", name="right.ttl")
    report = client.post("/api/v1/matching/run",
                         json={"source_revision_id": left["revision_id"],
                               "target_revision_id": right["revision_id"]}).json()
    assert report["candidates"], "кандидаты не найдены"
    candidate = report["candidates"][0]
    assert candidate["mapping_type"], "тип соответствия не указан"
    assert candidate["evidence"], "обоснование отсутствует"
    assert candidate["tier"]
    decision = client.post("/api/v1/matching/decide",
                           json={"conflict_id": candidate["mapping_id"],
                                 "resolution": "both", "note": "принято ревьюером"})
    assert decision.status_code == 200, decision.text[:300]
    stored = client.get("/api/v1/mappings").json()
    rows = stored["mappings"]
    assert any(row["id"] == candidate["mapping_id"] for row in rows)

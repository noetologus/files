"""T-MVP-11 · Composition (MVP D · Integration, §21.2).

Критерий приёмки MVP: создаётся отдельная интегрированная версия.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_composition_creates_integrated_version(client) -> None:
    """Композиция создаёт отдельную версию, исходные модели не меняются."""
    left = upload(client, FORMATS / "F-01_owl.ttl", name="c1.ttl")
    right = upload(client, FORMATS / "F-08_cim.ttl", name="c2.ttl")
    preview = client.post("/api/v1/composition/preview",
                          json={"revision_ids": [left["revision_id"], right["revision_id"]],
                                "mode": "union"}).json()
    assert preview["stats"]["objects"] >= 2
    applied = client.post("/api/v1/composition/apply",
                          json={"revision_ids": [left["revision_id"], right["revision_id"]],
                                "mode": "union"})
    assert applied.status_code in (200, 201), applied.text[:300]
    result = applied.json()
    assert result["revision_id"] not in {left["revision_id"], right["revision_id"]}
    assert elements(client, result["revision_id"], limit=100)["total"] >= 2
    for original in (left["revision_id"], right["revision_id"]):
        assert client.get(f"/api/v1/revisions/{original}").status_code == 200

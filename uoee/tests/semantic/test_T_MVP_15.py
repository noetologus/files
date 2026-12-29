"""T-MVP-15 · Provenance (MVP D · Integration, §21.2).

Критерий приёмки MVP: можно восстановить источник каждого элемента.
"""
from __future__ import annotations

import json

from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_provenance_leads_to_source(client) -> None:
    """Каждый элемент ведёт к файлу-источнику, native_id и ревизии; цепочка проверяется."""
    imported = upload(client, FORMATS / "F-01_owl.ttl", name="prov.ttl")
    revision_id = imported["revision_id"]
    uid = elements(client, revision_id, type="Class", limit=5)["elements"][0]["uid"]
    chain = client.get(f"/api/v1/elements/{uid}/provenance").json()
    import hashlib

    digest = hashlib.sha256((FORMATS / "F-01_owl.ttl").read_bytes()).hexdigest()
    assert chain["source"]["sha256"] == digest, chain.get("source")
    assert chain.get("native_id") or chain.get("records")
    assert client.get("/api/v1/provenance/verify").json()["valid"] is True

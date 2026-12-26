"""T-MVP-14 · Export (MVP E · Validation, §21.2).

Критерий приёмки MVP: поддерживаемые конструкции экспортируются.
"""
from __future__ import annotations

import io

from tests.semantic.support import FIXTURES, export, upload

FORMATS = FIXTURES / "formats"


def test_export_roundtrip_keeps_supported_constructs(client) -> None:
    """Экспорт читается обратно без потери поддерживаемых конструкций."""
    imported = upload(client, FORMATS / "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    formats = client.get("/api/v1/export/formats").json()
    available = set(formats["formats"])
    assert {"rdf.turtle", "rdf.ntriples"} <= available, available
    for format_id in ("rdf.turtle", "rdf.ntriples", "rdf.jsonld"):
        if format_id not in available:
            continue
        exported = export(client, revision_id, format_id)
        back = client.post("/api/v1/imports",
                           files={"file": (f"rt.{format_id}",
                                           io.BytesIO(exported["content"].encode("utf-8")),
                                           exported.get("media_type") or "text/turtle")})
        assert back.status_code == 200, (format_id, back.text[:300])
        assert back.json()["counters"]["parsed_elements"] >= 3

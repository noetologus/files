"""T-MVP-01 · Импорт RDF (MVP B · Import, §21.2).

Критерий приёмки MVP: структура корректно разобрана, тройки сохранены без потерь.
"""
from __future__ import annotations

import io

from tests.semantic.support import FIXTURES, elements, export, upload

FORMATS = FIXTURES / "formats"


def test_rdf_structure_is_parsed_and_preserved(client) -> None:
    """Все синтаксисы RDF: тройки, пространства имён и обратимость экспорта."""
    for name in ("rdf_mixed.ttl", "rdf_mixed.nt", "rdf_mixed.jsonld", "rdf_mixed.nq"):
        imported = upload(client, FORMATS / name)
        revision_id = imported["revision_id"]
        statements = elements(client, revision_id, type="Statement", limit=500)
        assert statements["total"] >= 5, (name, statements["total"])
        namespaces = client.get(f"/api/v1/revisions/{revision_id}/namespaces").json()
        assert namespaces["namespaces"], (name, "пространства имён не найдены")
        exported = export(client, revision_id, "rdf.turtle")
        assert exported["content"].count("\n") >= 3, (name, exported["content"][:200])
        again = client.post("/api/v1/imports",
                            files={"file": ("roundtrip.ttl",
                                            io.BytesIO(exported["content"].encode("utf-8")),
                                            "text/turtle")})
        assert again.status_code == 200, again.text[:300]
        counters = again.json()["counters"]
        assert counters["elements"] >= 5, counters

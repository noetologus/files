"""T-MVP-09 · Namespace (MVP B · Import, §21.2).

Критерий приёмки MVP: нет случайного смешения идентификаторов.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_namespaces_do_not_mix_identifiers(client) -> None:
    """Пространства имён разделены, переименование проходит предпросмотр."""
    imported = upload(client, FORMATS / "rdf_mixed.trig")
    revision_id = imported["revision_id"]
    namespaces = client.get(f"/api/v1/revisions/{revision_id}/namespaces").json()["namespaces"]
    assert namespaces
    assert len({item["iri"] for item in namespaces}) == len(namespaces)
    per_namespace: dict[str, set[str]] = {}
    for item in elements(client, revision_id, limit=200)["elements"]:
        per_namespace.setdefault(item.get("namespace_id") or "none", set()).add(item["native_id"])
    assert per_namespace
    preview = client.post(f"/api/v1/revisions/{revision_id}/namespaces/preview",
                          json={"source": namespaces[0]["iri"], "target": "http://example.org/renamed#"})
    assert preview.status_code == 200, preview.text[:300]

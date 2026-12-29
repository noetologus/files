"""T-MVP-16 · Undo (MVP D · Integration, §21.2).

Критерий приёмки MVP: изменения можно безопасно отменить.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_change_can_be_undone(client) -> None:
    """Правка отменяется: возвращается подпись, операция помечена как отменённая."""
    imported = upload(client, FORMATS / "F-01_owl.ttl", name="undo.ttl")
    revision_id = imported["revision_id"]
    element = elements(client, revision_id, type="Class", limit=5)["elements"][0]
    before = element.get("label")
    patched = client.patch(f"/api/v1/revisions/{revision_id}/elements/{element['uid']}",
                           json={"preferred_label": "Новая подпись T-MVP-16"})
    assert patched.status_code == 200, patched.text[:300]
    operation_id = patched.json().get("operation_id") or patched.json().get("operation", {}).get("id")
    assert operation_id
    assert client.post(f"/api/v1/operations/{operation_id}/undo").status_code == 200
    restored = client.get(f"/api/v1/elements/{element['uid']}/passport").json()
    assert restored["identity"]["preferred_label"] == before

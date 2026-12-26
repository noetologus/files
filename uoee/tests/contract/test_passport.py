"""Паспорт §8: семь блоков и поиск ревизии без явного параметра."""
from __future__ import annotations

BLOCKS = ("identity", "payload", "relations", "provenance", "validation", "mapping", "flags")


def _uid(client, revision_id: str, native_suffix: str) -> str:
    response = client.get(f"/api/v1/revisions/{revision_id}/elements")
    assert response.status_code == 200, response.text
    elements = response.json()["elements"]
    for element in elements:
        if element["native_id"].endswith(native_suffix):
            return element["uid"]
    raise AssertionError(f"элемент {native_suffix} не найден среди {len(elements)}")


def test_passport_has_seven_blocks(client, imported) -> None:
    """Паспорт возвращает ровно семь блоков ТЗ-115 §8."""
    revision_id = imported["revision_id"]
    uid = _uid(client, revision_id, "Asset")
    response = client.get(f"/api/v1/elements/{uid}/passport", params={"revision_id": revision_id})
    assert response.status_code == 200, response.text
    body = response.json()
    for block in BLOCKS:
        assert block in body, block
    assert body["identity"]["canonical_type"] == "Class"
    assert body["identity"]["preferred_label"]
    assert body["revision_id"] == revision_id
    assert body["uid"] == uid
    assert isinstance(body["provenance"], dict)


def test_passport_finds_revision_without_parameter(client, imported) -> None:
    """Без revision_id паспорт ищет ревизию, содержащую элемент."""
    revision_id = imported["revision_id"]
    uid = _uid(client, revision_id, "Unit")
    response = client.get(f"/api/v1/elements/{uid}/passport")
    assert response.status_code == 200, response.text
    assert response.json()["revision_id"] == revision_id


def test_passport_unknown_element(client, imported) -> None:
    """Неизвестный элемент даёт UOEE-E2007 (404)."""
    response = client.get("/api/v1/elements/00000000-0000-0000-0000-000000000000/passport",
                          params={"revision_id": imported["revision_id"]})
    assert response.status_code == 404
    assert response.json()["code"] == "UOEE-E2007"

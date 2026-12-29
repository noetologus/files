"""T-MVP-05 · Несколько источников (MVP B · Import, §21.2).

Критерий приёмки MVP: модели сохраняют раздельную идентичность.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_two_sources_keep_separate_identity(client) -> None:
    """Разные модели, ревизии и uid при совпадающих native_id."""
    first = upload(client, FORMATS / "F-01_owl.ttl", name="a.ttl")
    second = upload(client, FORMATS / "F-08_cim.ttl", name="b.ttl")
    assert first["model_id"] != second["model_id"], "источники слились в одну модель"
    left = {item["native_id"]: item["uid"]
            for item in elements(client, first["revision_id"], limit=100)["elements"]}
    right = {item["native_id"]: item["uid"]
             for item in elements(client, second["revision_id"], limit=100)["elements"]}
    shared = set(left) & set(right)
    assert all(left[key] != right[key] for key in shared), "uid смешаны между моделями"
    assert set(left) - set(right), "модели должны различаться составом"
    assert first["source_id"] != second["source_id"]

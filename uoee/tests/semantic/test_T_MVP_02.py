"""T-MVP-02 · Импорт OWL (MVP B · Import, §21.2).

Критерий приёмки MVP: поддерживаемые аксиомы сохранены, RL-валидация проходит.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, upload, validate

FORMATS = FIXTURES / "formats"


def test_owl_axioms_are_preserved(client) -> None:
    """Классы, объектные и типовые свойства, подклассы и disjointWith доходят до IR."""
    imported = upload(client, FORMATS / "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    assert elements(client, revision_id, type="Class", limit=100)["total"] >= 4
    assert elements(client, revision_id, type="ObjectProperty", limit=100)["total"] >= 1
    assert elements(client, revision_id, type="DataProperty", limit=100)["total"] >= 1
    assert elements(client, revision_id, type="Axiom", limit=100)["total"] >= 1, "аксиомы не извлечены"
    report = validate(client, revision_id, level="all")
    assert report["badges"], "нет независимых бейджей"
    assert "logical_open_world" in report["mechanisms"], report["mechanisms"]
    badge = report["badges"]["logical_open_world"]
    assert badge["status"] != "invalid", badge

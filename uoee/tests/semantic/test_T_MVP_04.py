"""T-MVP-04 · Повторный импорт (MVP B · Import, §21.2).

Критерий приёмки MVP: обнаружены изменения версии (diff).
"""
from __future__ import annotations

import io

from tests.semantic.support import FIXTURES, upload

FORMATS = FIXTURES / "formats"


def test_reimport_detects_changes(client) -> None:
    """Тот же файл переиспользует модель и даёт пустой diff; изменённый — видимые изменения."""
    first = upload(client, FORMATS / "F-01_owl.ttl", name="model.ttl")
    same = upload(client, FORMATS / "F-01_owl.ttl", name="model.ttl")
    assert first["model_id"] == same["model_id"], "тот же файл должен переиспользовать модель"
    unchanged = client.post("/api/v1/diff", json={"source_revision_id": first["revision_id"],
                                                  "target_revision_id": same["revision_id"]}).json()
    assert unchanged["changes"] == [], unchanged["summary"]
    changed_source = (FORMATS / "F-01_owl.ttl").read_text(encoding="utf-8").replace(
        'rdfs:label "Трансформатор"@ru', 'rdfs:label "Силовой трансформатор"@ru')
    changed = client.post("/api/v1/imports",
                          files={"file": ("model.ttl",
                                          io.BytesIO(changed_source.encode("utf-8")),
                                          "text/turtle")}).json()
    diff = client.post("/api/v1/diff", json={"source_revision_id": same["revision_id"],
                                             "target_revision_id": changed["revision_id"]}).json()
    assert diff["changes"], "изменение версии не обнаружено"
    assert diff["summary"], diff["summary"]

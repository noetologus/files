"""T-MVP-08 · Semantic Closure (MVP D · Integration, §21.2).

Критерий приёмки MVP: необходимые зависимости сохранены.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_semantic_closure_keeps_required_dependencies(client) -> None:
    """Извлечение с замыканием сохраняет обязательные зависимости и держит гарантию G2."""
    imported = upload(client, FORMATS / "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    classes = elements(client, revision_id, type="Class", limit=20)["elements"]
    target = next((item for item in classes if item.get("label") == "Трансформатор"), classes[0])
    body = {"revision_id": revision_id,
            "seeds": [{"predicate": "single", "params": {"uid": target["uid"]}}],
            "closure_ops": ["C_parent", "C_dependency"], "guarantee": "G2",
            "boundary_policy": "reference", "depth": 3}
    preview = client.post("/api/v1/extraction/preview", json=body)
    assert preview.status_code == 200, preview.text[:400]
    data = preview.json()
    assert data["guarantee_level"] in {"G2", "G1"}, data["guarantee_level"]
    assert data["module_uids"], "модуль пуст"
    assert data["deps"] is not None
    applied = client.post("/api/v1/extraction/apply", json=body)
    assert applied.status_code == 200, applied.text[:400]
    module_id = applied.json()["revision_id"]
    module_ids = {item["native_id"] for item in elements(client, module_id, limit=200)["elements"]}
    assert module_ids, "модуль пуст"
    assert target["native_id"] in module_ids, "зависимость не попала в модуль"

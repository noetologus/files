"""Испытание D §21.2: Extraction Engine — модуль, гарантия G1/G2, границы, 0 потерь."""
from __future__ import annotations

import io

import pytest

from pathlib import Path

from tests.semantic.support import FORMATS, media_type, upload

MODEL_IRI = "http://example.org/energy"
EXTERNAL_IRI = "http://example.org/units"
MODULE_SEEDS = [
    {"predicate": "by_type", "params": {"types": ["Class"]}},
    {"predicate": "single", "params": {"native_id": MODEL_IRI}},
]
MODULE_REQUEST = {
    "seeds": MODULE_SEEDS,
    "closure_ops": ["C_parent", "C_dependency", "C_logical", "C_import"],
    "guarantee": "G2",
    "boundary_policy": "reference",
    "depth": 0,
}


@pytest.fixture()
def imported(client):
    return upload(client, FORMATS / "owl_full.owl")


def preview(client, revision_id: str, **overrides) -> dict:
    body = {"revision_id": revision_id, **MODULE_REQUEST, **overrides}
    response = client.post("/api/v1/extraction/preview", json=body)
    assert response.status_code == 200, response.text[:400]
    return response.json()


def test_dependencies_are_found(client, imported):
    revision_id = imported["revision_id"]
    payload = client.get(f"/api/v1/revisions/{revision_id}/dependencies").json()
    assert EXTERNAL_IRI in payload["external"]
    assert payload["unresolved_count"] >= 1
    assert any(edge["predicate"] in ("owl:imports", "declares") or edge["kind"] == "import"
               for edge in payload["edges"]), "объявление импорта не попало в граф зависимостей"


def test_required_axioms_survive_in_module(client, imported):
    payload = preview(client, imported["revision_id"])
    assert payload["counters"]["selected"] == 6
    assert payload["counters"]["auto_added"] >= 1
    native_ids = {row["native_id"] for row in payload["elements"]}
    assert "http://example.org/energy#Transformer" in native_ids
    assert "http://example.org/energy#Equipment" in native_ids, "родитель не добавлен замыканием"
    rules = payload["extraction_rules"]["closure_ops"]
    assert rules == ["C_parent", "C_dependency", "C_logical", "C_import"]
    assert payload["downgraded_from"] is None, "для OWL-подмножества G2 обязателен без понижения"
    assert payload["guarantee_level"] == "G2"


def test_module_is_reproducible_and_exportable(client, imported):
    revision_id = imported["revision_id"]
    first = client.post("/api/v1/extraction/apply", json={"revision_id": revision_id, **MODULE_REQUEST}).json()
    second = client.post("/api/v1/extraction/apply", json={"revision_id": revision_id, **MODULE_REQUEST}).json()
    assert first["content_hash"] == second["content_hash"], "повторный запуск обязан давать тот же хеш"
    assert first["revision_id"] != second["revision_id"]
    assert first["guarantee_level"] == "G2"
    assert first["checks"]["dangling"] == 0
    manifest = first["manifest"]
    for key in ("id", "source", "version", "manifest", "deps", "provenance",
                "extraction_rules", "checks", "guarantee_level"):
        assert key in manifest, f"в Module Artifact нет атрибута {key}"

    module_revision = first["revision_id"]
    page = client.get(f"/api/v1/revisions/{module_revision}/elements", params={"limit": 500}).json()
    types = {row["type"] for row in page["elements"]}
    assert {"Class", "Axiom"} <= types
    assert "ImportDependency" in types

    exported = client.get(f"/api/v1/export/{module_revision}", params={"format_id": "rdf.turtle"}).json()
    assert exported["bytes"] > 100
    reimport = client.post("/api/v1/imports", files={
        "file": ("module.ttl", io.BytesIO(exported["content"].encode()),
                 media_type(Path("module.ttl")))}).json()
    counters = reimport["counters"]
    assert counters["findings"] == 0, "повторный импорт модуля не должен давать ошибок"
    assert counters["unknown_constructs"] == 0, "0 необъяснимых потерь обязательно"
    assert counters["elements"] >= len(page["elements"])
    again = client.get(f"/api/v1/export/{reimport['revision_id']}",
                       params={"format_id": "rdf.turtle"}).json()
    assert again["content"] == exported["content"], "экспорт модуля теряет утверждения"


@pytest.mark.parametrize("policy,expected", [
    ("reference", "external"),
    ("include", "external"),
    ("stub", "stubs"),
    ("exclude", "excluded"),
])
def test_boundary_policies_follow_contract(client, imported, policy, expected):
    payload = preview(client, imported["revision_id"], boundary_policy=policy)
    deps = payload["deps"]
    entries = deps[expected]
    symbols = [item["symbol"] if isinstance(item, dict) else item for item in entries]
    assert symbols == [EXTERNAL_IRI]
    if policy == "exclude":
        assert payload["loss_report"]["lossless"] is False
        assert any(item["category"] == "excluded_symbol" for item in payload["loss_report"]["items"])
    if policy == "stub":
        assert payload["counters"]["external_deps"] == 0
    assert payload["blocking"] is False


def test_require_resolution_blocks_apply(client, imported):
    payload = preview(client, imported["revision_id"], boundary_policy="require_resolution")
    assert payload["blocking"] is True
    codes = [item["code"] for item in payload["diagnostics"]]
    assert "UOEE-E3006" in codes
    response = client.post("/api/v1/extraction/apply", json={
        "revision_id": imported["revision_id"], **MODULE_REQUEST,
        "boundary_policy": "require_resolution"})
    assert response.status_code == 409
    assert response.json()["code"] == "UOEE-E3006"


def test_unknown_preset_is_rejected(client, imported):
    response = client.post("/api/v1/extraction/preview", json={
        "revision_id": imported["revision_id"],
        "seeds": [{"predicate": "by_type", "params": {"types": ["Class"]}}],
        "closure_preset": "НесуществующийПресет"})
    assert response.status_code == 422
    assert response.json()["code"] == "UOEE-E2010"


def test_spec_preset_aliases_map_to_operators(client, imported):
    aliases = {"ExtendedModule": "extended", "LogicalClosure": "logical", "SemanticClosure": "logical",
               "ParentClosure": "parent", "HierarchyClosure": "parent", "DependencyClosure": "dependency",
               "ImportClosure": "import", "CustomClosure": "custom", "ExactSelection": "exact"}
    for alias in aliases:
        payload = preview(client, imported["revision_id"], closure_ops=[],
                          closure_preset=alias, guarantee="G1")
        assert payload["extraction_rules"]["closure_ops"], alias


def test_guarantee_downgrade_is_reported_for_non_owl(client):
    dtdl = upload(client, FORMATS / "dtdl_v3.json")
    body = {"revision_id": dtdl["revision_id"],
            "seeds": [{"predicate": "by_type", "params": {"types": ["Class"]}}],
            "closure_preset": "ExtendedModule", "guarantee": "G2", "boundary_policy": "reference"}
    payload = client.post("/api/v1/extraction/preview", json=body).json()
    assert payload["guarantee_level"] in ("G0", "G1")
    assert any(item["code"] == "UOEE-E3007" for item in payload["diagnostics"]), \
        "понижение гарантии обязано быть явным"
    assert payload["loss_report"]["lossless"] is False

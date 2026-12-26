"""§21.2 C: DTDL v3 — все конструкты модели цифрового двойника и обратный экспорт."""
from __future__ import annotations

import json

import pytest

from tests.semantic.support import FORMATS, elements, export, passport_payload, upload

CONSTRUCTS = [
    ("Property", "temperature", "Температура"),
    ("Telemetry", "pressure", None),
    ("Command", "reset", None),
    ("Component", "burner", None),
    ("Relationship", "room", None),
    ("Enum", "mode", None),
    ("Object", "settings", None),
    ("Map", "labels", None),
]


@pytest.fixture()
def imported(client):
    return upload(client, FORMATS / "dtdl_v3.json")


def _by_native(client, revision_id: str) -> dict[str, dict]:
    page = elements(client, revision_id, limit=300)
    return {item["native_id"]: item for item in page["elements"]}


def test_all_eight_constructs_are_present(client, imported):
    natives = _by_native(client, imported["revision_id"])
    interface = natives["dtmi:com:example:Boiler;1"]
    assert interface["type"] == "Class"
    assert interface["label"] == "Котёл"
    required = {
        "dtmi:com:example:Boiler;1#temperature",
        "dtmi:com:example:Boiler;1#pressure",
        "dtmi:com:example:Boiler;1#reset",
        "dtmi:com:example:Boiler;1#burner",
        "dtmi:com:example:Boiler;1#room",
        "dtmi:com:example:Boiler;1#mode",
        "dtmi:com:example:Boiler;1#mode::enum",
        "dtmi:com:example:Boiler;1#settings::schema",
        "dtmi:com:example:Boiler;1#labels::schema",
    }
    assert required <= set(natives), required - set(natives)


@pytest.mark.parametrize("native_type,name,label", CONSTRUCTS)
def test_construct_kinds_map_to_ir_types(client, imported, native_type, name, label):
    iri = f"dtmi:com:example:Boiler;1#{name}"
    natives = _by_native(client, imported["revision_id"])
    expected = {
        "Property": "DataProperty", "Telemetry": "DataProperty", "Command": "Function",
        "Component": "Concept", "Relationship": "ObjectProperty", "Enum": "Class",
        "Object": "Concept", "Map": "Concept",
    }[native_type]
    suffix = {"Enum": "::enum", "Object": "::schema", "Map": "::schema"}.get(native_type, "")
    item = natives[iri + suffix]
    assert item["type"] == expected
    assert item.get("native_type") == native_type
    if label:
        assert item["label"] == label


def test_telemetry_is_distinguishable_from_property(client, imported):
    payload = passport_payload(client, _by_native(client, imported["revision_id"])[
        "dtmi:com:example:Boiler;1#pressure"]["uid"])
    assert payload.get("telemetry") is True
    property_payload = passport_payload(client, _by_native(client, imported["revision_id"])[
        "dtmi:com:example:Boiler;1#temperature"]["uid"])
    assert property_payload.get("telemetry") is False
    assert property_payload.get("range") == ["double"]


def test_enum_values_survive(client, imported):
    payload = passport_payload(client, _by_native(client, imported["revision_id"])[
        "dtmi:com:example:Boiler;1#mode::enum"]["uid"])
    names = [value["name"] for value in payload.get("enum_values", [])]
    assert names == ["auto", "manual"]
    assert payload.get("valueSchema") == "string"


def test_extends_becomes_hierarchy_edge(client, imported):
    payload = client.get("/api/v1/revisions/%s/graph" % imported["revision_id"],
                         params={"limit": 200, "kinds": "hierarchy"}).json()
    assert payload["edges"], "связь extends не построена"
    external = {node["id"]: node for node in payload["nodes"]
                if node.get("native_id") == "dtmi:com:example:Device;1"}
    assert external, "внешний родительский интерфейс не показан в графе"
    node_id = next(iter(external))
    assert {edge["target"] for edge in payload["edges"]} == {node_id}
    assert external[node_id]["native_type"] == "external_reference"


def test_component_dependency_is_resolved_or_reported(client, imported):
    deps = client.get(f"/api/v1/revisions/{imported['revision_id']}/dependencies").json()
    assert "dtmi:com:example:Burner;1" in deps["external"]
    assert imported["loss_report"]["lossless"] is True


def test_export_round_trip_is_dtdl(client, imported):
    result = export(client, imported["revision_id"], "dtdl.v3")
    document = json.loads(result["content"])
    interfaces = document.get("interfaces") or [document]
    interface = next(item for item in interfaces if item.get("@id") == "dtmi:com:example:Boiler;1")
    kinds = {content.get("@type") for content in interface.get("contents", [])}
    assert {"Property", "Telemetry", "Command", "Component", "Relationship"} <= kinds
    names = {content.get("name") for content in interface.get("contents", [])}
    assert {"temperature", "pressure", "reset", "burner", "room"} <= names


def test_validation_reports_dtdl_limits(client, imported):
    report = client.post("/api/v1/validation/run",
                         json={"revision_id": imported["revision_id"], "level": "all"}).json()
    assert report["status"] in ("valid", "warning")
    assert any("DTDL" in str(item) for item in report["covered"])

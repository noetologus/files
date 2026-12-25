"""Дифференциальный тест: быстрый валидатор совпадает с эталонным jsonschema."""
from __future__ import annotations

import copy
from pathlib import Path

import pytest

from backend.ir import fastschema
from backend.ir.validate import (ir_schema, object_schema, payload_schema, validate_object_dict,
                                 validate_object_dict_reference, validate_payload_dict)
from backend.services.import_ import ImportOptions, ImportService

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "formats"
SAMPLES = ("F-01_owl.ttl", "F-04_schema.json", "F-05_table.csv", "F-03_dtdl.json")


def _fixture_objects(session, names: tuple[str, ...]) -> list[dict]:
    objects: list[dict] = []
    for name in names:
        path = FIXTURES / name
        if not path.exists():
            continue
        result = ImportService(session).import_bytes(path.read_bytes(), name, options=ImportOptions())
        document = ImportService(session).load_ir(result.revision_id)
        objects.extend(obj.to_dict() for obj in document.objects)
    return objects


def _verdicts(obj: dict) -> tuple[bool, bool]:
    return (not validate_object_dict(obj), not validate_object_dict_reference(obj))


@pytest.mark.parametrize("mutation", [
    lambda o: o.pop("native_id"),
    lambda o: o.update({"canonical_type": "NotAType"}),
    lambda o: o.update({"internal_uid": "not-a-uuid"}),
    lambda o: o.update({"native_id": ""}),
    lambda o: o.update({"validation_status": "weird"}),
    lambda o: o.update({"signature": ["dup", "dup"]}),
    lambda o: o.update({"unknown_field": 1}),
    lambda o: o.update({"version": 0}),
    lambda o: o.update({"alternative_labels": "not-a-list"}),
    lambda o: o.update({"payload": {"unexpected": True}}),
])
def test_object_verdicts_match_reference(session, mutation) -> None:
    objects = _fixture_objects(session, SAMPLES)
    assert objects, "нужны объекты из фикстур"
    for original in objects[:40]:
        mutated = copy.deepcopy(original)
        mutation(mutated)
        fast, reference = _verdicts(mutated)
        assert fast == reference, f"расхождение вердиктов для {mutated.get('canonical_type')}"


def test_fixture_objects_are_valid(session) -> None:
    objects = _fixture_objects(session, SAMPLES)
    assert objects
    for obj in objects:
        fast, reference = _verdicts(obj)
        assert fast is True
        assert reference is True


def test_payload_schema_matches_object_schema(session) -> None:
    """Payload-валидатор и объектный валидатор согласованы на корректных объектах."""
    objects = _fixture_objects(session, SAMPLES)
    without_contract = set()
    for obj in objects:
        assert validate_payload_dict(obj) == []
        schema = payload_schema(obj["canonical_type"])
        if schema is None:
            without_contract.add(obj["canonical_type"])
        else:
            assert schema["$ref"].startswith("#/$defs/Payload")
    # Контракт задаёт payload-схемы не для всех типов; такие типы пропускаются.
    assert without_contract <= {"Individual", "Concept", "Constraint", "Namespace", "Model",
                              "Module", "Relation"}


def test_fast_validator_supports_document_schema() -> None:
    """Скомпилированный валидатор работает и на полной схеме документа."""
    schema = ir_schema()
    errors = fastschema.validate(schema, {"ir_version": "1.0"})
    assert errors
    assert object_schema("Class") is not None

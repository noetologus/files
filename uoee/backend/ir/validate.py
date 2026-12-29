"""Валидация IR по контракту contracts/ir.schema.json + смысловые правила."""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from jsonschema import Draft202012Validator

from backend.core.config import SETTINGS
from backend.ir import fastschema
from backend.ir.models import CANONICAL_TYPES, EDGE_KINDS, IRDocument


@lru_cache(maxsize=1)
def ir_schema() -> dict[str, Any]:
    """Схема IR из контракта."""
    return json.loads((SETTINGS.contracts_dir / "ir.schema.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def ir_validator() -> Draft202012Validator:
    """Валидатор JSON Schema 2020-12 для документа IR."""
    return Draft202012Validator(ir_schema())


def _branch_applies(branch: dict[str, Any], canonical_type: str) -> bool:
    """Применима ли ветка allOf к объекту данного канонического типа."""
    condition = branch.get("if", {}).get("properties", {}).get("canonical_type", {})
    if "const" in condition:
        return condition["const"] == canonical_type
    if "enum" in condition:
        return canonical_type in condition["enum"]
    return True


@lru_cache(maxsize=64)
def object_validator(canonical_type: str | None = None) -> Draft202012Validator:
    """Валидатор объекта IR; для известного типа остаётся одна ветка allOf из 12."""
    schema = ir_schema()
    definition = schema["$defs"]["IRObject"]
    if canonical_type:
        definition = {**definition,
                      "allOf": [b for b in definition.get("allOf", [])
                                if _branch_applies(b, canonical_type)]}
    return Draft202012Validator({"$ref": "#/$defs/IRObject",
                                 "$defs": {**schema["$defs"], "IRObject": definition}})


@lru_cache(maxsize=64)
def object_schema(canonical_type: str | None = None) -> dict[str, Any]:
    """Схема объекта IR с единственной применимой ветвью allOf (для быстрого пути)."""
    schema = ir_schema()
    definition = schema["$defs"]["IRObject"]
    if canonical_type:
        definition = {**definition,
                      "allOf": [b for b in definition.get("allOf", [])
                                if _branch_applies(b, canonical_type)]}
    return {"$ref": "#/$defs/IRObject", "$defs": {**schema["$defs"], "IRObject": definition}}


def validate_object_dict_reference(obj: dict[str, Any]) -> list[str]:
    """Эталонная проверка объекта через jsonschema (медленная, для дифференциальных тестов)."""
    canonical_type = obj.get("canonical_type")
    validator = object_validator(canonical_type if isinstance(canonical_type, str) else None)
    return [f"{'/'.join(str(p) for p in e.path)}: {e.message}" for e in validator.iter_errors(obj)]


def validate_object_dict(obj: dict[str, Any]) -> list[str]:
    """Проверяет один объект IR быстрым валидатором (пусто = валиден)."""
    canonical_type = obj.get("canonical_type")
    schema = object_schema(canonical_type if isinstance(canonical_type, str) else None)
    return fastschema.validate(schema, obj)


def validate_document_dict(doc: dict[str, Any]) -> list[str]:
    """Проверяет документ IR целиком по схеме."""
    return [f"{'/'.join(str(p) for p in e.path)}: {e.message}" for e in ir_validator().iter_errors(doc)]


def semantic_checks(doc: IRDocument) -> list[dict[str, Any]]:
    """Смысловые проверки: типы, identity, рёбра, payload."""
    findings: list[dict[str, Any]] = []
    seen: dict[str, str] = {}
    for obj in doc.objects:
        if obj.canonical_type not in CANONICAL_TYPES:
            findings.append(
                {
                    "code": "UOEE-E7001",
                    "severity": "error",
                    "message_ru": f"Неизвестный канонический тип {obj.canonical_type} у {obj.native_id}.",
                    "element_refs": [obj.internal_uid],
                }
            )
        if obj.identity_key in seen:
            findings.append(
                {
                    "code": "UOEE-E7002",
                    "severity": "error",
                    "message_ru": f"Конфликт identity_key {obj.identity_key} внутри ревизии.",
                    "element_refs": [obj.internal_uid, seen[obj.identity_key]],
                }
            )
        seen[obj.identity_key] = obj.internal_uid
        if obj.canonical_type == "Concept" and obj.native_type == "Entity":
            findings.append(
                {
                    "code": "UOEE-E7004",
                    "severity": "error",
                    "message_ru": "Псевдоним Entity запрещён в коде: используйте Concept.",
                    "element_refs": [obj.internal_uid],
                }
            )
        if obj.canonical_type == "Axiom":
            terms = obj.payload.get("terms")
            if not isinstance(terms, list) or not terms:
                findings.append(
                    {
                        "code": "UOEE-E7004",
                        "severity": "error",
                        "message_ru": f"Аксиома {obj.native_id} без термов недопустима.",
                        "element_refs": [obj.internal_uid],
                    }
                )
            if not obj.payload.get("serialization"):
                findings.append(
                    {
                        "code": "UOEE-E7004",
                        "severity": "error",
                        "message_ru": f"Аксиома {obj.native_id} без сериализации недопустима.",
                        "element_refs": [obj.internal_uid],
                    }
                )
        if obj.canonical_type == "Mapping" and not obj.payload.get("evidence"):
            findings.append(
                {
                    "code": "UOEE-E7004",
                    "severity": "error",
                    "message_ru": f"Соответствие {obj.native_id} без доказательств недопустимо.",
                    "element_refs": [obj.internal_uid],
                }
            )
        if "stub" in obj.role_flags and not obj.payload.get("stub_of"):
            findings.append(
                {
                    "code": "UOEE-E7004",
                    "severity": "error",
                    "message_ru": f"Граничный узел {obj.native_id} без stub_of недопустим.",
                    "element_refs": [obj.internal_uid],
                }
            )
    uids = {o.internal_uid for o in doc.objects}
    for edge in doc.edges:
        if edge.kind not in EDGE_KINDS:
            findings.append(
                {
                    "code": "UOEE-E7003",
                    "severity": "error",
                    "message_ru": f"Недопустимый класс ребра {edge.kind}.",
                    "element_refs": [edge.edge_id],
                }
            )
        if edge.src_uid not in uids or edge.dst_uid not in uids:
            findings.append(
                {
                    "code": "UOEE-E7003",
                    "severity": "error",
                    "message_ru": f"Ребро {edge.edge_id} ссылается на отсутствующий объект.",
                    "element_refs": [edge.edge_id],
                }
            )
    return findings


@lru_cache(maxsize=64)
def payload_schema(canonical_type: str | None) -> dict[str, Any] | None:
    """Подсхема payload для канонического типа (None — тип без отдельного контракта)."""
    schema = ir_schema()
    for branch in schema["$defs"]["IRObject"].get("allOf", []):
        condition = branch.get("if", {}).get("properties", {}).get("canonical_type", {})
        types = [condition["const"]] if "const" in condition else condition.get("enum", [])
        if canonical_type in types:
            reference = branch["then"]["properties"]["payload"]["$ref"]
            return {"$ref": reference, "$defs": schema["$defs"]}
    return None


def validate_payload_dict(obj: dict[str, Any]) -> list[str]:
    """Проверяет payload объекта по его контракту (быстрый путь импорта)."""
    canonical_type = obj.get("canonical_type")
    schema = payload_schema(canonical_type if isinstance(canonical_type, str) else None)
    if schema is None:
        return []
    return fastschema.validate(schema, obj.get("payload", {}))


def validate_document(doc: IRDocument) -> list[dict[str, Any]]:
    """Полная валидация: схема + смысловые правила."""
    findings: list[dict[str, Any]] = []
    for obj in doc.objects:
        for message in validate_object_dict(obj.to_dict()):
            findings.append(
                {
                    "code": "UOEE-E7004",
                    "severity": "error",
                    "message_ru": f"Payload/поля объекта {obj.native_id}: {message}",
                    "element_refs": [obj.internal_uid],
                }
            )
    findings.extend(semantic_checks(doc))
    return findings


def validate_imported_document(doc: IRDocument) -> list[dict[str, Any]]:
    """Валидация импортированного документа: контракты payload + смысловые правила.

    Конверт объекта (uid, хеши, статусы, версия) строит `make_object`, он покрыт
    модульными тестами; адаптер авторизует только payload, поэтому на горячем
    пути проверяются payload-схемы, а полная схема объекта остаётся в
    `validate_document` для API-валидации и гейтов (§15.2: импорт 10k ≤ 3 s).
    """
    findings: list[dict[str, Any]] = []
    for obj in doc.objects:
        for message in validate_payload_dict(obj.to_dict()):
            findings.append(
                {
                    "code": "UOEE-E7004",
                    "severity": "error",
                    "message_ru": f"Payload объекта {obj.native_id}: {message}",
                    "element_refs": [obj.internal_uid],
                }
            )
    findings.extend(semantic_checks(doc))
    return findings

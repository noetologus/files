"""Валидация IR по контракту contracts/ir.schema.json + смысловые правила."""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from jsonschema import Draft202012Validator

from backend.core.config import SETTINGS
from backend.ir.models import CANONICAL_TYPES, EDGE_KINDS, IRDocument


@lru_cache(maxsize=1)
def ir_schema() -> dict[str, Any]:
    """Схема IR из контракта."""
    return json.loads((SETTINGS.contracts_dir / "ir.schema.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def ir_validator() -> Draft202012Validator:
    """Валидатор JSON Schema 2020-12 для документа IR."""
    return Draft202012Validator(ir_schema())


@lru_cache(maxsize=1)
def object_validator() -> Draft202012Validator:
    """Валидатор одного объекта IR ($defs/IRObject)."""
    schema = ir_schema()
    return Draft202012Validator({"$ref": "#/$defs/IRObject", "$defs": schema["$defs"]})


def validate_object_dict(obj: dict[str, Any]) -> list[str]:
    """Проверяет один объект IR, возвращает список сообщений (пусто = валиден)."""
    return [f"{'/'.join(str(p) for p in e.path)}: {e.message}" for e in object_validator().iter_errors(obj)]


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

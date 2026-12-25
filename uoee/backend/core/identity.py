"""Идентичность: uuid-v7, identity_key, content_hash объектов IR."""
from __future__ import annotations

import secrets
import time
import uuid
from typing import Any

from backend.core.hashing import hash_canonical

# Поля, которые НЕ входят в content_hash: системные и временные.
VOLATILE_FIELDS = frozenset({"internal_uid", "created_at", "updated_at", "content_hash", "version",
                             "provenance_ref", "source_model_id", "source_revision_id", "namespace_id"})


def uuid7(timestamp_ms: int | None = None) -> str:
    """Генерирует UUID v7 (время + случайность), строкой."""
    ts = int(time.time() * 1000) if timestamp_ms is None else int(timestamp_ms)
    raw = bytearray(ts.to_bytes(6, "big") + secrets.token_bytes(10))
    raw[6] = (raw[6] & 0x0F) | 0x70
    raw[8] = (raw[8] & 0x3F) | 0x80
    return str(uuid.UUID(bytes=bytes(raw)))


def uuid5_stable(name: str) -> str:
    """Детерминированный UUID для тестов и повторных импортов."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, name))


def identity_key(semantic_profile: str, namespace_iri: str | None, native_id: str) -> str:
    """Ключ идентичности: (профиль, пространство имён, native_id)."""
    return f"{semantic_profile}|{namespace_iri or ''}|{native_id}"


def content_hash(obj: dict[str, Any]) -> str:
    """Канонический хеш смыслового содержимого объекта (без uid и времени)."""
    material = {k: v for k, v in obj.items() if k not in VOLATILE_FIELDS}
    return hash_canonical(material)


def edge_content_hash(edge: dict[str, Any]) -> str:
    """Канонический хеш ребра (без edge_id)."""
    material = {k: v for k, v in edge.items() if k != "edge_id"}
    return hash_canonical(material)


def revision_hash(objects: list[dict[str, Any]], edges: list[dict[str, Any]]) -> str:
    """Хеш ревизии: сортировка по identity_key/edge_id, каноническая форма."""
    obj_material = sorted(
        (
            {
                k: v
                for k, v in obj.items()
                if k not in {"internal_uid", "created_at", "updated_at", "version"}
            }
            for obj in objects
        ),
        key=lambda o: (o.get("identity_key", ""), o.get("native_id", "")),
    )
    edge_material = sorted(
        (
            {k: v for k, v in edge.items() if k != "edge_id"}
            for edge in edges
        ),
        key=lambda e: (e.get("kind", ""), e.get("src_uid", ""), e.get("dst_uid", ""), e.get("native_predicate", "")),
    )
    return hash_canonical({"objects": obj_material, "edges": edge_material})

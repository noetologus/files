"""Идентичность: uuid-v7, identity_key, content_hash объектов IR."""
from __future__ import annotations

import secrets
import threading
import time
import uuid
from typing import Any

from backend.core.hashing import hash_canonical

# Поля, которые НЕ входят в content_hash: системные и временные.
VOLATILE_FIELDS = frozenset({"internal_uid", "created_at", "updated_at", "content_hash", "version",
                             "provenance_ref", "source_model_id", "source_revision_id", "namespace_id"})

SEMANTIC_FIELDS = ("alternative_labels", "annotations", "canonical_type", "deps_hard", "deps_soft",
                   "description", "identity_key", "native_id", "native_payload_ref", "native_type",
                   "payload", "preferred_label", "role_flags", "semantic_profile", "signature")


_RANDOM_POOL = bytearray()
_POOL_LOCK = threading.Lock()


def _random_bytes(count: int) -> bytes:
    """Случайные байты из буфера: `secrets.token_bytes` на каждый uid стоил ~40 % uuid7."""
    global _RANDOM_POOL
    with _POOL_LOCK:
        if len(_RANDOM_POOL) < count:
            _RANDOM_POOL = bytearray(secrets.token_bytes(4096))
        chunk = bytes(_RANDOM_POOL[:count])
        del _RANDOM_POOL[:count]
    return chunk


def uuid7(timestamp_ms: int | None = None) -> str:
    """Генерирует UUID v7 (время + случайность), строкой.

    Строка собирается напрямую из hex: конструктор `uuid.UUID` тратил на себя
    заметную долю импорта 10k триплетов (два uid на каждый объект IR).
    """
    ts = int(time.time() * 1000) if timestamp_ms is None else int(timestamp_ms)
    raw = bytearray(ts.to_bytes(6, "big") + _random_bytes(10))
    raw[6] = (raw[6] & 0x0F) | 0x70
    raw[8] = (raw[8] & 0x3F) | 0x80
    hexed = raw.hex()
    return f"{hexed[:8]}-{hexed[8:12]}-{hexed[12:16]}-{hexed[16:20]}-{hexed[20:]}"


def uuid5_stable(name: str) -> str:
    """Детерминированный UUID для тестов и повторных импортов."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, name))


def identity_key(semantic_profile: str, namespace_iri: str | None, native_id: str) -> str:
    """Ключ идентичности: (профиль, пространство имён, native_id)."""
    return f"{semantic_profile}|{namespace_iri or ''}|{native_id}"


def semantic_material(obj: dict[str, Any]) -> dict[str, Any]:
    """Смысловые поля объекта: без uid, времени, версии, статусов и ссылок на провенанс."""
    return {key: obj[key] for key in SEMANTIC_FIELDS if key in obj}


def content_hash(obj: dict[str, Any]) -> str:
    """Канонический хеш смыслового содержимого объекта (без uid и времени)."""
    return hash_canonical(semantic_material(obj))


def edge_content_hash(edge: dict[str, Any]) -> str:
    """Канонический хеш ребра (без edge_id)."""
    material = {k: v for k, v in edge.items() if k != "edge_id"}
    return hash_canonical(material)


def _object_material(obj: dict[str, Any], stable: dict[Any, str]) -> dict[str, Any]:
    """Материал хеша объекта: смысловые поля, зависимости — по identity_key."""
    material = semantic_material(obj)
    material.pop("content_hash", None)
    material["deps_hard"] = sorted(stable.get(item, item) for item in obj.get("deps_hard") or [])
    material["deps_soft"] = sorted(stable.get(item, item) for item in obj.get("deps_soft") or [])
    return material


def revision_hash(objects: list[dict[str, Any]], edges: list[dict[str, Any]]) -> str:
    """Хеш ревизии как корень Меркла по смысловым хешам объектов и рёбер.

    Uid, время, версия и ссылки на провенанс случайны при каждом разборе, поэтому
    в материал не входят: рёбра ссылаются на identity_key объектов. Хеш объекта
    уже посчитан при его создании, поэтому повторная сериализация всего документа
    не нужна — импорт 10k триплетов укладывается в бюджет §15.2.
    """
    stable = {obj.get("internal_uid"): obj.get("identity_key") or obj.get("native_id", "")
              for obj in objects}
    object_hashes = sorted(
        obj["content_hash"] if obj.get("content_hash") else hash_canonical(_object_material(obj, stable))
        for obj in objects
    )
    edge_hashes = sorted(
        hash_canonical({
            **{k: v for k, v in edge.items()
               if k not in {"edge_id", "provenance_ref", "src_uid", "dst_uid", "participants"}},
            "src": stable.get(edge.get("src_uid"), edge.get("src_uid")),
            "dst": stable.get(edge.get("dst_uid"), edge.get("dst_uid")),
            "participants": sorted(stable.get(item, item) for item in edge.get("participants") or []),
        })
        for edge in edges
    )
    return hash_canonical({"objects": object_hashes, "edges": edge_hashes})

"""Менеджер пространств имён (§11.2, S2-0143 / S2-0181).

Модуль чистый: анализирует `IRDocument` и не трогает хранилище. Применение
переименования идёт через операцию ревизии (`EditingService.rename_namespace`),
поэтому предпросмотр, отмена и провенанс остаются общими.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from backend.core.errors import err
from backend.ir.models import IRDocument, IRObject


def split_native(native_id: str) -> tuple[str, str]:
    """Делит native_id на пространство имён и локальное имя."""
    for sep in ("#", "/"):
        head, found, tail = native_id.rpartition(sep)
        if found and tail:
            return head + sep, tail
    if ":" in native_id:
        head, _sep, tail = native_id.rpartition(":")
        if tail and head and not head.endswith("//"):
            return head + ":", tail
    return "", native_id


def _local(native_id: str) -> str:
    return split_native(native_id)[1]


def inventory(document: IRDocument) -> dict[str, Any]:
    """Состав пространств имён: счётчики, типы, коллизии и дубли локальных имён."""
    iris = {obj.internal_uid: str(obj.payload.get("iri") or "")
            for obj in document.objects if obj.canonical_type == "Namespace"}
    buckets: dict[str, list[IRObject]] = defaultdict(list)
    for obj in document.objects:
        prefix, _name = split_native(obj.native_id)
        declared = iris.get(obj.namespace_id or "", "")
        buckets[declared or prefix or "—"].append(obj)
    items = []
    collisions: list[dict[str, Any]] = []
    for prefix, objects in sorted(buckets.items()):
        by_local: dict[str, list[str]] = defaultdict(list)
        for obj in objects:
            by_local[_local(obj.native_id)].append(obj.internal_uid)
        duplicates = {name: uids for name, uids in by_local.items() if len(uids) > 1}
        for name, uids in sorted(duplicates.items()):
            collisions.append({"namespace": prefix, "local_name": name, "uids": uids,
                               "reason_ru": "одно локальное имя объявлено несколько раз",
                               "code": "UOEE-E3002"})
        types: dict[str, int] = defaultdict(int)
        for obj in objects:
            types[obj.canonical_type] += 1
        items.append({
            "prefix": prefix,
            "iri": prefix,
            "objects": len(objects),
            "types": dict(sorted(types.items())),
            "local_names": len(by_local),
            "duplicates": sorted(duplicates),
            "declared": bool(prefix) and prefix != "—",
        })
    return {
        "revision_id": document.revision_id,
        "namespaces": items,
        "count": len(items),
        "collisions": collisions,
        "collision_count": len(collisions),
        "undeclared_objects": sum(1 for obj in document.objects
                                  if not split_native(obj.native_id)[0] or split_native(obj.native_id)[0] == ""),
    }


def _matches(native_id: str, source: str) -> bool:
    prefix, _name = split_native(native_id)
    return prefix == source or prefix == source.rstrip("#/:")


def preview_rename(document: IRDocument, *, source: str, target: str) -> dict[str, Any]:
    """Предпросмотр переименования пространства имён с проверкой коллизий."""
    if not source or not target:
        raise err("UOEE-E2002", detail="нужны source и target")
    if source == target:
        raise err("UOEE-E2002", detail="source и target совпадают")
    affected = [obj for obj in document.objects if _matches(obj.native_id, source)]
    if not affected:
        raise err("UOEE-E2002", detail=f"пространство имён не найдено: {source}")
    existing = {obj.native_id for obj in document.objects if obj not in affected}
    planned = []
    collisions = []
    for obj in affected:
        prefix, name = split_native(obj.native_id)
        new_id = (target if target.endswith(("#", "/", ":")) else target + (prefix[-1] or "#")) + name
        planned.append({"uid": obj.internal_uid, "before": obj.native_id, "after": new_id})
        if new_id in existing:
            collisions.append({"uid": obj.internal_uid, "native_id": new_id,
                               "reason_ru": "после переименования native_id совпадёт с существующим",
                               "code": "UOEE-E3002"})
    return {
        "revision_id": document.revision_id,
        "source": source,
        "target": target,
        "affected": len(affected),
        "objects": planned[:200],
        "truncated": len(planned) > 200,
        "collisions": collisions,
        "collision_count": len(collisions),
        "safe": not collisions,
        "note_ru": "Переименование меняет только пространство имён; локальные имена и связи сохраняются.",
    }


def rename_objects(objects: list[IRObject], *, source: str, target: str) -> tuple[list[IRObject], int]:
    """Возвращает новые объекты с переименованным пространством имён."""
    from dataclasses import replace

    updated: list[IRObject] = []
    changed = 0
    for obj in objects:
        if not _matches(obj.native_id, source):
            updated.append(obj)
            continue
        prefix, name = split_native(obj.native_id)
        separator = prefix[-1] if prefix and prefix[-1] in "#/:" else "#"
        new_prefix = target if target.endswith(("#", "/", ":")) else target + separator
        updated.append(replace(obj, native_id=new_prefix + name, namespace_id=new_prefix))
        changed += 1
    return updated, changed

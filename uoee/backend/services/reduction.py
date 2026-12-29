"""Ассистент сокращения моделей (§11.2, S2-0129).

Чистый модуль: предлагает элементы-кандидаты на удаление с причиной, риском и
оценкой влияния. Ничего не удаляет сам — применение идёт операцией `remove`,
поэтому предпросмотр, отмена и провенанс остаются общими.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument

DEPRECATED_FLAGS = ("deprecated", "obsolete", "archived")
PROTECTED_TYPES = ("Axiom", "Constraint", "Rule", "Shape", "Mapping", "Evidence", "ProvenanceRecord")


def _signature_map(document: IRDocument) -> dict[tuple[str, str], list[str]]:
    buckets: dict[tuple[str, str], list[str]] = defaultdict(list)
    for obj in document.objects:
        label = (obj.preferred_label or "").strip().lower()
        if label:
            buckets[(obj.canonical_type, label)].append(obj.internal_uid)
    return buckets


def proposals(document: IRDocument, index: GraphIndex | None = None,
              limit: int = 200) -> dict[str, Any]:
    """Список предложений по сокращению модели с причиной и риском."""
    graph = index or GraphIndex(document)
    by_uid = document.by_uid()
    degree: dict[str, int] = {}
    for obj in document.objects:
        degree[obj.internal_uid] = (len(graph.out_edges.get(obj.internal_uid, []))
                                    + len(graph.in_edges.get(obj.internal_uid, [])))
    items: list[dict[str, Any]] = []

    def add(uid: str, reason: str, risk: str, action_ru: str, category: str,
            removable: bool = True) -> None:
        obj = by_uid.get(uid)
        if obj is None:
            return
        items.append({
            "uid": uid,
            "native_id": obj.native_id,
            "label": obj.preferred_label or obj.native_id,
            "type": obj.canonical_type,
            "category": category,
            "reason_ru": reason,
            "risk": risk,
            "action_ru": action_ru,
            "removable": removable,
            "degree": degree.get(uid, 0),
        })

    for obj in document.objects:
        payload = obj.payload or {}
        flags = {str(flag).lower() for flag in payload.get("flags", []) or []}
        if flags & set(DEPRECATED_FLAGS):
            add(obj.internal_uid, "элемент помечен как устаревший",
                "низкий", "удалить или перенести в архивную ветку", "deprecated")
        if degree.get(obj.internal_uid, 0) == 0 and obj.canonical_type not in PROTECTED_TYPES:
            add(obj.internal_uid, "элемент не связан ни одним ребром",
                "средний", "проверить паспорт и удалить, если элемент лишний", "orphan")
        if not (obj.preferred_label or "").strip() and obj.canonical_type in ("Class", "Individual"):
            add(obj.internal_uid, "у элемента нет подписи",
                "низкий", "добавить подпись или объединить с дублем", "no_label")

    for (canonical_type, label), uids in sorted(_signature_map(document).items()):
        if len(uids) < 2:
            continue
        keep = max(uids, key=lambda uid: degree.get(uid, 0))
        for uid in uids:
            if uid == keep:
                continue
            add(uid, f"дубль подписи «{label}» у типа {canonical_type}",
                "средний", "слить с элементом-эталоном и удалить дубль", "duplicate")

    items.sort(key=lambda item: (item["category"], -item["degree"], item["uid"]))
    truncated = len(items) > limit
    shown = items[:limit]
    by_category: dict[str, int] = defaultdict(int)
    for item in items:
        by_category[item["category"]] += 1
    removable = [item for item in items if item["removable"]]
    return {
        "revision_id": document.revision_id,
        "items": shown,
        "count": len(items),
        "truncated": truncated,
        "by_category": dict(sorted(by_category.items())),
        "removable_uids": [item["uid"] for item in removable[:limit]],
        "objects": len(document.objects),
        "reduction_ratio": round(len(removable) / max(1, len(document.objects)), 4),
        "note_ru": "Предложения не меняют модель: удаление выполняется операцией remove "
                   "с предпросмотром и возможностью отмены.",
    }

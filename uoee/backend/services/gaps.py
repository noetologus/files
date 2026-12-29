"""Реестр неподдерживаемых элементов (§11.2): что среда не представляет без потерь.

Реестр собирает три источника потерь: аксиомы вне поддерживаемого профиля,
элементы вне канонических видов IR и пробелы адаптера формата источника. Каждый
пункт несёт причину и предложенное действие, поэтому пользователь видит не
только «не поддержано», но и что делать дальше.
"""
from __future__ import annotations

from typing import Any, Iterable

from backend.ir.models import CANONICAL_TYPES
from backend.services.locality import SUPPORTED_AXIOMS, AxiomView, unsupported_axioms

ACTION_RU = {
    "axiom": "Сохранить аксиому как комментарий провенанса или исключить из модуля.",
    "type": "Сопоставить элемент вручную или пометить как внешний.",
    "adapter": "Загрузить формат повторно после нормализации или принять потерю осознанно.",
}
ACTION_EN = {
    "axiom": "Keep the axiom as a provenance comment or exclude it from the module.",
    "type": "Map the element manually or mark it as external.",
    "adapter": "Reload the format after normalization or accept the loss explicitly.",
}


def _axiom_items(index: Any, limit: int) -> list[dict[str, Any]]:
    axioms = []
    for uid in index.by_type.get("Axiom", []):
        payload = index.objects[uid].payload or {}
        axioms.append(AxiomView(uid=uid, axiom_type=str(payload.get("axiom_type", "")),
                                terms=tuple(payload.get("terms", [])),
                                serialization=str(payload.get("serialization", ""))))
    items = []
    for axiom in unsupported_axioms(axioms)[:limit]:
        items.append({
            "kind": "axiom", "uid": axiom.uid, "construct": axiom.axiom_type,
            "severity": "warning",
            "reason_ru": f"Аксиома {axiom.axiom_type} вне поддерживаемого профиля "
                         f"({len(SUPPORTED_AXIOMS)} видов аксиом).",
            "reason_en": f"Axiom {axiom.axiom_type} is outside the supported profile.",
            "action_ru": ACTION_RU["axiom"], "action_en": ACTION_EN["axiom"],
            "sample": axiom.serialization[:200],
        })
    return items


def _type_items(index: Any, limit: int) -> list[dict[str, Any]]:
    items = []
    for uid, obj in index.objects.items():
        if obj.canonical_type in CANONICAL_TYPES:
            continue
        items.append({
            "kind": "type", "uid": uid, "construct": obj.canonical_type or "unknown",
            "severity": "warning",
            "reason_ru": f"Вид элемента {obj.canonical_type!r} не входит в канонические виды IR.",
            "reason_en": f"Element kind {obj.canonical_type!r} is not a canonical IR type.",
            "action_ru": ACTION_RU["type"], "action_en": ACTION_EN["type"],
            "sample": str(obj.native_id or "")[:200],
        })
        if len(items) >= limit:
            break
    return items


def _adapter_items(capabilities: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    items = []
    for adapter in capabilities:
        adapter_id = str(adapter.get("adapter_id", ""))
        formats = ", ".join(adapter.get("formats", []) or [])
        for construct in adapter.get("unsupported_constructs", []) or []:
            items.append({
                "kind": "adapter", "uid": adapter_id, "construct": construct,
                "severity": "info",
                "reason_ru": f"Адаптер {adapter_id} не переносит «{construct}».",
                "reason_en": f"Adapter {adapter_id} does not carry “{construct}”.",
                "action_ru": ACTION_RU["adapter"], "action_en": ACTION_EN["adapter"],
                "sample": formats,
            })
        for construct in adapter.get("partial_constructs", []) or []:
            items.append({
                "kind": "adapter", "uid": adapter_id, "construct": construct,
                "severity": "info",
                "reason_ru": f"Адаптер {adapter_id} переносит «{construct}» частично.",
                "reason_en": f"Adapter {adapter_id} carries “{construct}” partially.",
                "action_ru": ACTION_RU["adapter"], "action_en": ACTION_EN["adapter"],
                "sample": formats,
            })
    return items


def _diagnostic_items(diagnostics: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Потери, зафиксированные при разборе источника (код UOEE-E1007)."""
    items = []
    for diagnostic in diagnostics:
        if diagnostic.get("code") != "UOEE-E1007":
            continue
        refs = diagnostic.get("element_refs") or []
        construct = str(refs[0]) if refs else "unknown"
        items.append({
            "kind": "source", "uid": "", "construct": construct,
            "severity": str(diagnostic.get("severity") or "warning"),
            "reason_ru": str(diagnostic.get("message_ru") or ""),
            "reason_en": f"Construct {construct} was not carried into IR.",
            "action_ru": ACTION_RU["adapter"], "action_en": ACTION_EN["adapter"],
            "sample": "",
        })
    return items


def unsupported_registry(index: Any, capabilities: Iterable[dict[str, Any]] = (),
                         diagnostics: Iterable[dict[str, Any]] = (),
                         limit: int = 200) -> dict[str, Any]:
    """Сводный реестр неподдерживаемых элементов по ревизии, источнику и адаптерам."""
    items = (_diagnostic_items(diagnostics) + _axiom_items(index, limit)
             + _type_items(index, limit) + _adapter_items(capabilities))
    by_kind: dict[str, int] = {}
    by_construct: dict[str, int] = {}
    for item in items:
        by_kind[item["kind"]] = by_kind.get(item["kind"], 0) + 1
        by_construct[item["construct"]] = by_construct.get(item["construct"], 0) + 1
    return {
        "items": items[:limit],
        "count": len(items),
        "by_kind": dict(sorted(by_kind.items())),
        "by_construct": dict(sorted(by_construct.items(), key=lambda pair: (-pair[1], pair[0]))),
        "truncated": len(items) > limit,
    }

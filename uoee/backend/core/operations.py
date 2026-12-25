"""Контракт операции §6: машина состояний, хеши, инверсия изменений."""
from __future__ import annotations

from enum import StrEnum
from typing import Any, Iterable

from backend.core.errors import err
from backend.core.hashing import canonical_json, sha256_hex

ALGORITHM_VERSION = "uoee-ops/1.0"


class State(StrEnum):
    """Состояния операции (закрытый набор §6.1)."""

    CREATED = "CREATED"
    PREVIEWING = "PREVIEWING"
    PREVIEWED = "PREVIEWED"
    APPLYING = "APPLYING"
    APPLIED = "APPLIED"
    VERIFYING = "VERIFYING"
    VERIFIED = "VERIFIED"
    COMMITTED = "COMMITTED"
    FAILED = "FAILED"
    UNDONE = "UNDONE"
    ROLLED_BACK = "ROLLED_BACK"
    CANCELLED = "CANCELLED"


TRANSITIONS: dict[State, frozenset[State]] = {
    State.CREATED: frozenset({State.PREVIEWING, State.FAILED, State.CANCELLED}),
    State.PREVIEWING: frozenset({State.PREVIEWED, State.FAILED, State.CANCELLED}),
    State.PREVIEWED: frozenset({State.APPLYING, State.UNDONE, State.FAILED, State.CANCELLED}),
    State.APPLYING: frozenset({State.APPLIED, State.FAILED, State.CANCELLED}),
    State.APPLIED: frozenset({State.VERIFYING, State.UNDONE, State.FAILED}),
    State.VERIFYING: frozenset({State.VERIFIED, State.FAILED}),
    State.VERIFIED: frozenset({State.COMMITTED, State.UNDONE, State.FAILED}),
    State.COMMITTED: frozenset({State.UNDONE}),
    State.UNDONE: frozenset({State.ROLLED_BACK, State.APPLYING}),
    State.ROLLED_BACK: frozenset(),
    State.FAILED: frozenset({State.PREVIEWING}),
    State.CANCELLED: frozenset(),
}

# Операции, создающие ревизию (мутации модели).
REVISION_OPS = frozenset(
    {
        "import",
        "extract",
        "compose",
        "edit.bulk",
        "edit.relation",
        "edit.delete",
        "branch.create",
        "branch.merge",
        "snapshot",
        "rollback",
        "map.decide",
        "replace",
        "remove",
        "deprecate",
    }
)
VIEW_OPS = frozenset({"hide", "filter", "compare", "understand.query", "inspect", "map.candidates"})


def check_transition(current: State, target: State, op_id: str = "-") -> State:
    """Проверяет допустимость перехода, иначе ошибка UOEE-E2001."""
    if target not in TRANSITIONS[current]:
        raise err("UOEE-E2001", op_id=op_id, state=str(current), target=str(target))
    return target


def preview_hash(input_revisions: Iterable[str], params: dict[str, Any]) -> str:
    """I-2: хеш предпросмотра от (ревизии, параметры, версия алгоритма)."""
    material = {
        "input_revisions": sorted(str(r) for r in input_revisions),
        "params": params,
        "algorithm_version": ALGORITHM_VERSION,
    }
    return sha256_hex(canonical_json(material))


def applied_hash(result: dict[str, Any], revision_id: str | None) -> str:
    """I-6: хеш результата применения (детерминизм)."""
    return sha256_hex(canonical_json({"result": result, "revision": revision_id}))


def invert_change(change: dict[str, Any]) -> dict[str, Any]:
    """Строит обратное изменение для undo (I-4)."""
    kind = change["change_type"]
    inverse_kind = {
        "add": "remove",
        "remove": "add",
        "update": "update",
        "edge_add": "edge_remove",
        "edge_remove": "edge_add",
        "edge_added": "edge_removed",
        "edge_removed": "edge_added",
        "edge_edited": "edge_edited",
        "element_added": "element_removed",
        "element_removed": "element_added",
        "element_edited": "element_edited",
        "flag": "unflag",
        "unflag": "flag",
        "namespace_renamed": "namespace_renamed",
    }.get(kind)
    if inverse_kind is None:
        raise err("UOEE-E2004", kind=kind)
    inverse = {
        "change_type": inverse_kind,
        "target_uid": change["target_uid"],
        "before": change.get("after"),
        "after": change.get("before"),
        "ordinal": change.get("ordinal", 0),
    }
    if "edge" in change:
        inverse["edge"] = change["edge"]
    return inverse


def invert_changeset(changes: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Инвертирует набор изменений в обратном порядке."""
    ordered = sorted(changes, key=lambda c: c.get("ordinal", 0), reverse=True)
    return [invert_change(c) for c in ordered]


def requires_loss_report(kind: str) -> bool:
    """I-7: операции с потенциальной потерей семантики."""
    return kind not in {"extract", "compose", "export", "edit.delete", "branch.merge", "replace", "remove"}

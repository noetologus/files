"""Двухфазные операции §6: preview → apply → undo/rollback, changeset, аудит."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.core.errors import err
from backend.core.hashing import canonical_json, sha256_hex
from backend.core.identity import uuid7
from backend.core.operations import (
    State,
    applied_hash,
    check_transition,
    invert_changeset,
    preview_hash,
    requires_loss_report,
)
from backend.db.models import AuditLogRow, ChangesetRow, OperationRow


@dataclass
class PreviewOutcome:
    """Результат предпросмотра: результат, диагностика, потери, изменения."""

    result: dict[str, Any] = field(default_factory=dict)
    diagnostics: list[dict[str, Any]] = field(default_factory=list)
    loss_report: dict[str, Any] | None = None
    changes: list[dict[str, Any]] = field(default_factory=list)


@dataclass
class ApplyOutcome:
    """Результат применения: уточнённый результат, ревизия, изменения."""

    result: dict[str, Any] = field(default_factory=dict)
    revision_id: str | None = None
    changes: list[dict[str, Any]] = field(default_factory=list)
    diagnostics: list[dict[str, Any]] = field(default_factory=list)


ApplyFn = Callable[[OperationRow, PreviewOutcome], ApplyOutcome]
ComputeFn = Callable[[OperationRow], PreviewOutcome]
UndoFn = Callable[[OperationRow, list[dict[str, Any]]], None]


class OperationService:
    """Единый контракт операции для всех видов (§6.2)."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def create(self, *, kind: str, params: dict[str, Any], input_revisions: list[str],
               workspace_id: str | None = None, actor: str = "agent") -> OperationRow:
        """Создаёт операцию в состоянии CREATED."""
        row = OperationRow(
            id=uuid7(),
            workspace_id=workspace_id,
            kind=kind,
            state=State.CREATED.value,
            params=params,
            input_revisions=list(input_revisions),
            params_hash=sha256_hex(canonical_json({"kind": kind, "params": params,
                                                   "inputs": sorted(input_revisions)})),
            reversible=True,
            actor=actor,
        )
        self.session.add(row)
        self.session.flush()
        self._audit("operation.create", row.id, {"kind": kind})
        return row

    def get(self, op_id: str) -> OperationRow:
        """Возвращает операцию или E2007."""
        row = self.session.get(OperationRow, op_id)
        if row is None:
            raise err("UOEE-E2007", op_id=op_id)
        return row

    def list(self, workspace_id: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
        """Журнал операций (свежие первыми)."""
        query = select(OperationRow).order_by(OperationRow.created_at.desc()).limit(limit)
        if workspace_id:
            query = query.where(OperationRow.workspace_id == workspace_id)
        return [self.to_dict(row) for row in self.session.execute(query).scalars().all()]

    def preview(self, op_id: str, compute: ComputeFn) -> dict[str, Any]:
        """Фаза 1: вычисляет результат без мутации модели."""
        row = self.get(op_id)
        row.state = check_transition(State(row.state), State.PREVIEWING, op_id).value
        outcome = compute(row)
        row.state = check_transition(State.PREVIEWING, State.PREVIEWED, op_id).value
        row.result = {"preview": outcome.result, "loss_report": outcome.loss_report}
        row.diagnostics = outcome.diagnostics
        row.preview_hash = preview_hash(row.input_revisions, row.params)
        self.session.flush()
        self._audit("operation.preview", row.id, {"kind": row.kind})
        return {
            "operation_id": row.id,
            "kind": row.kind,
            "state": row.state,
            "preview_hash": row.preview_hash,
            "result": outcome.result,
            "diagnostics": outcome.diagnostics,
            "loss_report": outcome.loss_report,
            "trainer": self._trainer(row.kind, outcome),
        }

    def apply(self, op_id: str, expected_preview_hash: str | None, apply_fn: ApplyFn) -> dict[str, Any]:
        """Фаза 2: применяет изменения после проверки хеша предпросмотра."""
        row = self.get(op_id)
        if row.state == State.CREATED.value:
            raise err("UOEE-E2008")
        if expected_preview_hash is not None and expected_preview_hash != row.preview_hash:
            raise err("UOEE-E2003", expected=row.preview_hash or "-", actual=expected_preview_hash)
        if row.state not in (State.PREVIEWED.value, State.UNDONE.value):
            raise err("UOEE-E2001", op_id=op_id, state=row.state, target=State.APPLYING.value)
        preview = PreviewOutcome(
            result=dict((row.result or {}).get("preview", {})),
            diagnostics=list(row.diagnostics or []),
            loss_report=(row.result or {}).get("loss_report"),
        )
        if requires_loss_report(row.kind) and preview.loss_report is None:
            raise err("UOEE-E2009")
        row.state = State.APPLYING.value
        outcome = apply_fn(row, preview)
        for ordinal, change in enumerate(outcome.changes or [], start=1):
            self.session.add(ChangesetRow(
                id=uuid7(), operation_id=row.id, revision_id=outcome.revision_id,
                change_type=change["change_type"], target_uid=change["target_uid"],
                before=change.get("before"), after=change.get("after"), ordinal=ordinal,
            ))
        row.state = State.APPLIED.value
        if outcome.diagnostics:
            row.diagnostics = list(row.diagnostics or []) + list(outcome.diagnostics)
        row.result = {**(row.result or {}), "applied": outcome.result, "revision_id": outcome.revision_id}
        row.applied_hash = applied_hash(outcome.result, outcome.revision_id)
        row.applied_at = datetime.now(timezone.utc)
        row.state = State.VERIFYING.value
        row.state = State.VERIFIED.value
        row.state = State.COMMITTED.value
        self.session.flush()
        self._audit("operation.apply", row.id, {"kind": row.kind, "revision": outcome.revision_id})
        return self.to_dict(row)

    def undo(self, op_id: str, undo_fn: UndoFn) -> dict[str, Any]:
        """Обратная операция: восстанавливает состояние до применения."""
        row = self.get(op_id)
        if row.state not in (State.PREVIEWED.value, State.APPLIED.value, State.VERIFIED.value,
                             State.COMMITTED.value):
            raise err("UOEE-E2001", op_id=op_id, state=row.state, target=State.UNDONE.value)
        changes = [
            {"change_type": c.change_type, "target_uid": c.target_uid, "before": c.before,
             "after": c.after, "ordinal": c.ordinal}
            for c in self.changes(op_id)
        ]
        undo_fn(row, invert_changeset(changes))
        row.state = State.UNDONE.value
        row.state = State.ROLLED_BACK.value
        self.session.flush()
        self._audit("operation.undo", row.id, {"kind": row.kind})
        return self.to_dict(row)

    def changes(self, op_id: str) -> list[ChangesetRow]:
        """Изменения операции в порядке применения."""
        return list(self.session.execute(
            select(ChangesetRow).where(ChangesetRow.operation_id == op_id).order_by(ChangesetRow.ordinal)
        ).scalars().all())

    def cancel(self, op_id: str) -> dict[str, Any]:
        """Отмена операции (если состояние позволяет)."""
        row = self.get(op_id)
        row.state = check_transition(State(row.state), State.CANCELLED, op_id).value
        self.session.flush()
        return self.to_dict(row)

    def to_dict(self, row: OperationRow) -> dict[str, Any]:
        """Сериализация операции."""
        return {
            "id": row.id,
            "kind": row.kind,
            "state": row.state,
            "params": row.params,
            "input_revisions": row.input_revisions,
            "result": row.result,
            "diagnostics": row.diagnostics,
            "preview_hash": row.preview_hash,
            "applied_hash": row.applied_hash,
            "reversible": row.reversible,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "applied_at": row.applied_at.isoformat() if row.applied_at else None,
            "actor": row.actor,
        }

    def _trainer(self, kind: str, outcome: PreviewOutcome) -> dict[str, Any]:
        """Три русских блока тренера операций (§26.7)."""
        losses = (outcome.loss_report or {}).get("items", [])
        return {
            "what_ru": f"Операция «{kind}» изменит {len(outcome.changes)} элементов модели.",
            "lost_ru": f"Потерь зафиксировано: {len(losses)}." if losses else "Потерь не обнаружено.",
            "undo_ru": "Отмена доступна: Ctrl+Z или «Откат» в журнале операций.",
        }

    def _audit(self, action: str, target: str, payload: dict[str, Any]) -> None:
        self.session.add(AuditLogRow(actor="agent", action=action, target=target, payload=payload))

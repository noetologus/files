"""Восстановление проекта (§11.2, S2-0160).

Собирает по базе состояние рабочих пространств: головы ветвей, незавершённые
операции, отменённые и упавшие задания. Сам ничего не меняет — возвращает
план восстановления, который UI показывает кнопками «продолжить»/«отменить».
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.db.models import JobRow, Model, OperationRow, Revision, Workspace

UNFINISHED_OPERATION_STATES = ("created", "previewing", "previewed", "applying", "running")
FAILED_JOB_STATES = ("failed", "cancelled", "error")


UNASSIGNED = "unassigned"
UNASSIGNED_TITLE = "Без рабочего пространства"


def _model_ids(session: Session, workspace_id: str) -> list[str]:
    if workspace_id == UNASSIGNED:
        return session.execute(select(Model.id).where(Model.workspace_id.is_(None))).scalars().all()
    return session.execute(select(Model.id).where(Model.workspace_id == workspace_id)).scalars().all()


def _revision_head(session: Session, workspace_id: str) -> Revision | None:
    model_ids = _model_ids(session, workspace_id)
    if not model_ids:
        return None
    return session.execute(
        select(Revision).where(Revision.model_id.in_(model_ids))
        .order_by(Revision.created_at.desc(), Revision.rev_no.desc()).limit(1)
    ).scalar_one_or_none()


def survey(session: Session) -> dict[str, Any]:
    """Снимок состояния для восстановления после падения."""
    workspaces = session.execute(select(Workspace).order_by(Workspace.id)).scalars().all()
    models = session.execute(select(Model).order_by(Model.created_at)).scalars().all()
    unfinished = session.execute(
        select(OperationRow).where(OperationRow.state.in_(UNFINISHED_OPERATION_STATES))
        .order_by(OperationRow.created_at)
    ).scalars().all()
    failed_jobs = session.execute(
        select(JobRow).where(JobRow.state.in_(FAILED_JOB_STATES)).order_by(JobRow.created_at)
    ).scalars().all()
    by_workspace: dict[str, list[Model]] = {}
    for model in models:
        by_workspace.setdefault(model.workspace_id or UNASSIGNED, []).append(model)
    names = {workspace.id: workspace.name for workspace in workspaces}
    items = []
    for workspace_id, bucket in sorted(by_workspace.items()):
        heads = [_head_for_model(session, model.id) for model in bucket]
        heads = [head for head in heads if head is not None]
        head = max(heads, key=lambda row: (row.created_at, row.rev_no)) if heads else None
        items.append({
            "workspace_id": workspace_id,
            "title": names.get(workspace_id, UNASSIGNED_TITLE),
            "model_id": bucket[0].id,
            "models": [model.id for model in bucket],
            "head_revision_id": head.id if head else None,
            "head_rev_no": head.rev_no if head else None,
            "head_branch": head.branch if head else None,
            "unfinished_operations": [
                {"operation_id": op.id, "kind": op.kind, "state": op.state}
                for op in unfinished if _touches(op, {model.id for model in bucket})
            ],
            "recoverable": head is not None,
        })
    for workspace in workspaces:
        if workspace.id in by_workspace:
            continue
        items.append({"workspace_id": workspace.id, "title": workspace.name or workspace.id,
                      "model_id": None, "models": [], "head_revision_id": None,
                      "head_rev_no": None, "head_branch": None,
                      "unfinished_operations": [], "recoverable": False})
    return {
        "workspaces": items,
        "count": len(items),
        "unfinished_operations": [{"operation_id": op.id, "kind": op.kind, "state": op.state,
                                   "revision_id": (op.input_revisions or [None])[0]}
                                  for op in unfinished],
        "failed_jobs": [{"job_id": job.id, "kind": job.kind, "state": job.state} for job in failed_jobs],
        "plan_ru": "Продолжите с головы ветви; незавершённые операции отмените или повторите.",
    }


def _touches(operation: OperationRow, model_ids: set[str]) -> bool:
    params = operation.params or {}
    if params.get("workspace_id") in model_ids:
        return True
    revision_id = (operation.input_revisions or [None])[0]
    return bool(revision_id) and params.get("model_id") in model_ids


def _head_for_model(session: Session, model_id: str) -> Revision | None:
    return session.execute(
        select(Revision).where(Revision.model_id == model_id)
        .order_by(Revision.created_at.desc(), Revision.rev_no.desc()).limit(1)
    ).scalar_one_or_none()


def resume(session: Session, workspace_id: str) -> dict[str, Any]:
    """План восстановления конкретного рабочего пространства."""
    workspace = session.get(Workspace, workspace_id)
    model_ids = _model_ids(session, workspace_id)
    if workspace is None and not model_ids:
        return {"workspace_id": workspace_id, "found": False, "actions": []}
    heads = [head for head in (_head_for_model(session, model_id) for model_id in model_ids)
             if head is not None]
    head = max(heads, key=lambda row: (row.created_at, row.rev_no)) if heads else None
    pending = session.execute(
        select(OperationRow).where(OperationRow.state.in_(UNFINISHED_OPERATION_STATES))
        .order_by(OperationRow.created_at)
    ).scalars().all()
    actions = []
    if head is not None:
        actions.append({"action": "open_revision", "revision_id": head.id,
                        "label_ru": "Открыть голову ветви"})
    for op in pending:
        actions.append({"action": "cancel_operation", "operation_id": op.id,
                        "label_ru": f"Отменить незавершённую операцию {op.kind}"})
    return {
        "workspace_id": workspace_id,
        "found": True,
        "model_id": model_ids[0] if model_ids else None,
        "models": model_ids,
        "head_revision_id": head.id if head else None,
        "actions": actions,
        "plan_ru": "Сначала отмените незавершённые операции, затем откройте голову ветви.",
    }

"""Долгие операции §5.4: задания, прогресс, SSE-события."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Callable

from sqlalchemy import select

from backend.core.identity import uuid7
from backend.db.models import JobRow

JOB_STATES = ("QUEUED", "RUNNING", "DONE", "FAILED", "CANCELLED")


class JobService:
    """Задание с прогрессом и журналом шагов."""

    def __init__(self, session: Any) -> None:
        self.session = session

    def create(self, kind: str, params: dict[str, Any] | None = None,
               workspace_id: str | None = None) -> str:
        """Создаёт задание в состоянии QUEUED."""
        job_id = uuid7()
        self.session.add(JobRow(id=job_id, workspace_id=workspace_id, kind=kind, state="QUEUED",
                                progress=0, counters={}, params=params or {}, steps=[]))
        self.session.flush()
        return job_id

    def update(self, job_id: str, *, progress: int | None = None, counters: dict[str, Any] | None = None,
               step: str | None = None, state: str | None = None, error: str | None = None) -> dict[str, Any]:
        """Обновляет прогресс и добавляет шаг в журнал."""
        row = self.session.get(JobRow, job_id)
        if row is None:
            return {}
        if progress is not None:
            row.progress = max(0, min(100, int(progress)))
        if counters:
            row.counters = {**(row.counters or {}), **counters}
        if step:
            row.steps = [*(row.steps or []), {"step": step,
                                              "ts": datetime.now(timezone.utc).isoformat()}]
        if state:
            if state not in JOB_STATES:
                raise ValueError(f"неизвестное состояние задания {state}")
            row.state = state
            if state in ("DONE", "FAILED", "CANCELLED"):
                row.finished_at = datetime.now(timezone.utc)
        if error:
            row.error = error
        self.session.flush()
        return self.to_dict(row)

    def run(self, job_id: str, work: Callable[[Callable[..., Any]], Any]) -> dict[str, Any]:
        """Выполняет работу с колбэком прогресса (синхронно)."""
        self.update(job_id, state="RUNNING", progress=5, step="start")

        def progress(payload: dict[str, Any]) -> None:
            percent = 10 + min(80, int(payload.get("elements", 0)) // 100)
            self.update(job_id, progress=percent, counters=payload)

        try:
            result = work(progress)
        except Exception as exc:  # noqa: BLE001 - ошибка задания должна быть видна в UI
            self.update(job_id, state="FAILED", error=f"{type(exc).__name__}: {exc}")
            raise
        self.update(job_id, state="DONE", progress=100, step="finish")
        return {"job_id": job_id, "result": result}

    def get(self, job_id: str) -> dict[str, Any]:
        """Состояние задания."""
        row = self.session.get(JobRow, job_id)
        return self.to_dict(row) if row else {}

    def list(self, workspace_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        """Список заданий."""
        query = select(JobRow).order_by(JobRow.created_at.desc()).limit(limit)
        if workspace_id:
            query = query.where(JobRow.workspace_id == workspace_id)
        return [self.to_dict(row) for row in self.session.execute(query).scalars().all()]

    def to_dict(self, row: JobRow) -> dict[str, Any]:
        """Сериализация задания."""
        return {
            "id": row.id, "kind": row.kind, "state": row.state, "progress": row.progress,
            "counters": row.counters or {}, "params": row.params or {}, "steps": row.steps or [],
            "error": row.error,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "finished_at": row.finished_at.isoformat() if row.finished_at else None,
        }

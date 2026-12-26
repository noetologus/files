"""Транзакции и инъекция сбоя для проверки I-3."""
from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Any, Iterator

from backend.core.errors import err


class InjectedFailure(RuntimeError):
    """Искусственный сбой для теста атомарности."""


@contextmanager
def atomic(session: Any, *, step: str = "apply") -> Iterator[Any]:
    """Атомарный блок: либо все изменения, либо ни одного.

    Переменная UOEE_TX_FAIL_AFTER=<n> заставляет упасть после n коммитов-шагов.
    """
    fail_after = int(os.environ.get("UOEE_TX_FAIL_AFTER", "0") or 0)
    counter = {"n": 0}
    try:
        yield _FailHook(session, fail_after, counter, step)
        session.commit()
    except Exception as exc:  # noqa: BLE001 - транзакция обязана откатиться целиком
        session.rollback()
        if isinstance(exc, InjectedFailure):
            raise err("UOEE-E5002", detail=str(exc)) from exc
        raise


class _FailHook:
    """Счётчик шагов для инъекции сбоя."""

    def __init__(self, session: Any, fail_after: int, counter: dict[str, int], step: str) -> None:
        self.session = session
        self.fail_after = fail_after
        self.counter = counter
        self.step = step

    def tick(self) -> None:
        """Отмечает шаг; при достижении порога бросает InjectedFailure."""
        self.counter["n"] += 1
        if self.fail_after and self.counter["n"] >= self.fail_after:
            raise InjectedFailure(f"сбой на шаге {self.counter['n']} ({self.step})")

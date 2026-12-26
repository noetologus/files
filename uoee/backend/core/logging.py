"""Структурированное журналирование с trace_id. Сообщения для пользователя — только на русском."""
from __future__ import annotations

import json
import logging
import sys
import uuid
from contextvars import ContextVar
from typing import Any

trace_id: ContextVar[str] = ContextVar("uoee_trace_id", default="-")


def new_trace_id() -> str:
    """Создаёт новый идентификатор трассировки."""
    tid = uuid.uuid4().hex
    trace_id.set(tid)
    return tid


class JsonFormatter(logging.Formatter):
    """Форматирует записи журнала как JSON-строки (машинночитаемо)."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            "trace_id": trace_id.get(),
        }
        extra = getattr(record, "uoee", None)
        if isinstance(extra, dict):
            payload.update(extra)
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: int = logging.INFO) -> None:
    """Настраивает корневой логгер один раз."""
    root = logging.getLogger()
    if getattr(root, "_uoee_configured", False):
        root.setLevel(level)
        return
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(JsonFormatter())
    root.handlers = [handler]
    root.setLevel(level)
    root._uoee_configured = True  # type: ignore[attr-defined]


def get_logger(name: str) -> logging.Logger:
    """Возвращает логгер модуля."""
    configure_logging()
    return logging.getLogger(name)

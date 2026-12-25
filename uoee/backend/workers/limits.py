"""Лимиты воркера: таймаут, память, запрет сети (декларация политики)."""
from __future__ import annotations

from dataclasses import dataclass

from backend.core.config import SETTINGS


@dataclass(frozen=True)
class WorkerLimits:
    """Числовые лимиты §15.3."""

    timeout_s: int = SETTINGS.parser_timeout_s
    memory_mb: int = SETTINGS.worker_mem_mb
    allow_network: bool = False
    max_file_bytes: int = SETTINGS.max_file_bytes
    max_zip_unpacked: int = SETTINGS.max_zip_unpacked
    max_zip_ratio: int = SETTINGS.max_zip_ratio
    max_zip_files: int = SETTINGS.max_zip_files


def limits() -> WorkerLimits:
    """Текущие лимиты (из окружения)."""
    return WorkerLimits()

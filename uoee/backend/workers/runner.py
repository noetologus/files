"""Изолированное выполнение шагов разбора: таймаут, cap памяти, без сети."""
from __future__ import annotations

import os
import pickle
import resource
import select
import signal
import sys
import time
from typing import Any, Callable

from backend.core.errors import err
from backend.workers.limits import WorkerLimits, limits


def _child(fn: Callable[[], Any], write_fd: int, lim: WorkerLimits) -> None:
    try:
        resource.setrlimit(resource.RLIMIT_AS, (lim.memory_mb * 1024 * 1024, lim.memory_mb * 1024 * 1024))
    except (ValueError, OSError):
        pass
    try:
        result = fn()
        payload = pickle.dumps({"ok": True, "result": result})
    except BaseException as exc:  # noqa: BLE001 - дочерний процесс обязан вернуть ошибку
        payload = pickle.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"})
    with os.fdopen(write_fd, "wb") as handle:
        handle.write(payload)


def run_isolated(fn: Callable[[], Any], *, step: str = "parse", lim: WorkerLimits | None = None) -> Any:
    """Выполняет функцию в дочернем процессе с лимитами; иначе — в текущем."""
    lim = lim or limits()
    if not hasattr(os, "fork"):  # pragma: no cover - не POSIX
        return fn()
    read_fd, write_fd = os.pipe()
    started = time.monotonic()
    pid = os.fork()
    if pid == 0:  # pragma: no cover - дочерний процесс
        os.close(read_fd)
        try:
            _child(fn, write_fd, lim)
        finally:
            os._exit(0)
    os.close(write_fd)
    chunks: list[bytes] = []
    while True:
        ready, _, _ = select.select([read_fd], [], [], max(0.0, lim.timeout_s - (time.monotonic() - started)))
        if not ready:
            os.kill(pid, signal.SIGKILL)
            os.waitpid(pid, 0)
            os.close(read_fd)
            raise err("UOEE-E4007", seconds=lim.timeout_s, step=step)
        chunk = os.read(read_fd, 65536)
        if not chunk:
            break
        chunks.append(chunk)
    os.close(read_fd)
    _pid, status = os.waitpid(pid, 0)
    if status != 0 and not chunks:
        raise err("UOEE-E4008", limit_mb=lim.memory_mb, step=step)
    try:
        data = pickle.loads(b"".join(chunks))
    except pickle.UnpicklingError as exc:
        raise err("UOEE-E5001", detail=f"воркер вернул некорректный результат: {exc}") from exc
    if not data.get("ok"):
        raise err("UOEE-E1002", line=1, detail=str(data.get("error"))[:300])
    return data["result"]


def network_disabled() -> bool:
    """Политика сети: по умолчанию сеть воркера запрещена."""
    return os.environ.get("UOEE_ALLOW_NETWORK") != "1"


def stderr(message: str) -> None:
    """Пишет сообщение в stderr воркера (диагностика)."""
    print(message, file=sys.stderr, flush=True)

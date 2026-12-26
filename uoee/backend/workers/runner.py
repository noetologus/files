"""Изолированное выполнение шагов разбора: таймаут, cap памяти, без сети."""
from __future__ import annotations

import io
import os
import pickle
import resource
import select
import signal
import sys
import time
import warnings
from typing import Any, Callable

from backend.core.errors import err
from backend.workers.limits import WorkerLimits, limits


SAFE_MODULES = ("builtins", "collections", "datetime", "decimal", "uuid", "backend.",
                "rdflib", "pydantic")


class SafeUnpickler(pickle.Unpickler):
    """Распаковщик с белым списком модулей: защищает от подмены результата воркера."""

    def find_class(self, module: str, name: str) -> Any:
        """Разрешает только известные модули."""
        if any(module == item or module.startswith(item) for item in SAFE_MODULES):
            return super().find_class(module, name)
        raise pickle.UnpicklingError(f"запрещённый класс в результате воркера: {module}.{name}")


def loads(payload: bytes) -> Any:
    """Распаковка результата воркера через белый список."""
    return SafeUnpickler(io.BytesIO(payload)).load()


def current_vm_bytes() -> int:
    """Текущий размер адресного пространства процесса (Linux /proc)."""
    try:
        with open("/proc/self/statm", encoding="ascii") as handle:
            pages = int(handle.read().split()[0])
        return pages * os.sysconf("SC_PAGE_SIZE")
    except (OSError, ValueError, IndexError):  # pragma: no cover - не Linux
        return 0


def _child(fn: Callable[[], Any], write_fd: int, lim: WorkerLimits, base_bytes: int = 0) -> None:
    # RLIMIT_AS ограничивает адресное пространство целиком, а после fork оно
    # наследует страницы родителя. Бюджет §15.3 — это добавка на шаг разбора,
    # поэтому лимит отсчитывается от текущего размера.
    limit = base_bytes + lim.memory_mb * 1024 * 1024
    try:
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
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
    base_bytes = current_vm_bytes()
    started = time.monotonic()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", DeprecationWarning)
        pid = os.fork()
    if pid == 0:  # pragma: no cover - дочерний процесс
        os.close(read_fd)
        try:
            _child(fn, write_fd, lim, base_bytes)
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
        data = loads(b"".join(chunks))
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

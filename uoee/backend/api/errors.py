"""Ошибки API: единый формат H-01…H-12 и трассировка."""
from __future__ import annotations

from typing import Any

from fastapi import Request
from fastapi.responses import JSONResponse

from backend.core.errors import UoeeError, err
from backend.core.identity import uuid7


async def uoee_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """Обрабатывает доменные ошибки, сохраняя код и русское сообщение."""
    error = exc if isinstance(exc, UoeeError) else err("UOEE-E5001", detail=str(exc))
    payload = error.to_dict()
    payload["trace_id"] = uuid7()
    payload["path"] = str(request.url.path)
    return JSONResponse(status_code=error.http_status, content=payload)


async def validation_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """Ошибка валидации запроса → UOEE-E2002 с перечнем полей."""
    detail = getattr(exc, "errors", lambda: [])()
    payload = err("UOEE-E2002", detail=str(detail)[:500]).to_dict()
    payload["trace_id"] = uuid7()
    payload["path"] = str(request.url.path)
    return JSONResponse(status_code=422, content=payload)


def install(app: Any) -> None:
    """Регистрирует обработчики в приложении."""
    from fastapi.exceptions import RequestValidationError

    app.add_exception_handler(UoeeError, uoee_error_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(Exception, uoee_error_handler)

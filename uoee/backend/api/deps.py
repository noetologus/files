"""Зависимости API: сессия, сервисы, идемпотентность."""
from __future__ import annotations

from contextlib import contextmanager
from typing import Any, Iterator

from fastapi import Header
from sqlalchemy.orm import Session

from backend.adapters.base import AdapterContext
from backend.adapters.registry import AdapterRegistry
from backend.archive.store import ObjectStore
from backend.core.errors import err
from backend.core.hashing import canonical_json, sha256_hex
from backend.db.models import IdempotencyRow
from backend.db.session import session_scope
from backend.native.store import NativeStore
from backend.services.ai import AiService
from backend.services.editing import GraphEditService
from backend.services.export_ import ExportService
from backend.services.extraction import ExtractionService
from backend.services.import_ import ImportService
from backend.services.jobs import JobService
from backend.services.operations import OperationService
from backend.services.profile import ProfileService
from backend.services.provenance import ProvenanceService
from backend.services.revisions import RevisionStore
from backend.services.validation import ValidationService

_REGISTRY: AdapterRegistry | None = None


def registry() -> AdapterRegistry:
    """Единый реестр адаптеров (архив и native-хранилище создаются один раз)."""
    global _REGISTRY
    if _REGISTRY is None:
        _REGISTRY = AdapterRegistry(AdapterContext(archive=ObjectStore(), native=NativeStore()))
    return _REGISTRY


@contextmanager
def session() -> Iterator[Session]:
    """Транзакционная сессия запроса."""
    with session_scope() as db:
        yield db


def services(db: Session) -> dict[str, Any]:
    """Собирает сервисы для запроса."""
    revisions = RevisionStore(db)
    registry().bind_ir_loader(revisions.load)
    ctx = AdapterContext(archive=ObjectStore(), native=NativeStore(), ir_loader=revisions.load)
    import_service = ImportService(db, ctx=ctx, registry=registry())
    return {
        "db": db,
        "revisions": revisions,
        "imports": import_service,
        "operations": OperationService(db),
        "provenance": ProvenanceService(db),
        "extraction": ExtractionService(revisions, db),
        "validation": ValidationService(revisions, registry()),
        "profile": ProfileService(revisions),
        "ai": AiService(db, revisions),
        "export": ExportService(revisions, registry()),
        "editing": GraphEditService(db, revisions),
        "jobs": JobService(db),
        "registry": registry(),
    }


def idempotent(db: Session, key: str | None, params: dict[str, Any], work: Any) -> Any:
    """Повторяет ответ для того же Idempotency-Key и тех же параметров."""
    if not key:
        return work()
    params_hash = sha256_hex(canonical_json(params))
    existing = db.get(IdempotencyRow, key)
    if existing is not None:
        if existing.params_hash != params_hash:
            raise err("UOEE-E5001", detail="Idempotency-Key использован с другими параметрами")
        return existing.response
    response = work()
    db.add(IdempotencyRow(key=key, params_hash=params_hash, response=response))
    db.flush()
    return response


def idempotency_key(header: str | None = Header(default=None, alias="Idempotency-Key")) -> str | None:
    """Заголовок Idempotency-Key."""
    return header

"""Сессия БД и инициализация схемы."""
from __future__ import annotations

import json
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from backend.core.config import DEFAULT_WORKSPACE, SETTINGS
from backend.db.models import Base, Workspace

_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def seed_default_workspace(engine: Engine) -> None:
    """Гарантирует основную рабочую область: она есть с первой миграции."""
    factory = sessionmaker(bind=engine, expire_on_commit=False, future=True)
    with factory() as session:
        if session.get(Workspace, DEFAULT_WORKSPACE) is None:
            session.add(Workspace(id=DEFAULT_WORKSPACE, name="Основная", settings={}))
            session.commit()


def _compact_json(value: Any) -> str:
    """JSON без пробелов и \\uXXXX-экранирования: меньше байт и меньше CPU на импорте."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def make_engine(url: str | None = None) -> Engine:
    """Создаёт движок под указанный URL (SQLite или PostgreSQL)."""
    url = url or SETTINGS.database_url
    kwargs: dict[str, Any] = {"future": True, "json_serializer": _compact_json}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in url:
            kwargs["poolclass"] = StaticPool
    engine = create_engine(url, **kwargs)
    if url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def _fk_on(dbapi_conn: Any, _rec: Any) -> None:  # pragma: no cover - драйвер
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            if ":memory:" not in url:
                # WAL + NORMAL: пакетная запись импорта не ждёт fsync на каждой транзакции.
                cur.execute("PRAGMA journal_mode=WAL")
                cur.execute("PRAGMA synchronous=NORMAL")
            cur.close()

    return engine


def _ensure_columns(engine: Engine) -> None:
    """Догоняет схему SQLite: create_all не добавляет колонки в живую БД."""
    if engine.dialect.name != "sqlite":
        return
    with engine.begin() as connection:
        rows = connection.exec_driver_sql("PRAGMA table_info(ir_object)").fetchall()
        names = {row[1] for row in rows}
        for column in ("annotations", "deps_hard", "deps_soft"):
            if column not in names:
                default = "'{}'" if column == "annotations" else "'[]'"
                connection.exec_driver_sql(
                    f"ALTER TABLE ir_object ADD COLUMN {column} JSON NOT NULL DEFAULT {default}")


# Индексы поиска по ссылкам: паспорт элемента и происхождение ищут строки по
# uid/native_id, без индексов SQLite сканирует всю таблицу (Large: 400 000 строк).
_LOOKUP_INDEXES = (
    "CREATE INDEX IF NOT EXISTS ix_ir_object_native ON ir_object(native_id)",
    "CREATE INDEX IF NOT EXISTS ix_prov_record_subject ON prov_record(subject_uid)",
    "CREATE INDEX IF NOT EXISTS ix_prov_record_revision ON prov_record(revision_id)",
    "CREATE INDEX IF NOT EXISTS ix_prov_statement_prov ON prov_statement(prov_id)",
    "CREATE INDEX IF NOT EXISTS ix_mapping_src ON mapping(src_uid)",
    "CREATE INDEX IF NOT EXISTS ix_mapping_dst ON mapping(dst_uid)",
    "CREATE INDEX IF NOT EXISTS ix_revision_model ON revision(model_id, rev_no)",
)


def _ensure_indexes(engine: Engine) -> None:
    """Доводит индексы до текущей схемы (идемпотентно, диалект-независимо)."""
    with engine.begin() as connection:
        for statement in _LOOKUP_INDEXES:
            connection.exec_driver_sql(statement)


def init_db(url: str | None = None, engine: Engine | None = None) -> Engine:
    """Создаёт все таблицы (идемпотентно) и возвращает движок."""
    global _engine, _session_factory
    engine = engine or make_engine(url)
    if engine.dialect.name == "sqlite":
        Path(SETTINGS.data_dir).mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(engine)
    _ensure_columns(engine)
    _ensure_indexes(engine)
    seed_default_workspace(engine)
    _engine = engine
    _session_factory = sessionmaker(bind=engine, expire_on_commit=False, future=True)
    return engine


def get_engine() -> Engine:
    """Возвращает текущий движок, инициализируя его при необходимости."""
    if _engine is None:
        init_db()
    assert _engine is not None
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Фабрика сессий."""
    if _session_factory is None:
        init_db()
    assert _session_factory is not None
    return _session_factory


@contextmanager
def session_scope() -> Iterator[Session]:
    """Контекст сессии с коммитом/откатом."""
    factory = get_session_factory()
    session = factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def reset_db(url: str | None = None) -> Engine:
    """Полный сброс схемы (только для тестов)."""
    global _engine, _session_factory
    engine = make_engine(url)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    _ensure_columns(engine)
    _ensure_indexes(engine)
    seed_default_workspace(engine)
    _engine = engine
    _session_factory = sessionmaker(bind=engine, expire_on_commit=False, future=True)
    return engine

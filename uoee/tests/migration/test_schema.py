"""Миграции и схема БД: идемпотентная инициализация и обязательные таблицы."""
from __future__ import annotations

from sqlalchemy import inspect

from backend.db.session import get_engine, init_db


def test_init_db_is_idempotent() -> None:
    """Повторная инициализация не падает и не теряет таблицы."""
    init_db()
    init_db()
    tables = set(inspect(get_engine()).get_table_names())
    assert {"model", "revision", "ir_object", "ir_edge", "operation", "changeset",
            "prov_record", "prov_statement", "audit_log", "job", "source", "workspace"} <= tables


def test_required_indexes_exist() -> None:
    """Индексы по горячим путям (ревизия, модель, операция) объявлены."""
    inspector = inspect(get_engine())
    object_indexes = {index["name"] for index in inspector.get_indexes("ir_object")}
    edge_indexes = {index["name"] for index in inspector.get_indexes("ir_edge")}
    assert object_indexes, "у ir_object нет индексов"
    assert edge_indexes, "у ir_edge нет индексов"
    revision_columns = {column["name"] for column in inspector.get_columns("revision")}
    assert {"model_id", "branch", "parent_revision_id", "content_hash"} <= revision_columns


def test_schema_sql_matches_models() -> None:
    """schema.sql документирует все таблицы, созданные моделями."""
    from pathlib import Path

    sql = (Path(__file__).resolve().parents[2] / "backend" / "db" / "schema.sql").read_text()
    tables = set(inspect(get_engine()).get_table_names())
    missing = [name for name in tables if f"CREATE TABLE IF NOT EXISTS {name}" not in sql
               and f"CREATE TABLE {name}" not in sql]
    assert not missing, f"нет в schema.sql: {missing}"

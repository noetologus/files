"""Быстрый пакетный INSERT через драйвер.

SQLAlchemy собирает параметры вставки 20 000 строк почти секунду, тогда как
`executemany` драйвера укладывается в десятые доли. Помощник один раз выводит из
типов колонок функцию подготовки значения (JSON → компактная строка, время →
строковый формат драйвера, остальное — как есть) и отдаёт кортежи прямо драйверу
внутри транзакции сессии.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from typing import Any, Iterable, Sequence

from sqlalchemy import JSON, Table
from sqlalchemy.orm import Session
from sqlalchemy.types import Date, DateTime


def _json_binder(value: Any) -> Any:
    """JSON-колонка: компактная строка без \\uXXXX-экранирования."""
    if value is None:
        return None
    if type(value) is dict:
        return "{}" if not value else json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if type(value) is list:
        return "[]" if not value else json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _datetime_binder(value: Any) -> Any:
    """TIMESTAMP: формат, который SQLAlchemy разбирает обратно в datetime."""
    if not isinstance(value, datetime):
        return value
    moment = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")


def insert_rows(session: Session, table: Table, columns: Sequence[str],
                rows: Iterable[Sequence[Any]]) -> None:
    """Вставляет кортежи значений одним `executemany` в указанную таблицу."""
    types = tuple(table.columns[name].type for name in columns)
    json_positions = tuple(index for index, type_ in enumerate(types) if isinstance(type_, JSON))
    time_positions = tuple(index for index, type_ in enumerate(types)
                           if isinstance(type_, (DateTime, Date)))
    payload: list[tuple[Any, ...]] = []
    append = payload.append
    for row in rows:
        values = list(row)
        for index in json_positions:
            values[index] = _json_binder(values[index])
        for index in time_positions:
            values[index] = _datetime_binder(values[index])
        append(tuple(values))
    if payload:
        marker = "?" if session.bind.dialect.name == "sqlite" else "%s"
        sql = (f"INSERT INTO {table.name} ({', '.join(columns)}) "
               f"VALUES ({', '.join(marker for _ in columns)})")
        session.connection().exec_driver_sql(sql, payload)

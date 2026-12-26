"""Кэш загруженных ревизий и их индексов.

Ревизия неизменяема после создания, поэтому документ и графовый индекс можно
держать в памяти процесса. Без кэша паспорт элемента и переключение
представлений заново читают всю ревизию (для Large это 100 000 узлов).
"""
from __future__ import annotations

from collections import OrderedDict
from typing import Any, Callable

from backend.ir.models import IRDocument

LIMIT = 2
# Крупная модель (Large, 100 000 узлов) не должна вытеснять всё остальное:
# для неё держим один документ, для обычных — два.
BIG_MODEL = 50_000
_DOCUMENTS: OrderedDict[str, IRDocument] = OrderedDict()
_INDEXES: OrderedDict[str, Any] = OrderedDict()


def _limit_for(value: Any) -> int:
    objects = getattr(value, "objects", None)
    if objects is None:
        document = getattr(value, "document", None)
        objects = getattr(document, "objects", ())
    return 1 if len(objects) > BIG_MODEL else LIMIT


def _store(cache: OrderedDict[str, Any], key: str, value: Any) -> None:
    cache[key] = value
    cache.move_to_end(key)
    while len(cache) > _limit_for(value):
        evicted, _ = cache.popitem(last=False)
        if evicted != key and evicted not in cache:
            _INDEXES.pop(evicted, None)


def document(revision_id: str, loader: Callable[[str], IRDocument]) -> IRDocument:
    """Документ ревизии из кэша или через загрузчик."""
    cached = _DOCUMENTS.get(revision_id)
    if cached is not None:
        _DOCUMENTS.move_to_end(revision_id)
        return cached
    loaded = loader(revision_id)
    _store(_DOCUMENTS, revision_id, loaded)
    return loaded


def put(revision_id: str, document: IRDocument) -> None:
    """Кладёт готовый документ (после импорта) без повторного чтения из БД."""
    _store(_DOCUMENTS, revision_id, document)


def index(revision_id: str, loader: Callable[[str], IRDocument]) -> Any:
    """Графовый индекс ревизии, построенный один раз."""
    from backend.graphindex.index import GraphIndex

    cached = _INDEXES.get(revision_id)
    if cached is not None:
        _INDEXES.move_to_end(revision_id)
        return cached
    built = GraphIndex(document(revision_id, loader))
    _store(_INDEXES, revision_id, built)
    return built


def evict(revision_id: str) -> None:
    """Сбрасывает кэш ревизии (удаление, откат)."""
    _DOCUMENTS.pop(revision_id, None)
    _INDEXES.pop(revision_id, None)


def clear() -> None:
    """Полный сброс кэша."""
    _DOCUMENTS.clear()
    _INDEXES.clear()

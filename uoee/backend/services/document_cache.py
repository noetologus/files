"""Кэш загруженных ревизий и их индексов.

Ревизия неизменяема после создания, поэтому документ и графовый индекс можно
держать в памяти процесса. Без кэша паспорт элемента и переключение
представлений заново читают всю ревизию (для Large это 100 000 узлов).
"""
from __future__ import annotations

from collections import OrderedDict
from typing import Any, Callable

from backend.ir.models import IRDocument

LIMIT = 4
# Крупная модель (Large, 100 000 узлов) живёт в отдельном слоте: иначе она
# вытесняет обычные ревизии, и каждый следующий запрос снова читает БД.
BIG_MODEL = 50_000
_DOCUMENTS: OrderedDict[str, IRDocument] = OrderedDict()
_INDEXES: OrderedDict[str, Any] = OrderedDict()
_HUGE_DOCUMENT: dict[str, IRDocument] = {}
_HUGE_INDEX: dict[str, Any] = {}
# Бюджет по числу объектов: несколько крупных ревизий подряд (Large 100 000 узлов
# плюс Integract) иначе держат в памяти гигабайты и процесс упирается в лимит.
MAX_OBJECTS = 150_000


def _objects_of(value: Any) -> Any:
    objects = getattr(value, "objects", None)
    if objects is None:
        objects = getattr(getattr(value, "document", None), "objects", ())
    return objects


def _is_huge(value: Any) -> bool:
    return len(_objects_of(value)) > BIG_MODEL


def _store(cache: OrderedDict[str, Any], key: str, value: Any) -> None:
    if _is_huge(value):
        _HUGE_DOCUMENT.clear()
        _HUGE_INDEX.clear()
        _HUGE_DOCUMENT[key] = value
        return
    cache[key] = value
    cache.move_to_end(key)
    _enforce_budget(key)
    while len(cache) > LIMIT:
        evicted, _ = cache.popitem(last=False)
        if evicted != key:
            if cache is _DOCUMENTS:
                _INDEXES.pop(evicted, None)
            else:
                _DOCUMENTS.pop(evicted, None)


def _budget_used() -> int:
    used = sum(len(_objects_of(doc)) for doc in _DOCUMENTS.values())
    used += sum(len(_objects_of(index)) for index in _INDEXES.values())
    return used


def _enforce_budget(keep: str) -> None:
    while _DOCUMENTS and _budget_used() > MAX_OBJECTS:
        evicted = next(iter(_DOCUMENTS))
        if evicted == keep:
            if len(_DOCUMENTS) == 1:
                break
            evicted = next(key for key in _DOCUMENTS if key != keep)
        _DOCUMENTS.pop(evicted, None)
        _INDEXES.pop(evicted, None)


def document(revision_id: str, loader: Callable[[str], IRDocument]) -> IRDocument:
    """Документ ревизии из кэша или через загрузчик."""
    huge = _HUGE_DOCUMENT.get(revision_id)
    if huge is not None:
        return huge
    cached = _DOCUMENTS.get(revision_id)
    if cached is not None:
        _DOCUMENTS.move_to_end(revision_id)
        return cached
    loaded = loader(revision_id)
    put(revision_id, loaded)
    return loaded


def put(revision_id: str, document: IRDocument) -> None:
    """Кладёт готовый документ (после импорта) без повторного чтения из БД."""
    _store(_DOCUMENTS, revision_id, document)


def index(revision_id: str, loader: Callable[[str], IRDocument]) -> Any:
    """Графовый индекс ревизии, построенный один раз."""
    from backend.graphindex.index import GraphIndex

    huge = _HUGE_INDEX.get(revision_id)
    if huge is not None:
        return huge
    cached = _INDEXES.get(revision_id)
    if cached is not None:
        _INDEXES.move_to_end(revision_id)
        return cached
    built = GraphIndex(document(revision_id, loader))
    if _is_huge(built):
        _HUGE_DOCUMENT.setdefault(revision_id, built.document)
        _HUGE_INDEX.clear()
        _HUGE_INDEX[revision_id] = built
        return built
    _store(_INDEXES, revision_id, built)
    return built


def peek_index(revision_id: str) -> Any | None:
    """Индекс из кэша без похода в БД (None, если его ещё нет)."""
    cached = _HUGE_INDEX.get(revision_id) or _INDEXES.get(revision_id)
    if cached is not None:
        return cached
    return None


def evict(revision_id: str) -> None:
    """Сбрасывает кэш ревизии (удаление, откат)."""
    _DOCUMENTS.pop(revision_id, None)
    _INDEXES.pop(revision_id, None)
    _HUGE_DOCUMENT.pop(revision_id, None)
    _HUGE_INDEX.pop(revision_id, None)


def clear() -> None:
    """Полный сброс кэша."""
    _DOCUMENTS.clear()
    _INDEXES.clear()
    _HUGE_DOCUMENT.clear()
    _HUGE_INDEX.clear()

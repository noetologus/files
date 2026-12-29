"""Поиск, понимающий русский: нормализация, транслитерация, триграммы (§25.5)."""
from __future__ import annotations

import re
import unicodedata
from collections import OrderedDict
from typing import Any

TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh", "з": "z",
    "и": "i", "й": "i", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r",
    "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}
BACK_TRANSLIT = {
    "zh": "ж", "kh": "х", "ts": "ц", "ch": "ч", "sh": "ш", "shch": "щ", "yu": "ю", "ya": "я",
    "a": "а", "b": "б", "v": "в", "g": "г", "d": "д", "e": "е", "z": "з", "i": "и", "k": "к",
    "l": "л", "m": "м", "n": "н", "o": "о", "p": "п", "r": "р", "s": "с", "t": "т", "u": "у",
    "f": "ф", "y": "ы",
}


def normalize_query(text: str) -> str:
    """NFKC → casefold → ё→е → й→и → схлопывание пробелов и дефисов."""
    value = unicodedata.normalize("NFKC", text).casefold()
    value = value.replace("ё", "е").replace("й", "и")
    value = re.sub(r"[\s\-_]+", " ", value)
    return value.strip()


def transliterate(text: str) -> str:
    """Кириллица → латиница (для поиска латиницей)."""
    return "".join(TRANSLIT.get(char, char) for char in text.lower())


def detransliterate(text: str) -> str:
    """Латиница → кириллица (жадно по двухбуквенным сочетаниям)."""
    result: list[str] = []
    index = 0
    lowered = text.lower()
    while index < len(lowered):
        for size in (4, 3, 2, 1):
            chunk = lowered[index:index + size]
            if chunk in BACK_TRANSLIT:
                result.append(BACK_TRANSLIT[chunk])
                index += size
                break
        else:
            result.append(lowered[index])
            index += 1
    return "".join(result)


def trigrams(text: str) -> set[str]:
    """Множество триграмм нормализованной строки."""
    value = normalize_query(text)
    padded = f"  {value} "
    return {padded[i:i + 3] for i in range(max(1, len(padded) - 2))}


def similarity(left: str, right: str) -> float:
    """Триграммное сходство Жаккара (0..1)."""
    a, b = trigrams(left), trigrams(right)
    return len(a & b) / len(a | b)


class SearchIndex:
    """Индекс поиска: нормализация считается один раз, триграммы — по запросу.

    На Large (100 000 узлов) полнотекстовые триграммы каждого объекта стоят
    сотни мегабайт, поэтому постпинги триграмм строятся только для моделей до
    `FUZZY_LIMIT`; на больших моделях решает подстрочный поиск, а сходство
    считается по кандидатам.
    """

    FUZZY_LIMIT = 20_000

    def __init__(self, objects: list[Any]) -> None:
        self.entries: list[tuple[Any, str, str]] = []
        self.fuzzy = len(objects) <= self.FUZZY_LIMIT
        self.postings: dict[str, list[int]] = {}
        for obj in objects:
            label = obj.preferred_label or obj.native_id
            haystack = normalize_query(" ".join(filter(None, [label, obj.native_id,
                                                              obj.description or ""])))
            position = len(self.entries)
            self.entries.append((obj, label, haystack))
            if self.fuzzy:
                for gram in trigrams_of(haystack):
                    self.postings.setdefault(gram, []).append(position)

    def _match(self, normalized: str, latin: str, cyrillic: str) -> list[tuple[int, float]]:
        exact: list[tuple[int, float]] = []
        # Для латинского запроса транслитерация подписи не нужна: она совпадает
        # с нормализованной строкой. Экономия существенна на Large.
        translit_search = bool(latin) and latin != normalized
        for position, entry in enumerate(self.entries):
            haystack = entry[2]
            if normalized and normalized in haystack:
                exact.append((position, 1.0))
            elif translit_search and latin in transliterate(haystack):
                exact.append((position, 0.9))
            elif cyrillic and cyrillic in haystack:
                exact.append((position, 0.85))
        return exact

    def search(self, query: str, *, limit: int = 50, threshold: float = 0.3) -> list[dict[str, Any]]:
        """Ранжирует объекты: точная подстрока, транслитерация, триграммное сходство."""
        normalized = normalize_query(query)
        latin = transliterate(normalized)
        cyrillic = detransliterate(latin) if latin else ""
        matches = self._match(normalized, latin, cyrillic)
        if len(matches) < limit and self.fuzzy:
            matches += self._fuzzy(query, threshold)
        merged: dict[int, float] = {}
        for position, score in matches:
            if score > merged.get(position, 0.0):
                merged[position] = score
        ranked = sorted(merged.items(), key=lambda item: (-item[1], self.entries[item[0]][1]))
        results: list[dict[str, Any]] = []
        for position, score in ranked[:limit]:
            obj, label = self.entries[position][0], self.entries[position][1]
            results.append({"uid": obj.internal_uid, "native_id": obj.native_id, "label": label,
                            "type": obj.canonical_type, "score": round(score, 3)})
        return results

    def _fuzzy(self, query: str, threshold: float) -> list[tuple[int, float]]:
        query_grams = trigrams_of(normalize_query(query))
        if not query_grams:
            return []
        counts: dict[int, int] = {}
        for gram in query_grams:
            for position in self.postings.get(gram, ()):
                counts[position] = counts.get(position, 0) + 1
        total = len(query_grams)
        fuzzy: list[tuple[int, float]] = []
        for position, shared in counts.items():
            union = total + len(trigrams_of(self.entries[position][2])) - shared
            score = shared / union if union else 0.0
            if score >= threshold:
                fuzzy.append((position, score))
        return fuzzy


def trigrams_of(normalized: str) -> set[str]:
    """Триграммы уже нормализованной строки."""
    padded = f"  {normalized} "
    return {padded[i:i + 3] for i in range(max(1, len(padded) - 2))}


_INDEX_CACHE: "OrderedDict[str, SearchIndex]" = OrderedDict()
INDEX_LIMIT = 2


def index_for(objects: list[Any], revision_id: str | None = None) -> SearchIndex:
    """Индекс поиска ревизии: строится один раз и переиспользуется."""
    if revision_id is None:
        key = f"objects:{id(objects)}:{len(objects)}"
    else:
        key = revision_id
    cached = _INDEX_CACHE.get(key)
    if cached is not None:
        _INDEX_CACHE.move_to_end(key)
        return cached
    index = SearchIndex(objects)
    _INDEX_CACHE[key] = index
    _INDEX_CACHE.move_to_end(key)
    while len(_INDEX_CACHE) > INDEX_LIMIT:
        _INDEX_CACHE.popitem(last=False)
    return index


def search_objects(objects: list[Any], query: str, *, limit: int = 50,
                   threshold: float = 0.3, revision_id: str | None = None) -> list[dict[str, Any]]:
    """Ищет объекты по подписи с учётом RU-нормализации и транслитерации."""
    return index_for(objects, revision_id).search(query, limit=limit, threshold=threshold)

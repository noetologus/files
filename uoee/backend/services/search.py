"""Поиск, понимающий русский: нормализация, транслитерация, триграммы (§25.5)."""
from __future__ import annotations

import re
import unicodedata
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
        for size in (4, 3, 2):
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
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


class SearchIndex:
    """Индекс поиска: нормализация, транслитерация и триграммы считаются один раз.

    Без индекса каждый запрос транслитерировал подпись каждого объекта, из-за чего
    p95 на 3.4k сущностей достигал 700 ms при бюджете §15.2 в 300 ms.
    """

    def __init__(self, objects: list[Any]) -> None:
        self.entries: list[tuple[Any, str, str, str, set[str]]] = []
        self.postings: dict[str, list[int]] = {}
        for obj in objects:
            label = obj.preferred_label or obj.native_id
            haystack = normalize_query(" ".join(filter(None, [label, obj.native_id, obj.description or ""])))
            entry = (obj, label, haystack, transliterate(haystack), trigrams(haystack))
            position = len(self.entries)
            self.entries.append(entry)
            for gram in entry[4]:
                self.postings.setdefault(gram, []).append(position)

    def search(self, query: str, *, limit: int = 50, threshold: float = 0.3) -> list[dict[str, Any]]:
        """Ранжирует объекты: точная подстрока, транслитерация, триграммное сходство."""
        normalized = normalize_query(query)
        latin = transliterate(normalized)
        cyrillic = detransliterate(latin)
        exact: list[tuple[int, float]] = []
        for position, entry in enumerate(self.entries):
            haystack = entry[2]
            if normalized and normalized in haystack:
                exact.append((position, 1.0))
            elif latin and latin in entry[3]:
                exact.append((position, 0.9))
            elif cyrillic and cyrillic in haystack:
                exact.append((position, 0.85))
        fuzzy: list[tuple[int, float]] = []
        query_grams = trigrams(query)
        if query_grams:
            counts: dict[int, int] = {}
            for gram in query_grams:
                for position in self.postings.get(gram, ()):
                    counts[position] = counts.get(position, 0) + 1
            total = len(query_grams)
            for position, shared in counts.items():
                union = total + len(self.entries[position][4]) - shared
                score = shared / union if union else 0.0
                if score >= threshold:
                    fuzzy.append((position, score))
        merged: dict[int, float] = {}
        for position, score in exact + fuzzy:
            if score > merged.get(position, 0.0):
                merged[position] = score
        ranked = sorted(merged.items(), key=lambda item: (-item[1], self.entries[item[0]][1]))
        results: list[dict[str, Any]] = []
        for position, score in ranked[:limit]:
            obj, label = self.entries[position][0], self.entries[position][1]
            results.append({"uid": obj.internal_uid, "native_id": obj.native_id, "label": label,
                            "type": obj.canonical_type, "score": round(score, 3)})
        return results


_LAST_INDEX: tuple[int, int, SearchIndex] | None = None


def index_for(objects: list[Any]) -> SearchIndex:
    """Индекс для списка объектов; последний построенный переиспользуется."""
    global _LAST_INDEX
    key = (id(objects), len(objects))
    if _LAST_INDEX is not None and _LAST_INDEX[0] == key[0] and _LAST_INDEX[1] == key[1]:
        return _LAST_INDEX[2]
    index = SearchIndex(objects)
    _LAST_INDEX = (key[0], key[1], index)
    return index


def search_objects(objects: list[Any], query: str, *, limit: int = 50,
                   threshold: float = 0.3) -> list[dict[str, Any]]:
    """Ищет объекты по подписи с учётом RU-нормализации и транслитерации."""
    return index_for(objects).search(query, limit=limit, threshold=threshold)

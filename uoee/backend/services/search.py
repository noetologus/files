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


def search_objects(objects: list[Any], query: str, *, limit: int = 50,
                   threshold: float = 0.3) -> list[dict[str, Any]]:
    """Ищет объекты по подписи с учётом RU-нормализации и транслитерации."""
    normalized = normalize_query(query)
    latin = transliterate(normalized)
    cyrillic = detransliterate(latin)
    scored: list[dict[str, Any]] = []
    for obj in objects:
        label = obj.preferred_label or obj.native_id
        haystack = normalize_query(" ".join(filter(None, [label, obj.native_id, obj.description or ""])))
        score = 0.0
        if normalized and normalized in haystack:
            score = 1.0
        elif latin and latin in transliterate(haystack):
            score = 0.9
        elif cyrillic and cyrillic in haystack:
            score = 0.85
        else:
            score = similarity(query, label)
        if score >= threshold:
            scored.append({"uid": obj.internal_uid, "native_id": obj.native_id, "label": label,
                           "type": obj.canonical_type, "score": round(score, 3)})
    scored.sort(key=lambda item: (-item["score"], item["label"]))
    return scored[:limit]

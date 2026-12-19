"""Cheap, deterministic language detection for the three supported parsing models."""
from __future__ import annotations

import re

SUPPORTED = ("ru", "nl", "en")
MODEL_NAME = {
    "ru": "ru_core_news_sm",
    "nl": "nl_core_news_sm",
    "en": "en_core_web_sm",
}
LANG_LABEL = {"ru": "Russian", "nl": "Dutch", "en": "English", "auto": "auto"}

_CYRILLIC = re.compile(r"[А-Яа-яЁё]")
_WORD = re.compile(r"[A-Za-zА-Яа-яЁё]+", re.UNICODE)

_NL_STOP = {
    "de", "het", "een", "van", "en", "is", "wordt", "worden", "door", "met", "voor",
    "op", "dat", "die", "niet", "als", "bij", "om", "te", "zijn", "heeft", "hebben",
    "kan", "kunnen", "moet", "moeten", "vanuit", "tussen", "zonder", "over", "onder",
    "deze", "dit", "dat", "er", "ook", "maar", "of", "aan", "naar", "uit", "per",
}
_EN_STOP = {
    "the", "a", "an", "of", "and", "is", "are", "was", "were", "to", "in", "on",
    "for", "with", "that", "this", "these", "those", "by", "as", "at", "from", "it",
    "be", "has", "have", "can", "will", "not", "or", "than", "then", "when", "which",
}
_RU_STOP = {
    "и", "в", "во", "не", "что", "он", "на", "я", "с", "со", "как", "а", "то", "все",
    "она", "так", "его", "но", "да", "ты", "к", "у", "же", "вы", "за", "бы", "по",
    "только", "ее", "мне", "было", "вот", "от", "меня", "еще", "нет", "о", "из",
    "ему", "теперь", "когда", "даже", "ну", "вдруг", "ли", "если", "уже", "или",
}


def _score(words: list[str], stop: set[str]) -> float:
    if not words:
        return 0.0
    return sum(1 for word in words if word in stop) / len(words)


def detect_language(text: str, hint: str = "auto") -> tuple[str, float]:
    """Return (lang, confidence). Explicit hints win; otherwise use script + stopwords."""
    if hint in SUPPORTED:
        return hint, 1.0
    sample = text[:20000]
    words = [word.lower() for word in _WORD.findall(sample)]
    if not words:
        return "en", 0.0
    cyrillic = len(_CYRILLIC.findall(sample))
    letters = sum(1 for char in sample if char.isalpha())
    if letters and cyrillic / letters > 0.25:
        return "ru", min(1.0, cyrillic / letters)
    nl = _score(words, _NL_STOP)
    en = _score(words, _EN_STOP)
    if nl >= 0.08 and nl >= en:
        return "nl", min(1.0, 0.5 + nl)
    if en >= 0.08:
        return "en", min(1.0, 0.5 + en)
    # Dutch and English share the Latin script; default to English only after the
    # stopword test fails. The caller can always override with lang=nl.
    return "en", 0.25

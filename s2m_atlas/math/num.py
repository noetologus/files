"""Locale-aware number parsing. Never a blind replace(',', '.')."""
from __future__ import annotations
import re

WORD_NUMBERS = {
    "ноль": 0, "один": 1, "одна": 1, "два": 2, "две": 2, "три": 3, "четыре": 4,
    "пять": 5, "шесть": 6, "семь": 7, "восемь": 8, "девять": 9, "десять": 10,
    "одиннадцать": 11, "двенадцать": 12, "тринадцать": 13, "четырнадцать": 14,
    "пятнадцать": 15, "шестнадцать": 16, "семнадцать": 17, "восемнадцать": 18,
    "девятнадцать": 19, "двадцать": 20, "тридцать": 30, "сорок": 40,
    "пятьдесят": 50, "шестьдесят": 60, "семьдесят": 70, "восемьдесят": 80,
    "девяносто": 90, "сто": 100, "двести": 200, "триста": 300, "четыреста": 400,
    "пятьсот": 500, "шестьсот": 600, "семьсот": 700, "восемьсот": 800,
    "девятьсот": 900, "тысяча": 1000,
}


def parse_number_words(text: str) -> float | None:
    words = [w for w in re.split(r"[\s-]+", text.lower()) if w]
    if not words or any(w not in WORD_NUMBERS for w in words):
        return None
    total = 0
    for w in words:
        total += WORD_NUMBERS[w]
    return float(total)


SCALES = {"тыс": 1e3, "тысяч": 1e3, "thousand": 1e3, "млн": 1e6, "million": 1e6,
          "млрд": 1e9, "billion": 1e9,
          "duizend": 1e3, "miljoen": 1e6, "miljard": 1e9}


def _clean(raw: str) -> str:
    return raw.replace("\u00a0", " ").replace("\u202f", " ").strip()


def parse_number(raw: str, locale: str) -> tuple[float | None, list[tuple[float, str]]]:
    """Return (value, alternatives). Ambiguous locale returns value=None and two alternatives."""
    s = _clean(raw)
    words = parse_number_words(s)
    if words is not None:
        return words, []
    s = s.replace("O", "0").replace("О", "0").replace("o", "0")
    compact = s.replace(" ", "").replace("\u00a0", "").replace("\u202f", "")
    # Scientific notation is locale-free: 3e8 and 1.66e-27 mean the same thing
    # in every language, and the digit filter below would cut the exponent.
    if re.fullmatch(r"[-+]?\d+(?:[.,]\d+)?[eE][-+]?\d+", compact):
        try:
            return float(compact.replace(",", ".")), []
        except ValueError:
            return None, []
    s = re.sub(r"[^\d.,+\-]", "", s)
    if not s or not re.search(r"\d", s):
        return None, []
    if locale == "ru":
        # spaces group thousands, comma is decimal, dot is a thousands separator.
        # A single fractional digit next to a scale word is the common 1.2 млн form.
        if "." in s and "," not in s and len(s.split(".")[-1]) != 3:
            s2 = s.replace(" ", "")
        else:
            s2 = s.replace(" ", "").replace(".", "").replace(",", ".")
        try:
            return float(s2), []
        except ValueError:
            return None, []
    if locale == "nl":
        # Dutch writes 4,2 miljoen and 1.200,50: the comma is decimal, the dot
        # groups thousands.  A dot before anything but three digits is decimal
        # ("1.5 m/s" is one and a half, not fifteen), which the old rule broke.
        compact = s.replace(" ", "")
        if "," in compact:
            s2 = compact.replace(".", "").replace(",", ".")
        elif compact.count(".") == 1 and len(compact.split(".")[1]) == 3 and len(compact.split(".")[0]) <= 3:
            s2 = compact.replace(".", "")
        else:
            s2 = compact
        try:
            return float(s2), []
        except ValueError:
            return None, []
    if locale == "en":
        s2 = s.replace(" ", "").replace(",", "")
        try:
            return float(s2), []
        except ValueError:
            return None, []
    # ambiguous: both readings are preserved and the caller must create a blocking ambiguity
    try:
        en = float(s.replace(" ", "").replace(",", ""))
    except ValueError:
        en = None
    try:
        ru = float(s.replace(" ", "").replace(".", "").replace(",", "."))
    except ValueError:
        ru = None
    alts = []
    if en is not None:
        alts.append((en, "en"))
    if ru is not None and (en is None or abs(ru - en) > 1e-12):
        alts.append((ru, "ru"))
    return None, alts


def apply_scale(value: float | None, scale_word: str | None) -> float | None:
    if value is None or not scale_word:
        return value
    return value * SCALES.get(scale_word.lower(), 1.0)

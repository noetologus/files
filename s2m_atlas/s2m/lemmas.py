"""Lemma instead of stem (K2).

`s02_morph.lemma_noun` truncates a final vowel, and a truncation is not a word, so one object printed two names (`труба` in one
sentence, `труб` in another) and every downstream comparison had to repair the
difference with a consonant skeleton.

This module restores the lemma through `lemmas.json`, the noun list of the
authored corpus, and a stem index built from it: the truncation of a known lemma
maps back to that lemma. An unknown word is returned unchanged, because a guess
is worse than a stem — the rule the plan states as "no truncation of unknown
words". Abbreviations are never lemmatised: `ГЭС` stays `гэс`.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

SCHEMA = "s2m.lemmas/1.0"
FIXTURE = Path(__file__).resolve().with_name("lemmas.json")

_ABBREV = re.compile(r"^[А-ЯЁ]{2,}$")
_index: dict[str, str] | None = None
_known: set[str] = set()


def _normal(text: str) -> str:
    return (text or "").strip().lower().replace("ё", "е")


def _stem(word: str) -> str:
    from .s02_morph import lemma_noun

    return lemma_noun(word)


def _stem_variants(lemma: str) -> list[str]:
    """Every truncation a case form of this lemma can produce.

    `lemma_noun` cuts a final vowel; a soft sign, a `-ок` or a `-ец` survives
    it, while a genitive form drops it. The index therefore carries the
    truncation of the lemma and the truncations a form of it can yield, and
    nothing else: a variant is added only where Russian actually drops the
    letter.
    """
    out = [_stem(lemma)]
    if lemma.endswith("ь"):
        out.append(lemma[:-1])
    if lemma.endswith(("ие", "ье")):
        # "давление" loses its final letter in the genitive "давления".
        out.append(lemma[:-1])
    if lemma.endswith("й"):
        out.append(lemma[:-1])
    if lemma.endswith("ие"):
        # "ускорение" is instrumental "ускорением"; the corpus states a value
        # with that case ("движется с ускорением 2 м/с2").
        out.append(lemma[:-2] + "ием")
    if lemma.endswith("о"):
        # "тело" is instrumental "телом"; the vowel is kept, unlike the
        # truncation of the nominative.
        out.append(lemma[:-1] + "ом")
    if lemma.endswith("ел") and len(lemma) >= 4:
        # "котел" loses its vowel in "котла"; the truncation keeps both letters.
        out.append(lemma[:-2] + lemma[-1])
    if lemma.endswith(("ок", "ек", "ец")) and len(lemma) > 4:
        out.append(lemma[:-2] + lemma[-1])
    # a feminine noun in -ка drops the vowel in the genitive plural
    if lemma.endswith("ка") and len(lemma) > 4:
        sibilant = {"ж": "е", "ш": "е", "ч": "е", "щ": "е"}.get(lemma[-3], "о")
        out.append(lemma[:-2] + sibilant + "к")
    return [v for v in out if len(v) >= 3]


def _load() -> dict[str, str]:
    global _index
    if _index is not None:
        return _index
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    if data.get("schema") != SCHEMA:
        raise ValueError(f"lemmas.json has schema {data.get('schema')!r}, expected {SCHEMA!r}")
    index: dict[str, str] = {}
    for item in data["nouns"]:
        lemma = _normal(item["lemma"])
        _known.add(lemma)
        index[lemma] = lemma
        for variant in _stem_variants(lemma):
            index.setdefault(variant, lemma)
    _index = index
    return index


def is_known(word: str) -> bool:
    """Whether the word is a lemma in the corpus dictionary."""
    _load()
    return _normal(word) in _known


def lemma(word: str) -> str:
    """Return the noun lemma, or the word itself when it is not known."""
    raw = (word or "").strip()
    if not raw:
        return ""
    if _ABBREV.match(raw):
        return _normal(raw)
    low = _normal(raw)
    if low.isascii():
        # The Russian index cannot answer for an English word; its regular
        # plural is the lemma: the plural of "request" is that word without its "s".
        return _stem(low)
    index = _load()
    if low in index:
        return index[low]
    stem = _stem(low)
    if stem in index:
        return index[stem]
    # An unknown word keeps its shape, but a truncated stem is not a word: a
    # feminine case ending states the nominative, so only those are restored.
    if low != stem and len(stem) >= 3 and low.endswith(("ка", "ки", "ке", "ку", "кой", "кам", "ками", "ках")):
        return stem + "а"
    return low


_DAMAGED = re.compile(r"[A-Za-zА-Яа-яЁё]{2,}\?+[A-Za-zА-Яа-яЁё]*")


def _repair_word(word: str) -> str | None:
    """The one dictionary lemma a damaged word can be, or None when ambiguous."""
    low = _normal(word)
    if low.count("?") > 2:
        return None
    # "Расх??д" lost "о" and "д" to one OCR hole, so a run of "?" stands for
    # one or two letters, not for exactly as many as there are marks.
    pattern = re.compile("^" + ".{0,2}".join(re.escape(part) for part in re.split(r"\?+", low)) + "$")
    hits = sorted(lemma for lemma in _known if pattern.match(lemma))
    if len(hits) != 1:
        return None
    fixed = hits[0]
    return fixed[0].upper() + fixed[1:] if word[:1].isupper() else fixed


def repair_text(text: str) -> str:
    """Restore words whose letters were lost to OCR ("Расх??д" -> "расход").

    A repair happens only when the dictionary has exactly one word of that
    shape, so an ambiguous damage stays damaged and the pipeline keeps skipping
    it instead of inventing a name.
    """
    _load()

    def swap(match: re.Match[str]) -> str:
        fixed = _repair_word(match.group(0))
        return fixed if fixed else match.group(0)

    return _DAMAGED.sub(swap, text or "")


def lemma_or_stem(word: str) -> str:
    """Lemma when known, the old truncation otherwise.

    Callers that used `lemma_noun` directly keep their behaviour on unknown
    words; only known corpus nouns change, which is what K2 asks for.
    """
    low = _normal(word)
    if not low:
        return ""
    if low.isascii():
        return _stem(low)
    index = _load()
    if low in index:
        return index[low]
    stem = _stem(low)
    return index.get(stem, stem)

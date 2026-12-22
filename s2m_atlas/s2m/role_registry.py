"""Attribute cues for ru, en and nl (R7.1, R7.3).

The registry is a table, not a guesser: a word resolves an attribute only when
it is listed for its own language.  A Latin word in a Dutch sentence does not
fall back to the English list, and a word that is not listed yields no
attribute, which the caller must treat as a gap.

`require_role` is the refusing entry point: it raises `RoleUnavailable` instead
of returning a plausible class, so a caller cannot silently proceed with
`unknown` where the text names a measurable property.
"""
from __future__ import annotations

from .taxonomy import ATTRIBUTE_CLASSES

LANGS = ("ru", "en", "nl")

# One cue per language per class; the gate checks that the three languages cover
# the same class set and that no cue is shared between languages by accident.
ROLE_CUES: dict[str, dict[str, str]] = {
    "ru": {
        "давлен": "pressure", "температур": "temperature", "расход": "flow",
        "мощност": "power", "скорост": "speed", "масс": "mass",
        "объем": "volume", "длин": "length",
        "стоимост": "cost", "врем": "time",
    },
    "en": {
        "pressure": "pressure", "temperature": "temperature", "flow": "flow",
        "power": "power", "speed": "speed", "mass": "mass",
        "volume": "volume", "length": "length", "cost": "cost", "time": "time",
    },
    "nl": {
        "druk": "pressure", "temperatuur": "temperature", "debiet": "flow",
        "vermogen": "power", "snelheid": "speed", "massa": "mass",
        "volume": "volume", "lengte": "length", "kosten": "cost", "tijd": "time",
    },
}


class RoleUnavailable(LookupError):
    """The language has no cue for this word; the caller must report a gap."""


def normalize(word: str) -> str:
    return (word or "").lower().replace("ё", "е").strip()


def cue_role(word: str, lang: str) -> str | None:
    """The attribute a word names in its own language, or None."""
    table = ROLE_CUES.get(lang)
    if table is None:
        return None
    flat = normalize(word)
    for cue, role in table.items():
        if flat == cue or flat.startswith(cue):
            return role
    return None


def require_role(word: str, lang: str) -> str:
    role = cue_role(word, lang)
    if role is None:
        raise RoleUnavailable(f"{lang}: no role cue for {word!r}")
    return role


def classes_for(lang: str) -> set[str]:
    return set(ROLE_CUES.get(lang, {}).values())


def parity_problems() -> list[str]:
    """Every language must cover the same closed classes and stay in the set."""
    problems: list[str] = []
    reference = classes_for("ru")
    for lang in LANGS:
        classes = classes_for(lang)
        if classes != reference:
            problems.append(f"{lang}: classes {sorted(reference ^ classes)} differ from ru")
        outside = classes - ATTRIBUTE_CLASSES
        if outside:
            problems.append(f"{lang}: {sorted(outside)} outside the closed set")
        for cue in ROLE_CUES.get(lang, {}):
            if not cue or cue != normalize(cue):
                problems.append(f"{lang}: cue {cue!r} is not normalized")
    # A cue shared by two languages is allowed only for a cognate ("volume"),
    # and then both must map it to the same class.
    for lang_a in LANGS:
        for lang_b in LANGS:
            if lang_a >= lang_b:
                continue
            shared = set(ROLE_CUES[lang_a]) & set(ROLE_CUES[lang_b])
            for cue in sorted(shared):
                if ROLE_CUES[lang_a][cue] != ROLE_CUES[lang_b][cue]:
                    problems.append(f"{cue!r}: {lang_a}/{lang_b} disagree")
    return problems

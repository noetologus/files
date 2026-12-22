"""Morphology port (R2.1): lemma, is_known, is_abbreviation.

The rules live in ``s2m/lemmas.py`` and ``s2m/s02_morph.py``; this module only
gives callers outside the domain a stable surface.  No network, no clock, no
randomness — the same word always yields the same lemma.
"""
from __future__ import annotations

import re

from ..s2m.lemmas import is_known as _is_known
from ..s2m.lemmas import lemma as _lemma

ABBREVIATION = re.compile(r"^[А-ЯЁA-Z]{2,}$")


def lemma(word: str) -> str:
    """The dictionary lemma of a word; an unknown word is returned unchanged.

    An abbreviation keeps its case: "ГЭС" is a name, and lowercasing it to
    "гэс" would make two different names compare equal.
    """
    if is_abbreviation(word):
        return word
    return _lemma(word)


def is_known(word: str) -> bool:
    """Whether the lemma dictionary covers this word."""
    return _is_known(word)


def is_abbreviation(word: str) -> bool:
    """All-caps Cyrillic or Latin of two or more letters: ГЭС, АСУ, ACS."""
    return bool(ABBREVIATION.match((word or "").strip()))

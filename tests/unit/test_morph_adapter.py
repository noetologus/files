"""R2.1/R2.4/R2.6: the morphology port is deterministic and never truncates."""
from __future__ import annotations

import pytest

from s2m_atlas.adapters.morph import is_abbreviation, is_known, lemma


@pytest.mark.parametrize("word,expected", [
    ("сети", "сеть"),
    ("сеть", "сеть"),
    ("клея", "клей"),
    ("трубы", "труба"),
    ("ставка", "ставка"),
    ("компании", "компания"),
    ("участка", "участок"),
])
def test_paradigms_resolve_to_a_lemma(word, expected):
    assert lemma(word) == expected


@pytest.mark.parametrize("word", ["ГЭС", "АСУ", "ACS"])
def test_an_abbreviation_is_not_lemmatised(word):
    assert is_abbreviation(word)
    assert lemma(word) == word


def test_an_unknown_word_is_returned_as_is():
    """R2.4: truncation is refused, so a word the dictionary lacks keeps its form."""
    assert not is_known("квазистационарность")
    assert lemma("квазистационарность") == "квазистационарность"


def test_the_port_is_pure():
    first = [lemma(w) for w in ("сети", "клея", "трубы")]
    second = [lemma(w) for w in ("сети", "клея", "трубы")]
    assert first == second

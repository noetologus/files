"""Dutch morphology: the closed lexicon, the Snowball stemmer and its index."""
from __future__ import annotations

from s2m_atlas.s2m.nl_morph import (
    is_adj,
    is_function,
    is_known,
    is_noun,
    is_verb,
    lemma,
    looks_dutch,
    stem,
)


def test_snowball_stemmer_follows_the_reference_cases() -> None:
    assert stem("pompen") == "pomp"
    assert stem("leidingen") == "leiding"
    assert stem("temperaturen") == "temperatur"
    assert stem("") == ""
    assert stem("ypsilon").startswith("y")


def test_stemmer_handles_the_derivational_suffixes() -> None:
    assert stem("mogelijkheden") == "mogelijk"
    assert stem("snelheden") == "snelheid"
    assert stem("vriendelijke") == "vriendelijk"
    assert stem("belangrijk") == "belangrijk"
    assert stem("lopend") == "lopend"
    assert stem("meetbaar") == "meetbar"
    assert stem("betaalbaar") == "betal"
    assert stem("eigenlijk") == "eigen"
    assert stem("moeilijkheden") == "moeilijk"
    assert stem("heerlijke") == "heerlijk"
    assert stem("klasse") == "klas"
    assert stem("poppen") == "popp"


def test_stemmer_undoes_the_consonant_alternations() -> None:
    assert stem("kleppen") == "klepp"
    assert lemma("kleppen") == "klep"
    assert lemma("bedrijven") == "bedrijf"
    assert lemma("huizen") is None, "the lexicon is closed: an unlisted noun stays unknown"


def test_plural_and_derived_forms_resolve_to_the_lemma() -> None:
    assert lemma("pompen") == "pomp"
    assert lemma("leidingen") == "leiding"
    assert lemma("goederen") == "goed"
    assert lemma("onbekendwoord") is None


def test_part_of_speech_comes_from_the_lexicon_not_the_ending() -> None:
    assert is_noun("pomp") and not is_noun("pompt")
    assert is_adj("pneumatische") and not is_adj("pomp")
    assert is_verb("levert") and is_verb("pompen")
    assert is_verb("verwarmen")
    assert not is_verb("pomp")
    assert is_function("van") and not is_function("pomp")
    assert is_known("leiding") and not is_known("onbekendwoord")


def test_dutch_score_counts_stop_words_and_domain_nouns() -> None:
    assert looks_dutch("De pomp levert water.") >= 3
    # "water" is shared with English, so the English sentence scores below the
    # Dutch one rather than at zero.
    assert looks_dutch("The pump delivers water.") < looks_dutch("De pomp levert water.")

"""Dutch (nl) support: detection, morphology, locale numbers and roles."""
from __future__ import annotations

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.math.num import apply_scale, parse_number
from s2m_atlas.s2m.nl_morph import is_function, is_known, lemma
from s2m_atlas.s2m.s01_lang import detect


def _quantities(text: str):
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return [(q.attribute, q.value, q.unit_norm) for q in pkg.quantities]


def _names(text: str) -> list[str]:
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return sorted(e.canonical_name for e in pkg.entities)


def test_dutch_sentence_is_detected_over_english_reading() -> None:
    assert detect("De omzet in januari was 4,2 miljoen euro.").lang == "nl"
    assert detect("De pomp levert 40 m3 per uur.").lang == "nl"
    assert detect("The pump delivers 40 m3 per hour.").lang == "en"


def test_dutch_morphology_tables_are_reachable() -> None:
    assert is_known("pomp")
    assert is_function("van")
    assert lemma("goederen") == "goed"


def test_dutch_locale_reads_comma_as_decimal_and_scale_words() -> None:
    assert parse_number("4,2", "nl") == (4.2, [])
    assert parse_number("1.200,50", "nl") == (1200.5, [])
    assert apply_scale(4.2, "miljoen") == 4_200_000.0
    assert apply_scale(1.5, "miljard") == 1_500_000_000.0


def test_dutch_flow_and_period_merge() -> None:
    assert _quantities("De pomp levert 40 m3 per uur.") == [("flow", 40.0, "m3/h")]
    assert _quantities("De pomp verpompt 30 m3/h.") == [("flow", 30.0, "m3/h")]


def test_dutch_temperature_unit_is_normalised() -> None:
    assert _quantities("De temperatuur van het water is 22 graden.") == [
        ("temperature", 22.0, "degC")]


def test_dutch_two_copular_clauses_keep_both_measures() -> None:
    assert _quantities("De temperatuur is 22 graden en de druk is 6 bar.") == [
        ("temperature", 22.0, "degC"), ("pressure", 6.0, "bar")]


def test_dutch_measure_with_owner_names_the_owner() -> None:
    assert _names("De druk in de leiding is 6 bar.") == ["leiding"]
    assert _names("Het debiet van de pomp is 40 m3/h.") == ["pomp"]
    assert _names("De temperatuur van het water is 22 graden.") == ["water"]


def test_dutch_copular_measure_without_owner_stays_participant() -> None:
    assert _names("De temperatuur is 22 graden.") == ["temperatuur"]


def test_dutch_currency_and_revenue_roles() -> None:
    assert _quantities("De omzet in januari was 4,2 miljoen euro.") == [
        ("revenue", 4_200_000.0, "EUR")]
    assert _quantities("De kosten van de levering bedragen 1200 euro per pallet.") == [
        ("cost", 1200.0, "EUR")]


def test_dutch_head_and_capacity_roles() -> None:
    assert _quantities(
        "De pomp verpompt 30 m3/h bij een opvoerhoogte van 28 m.") == [
        ("flow", 30.0, "m3/h"), ("head", 28.0, "m")]
    assert _quantities("De lijn produceert 340 stuks per ploeg.") == [
        ("capacity", 340.0, "stuks/shift")]

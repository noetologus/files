"""R7.4: English rate, currency and symbol branches after the clause fixes."""
from __future__ import annotations

from s2m_atlas.app.pipeline import analyze_texts


def _quantities(text: str):
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return [(q.attribute, q.value, q.unit_norm) for q in pkg.quantities]


def _names(text: str) -> list[str]:
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return sorted(e.canonical_name for e in pkg.entities)


def test_count_noun_per_period_is_a_rate() -> None:
    assert _quantities("The server processes 500 requests per minute.") == [
        ("rate", 500.0, "1/min")]
    assert _names("The server processes 500 requests per minute.") == [
        "request", "server"]


def test_currency_word_forms_carry_the_currency_dimension() -> None:
    assert _quantities("Revenue in January was 4.2 million rubles.") == [
        ("revenue", 4200000.0, "RUB")]


def test_prepositional_phrase_is_not_a_symbol() -> None:
    # "in the heating system" must not become the symbol "the" with unit
    # "heating"; the boiler sentence names three participants and no value.
    assert _quantities("The boiler heats the coolant in the heating system.") == []
    assert _names("The boiler heats the coolant in the heating system.") == [
        "boiler", "coolant", "system"]


def test_symbol_period_is_still_read() -> None:
    assert _quantities("Meeting after t hours.") == [("time", None, "h")]
    assert _quantities("Встреча через t часов.") == [("time", None, "h")]


def test_copular_measure_is_a_participant() -> None:
    text = "Temperature is 22 degC and pressure is 6 bar."
    assert _names(text) == ["pressure", "temperature"]


def test_owner_measure_stays_a_qualifier() -> None:
    # "Температура воздуха 22 °C" measures the air; the measure itself is not a
    # second participant.
    assert _names("Температура воздуха 22 °C.") == ["воздух"]
    assert _names("Напряжение питания 24 В, ток 2 А.") == ["питание"]

"""Numeric reading: scientific notation, change ranges, norms and scale words.

Each case pins a rule that the corpus exposed; none of them names a fixture ID.
"""
from __future__ import annotations

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.math.num import parse_number
from s2m_atlas.s2m.entity_policy import is_measure


def _quantities(text: str):
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return [(q.attribute, q.value, q.unit_norm) for q in pkg.quantities]


def _names(text: str) -> list[str]:
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return sorted(e.canonical_name for e in pkg.entities)


def test_scientific_notation_is_locale_free() -> None:
    assert parse_number("3e8", "ru") == (300000000.0, [])
    assert parse_number("1.66e-27", "en") == (1.66e-27, [])
    assert _quantities("Скорость света 3e8 м/с.") == [("speed", 300000000.0, "m/s")]
    assert _quantities("Масса атома 1.66e-27 кг.") == [("mass", 1.66e-27, "kg")]


def test_year_after_number_stays_a_date() -> None:
    assert _quantities("В 2024 году доход 3 млн руб.") == [
        ("revenue", 3000000.0, "RUB")]


def test_change_range_names_both_readings() -> None:
    assert _quantities("Дебит скважины упал с 45 до 38 т в сутки за месяц.") == [
        ("mass", 45.0, "t"), ("mass", 38.0, "t")]
    assert _quantities("Цена выросла с 1450 до 1620 руб. за квартал.") == [
        ("price", 1450.0, "RUB"), ("price", 1620.0, "RUB")]


def test_norm_base_is_not_a_measurement() -> None:
    assert _quantities("Расход топлива 28 л на 100 км.") == [("volume", 28.0, "l")]


def test_change_verb_makes_the_period_a_rate() -> None:
    assert _quantities("Уровень воды снижается на 0.6 м в сутки.") == [
        ("rate", 0.6, "m/day")]
    assert _quantities("Скорость коррозии 0.1 мм в год.") == [
        ("rate", 0.1, "mm/year")]


def test_percentage_keeps_its_share_reading() -> None:
    # A share per period is still a share, not a rate.
    assert _quantities("Население города растёт на 1.8 % в год.") == [
        ("ratio", 1.8, "%")]


def test_scale_word_applies_when_the_locale_is_unknown() -> None:
    assert _quantities("Выручка revenue 48 млн руб.") == [
        ("revenue", 48000000.0, "RUB")]
    assert _quantities("The contract, контракт, price 1.2 million EUR.") == [
        ("price", 1200000.0, "EUR")]


def test_medium_after_a_unit_is_a_participant() -> None:
    assert _names("De tank bevat 12 m3 water.") == ["tank", "water"]
    assert _names("The tank holds 12 m3 water.") == ["tank", "water"]


def test_measure_after_a_unit_is_not_a_participant() -> None:
    # "28 m head" is a head, not a medium.
    assert _names("The pump, насос, delivers 36 m3/h at 28 m head.") == [
        "pump", "насос"]


def test_diameter_is_a_measure_in_every_language() -> None:
    assert is_measure("diameter")
    assert _names("De diameter van de leiding is 108 mm.") == ["leiding"]
    assert _names("The pipe diameter is 108 mm.") == ["pipe"]
    assert _names("Диаметр трубы 108 мм.") == ["труба"]

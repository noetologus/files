"""Locale-aware numbers: a comma is never blindly a decimal point."""
from __future__ import annotations

from s2m_atlas.math.num import apply_scale, parse_number, parse_number_words


def test_russian_grouping_and_decimals():
    assert parse_number("1 234,5", "ru")[0] == 1234.5
    assert parse_number("1.234.567", "ru")[0] == 1234567.0
    assert parse_number("1.2 млн", "ru")[0] == 1.2


def test_english_grouping_and_decimals():
    assert parse_number("1,234.5", "en")[0] == 1234.5
    assert parse_number("1 234", "en")[0] == 1234.0


def test_an_ambiguous_locale_keeps_both_readings_and_no_value():
    value, alts = parse_number("1,234", "auto")
    assert value is None
    assert sorted(a[1] for a in alts) == ["en", "ru"]
    assert dict((locale, number) for number, locale in alts) == {"en": 1234.0, "ru": 1.234}

    value, alts = parse_number("12", "auto")
    assert value is None and [a[1] for a in alts] == ["en"], "one reading is one alternative"


def test_text_without_digits_is_not_a_number():
    assert parse_number("нет данных", "ru") == (None, [])
    assert parse_number("", "en") == (None, [])


def test_broken_separators_return_no_value_instead_of_raising():
    assert parse_number("1,2,3,", "ru")[0] is None
    assert parse_number("1.2.3.4.5", "en")[0] is None


def test_word_numbers_and_scales():
    assert parse_number_words("двадцать пять") == 25.0
    assert parse_number_words("двадцать пять рублей") is None
    assert parse_number("двадцать", "ru") == (20.0, [])
    assert apply_scale(2.0, "млн") == 2_000_000.0
    assert apply_scale(2.0, "unknown") == 2.0
    assert apply_scale(None, "млн") is None

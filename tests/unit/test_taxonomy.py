"""The closed attribute taxonomy: one class per value, one name per class.

These tests pin the rules that the 400-document measurement forced: a value's
class comes from the noun phrase it attaches to, a construction outranks a noun,
and a unit may overrule a property it contradicts. They also pin the abstention
path, because a placeholder class is worse than an honest "unknown".
"""
from __future__ import annotations

import re

import pytest

from s2m_atlas.eval import corpus as C
from s2m_atlas.s2m.roles import attribute_for
from s2m_atlas.s2m.taxonomy import (
    ATTRIBUTE_CLASSES,
    PROPERTY_CLASSES,
    resolve_attribute,
)


def _attr(text: str, needle: str, unit: str = "", unit_cls: str | None = None) -> str | None:
    start = text.index(needle)
    return resolve_attribute(text, start, unit_cls, unit)


def test_closed_set_matches_the_corpus():
    corpus_classes = {q["attribute"] for rec in C.items().values()
                      for q in rec["expected"]["quantities"]}
    assert corpus_classes <= ATTRIBUTE_CLASSES
    assert corpus_classes == ATTRIBUTE_CLASSES - {"unknown"}


def test_every_lexicon_class_is_closed():
    assert {cls for _, cls in PROPERTY_CLASSES} <= ATTRIBUTE_CLASSES


@pytest.mark.parametrize("text,needle,expected", [
    ("Допуск на диаметр 50 мм составляет 0.2 мм.", "50", "diameter"),
    ("Допуск на диаметр 50 мм составляет 0.2 мм.", "0.2", "tolerance"),
    ("Масса изделия 48 кг, допуск 0.5 кг.", "48", "mass"),
    ("Масса изделия 48 кг, допуск 0.5 кг.", "0.5", "tolerance"),
    ("Сила давления 120 Н на площадь 0.4 м2.", "120", "force"),
    ("Сила давления 120 Н на площадь 0.4 м2.", "0.4", "area"),
    ("Маржа по проекту 15–18 %.", "18", "margin"),
    ("Гарантийный срок насоса 36 месяцев.", "36", "duration"),
    ("Время срабатывания клапана 0.3 с.", "0.3", "time"),
])
def test_noun_phrase_decides(text, needle, expected):
    assert _attr(text, needle) == expected


@pytest.mark.parametrize("text,needle,unit,unit_cls,expected", [
    ("Расход топлива 28 л на 100 км.", "28", "l", "volume", "volume"),
    ("Расход топлива 28 л на 100 км.", "100", "km", "distance", "distance"),
    ("Пропускная способность фильтра 250 м3/ч.", "250", "m3/h", "flow", "flow"),
    ("Ёмкость аккумулятора 100 Ач.", "100", "Ah", "capacity", "capacity"),
    ("Пиковая нагрузка 180 МВт.", "180", "MW", "power", "power"),
    ("Частота вращения 1450 об/мин.", "1450", "rpm", "speed", "speed"),
])
def test_unit_overrules_a_property_it_contradicts(text, needle, unit, unit_cls, expected):
    assert _attr(text, needle, unit, unit_cls) == expected


@pytest.mark.parametrize("text,needle,unit_cls,expected", [
    ("Выручка выросла на 14 % за квартал.", "14", "ratio", "ratio"),
    ("Нагрузка вечернего пика 96 %.", "96", "ratio", "ratio"),
    ("Влажность воздуха 65 %.", "65", "ratio", "humidity"),
    ("КПД насоса 92 %.", "92", "ratio", "efficiency"),
    ("Индекс в первом квартале 100, во втором 118.", "118", "ratio", "index"),
])
def test_percent_is_a_ratio_unless_the_property_owns_it(text, needle, unit_cls, expected):
    assert _attr(text, needle, "%", unit_cls) == expected


@pytest.mark.parametrize("text,needle,unit,unit_cls,expected", [
    ("Давление растёт на 0.2 бар в минуту.", "0.2", "bar", "pressure", "rate"),
    ("Температура падает на 3 °C в час.", "3", "degC", "temperature", "rate"),
    ("Вес ребра A–C равен 4.5.", "4.5", "", None, "weight"),
    ("Узел A зависит от 3 поставщиков.", "3", "", None, "degree"),
])
def test_construction_outranks_a_noun(text, needle, unit, unit_cls, expected):
    assert _attr(text, needle, unit, unit_cls) == expected


def test_table_header_names_the_column():
    text = "Котёл | Мощность | КПД\nКВ-1 | 250 кВт | 92 %"
    assert _attr(text, "250") == "power"
    assert _attr(text, "92") == "efficiency"


def test_table_row_label_names_a_transposed_value():
    text = "Насос | Подача | 40 м3/ч\nНасос | Напор | 28 м"
    assert _attr(text, "40") == "flow"
    assert _attr(text, "28") == "head"


def test_unit_cost_needs_a_per_unit_basis():
    assert _attr("Стоимость перевозки 3.4 руб. за км.", "3.4", "RUB", "cost") == "unit_cost"
    assert _attr("Бюджет проекта 15 млн руб.", "15", "RUB", "cost") == "cost"


def test_attribute_for_falls_back_to_the_unit():
    text = "Насос подаёт 42 м3/ч."
    assert attribute_for(text, text.index("42"), "m3/h", {"L": 3.0, "T": -1.0}) == "flow"


def test_unknown_is_an_abstention_not_a_measurement():
    text = "Значение 17 без единицы."
    assert resolve_attribute(text, text.index("17"), None, "") in (None, "unknown")


def test_no_class_is_a_substring_of_a_fixture_value():
    """The lexicon holds words, never numbers: a fixture value must not leak in."""
    for pattern, cls in PROPERTY_CLASSES:
        assert not re.search(r"\d", pattern), pattern

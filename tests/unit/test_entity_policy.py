"""The entity policy as a table: a name, its class and the reason for it.

The corpus is the source of the names, so a policy change shows up here first.
"""
from __future__ import annotations

import pytest

from s2m_atlas.s2m.entity_policy import (
    EntityClass,
    classify,
    is_participant,
    is_process,
    is_property,
)

# (name, class, reason) — reasons name the rule that fires, not the word's meaning.
TABLE = [
    ("расстояние", EntityClass.ATTRIBUTE, "archetype path"),
    ("скорость", EntityClass.ATTRIBUTE, "archetype speed"),
    ("температура", EntityClass.ATTRIBUTE, "archetype temperature"),
    ("мощность", EntityClass.ATTRIBUTE, "archetype capacity"),
    ("выручка", EntityClass.ATTRIBUTE, "archetype revenue"),
    ("себестоимость", EntityClass.ATTRIBUTE, "archetype unit_cost"),
    ("доля", EntityClass.ATTRIBUTE, "archetype ratio"),
    ("теплоемкость", EntityClass.ATTRIBUTE, "property prefix"),
    ("влажность", EntityClass.ATTRIBUTE, "property prefix"),
    ("толщина", EntityClass.ATTRIBUTE, "property prefix"),
    ("уровень", EntityClass.ATTRIBUTE, "measure noun"),
    ("показатель", EntityClass.ATTRIBUTE, "measure noun"),
    ("брак", EntityClass.ATTRIBUTE, "measure noun"),
    ("численность", EntityClass.ATTRIBUTE, "measure noun"),
    ("задержка", EntityClass.ATTRIBUTE, "measure noun"),
    ("остаток", EntityClass.OBJECT, "thing noun"),
    ("партия", EntityClass.OBJECT, "thing noun"),
    ("недостача", EntityClass.OBJECT, "thing noun"),
    ("профицит", EntityClass.OBJECT, "thing noun"),
    ("долг", EntityClass.OBJECT, "thing exception before the дол- prefix"),
    ("насос", EntityClass.OBJECT, "no rule matches"),
    ("труба", EntityClass.OBJECT, "no rule matches"),
    ("фура", EntityClass.OBJECT, "no rule matches"),
    ("сеть", EntityClass.OBJECT, "no rule matches"),
    ("вращение", EntityClass.PROCESS, "process noun"),
    ("испытание", EntityClass.PROCESS, "process noun"),
    ("поставка", EntityClass.PROCESS, "process noun"),
    ("перевозка", EntityClass.PROCESS, "process noun"),
    ("", EntityClass.OBJECT, "empty name is not a property"),
    # Known gap, measured: adding "участ" to the path archetype moved entity F1
    # 0.830709 -> 0.828740, so "участок" stays an object until R2 supplies a
    # lemma table that separates "участок пути" from "участок склада".
    ("участок", EntityClass.OBJECT, "known gap: path archetype excludes участок"),
]


@pytest.mark.parametrize("name,expected,reason", TABLE)
def test_the_policy_table(name, expected, reason):
    assert classify(name) is expected, reason


@pytest.mark.parametrize("name,expected,reason", TABLE)
def test_the_predicates_agree_with_the_table(name, expected, reason):
    assert is_property(name) is (expected is EntityClass.ATTRIBUTE), reason
    assert is_participant(name) is (expected is not EntityClass.ATTRIBUTE), reason
    assert is_process(name) is (expected is EntityClass.PROCESS), reason


def test_case_and_spacing_do_not_change_the_class():
    assert classify("  Скорость ") is EntityClass.ATTRIBUTE
    assert classify("СКОРОСТЬ") is EntityClass.ATTRIBUTE


def test_a_thing_beats_a_process():
    assert classify("остаток") is EntityClass.OBJECT
    assert classify("партия поставки") is EntityClass.OBJECT


def test_every_class_is_a_closed_name():
    assert {c.value for c in EntityClass} == {
        "object", "attribute", "place", "source", "medium", "process",
        "container", "gloss", "ordinal_instance", "stable_id",
    }


def test_a_measure_is_narrower_than_a_property():
    from s2m_atlas.s2m.entity_policy import is_measure

    # An economic class word is a thing the corpus names.
    assert is_property("скидк") is True
    assert is_measure("скидк") is False
    assert is_measure("ставк") is False
    assert is_measure("смен") is False
    # A physical quantity is a measure.
    assert is_measure("давление") is True
    assert is_measure("температура") is True
    assert is_measure("теплоемкость") is True


def test_the_sentence_names_its_object_once():
    """A measure with a named owner is a qualifier; a bare measure is the object."""
    from s2m_atlas.app.pipeline import analyze_texts

    def entities(text):
        pkg = analyze_texts("E1", [("E1", text)], tier="B")
        return [e.canonical_name for e in pkg.entities]

    assert entities("Давление в контуре 6 бар.") == ["контур"]
    assert entities("Объём равен 4000 шт/год.") == ["объем"]
    # "между" names the participants of a relation, so the measure stays.
    assert entities("Расстояние между пунктами равно 200 км.") == ["расстояние"]


def test_qualifier_lexicons_are_data_files():
    """K4/K5: a medium, an event and a metadata noun live in `fixtures/`, not in code."""
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parents[2] / "fixtures"
    for name, key, schema in (("mediums", "mediums", "s2m.mediums/1.0"),
                              ("events", "events", "s2m.events/1.0"),
                              ("containers", "containers", "s2m.containers/1.0")):
        data = json.loads((root / f"{name}.json").read_text(encoding="utf-8"))
        assert data["schema"] == schema
        assert data[key], f"{name}.json is empty"
        assert all(item["lemma"] and item["lang"] in ("ru", "en") for item in data[key])


def test_qualifier_lexicons_drive_the_policy():
    """The loaded lexicons are the ones the policy consults, not a copy."""
    from s2m_atlas.s2m.entity_policy import _lexicons, is_nonparticipant

    lex = _lexicons()
    assert "воздух" in lex["medium"]
    assert "обед" in lex["event"]
    assert "документ" in lex["meta"]
    assert is_nonparticipant("воздух") is True
    assert is_nonparticipant("обед") is True
    assert is_nonparticipant("вентилятор") is False
    # A participant whose stem merely starts with a qualifier is not a qualifier.
    assert is_nonparticipant("склад") is False

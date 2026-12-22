"""R7.4: an English value names its medium after the value, and a second value
in one sentence keeps its own attribute."""
from __future__ import annotations

import pytest

from s2m_atlas.app.pipeline import analyze_texts


def _names(text: str) -> list[str]:
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return sorted(e.canonical_name for e in pkg.entities)


def _attrs(text: str) -> list[tuple[str, float]]:
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return [(q.attribute, q.value) for q in pkg.quantities]


@pytest.mark.parametrize("text,names", [
    ("The tank holds 12 m3 of water.", ["tank", "water"]),
    ("The pump delivers 40 m3/h of water.", ["pump", "water"]),
    ("The filter removes 95 % of particles from the water.", ["filter", "water"]),
    ("The manager agrees the terms of delivery.", ["delivery", "manager"]),
])
def test_of_from_names_the_medium(text: str, names: list[str]) -> None:
    assert _names(text) == names


def test_of_without_a_value_names_nothing_new() -> None:
    # "Cost of delivery" is a phrase, not a value with a medium: the owner rule
    # must not invent "pallet" from "per pallet".  The measure itself is a
    # qualifier of the delivery (K3), so only the owner remains.
    assert _names("Cost of delivery is 1200 rubles per pallet.") == ["delivery"]


def test_second_value_keeps_its_own_attribute() -> None:
    assert _attrs("Temperature is 22 degC and pressure is 6 bar.") == [
        ("temperature", 22.0), ("pressure", 6.0)]


def test_second_value_keeps_its_own_attribute_in_russian() -> None:
    assert _attrs("Температура 22 °C и давление 6 бар.") == [
        ("temperature", 22.0), ("pressure", 6.0)]

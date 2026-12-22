"""Role archetypes: the single place where domain words meet dimensions."""
from __future__ import annotations

from s2m_atlas.s2m.archetypes import (
    ARCHETYPES,
    expected_dim,
    role_for,
    role_patterns,
)


def test_a_role_keeps_its_declared_dimension():
    assert expected_dim("mass") == "M"
    assert expected_dim("speed") == "L/T"
    assert expected_dim("ratio") == "1"
    assert expected_dim("no-such-role") == "1"


def test_role_patterns_are_published_only_for_known_roles():
    assert role_patterns("speed") == (r"скорост|speed|velocity|snelheid",)
    assert role_patterns("no-such-role") == ()


def test_a_power_unit_settles_the_shared_capacity_stem():
    text = "мощность насоса"
    assert role_for(text) == "capacity", "without a unit the first matching archetype wins"
    assert role_for(text, "MW") == "power"
    assert role_for(text, "кВт") == "capacity", "only a normalised power unit switches the role"


def test_unknown_text_falls_back_to_quantity():
    assert role_for("жёлтый шум") == "quantity"
    assert role_for("") == "quantity"


def test_every_archetype_has_a_role_a_pattern_and_a_dimension():
    for arch in ARCHETYPES:
        assert arch.role and arch.pattern and arch.dim
    roles = [arch.role for arch in ARCHETYPES]
    assert len(roles) == len(set(roles)), "a duplicated role would shadow its own pattern"

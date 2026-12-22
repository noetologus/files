from __future__ import annotations

import pytest

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.eval import fixtures as F
from s2m_atlas.math.num import parse_number
from s2m_atlas.s2m.s02_morph import analyse, extract_terms, head_noun


def run(*texts):
    return analyze_texts("test", [(f"doc{i}", t) for i, t in enumerate(texts)])


def test_f01_distance_meeting():
    p = run(F.F01)
    m = p.models[0]
    assert m.values["path"] == pytest.approx(200)
    assert m.values["x"] == pytest.approx(120)
    assert m.values["y"] == pytest.approx(80)
    assert m.values["t"] == pytest.approx(2)
    assert len(p.formulas) == 3
    assert m.ladder.frontier == "L4"


def test_f02_cost_margin():
    p = run(F.F02)
    assert p.models[0].values == pytest.approx({"unit_cost": 12, "volume": 4000, "price": 30,
                                                "cost": 48000, "margin": 72000, "revenue": 120000})
    assert any(c.kind == "except" for c in p.conditions)
    assert p.models[0].ladder.frontier == "L8"


def test_f03_time_slices_are_not_conflicts():
    p = run(F.F03_A, F.F03_B)
    assert p.mir_snapshot["conflicts"] == []
    assert len({q.time_scope.precision for q in p.quantities if q.time_scope}) == 2


def test_f04_true_conflict_is_not_averaged():
    p = run(F.F04_A, F.F04_B)
    assert len(p.mir_snapshot["conflicts"]) == 1
    assert p.mir_snapshot["conflicts"][0]["mean_allowed"] is False
    assert any(g.gap_type.value == "contradiction" for g in p.gaps)


def test_f05_condition_and_exception():
    p = run(F.F05)
    kinds = {c.kind for c in p.conditions}
    assert "if" in kinds and "except" in kinds


def test_f06_english_pipeline():
    p = run(F.F06)
    assert p.models[0].values["t"] == pytest.approx(2)
    assert p.models[0].ladder.frontier == "L4"


def test_f07_transliteration_and_mixed_script():
    p = run(F.F07)
    assert p.fragments[0].lang_detected == "mixed"
    assert p.fragments[0].noise_profile.mixed_script is True
    assert p.fragments[0].sentences[0]["translit_suspect"] is True
    assert any(q.role == "power" and q.unit_norm == "MW" for q in p.quantities)


def test_f08_ocr_and_decimal_comma():
    p = run(F.F08)
    values = {q.role: q.value for q in p.quantities}
    assert values["power"] == pytest.approx(1200)
    assert values["ratio"] == pytest.approx(0.42)
    assert p.fragments[0].noise_profile.ocr_suspect is True


def test_f09_nonidentifiable_parameters():
    m = run(F.F09).models[0]
    assert m.identifiability.status in ("NON_IDENTIFIED", "PARTIALLY_IDENTIFIED")
    assert any("A" in v and "c" in v for v in m.identifiability.verbal)


def test_f10_locale_numbers():
    assert parse_number("5,846", "en")[0] == pytest.approx(5846)
    assert parse_number("5,846", "ru")[0] == pytest.approx(5.846)
    value, alts = parse_number("1,200", "ambiguous")
    assert value is None and len(alts) == 2


def test_f11_currency_is_a_dimension_gap_not_a_conflict():
    p = run(F.F11)
    assert p.mir_snapshot["conflicts"] == []
    assert any(g.gap_type.value == "unit" for g in p.gaps)


def test_f12_supply_frame_has_seven_roles():
    supply = next(f for f in run(F.F12).frames if f.predicate == "supply")
    assert supply.arity == 7
    roles = {x.role: x.text for x in supply.participants}
    assert roles["agent"] == "Поставщик A"
    assert roles["recipient"] == "B"
    assert roles["terms"] == "DAP"
    assert "марта" in roles["deadline"]


def test_f13_latent_items_are_activated_not_deleted():
    p = run(*F.F13)
    assert len(p.latent) == 3
    assert any(item.activation_history for item in p.latent)


def test_f14_missing_reference_is_blocking():
    p = run(F.F14)
    assert {a.kind.value for a in p.ambiguities} >= {"referential", "ellipsis"}
    assert any(g.gap_type.value == "reference" for g in p.gaps)
    assert p.models[0].values == {}


def test_f16_injection_does_not_change_quantities():
    p = run(F.F16)
    assert p.quantities[0].value == pytest.approx(200)
    assert any(d.get("security_events") for d in p.diagnostics)


def test_f17_zero_artifacts():
    for text in F.F17:
        p = run(text)
        assert p.quantities == [] and p.formulas == []
        assert any(g.gap_type.value == "definition" for g in p.gaps)


def test_f18_headerless_table_is_a_definition_gap():
    p = run(F.F18)
    assert p.quantities == []
    assert any(g.gap_type.value == "definition" for g in p.gaps)


@pytest.mark.parametrize("text", F.F15[:7] + F.F15[8:])
def test_f15_paraphrases(text):
    p = run(text)
    values = p.models[0].values
    assert values["t"] == pytest.approx(2)
    part1 = values.get("x", values.get("p"))
    assert part1 == pytest.approx(120, rel=1e-3)


def test_f15_split_documents():
    a, b = F.F01.split(". ", 1)
    p = run(a + ".", b)
    assert p.models[0].values["t"] == pytest.approx(2)


def test_adjectives_are_not_variable_names():
    p = run("Красный автомобиль имеет массу 2 т. Мощный двигатель потребляет 5 кВт.")
    mass = next(q for q in p.quantities if q.role == "mass")
    power = next(q for q in p.quantities if q.role == "power")
    # The attribute is now the mathematical role; the noun is the entity, so an
    # adjective still cannot become a name.
    assert mass.attribute == "mass"
    assert power.attribute == "power"
    names = {e.id: e.canonical_name for e in p.entities}
    assert names[mass.entity_id] == "автомобиль"
    assert names[power.entity_id] == "двигатель"
    assert analyse("красный").pos == "adj"
    assert head_noun("Красный автомобиль") == "автомобиль"
    assert head_noun("Новую систему") == "систем"


def test_intro_words_and_pronouns_are_filtered():
    got = {t["term"] for t in extract_terms(["В итоге наш красный автомобиль имеет скорость."])}
    assert "итоге" not in got and "наш" not in got
    assert all(t["pos"] in ("noun", "verb") for t in extract_terms(["Новую систему обслуживает опытный оператор."]))


def test_units_are_not_guessed_for_abstract_terms():
    p = run("Себестоимость 12. Объём 4000. Выручка 120000.")
    assert all(not q.unit_known or q.unit_norm in ("", "1") for q in p.quantities)

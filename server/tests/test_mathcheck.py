from mathesis_api import mathcheck
from mathesis_api.units import dimension, normalize_unit, parse_unit


def clean_bank() -> dict:
    return {
        "schema": "u3ve.bank/1.1",
        "symbols": {
            "gaz": {"role": "parameter", "unit": "MW", "range": True, "min": 0, "max": 10},
            "gain": {"role": "parameter", "unit": "EUR/MW", "range": True, "min": 0.1, "max": 2},
            "stoimost": {"role": "output", "unit": "EUR", "range": False, "min": 0, "max": 0},
        },
        "equations": [{"id": "e1", "lhs": "stoimost", "rhs": "gain*gaz", "target": "stoimost"}],
        "constraints": [],
    }


def test_russian_units_are_aliased():
    assert normalize_unit("МВт·ч") == "MWh"
    assert dimension("МВт") == dimension("MW")
    assert parse_unit("EUR/MWh")[0] is not None


def test_clean_bank_passes_units_and_has_no_conflict():
    result = mathcheck.validate_bank(clean_bank())
    assert result["ok"] is True
    assert result["units"]["consistent"] is True
    assert result["conflicts"] == []


def test_range_on_target_is_solution_conflict():
    bank = clean_bank()
    bank["symbols"]["stoimost"]["range"] = True
    result = mathcheck.validate_bank(bank)
    assert result["ok"] is False
    assert any(item["code"] == "solution.conflict" for item in result["conflicts"])


def test_mismatched_dimensions_are_units_constraint():
    bank = clean_bank()
    bank["symbols"]["gain"]["unit"] = "1/MW"
    result = mathcheck.validate_bank(bank)
    assert result["ok"] is False
    assert any(item["code"] == "units.constraint" for item in result["units"]["errors"])


def test_z3_catches_unsatisfiable_linear_bounds():
    bank = {
        "symbols": {"x": {"role": "parameter", "unit": "", "range": True, "min": 0, "max": 1}},
        "equations": [],
        "constraints": [{"id": "c1", "lhs": "x", "op": ">=", "rhs": "2"}],
    }
    result = mathcheck.validate_bank(bank)
    assert result["feasibility"]["checked"] == 1
    assert result["feasibility"]["ok"] is False

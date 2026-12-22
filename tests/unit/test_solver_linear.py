"""Linearisation, failure codes and the exact linear path of the solver."""
from __future__ import annotations

import math

from s2m_atlas.core.models import Formula
from s2m_atlas.math import solver


def _var(name: str) -> dict:
    return {"op": "var", "name": name}


def test_linear_reads_variables_constants_and_known_values():
    assert solver._linear(_var("x"), ["x"], {}) == ({"x": 1.0}, 0.0)
    assert solver._linear(_var("k"), ["x"], {"k": 4.0}) == ({}, 4.0)
    assert solver._linear({"op": "+", "args": [_var("x"), _var("y")]}, ["x", "y"], {}) == (
        {"x": 1.0, "y": 1.0}, 0.0)


def test_subtraction_negates_every_argument_but_the_first():
    ast = {"op": "-", "args": [_var("x"), _var("y"), _var("z")]}
    assert solver._linear(ast, ["x", "y", "z"], {}) == ({"x": 1.0, "y": -1.0, "z": -1.0}, 0.0)


def test_multiplication_scales_a_single_linear_term_and_rejects_two():
    scaled = {"op": "*", "args": [{"op": "*", "args": [_var("x"), {"op": "+", "args": []}]},
                                  _var("k")]}
    assert solver._linear({"op": "*", "args": [_var("x"), _var("k")]}, ["x"], {"k": 3.0}) == (
        {"x": 3.0}, 0.0)
    assert solver._linear({"op": "*", "args": [_var("x"), _var("y")]}, ["x", "y"], {}) is None
    assert scaled is not None


def test_division_needs_a_nonzero_constant_denominator():
    assert solver._linear({"op": "/", "args": [_var("x"), _var("k")]}, ["x"], {"k": 4.0}) == (
        {"x": 0.25}, 0.0)
    assert solver._linear({"op": "/", "args": [_var("x"), _var("y")]}, ["x", "y"], {}) is None
    assert solver._linear({"op": "/", "args": [_var("x"), _var("k")]}, ["x"], {"k": 0.0}) is None
    assert solver._linear({"op": "^", "args": [_var("x")]}, ["x"], {}) is None


def test_failure_map_names_bound_stalls_separately():
    assert solver.failure_map("optimal")["code"] is None
    assert solver.failure_map("not-square")["code"] == "not_square"
    stall = solver.failure_map("bound-stall")
    assert stall["code"] == "bound_active_stall"
    assert stall["bound_active"] is True and stall["singular"] is False
    assert solver.failure_map("singular")["singular"] is True
    assert solver.failure_map("something-new")["code"] == "something-new"


def _formula(lhs: str, ast: dict) -> Formula:
    return Formula.model_validate({
        "id": "00000000-0000-0000-0000-00000000000%d" % (len(lhs) % 10),
        "project_id": "00000000-0000-0000-0000-000000000001",
        "lhs": lhs, "rhs": "x", "ast": ast, "law_type": "definition",
        "basis": "test", "formalization_level": "M4", "symbols": [],
    })


def test_square_linear_system_is_solved_exactly():
    # x + y = 3 and x - y = 1, written as x = k1 - y and y = x - k2.
    formulas = [
        _formula("x", {"op": "-", "args": [_var("k1"), _var("y")]}),
        _formula("y", {"op": "-", "args": [_var("x"), _var("k2")]}),
    ]
    values, residual, status = solver.solve_square(formulas, ["x", "y"], {"k1": 3.0, "k2": 1.0})
    assert status == "optimal" and residual < 1e-9
    assert (round(values["x"], 6), round(values["y"], 6)) == (2.0, 1.0)


def test_rectangular_system_is_refused_not_guessed():
    formulas = [_formula("x", _var("y")), _formula("y", _var("x")), _formula("z", _var("z"))]
    values, residual, status = solver.solve_square(formulas, ["x", "y"], {})
    assert status == "not-square" and values == {} and math.isinf(residual)


def test_inconsistent_duplicate_rows_report_a_singular_jacobian():
    formulas = [
        _formula("x", _var("y")),
        _formula("x", {"op": "-", "args": [_var("y"), _var("k")]}),
    ]
    values, residual, status = solver.solve_square(formulas, ["x", "y"], {"k": 1.0})
    assert status == "singular" and values == {}

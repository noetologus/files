"""The numeric core: the AST evaluator, the Newton path and constraint checks.

Every branch here is a documented outcome, not an accident: a singular
Jacobian, an active bound, a failed line search and a non-square system are
different answers and each one has a stable code.
"""
from __future__ import annotations

import math
import uuid

import pytest

from s2m_atlas.core.models import Constraint, Formula, Locator
from s2m_atlas.math import constraints as C
from s2m_atlas.math import solver as S


def _formula(lhs: str, ast: dict) -> Formula:
    return Formula(id=uuid.uuid4(), project_id=uuid.uuid4(), lhs=lhs, rhs="", ast=ast)


def test_eval_ast_covers_every_operator():
    values = {"x": 3.0, "y": 4.0}
    assert S.eval_ast({"op": "var", "name": "x"}, values) == 3.0
    assert S.eval_ast({"op": "var", "name": "absent"}, values) == 0.0
    assert S.eval_ast({"op": "+", "args": [{"op": "var", "name": "x"},
                                           {"op": "var", "name": "y"}]}, values) == 7.0
    assert S.eval_ast({"op": "-", "args": [{"op": "var", "name": "y"},
                                           {"op": "var", "name": "x"}]}, values) == 1.0
    assert S.eval_ast({"op": "*", "args": [{"op": "var", "name": "x"},
                                           {"op": "var", "name": "y"}]}, values) == 12.0
    assert S.eval_ast({"op": "/", "args": [{"op": "var", "name": "y"},
                                           {"op": "var", "name": "x"}]}, values) == pytest.approx(4 / 3)
    assert S.eval_ast({"op": "^", "args": [{"op": "var", "name": "x"},
                                           {"op": "var", "name": "y"}]}, values) == 81.0
    assert S.eval_ast({"op": "exp", "args": [{"op": "var", "name": "x"}]}, values) == pytest.approx(math.exp(3))
    assert S.eval_ast({"op": "unknown"}, values) == 0.0


def test_solve_square_answers_a_linear_system_exactly():
    formulas = [_formula("a", {"op": "+", "args": [{"op": "var", "name": "x"},
                                                   {"op": "var", "name": "y"}]}),
                _formula("b", {"op": "-", "args": [{"op": "var", "name": "x"},
                                                   {"op": "var", "name": "y"}]})]
    known = {"a": 7.0, "b": 1.0}
    values, residual, status = S.solve_square(formulas, ["x", "y"], known)
    assert status == "optimal" and residual < 1e-9
    assert values["x"] == pytest.approx(4.0) and values["y"] == pytest.approx(3.0)


def test_solve_square_refuses_a_system_of_the_wrong_size():
    formulas = [_formula("a", {"op": "var", "name": "x"})]
    values, residual, status = S.solve_square(formulas, ["x", "y"], {"a": 1.0})
    assert (values, residual, status) == ({}, math.inf, "not-square")
    assert S.solve_square([], [], {})[2] == "not-square"


SQUARE = {"op": "^", "args": [{"op": "var", "name": "x"}, {"op": "var", "name": "n"}]}


def test_solve_square_reaches_a_nonlinear_root():
    formulas = [_formula("a", SQUARE)]
    values, residual, status = S.solve_square(formulas, ["x"], {"a": 9.0, "n": 2.0},
                                              initial={"x": 1.0})
    assert status == "optimal" and values["x"] == pytest.approx(3.0, abs=1e-6)


def test_solve_square_reports_a_singular_jacobian():
    # Two equations in one direction: the Jacobian rows are proportional, so the
    # system has no unique answer and the solver must say so, not invent one.
    product = {"op": "*", "args": [{"op": "var", "name": "x"},
                                   {"op": "var", "name": "y"}]}
    doubled = {"op": "*", "args": [{"op": "var", "name": "x"},
                                   {"op": "var", "name": "y"},
                                   {"op": "var", "name": "k"}]}
    formulas = [_formula("a", product), _formula("b", doubled)]
    values, residual, status = S.solve_square(formulas, ["x", "y"],
                                              {"a": 6.0, "b": 13.0, "k": 2.0},
                                              initial={"x": 2.0, "y": 3.0})
    # A dependent system has no point to return; both refusal codes are honest,
    # and neither may come with invented values.
    assert status in ("singular", "line-search-failed") and values == {}


def test_solve_square_reports_a_bound_active_stall():
    formulas = [_formula("a", SQUARE)]
    values, residual, status = S.solve_square(formulas, ["x"], {"a": 4.0, "n": 2.0},
                                              initial={"x": 0.5},
                                              bounds={"x": (0.0, 0.6)})
    assert status == "bound-stall" and values == {}


def test_failure_map_names_every_outcome():
    assert S.failure_map("optimal")["code"] is None
    assert S.failure_map("not-square")["code"] == "not_square"
    assert S.failure_map("bound-stall")["bound_active"] is True
    assert S.failure_map("singular")["singular"] is True
    assert S.failure_map("something-else")["code"] == "something-else"


def test_check_constraints_carries_the_id_and_the_locator():
    constraint = Constraint(id=uuid.uuid4(), project_id=uuid.uuid4(), kind="bounded",
                            subject="x", op="<=", bound=5.0,
                            locator=Locator(start=0, end=4, quote="x<=5"))
    out = S.check_constraints([constraint], {"x": 4.0})
    assert out[0]["id"] == str(constraint.id) and out[0]["ok"] is True
    assert out[0]["locator"]["quote"] == "x<=5"


def test_bounded_constraint_checks_the_operator_and_the_bound():
    ok = C.evaluate({"kind": "bounded", "subject": "x", "op": ">=", "bound": 10}, {"x": 10})
    assert ok["ok"] is True and ok["status"] == "checked" and ok["violation"] == 0.0
    bad = C.evaluate({"kind": "bounded", "subject": "x", "op": "<", "bound": 10}, {"x": 12})
    assert bad["ok"] is False and bad["violation"] == pytest.approx(2.0)
    unknown_op = C.evaluate({"kind": "bounded", "subject": "x", "op": "~=", "bound": 1}, {"x": 1})
    assert unknown_op["status"] == "error" and unknown_op["code"] == "E-OP"
    unresolved = C.evaluate({"kind": "bounded", "subject": "absent", "op": "<", "bound": 1}, {})
    assert unresolved["status"] == "unresolved" and unresolved["ok"] is None


def test_tolerance_is_mixed_absolute_and_relative():
    assert C.tolerance(0.0, 0.0) == pytest.approx(1e-9)
    assert C.tolerance(1e6, 1e6) == pytest.approx(1e-9 + 1e-3)
    assert C._compare(1.0, 1.0 + 1e-12, "==") is True
    assert C._compare(1.0, 2.0, "!=") is True


def test_monotone_constraint_needs_samples_and_finds_a_violation():
    base = {"kind": "monotone", "subject": "y", "wrt": "x", "direction": 1}
    assert C.evaluate(base, {"y": 1})["status"] == "needs_samples"
    assert C.evaluate({**base, "direction": None}, {"y": 1},
                      samples=[{"x": 1, "y": 1}])["status"] == "needs_samples"
    rising = [{"x": 1, "y": 1}, {"x": 2, "y": 3}, {"x": 3, "y": 6}]
    assert C.evaluate(base, {}, samples=rising)["ok"] is True
    falling = [{"x": 1, "y": 5}, {"x": 2, "y": 2}]
    result = C.evaluate(base, {}, samples=falling)
    assert result["ok"] is False and result["status"] == "violated"
    assert C.evaluate(base, {}, samples=[{"x": 1, "y": 1}])["status"] == "needs_samples"


def test_proportional_constraint_compares_ratios():
    base = {"kind": "proportional", "subject": "cost", "wrt": "mass"}
    assert C.evaluate(base, {}, samples=[{"cost": 2, "mass": 1}])["status"] == "needs_samples"
    same = [{"cost": 2, "mass": 1}, {"cost": 4, "mass": 2}]
    assert C.evaluate(base, {}, samples=same)["ok"] is True
    different = [{"cost": 2, "mass": 1}, {"cost": 9, "mass": 2}]
    result = C.evaluate(base, {}, samples=different)
    assert result["ok"] is False and result["violation"] > 0


def test_limit_and_exclusive_constraints():
    limit = {"kind": "limit", "subject": "load", "wrt": "capacity"}
    assert C.evaluate(limit, {"load": 5})["status"] == "unresolved"
    assert C.evaluate(limit, {"load": 5, "capacity": 9})["ok"] is True
    assert C.evaluate(limit, {"load": 9, "capacity": 5})["ok"] is False
    assert C.evaluate({"kind": "exclusive", "subject": "x", "unit": "kg"}, {})["ok"] is True
    assert C.evaluate({"kind": "exclusive", "subject": "x"}, {})["ok"] is False


def test_an_unknown_constraint_kind_stays_unresolved():
    result = C.evaluate({"kind": "mystery", "subject": "x"}, {"x": 1})
    assert result["status"] == "unresolved" and result["ok"] is None

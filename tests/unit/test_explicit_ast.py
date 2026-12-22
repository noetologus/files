"""Explicit equations are parsed into the same AST the solver consumes."""
from __future__ import annotations

from s2m_atlas.math.solver import eval_ast
from s2m_atlas.s2m.s11_explicit import _ast


def test_product_quotient_and_sum_keep_their_precedence():
    names = {"a", "b", "c"}
    ast = _ast("a*b/c", names)
    assert eval_ast(ast, {"a": 6.0, "b": 4.0, "c": 2.0}) == 12.0
    assert ast["op"] == "*" and ast["args"][1]["op"] == "/"

    ast = _ast("a+b*c", names)
    assert ast["op"] == "+" and ast["args"][1]["op"] == "*"
    assert eval_ast(ast, {"a": 1.0, "b": 2.0, "c": 3.0}) == 7.0
    assert eval_ast(_ast("a-b", names), {"a": 5.0, "b": 2.0}) == 3.0
    assert eval_ast(_ast("a-b-c", names), {"a": 5.0, "b": 2.0, "c": 1.0}) == 2.0


def test_exponential_decay_is_a_product_of_a_scale_and_exp():
    ast = _ast("n0*exp(-lambda*t)", {"n0", "lambda", "t"})
    assert ast["op"] == "*"
    kinds = [arg["op"] for arg in ast["args"]]
    assert "exp" in kinds
    value = eval_ast(ast, {"n0": 10.0, "lambda": 1.0, "t": 0.0})
    assert value == 10.0

    suffix = _ast("exp(-k*t)*n0", {"k", "t", "n0"})
    assert suffix["args"][-1] == {"op": "var", "name": "n0"}


def test_a_leading_minus_becomes_a_product_with_minus_one():
    ast = _ast("-x", {"x"})
    assert ast["op"] == "*" and ast["args"][0] == {"op": "var", "name": "-1"}
    assert eval_ast(ast, {"x": 4.0}) == -4.0


def test_numbers_and_bare_symbols_become_variable_nodes():
    assert _ast("3.5", set()) == {"op": "var", "name": "3.5"}
    assert _ast("  x ", {"x"}) == {"op": "var", "name": "x"}

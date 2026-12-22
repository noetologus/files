"""Buckingham Pi groups: exact rational algebra, not floating point guesses.

The module returns a *basis*, so the tests check the two properties that make a
basis a basis: every group is dimensionless, and the count matches
``variables - rank``.
"""
from __future__ import annotations

from fractions import Fraction

import pytest

from s2m_atlas.math import buckingham as B


def test_rank_of_a_known_matrix():
    m = [[Fraction(1), Fraction(0)], [Fraction(0), Fraction(1)]]
    assert B.rank(m) == 2
    dependent = [[Fraction(1), Fraction(2)], [Fraction(2), Fraction(4)]]
    assert B.rank(dependent) == 1
    zero = [[Fraction(0), Fraction(0)]]
    assert B.rank(zero) == 0
    assert B.rank([]) == 0


def test_rank_handles_a_pivot_below_the_current_row():
    m = [[Fraction(0), Fraction(1)], [Fraction(1), Fraction(0)]]
    assert B.rank(m) == 2


def test_no_dimensions_means_no_groups():
    assert B.pi_groups([]) == []


def test_pendulum_period_gives_one_dimensionless_group():
    # T, L, g: three variables, two base dimensions -> one group.
    dims = [{"T": 1}, {"L": 1}, {"L": 1, "T": -2}]
    groups = B.pi_groups(dims)
    assert len(groups) == 1
    assert B.is_dimensionless(groups[0], dims)
    assert sum(1 for v in groups[0].values() if v != 0) >= 2


def test_basis_size_matches_variables_minus_rank():
    dims = [{"L": 1}, {"T": 1}, {"L": 1, "T": -1}, {"M": 1}]
    groups = B.pi_groups(dims)
    assert len(groups) == len(dims) - B.rank([[Fraction(d.get(b, 0)) for b in ("L", "M", "T")]
                                              for d in dims])
    assert all(B.is_dimensionless(g, dims) for g in groups)


def test_independent_dimensions_produce_no_groups():
    dims = [{"L": 1}, {"T": 1}]
    assert B.pi_groups(dims) == []


def test_fraction_accepts_ints_floats_and_strings():
    assert B._fraction(2) == Fraction(2)
    assert B._fraction(0.5) == Fraction(1, 2)
    assert B._fraction("0.25") == Fraction(1, 4)


def test_is_dimensionless_rejects_a_dimensioned_group():
    dims = [{"L": 1}, {"T": 1}]
    assert B.is_dimensionless({"v0": Fraction(1)}, dims) is False
    assert B.is_dimensionless({"v0": Fraction(0)}, dims) is True


def test_is_dimensionless_sums_exponents_per_base():
    dims = [{"L": 1, "T": -1}, {"L": -1, "T": 1}]
    assert B.is_dimensionless({"v0": Fraction(1), "v1": Fraction(1)}, dims) is True
    assert B.is_dimensionless({"v0": Fraction(2), "v1": Fraction(1)}, dims) is False

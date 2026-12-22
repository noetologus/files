from __future__ import annotations

import random

from s2m_atlas.core.canonical import canonical_json
from s2m_atlas.eval.metrics import wilson
from s2m_atlas.eval.operators import ALL_OPERATOR_IDS, run_chain
from s2m_atlas.math.commutation import minimize, reconcile


def test_wilson_interval_contains_point_estimate():
    for n in (1, 5, 30, 400):
        for k in range(n + 1):
            lo, hi = wilson(k, n)
            p = k / n
            assert 0 <= lo <= p + 1e-9
            assert p - 1e-9 <= hi <= 1


def test_canonical_json_is_key_order_invariant():
    assert canonical_json({"b": 1, "a": 2}) == canonical_json({"a": 2, "b": 1})


def test_minimize_never_increases_equation_count():
    rng = random.Random(28)
    for _ in range(20):
        structure = {"equations": [{"lhs": rng.choice("abc"), "rhs": str(i), "support": rng.randint(0, 4)}
                                   for i in range(8)]}
        out, _ = minimize(structure)
        assert len(out["equations"]) <= len(structure["equations"])


def test_reconcile_never_merges_competing_definitions():
    structure = {"equations": [{"lhs": "a", "rhs": "1"}, {"lhs": "a", "rhs": "2"}]}
    out, info = reconcile(structure)
    assert len(out["equations"]) == 2
    assert info["alternatives"] == 2


def test_operator_chain_is_deterministic_for_random_texts():
    rng = random.Random(28)
    for _ in range(10):
        text = " ".join(rng.choice(["capacity", "load", "cost", "value", "2024"]) for _ in range(12))
        assert run_chain(list(ALL_OPERATOR_IDS), {"text": text}) == run_chain(list(ALL_OPERATOR_IDS), {"text": text})

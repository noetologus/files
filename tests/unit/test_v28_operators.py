from __future__ import annotations

import pytest

from s2m_atlas.eval.operators import ALL_OPERATOR_IDS, OPERATOR_FUNCTIONS, run_chain, run_operator

TEXT = "capacity increases throughput by 20 percent in 2024"


@pytest.mark.parametrize("op_id", ALL_OPERATOR_IDS)
def test_operator_executes_deterministically(op_id):
    first = run_operator(op_id, {"text": TEXT})
    second = run_operator(op_id, {"text": TEXT})
    assert first == second
    assert first["events"][-1]["operator"] == op_id
    assert first["events"][-1]["input_hash"]


def test_operator_registry_has_24_unique_ids():
    assert len(ALL_OPERATOR_IDS) == 24
    assert set(ALL_OPERATOR_IDS) == set(OPERATOR_FUNCTIONS)


def test_full_chain_reaches_ladder_and_impact():
    state = run_chain(list(ALL_OPERATOR_IDS), {"text": TEXT})
    assert state["ladder"]["frontier"] == "L7"
    assert state["impact"]["class"] == "PARAM_UPDATE"
    assert state["action"]["mechanism"] == "variable-driven"
    assert state["package"]["operators"] == 24


def test_unknown_operator_is_rejected():
    with pytest.raises(KeyError):
        run_operator("O99", {"text": TEXT})

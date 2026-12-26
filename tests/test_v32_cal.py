"""v32.3 M4 (R-8.2): CAL hardening fixtures + certificate replay on two machines.

The six fixtures the ТЗ names — double-count, fidelity L0↔L3, unidentifiable,
emergent loop, assumption conflict, time-semantics — are driven by
tests/cal-fixtures.mjs (one JSON document of facts), asserted here, and the
certificate replay is read from artifacts/certificate-replay.json, which
tools/certificate-replay.js produces from two independent sandboxes.

A fixture that stopped firing, or a CAL rule that started firing on clean input,
turns this test red instead of drifting silently.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "tests" / "cal-fixtures.mjs"
REPLAY = ROOT / "artifacts" / "certificate-replay.json"


@pytest.fixture(scope="module")
def facts() -> dict:
    proc = subprocess.run(
        ["node", str(RUNNER)], cwd=ROOT, capture_output=True, text=True, check=False,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    return json.loads(proc.stdout)


def test_double_count_is_named(facts: dict) -> None:
    """Two children importing the same exogenous concept is reported, not hidden."""
    assert "BOUNDARY-EXOGENOUS-SHARED" in facts["doubleCount"]["codes"]


def test_fidelity_ladder_l0_to_l3(facts: dict) -> None:
    """L0..L3 exist; L2/L3 refuse without evidence and accept with it."""
    fid = facts["fidelity"]
    assert fid["ladder"] == ["L0", "L1", "L2", "L3"]
    assert fid["badgeL2"] == "CAL" and fid["badgeL3"] == "VERIFIED"
    assert fid["refusedWithoutEvidence"], "L2 refine without evidence must be refused (FIT-QUALITY)"
    assert fid["acceptedWithHash"], "L2 with a dataset hash must be accepted"
    assert fid["acceptedWithValidation"], "L3 with a validation report must be accepted"


def test_unidentifiable_parameter_is_reported(facts: dict) -> None:
    """A declared-but-unused parameter is named, and the verdict is not 'sound'."""
    uni = facts["unidentifiable"]
    assert uni["unusedReported"]
    assert uni["ghostNamed"]
    assert uni["verdict"] == "conditional"


def test_emergent_loop_fixture(facts: dict) -> None:
    """An algebraic loop is warned; feedback through a state passes."""
    loop = facts["emergentLoop"]
    assert loop["algebraicWarned"], "algebraic simultaneity must warn"
    assert loop["dynamicPasses"], "dynamic feedback through a state must pass"


def test_assumption_conflict_fixture(facts: dict) -> None:
    """lossless vs lossy is an ASSUMPTION-CONFLICT."""
    assert facts["assumptionConflict"]["warns"]


def test_time_semantics_fixture(facts: dict) -> None:
    """dispatch vs averaged is a BLOCK and the aggregate refuses to compile."""
    ts = facts["timeSemantics"]
    assert ts["gateBlocks"]
    assert ts["aggregateRefuses"]


def test_certificate_replay_two_machines(facts: dict) -> None:
    """Replay is identical on two machines and the infeasible verdict stays rejected."""
    replay = facts["replay"]
    assert replay is not None, "artifacts/certificate-replay.json is missing (run tools/certificate-replay.js)"
    assert replay["failed"] == 0
    assert replay["cases"] >= 4
    assert replay["identical"], "certificate replay is not identical across machines"
    report = json.loads(REPLAY.read_text(encoding="utf-8"))
    assert all(c["identical"] for c in report["cases"])
    assert any(c["verdict"] == "rejected" for c in report["cases"]), "the rejected case must stay rejected"


def test_cal_fixtures_are_deterministic() -> None:
    """Two runs of the fixture runner produce identical facts (no clock, no randomness)."""
    a = subprocess.run(["node", str(RUNNER)], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    b = subprocess.run(["node", str(RUNNER)], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    assert a == b


if __name__ == "__main__":
    # Runnable directly (tools/gates.sh registers this file as the v32-cal gate).
    raise SystemExit(pytest.main([__file__, "-q"]))

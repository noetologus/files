from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_pipeline_produces_package_and_gaps():
    from s2m_atlas.app.pipeline import analyze_texts
    from s2m_atlas.eval import fixtures as F
    pkg = analyze_texts("integration", [("f", F.F02)])
    assert pkg.models and pkg.manifest.canonical_sha256
    assert pkg.models[0].ladder.frontier in ("L0", "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9")


def test_rim_cycle_is_end_to_end():
    from s2m_atlas.feedback.rim import run_cycle
    report = run_cycle()
    assert report["ok"] and report["gaps"] and report["actions"] and report["impact"]


def test_measured_runner_is_integrated():
    from s2m_atlas.eval.measured import run_measurement, validate_measurement
    report = run_measurement(limit=4)
    assert validate_measurement(report) == []


def test_lab_runs_three_configurations():
    from s2m_atlas.eval.lab import compare
    report = compare()
    assert report["divergence"]["ok"]
    assert {report[x]["tier"] for x in ("B", "C", "D")} <= {"A", "B"}

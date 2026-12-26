"""v32.3 M3 (R-5.6, R-5.7): the L3/L4 linters and their fixtures.

A rule without a fixture is not a rule (§10): each linter is run against a
GOOD fixture (must pass) and a BAD fixture (must fail with the specific rule
codes), so a linter that silently passes everything, or a fixture that stopped
exercising a rule, is caught by pytest.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "tests" / "fixtures"


def _run(tool: str, target: Path | None = None):
    cmd = ["node", str(ROOT / "tools" / tool)]
    if target is not None:
        cmd.append(str(target))
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)


def test_keyboard_nav_good_fixture_passes():
    proc = _run("keyboard-nav.js", FIX / "keyboard" / "good")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "KEYBOARD-NAV PASSED" in proc.stdout


def test_keyboard_nav_bad_fixture_fails_with_rule_codes():
    proc = _run("keyboard-nav.js", FIX / "keyboard" / "bad")
    assert proc.returncode == 1, proc.stdout + proc.stderr
    for code in ("K-1", "K-2", "K-3", "K-4", "K-5"):
        assert f"[FAIL] {code} " in proc.stdout, f"{code} missing from: {proc.stdout}"
    assert "KEYBOARD-NAV FAILED" in proc.stdout


def test_focus_management_good_fixture_passes():
    proc = _run("focus-management.js", FIX / "focus" / "good")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "FOCUS-MANAGEMENT PASSED" in proc.stdout


def test_focus_management_bad_fixture_fails_with_rule_codes():
    proc = _run("focus-management.js", FIX / "focus" / "bad")
    assert proc.returncode == 1, proc.stdout + proc.stderr
    for code in ("F-1", "F-2", "F-3", "F-4", "F-5"):
        assert f"[FAIL] {code} " in proc.stdout, f"{code} missing from: {proc.stdout}"


def test_certificate_replay_is_identical_on_two_machines():
    proc = _run("certificate-replay.js")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "CERTIFICATE REPLAY PASSED" in proc.stdout
    report = json.loads((ROOT / "artifacts" / "certificate-replay.json").read_text(encoding="utf-8"))
    assert report["failed"] == 0
    assert all(c["identical"] for c in report["cases"]), report["cases"]
    # the rejected case stays rejected: a verdict is not reproducible by copying it
    infeasible = [c for c in report["cases"] if c["id"] == "infeasible"][0]
    assert infeasible["verdict"] == "rejected"


def test_linters_are_registered_in_lint_all():
    src = (ROOT / "tools" / "lint-all.js").read_text(encoding="utf-8")
    for tool in ("keyboard-nav.js", "focus-management.js", "certificate-replay.js"):
        assert tool in src, f"{tool} is not in the lint-all runner"


def test_repo_passes_both_linters():
    for tool in ("keyboard-nav.js", "focus-management.js", "certificate-replay.js"):
        proc = _run(tool)
        assert proc.returncode == 0, proc.stdout + proc.stderr

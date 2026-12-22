"""The registry generator and the regression probe reader."""
from __future__ import annotations

import json

from s2m_atlas.eval import generate, regression


def test_generated_registry_is_reproducible_in_a_scratch_tree(tmp_path):
    written = generate.write(tmp_path)
    assert written["gates"] == len(generate.GATES) >= 53
    assert generate.check(tmp_path) == {
        "ok": True, "stale": [], "requirements": len(generate.REQUIREMENTS),
        "gates": len(generate.GATES)}
    assert json.loads((tmp_path / "registry.json").read_text(encoding="utf-8"))["gates"]


def test_a_hand_edited_registry_is_reported_stale(tmp_path):
    generate.write(tmp_path)
    (tmp_path / "registry.json").write_text("{}\n", encoding="utf-8")
    result = generate.check(tmp_path)
    assert result["ok"] is False
    assert result["stale"] == ["registry.json"]


def test_committed_registry_is_fresh():
    assert generate.main(["--check"]) == 0, "run `python3 -m s2m_atlas.eval.generate`"
    assert generate.check()["stale"] == []


def test_regression_reads_the_working_tree_and_a_missing_path():
    assert "gates" in regression._read(None, "registry.json")
    assert regression._read(None, "no/such/file.json") == ""
    assert regression._exists(None, "registry.json") is True
    assert regression._exists(None, "no/such/file.json") is False


def test_stored_run_parses_counts_without_asserting_them(tmp_path):
    missing = tmp_path / "absent.log"
    assert regression._stored_run(missing) == {"present": False}

    log = tmp_path / "run.log"
    log.write_text("baseline abc1234 tests/unit\n2 failed, 7 passed in 1.20s\n", encoding="utf-8")
    stored = regression._stored_run(log)
    assert stored["failed"] == 2 and stored["passed"] == 7
    assert stored["commit"] == "abc1234"

    log.write_text("tree working tree\n10 passed in 0.50s\n", encoding="utf-8")
    stored = regression._stored_run(log)
    assert stored["commit"] == "working tree"
    assert stored["failed"] == 0 and stored["passed"] == 10

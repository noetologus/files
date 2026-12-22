"""Campaign bookkeeping: source is restored and the score follows the probes."""
from __future__ import annotations

import json

from s2m_atlas.eval import mutate_code as M

SOURCE = "def f():\n    return 1\n"


def _mutant(name: str, replacement: str) -> M.Mutant:
    return M.Mutant(name, "target.py", "constant", 2, SOURCE, replacement)


def _campaign(tmp_path, monkeypatch, verdicts):
    target = tmp_path / "target.py"
    target.write_text(SOURCE, encoding="utf-8")
    monkeypatch.setattr(M, "ROOT", tmp_path)
    mutants = [_mutant(f"m{i}", f"def f():\n    return {i}\n") for i in range(len(verdicts))]
    monkeypatch.setattr(M, "PY_TARGETS", [target])
    monkeypatch.setattr(M, "JS_TARGETS", [])
    monkeypatch.setattr(M, "py_mutants", lambda: mutants)
    monkeypatch.setattr(M, "js_mutants", lambda: [])
    monkeypatch.setattr(M, "_run", lambda cmd, timeout=10.0: verdicts.pop(0))
    return target, M.campaign()


def test_every_source_is_restored_and_the_score_counts_survivors(tmp_path, monkeypatch):
    target, report = _campaign(tmp_path, monkeypatch, [(True, "boom"), (False, "")])
    assert report["mutants"] == 2 and report["killed"] == 1
    assert report["survivors"] == 1 and report["survivors_pct"] == 50.0
    assert report["ok"] is False, "one survivor out of two is far above the 5% threshold"
    assert target.read_text(encoding="utf-8") == SOURCE
    assert [r["status"] for r in report["results"]] == ["KILLED", "SURVIVED"]
    assert report["results"][0]["detail"] == "boom"
    assert report["results"][1]["detail"] == ""


def test_a_fully_killed_campaign_passes(tmp_path, monkeypatch):
    _, report = _campaign(tmp_path, monkeypatch, [(True, "a"), (True, "b"), (True, "c")])
    assert report["ok"] is True and report["survivors_pct"] == 0.0
    assert report["threshold_pct"] == 5.0


def test_main_exits_with_the_gate_verdict(monkeypatch, capsys):
    monkeypatch.setattr(M, "campaign", lambda: {"ok": True, "mutants": 1})
    assert M.main() == 0
    assert json.loads(capsys.readouterr().out)["ok"] is True

    monkeypatch.setattr(M, "campaign", lambda: {"ok": False, "mutants": 1})
    assert M.main() == 1

"""Every gate returns a verdict, and the runner wires all of them.

The slow gates (coverage, corpus measurement, git regression, latency) are not
called directly: `g8_coverage` would run this very file again, and the other three
need minutes.  They are stubbed in the runner tests, and each is proven by its own
gate and by `python3 -m s2m_atlas gates`.  Everything else is called for real, so a
gate that stops returning a structured verdict fails here.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from s2m_atlas.eval import gates

SLOW = ("g8_coverage", "g30_golden", "g40_regression_red_on_v26", "g52_latency_budgets")
STUB = SLOW + ("g10_mutation",)
ALL = sorted((fn for name, fn in vars(gates).items()
              if re.fullmatch(r"g\d+_[a-z0-9_]+", name) and callable(fn)),
             key=lambda fn: int(re.match(r"g(\d+)_", fn.__name__).group(1)))
CHEAP = [fn for fn in ALL if fn.__name__ not in SLOW]


def _gid(name: str) -> str:
    return "G-" + re.match(r"g(\d+)_", name).group(1)


def _stub_slow(monkeypatch):
    for name in STUB:
        monkeypatch.setattr(gates, name,
                            lambda name=name: gates._result(_gid(name), name, True, {}))


@pytest.mark.parametrize("gate", CHEAP, ids=lambda fn: fn.__name__)
def test_gate_returns_a_structured_verdict(gate):
    result = gate()
    assert result["id"].startswith("G-")
    assert result["status"] in {"PASS", "FAIL", "SKIP"}
    assert isinstance(result["detail"], dict)
    if result["status"] == "SKIP":
        assert result["skip"] and result["ok"] is True


def test_every_registered_gate_is_implemented():
    registry = json.loads((Path(__file__).resolve().parents[2] / "registry.json")
                          .read_text(encoding="utf-8"))
    registered = {g["id"] for g in registry["gates"]}
    implemented = {_gid(fn.__name__) for fn in ALL}
    assert registered - implemented == set()
    assert implemented - registered == set(), "a gate exists that the registry never declared"


def test_runner_collects_every_gate_and_counts_statuses(monkeypatch):
    _stub_slow(monkeypatch)
    result = gates.run_all(fast=True)
    assert result["total"] == len(result["checks"]) == len(ALL)
    assert result["failed"] == 0 and result["ok"] is True
    assert result["passed"] + result["skipped"] == len(ALL)


def test_runner_reports_a_failing_gate(monkeypatch):
    _stub_slow(monkeypatch)
    monkeypatch.setattr(gates, "g1_syntax",
                        lambda: gates._result("G-1", "syntax/lint/types", False,
                                              {"syntax_errors": ["x"]}))
    result = gates.run_all(fast=True)
    assert result["ok"] is False and result["failed"] == 1
    assert [c["id"] for c in result["checks"] if not c["ok"]] == ["G-1"]


def test_static_subset_covers_the_repository_gates():
    subset = {c["id"] for c in gates.static_gates()}
    assert {"G-1", "G-2", "G-3", "G-4", "G-5", "G-6", "G-7"} <= subset
    assert subset.isdisjoint({"G-8", "G-30", "G-40", "G-52"})

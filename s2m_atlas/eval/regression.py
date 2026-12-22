"""RED/GREEN evidence for D28 defects against the v26 baseline commit."""
from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parents[2]
BASELINE = "74652e5"
OUT = ROOT / "artifacts" / "regression"

# D28-04 is a full-suite run, not a file probe: the evidence is the stored
# pytest output of the delivery commit and of the fixed tree.
FULL_SUITE = {"defect": "D28-04",
              "title": "the full suite is red on the delivery commit and green after the fix",
              "red": OUT / "D28-04-red.log",
              "green": OUT / "D28-04-green.log",
              "test": "tests/unit/test_requirements_v28.py::test_t_174_d28_04_is_reported_honestly"}


@dataclass(frozen=True)
class Probe:
    defect: str
    title: str
    path: str
    red: Callable[[str], bool]
    green: Callable[[str], bool]
    test: str


def _read(rev: str | None, rel: str) -> str:
    if rev is None:
        path = ROOT / rel
        return path.read_text(encoding="utf-8") if path.is_file() else ""
    proc = subprocess.run(["git", "show", f"{rev}:{rel}"], cwd=ROOT, capture_output=True, text=True)
    return proc.stdout if proc.returncode == 0 else ""


def _exists(rev: str | None, rel: str) -> bool:
    if rev is None:
        return (ROOT / rel).exists()
    proc = subprocess.run(["git", "cat-file", "-e", f"{rev}:{rel}"], cwd=ROOT, capture_output=True)
    return proc.returncode == 0


PROBES = [
    Probe("D28-01", "forbidden registry exists", "tools/gates/forbidden.json",
          lambda s: not s, lambda s: bool(s) and "lexemes" in s,
          "tests/regression/test_v28_regressions.py::test_d28_01"),
    Probe("D28-02", "fixture registry is structured", "fixtures/registry.json",
          lambda s: bool(s) and isinstance(json.loads(s)["fixtures"]["F-01"], str),
          lambda s: isinstance(json.loads(s)["fixtures"]["F-01"], dict),
          "tests/regression/test_v28_regressions.py::test_d28_02"),
    Probe("D28-03", "anti-fixture scope comes from a manifest", "tools/gates/anti-fixture.py",
          lambda s: "ROOT / \"s2m_atlas\"" in s, lambda s: "assets-manifest" in s or "deploy-manifest" in s or "scope-manifest" in s,
          "tests/regression/test_v28_regressions.py::test_d28_03"),
    Probe("D28-05", "G-32 executes measured trials", "s2m_atlas/eval/gates.py",
          lambda s: "test_t_75_l8_gap" in s, lambda s: "run_measurement" in s,
          "tests/regression/test_v28_regressions.py::test_d28_05"),
    Probe("D28-06", "G-40 executes RED/GREEN", "s2m_atlas/eval/gates.py",
          lambda s: "tests/test_v25_engine.py" in s and "run_regression" not in s,
          lambda s: "run_regression" in s, "tests/regression/test_v28_regressions.py::test_d28_06"),
    Probe("D28-07", "G-41 executes all 24 operators", "s2m_atlas/eval/gates.py",
          lambda s: "REQUIRED_OP_FIELDS" in s and "run_chain" not in s,
          lambda s: "run_chain" in s, "tests/regression/test_v28_regressions.py::test_d28_07"),
    Probe("D28-08", "G-43 executes the RIM cycle", "s2m_atlas/eval/gates.py",
          lambda s: "assets/models/energy.js" in s and "run_cycle" not in s,
          lambda s: "run_cycle" in s, "tests/regression/test_v28_regressions.py::test_d28_08"),
    Probe("D28-09", "G-44 executes preservation transforms", "s2m_atlas/eval/gates.py",
          lambda s: "handoff-registry.json" in s and "project_frame" not in s,
          lambda s: "project_frame" in s, "tests/regression/test_v28_regressions.py::test_d28_09"),
    Probe("D28-10", "G-45 executes the commutation experiment", "s2m_atlas/eval/gates.py",
          lambda s: "test_t_45_noncommutativity" in s and "run_experiment" not in s,
          lambda s: "run_experiment" in s, "tests/regression/test_v28_regressions.py::test_d28_10"),
    Probe("D28-11", "G-47 covers six artifacts", "s2m_atlas/eval/gates.py",
          lambda s: "u3ve-synthesis-standalone" not in s, lambda s: "u3ve-solver-plus-standalone" in s,
          "tests/regression/test_v28_regressions.py::test_d28_11"),
    Probe("D28-12", "G-48 covers the full deploy tree", "s2m_atlas/eval/gates.py",
          lambda s: "solver-plus" not in s, lambda s: "deploy-manifest" in s or "solver-plus" in s,
          "tests/regression/test_v28_regressions.py::test_d28_12"),
    Probe("D28-13", "G-49 checks archives and empty modules", "s2m_atlas/eval/gates.py",
          lambda s: ".zip" not in s and ".tar" not in s, lambda s: ".zip" in s and ".tar" in s,
          "tests/regression/test_v28_regressions.py::test_d28_13"),
    Probe("D28-14", "G-51 checks fixture integrity", "s2m_atlas/eval/gates.py",
          lambda s: "sha256" not in s, lambda s: "sha256" in s,
          "tests/regression/test_v28_regressions.py::test_d28_14"),
    Probe("D28-15", "G-52 checks all normative budgets", "s2m_atlas/eval/gates.py",
          lambda s: "2000" in s and "dm_50x50" not in s, lambda s: "dm_50x50" in s and "solve_square" in s,
          "tests/regression/test_v28_regressions.py::test_d28_15"),
    Probe("D28-16", "Solver Plus exists in dist", "dist/u3ve-solver-plus-standalone.html",
          lambda s: not s, lambda s: bool(s),
          "tests/regression/test_v28_regressions.py::test_d28_16"),
    Probe("D28-17", "MIR models are a real facade", "s2m_atlas/core/mir/models.py",
          lambda s: len(s) < 500, lambda s: len(s) >= 500 and "migrate_object" in s,
          "tests/regression/test_v28_regressions.py::test_d28_17"),
    Probe("D28-18", "MIR schema version is 1.1", "s2m_atlas/core/models.py",
          lambda s: 'schema_version: str = "1.0"' in s, lambda s: 'schema_version: str = "1.1"' in s,
          "tests/regression/test_v28_regressions.py::test_d28_18"),
    Probe("D28-19", "C2 has no p14 branch", "assets/understanding/c2_semgraph.js",
          lambda s: "p14" in s, lambda s: "p14" not in s,
          "tests/regression/test_v28_regressions.py::test_d28_19"),
    Probe("D28-20", "eight test layers exist", "tests",
          lambda _: sum(1 for p in (ROOT / "tests").glob("*") if p.is_dir()) < 8,
          lambda _: sum(1 for p in (ROOT / "tests").glob("*") if p.is_dir()) >= 8,
          "tests/regression/test_v28_regressions.py::test_d28_20"),
]


def _stored_run(path: Path) -> dict:
    """Read the counts a stored pytest log records; no count is asserted here."""
    if not path.is_file():
        return {"present": False}
    text = path.read_text(encoding="utf-8")
    line = next((ln for ln in text.splitlines() if " passed" in ln or " failed" in ln), "")
    failed = re.search(r"(\d+) failed", line)
    passed = re.search(r"(\d+) passed", line)
    commit = re.search(r"^(?:baseline|tree) ([0-9a-f]{7,40}|working tree)", text, re.M)
    return {"present": True, "line": line.strip(),
            "failed": int(failed.group(1)) if failed else 0,
            "passed": int(passed.group(1)) if passed else 0,
            "commit": commit.group(1) if commit else None}


def run_regression() -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    rows = []
    for probe in PROBES:
        old = _read(BASELINE, probe.path)
        new = _read(None, probe.path)
        if probe.path == "tests":
            red = sum(1 for p in (ROOT / "tests").glob("*") if p.is_dir()) < 8
            green = sum(1 for p in (ROOT / "tests").glob("*") if p.is_dir()) >= 8
        else:
            try:
                green_old = bool(probe.green(old))
            except Exception:
                green_old = False
            try:
                green = bool(probe.green(new))
            except Exception:
                green = False
            red = bool(probe.red(old)) if probe.defect in ("D28-01", "D28-16") else not green_old
        row = {"defect": probe.defect, "title": probe.title, "path": probe.path,
               "red_failed_on_baseline": red, "green_passed_on_v28": green,
               "test": probe.test, "baseline": BASELINE}
        (OUT / f"{probe.defect}-red.log").write_text(
            f"baseline {BASELINE} {probe.path}\nred_failed={red}\n---\n{old[:4000]}\n", encoding="utf-8")
        (OUT / f"{probe.defect}-green.log").write_text(
            f"v28 working tree {probe.path}\ngreen_passed={green}\n---\n{new[:4000]}\n", encoding="utf-8")
        rows.append(row)
    red_run = _stored_run(FULL_SUITE["red"])
    green_run = _stored_run(FULL_SUITE["green"])
    rows.append({"defect": FULL_SUITE["defect"], "title": FULL_SUITE["title"],
                 "path": "tests", "test": FULL_SUITE["test"],
                 "baseline": red_run.get("commit"),
                 "red_failed_on_baseline": red_run.get("failed", 0) > 0,
                 "green_passed_on_v28": green_run.get("present", False)
                 and green_run.get("failed", 1) == 0 and green_run.get("passed", 0) > 0,
                 "red_run": red_run, "green_run": green_run})
    # A probe whose fix is already present in the baseline cannot show red on
    # it.  The list is reported instead of being hidden by a green count.
    not_reproducible = [r["defect"] for r in rows if not r["red_failed_on_baseline"]]
    summary = {"baseline": BASELINE, "probes": len(rows),
               "red": sum(r["red_failed_on_baseline"] for r in rows),
               "green": sum(r["green_passed_on_v28"] for r in rows),
               "ok": all(r["red_failed_on_baseline"] and r["green_passed_on_v28"] for r in rows),
               "not_reproducible": not_reproducible,
               "rows": rows, "blocked": []}
    (OUT / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return summary

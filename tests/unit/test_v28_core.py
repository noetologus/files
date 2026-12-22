from __future__ import annotations

import inspect
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def test_all_52_gates_are_importable_and_callable():
    from s2m_atlas.eval import gates
    names = [f"g{i}_" for i in range(1, 55)]
    found = {name: [n for n in dir(gates) if n.startswith(name)] for name in names}
    assert all(found.values()), {k: v for k, v in found.items() if not v}
    for name in names:
        assert callable(getattr(gates, found[name][0]))


def test_fixture_registry_is_structured_and_hashed():
    from s2m_atlas.eval import fixtures as F
    reg = F.registry()
    assert reg["schema"] == "u3ve.fixtures/1.0"
    assert len(reg["fixtures"]) == 30
    assert all(isinstance(rec, dict) and rec["sha256"] for rec in reg["fixtures"].values())


def test_version_carriers_agree_with_the_single_source():
    from s2m_atlas.eval.generate import VERSION

    root = json.loads((ROOT / "version.json").read_text())
    assert root["version"] == VERSION["version"]
    assert json.loads((ROOT / "s2m_atlas/version.json").read_text())["release"] == VERSION["release"]


def test_mir_schema_migrates_legacy_objects():
    from s2m_atlas.core.mir.models import migrate_object
    assert migrate_object({"schema_version": "1.0"})["schema_version"] == "1.1"


def test_preservation_contract_reports_loss():
    from s2m_atlas.core.preservation import project_frame
    frame = {"id": "f", "predicate": "rel", "participants": [{"role": "a"}, {"role": "b"}, {"role": "c"}]}
    target, contract = project_frame(frame, ["a", "b"])
    assert target["arity"] == 2
    assert contract.lost == ("c",)
    assert contract.reversibility == "lossy"
    assert contract.validate() == []


def test_commutation_experiment_is_noncommutative():
    from s2m_atlas.math.commutation import run_experiment
    report = run_experiment()
    assert report["verdict"] == "NONCOMMUTATIVE"
    assert report["min_then_rec_digest"] != report["rec_then_min_digest"]


def test_rim_cycle_updates_model_and_provenance():
    from s2m_atlas.feedback.rim import run_cycle
    report = run_cycle()
    assert report["ok"] is True
    assert report["impact"]["class"] == "PARAM_UPDATE"
    assert report["model_after"]["version"] == 2
    assert report["model_after"]["provenance"]


def test_lab_traces_come_from_operators():
    from s2m_atlas.eval.lab import compare
    report = compare()
    assert report["divergence"]["ok"] is True
    assert all("events" in report[name] for name in ("B", "C", "D"))
    assert report["B"]["cost"] != report["C"]["cost"]


def test_anti_fixture_is_clean_in_both_languages():
    py = subprocess.run([sys.executable, "tools/gates/anti-fixture.py"], cwd=ROOT, capture_output=True, text=True)
    assert py.returncode == 0, py.stdout + py.stderr
    # The delivery archive ships without node_modules, so the JS half needs
    # `npm install` first; the Python half above is the mandatory check.
    if not (ROOT / "node_modules" / "acorn").is_dir():
        print("SKIP js half: node_modules/acorn is absent (run npm install)")
        return
    js = subprocess.run(["node", "tools/gates/anti-fixture.js"], cwd=ROOT, capture_output=True, text=True)
    assert js.returncode == 0, js.stdout + js.stderr


def test_solver_boundary_rejects_missing_f1_flag():
    node = subprocess.run(["node", "-e", """
global.window=global;
['assets/domain/canonical-json.js','assets/domain/fnv1a.js','assets/expr.js','assets/synth/bank.js','assets/synth/linalg.js','assets/solver/solver-core.js'].forEach(f=>require('./'+f));
var bank={schema:'u3ve.bank/1.2',symbols:{x:{kind:'continuous',value:1}},equations:[{id:'e1',lhs:'x',rhs:'2'}],constraints:[]};
var r=U3VE.SolverCore.solve({bank:bank},{});
console.log(JSON.stringify(r));
"""], cwd=ROOT, capture_output=True, text=True)
    assert node.returncode == 0, node.stderr
    result = json.loads(node.stdout)
    assert result["ok"] is False
    assert any(d["code"] == "E-DIM-FLAG" for d in result["diagnostics"])

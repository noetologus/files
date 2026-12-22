"""v28 contract tests T-171..T-210.

Each test maps to one normative requirement from TZ111 and exercises the
artifact that implements it.  Slow gates are invoked at least once here; the
full run remains `python -m s2m_atlas.cli gates`.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def _gate(gid: str) -> dict:
    from s2m_atlas.eval import gates
    num = gid.split("-")[1]
    names = [n for n in dir(gates) if n.startswith(f"g{num}_")]
    assert names, gid
    return getattr(gates, names[0])()


def test_t_171_all_gates_importable():
    from s2m_atlas.eval import gates
    for i in range(1, 54):
        assert [n for n in dir(gates) if n.startswith(f"g{i}_")]


def test_t_172_fixture_registry_structured():
    from s2m_atlas.eval import fixtures as F
    rec = F.record("F-01")
    assert isinstance(rec, dict) and rec["sha256"] and rec["provenance"]


def test_t_173_scope_manifest_is_the_scope():
    data = json.loads((ROOT / "scope-manifest.json").read_text())
    assert any(x.startswith("assets/") and x.endswith(".js") for x in data["files"])
    assert any(x.startswith("s2m_atlas/") and x.endswith(".py") for x in data["files"])


def test_t_174_d28_04_is_reported_honestly():
    from s2m_atlas.eval.regression import run_regression
    report = run_regression()
    assert not report["blocked"]
    row = next(x for x in report["rows"] if x["defect"] == "D28-04")
    assert row["red_failed_on_baseline"] and row["green_passed_on_v28"]
    assert row["red_run"]["failed"] > 0 and row["red_run"]["commit"]
    assert row["green_run"]["failed"] == 0 and row["green_run"]["passed"] > 0


def test_t_175_g32_is_measured():
    result = _gate("G-32")
    assert result["status"] == "PASS", result
    assert result["detail"]["trials"] > 0
    assert result["detail"]["run_id"]


def test_t_176_g40_runs_red_green():
    result = _gate("G-40")
    assert result["status"] == "PASS", result
    assert result["detail"]["red"] >= 12


def test_t_177_g41_executes_all_operators():
    result = _gate("G-41")
    assert result["status"] == "PASS", result
    assert result["detail"]["executed"] == 24


def test_t_178_g43_executes_rim():
    result = _gate("G-43")
    assert result["status"] == "PASS", result
    assert result["detail"]["impact"]["class"] == "PARAM_UPDATE"


def test_t_179_g44_executes_preservation():
    result = _gate("G-44")
    assert result["status"] == "PASS", result
    assert result["detail"]["contract"]["verification"]["projection_loss"] == 4


def test_t_180_g45_measures_commutation():
    result = _gate("G-45")
    assert result["status"] == "PASS", result
    assert result["detail"]["verdict"] == "NONCOMMUTATIVE"


def test_t_181_g47_covers_six_artifacts():
    result = _gate("G-47")
    assert result["status"] == "PASS", result
    assert len(result["detail"]) == 6


def test_t_182_g48_covers_deploy_tree():
    result = _gate("G-48")
    assert result["status"] == "PASS", result
    assert not result["detail"]["broken_links"]


def test_t_183_g49_rejects_archives():
    result = _gate("G-49")
    assert result["status"] == "PASS", result
    assert result["detail"]["archives"] == []


def test_t_184_g51_verifies_fixture_integrity():
    result = _gate("G-51")
    assert result["status"] == "PASS", result
    assert result["detail"]["fixtures"] == 30


def test_t_185_g52_measures_budgets():
    result = _gate("G-52")
    assert result["status"] == "PASS", result
    assert result["detail"]["measurements"]["dm_50x50"]["ms"] <= 100


def test_t_186_solver_plus_present():
    if not (ROOT / "assets/engines/highs/highs.wasm").is_file():
        pytest.skip("base archive: the Solver Plus payload ships only in the plus archive")
    assert (ROOT / "dist/u3ve-solver-plus-standalone.html").is_file()
    assert (ROOT / "u3ve-solver-plus-standalone.html").is_file()


def test_t_187_mir_facade_migrates():
    from s2m_atlas.core.mir.models import migrate_package
    payload = {"schema_version": "1.0", "sources": [{"schema_version": "1.0"}]}
    out = migrate_package(payload)
    assert out["schema_version"] == "1.1" and out["sources"][0]["schema_version"] == "1.1"


def test_t_188_schema_version_is_1_1():
    from s2m_atlas.core.models import MIRBase
    assert MIRBase.model_fields["schema_version"].default == "1.1"


def test_t_189_c2_has_no_p14():
    text = (ROOT / "assets/understanding/c2_semgraph.js").read_text()
    assert "p14" not in text and "meeting" not in text


def test_t_190_eight_layers_exist():
    data = json.loads((ROOT / "tests/pyramid.json").read_text())
    assert len(data["layers"]) == 8
    assert all((ROOT / v["path"]).is_dir() for v in data["layers"].values())


def test_t_191_forbidden_lexemes_are_clean():
    proc = subprocess.run([sys.executable, "tools/gates/anti-fixture.py"], cwd=ROOT, capture_output=True, text=True)
    assert proc.returncode == 0, proc.stdout


def test_t_192_production_does_not_read_tests():
    proc = subprocess.run([sys.executable, "tools/gates/anti-fixture.py"], cwd=ROOT, capture_output=True, text=True)
    data = json.loads(proc.stdout)
    assert not [d for d in data["details"] if d["code"] == "E-FIXTURE-READ"]


def test_t_193_highs_is_present():
    if not (ROOT / "assets/engines/highs/highs.wasm").is_file():
        pytest.skip("base archive: HiGHS ships only in the plus archive")
    assert (ROOT / "assets/engines/highs/highs.wasm").is_file()
    assert (ROOT / "assets/engines/highs/highs-adapter.mjs").is_file()


def test_t_194_f1_is_mandatory_in_source():
    text = (ROOT / "assets/solver/solver-core.js").read_text()
    gate = text[text.index("function homogeneousGate"):text.index("function solve(")]
    assert "missing.length" in gate
    assert "requireHomogeneous" not in gate


def test_t_195_f1_rejects_missing_flag():
    node = subprocess.run(["node", "-e", """
global.window=global;
['assets/domain/canonical-json.js','assets/domain/fnv1a.js','assets/expr.js','assets/synth/bank.js','assets/synth/linalg.js','assets/solver/solver-core.js'].forEach(f=>require('./'+f));
var r=U3VE.SolverCore.solve({bank:{schema:'u3ve.bank/1.2',symbols:{x:{value:1}},equations:[{id:'e',lhs:'x',rhs:'2'}],constraints:[]}},{});
console.log(JSON.stringify(r));
"""], cwd=ROOT, capture_output=True, text=True)
    result = json.loads(node.stdout)
    assert result["status"] == "dimension-gate"
    assert result["diagnostics"][0]["code"] == "E-DIM-FLAG"


def test_t_196_rim_records_version_and_provenance():
    from s2m_atlas.feedback.rim import run_cycle
    report = run_cycle()
    assert report["model_after"]["version"] == report["model_before"]["version"] + 1
    assert report["model_after"]["provenance"][0]["span"]


def test_t_197_no_material_impact_is_retained():
    from s2m_atlas.feedback.rim import apply_evidence, initial_model
    model = initial_model()
    after, impact = apply_evidence(model, {"id": "e", "parameter": "unknown", "value": 1})
    assert impact["class"] == "NO_MATERIAL_IMPACT"
    assert after["version"] == model["version"]
    assert after["latent_evidence"][0]["id"] == "e"


def test_t_198_preservation_contract_fields():
    from s2m_atlas.core.preservation import project_frame
    _, contract = project_frame({"id": "f", "predicate": "p", "participants": [{"role": "a"}, {"role": "b"}]}, ["a"])
    data = contract.as_dict()
    for key in ("preserved", "approximated", "lost", "added_assumptions", "verification", "reversibility"):
        assert key in data


def test_t_199_lossy_cannot_be_lossless():
    from s2m_atlas.core.preservation import PreservationContract
    contract = PreservationContract("c", "a", "b", lost=("x",), reversibility="lossless",
                                     verification={"checked": True})
    assert contract.validate()


def test_t_200_noncommutative_measured():
    from s2m_atlas.math.commutation import run_experiment
    report = run_experiment()
    assert report["measured_loss"]["minimize_then_reconcile"] != report["measured_loss"]["reconcile_then_minimize"]


def test_t_201_lab_uses_executed_events():
    from s2m_atlas.eval.lab import compare
    report = compare()
    assert all(e["operator"].startswith("O") for e in report["C"]["events"])


def test_t_202_configs_are_distinct():
    from s2m_atlas.eval.lab import compare
    report = compare()
    assert report["divergence"]["ok"]
    assert len(report["divergence"]["signatures"]) == 3


def test_t_203_measurement_has_run_id_and_corpus():
    from s2m_atlas.eval.measured import run_measurement
    report = run_measurement(limit=3)
    assert report["run_id"] and len(report["corpus_sha256"]) == 64


def test_t_204_measurement_counters_consistent():
    from s2m_atlas.eval.measured import run_measurement, validate_measurement
    report = run_measurement(limit=3)
    assert validate_measurement(report) == []
    assert report["trials"] == report["counters"]["trials"]


def test_t_205_fixture_texts_are_unique():
    from s2m_atlas.eval import fixtures as F
    texts = [json.dumps(rec["text"], ensure_ascii=False, sort_keys=True)
             for rec in F.registry()["fixtures"].values() if not rec.get("alias_of")]
    assert len(texts) == len(set(texts))


def test_t_206_version_agrees_across_carriers():
    from s2m_atlas.eval.generate import VERSION

    version = json.loads((ROOT / "version.json").read_text())["version"]
    assert version == VERSION["version"]
    assert json.loads((ROOT / "package.json").read_text())["version"] == version
    assert json.loads((ROOT / "registry.json").read_text())["version"] == version


def test_t_207_deploy_manifest_exists():
    assert (ROOT / "deploy-manifest.json").is_file()
    data = json.loads((ROOT / "deploy-manifest.json").read_text())
    assert data["files"] > 0 and data["sha256"]


def test_t_208_pyramid_minimums_met():
    data = json.loads((ROOT / "tests/pyramid.json").read_text())
    for name, layer in data["layers"].items():
        count = sum(len(re.findall(r"^def test_", p.read_text(), re.M))
                    for p in (ROOT / layer["path"]).glob("test_*.py"))
        assert count >= layer["minimum"], (name, count, layer["minimum"])


def test_t_209_delivery_document_lists_skips():
    text = (ROOT / "DELIVERY_V28.md").read_text(encoding="utf-8")
    assert "SKIP" in text and "D28-04" in text


def test_t_210_every_gate_has_detail():
    from s2m_atlas.eval import gates
    for i in range(31, 55):
        name = [n for n in dir(gates) if n.startswith(f"g{i}_")][0]
        result = getattr(gates, name)()
        assert {"id", "gate", "ok", "status", "detail"} <= set(result)


def test_t_211_lock_file_pins_every_requirement():
    import re

    def normalise(name: str) -> str:
        return re.sub(r"[-_.]+", "-", name).lower()

    lock = ROOT / "lock" / "requirements.lock"
    assert lock.is_file(), "lock/requirements.lock must pin the environment"
    text = lock.read_text(encoding="utf-8")
    pinned = {normalise(name) for name in re.findall(r"^([A-Za-z0-9_.\-]+)==", text, re.M)}
    required = {normalise(line.split("==")[0].strip()) for line in
                (ROOT / "requirements.txt").read_text(encoding="utf-8").splitlines()
                if line.strip() and not line.startswith("#")}
    assert required <= pinned, sorted(required - pinned)
    for block in re.split(r"\n(?=\S)", text):
        if "==" in block and not block.lstrip().startswith("#"):
            assert "--hash=sha256:" in block, block


def test_t_212_corpus_is_bundled_and_measured():
    from s2m_atlas.eval import gates
    result = gates.g30_golden()
    assert result["status"] == "PASS", result
    assert result["detail"]["documents"] == 450
    assert result["detail"]["run_id"]
    assert result["detail"]["human_verification"].startswith("N/A")

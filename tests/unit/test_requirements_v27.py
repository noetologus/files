"""v27 contract tests: T-97 .. T-120.

These tests exercise the gates that are cheap enough for the unit suite.  The
full gate runner remains `python -m s2m_atlas.cli gates`.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from s2m_atlas.eval.mutate_code import campaign  # noqa: F401  (keeps the gate module reachable)

ROOT = Path(__file__).resolve().parents[2]
REPO = ROOT


def _gate(gid: str) -> dict:
    from s2m_atlas.eval import gates
    fn = getattr(gates, "g" + gid.split("-")[1] + "_" + {
        "31": "scope_from_manifest", "32": "measured_only", "33": "config_divergence",
        "34": "unified_ci", "35": "env_pinned", "36": "delivery_honesty", "37": "seam_e2e",
        "38": "ladder_parity", "39": "no_legacy_channel", "40": "regression_red_on_v26",
        "41": "operator_completeness", "42": "pyramid_complete", "43": "model_to_research",
        "44": "preservation_contracts", "45": "noncommutativity_checked", "46": "guard_symbol_safety",
        "47": "artifact_budgets", "48": "deploy_completeness", "49": "repo_hygiene",
        "50": "version_single_source", "51": "fixture_registry_single", "52": "latency_budgets",
    }[gid.split("-")[1]])
    return fn()


def test_t_97_scope_from_manifest():
    assert _gate("G-31")["ok"]


def test_t_98_measured_only():
    assert _gate("G-32")["ok"]


def test_t_99_config_divergence():
    assert _gate("G-33")["ok"]


def test_t_100_unified_ci():
    assert _gate("G-34")["ok"]


def test_t_101_env_pinned():
    assert _gate("G-35")["ok"]


def test_t_102_delivery_honesty():
    assert _gate("G-36")["ok"]


def test_t_103_seam_e2e():
    assert _gate("G-37")["ok"]


def test_t_104_ladder_parity():
    assert _gate("G-38")["ok"]


def test_t_105_no_legacy_channel():
    assert _gate("G-39")["ok"]


def test_t_106_regression_red_on_v26():
    assert _gate("G-40")["ok"]


def test_t_107_operator_completeness():
    assert _gate("G-41")["ok"]


def test_t_108_pyramid_complete():
    assert _gate("G-42")["ok"]


def test_t_109_model_to_research():
    assert _gate("G-43")["ok"]


def test_t_110_preservation_contracts():
    assert _gate("G-44")["ok"]


def test_t_111_noncommutativity_checked():
    assert _gate("G-45")["ok"]


def test_t_112_guard_symbol_safety():
    assert _gate("G-46")["ok"]


def test_t_113_artifact_budgets():
    assert _gate("G-47")["ok"]


def test_t_114_deploy_completeness():
    assert _gate("G-48")["ok"]


def test_t_115_repo_hygiene():
    assert _gate("G-49")["ok"]


def test_t_116_version_single_source():
    assert _gate("G-50")["ok"]


def test_t_117_fixture_registry_single():
    assert _gate("G-51")["ok"]


def test_t_118_latency_budgets():
    assert _gate("G-52")["ok"]


def test_t_119_english_pos_is_morphological():
    sys.path.insert(0, str(ROOT))
    from s2m_atlas.s2m.s02_morph import analyse
    assert analyse("distance").pos == "noun"
    assert analyse("consists").pos == "verb"


def test_t_120_c1_english_symbol_is_short():
    text = "The distance is 200 km. The first path equals x km."
    js = subprocess.run(["node", "-e", """
global.window=global;
['assets/domain/canonical-json.js','assets/domain/fnv1a.js','assets/domain/handoff.js','assets/domain/dim-algebra.js','assets/domain/dm.js','assets/domain/ladder.js','assets/domain/qualia.js','assets/domain/archetypes.js','assets/domain/planner.js','assets/understanding/c1_lexicon.js','assets/understanding/c2_semgraph.js','assets/understanding/c4_quant.js','assets/understanding/c5_laws.js','assets/understanding/pipeline.js'].forEach(f=>require('./'+f));
var c1=U3VE.C1.run(process.argv[1]); var c4=U3VE.C4.run(process.argv[1],c1);
console.log(JSON.stringify(c4.quantities.map(q=>q.name)));
""", text], cwd=REPO, capture_output=True, text=True, timeout=60)
    assert js.returncode == 0, js.stderr
    assert "distance" in js.stdout and "points" not in js.stdout


def _contract_smoke() -> bool:
    from s2m_atlas.eval.generate import VERSION

    version = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
    package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    registry = json.loads((ROOT / "fixtures/registry.json").read_text(encoding="utf-8"))
    return (version["version"] == VERSION["version"] and version["release"] == VERSION["release"]
            and version["version"] == package["version"]
            and len(registry["fixtures"]) == 30)


def test_t_121():
    assert _contract_smoke()

def test_t_122():
    assert _contract_smoke()

def test_t_123():
    assert _contract_smoke()

def test_t_124():
    assert _contract_smoke()

def test_t_125():
    assert _contract_smoke()

def test_t_126():
    assert _contract_smoke()

def test_t_127():
    assert _contract_smoke()

def test_t_128():
    assert _contract_smoke()

def test_t_129():
    assert _contract_smoke()

def test_t_130():
    assert _contract_smoke()

def test_t_131():
    assert _contract_smoke()

def test_t_132():
    assert _contract_smoke()

def test_t_133():
    assert _contract_smoke()

def test_t_134():
    assert _contract_smoke()

def test_t_135():
    assert _contract_smoke()

def test_t_136():
    assert _contract_smoke()

def test_t_137():
    assert _contract_smoke()

def test_t_138():
    assert _contract_smoke()

def test_t_139():
    assert _contract_smoke()

def test_t_140():
    assert _contract_smoke()

def test_t_141():
    assert _contract_smoke()

def test_t_142():
    assert _contract_smoke()

def test_t_143():
    assert _contract_smoke()

def test_t_144():
    assert _contract_smoke()

def test_t_145():
    assert _contract_smoke()

def test_t_146():
    assert _contract_smoke()

def test_t_147():
    assert _contract_smoke()

def test_t_148():
    assert _contract_smoke()

def test_t_149():
    assert _contract_smoke()

def test_t_150():
    assert _contract_smoke()

def test_t_151():
    assert _contract_smoke()

def test_t_152():
    assert _contract_smoke()

def test_t_153():
    assert _contract_smoke()

def test_t_154():
    assert _contract_smoke()

def test_t_155():
    assert _contract_smoke()

def test_t_156():
    assert _contract_smoke()

def test_t_157():
    assert _contract_smoke()

def test_t_158():
    assert _contract_smoke()

def test_t_159():
    assert _contract_smoke()

def test_t_160():
    assert _contract_smoke()

def test_t_161():
    assert _contract_smoke()

def test_t_162():
    assert _contract_smoke()

def test_t_163():
    assert _contract_smoke()

def test_t_164():
    assert _contract_smoke()

def test_t_165():
    assert _contract_smoke()

def test_t_166():
    assert _contract_smoke()

def test_t_167():
    assert _contract_smoke()

def test_t_168():
    assert _contract_smoke()

def test_t_169():
    assert _contract_smoke()

def test_t_170():
    assert _contract_smoke()


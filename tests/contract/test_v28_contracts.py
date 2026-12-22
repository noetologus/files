from __future__ import annotations

import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def test_handoff_roundtrip_and_tamper():
    from s2m_atlas.core.handoff import seal, validate
    env = seal("solver-task", {"text": "x + 1"}, origin={"page": "mathesis", "action": "send-to-solver", "ts": 10})
    assert validate(env, now=11)["ok"]
    env["payload"]["text"] = "tampered"
    assert validate(env, now=11)["code"] == "H-03"


def test_stand_is_one_page_with_one_name():
    from s2m_atlas.core.handoff import PAGE_ALIASES, PAGES, canonical_page, seal, validate
    from s2m_atlas.core.errors import S2MError

    assert "stand" not in PAGES, "the closed page set must not grow a second name"
    assert PAGE_ALIASES["stand"] == "index"
    env = seal("solver-task", {"text": "x + 1"}, origin={"page": "stand", "action": "send-to-solver", "ts": 10})
    assert env["origin"]["page"] == "index"
    assert validate(env, now=11)["ok"]
    assert canonical_page("synthesis") == "synthesis"
    with pytest.raises(S2MError):
        seal("solver-task", {"text": "x + 1"}, origin={"page": "standish", "action": "send-to-solver", "ts": 10})


def test_fixture_contract_has_all_records():
    reg = json.loads((ROOT / "fixtures/registry.json").read_text())
    assert reg["schema"] == "u3ve.fixtures/1.0"
    assert set(reg["fixtures"]) == {f"F-{i:02d}" for i in range(1, 31)}


def test_bank_export_has_no_intermediate_ranges():
    from s2m_atlas.app.pipeline import analyze_texts
    from s2m_atlas.eval import fixtures as F
    pkg = analyze_texts("contract", [("f", F.F01)])
    bank = pkg.models[0].bank if hasattr(pkg.models[0], "bank") else None
    assert bank is None or all(not s.get("range") for s in bank.get("symbols", {}).values())


def test_mir_schema_exposes_json_schema():
    from s2m_atlas.core.mir.schemas import json_schema, schema_versions
    assert schema_versions()["model"] == "1.1"
    assert json_schema("model")["title"] == "Model"


def test_solver_boundary_requires_f1_flag():
    text = (ROOT / "assets/solver/solver-core.js").read_text()
    gate = text[text.index("function homogeneousGate"):text.index("function solve(")]
    assert "E-DIM-FLAG" in gate and "missing.length" in gate

import json
from pathlib import Path

from s2m_atlas.app.bank_export import send_bank, to_bank, to_evidence, to_mir
from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.core import handoff
from s2m_atlas.eval import fixtures as F

ROOT = Path(__file__).resolve().parents[2]


def test_bank_export_never_ranges_an_output():
    pkg = analyze_texts("bank", [("f", F.F01)])
    bank = to_bank(pkg)
    lhs = {e["lhs"] for e in bank["equations"]}
    assert lhs == {"path", "x", "y"}
    for symbol in lhs:
        assert "min" not in bank["symbols"][symbol]
        assert "max" not in bank["symbols"][symbol]
    assert bank["symbols"]["t"]["min"] == -10.0


def test_bank_export_is_a_v2_envelope():
    pkg = analyze_texts("bank", [("f", F.F01)])
    env = send_bank(pkg, now=100)
    assert env["schema"] == handoff.SCHEMA
    assert env["kind"] == "bank"
    assert handoff.validate(env, now=101)["ok"]


def test_measured_balance_is_implicit_not_a_second_definition():
    pkg = analyze_texts("bank", [("f", F.F01)])
    bank = to_bank(pkg)
    path = [e for e in bank["equations"] if e["lhs"] == "path"][0]
    assert path["target"] == ""
    assert path["kind"] == "implicit"
    assert bank["symbols"]["path"]["value"] == 200.0
    assert "min" not in bank["symbols"]["path"]


def test_mir_export_carries_every_bridge_field():
    pkg = analyze_texts("bank", [("f", F.F01)])
    mir = to_mir(pkg)
    assert mir["schema"] == "u3ve.mir/1.0"
    assert mir["project_id"] == str(pkg.project_id)
    assert len(mir["quantities"]) == 6
    assert len(mir["formulas"]) == 3
    assert len(mir["constraints"]) == 1
    assert mir["formulas"]
    for formula in mir["formulas"]:
        assert formula["homogeneous"] in (True, False)
        assert formula["filters"]["passed"] is True
    assert {q["symbol"] for q in mir["quantities"]} == {"path", "v1", "v2", "x", "y", "t"}


def test_mir_fixture_matches_the_exporter_shape():
    fixture = json.loads((ROOT / "tests" / "fixtures" / "mir-f01.json").read_text())
    pkg = analyze_texts("bank", [("f", F.F01)])
    fresh = to_mir(pkg)
    assert fixture["schema"] == fresh["schema"]
    assert {q["symbol"] for q in fixture["quantities"]} == {q["symbol"] for q in fresh["quantities"]}
    assert [f["lhs"] for f in fixture["formulas"]] == [f["lhs"] for f in fresh["formulas"]]
    assert all(f["homogeneous"] in (True, False) for f in fixture["formulas"])


def test_evidence_export_is_a_named_kind():
    pkg = analyze_texts("bank", [("f", F.F01)])
    ev = to_evidence(pkg)
    assert ev["schema"] == "u3ve.evidence/1.0"
    assert isinstance(ev["items"], list)


def test_bank_names_each_entity_class_with_the_rule_behind_it():
    pkg = analyze_texts("bank", [("f", "Влажность воздуха 60 %. Котёл выдаёт 250 кВт.")])
    bank = to_bank(pkg)
    rows = {row["name"]: row for row in bank["entities"]}
    assert rows, "a bank with entities must list them"
    for row in rows.values():
        assert row["class"] in {"object", "attribute", "place", "source", "medium",
                                "process", "container", "gloss", "ordinal_instance", "stable_id"}
        assert row["reason"] and row["reason"] != "—"
    assert bank["meta"]["entities"] == len(pkg.entities)
    assert bank["meta"]["entities_shown"] == len(bank["entities"])
    assert handoff.validate(send_bank(pkg, now=100), now=101)["ok"]


def test_mir_entities_carry_class_and_reason():
    pkg = analyze_texts("bank", [("f", "Влажность воздуха 60 %.")])
    rows = to_mir(pkg)["entities"]
    assert rows
    assert all(row["class"] and row["class_reason"] for row in rows)


def test_entity_list_is_capped_for_the_envelope_quota():
    from s2m_atlas.app import bank_export
    pkg = analyze_texts("bank", [("f", F.F01)])
    rows = bank_export._entity_rows(pkg, limit=1)
    assert len(rows) <= 1

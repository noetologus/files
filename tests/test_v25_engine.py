from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest
from pydantic import ValidationError

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.app.report import markdown
from s2m_atlas.core.canonical import canonical_json
from s2m_atlas.core.errors import S2MError
from s2m_atlas.core.ids import project_id, uid
from s2m_atlas.core.models import Ambiguity, Frame, Locator, Participant, Quantity, Trigger
from s2m_atlas.eval import fixtures as F
from s2m_atlas.eval.gates import run_all
from s2m_atlas.eval.metrics import wilson
from s2m_atlas.math.buckingham import is_dimensionless, pi_groups, rank
from s2m_atlas.math.constraints import evaluate
from s2m_atlas.math.num import parse_number
from s2m_atlas.s2m.context import Extraction
from s2m_atlas.s2m.latent import activate, queue

ROOT = Path(__file__).resolve().parents[1]


def run(*texts):
    return analyze_texts("v25-test", [(f"doc{i}", t) for i, t in enumerate(texts)])


def cli(tmp_path, *args):
    env = os.environ.copy()
    env["S2M_HOME"] = str(tmp_path / "home")
    return subprocess.run([sys.executable, "-m", "s2m_atlas", *args], cwd=ROOT,
                          # `gates` includes G-8 (coverage of tests/unit) and G-10 (mutation campaign);
                          # their wall time follows the machine, so the ceiling is generous.
                          env=env, text=True, capture_output=True, timeout=900)


def test_all_structural_gates_pass():
    result = run_all(fast=True)
    assert result["ok"], [c for c in result["checks"] if not c["ok"]]
    # A skip is a named, visible gap (golden corpus, browser, Tier-A), never a pass.
    assert result["passed"] + result["skipped"] == result["total"]


def test_package_is_byte_deterministic():
    a = run(F.F01)
    b = run(F.F01)
    assert canonical_json(a.model_dump(mode="json")) == canonical_json(b.model_dump(mode="json"))
    assert a.manifest.canonical_sha256 == b.manifest.canonical_sha256


def test_locator_is_validated_against_raw():
    loc = Locator(start=0, end=3, quote="abc")
    loc.validate_against("abc def")
    bad = Locator(start=0, end=3, quote="xyz")
    with pytest.raises(S2MError) as exc:
        bad.validate_against("abc def")
    assert exc.value.code == "E-LOC"


def test_frame_arity_is_not_lost():
    with pytest.raises((S2MError, ValidationError)):
        Frame(project_id=project_id("x"), predicate="p",
              participants=[Participant(role="a")], arity=2)


def test_ambiguity_needs_two_alternatives():
    with pytest.raises((S2MError, ValidationError)):
        Ambiguity(project_id=project_id("x"), kind="lexical", alternatives=[])


def test_schema_forbids_unknown_fields():
    with pytest.raises(ValidationError):
        Quantity(project_id=project_id("x"), attribute="a", unexpected=True)


def test_buckingham_is_exact_and_dimensionless():
    dims = [{"L": 1}, {"L": 1, "T": -1}, {"T": 1}]
    groups = pi_groups(dims)
    assert len(groups) == len(dims) - rank([[1, 0, 0], [1, -1, 1]])
    assert all(is_dimensionless(g, dims) for g in groups)


def test_wilson_width_is_honest():
    lo, hi = wilson(360, 400)
    assert 0.0 <= lo <= 0.9 <= hi <= 1.0
    assert hi - lo <= 0.10


def test_qualitative_constraints_have_quotes():
    p = run(F.F02)
    mono = [c for c in p.constraints if c.kind == "monotone"]
    assert len(mono) == 3
    assert all(c.quote and c.locator for c in mono)
    assert {c.direction for c in mono} == {1, -1}


def test_constraint_evaluator_never_invents_samples():
    c = type("C", (), {"kind": "monotone", "subject": "a", "wrt": "b", "direction": 1})()
    assert evaluate(c, {"a": 1, "b": 2})["status"] == "needs_samples"
    assert evaluate(c, {"a": 1, "b": 2}, [{"a": 1, "b": 1}, {"a": 2, "b": 2}])["ok"] is True


def test_latent_trigger_only_fires_on_match():
    ex = Extraction(project_id("latent"), datetime(2024, 1, 1, tzinfo=timezone.utc))
    frag = uid(ex.project_id, "fragment", "f")
    item = queue(ex, frag, triggers=[Trigger(kind="new_entity", match={"fragment": str(frag)})])
    assert activate(ex, {"kind": "new_relation", "fragment": str(frag)}, 1) == []
    assert activate(ex, {"kind": "new_entity", "fragment": str(frag)}, 2) == [item]
    assert item.activation_history


def test_explicit_formula_is_retained_as_definition():
    p = run(F.F09)
    assert any(f.lhs == "z" and f.filters.passed for f in p.formulas)
    assert p.rejected == []
    assert p.models[0].identifiability.verbal


def test_f02_objective_targets_margin():
    p = run(F.F02)
    assert p.models[0].objective == {"target": "margin", "direction": "max"}


def test_locale_control_cases():
    assert parse_number("5,846", "en")[0] == 5846
    assert parse_number("5,846", "ru")[0] == pytest.approx(5.846)
    assert parse_number("1,200", "en")[0] == 1200
    assert parse_number("1,200", "ru")[0] == pytest.approx(1.2)
    assert parse_number("5.846", "ru")[0] == 5846
    assert parse_number("5.846", "en")[0] == pytest.approx(5.846)
    value, alts = parse_number("1,200", "ambiguous")
    assert value is None and len(alts) == 2


def test_currency_qualifiers_are_preserved():
    p = run(F.F11)
    assert {"RUB", "USD"} <= {q.qualifiers.currency for q in p.quantities}
    assert any(g.gap_type.value == "unit" for g in p.gaps)


def test_causal_promotion_requires_basis():
    p = run("Затраты растут с ростом объёма. Выручка зависит от цены.")
    for r in p.relations:
        assert r.causal_class.value != "causal"
        assert r.sign_basis != "default"


def test_metamorphic_reorder_keeps_solution():
    sentences = F.F01.split(". ")
    p = run(". ".join(reversed(sentences)))
    assert p.models[0].values["t"] == pytest.approx(2)


def test_metamorphic_irrelevant_sentence_keeps_laws():
    base = run(F.F01)
    extra = run(F.F01 + " Погода была ясной.")
    assert len(base.formulas) == len(extra.formulas)
    assert extra.models[0].values["t"] == pytest.approx(2)


def test_metamorphic_units_keep_solution():
    p = run(F.F15[6])
    assert p.models[0].values["t"] == pytest.approx(2, rel=1e-3)


def test_metamorphic_rename_keeps_isomorphism():
    p = run(F.F15[9])
    values = p.models[0].values
    assert values["t"] == pytest.approx(2)
    assert values.get("p", values.get("x")) == pytest.approx(120)


def test_split_documents_keep_solution():
    a, b = F.F01.split(". ", 1)
    p = run(a + ".", b)
    assert p.models[0].values["t"] == pytest.approx(2)


def test_empty_and_noise_inputs_do_not_raise():
    for text in F.F17:
        p = run(text)
        assert p.quantities == [] and p.formulas == []
        assert any(g.gap_type.value == "definition" for g in p.gaps)


def test_report_contains_traceability_sections():
    text = markdown(run(F.F01).model_dump(mode="json"))
    for heading in ("## Model values", "## Formulas", "## Constraints", "## Gaps"):
        assert heading in text


def test_cli_end_to_end(tmp_path):
    src = tmp_path / "f01.txt"
    src.write_text(F.F01, encoding="utf-8")
    r = cli(tmp_path, "ingest", str(src), "--project", "demo")
    assert r.returncode == 0, r.stderr
    assert json.loads(r.stdout)["total"] == 1
    r = cli(tmp_path, "run", "--project", "demo", "--tier", "B", "--seed", "42")
    assert r.returncode == 0, r.stderr
    assert json.loads(r.stdout)["frontier"] == "L4"
    r = cli(tmp_path, "verify", "--project", "demo")
    assert r.returncode == 0, r.stderr
    assert json.loads(r.stdout)["ok"] is True
    r = cli(tmp_path, "report", "--project", "demo", "--format", "html")
    assert r.returncode == 0 and "<html" in r.stdout
    r = cli(tmp_path, "gaps", "--project", "demo")
    assert r.returncode == 0 and "gaps" in json.loads(r.stdout)


def test_cli_gates_accept_audit_lab(tmp_path):
    for args in (("gates", "--fast"), ("accept",), ("audit",), ("lab", "--config", "B")):
        r = cli(tmp_path, *args)
        assert r.returncode == 0, (args, r.stderr, r.stdout)


def test_cli_missing_project_returns_error(tmp_path):
    r = cli(tmp_path, "run", "--project", "missing")
    assert r.returncode == 1
    assert "E-UNREADABLE" in r.stderr or "E-REF" in r.stderr


def test_sqlite_and_memory_adapters_are_deterministic(tmp_path):
    from s2m_atlas.adapters.store_memory import MemoryStore
    from s2m_atlas.adapters.store_sqlite import SQLiteStore

    for store in (MemoryStore(), SQLiteStore(tmp_path / "store.db")):
        assert store.add_source("p", "abc", "t", "txt", "text") is True
        assert store.add_source("p", "abc", "t2", "txt", "text") is False
        assert store.sources("p")[0]["sha256"] == "abc"
        store.save_package("p", {"ok": True})
        assert store.load_package("p") == {"ok": True}
        if hasattr(store, "close"):
            store.close()


def test_replay_miss_is_an_error_not_a_call(tmp_path):
    from s2m_atlas.adapters.llm_replay import ReplayLLM

    llm = ReplayLLM(tmp_path / "cache.json")
    req = {"role": "extractor", "prompt_hash": "p", "model_id": "m", "model_version": "1"}
    with pytest.raises(S2MError) as exc:
        llm.complete(req)
    assert exc.value.code == "E-REPLAY-MISS"
    llm.record(req, {"items": []})
    assert llm.complete(req) == {"items": []}
    assert ReplayLLM(tmp_path / "cache.json").complete(req) == {"items": []}


def test_changeset_is_atomic_and_versioned():
    from s2m_atlas.core.changeset import ProjectState, apply_changeset
    from s2m_atlas.core.models import ChangeSet, Entity

    pid = project_id("changeset")
    state = ProjectState(project_id=str(pid))
    ent = Entity(id=uid(pid, "entity", "A"), project_id=pid, canonical_name="A")
    cs = ChangeSet(id=uid(pid, "changeset", "1"), project_id=pid, base_mir_version=0,
                   created_by="test", reason="add", additions=[ent])
    new = apply_changeset(state, cs)
    assert new.version == 1 and new.get(ent.id) is ent
    assert state.version == 0 and state.get(ent.id) is None
    stale = ChangeSet(id=uid(pid, "changeset", "2"), project_id=pid, base_mir_version=0,
                      created_by="test", reason="stale")
    with pytest.raises(S2MError) as exc:
        apply_changeset(new, stale)
    assert exc.value.code == "E-VERSION"


def test_range_names_two_readings():
    # v29.6 (242f2db) changed the contract: "от A до B" names both ends, and the
    # corpus labels them as two readings rather than one interval object. The
    # v26 expectation (value None, interval (5, 10)) described the old model and
    # had been failing since that commit.
    p = run("Мощность от 5 до 10 кВт.")
    power = [q for q in p.quantities if q.role == "power"]
    assert [q.value for q in power] == [5.0, 10.0]
    assert all(q.unit_norm == "kW" for q in power)
    assert all(q.interval is None for q in power)


def test_positive_and_negative_are_strict_bounds():
    p = run("Цена положительна. Температура отрицательна.")
    bounds = {(c.subject, c.op, c.bound) for c in p.constraints if c.kind == "bounded"}
    assert ("price", ">", 0.0) in bounds
    assert ("temperature", "<", 0.0) in bounds


def test_tier_a_downgrades_without_llm():
    p = analyze_texts("tier", [("A", "Цена 5 руб.")], tier="A")
    assert p.tier == "B"
    assert any(d.get("stage") == "TIER" and d.get("effective") == "B" for d in p.diagnostics)


def test_near_duplicates_share_independence_group():
    p = analyze_texts("dup", [("A", F.F01), ("B", F.F01), ("C", F.F01.replace("200", "201"))])
    assert len(p.sources) == 3
    assert len(p.fragments) == 1
    assert len({s.independence_group_id for s in p.sources}) == 1


def test_header_table_is_read_from_header_only():
    table = "path (km),speed (km/h),time (h)\n120,60,2\n80,40,2"
    p = analyze_texts("table", [("T", table)])
    roles = {(q.role, q.value) for q in p.quantities}
    assert ("path", 120.0) in roles and ("speed", 60.0) in roles and ("time", 2.0) in roles
    assert all(q.unit_known for q in p.quantities)

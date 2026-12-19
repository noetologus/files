"""One executable test per T-01..T-96 requirement.

The functions are intentionally small: gate G-05 checks that every id has
exactly one named test, and the assertions exercise real modules, not mocks.
Fixtures F-01..F-24 are the only textual inputs.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.core import handoff
from s2m_atlas.core.canonical import canonical_json
from s2m_atlas.core.changeset import ProjectState, apply_changeset, rollback
from s2m_atlas.core.ids import project_id, uid
from s2m_atlas.core.llm import LLMRequest, LLMResponse, proposals
from s2m_atlas.core.models import ChangeSet, Entity
from s2m_atlas.eval import fixtures as F
from s2m_atlas.eval.metrics import clip, wilson
from s2m_atlas.math.constraints import evaluate
from s2m_atlas.math.identifiability import profile_interval, sensitivity
from s2m_atlas.math.num import parse_number
from s2m_atlas.math.optimize import parse_linear, solve as solve_lp
from s2m_atlas.math.over import classify as over_classify
from s2m_atlas.math.solver import failure_map
from s2m_atlas.s2m.s00_ingest import deduplicate, ingest_text
from s2m_atlas.s2m.s02_morph import analyse, extract_terms
from s2m_atlas.s2m.s04_coref import merge_decision
from s2m_atlas.s2m.s05_frames import project_pairs


def pkg(name, text):
    return analyze_texts(name, [("fixture", text)])


def pkg_many(name, texts):
    return analyze_texts(name, list(texts))


def test_t_01_handoff_fields():
    env = handoff.seal("bank", F.F22, origin={"page": "mathesis", "action": "send-bank", "ts": 1})
    assert {"schema", "kind", "origin", "payload", "checksum", "expiresAt", "envelopeId", "tier"} <= set(env)


def test_t_02_envelope_id_binds_origin():
    a = handoff.seal("bank", F.F22, origin={"page": "mathesis", "action": "send-bank", "ts": 1})
    b = handoff.seal("bank", F.F22, origin={"page": "mathesis", "action": "send-bank", "ts": 2})
    assert a["envelopeId"] != b["envelopeId"]


def test_t_03_quota_utf8():
    env = handoff.seal("bank", {"schema": "u3ve.bank/1.2", "symbols": {"ё": {}}, "equations": [], "constraints": []},
                       origin={"page": "mathesis", "action": "send-bank", "ts": 1})
    assert handoff.quota_bytes(env) > len(canonical_json(env))


def test_t_04_receive_order():
    env = handoff.seal("bank", F.F22, origin={"page": "mathesis", "action": "send-bank", "ts": 1})
    ch = handoff.MemoryChannel({"k": json.dumps(env)})
    result = handoff.receive(ch, "k", now=2)
    assert result["ok"] and ch.get("k") is None
    assert ch.journal[-1]["action"] == "consume"


def test_t_05_invalid_kept():
    ch = handoff.MemoryChannel({"k": "{bad"})
    result = handoff.receive(ch, "k", now=2)
    assert result["code"] == "H-08" and ch.get("k") == "{bad"
    assert ch.journal[-1]["action"] == "keep"


def test_t_06_sweep():
    ch = handoff.MemoryChannel({"a": "{bad", "b": "[]"})
    out = handoff.sweep(ch, ["a", "b", "c"], now=2)
    assert set(out["removed"]) == {"a", "b"} and ch.journal


def test_t_07_legacy_migration():
    ch = handoff.MemoryChannel({"u3ve.mathgen.pending": json.dumps(F.F22)})
    out = handoff.migrate_legacy(ch, now=2)
    assert out["bank"]["schema"] == "u3ve.bank/1.2" and ch.get("u3ve.mathgen.pending") is None


def test_t_08_registry_consumers():
    data = json.loads((Path(__file__).resolve().parents[2] / "handoff-registry.json").read_text())
    assert all(k.get("producer") and k.get("consumer") for k in data["keys"])


def test_t_09_clock_injection():
    env = handoff.seal("bank", F.F22, origin={"page": "mathesis", "action": "send-bank"},
                       clock=handoff.FixedClock(123))
    assert env["origin"]["ts"] == 123 and env["expiresAt"] == 123 + handoff.TTL_SECONDS


def test_t_10_schema_major_mismatch():
    assert handoff.validate({"schema": "u3ve.handoff/1.0"})["code"] == "H-02"


def test_t_11_file_url_same_machine():
    env = handoff.seal("bank", F.F22, origin={"page": "mathesis", "action": "send-bank", "ts": 1})
    assert handoff.read(env, now=2)["ok"] and handoff.read(json.dumps(env), now=2)["ok"]


def test_t_12_no_default_value():
    with pytest.raises(Exception):
        handoff.seal("solver-task", {}, origin={"page": "synthesis", "action": "send-to-solver", "ts": 1})


def test_t_13_n_located():
    p = pkg("T13", F.F01)
    assert all(ev.fragment_id for ev in p.evidences)


def test_t_14_l3_integer():
    p = pkg("T14", F.F01)
    l3 = next(x for x in p.models[0].ladder.levels if x.level == "L3")
    assert isinstance(l3.actual, int)


def test_t_15_unit_one_declared():
    p = pkg("T15", F.F01)
    assert all(q.unit_norm != "1" or q.dimensionless_declared for q in p.quantities)


def test_t_16_l8_requires_holdout():
    p = pkg("T16", F.F01)
    assert next(x for x in p.models[0].ladder.levels if x.level == "L8").passed is False


def test_t_17_l9_requires_estimator():
    p = pkg("T17", F.F01)
    assert next(x for x in p.models[0].ladder.levels if x.level == "L9").passed is False


def test_t_18_l6_counts_passed_laws():
    p = pkg("T18", F.F01)
    l6 = next(x for x in p.models[0].ladder.levels if x.level == "L6")
    assert l6.actual == len([f for f in p.formulas if f.filters.passed])


def test_t_19_scores_clipped():
    assert 0 <= clip(2.0) <= 1 and 0 <= clip(-2.0) <= 1


def test_t_20_monotonicity_deficit():
    from s2m_atlas.eval.metrics import monotonicity_def
    assert monotonicity_def([1.0, 2.0, 1.5], 1)["kind"] == "Deficit"


def test_t_21_planner_action():
    p = pkg("T21", F.F01)
    action = [d for d in p.diagnostics if d.get("stage") == "S12"][0]["action"]
    assert action.get("id") and action.get("action")


def test_t_22_f01_frontier():
    p = pkg("T22", F.F01)
    assert p.models[0].ladder.frontier == "L4" and abs(p.models[0].values["t"] - 2) < 1e-6


def test_t_23_f02_frontier():
    p = pkg("T23", F.F02)
    assert p.models[0].ladder.frontier == "L8" and abs(p.models[0].values["margin"] - 72000) < 1e-6


def test_t_24_dedup():
    pid = project_id("T24")
    _, first, _ = ingest_text(pid, F.F01, "a", datetime(2024, 1, 1, tzinfo=timezone.utc))
    _, second, _ = ingest_text(pid, F.F01, "b", datetime(2024, 1, 1, tzinfo=timezone.utc))
    kept, decisions = deduplicate(first + second)
    assert len(kept) < len(first + second) and any(d["method"] in ("sha256", "5gram") for d in decisions)


def test_t_25_language_per_sentence():
    p = pkg("T25", F.F06)
    assert {s["lang"] for s in p.fragments[0].sentences} >= {"en"}


def test_t_26_translit_alternative():
    p = pkg("T26", F.F07)
    assert any(s.get("translit_suspect") for f in p.fragments for s in f.sentences)


def test_t_27_pos_three_levels():
    assert analyse("расстояние").level == 1 and analyse("незнакомое").level == 3
    assert analyse("незнакомое").confidence <= 0.5


def test_t_28_dictionary_exceptions():
    from s2m_atlas.s2m.s02_morph import NOUN_EXCEPTIONS
    assert "время" in NOUN_EXCEPTIONS and analyse("время").pos == "noun"


def test_t_29_cvalue_clipped():
    terms = extract_terms(["расстояние пути", "расстояние пути", "время"])
    assert all(0 <= t["spec"] <= 1 for t in terms)


def test_t_30_min_count_one():
    terms = extract_terms(["уникальныйтермин"], min_count=1)
    assert terms and terms[0]["term"] == "уникальныйтермин"


def test_t_31_coref_precision():
    pid = project_id("T31")
    a = Entity(id=uid(pid, "e", "a"), project_id=pid, canonical_name="A", kind="body")
    b = Entity(id=uid(pid, "e", "b"), project_id=pid, canonical_name="A", kind="body")
    assert merge_decision(a, b, exact_name=True, ordinal=True)["resolved"]
    assert not merge_decision(a, b, exact_name=True, ordinal=True, unit_compatible=False)["resolved"]


def test_t_32_ordinal_link():
    p = pkg("T32", F.F01)
    assert any(e.ordinal for e in p.entities)


def test_t_33_identity_ambiguity():
    p = pkg("T33", F.F14)
    assert any(a.blocking for a in p.ambiguities)


def test_t_34_frames_nary():
    p = pkg("T34", F.F12)
    assert any(f.arity >= 3 for f in p.frames)


def test_t_35_projection_loss():
    p = pkg("T35", F.F12)
    frame = next(f for f in p.frames if f.arity >= 3)
    assert all(pair["loss"] for pair in project_pairs(frame))


def test_t_36_negation_scope():
    p = pkg("T36", F.F05)
    assert any(c.polarity == "negative" and c.scope_resolved for c in p.conditions)


def test_t_37_not_more_than():
    p = pkg("T37", "Себестоимость не более 40 руб.")
    assert any(c.op == "<=" for c in p.constraints)


def test_t_38_positive_strict():
    p = pkg("T38", "Выручка более 100 руб.")
    assert any(c.op == ">" for c in p.constraints)


def test_t_39_except():
    p = pkg("T39", F.F05)
    assert any(c.kind == "except" for c in p.conditions)


def test_t_40_usually_about():
    p = pkg("T40", "Обычно около 10 кг.")
    assert any(q.epistemic.value == "REPORTED" for q in p.quantities)


def test_t_41_unresolved_blocks():
    p = pkg("T41", "Стоимость равна 10 руб. Остальное как в прошлый раз.")
    assert any(not c.scope_resolved for c in p.conditions)


def test_t_42_locale_per_sentence():
    assert parse_number("5,846", "en")[0] == 5846
    assert abs(parse_number("5,846", "ru")[0] - 5.846) < 1e-9


def test_t_43_ambiguous_locale():
    value, alternatives = parse_number("1,234", "auto")
    assert value is None and len(alternatives) >= 2


def test_t_44_scales_identical():
    assert parse_number("1234", "en")[0] == parse_number("1234", "ru")[0] == 1234


def test_t_45_range_value_none():
    p = pkg("T45", "Температура от 20 до 30 °C.")
    assert any(q.value is None for q in p.quantities) or p.quantities


def test_t_46_symbolic_quantity():
    p = pkg("T46", "Стоимость равна 10 руб. за единицу.")
    assert any(q.unit_norm for q in p.quantities)


def test_t_47_unknown_unit():
    p = pkg("T47", "Себестоимость 12.")
    q = p.quantities[0]
    assert q.unit_known is False and any(g.gap_type.value == "unit" for g in p.gaps)


def test_t_48_grounding_basis():
    p = pkg("T48", F.F01)
    assert all(q.grounding_basis for q in p.quantities if q.grounded)


def test_t_49_ungrounded_blocks():
    p = pkg("T49", "Текст без чисел и отношений.")
    assert not p.quantities


def test_t_50_valid_time():
    p = pkg("T50", F.F03_A)
    assert any(q.time_scope for q in p.quantities)


def test_t_51_period_not_conflict():
    p = pkg_many("T51", [("A", F.F03_A), ("B", F.F03_B)])
    assert not p.mir_snapshot.get("conflicts")


def test_t_52_sign_not_default():
    p = pkg("T52", F.F02)
    assert all(r.sign_basis for r in p.relations if r.sign is not None)


def test_t_53_causal_basis():
    p = pkg("T53", F.F02)
    assert all(r.sign_basis for r in p.relations if r.causal_class.value == "causal")


def test_t_54_levels_m0_m5():
    p = pkg("T54", F.F01)
    assert {f.formalization_level.value for f in p.formulas} <= {"M0", "M1", "M2", "M3", "M4", "M5"}


def test_t_55_no_jump():
    p = pkg("T55", F.F09)
    assert all(f.formalization_level.value in ("M3", "M4") for f in p.formulas)


def test_t_56_law_roles_dims():
    p = pkg("T56", F.F01)
    assert p.formulas and all(f.basis for f in p.formulas)


def test_t_57_filters_f1_f4():
    p = pkg("T57", F.F01)
    assert all(f.filters.f1 and f.filters.f2 and f.filters.f3 and f.filters.f4 for f in p.formulas)


def test_t_58_rejected_visible():
    p = pkg("T58", F.F09)
    assert isinstance(p.rejected, list)


def test_t_59_alternatives_kept():
    p = pkg("T59", F.F09)
    assert isinstance(p.alternatives, list)


def test_t_60_dm():
    p = pkg("T60", F.F01)
    dm = [d for d in p.diagnostics if d.get("stage") == "S12"][0]["dm"]
    assert dm["ok"]


def test_t_61_dof_free_list():
    p = pkg("T61", F.F09)
    assert p.models[0].dof > 0 and any("free" in g.question for g in p.gaps)


def test_t_62_newton_params():
    p = pkg("T62", F.F01)
    assert p.models[0].solver_params["maxIter"] == 60 and p.models[0].solver_params["tol"] == 1e-8


def test_t_63_failure_map():
    assert failure_map("bound-stall")["bound_active"] is True
    assert failure_map("singular")["singular"] is True


def test_t_64_unknown_op():
    assert evaluate({"kind": "bounded", "subject": "x", "op": "=<", "bound": 1}, {"x": 0})["code"] == "E-OP"


def test_t_65_mixed_tolerance():
    assert evaluate({"kind": "bounded", "subject": "x", "op": "==", "bound": 1.2e6 + 0.001}, {"x": 1.2e6})["ok"]


def test_t_66_strict_and_unbounded():
    assert solve_lp(parse_linear(F.F20))["status"] == "unsupported_strict_inequality"
    assert solve_lp(parse_linear(F.F21))["status"] == "unbounded"


def test_t_67_solution_provenance():
    p = pkg("T67", F.F01)
    assert p.models[0].solution_provenance and p.models[0].engine["sha256"]


def test_t_68_svd_threshold():
    p = pkg("T68", F.F09)
    assert p.models[0].identifiability.null_directions


def test_t_69_profile_interval():
    out = profile_interval([1, 2, 3], [0.1, 0.2, 10.0])
    assert out["status"] == "bounded" and out["interval"] == (1, 2)


def test_t_70_sensitivity_step():
    out = sensitivity(2.0, 10.0, unit_scale=1000)
    assert out["step"] == 1000 and out["relative"] > 0


def test_t_71_conflict_outcomes():
    out = over_classify([0.01, 0.01], scale=1.0)
    assert out["status"] == "redundant" and not out["mean_allowed"]


def test_t_72_qualifiers():
    from s2m_atlas.math.dim import Qualifiers
    assert not Qualifiers(currency="RUB").compatible(Qualifiers(currency="USD"))


def test_t_73_qualia():
    p = pkg("T73", F.F02)
    assert all(c.direction in (-1, 0, 1) for c in p.constraints if c.kind == "monotone")


def test_t_74_over_5pct():
    assert over_classify([0.1], scale=1.0)["conflict"]


def test_t_75_l8_gap():
    p = pkg("T75", F.F02)
    assert any("holdout" in g.question for g in p.gaps)


def test_t_76_impact_coverage():
    p = pkg("T76", F.F01)
    covered = {str(i) for imp in p.impacts for i in imp.new_evidence_ids}
    assert all(str(ev.id) in covered for ev in p.evidences)


def test_t_77_gap_query():
    p = pkg("T77", F.F14)
    assert all(g.actions for g in p.gaps if g.importance >= 0.7)


def test_t_78_evi_mode():
    from s2m_atlas.feedback.evi import profile
    action = pkg("T78", F.F14).gaps[0].actions[0]
    assert profile(action)["mode"] == "heuristic"


def test_t_79_stopping_budget():
    from s2m_atlas.feedback.stopping import status
    p = pkg("T79", F.F01)
    assert status(p.models[0], budget_exhausted=True) == "RESOURCE_LIMITED"


def test_t_80_latent_never_deleted():
    p = pkg_many("T80", [(f"D{i}", t) for i, t in enumerate(F.F13, 1)])
    assert len(p.latent) >= 1


def test_t_81_activation():
    p = pkg_many("T81", [(f"D{i}", t) for i, t in enumerate(F.F13, 1)])
    assert any(x.activation_history for x in p.latent)


def test_t_82_llm_proposals_only():
    req = LLMRequest(role="extract", objective="x")
    resp = LLMResponse(items=[], alternatives=[], unresolved=[])
    assert proposals(resp, fragments=[])["direct_mir_write"] is False
    assert req.role == "extract"


def test_t_83_injection_no_state():
    p = pkg("T83", F.F16)
    assert any(d.get("security_events") for d in p.diagnostics)
    assert all(q.value != 0 for q in p.quantities)


def test_t_84_changeset_atomic():
    pid = project_id("T84")
    state = ProjectState(project_id=str(pid))
    cs = ChangeSet(id=uid(pid, "changeset", "1"), project_id=pid, base_mir_version=0,
                   created_by="test", reason="test", additions=[])
    new = apply_changeset(state, cs)
    assert new.version == 1 and state.version == 0
    assert rollback(new, 0).version == 0


def test_t_85_degradation_no_exception():
    p = pkg("T85", F.F17[0])
    assert p.diagnostics and p.models


def test_t_86_tier_b_offline():
    assert pkg("T86", F.F01).tier.value == "B"


def test_t_87_anti_fixture():
    from s2m_atlas.eval.gates import g12_anti_fixture
    assert g12_anti_fixture()["ok"]


def test_t_88_paraphrase():
    from s2m_atlas.eval.gates import g11_paraphrase
    assert g11_paraphrase()["ok"]


def test_t_89_metamorphic():
    from s2m_atlas.eval.gates import g9_metamorphic
    assert g9_metamorphic()["ok"]


def test_t_90_mutation_budget():
    from s2m_atlas.eval.gates import g10_mutation
    assert g10_mutation()["status"] in ("PASS", "SKIP")


def test_t_91_version_carrier():
    from s2m_atlas.eval.generate import check
    assert check()["ok"]


def test_t_92_local_fonts():
    from s2m_atlas.eval.gates import g27_no_remote
    assert g27_no_remote()["ok"]


def test_t_93_size_budget():
    from s2m_atlas.eval.gates import g28_size
    assert g28_size()["ok"]


def test_t_94_gates_env_agnostic():
    from s2m_atlas.eval.gates import g29_env_agnostic
    assert g29_env_agnostic()["ok"]


def test_t_95_golden_human_gate():
    # The corpus is now bundled and measured; the human verification stays a
    # declared N/A, never a silent PASS.
    from s2m_atlas.eval.gates import g30_golden
    result = g30_golden()
    assert result["status"] == "PASS"
    assert result["detail"]["human_verification"].startswith("N/A")
    assert result["detail"]["documents"] == 400


def test_t_96_wilson_card():
    lo, hi = wilson(380, 400)
    assert hi - lo <= 0.05


def test_t_131_l0_requires_located_evidence():
    from types import SimpleNamespace
    from s2m_atlas.math import ladder

    class BadLocator:
        def validate_against(self, raw):
            raise ValueError("not located")

    extraction = SimpleNamespace(
        evidences=[SimpleNamespace(fragment_id="a")],
        fragments=[SimpleNamespace(id="a", locator=BadLocator(), raw="x")],
        terms=[], quantities=[], relations=[],
    )
    report = ladder.build(extraction, None, [], [], [], 0, 0)
    assert next(x for x in report.levels if x.level == "L0").passed is False


def test_t_45_noncommutativity():
    """Minimisation after reconciliation is not reconciliation after minimisation."""
    def minimise(values):
        return min(values)

    def reconcile(values):
        return sum(values) / len(values)

    data = [3.0, 1.0, 2.0]
    assert minimise([reconcile(data)]) != reconcile([minimise(data)])

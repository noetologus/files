"""Reports stay stable, and a research cycle applies evidence atomically."""
from __future__ import annotations

import json

from s2m_atlas.app.report import html_report, json_report, markdown
from s2m_atlas.feedback import rim


def _pkg() -> dict:
    return {
        "tier": "A",
        "manifest": {"seed": "s-1", "version": "28.3.0"},
        "sources": [{"id": "s"}],
        "fragments": [{"id": "f"}],
        "evidences": [{"id": "e"}],
        "quantities": [{"id": "q", "value": 120.0, "unit": "kg"}],
        "models": [{"ladder": {"frontier": "L8", "index": 0.71}, "values": {"x": 120.0}}],
        "formulas": [{"lhs": "t", "rhs": "d / v", "law_type": "definition",
                      "filters": {"passed": True}}],
        "constraints": [{"kind": "range", "subject": "x", "op": "<=", "bound": 10.0, "unit": "m"}],
        "gaps": [{"gap_type": "missing-unit", "question": "which unit?",
                  "actions": [{"query": "unit of x", "cost": 1}]}],
    }


def test_markdown_lists_values_formulas_constraints_and_gaps():
    text = markdown(_pkg())
    assert "| x | 120.0 |" in text
    assert "`t = d / v` — definition / pass" in text
    assert "range: `x` <= 10.0 m" in text
    assert "**missing-unit** — which unit?" in text
    assert "  - query: unit of x (cost 1)" in text


def test_markdown_marks_an_empty_package_honestly():
    text = markdown({"models": [{}]})
    assert "_No solved values._" in text
    assert "_No formulas._" in text
    assert "_No constraints._" in text
    assert "_No gaps._" in text


def test_html_escapes_and_json_is_sorted():
    pkg = _pkg()
    pkg["models"][0]["values"] = {"<script>": 1}
    assert "&lt;script&gt;" in html_report(pkg)
    assert "<script>" not in html_report(pkg)
    assert json.loads(json_report(pkg)) == pkg
    assert json_report({"b": 1, "a": 2}).index('"a"') < json_report({"b": 1, "a": 2}).index('"b"')


def test_rim_cycle_promotes_a_measured_value():
    trace = rim.run_cycle()
    assert trace["ok"] is True
    assert trace["impact"]["class"] == "PARAM_UPDATE"
    assert trace["model_after"]["version"] == trace["model_before"]["version"] + 1
    assert trace["model_after"]["parameters"]["load_factor"]["value"] == 0.82
    assert trace["affected_nodes"] == ["parameter:load_factor", "equation:eq-throughput"]
    assert trace["run_id"] and len(trace["run_id"]) == 16


def test_rim_unknown_parameter_goes_to_the_latent_queue():
    model = rim.initial_model()
    revised, impact = rim.apply_evidence(model, {"parameter": "no-such", "value": 1.0, "id": "ev"})
    assert impact["class"] == "NO_MATERIAL_IMPACT"
    assert revised["version"] == model["version"]
    assert revised["latent_evidence"][0]["id"] == "ev"
    assert revised["parameters"] == model["parameters"]


def test_rim_identical_value_does_not_bump_the_version():
    model = rim.initial_model()
    model["parameters"]["load_factor"]["value"] = 0.9
    revised, impact = rim.apply_evidence(
        model, {"parameter": "load_factor", "value": 0.9, "id": "ev"})
    assert impact["class"] == "NO_MATERIAL_IMPACT"
    assert "latent_evidence" in revised


def test_transactional_update_rolls_back_on_failure():
    model = rim.initial_model()
    snapshot = json.dumps(model, sort_keys=True)

    def boom(target):
        target["version"] = 99
        raise RuntimeError("failed halfway")

    result = rim.transactional_update(model, boom)
    assert result == {"ok": False, "model": model, "rolled_back": True}
    assert json.dumps(model, sort_keys=True) == snapshot

    ok = rim.transactional_update(model, lambda target: target.update({"version": 5}))
    assert ok["ok"] is True and ok["model"]["version"] == 5 and ok["rolled_back"] is False

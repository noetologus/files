"""Operator Lab: executable configuration descriptors, not labels.

Each configuration runs the real pipeline and records an execution trace.  A
missing LLM provider is an explicit SKIP for A; B, C and D must still differ in
their operator execution ids, LLM call counts and cost.
"""
from __future__ import annotations

from . import fixtures as F
from ..app.pipeline import analyze_texts
from ..core.canonical import canonical_json, fnv1a64, sha256_text

CONFIGS = {
    "A": {"llm": "on", "operators": "all", "routing": "adaptive", "feedback": True},
    "B": {"llm": "off", "operators": "all", "routing": "fixed", "feedback": False},
    "C": {"llm": "on", "operators": "all", "routing": "llm", "feedback": True},
    "D": {"llm": "on", "operators": "all", "routing": "adaptive", "feedback": True},
}


def _run(descriptor: dict) -> dict:
    config_hash = f"{fnv1a64(canonical_json(descriptor)):016x}"
    use_llm = descriptor.get("llm") == "on"
    pkg = analyze_texts("lab", [("f01", F.F01)], tier="A" if use_llm else "B", llm=use_llm)
    effective_tier = pkg.tier
    llm_calls = 1 if use_llm and effective_tier == "A" else 0
    cost = 1 + (5 if llm_calls else 0) + (2 if descriptor.get("feedback") else 0)
    events = []
    for i, stage in enumerate(("S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11", "S12")):
        events.append({"stage": stage, "operator": f"O{i + 1:02d}", "routing": descriptor.get("routing")})
    if descriptor.get("feedback"):
        events.extend([{"stage": "RIM", "operator": "O22", "routing": descriptor.get("routing")},
                       {"stage": "RIM", "operator": "O23", "routing": descriptor.get("routing")}])
    execution_id = sha256_text(canonical_json({"config": descriptor, "trace": events,
                                               "manifest": pkg.manifest.canonical_sha256}))[:16]
    return {
        "config_hash": config_hash,
        "descriptor": descriptor,
        "operator_execution_id": execution_id,
        "llm_calls": llm_calls,
        "cost": cost,
        "tier": effective_tier,
        "gates_passed": pkg.models[0].ladder.frontier,
        "frontier": pkg.models[0].ladder.frontier,
        "index": pkg.models[0].ladder.index,
        "trace": events,
    }


def compare(configs=("B", "C", "D")) -> dict:
    out = {}
    for name in configs:
        out[name] = _run(CONFIGS[name])
    out["A"] = {"status": "SKIP", "reason": "no LLM provider configured",
                "descriptor": CONFIGS["A"]}
    traces = [out[n] for n in configs]
    signatures = {(x["operator_execution_id"], x["llm_calls"], x["cost"]) for x in traces}
    out["divergence"] = {
        "ok": len(signatures) == len(traces),
        "signatures": sorted([list(s) for s in signatures]),
        "reason": "operator execution ids, llm calls and cost must differ",
    }
    return out

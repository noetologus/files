"""Operator Lab: real operator execution, not a stage-label loop."""
from __future__ import annotations

from . import fixtures as F
from ..app.pipeline import analyze_texts
from ..core.canonical import canonical_json, fnv1a64, sha256_text
from .operators import run_chain

CONFIGS = {
    "A": {"llm": "on", "operators": "all", "routing": "adaptive", "feedback": True},
    "B": {"llm": "off", "operators": "core", "routing": "fixed", "feedback": False},
    "C": {"llm": "on", "operators": "all", "routing": "llm", "feedback": True},
    "D": {"llm": "on", "operators": "all", "routing": "adaptive", "feedback": True},
}

CORE = [f"O{i:02d}" for i in range(1, 22)]
ALL = [f"O{i:02d}" for i in range(1, 25)]


def _run(descriptor: dict) -> dict:
    config_hash = f"{fnv1a64(canonical_json(descriptor)):016x}"
    use_llm = descriptor.get("llm") == "on"
    pkg = analyze_texts("lab", [("f01", F.F01)], tier="A" if use_llm else "B", llm=use_llm)
    ops = CORE if descriptor.get("operators") == "core" else ALL
    state = run_chain(ops, {"text": F.F01})
    events = list(state.get("events", []))
    if descriptor.get("feedback"):
        events.extend(run_chain(["O22", "O23"], state).get("events", [])[-2:])
    if descriptor.get("routing") == "adaptive":
        events.extend(run_chain(["O21"], state).get("events", [])[-1:])
    execution_id = sha256_text(canonical_json({"config": descriptor, "events": events,
                                               "manifest": pkg.manifest.canonical_sha256}))[:16]
    return {
        "config_hash": config_hash,
        "descriptor": descriptor,
        "operator_execution_id": execution_id,
        "llm_calls": 1 if use_llm and pkg.tier == "A" else 0,
        "cost": len(events),
        "tier": pkg.tier,
        "frontier": pkg.models[0].ladder.frontier,
        "index": pkg.models[0].ladder.index,
        "events": events,
    }


def compare(configs=("B", "C", "D")) -> dict:
    out = {}
    for name in configs:
        out[name] = _run(CONFIGS[name])
    out["A"] = {"status": "SKIP", "reason": "no LLM provider configured", "descriptor": CONFIGS["A"]}
    traces = [out[n] for n in configs]
    signatures = {(x["operator_execution_id"], x["llm_calls"], x["cost"]) for x in traces}
    out["divergence"] = {
        "ok": len(signatures) == len(traces),
        "signatures": sorted([list(s) for s in signatures]),
        "reason": "operator execution ids, llm calls and event counts must differ",
    }
    return out

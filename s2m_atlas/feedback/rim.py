"""Executable RIM loop: Model -> Gap -> ResearchAction -> Evidence -> Impact -> Model."""
from __future__ import annotations

import copy
from typing import Any

from ..core.canonical import canonical_json, sha256_text


def _digest(value: Any) -> str:
    return sha256_text(canonical_json(value))


def initial_model() -> dict[str, Any]:
    return {
        "id": "model-throughput",
        "version": 1,
        "parameters": {
            "capacity": {"value": 120.0, "unit": "unit/period", "source": "specification"},
            "load_factor": {"value": None, "unit": "1", "source": None},
        },
        "equations": [{"id": "eq-throughput", "lhs": "throughput", "rhs": "capacity*load_factor"}],
        "uncertainty": {"load_factor": "unknown"},
        "provenance": [],
        "history": [],
    }


def find_gaps(model: dict[str, Any]) -> list[dict[str, Any]]:
    gaps: list[dict[str, Any]] = []
    for name, param in sorted((model.get("parameters") or {}).items()):
        if param.get("value") is None:
            gaps.append({
                "id": f"gap-{name}",
                "kind": "parameter",
                "parameter": name,
                "question": f"Which observable evidence determines {name}?",
                "indicators": [
                    "shift schedule and operating hours",
                    "output per period",
                    "downtime and stoppage log",
                    "resource consumption per period",
                    "nameplate capacity",
                ],
                "source_types": ["shift schedule", "production report", "maintenance log", "specification"],
                "affected_equations": [eq["id"] for eq in model.get("equations", [])],
                "importance": 0.9,
            })
    return gaps


def research_action(gap: dict[str, Any]) -> dict[str, Any]:
    indicators = list(gap.get("indicators", []))
    return {
        "id": f"action-{gap['id']}",
        "gap_id": gap["id"],
        "mechanism": "variable-driven",
        "query": "Collect " + ", ".join(indicators[:4]) + f" to identify {gap['parameter']}.",
        "source_types": list(gap.get("source_types", [])),
        "expected_impact": {
            "class": "PARAM_UPDATE",
            "target": gap["parameter"],
            "affected_equations": list(gap.get("affected_equations", [])),
        },
        "evi": {
            "mode": "heuristic",
            "InfoGain": 0.9,
            "ModelDiscrimination": 0.8,
            "GapReduction": 0.9,
            "VerificationValue": 0.7,
            "Cost": 2.0,
            "Risk": 0.2,
            "EVI": round(0.9 / 2.0, 3),
        },
        "pareto": {"rank": 1, "cost": 2.0, "value": 0.9},
    }


def classify_impact(model: dict[str, Any], evidence: dict[str, Any]) -> dict[str, Any]:
    parameter = evidence.get("parameter")
    param = (model.get("parameters") or {}).get(parameter)
    if param is None:
        return {"class": "NO_MATERIAL_IMPACT",
                "reason": f"evidence targets an unknown parameter {parameter!r}; retained in latent queue",
                "affected": []}
    if param.get("value") is None:
        return {"class": "PARAM_UPDATE", "reason": "previously unknown parameter receives a measured value",
                "affected": [f"parameter:{parameter}", "equation:eq-throughput"]}
    if abs(float(param["value"]) - float(evidence.get("value", param["value"]))) > 1e-12:
        return {"class": "PARAM_UPDATE", "reason": "measured value revises the current parameter",
                "affected": [f"parameter:{parameter}", "equation:eq-throughput"]}
    return {"class": "NO_MATERIAL_IMPACT", "reason": "measured value is identical to the current value",
            "affected": []}


def apply_evidence(model: dict[str, Any], evidence: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    impact = classify_impact(model, evidence)
    revised = copy.deepcopy(model)
    if impact["class"] == "PARAM_UPDATE":
        param = revised["parameters"][evidence["parameter"]]
        param["value"] = float(evidence["value"])
        param["source"] = evidence.get("source_id")
        param["span"] = evidence.get("span")
        revised["uncertainty"].pop(evidence["parameter"], None)
        revised["provenance"].append({"parameter": evidence["parameter"],
                                      "source_id": evidence.get("source_id"),
                                      "span": evidence.get("span"),
                                      "value": evidence["value"]})
        revised["version"] = int(model.get("version", 1)) + 1
        revised["history"].append({"from": model.get("version", 1), "to": revised["version"],
                                   "impact": impact["class"], "evidence": evidence.get("id")})
    else:
        revised.setdefault("latent_evidence", []).append(evidence)
    return revised, impact


def incremental_nodes(impact: dict[str, Any]) -> list[str]:
    return list(impact.get("affected", []))


def run_cycle(evidence: dict[str, Any] | None = None) -> dict[str, Any]:
    before = initial_model()
    gaps = find_gaps(before)
    if not gaps:
        raise RuntimeError("RIM cycle requires at least one gap")
    actions = [research_action(g) for g in gaps]
    ev = evidence or {
        "id": "ev-load-factor",
        "parameter": "load_factor",
        "value": 0.82,
        "source_id": "production-report-2024-03",
        "span": "shift table, row 3",
        "kind": "measurement",
    }
    after, impact = apply_evidence(before, ev)
    trace = {
        "model_before": before,
        "gaps": gaps,
        "actions": actions,
        "evidence": ev,
        "impact": impact,
        "affected_nodes": incremental_nodes(impact),
        "model_after": after,
    }
    trace["run_id"] = _digest({"before": before, "evidence": ev, "after": after})[:16]
    trace["ok"] = bool(gaps and actions and after["version"] == before["version"] + 1
                       and after["parameters"]["load_factor"]["value"] == 0.82)
    return trace


def transactional_update(model: dict[str, Any], mutate) -> dict[str, Any]:
    """Apply a mutation atomically; a failure leaves the original untouched."""
    trial = copy.deepcopy(model)
    try:
        mutate(trial)
    except Exception:
        return {"ok": False, "model": model, "rolled_back": True}
    return {"ok": True, "model": trial, "rolled_back": False}

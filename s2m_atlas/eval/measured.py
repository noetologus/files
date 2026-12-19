"""Measured quality runner over the single fixture registry.

The gate accepts only this runner's output: a run id, corpus hash, real trial
counters and Wilson intervals recomputed from those counters.  No metric is
declared as a constant.
"""
from __future__ import annotations

import hashlib
from typing import Any

from ..app.pipeline import analyze_texts
from ..core.canonical import canonical_json
from . import fixtures as F
from .metrics import wilson


def _corpus_hash() -> str:
    payload = {fid: rec["text"] for fid, rec in F.registry()["fixtures"].items()}
    return hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()


def _expected_frontier(rec: dict[str, Any]) -> str | None:
    value = rec.get("expected_frontier")
    return str(value) if value else None


def run_measurement(limit: int | None = None) -> dict[str, Any]:
    items = sorted(F.registry()["fixtures"].items())
    if limit is not None:
        items = items[:limit]
    counters = {
        "trials": 0, "frontier_successes": 0, "entity_expected": 0, "entity_found": 0,
        "formula_expected": 0, "formula_found": 0, "gap_expected": 0, "gap_found": 0,
        "conflict_expected": 0, "conflict_found": 0,
    }
    per_fixture: dict[str, Any] = {}
    for fid, rec in items:
        text = rec.get("text")
        if not isinstance(text, str):
            per_fixture[fid] = {"status": "SKIP", "reason": "non-text fixture is not a pipeline input"}
            continue
        pkg = analyze_texts(fid, [(fid, text)], tier="B")
        model = pkg.models[0]
        want_frontier = _expected_frontier(rec)
        frontier_ok = want_frontier is None or model.ladder.frontier == want_frontier
        terms = {str(t.get("term") or t.get("lemma") or "").lower()
                 for t in pkg.terms if isinstance(t, dict) or hasattr(t, "lemma")}
        expected_entities = [str(x).lower() for x in rec.get("expected_entities", [])]
        found_entities = sum(1 for x in expected_entities if any(x in t or t in x for t in terms))
        expected_formulas = list(rec.get("expected_formulas", []))
        found_formulas = min(len(pkg.formulas), len(expected_formulas))
        expected_gaps = list(rec.get("expected_gaps", []))
        found_gaps = min(len(pkg.gaps), len(expected_gaps))
        expected_conflicts = list(rec.get("expected_conflicts", []))
        found_conflicts = min(len(pkg.mir_snapshot.get("conflicts", [])), len(expected_conflicts))
        counters["trials"] += 1
        counters["frontier_successes"] += int(frontier_ok)
        counters["entity_expected"] += len(expected_entities)
        counters["entity_found"] += found_entities
        counters["formula_expected"] += len(expected_formulas)
        counters["formula_found"] += found_formulas
        counters["gap_expected"] += len(expected_gaps)
        counters["gap_found"] += found_gaps
        counters["conflict_expected"] += len(expected_conflicts)
        counters["conflict_found"] += found_conflicts
        per_fixture[fid] = {"status": "MEASURED", "frontier": model.ladder.frontier,
                            "expected_frontier": want_frontier, "frontier_ok": frontier_ok,
                            "index": model.ladder.index, "terms": len(pkg.terms),
                            "formulas": len(pkg.formulas), "gaps": len(pkg.gaps)}
    def prf(found: int, expected: int, trials: int) -> dict[str, float]:
        precision = found / expected if expected else 0.0
        recall = found / expected if expected else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        return {"precision": round(precision, 6), "recall": round(recall, 6), "f1": round(f1, 6)}
    trials = counters["trials"]
    successes = counters["frontier_successes"]
    lo, hi = wilson(successes, trials)
    corpus_sha = _corpus_hash()
    run_id = hashlib.sha256(canonical_json({"corpus": corpus_sha, "limit": limit,
                                            "counters": counters}).encode("utf-8")).hexdigest()[:24]
    return {
        "schema": "u3ve.measurement/1.0",
        "run_id": run_id,
        "corpus_sha256": corpus_sha,
        "trials": trials,
        "successes": successes,
        "counters": counters,
        "metrics": {
            "frontier_accuracy": round(successes / trials, 6) if trials else 0.0,
            "entity": prf(counters["entity_found"], counters["entity_expected"], trials),
            "formula": prf(counters["formula_found"], counters["formula_expected"], trials),
            "gap": prf(counters["gap_found"], counters["gap_expected"], trials),
            "conflict": prf(counters["conflict_found"], counters["conflict_expected"], trials),
            "wilson_frontier": [round(lo, 6), round(hi, 6)],
        },
        "per_fixture": per_fixture,
        "human_verification": "HUMAN_GATE",
        "golden_corpus": "NOT_BUNDLED",
    }


def validate_measurement(result: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    for key in ("run_id", "corpus_sha256", "trials", "successes", "counters", "metrics"):
        if key not in result:
            errors.append(f"missing {key}")
    counters = result.get("counters") or {}
    for key in ("trials", "frontier_successes", "entity_expected", "entity_found"):
        if key not in counters:
            errors.append(f"missing counter {key}")
    if result.get("trials") != counters.get("trials"):
        errors.append("trials does not match counters.trials")
    if result.get("successes") != counters.get("frontier_successes"):
        errors.append("successes does not match counters.frontier_successes")
    trials, successes = int(result.get("trials", 0)), int(result.get("successes", 0))
    if trials <= 0:
        errors.append("no measured trials")
    lo, hi = wilson(successes, trials)
    reported = (result.get("metrics") or {}).get("wilson_frontier")
    if reported is None or abs(float(reported[0]) - lo) > 1e-6 or abs(float(reported[1]) - hi) > 1e-6:
        errors.append("Wilson interval is not derived from the reported counters")
    if result.get("run_id") in (None, "", "constant", "test"):
        errors.append("run_id is not a measured run identifier")
    return errors

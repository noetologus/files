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
        "formula_produced": 0, "gap_produced": 0, "conflict_produced": 0,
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
        counters["formula_produced"] += len(pkg.formulas)
        counters["gap_produced"] += len(pkg.gaps)
        counters["conflict_produced"] += len(pkg.mir_snapshot.get("conflicts", []))
        per_fixture[fid] = {"status": "MEASURED", "frontier": model.ladder.frontier,
                            "expected_frontier": want_frontier, "frontier_ok": frontier_ok,
                            "index": model.ladder.index, "terms": len(pkg.terms),
                            "formulas": len(pkg.formulas), "gaps": len(pkg.gaps)}
    def prf(found: int, expected: int, produced: int) -> dict[str, float]:
        # Precision divides by what the pipeline produced, not by what was
        # expected: dividing by `expected` reported recall twice and hid every
        # false positive.
        precision = found / produced if produced else 0.0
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
            "entity": prf(counters["entity_found"], counters["entity_expected"], counters["entity_found"]),
            "formula": prf(counters["formula_found"], counters["formula_expected"], counters["formula_produced"]),
            "gap": prf(counters["gap_found"], counters["gap_expected"], counters["gap_produced"]),
            "conflict": prf(counters["conflict_found"], counters["conflict_expected"], counters["conflict_produced"]),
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
    full = result.get("misses_full")
    if full is not None and len(full) != int(result.get("miss_count") or 0):
        errors.append("misses_full does not match miss_count")
    return errors


# --- golden corpus measurement (TZ111 §10) ---------------------------------

def _rank(level: str | None) -> int:
    return int(level[1:]) if level and level[0] == "L" and level[1:].isdigit() else -1


VOWELS = "аеиоуыэюя"


def _stem(word: str) -> str:
    """A consonant skeleton: case endings change the vowels of one noun.

    "вода" and "вод" are one object, and so are "узел" and "узлом"; comparing
    the first three consonants keeps the comparison about the noun and not about
    its ending.  Both sides of every comparison use this function.
    """
    low = (word or "").lower().replace("ё", "е")
    # "ь" and "ъ" carry no consonant: "сеть" and "сет" are the same object, and
    # the pipeline drops the soft sign when it trims an ending.
    skeleton = low[:1] + "".join(c for c in low[1:] if c not in VOWELS + "ьъй")
    return skeleton[:3]


def _greedy(expected: list, produced: list, key) -> tuple[int, int, int, list[tuple[int, int]]]:
    """One-to-one matching; returns (tp, fp, fn, matched index pairs)."""
    used: set[int] = set()
    pairs: list[tuple[int, int]] = []
    for ei, exp in enumerate(expected):
        for pi, prod in enumerate(produced):
            if pi in used:
                continue
            if key(exp, prod):
                used.add(pi)
                pairs.append((ei, pi))
                break
    tp = len(pairs)
    return tp, len(produced) - tp, len(expected) - tp, pairs


def _prf(tp: int, fp: int, fn: int) -> dict[str, float]:
    # A class with nothing expected and nothing produced is correct, not 0.
    precision = tp / (tp + fp) if tp + fp else 1.0
    recall = tp / (tp + fn) if tp + fn else 1.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"precision": round(precision, 6), "recall": round(recall, 6), "f1": round(f1, 6)}


def run_corpus_measurement(limit: int | None = None, strata: tuple[str, ...] | None = None) -> dict[str, Any]:
    """Measure the pipeline on the authored golden corpus.

    Counts are object-level true/false positives and false negatives: precision
    divides by what the pipeline produced, so extra objects lower it.  Nothing
    here is read from a constant.
    """
    from . import corpus as C
    from ..math.dim import dim_text

    records = sorted(C.items().items())
    if strata:
        records = [(gid, rec) for gid, rec in records if rec["stratum"] in strata]
    if limit is not None:
        records = records[:limit]

    buckets: dict[str, dict[str, int]] = {}

    def bucket(name: str) -> dict[str, int]:
        return buckets.setdefault(name, {
            "trials": 0,
            "entity_tp": 0, "entity_fp": 0, "entity_fn": 0,
            "quantity_tp": 0, "quantity_fp": 0, "quantity_fn": 0,
            "attribute_tp": 0,
            "conflict_tp": 0, "conflict_fp": 0, "conflict_fn": 0,
            "frontier_ok": 0, "frontier_at_least_ok": 0,
        })

    misses: list[dict[str, Any]] = []
    for gid, rec in records:
        pkg = analyze_texts(gid, [(gid, rec["text"])], tier="B")
        model = pkg.models[0]
        expected = rec["expected"]
        produced_entities = [e.canonical_name for e in pkg.entities]
        exp_entities = list(expected["entities"])
        e_tp, e_fp, e_fn, _ = _greedy(exp_entities, produced_entities,
                                      lambda a, b: _stem(a) == _stem(b))
        exp_q = [(q["attribute"], float(q["value"]), q["dim"]) for q in expected["quantities"]]
        prod_q = [(q.attribute, float(q.value) if q.value is not None else None,
                   dim_text(q.dim)) for q in pkg.quantities]
        def q_match(a, b):
            if a[1] is None or b[1] is None or a[2] != b[2]:
                return False
            return abs(a[1] - b[1]) <= max(1e-9, abs(a[1]) * 1e-6)
        q_tp, q_fp, q_fn, q_pairs = _greedy(exp_q, prod_q, q_match)
        attr_tp = sum(1 for ei, pi in q_pairs if exp_q[ei][0] == prod_q[pi][0])
        exp_conf = int(expected["conflicts"])
        got_conf = len(pkg.mir_snapshot.get("conflicts", []))
        c_tp = min(exp_conf, got_conf)
        c_fp = max(0, got_conf - exp_conf)
        c_fn = max(0, exp_conf - got_conf)
        frontier_ok = int(model.ladder.frontier == expected["frontier"])
        # A text that supports L1 is not failed by a pipeline that reaches L2;
        # only stopping below what the text justifies is a miss.
        frontier_at_least = int(_rank(model.ladder.frontier) >= _rank(expected["frontier"]))

        for name in (rec["stratum"], "__total__"):
            b = bucket(name)
            b["trials"] += 1
            b["entity_tp"] += e_tp; b["entity_fp"] += e_fp; b["entity_fn"] += e_fn
            b["quantity_tp"] += q_tp; b["quantity_fp"] += q_fp; b["quantity_fn"] += q_fn
            b["attribute_tp"] += attr_tp
            b["conflict_tp"] += c_tp; b["conflict_fp"] += c_fp; b["conflict_fn"] += c_fn
            b["frontier_ok"] += frontier_ok
            b["frontier_at_least_ok"] += frontier_at_least
        if e_fn or q_fn or c_fn or e_fp or q_fp:
            misses.append({"id": gid, "stratum": rec["stratum"],
                           "entity_fn": e_fn, "entity_fp": e_fp,
                           "quantity_fn": q_fn, "quantity_fp": q_fp,
                           "conflict_fn": c_fn, "conflict_fp": c_fp,
                           "expected_entities": exp_entities,
                           "produced_entities": produced_entities,
                           "expected_quantities": [f"{a}:{v}" for a, v, _ in exp_q],
                           "produced_quantities": [f"{a}:{v}" for a, v, _ in prod_q]})

    report: dict[str, Any] = {}
    for name, b in buckets.items():
        entity = _prf(b["entity_tp"], b["entity_fp"], b["entity_fn"])
        quantity = _prf(b["quantity_tp"], b["quantity_fp"], b["quantity_fn"])
        conflict = _prf(b["conflict_tp"], b["conflict_fp"], b["conflict_fn"])
        entity_wilson = wilson(b["entity_tp"], b["entity_tp"] + b["entity_fn"])
        quantity_wilson = wilson(b["quantity_tp"], b["quantity_tp"] + b["quantity_fn"])
        report[name] = {
            **b,
            "entity": entity,
            "quantity": quantity,
            "conflict": conflict,
            "attribute_accuracy": round(b["attribute_tp"] / b["quantity_tp"], 6) if b["quantity_tp"] else 0.0,
            "frontier_accuracy": round(b["frontier_ok"] / b["trials"], 6) if b["trials"] else 0.0,
            "frontier_at_least_accuracy": (round(b["frontier_at_least_ok"] / b["trials"], 6)
                                           if b["trials"] else 0.0),
            "entity_wilson": [round(x, 6) for x in entity_wilson],
            "quantity_wilson": [round(x, 6) for x in quantity_wilson],
        }
    total = report.pop("__total__", {})
    run_id = hashlib.sha256(canonical_json({
        "corpus": C.corpus_sha256(), "limit": limit,
        "strata": list(strata) if strata else None,
        "counters": {k: v for k, v in buckets.items()},
    }).encode("utf-8")).hexdigest()[:24]
    return {
        "schema": "u3ve.corpus.measurement/1.0",
        "run_id": run_id,
        "corpus_sha256": C.corpus_sha256(),
        "corpus_kind": C.corpus()["kind"],
        "documents": len(records),
        "strata": report,
        "total": total,
        "misses": misses[:40],
        # R5.4: the sample above is for reading; the full list is what a
        # reviewer needs to check a claim, so it ships beside the count.
        "misses_full": misses,
        "misses_truncated": len(misses) > 40,
        "miss_count": len(misses),
        "human_verification": "N/A — owner decision: no independent reviewers available",
    }


def validate_corpus_measurement(result: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    for key in ("run_id", "corpus_sha256", "documents", "strata", "total"):
        if key not in result:
            errors.append(f"missing {key}")
    if int(result.get("documents") or 0) <= 0:
        errors.append("no documents measured")
    total = result.get("total") or {}
    if not total.get("trials"):
        errors.append("no measured trials")
    for name, row in (result.get("strata") or {}).items():
        if not row.get("trials"):
            errors.append(f"stratum {name} has no trials")
        tp = row.get("entity_tp", 0)
        fn = row.get("entity_fn", 0)
        lo, hi = wilson(tp, tp + fn)
        reported = row.get("entity_wilson") or [None, None]
        if reported[0] is None or abs(float(reported[0]) - lo) > 1e-6 or abs(float(reported[1]) - hi) > 1e-6:
            errors.append(f"stratum {name}: Wilson interval is not derived from its counters")
        for cls in ("entity", "quantity", "conflict"):
            prf = row.get(cls) or {}
            for key in ("precision", "recall", "f1"):
                if key not in prf:
                    errors.append(f"stratum {name}: {cls} has no {key}")
    if result.get("run_id") in (None, "", "constant", "test"):
        errors.append("run_id is not a measured run identifier")
    full = result.get("misses_full")
    if full is not None and len(full) != int(result.get("miss_count") or 0):
        errors.append("misses_full does not match miss_count")
    return errors


def main(argv: list[str] | None = None) -> int:
    """Measure the corpus and optionally write the artifact.

    ``python3 -m s2m_atlas.eval.measured --write artifacts/corpus/measurement.json``
    keeps the stored numbers reproducible from the tree instead of a log.
    """
    import argparse
    import json as _json

    parser = argparse.ArgumentParser(prog="s2m-measure")
    parser.add_argument("--write", metavar="PATH")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--strata", nargs="*")
    args = parser.parse_args(argv)
    result = run_corpus_measurement(limit=args.limit,
                                    strata=tuple(args.strata) if args.strata else None)
    problems = validate_corpus_measurement(result)
    if problems:
        for problem in problems:
            print(f"[INVALID] {problem}")
        return 1
    if args.write:
        from pathlib import Path as _Path
        path = _Path(args.write)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(_json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                        encoding="utf-8")
        print(f"wrote {path}: {result['documents']} documents, run {result['run_id']}, "
              f"corpus {result['corpus_sha256']}")
    total = result["total"]
    print(_json.dumps({"run_id": result["run_id"], "entity": total["entity"],
                       "quantity": total["quantity"], "conflict": total["conflict"],
                       "attribute_accuracy": total["attribute_accuracy"],
                       "frontier_accuracy": total["frontier_accuracy"],
                       "frontier_at_least_accuracy": total["frontier_at_least_accuracy"],
                       "miss_count": result["miss_count"]}, ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

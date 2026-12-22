"""Per-document entity delta between two trees (R1.4).

The corpus measurement reports counters; this module reports *which* documents
moved and in which direction.  A rule that lowers fp on one document and raises
fn on another is not a win, and only a per-document diff shows it.

Two steps, both deterministic:

1. ``dump_corpus()`` runs the pipeline and writes one record per document
   (expected and produced entities, counters, verdict inputs).  It is run once
   in the baseline worktree and once in the current tree.
2. ``compare()`` joins the two records by id and classifies each document as
   ``fixed``, ``broken``, ``changed`` or ``unchanged``.

Nothing here reads a stored metric: both sides are produced by the same code
path, so the delta cannot be a copy of a previous report.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

SCHEMA = "u3ve.corpus.policy_delta/1.0"


def dump_corpus(limit: int | None = None) -> dict[str, Any]:
    """Run the pipeline over the corpus and keep per-document evidence."""
    from . import corpus as C
    from .measured import _greedy, _stem
    from ..app.pipeline import analyze_texts

    records = sorted(C.items().items())
    if limit is not None:
        records = records[:limit]

    documents: list[dict[str, Any]] = []
    for gid, rec in records:
        pkg = analyze_texts(gid, [(gid, rec["text"])], tier="B")
        expected = list(rec["expected"]["entities"])
        produced = [e.canonical_name for e in pkg.entities]
        tp, fp, fn, _ = _greedy(expected, produced, lambda a, b: _stem(a) == _stem(b))
        documents.append({
            "id": gid,
            "stratum": rec["stratum"],
            "expected": expected,
            "produced": produced,
            "entity_tp": tp,
            "entity_fp": fp,
            "entity_fn": fn,
        })
    return {
        "schema": SCHEMA,
        "corpus_sha256": C.corpus_sha256(),
        "documents": documents,
    }


def _verdict(base: dict[str, Any], cur: dict[str, Any]) -> str:
    before = int(base["entity_fp"]) + int(base["entity_fn"])
    after = int(cur["entity_fp"]) + int(cur["entity_fn"])
    if after < before:
        return "fixed"
    if after > before:
        return "broken"
    return "changed" if base["produced"] != cur["produced"] else "unchanged"


def compare(baseline: dict[str, Any], current: dict[str, Any]) -> dict[str, Any]:
    """Join two dumps by document id and classify every difference."""
    base_by_id = {d["id"]: d for d in baseline.get("documents", [])}
    cur_by_id = {d["id"]: d for d in current.get("documents", [])}
    shared = sorted(set(base_by_id) & set(cur_by_id))

    rows: list[dict[str, Any]] = []
    totals = {"documents": len(shared), "fixed": 0, "broken": 0,
              "changed": 0, "unchanged": 0}
    for gid in shared:
        b, c = base_by_id[gid], cur_by_id[gid]
        verdict = _verdict(b, c)
        totals[verdict] += 1
        if verdict == "unchanged":
            continue
        rows.append({
            "id": gid,
            "stratum": c["stratum"],
            "verdict": verdict,
            "before": {"tp": b["entity_tp"], "fp": b["entity_fp"], "fn": b["entity_fn"]},
            "after": {"tp": c["entity_tp"], "fp": c["entity_fp"], "fn": c["entity_fn"]},
            "added": [e for e in c["produced"] if e not in b["produced"]],
            "removed": [e for e in b["produced"] if e not in c["produced"]],
            "expected": c["expected"],
        })
    return {
        "schema": SCHEMA,
        "corpus_sha256": current.get("corpus_sha256"),
        "baseline": baseline.get("rev"),
        "current": current.get("rev"),
        "totals": totals,
        "documents": rows,
    }


def manual_review(delta: dict[str, Any], sample: int = 10) -> list[dict[str, Any]]:
    """Pick the documents a reviewer must read first: the broken ones, then the largest fixes."""
    rows = list(delta.get("documents", []))
    broken = [r for r in rows if r["verdict"] == "broken"]
    fixed = sorted((r for r in rows if r["verdict"] == "fixed"),
                   key=lambda r: (r["before"]["fp"] + r["before"]["fn"])
                   - (r["after"]["fp"] + r["after"]["fn"]), reverse=True)
    picked = (broken + fixed)[:sample]
    return [{"id": r["id"], "verdict": r["verdict"],
             "before": r["before"], "after": r["after"],
             "added": r["added"], "removed": r["removed"],
             "expected": r["expected"]} for r in picked]


def write(path: str | Path, delta: dict[str, Any]) -> Path:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(delta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return target


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(prog="s2m-policy-delta")
    sub = parser.add_subparsers(dest="cmd", required=True)
    dump = sub.add_parser("dump", help="write a per-document dump")
    dump.add_argument("--out", required=True)
    dump.add_argument("--limit", type=int)
    dump.add_argument("--rev", default=None, help="commit this dump was produced from")
    diff = sub.add_parser("diff", help="compare two dumps")
    diff.add_argument("baseline")
    diff.add_argument("current")
    diff.add_argument("--out", required=True)
    diff.add_argument("--review", type=int, default=10)
    args = parser.parse_args(argv)

    if args.cmd == "dump":
        data = dump_corpus(limit=args.limit)
        data["rev"] = args.rev
        write(args.out, data)
        print(f"dumped {len(data['documents'])} documents to {args.out}")
        return 0

    baseline = json.loads(Path(args.baseline).read_text(encoding="utf-8"))
    current = json.loads(Path(args.current).read_text(encoding="utf-8"))
    delta = compare(baseline, current)
    delta["manual_review"] = manual_review(delta, sample=args.review)
    write(args.out, delta)
    t = delta["totals"]
    print(f"documents {t['documents']}: fixed {t['fixed']}, broken {t['broken']}, "
          f"changed {t['changed']}, unchanged {t['unchanged']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Read artifacts/ui-crawl.json and explain the coverage number.

The gate reports one percentage per page, which says nothing about where the
missing controls are. This prints the state × control matrix the crawl recorded
(how many controls each state offers, how many the walk reached), classifies the
skips by cause, and groups the uncovered labels so a cluster is visible as a
cluster instead of forty separate lines.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT = ROOT / "artifacts" / "ui-crawl.json"

SKIP_KINDS = (
    ("not attached to the DOM", "detached handle: the list re-rendered before the click"),
    ("outside of the viewport", "off-screen control: the click needs a scroll"),
    ("intercepts pointer events", "covered by an overlay"),
    ("Timeout", "click timed out"),
    ("no-handle", "the tab button itself was missing"),
)


def skip_kind(text: str) -> str:
    for needle, label in SKIP_KINDS:
        if needle in text:
            return label
    if text.startswith("sweep:"):
        return "sweep crashed"
    return "other"


def cluster(labels):
    """Strip the numbers out of a label so 'row 1', 'row 2' count as one cluster."""
    key = re.sub(r"\d+", "#", labels)
    key = re.sub(r"\s+", " ", key).strip()
    return key[:60]


def audit(data, only=None):
    pages = data.get("pages") or []
    target = float(data.get("coverageTarget") or 0.98)
    worst = 0
    for entry in pages:
        name = entry.get("page")
        if not name or (only and name != only):
            continue
        total = entry.get("actionableTotal") or 0
        hit = entry.get("actionableClicked") or 0
        cov = entry.get("coverage")
        cov = float(cov) if cov is not None else (hit / total if total else 1.0)
        worst = max(worst, target - cov)
        flag = "OK " if cov >= target else "GAP"
        print(f"{flag} {name:<18} states={entry.get('states', 0):<3} controls={entry.get('controls', 0):<4} "
              f"clicked={hit}/{total} coverage={cov * 100:.1f}% target={target * 100:.0f}%")
        matrix = entry.get("matrix") or []
        if matrix:
            print(f"    {'state':<28}{'visible':>8}{'clicked':>9}{'skips':>7}")
            for row in matrix:
                print(f"    {row.get('state', '?'):<28}{row.get('visible', 0):>8}"
                      f"{row.get('clicked', 0):>9}{row.get('skips', 0):>7}")
        skips = entry.get("skips") or []
        if skips:
            print("    skips by cause:")
            for kind, count in Counter(skip_kind(s) for s in skips).most_common():
                print(f"      {count:>3}  {kind}")
            for s in skips[:6]:
                print(f"           · {s[:110]}")
        uncovered = entry.get("uncovered") or []
        if uncovered:
            print(f"    uncovered controls ({len(uncovered)}):")
            for label, count in Counter(cluster(u) for u in uncovered).most_common(12):
                print(f"      {count:>3}  {label}")
        dead = entry.get("dead") or []
        suspect = entry.get("suspect") or []
        if dead:
            print(f"    DEAD ({len(dead)}): " + ", ".join(str(d.get('label')) for d in dead[:6]))
        if suspect:
            print(f"    suspect ({len(suspect)}): " + ", ".join(str(d.get('label')) for d in suspect[:6]))
    return worst


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=str(DEFAULT))
    ap.add_argument("--page", default=None)
    args = ap.parse_args()
    path = Path(args.json)
    if not path.is_file():
        print(f"no crawl artifact at {path}; run tools/dead-node-crawl.py first")
        return 0
    data = json.loads(path.read_text(encoding="utf-8"))
    audit(data, args.page)
    return 0


if __name__ == "__main__":
    sys.exit(main())

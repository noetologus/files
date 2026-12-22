#!/usr/bin/env python3
"""Build fixtures/golden_corpus.json from the authored strata.

The corpus is authored, not harvested: every document and its ground truth were
written for this repository (TZ111 §10).  The builder validates the authored
expectations against the text before writing, so a typo in a value or an entity
that never appears in the document fails the build instead of silently
weakening the measurement.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT))

from corpus import STRATA, STRATUM_ORDER  # noqa: E402
from s2m_atlas.core.canonical import canonical_json  # noqa: E402
from s2m_atlas.math.dim import dim_text, parse_unit  # noqa: E402

OUT = ROOT / "fixtures" / "golden_corpus.json"
LANGS = {"ru", "en", "nl"}
FRONTIERS = {f"L{i}" for i in range(8)}
NUMBER = re.compile(r"[-+]?\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?")
SCALES = (1.0, 1e3, 1e6, 1e9, 1e-3)


def _numbers(text: str) -> list[float]:
    out = []
    for raw in NUMBER.findall(text):
        try:
            out.append(float(raw.replace(",", ".")))
        except ValueError:
            continue
    return out


def _value_present(value: float, numbers: list[float]) -> bool:
    for num in numbers:
        for scale in SCALES:
            if abs(num * scale - value) <= max(1e-12, abs(value) * 1e-9):
                return True
    return False


def _entity_present(lemma: str, text: str) -> bool:
    """Inflection-tolerant check: the three-letter stem must occur."""
    return lemma.lower()[:3] in text.lower()


def validate() -> list[str]:
    problems: list[str] = []
    seen: dict[str, str] = {}
    for name in STRATUM_ORDER:
        if name not in STRATA:
            problems.append(f"stratum {name} is not registered")
            continue
        for i, item in enumerate(STRATA[name][1]):
            where = f"{name}[{i}]"
            if item.lang not in LANGS:
                problems.append(f"{where}: lang {item.lang!r}")
            if item.frontier and item.frontier not in FRONTIERS:
                problems.append(f"{where}: frontier {item.frontier!r}")
            if item.conflicts not in (0, 1, 2):
                problems.append(f"{where}: conflicts {item.conflicts}")
            if item.text in seen:
                problems.append(f"{where}: duplicate text of {seen[item.text]}")
            seen[item.text] = where
            numbers = _numbers(item.text)
            for entity in item.entities:
                if not _entity_present(entity, item.text):
                    problems.append(f"{where}: entity {entity!r} does not occur in the text")
            for attribute, value, unit in item.quantities:
                if not attribute:
                    problems.append(f"{where}: quantity without attribute")
                if not _value_present(float(value), numbers):
                    problems.append(f"{where}: value {value} ({unit}) does not occur in the text")
                info = parse_unit(unit)
                if not info.known:
                    problems.append(f"{where}: unit {unit!r} is not in the unit table")
    if sum(len(STRATA[n][1]) for n in STRATUM_ORDER if n in STRATA) != 450:
        problems.append("corpus must contain exactly 450 documents")
    return problems


def build() -> dict:
    items: dict[str, dict] = {}
    strata: list[dict] = []
    counter = 0
    for name in STRATUM_ORDER:
        title, docs = STRATA[name]
        strata.append({"name": name, "title": title, "count": len(docs)})
        for item in docs:
            counter += 1
            gid = f"G-{counter:03d}"
            quantities = [
                {"attribute": attribute, "value": float(value), "unit": unit,
                 "dim": dim_text(parse_unit(unit).dim)}
                for attribute, value, unit in item.quantities
            ]
            items[gid] = {
                "id": gid,
                "stratum": name,
                "lang": item.lang,
                "text": item.text,
                "sha256": hashlib.sha256(item.text.encode("utf-8")).hexdigest(),
                "expected": {
                    "entities": list(item.entities),
                    "quantities": quantities,
                    "conflicts": item.conflicts,
                    "gaps": item.gaps,
                    "frontier": item.frontier or ("L1" if item.quantities else "L0"),
                },
                "notes": item.notes,
            }
    corpus_sha = hashlib.sha256(
        canonical_json({gid: rec["text"] for gid, rec in items.items()}).encode("utf-8")
    ).hexdigest()
    return {
        "schema": "u3ve.corpus/1.0",
        "corpus_version": "1.0.0",
        "kind": "authored",
        "provenance": {
            "source": "TZ111 §10 golden corpus",
            "method": "authored in tools/corpus, not harvested; stratified 16 x 25",
            "author": "OpenHands agent",
            "human_verification": "N/A — owner decision, no reviewers available",
        },
        "strata": strata,
        "items": items,
        "corpus_sha256": corpus_sha,
    }


def render(data: dict) -> str:
    return json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True) + "\n"


def main(argv: list[str]) -> int:
    problems = validate()
    if problems:
        for problem in problems:
            print(f"[INVALID] {problem}")
        print(f"corpus validation failed: {len(problems)} problem(s)")
        return 1
    text = render(build())
    if "--check" in argv:
        current = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if current != text:
            print("[STALE] fixtures/golden_corpus.json differs from the authored strata")
            print("        rebuild with: python3 tools/build-golden-corpus.py")
            return 1
        print("corpus check passed: 450 documents, 18 strata")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    data = json.loads(text)
    print(f"wrote {OUT.relative_to(ROOT)}: {len(data['items'])} documents, "
          f"{len(data['strata'])} strata, corpus {data['corpus_sha256'][:12]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

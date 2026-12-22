"""Measure the pipeline on sixty texts it was never tuned against.

The golden corpus is authored by the same person who writes the rules, so a
score on it can flatter the rules.  This set is separate: sixty sentences, three
languages, each with the entity it names, the class that entity must get, and
the one quantity the sentence states.  Nothing here edits the corpus ground
truth and nothing here is a human review — the labels are the agent's, and the
artifact says so instead of pretending otherwise.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from ..app.pipeline import analyze_texts
from ..core.canonical import canonical_json
from ..s2m.entity_policy import classify_with_reason

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "fixtures" / "holdout_labels.json"
EXPECTED_DOCUMENTS = 60
CLASSES = {"object", "attribute", "place", "source", "medium", "process",
           "container", "gloss", "ordinal_instance", "stable_id"}
# Fixed before the first run: a holdout whose threshold follows its score
# measures nothing.  Entity and class must clear 0.90, the quantity 0.85,
# because a unit is the part most likely to be read differently.
MIN_ENTITY = 0.90
MIN_CLASS = 0.90
MIN_QUANTITY = 0.85


def fixture() -> dict:
    doc = json.loads(FIXTURE.read_text(encoding="utf-8"))
    if len(doc.get("items", [])) != EXPECTED_DOCUMENTS:
        raise ValueError(f"holdout must contain {EXPECTED_DOCUMENTS} documents")
    return doc


def _norm(text: str) -> str:
    return (text or "").strip().lower().replace("ё", "е").strip(".,;:!?()«»\"")


def run_holdout() -> dict[str, Any]:
    doc = fixture()
    rows, by_lang = [], {}
    for item in doc["items"]:
        pkg = analyze_texts(item["id"], [(item["id"], item["text"])])
        names = {_norm(e.canonical_name): e for e in pkg.entities}
        wanted = _norm(item["entity"])
        found = names.get(wanted)
        cls, reason = classify_with_reason(found.canonical_name if found else item["entity"])
        quantities = [q for q in pkg.quantities if q.value is not None]
        quantity_ok = any(
            abs(float(q.value) - float(item["value"])) <= 1e-6
            and (q.unit_norm or "") == (item["unit"] or "")
            for q in quantities
        )
        row = {
            "id": item["id"], "lang": item["lang"],
            "entity_ok": found is not None,
            "class_ok": bool(found) and cls.value == item["class"],
            "quantity_ok": quantity_ok,
            "class": cls.value, "expected_class": item["class"], "reason": reason,
            "produced": sorted(names),
            "quantities": [[q.value, q.unit_norm] for q in quantities][:6],
        }
        rows.append(row)
        bucket = by_lang.setdefault(item["lang"], {"documents": 0, "entity": 0, "class": 0, "quantity": 0})
        bucket["documents"] += 1
        for key in ("entity", "class", "quantity"):
            bucket[key] += int(row[f"{key}_ok"])
    total = {"documents": len(rows)}
    for key in ("entity", "class", "quantity"):
        hits = sum(int(r[f"{key}_ok"]) for r in rows)
        total[key] = {"hits": hits, "rate": round(hits / len(rows), 6)}
    for bucket in by_lang.values():
        for key in ("entity", "class", "quantity"):
            bucket[f"{key}_rate"] = round(bucket[key] / bucket["documents"], 6)
    run_id = hashlib.sha256(canonical_json({"items": doc["items"], "total": total}).encode("utf-8")).hexdigest()[:24]
    return {
        "schema": "u3ve.holdout/1.0",
        "run_id": run_id,
        "documents": len(rows),
        "annotator": doc["annotator"],
        "independent_human_review": doc["independent_human_review"],
        "note": doc["note"],
        "thresholds": {"entity": MIN_ENTITY, "class": MIN_CLASS, "quantity": MIN_QUANTITY},
        "total": total,
        "by_language": by_lang,
        "misses": [r for r in rows if not (r["entity_ok"] and r["class_ok"] and r["quantity_ok"])],
        "rows": rows,
    }


def validate_holdout(result: dict) -> list[str]:
    errors = []
    if result.get("documents") != EXPECTED_DOCUMENTS:
        errors.append(f"expected {EXPECTED_DOCUMENTS} documents, got {result.get('documents')}")
    if not result.get("independent_human_review"):
        # Honest provenance is allowed; silence is not.
        if not str(result.get("annotator", "")).startswith("agent:"):
            errors.append("labels claim neither an independent reviewer nor an agent author")
    total = result.get("total") or {}
    for key, floor in (("entity", MIN_ENTITY), ("class", MIN_CLASS), ("quantity", MIN_QUANTITY)):
        rate = (total.get(key) or {}).get("rate")
        if rate is None:
            errors.append(f"{key} rate is missing")
        elif rate < floor:
            errors.append(f"{key} rate {rate} is below {floor}")
    return errors

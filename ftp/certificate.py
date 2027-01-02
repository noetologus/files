"""Run the FTP demo fixture and emit a reproducible certificate."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .engine import (OUT, all_conditional, all_questions, align, load_fixture,
                     load_registry, pattern_index, ports_graph)


def run_demo(registry: dict[str, Any] | None = None,
             fixture: dict[str, Any] | None = None) -> dict[str, Any]:
    r = registry or load_registry()
    f = fixture or load_fixture()
    by_id = pattern_index(r)
    verdicts = []
    questions = []
    strict = 0
    conditional = 0
    mr2 = 0
    rejected = 0
    for entry in f["instances"]:
        if entry.get("rejected"):
            rejected += 1
            verdicts.append({
                "instance_id": entry["id"], "title": entry.get("title", ""),
                "status": "REJECTED", "reason": entry.get("reason", "R1"),
                "patterns": [], "missing": [], "conditional": [], "violated": [],
                "mr": 0, "questions": [],
            })
            continue
        pattern = by_id[entry["pattern"]]
        main = align(entry, pattern)
        v = {
            "instance_id": entry["id"], "title": entry.get("title", ""),
            "status": main["status"], "patterns": [pattern["id"]],
            "missing": main["missing"], "conditional": all_conditional(main),
            "violated": main["violated"], "mr": main["mr"],
            "questions": all_questions(main), "forced": main.get("forced", []),
        }
        if len(main.get("forced", [])):
            v["patterns"].extend([x["patternId"] for x in main["forced"]])
        verdicts.append(v)
        questions.extend(v["questions"])
        strict += len(v["violated"]) + sum(len(x["violated"]) for x in v["forced"])
        conditional += len(v["conditional"])
        mr2 += 1 if v["mr"] >= 2 else 0
    summary = {
        "instances": len(f["instances"]),
        "questions": len(questions),
        "unique_atoms": len({q["atom_id"] for q in questions}),
        "strict_vetoes": strict,
        "conditional_vetoes": conditional,
        "mr2": mr2,
        "rejected": rejected,
        "llm_calls": 0,
    }
    expected = {
        "questions": 40, "strict_vetoes": 0, "conditional_vetoes": 6,
        "mr2": 0, "rejected": 1,
    }
    mismatches = {k: {"expected": v, "actual": summary[k]} for k, v in expected.items() if summary[k] != v}
    per_instance = []
    for v, entry in zip(verdicts, f["instances"]):
        if entry.get("rejected"):
            per_instance.append({"instance_id": entry["id"], "ok": v["status"] == entry["expected"]["status"]})
            continue
        e = entry["expected"]
        actual = {"status": v["status"], "missing": len(v["missing"]),
                  "questions": len(v["questions"]), "conditional": len(v["conditional"]), "mr": v["mr"]}
        diff = {k: {"expected": e[k], "actual": actual[k]} for k in actual if e.get(k) != actual[k]}
        per_instance.append({"instance_id": entry["id"], "ok": not diff, "diff": diff})
    return {
        "schema": "u3ve.ftp-certificate/1.0", "version": "FTP/1.0", "basis": "PB/2.0",
        "fixture": f.get("title", ""), "summary": summary, "expected": expected,
        "mismatches": mismatches, "per_instance": per_instance,
        "verdicts": verdicts, "questions": questions,
        "ports_graph": ports_graph(r),
        "note": "Сертификат пересчитывает фикстуру; разметка фикстуры — реконструкция, не факты предприятия.",
    }


def write_outputs(out_dir: str | Path | None = None) -> dict[str, Any]:
    cert = run_demo()
    out = Path(out_dir or OUT)
    out.mkdir(parents=True, exist_ok=True)
    (out / "verdicts.json").write_text(json.dumps(cert["verdicts"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out / "questions.json").write_text(json.dumps(cert["questions"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out / "ports_graph.json").write_text(json.dumps(cert["ports_graph"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out / "certificate.json").write_text(json.dumps(cert, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return cert

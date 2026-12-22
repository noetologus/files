#!/usr/bin/env python3
"""Convert the gate TSV stream into artifacts/gates-report.json.

A release claim needs machine-readable evidence: gate, status, rc, detail.
"""
from __future__ import annotations
import argparse, json, pathlib, datetime

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tsv", default="artifacts/gates-report.tsv")
    ap.add_argument("--json", default="artifacts/gates-report.json")
    a = ap.parse_args()
    src, dst = pathlib.Path(a.tsv), pathlib.Path(a.json)
    rows = []
    if src.is_file():
        for line in src.read_text(encoding="utf-8").splitlines():
            parts = line.split("\t")
            if len(parts) < 4:
                continue
            rows.append({"gate": parts[0], "status": parts[1], "rc": int(parts[2] or 0), "detail": parts[3]})
    failed = sum(1 for r in rows if r["status"] == "FAIL")
    skipped = sum(1 for r in rows if r["status"] == "SKIP")
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps({"schema": "u3ve.gates/1.0", "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                               "gates": rows, "failed": failed, "skipped": skipped}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"GATE REPORT · {len(rows)} gate(s), failed {failed}, skipped {skipped} · {dst}")
    return 0
if __name__ == "__main__":
    raise SystemExit(main())

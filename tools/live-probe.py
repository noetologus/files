#!/usr/bin/env python3
"""Post-deploy probe: every manifest hash answers 200 with identical bytes."""
from __future__ import annotations
import argparse, hashlib, json, pathlib, urllib.request, urllib.error, sys

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("base")
    ap.add_argument("--manifest", default="dist/deploy-manifest.json")
    a = ap.parse_args()
    man = json.loads(pathlib.Path(a.manifest).read_text(encoding="utf-8"))
    base = a.base.rstrip("/") + "/"
    bad = []
    for rel, want in sorted((man.get("sha256") or {}).items()):
        url = base + rel
        try:
            with urllib.request.urlopen(url, timeout=20) as r:
                body = r.read()
                if r.status != 200:
                    bad.append(f"{rel}: HTTP {r.status}")
                elif hashlib.sha256(body).hexdigest() != want:
                    bad.append(f"{rel}: sha256 differs")
        except Exception as exc:
            bad.append(f"{rel}: {exc}")
    for b in bad[:20]:
        print("[FAIL] " + b)
    print(f"LIVE PROBE {'PASSED' if not bad else 'FAILED'} · {len(man.get('sha256') or {})} asset(s), {len(bad)} problem(s)")
    return 1 if bad else 0

if __name__ == "__main__":
    raise SystemExit(main())

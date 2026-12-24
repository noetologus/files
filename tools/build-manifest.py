#!/usr/bin/env python3
"""v31 §1 C5: one machine manifest of what the build actually contains.

The deploy manifest describes the served tree; this one describes the release
tree the archives are cut from, so a recipient can prove a file was not lost
between the tag and the zip.

    python3 tools/build-manifest.py            # write artifacts/build-manifest.json
    python3 tools/build-manifest.py --check    # verify the manifest against the tree
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "artifacts" / "build-manifest.json"


def tracked() -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
    return sorted(p for p in out.decode("utf-8").split("\0") if p)


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def build() -> dict:
    version = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
    files = []
    for rel in tracked():
        # the manifest cannot describe itself: its own hash changes when it is written
        if rel == "artifacts/build-manifest.json":
            continue
        path = ROOT / rel
        if not path.is_file():
            continue
        files.append({"path": rel, "size": path.stat().st_size, "sha256": digest(path)})
    return {
        "schema": "u3ve.build-manifest/1.0",
        "version": version["version"],
        "release": version["release"],
        "files": files,
        "counts": {"files": len(files), "bytes": sum(f["size"] for f in files)},
    }


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args(argv)
    current = build()
    if args.check:
        if not OUT.is_file():
            print(f"[FAIL] {OUT.relative_to(ROOT)} is missing; run tools/build-manifest.py")
            return 1
        stored = json.loads(OUT.read_text(encoding="utf-8"))
        problems = []
        old = {f["path"]: f for f in stored.get("files", [])}
        new = {f["path"]: f for f in current["files"]}
        for rel in sorted(set(old) - set(new)):
            problems.append(f"listed but absent: {rel}")
        for rel in sorted(set(new) - set(old)):
            problems.append(f"absent from manifest: {rel}")
        for rel in sorted(set(old) & set(new)):
            if old[rel]["sha256"] != new[rel]["sha256"]:
                problems.append(f"changed: {rel}")
        if stored.get("version") != current["version"]:
            problems.append(f"version {stored.get('version')} != {current['version']}")
        if problems:
            for line in problems[:20]:
                print(f"[FAIL] {line}")
            print(f"BUILD MANIFEST CHECK FAILED · {len(problems)} problem(s)")
            return 1
        print(f"BUILD MANIFEST CHECK PASSED · {current['counts']['files']} files · {current['version']}")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(current, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"BUILD MANIFEST · {current['counts']['files']} files · {current['counts']['bytes']} bytes · {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

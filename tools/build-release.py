#!/usr/bin/env python3
"""Build the full-tree release zip with portable, readable permissions.

The v29.7 full archive was zipped from a sandbox extraction where every file
was mode 0600, so a recipient could not read the tree without chmod -R. The
delivery archive from tools/package.py already writes 0644; this builder does
the same for the "full" archive, from the git index, with a fixed timestamp.

Usage:
    python3 tools/build-release.py --out releases/u3ve-v30.0-full.zip
    python3 tools/build-release.py --check releases/u3ve-v30.0-full.zip
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAMP = (1980, 1, 1, 0, 0, 0)
def release_version() -> str:
    data = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
    parts = str(data.get("version", "0.0.0")).split(".")
    return f"{parts[0]}.{parts[1] if len(parts) > 1 else '0'}"

PREFIX = f"u3ve-v{release_version()}"
MODE = 0o644
# The base deploy tree intentionally omits the Solver Plus artifact and two
# generated adapters. The full release is the complete tree, so include them
# when they exist instead of silently shipping a smaller archive than v29.7.
EXTRA_RELEASE_FILES = (
    "dist/u3ve-solver-plus-standalone.html",
    "dist/assets/version.js",
    "dist/assets/adapters/clipboard.js",
)


def tracked() -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
    files = {p for p in out.decode("utf-8").split("\0") if p}
    files.update(rel for rel in EXTRA_RELEASE_FILES if (ROOT / rel).is_file())
    return sorted(files)


def build(out: Path) -> int:
    files = tracked()
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in files:
            src = ROOT / rel
            if not src.is_file():
                print(f"[FAIL] tracked file is missing: {rel}")
                return 1
            info = zipfile.ZipInfo(f"{PREFIX}/{rel}", STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (MODE & 0xFFFF) << 16
            zf.writestr(info, src.read_bytes())
    print(f"RELEASE BUILT · {out} · {len(files)} files · {out.stat().st_size / 1024 / 1024:.2f} MiB · mode {MODE:04o}")
    return 0


def check(path: Path) -> int:
    if not path.is_file():
        print(f"[SKIP] release archive not present: {path}")
        return 0
    problems = []
    with zipfile.ZipFile(path) as zf:
        infos = zf.infolist()
        for info in infos:
            mode = (info.external_attr >> 16) & 0o777
            if info.is_dir():
                continue
            if mode & 0o444 != 0o444:
                problems.append(f"{info.filename}: mode {mode:04o} is not readable")
    if problems:
        for line in problems[:20]:
            print(f"[FAIL] {line}")
        print(f"RELEASE CHECK FAILED · {len(problems)} unreadable file(s) in {path}")
        return 1
    print(f"RELEASE CHECK PASSED · {len(infos)} entries in {path} are world-readable")
    return 0


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default=str(ROOT / f"{PREFIX}-full.zip"))
    ap.add_argument("--check", nargs="?", const=str(ROOT / f"{PREFIX}-full.zip"))
    args = ap.parse_args(argv)
    if args.check:
        return check(Path(args.check))
    return build(Path(args.out))


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

#!/usr/bin/env python3
"""Prove the committed dist/ tree is a fresh build of the current source.

`deploy-site.py --check` proves internal links; it cannot see that a page or an
asset changed after the last deploy build. This gate rebuilds into a temporary
directory with the same copy/sanitize rules and compares every file except the
manifest (whose own hash cannot include itself).
"""
from __future__ import annotations

import hashlib
import importlib.util
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"


def load_builder():
    spec = importlib.util.spec_from_file_location("deploy_site", ROOT / "tools" / "deploy-site.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def files_under(root: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for path in root.rglob("*"):
        if path.is_file() and path.name != "deploy-manifest.json":
            out[path.relative_to(root).as_posix()] = digest(path)
    return out


def main() -> int:
    if not DIST.is_dir():
        print("SKIP dist/ is not built")
        return 0
    if not (ROOT / ".git").exists():
        print("SKIP no git metadata in this archive; source tracking is unavailable")
        return 0
    builder = load_builder()
    with tempfile.TemporaryDirectory(prefix="u3ve-dist-") as tmp:
        fresh = Path(tmp) / "dist"
        builder.copy_tree(fresh)
        builder.copy_docs(fresh)
        builder.sanitize_dist(fresh)
        expected = files_under(fresh)
    actual = files_under(DIST)
    missing = sorted(set(expected) - set(actual))
    extra = sorted(set(actual) - set(expected))
    changed = sorted(k for k in set(expected) & set(actual) if expected[k] != actual[k])
    if missing or extra or changed:
        for rel in missing[:8]:
            print(f"[FAIL] dist missing: {rel}")
        for rel in extra[:8]:
            print(f"[FAIL] dist extra: {rel}")
        for rel in changed[:12]:
            print(f"[FAIL] dist stale: {rel}")
        print(f"DEPLOY FRESHNESS FAILED · missing {len(missing)}, extra {len(extra)}, stale {len(changed)}")
        return 1
    print(f"DEPLOY FRESHNESS PASSED · {len(expected)} files match a fresh build")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

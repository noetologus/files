#!/usr/bin/env python3
"""archive-check.py — prove the delivered ZIP is internally complete.

The v30.1 deploy audit found the gap this gate closes: the repository had a
working Workbench, twelve pages linked to it, but the archive's dist/ was
assembled from a tracked subset and did not contain workbench.html.  A local
`deploy-check` on dist/ could not see that because it never looked inside the
ZIP.

This gate reads the archive itself and checks:
  * every local href/src resolves inside the archive;
  * every ?v= token matches the bytes stored in the archive;
  * dist/deploy-manifest.json is present, has tree="dist", covers every file
    and has no ghost entries;
  * the root deploy-manifest.json is the same file as dist/deploy-manifest.json;
  * Workbench and its stylesheet/modules are actually present in dist/.

Usage:
    python3 tools/archive-check.py
    python3 tools/archive-check.py u3ve-model-stand-v30.zip u3ve-solver-plus-v30.zip
"""
from __future__ import annotations

import argparse
import hashlib
import json
import posixpath
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REF = re.compile(r'\b(?:src|href)=["\']([^"\']+)["\']')
EXTERNAL = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//|#|data:)", re.I)
TOKEN_LEN = 10
WORKBENCH_MODULES = (
    "shell", "journal", "store", "gates", "aggregate", "xray", "reactive", "worker",
    "hash", "migrate", "report", "refine", "lib/ast", "lib/graph",
)


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def check_archive(path: Path) -> list[str]:
    problems: list[str] = []
    try:
        zf = zipfile.ZipFile(path)
    except Exception as exc:
        return [f"{path.name}: cannot open ({exc.__class__.__name__})"]

    names = {n for n in zf.namelist() if not n.endswith("/")}
    if not names:
        return [f"{path.name}: empty archive"]
    prefix = next(iter(names)).split("/", 1)[0] + "/"
    if not all(n.startswith(prefix) for n in names):
        problems.append(f"{path.name}: entries do not share one root ({prefix})")
        return problems

    def member(rel: str) -> str:
        return prefix + rel

    def data(rel: str) -> bytes | None:
        key = member(rel)
        if key not in names:
            return None
        return zf.read(key)

    required = [
        "workbench.html", "assets/workbench.css",
        "dist/workbench.html", "dist/assets/workbench.css",
        "dist/deploy-manifest.json", "deploy-manifest.json",
        "assets-manifest.json",
    ]
    for rel in required:
        if not data(rel):
            problems.append(f"{path.name}: missing {rel}")

    # Workbench is a product page now, not an optional demo.
    for rel in WORKBENCH_MODULES:
        if not data("dist/assets/" + rel + ".js"):
            problems.append(f"{path.name}: dist is missing Workbench module assets/{rel}.js")
    for page in ("index.html", "synthesis.html", "mathesis.html", "solver.html", "nexus.html", "atlas.html"):
        html = data(page)
        if html and b"workbench.html" in html and not data("dist/workbench.html"):
            problems.append(f"{path.name}: {page} links Workbench but dist/workbench.html is absent")

    # References and content hashes, for source pages and the deploy tree alike.
    for name in sorted(names):
        if not name.lower().endswith(".html"):
            continue
        text = zf.read(name).decode("utf-8", "replace")
        for ref in REF.findall(text):
            ref = ref.strip()
            if not ref or EXTERNAL.match(ref):
                continue
            if ref.startswith("/"):
                continue
            q = ref.split("?", 1)[0].split("#", 1)[0]
            if not q or q.endswith("/"):
                continue
            target = posixpath.normpath(posixpath.join(posixpath.dirname(name), q))
            if target not in names:
                # The base archive deliberately omits the optional HiGHS payload.
                if "assets/engines/highs/" in q:
                    continue
                problems.append(f"{path.name}: {name} references missing {q}")
                continue
            version = re.search(r"[?&]v=([0-9A-Za-z]+)", ref)
            if version and not q.lower().endswith(".html"):
                got = sha(zf.read(target))[:TOKEN_LEN]
                if version.group(1) != got:
                    problems.append(
                        f"{path.name}: {name} says {q}?v={version.group(1)} but the archive has {got}"
                    )

    # The manifest is a proof of dist/, so compare it with dist/, not the root.
    root_man = data("deploy-manifest.json")
    dist_man = data("dist/deploy-manifest.json")
    if root_man is not None and dist_man is not None and root_man != dist_man:
        problems.append(f"{path.name}: root and dist deploy manifests differ")
    if dist_man is not None:
        try:
            man = json.loads(dist_man)
        except Exception as exc:
            problems.append(f"{path.name}: dist manifest is unreadable ({exc.__class__.__name__})")
            man = None
        if man is not None:
            if man.get("tree") != "dist":
                problems.append(f"{path.name}: manifest tree is {man.get('tree')!r}, expected 'dist'")
            listed = man.get("sha256") or {}
            dist_files = {
                n[len(prefix) + len("dist/"):] for n in names
                if n.startswith(prefix + "dist/") and n != prefix + "dist/deploy-manifest.json"
            }
            for rel, want in listed.items():
                payload = data("dist/" + rel)
                if payload is None:
                    problems.append(f"{path.name}: manifest lists dist/{rel}, which is absent")
                elif sha(payload) != want:
                    problems.append(f"{path.name}: manifest hash mismatch for dist/{rel}")
            for rel in sorted(dist_files - set(listed)):
                problems.append(f"{path.name}: manifest does not list dist/{rel}")
            for rel in sorted(set(listed) - dist_files):
                problems.append(f"{path.name}: manifest ghost entry dist/{rel}")

    # The archive's own module manifest must not point at the builder's checkout.
    assets_man = data("assets-manifest.json")
    if assets_man is not None:
        try:
            am = json.loads(assets_man)
        except Exception as exc:
            problems.append(f"{path.name}: assets-manifest is unreadable ({exc.__class__.__name__})")
        else:
            for row in am.get("modules", []):
                rel = row.get("path", "")
                if rel and not data(rel):
                    problems.append(f"{path.name}: assets-manifest lists missing {rel}")

    return problems


def current_archives() -> list[Path]:
    """The archives of *this* tree, not whatever zip a previous release left.

    The defaults used to be the v30 names, so on a v32 checkout the gate either
    found nothing or — worse, when a v30 zip was still lying around — declared
    the release complete while checking an archive three versions old.
    """
    try:
        version = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
        release = str(version.get("release") or "").strip() or "v" + str(version["version"]).split(".")[0]
    except Exception:
        release = ""
    if not release:
        return []
    return [ROOT / f"u3ve-model-stand-{release}.zip", ROOT / f"u3ve-solver-plus-{release}.zip"]


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("archives", nargs="*", type=Path)
    args = ap.parse_args(argv)
    archives = args.archives or current_archives()
    archives = [p for p in archives if p.is_file()]
    if not archives:
        expected = ", ".join(p.name for p in (args.archives or current_archives())) or "u3ve-model-stand-<release>.zip"
        print(f"[FAIL] archive-check: no archives found for this tree (expected {expected}; run python3 tools/package.py)")
        return 1
    problems: list[str] = []
    for archive in archives:
        found = check_archive(archive)
        problems.extend(found)
        print(("[PASS] " if not found else "[FAIL] ") + archive.name +
              ("" if not found else f" · {len(found)} problem(s)"))
    for p in problems[:60]:
        print("[FAIL] " + p)
    if problems:
        print(f"ARCHIVE CHECK FAILED · {len(problems)} problem(s)")
        return 1
    print(f"ARCHIVE CHECK PASSED · {len(archives)} archive(s), Workbench and manifests complete")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

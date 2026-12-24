#!/usr/bin/env python3
"""Single-command version bump for the whole stand.

Why this exists: the version is a user-visible contract carried by 40+ independent
literals — wordmarks in three studio pages, the footer string in each of 29 locales,
the app ready payload, the bridge and universal integration modules, tools/package.py
NAME and assets-manifest.json. tools/lint.js §6 asserts several of them agree, so
editing one file by hand turns the green suite red (observed 2026-12-14 when only
package.py was moved to v17: "package is u3ve-model-stand-v17 but pages are U3VE v16").
A sweep makes the bump atomic and reviewable instead of archaeological.

Usage:
    python3 tools/set_version.py 17            # rewrite every carrier
    python3 tools/set_version.py 17 --check     # report carriers that disagree
    python3 tools/set_version.py 17 --docs      # also append a STATUS.md line

After a rewrite: rebuild standalone artifacts and the package, then run tools/gates.sh.
The committed artifacts embed the wordmark, so they are stale until rebuilt; the
standalone-fresh gates will say so instead of letting a mixed-version archive ship.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION = r"\d+\.\d+"
VERSION3 = r"\d+\.\d+\.\d+"

# (path, pattern, replacement) — pattern must contain exactly one version group.
CARRIERS: list[tuple[str, str, str]] = [
    ("index.html", rf"U3VE <span>v({VERSION})</span>", "U3VE <span>v{v}</span>"),
    ("index.html", rf"U3VE v({VERSION}) · universal runtime", "U3VE v{v} · universal runtime"),
    ("synthesis.html", rf"U3VE <span>v({VERSION})</span>", "U3VE <span>v{v}</span>"),
    ("solver.html", rf"U3VE <span>v({VERSION})</span>", "U3VE <span>v{v}</span>"),
    # the footer kept "Solver Workbench v25.0" through five releases because no
    # carrier matched it; the page claimed a version two majors behind the runtime
    ("solver.html", rf"Solver Workbench v({VERSION})", "Solver Workbench v{v}"),
    ("nexus.html", rf"<em>v({VERSION})</em>", "<em>v{v}</em>"),
    # MATHESIS keeps its own studio label and an integer-only version; it was discovered
    # still reading "MATHESIS <span>v15" after the v17 sweep, because nothing checked it.
    ("mathesis.html", r"MATHESIS <span>v(\d+)(?:\.\d+)?", "MATHESIS <span>v{maj}"),
    # assets/version.js is the runtime source every provenance field reads; a bump
    # that skipped it left handoff envelopes claiming the previous release
    ("assets/version.js", rf'text: "({VERSION})"', 'text: "{v}"'),
    ("assets/version.js", rf'full: "({VERSION3})"', 'full: "{v3}"'),
    ("assets/app.js", rf'version: "({VERSION})", schemaVersion', 'version: "{v}", schemaVersion'),
    ("assets/app.js", rf'generatedBy: "U3VE v({VERSION})", runtime: "u3ve/({VERSION})"',
     'generatedBy: "U3VE v{v}", runtime: "u3ve/{v}"'),
    # the audit package names the product; it was missed by the first v29 sweep and
    # caught by the residual scan, so it belongs in the carrier list
    ("assets/app.js", rf'product: "U3VE v({VERSION})"', 'product: "U3VE v{v}"'),
    ("assets/i18n.js", rf'"footer.text":"U3VE v({VERSION})', '"footer.text":"U3VE v{v}'),
    ("assets/integration/u3ve-bridge.js", rf'var VERSION = "({VERSION})"', 'var VERSION = "{v}"'),
    ("assets/integration/u3ve-universal.js", rf'version: "({VERSION})", prepare', 'version: "{v}", prepare'),
    ("tools/package.py", rf'NAME = "u3ve-model-stand-v(\d+)"', 'NAME = "u3ve-model-stand-v{maj}"'),
    ("tools/package.py", rf'VERSION = "({VERSION})"', 'VERSION = "{v}"'),
    # the plus archive has its own name literal; a sweep that moved only NAME left
    # it at the previous major and shipped u3ve-solver-plus-v28 next to v29
    ("tools/package.py", rf'PLUS_NAME = "u3ve-solver-plus-v(\d+)"', 'PLUS_NAME = "u3ve-solver-plus-v{maj}"'),
    # the two machine manifests carry a three-part version and were never swept, so a
    # bump left package.json and pyproject.toml at the previous number (observed on the
    # 28.4 release: version.json said 28.4.0, package.json said 29.0.0)
    # version.json is the authority the check compares against; leaving it out of the
    # sweep made a bump write 28.5 into every carrier while the authority stayed 28.4,
    # so `--check` reported the freshly swept files as unlisted carriers.
    ("version.json", rf'"version": "({VERSION3})"', '"version": "{v3}"'),
    # the release label stayed at v29 through the v30 line because nothing swept it
    ("version.json", rf'"release": "v(\d+)"', '"release": "v{maj}"'),
    ("package.json", rf'"version": "({VERSION3})"', '"version": "{v3}"'),
    # s2m_atlas is the authority the root carriers are generated from. A bump that
    # skipped it left the engine at 29.0.0 while version.json and package.json said
    # 29.3.0 — G-50 and three python tests failed on the split (observed 2026-12-19).
    ("s2m_atlas/eval/generate.py", rf'"version": "({VERSION3})"', '"version": "{v3}"'),
    ("s2m_atlas/version.json", rf'"version": "({VERSION3})"', '"version": "{v3}"'),
    ("s2m_atlas/pyproject.toml", rf'version = "({VERSION3})"', 'version = "{v3}"'),
    ("tools/lint.js", rf"U3VE <span>v({VERSION})</span>", "U3VE <span>v{v}</span>"),
    ("tools/lint.js", rf'version: "({VERSION})"', 'version: "{v}"'),
    ("tools/lint.js", rf'var VERSION = "({VERSION})"', 'var VERSION = "{v}"'),
    ("tools/lint.js", rf'is not v{VERSION}', "is not v{v}"),
]


def rows(major: int, minor: int) -> list[tuple[Path, str, str, int]]:
    out: list[tuple[Path, str, str, int]] = []
    ver = f"{major}.{minor}"
    for rel, pattern, repl in CARRIERS:
        path = ROOT / rel
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8")
        hits = list(re.finditer(pattern, text))
        if not hits:
            continue
        want = (repl.replace("{v3}", f"{major}.{minor}.0")
                .replace("{v}", ver).replace("{maj}", str(major)))
        for m in hits:
            out.append((path, m.group(0), want, m.start()))
    return out


def manifest_name(major: int) -> tuple[str, int] | None:
    path = ROOT / "assets-manifest.json"
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    name = data.get("name", "")
    m = re.fullmatch(rf"u3ve-model-stand-v(\d+)", str(name))
    return (name, int(m.group(1))) if m else None


ARTIFACTS = ("u3ve-standalone.html", "u3ve-synthesis-standalone.html",
             "u3ve-nexus-standalone.html", "u3ve-mathesis-standalone.html")


def residuals(major: int, minor: int) -> list[str]:
    """Version-shaped tokens the carrier list does not rewrite, inside shipped files.

    Matched only on version-bearing forms ("U3VE v12.3", 'version: "12.3"',
    'u3ve-model-stand-v12', "u3ve/12.3"): a bare digit pair also occurs in SVG paths and
    in doc cross-references, and flagging those makes the check useless (observed on the
    first run: "31 29H3L17 3Z" reported as an unlisted carrier of nexus.html).
    Historical prose (TZ_V16.md) is deliberately not scanned — it must keep its own version.
    """
    ver = f"{major}.{minor}"
    forms = [
        rf"U3VE v({VERSION})",
        rf'"version: "({VERSION})"',
        rf"var VERSION = '({VERSION})'",
        rf"var VERSION = \"({VERSION})\"",
        rf'"generatedBy: "U3VE v({VERSION})"',
        rf'"u3ve/({VERSION})"',
        rf'"footer\.text":"U3VE v({VERSION})',
        rf"u3ve-model-stand-v(\d+)\.0",
    ]
    found: list[str] = []
    for rel in sorted({c[0] for c in CARRIERS}):
        path = ROOT / rel
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for form in forms:
            for m in re.finditer(form, text):
                if m.group(1) != ver:
                    found.append(f"{rel}: {m.group(0)[:56]}")
    # the package NAME is compared separately (major only), manifest name too
    return found[:12]


def authority() -> tuple[int, int] | None:
    """The shipped version is the one in version.json; NAME only carries the major.

    Reading only the major from package.py NAME made `--check` compare against
    "N.0", so a correct 28.4 tree reported every 28.4 literal as an unlisted
    carrier (observed inside the 28.4 archive).  --check must answer "does
    everything agree with what we ship?", not "does everything agree with a
    guess".
    """
    try:
        data = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    m = re.fullmatch(r"(\d+)\.(\d+)(?:\.\d+)?", str(data.get("version", "")))
    return (int(m.group(1)), int(m.group(2))) if m else None


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("version", nargs="?", type=int, default=None,
                    help="major version to set; defaults to the package NAME")
    ap.add_argument("--minor", type=int, default=0)
    ap.add_argument("--check", action="store_true", help="report only, write nothing")
    ap.add_argument("--docs", action="store_true", help="append a STATUS.md line")
    args = ap.parse_args(argv)
    shipped = authority()
    if shipped is None:
        print("VERSION CHECK FAILED · version.json has no MAJOR.MINOR version")
        return 1
    major = args.version if args.version is not None else shipped[0]
    minor = args.minor if args.version is not None else shipped[1]
    ver = f"{major}.{minor}"

    mismatches = {(p.relative_to(ROOT), old) for p, old, want, _ in rows(major, minor) if old != want}
    man = manifest_name(major)
    if man and man[1] != major:
        print(f"  manifest name: {man[0]} (expected u3ve-model-stand-v{major})")
    stale: list[str] = []

    if args.check:
        stray = residuals(major, minor)
        if not mismatches and not stale and not stray and not (man and man[1] != major):
            print(f"VERSION CHECK PASSED · every carrier says {ver}")
            return 0
        print(f"VERSION CHECK FAILED · target {ver}")
        for path, old in sorted(mismatches):
            print(f"  {path}: {old}")
        for name in stale:
            print(f"  artifact stale (rebuild): {name}")
        for note in stray:
            print(f"  unlisted carrier? {note}")
        return 1

    if not mismatches and not stale and not (man and man[1] == major) and (man or not stale):
        pass
    if not mismatches and not stale and (not man or man[1] == major):
        print(f"nothing to do · every carrier already says {ver}")
        return 0

    if not mismatches and not stale and (not man or man[1] == major):
        print(f"nothing to do · every carrier already says {ver}")
        return 0

    touched: dict[Path, int] = {}
    for path, old, want, _start in rows(major, minor):
        if old == want:
            continue
        text = path.read_text(encoding="utf-8")
        # rows() lists one entry per match, and identical locales repeat the same literal;
        # the first pass already replaced them all, so a miss here is not a failure.
        if old not in text:
            continue
        path.write_text(text.replace(old, want), encoding="utf-8")
        touched[path] = touched.get(path, 0) + 1
    for path, n in sorted(touched.items()):
        print(f"  {path.relative_to(ROOT)}: {n} literal(s)")
    print(f"version swept to {ver} · {len(touched)} file(s)")
    print("  rebuild next: " + ", ".join(ARTIFACTS) + ", then python3 tools/package.py")
    if args.docs:
        status = ROOT / "STATUS.md"
        if status.is_file():
            line = f"\n- {ver}: version swept across every carrier (tools/set_version.py {major}).\n"
            status.write_text(status.read_text(encoding="utf-8").rstrip() + line, encoding="utf-8")
            print("  STATUS.md line appended")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

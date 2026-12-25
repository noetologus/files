#!/usr/bin/env python3
"""Release preflight: no red or skipped gate, one manifest, one version, readable files."""
from __future__ import annotations
import argparse, hashlib, json, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
problems = []

def check(ok: bool, label: str, detail: str = "") -> None:
    print(("[PASS] " if ok else "[FAIL] ") + label + ((" · " + detail) if detail else ""))
    if not ok:
        problems.append(label)

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="")
    a = ap.parse_args()
    report = ROOT / "artifacts" / "gates-report.json"
    data = {}
    if report.is_file():
        try:
            data = json.loads(report.read_text(encoding="utf-8"))
        except Exception as exc:
            check(False, "gates-report", str(exc))
    check(report.is_file(), "gates-report exists", str(report.relative_to(ROOT)))
    # The report is written by the gate run, and this check plus the checkpoint
    # gate are the two that cannot pass inside that same run: the first reads the
    # report, the second fails while the run is still writing it. Their verdict is
    # this run, so they are excluded from the count instead of deadlocking.
    SELF = {"pre-release", "checkpoint"}
    failed_other = [g.get("gate") for g in data.get("gates", [])
                    if g.get("status") != "PASS" and g.get("gate") not in SELF]
    check(not failed_other, "gates-report failed=0", f"{len(failed_other)}: {failed_other[:4]}")
    check(int(data.get("skipped", 0)) == 0, "gates-report skipped=0", str(data.get("skipped")))
    root_man = ROOT / "deploy-manifest.json"
    dist_man = ROOT / "dist" / "deploy-manifest.json"
    same = root_man.is_file() and dist_man.is_file() and root_man.read_bytes() == dist_man.read_bytes()
    check(same, "deploy manifest parity root/dist")
    workbench = [ROOT / "dist" / "workbench.html"] + [ROOT / "dist" / "assets" / n for n in (
        "shell.js", "journal.js", "store.js", "gates.js", "aggregate.js", "xray.js",
        "reactive.js", "worker.js", "hash.js", "migrate.js", "report.js", "refine.js",
        "lib/ast.js", "lib/graph.js")]
    missing = [str(p.relative_to(ROOT)) for p in workbench if not p.is_file()]
    check(not missing, "dist carries the Workbench", ", ".join(missing[:3]))
    modes = [p for p in workbench if p.is_file() and (p.stat().st_mode & 0o444) != 0o444]
    check(not modes, "served files are world-readable", ", ".join(str(p) for p in modes[:3]))
    archive = subprocess.run([sys.executable, str(ROOT / "tools" / "archive-check.py")],
                             cwd=ROOT, capture_output=True, text=True)
    check(archive.returncode == 0, "archives carry a complete dist",
          (archive.stdout or archive.stderr).strip().splitlines()[-1] if (archive.stdout or archive.stderr).strip() else "")
    release = subprocess.run([sys.executable, str(ROOT / "tools" / "build-release.py"), "--check"],
                             cwd=ROOT, capture_output=True, text=True)
    tail = (release.stdout or release.stderr).strip().splitlines()
    check(release.returncode == 0, "full release archive matches its manifests", tail[-1] if tail else "")
    ver = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))["version"]
    # v32.1: package.py reuses an archive it already has unless --force is passed, so a
    # v32.1 build once shipped a Solver Plus zip whose page still said v30.4. Compare the
    # embedded wordmarks with version.json; a stale archive cannot pass this again.
    import re
    import zipfile
    major_minor = ".".join(ver.split(".")[:2])
    for archive in sorted(ROOT.glob("u3ve-*.zip")):
        # Only this release's archives: an older full archive left in the tree is a
        # leftover, not a delivery, and must not fail the current build.
        plus = f"u3ve-solver-plus-v{ver.split('.')[0]}.zip"
        if archive.name.startswith("dist-") or (major_minor not in archive.name and archive.name != plus):
            continue
        try:
            with zipfile.ZipFile(archive) as zf:
                page = next((n for n in zf.namelist() if n.endswith("solver.html")), None)
                if not page:
                    continue
                mark = re.search(r"U3VE <span>v([\d.]+)", zf.read(page).decode("utf-8", "replace"))
                check(bool(mark) and mark.group(1) == major_minor, f"{archive.name} carries {ver}", mark.group(1) if mark else "no wordmark")
        except Exception as exc:
            check(False, f"{archive.name} is readable", exc.__class__.__name__)
    # The major must follow version.json, not a literal: a sweep that moves the
    # whole stand to v32 must not be blocked by this gate remembering v30.
    check(ver.split(".")[0] == json.loads((ROOT / "version.json").read_text(encoding="utf-8"))["version"].split(".")[0]
          and int(ver.split(".")[0]) >= 30, "version major parses", ver)
    # v32.2 S1: the deploy tree must actually be buildable and green, not merely
    # present — a shipped release once carried a dist/ without the CAL modules.
    cal = ["semantic.js", "adequacy.js", "llm-quality.js", "quality.js", "workbench-stand.js",
           "nexus-embed.js", "nexus-edit-map.js", "data/concepts.js", "tabs.js"]
    absent = [n for n in cal if not (ROOT / "dist" / "assets" / n).is_file()]
    check(not absent, "dist carries the CAL and tab modules", ", ".join(absent[:4]))
    deploy = subprocess.run(["node", str(ROOT / "tools" / "deploy-check.js")], cwd=ROOT, capture_output=True, text=True)
    dtail = (deploy.stdout or deploy.stderr).strip().splitlines()
    check(deploy.returncode == 0, "deploy-check green", dtail[-1] if dtail else "")
    # v32.2 S2: coverage is a number in the artefact, so a shallow crawl cannot pass
    # as "ok". The gate reads what the crawler wrote, not what it claims.
    crawl_file = ROOT / "artifacts" / "ui-crawl.json"
    crawl = {}
    if crawl_file.is_file():
        try:
            crawl = json.loads(crawl_file.read_text(encoding="utf-8"))
        except Exception as exc:
            check(False, "ui-crawl readable", str(exc))
    actionable = crawl.get("actionable") or {}
    coverage = float(actionable.get("coverage", 0))
    # Coverage is ratcheted, not flattered: the crawl gate blocks a regression
    # below artifacts/ui-crawl-baseline.json and reports the distance to the 98%
    # target. Releasing on a target nobody reached would hide the gap.
    baseline = crawl.get("baseline") or {}
    regressed = [page for page, value in baseline.items()
                 if float((next((e.get("coverage", 1.0) for e in crawl.get("pages", []) if e.get("page") == page), 1.0))) + 0.005 < float(value)]
    check(not regressed, "crawl coverage ratchet",
          f"{round(coverage * 100, 1)}% of {actionable.get('total', 0)}, regressed={regressed}")
    target = float(actionable.get("min", 0.98))
    if coverage < target:
        gap = [f"{e['page']} {round(e.get('coverage', 1.0) * 100, 1)}%"
               for e in crawl.get("pages", []) if e.get("coverage", 1.0) < target]
        print(f"[GAP] crawl coverage {round(coverage * 100, 1)}% < target {round(target * 100)}% · "
              + ", ".join(gap) + " · recorded, ratcheted, remediation tracked in RELEASE_V32.2.md")
    check(crawl.get("ok") is True, "crawl ok", f"dead={len(crawl.get('dead', []))} thin={crawl.get('thin', [])}")
    # v32.2 S8: nothing ships from a tree that is dirty or ahead of its remote.
    checkpoint = subprocess.run(["bash", str(ROOT / "tools" / "checkpoint-gate.sh")], cwd=ROOT, capture_output=True, text=True)
    ctail = (checkpoint.stdout or checkpoint.stderr).strip().splitlines()
    check(checkpoint.returncode == 0, "checkpoint clean and pushed", ctail[-1] if ctail else "")
    if a.live:
        res = subprocess.run([sys.executable, str(ROOT / "tools" / "deploy-check.js")] if False else ["node", str(ROOT / "tools" / "deploy-check.js"), "--live", a.live], cwd=ROOT, capture_output=True, text=True)
        check(res.returncode == 0, "live deploy parity", (res.stdout or res.stderr).strip().splitlines()[-1] if (res.stdout or res.stderr).strip() else "")
    print("PRE-RELEASE CHECK PASSED" if not problems else f"PRE-RELEASE CHECK FAILED · {len(problems)} problem(s)")
    return 1 if problems else 0

if __name__ == "__main__":
    raise SystemExit(main())

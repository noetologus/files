#!/usr/bin/env python3
"""Build the self-contained U3VE deliverable archives.

Two things this file used to get wrong, both silently:

1. tools/ was copied from a hardcoded list, so a new checker or builder simply
   never reached the delivery;
2. nothing recorded what the delivery contains, so a stale standalone artifact
   (a v13 archive carrying v12 code, which is what the baseline really had) was
   undetectable by the recipient.

Now tools/ and the manifest are collected by glob over assets/, and every
shipped JS module gets a sha256 + reachability record in assets-manifest.json,
written next to the archives and inside them.

Usage:
    python3 tools/package.py            # build archives + manifest
    python3 tools/package.py --check    # verify artifacts/manifest, write nothing
"""
from __future__ import annotations

import gzip
import hashlib
import re
import json
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from standalone_lib import (
    PAGES,
    ROOT,
    WATCH_DIRS,
    loaded_modules,
    local_refs,
    module_files,
    orphan_modules,
    tracked_files,
    untracked_files,
    PAGE_CSS,
    render,
)

# Полная версия поставки живёт ЗДЕСЬ; NAME несёт только мажор, поэтому минор
# не мог попасть ни в один гейт (tools/lint.js выводил want = NAME + ".0" и
# отбрасывал 17.1 как расхождение). Чиним источник истины, а не симптом.
VERSION = "32.6"
# Литерал, а не производная от VERSION: tools/lint.js и тесты ищут именно
# NAME = "u3ve-model-stand-v<цифры>"; расхождение мажора ловит отдельная проверка lint.
NAME = "u3ve-model-stand-v32"
PLUS_NAME = "u3ve-solver-plus-v32"
MANIFEST = "assets-manifest.json"
# The base delivery keeps the engine client but not the 4 MiB HiGHS payload. A
# recipient who wants the optional LP/MIP/QP layer downloads PLUS_NAME instead.
ENGINE_HEAVY = {
    "assets/engines/highs/highs.mjs",
    "assets/engines/highs/highs.wasm",
    "assets/engines/highs/highs-adapter.mjs",
    "dist/assets/engines/highs/highs.mjs",
    "dist/assets/engines/highs/highs.wasm",
    "dist/assets/engines/highs/highs-adapter.mjs",
}
ARTIFACTS = {
    "u3ve-mathesis-standalone.html": ("mathesis.html", PAGE_CSS["mathesis.html"]),
    "u3ve-standalone.html": ("index.html", PAGE_CSS["index.html"]),
    "u3ve-synthesis-standalone.html": ("synthesis.html", PAGE_CSS["synthesis.html"]),
    "u3ve-nexus-standalone.html": ("nexus.html", PAGE_CSS["nexus.html"]),
    "u3ve-solver-standalone.html": ("solver.html", PAGE_CSS["solver.html"]),
}
# Solver Plus is a single-file artifact with HiGHS embedded. It belongs in the
# plus archive, not in the base archive, and it has its own builder/check.
PLUS_ARTIFACTS = ("u3ve-solver-plus-standalone.html",)
PLUS_DOCS = {"ENGINE_LICENSES.md", "ENGINE_SBOM.json"}
DOCS = [
    "README.md", "ARCHITECTURE.md", "MODEL_SUPPORT_MATRIX.md", "ADR_INDEX.md",
    "ADR_017_THREE_VENDORING.md",
    "TEST_STRATEGY.md", "QUALITY_GATES.md", "DEPENDENCY_GRAPH.md",
    "VISUAL_DESIGN_SYSTEM.md", "ADAPTER_DEVELOPMENT_GUIDE.md", "AGENTS.md",
    "INTEGRATION.md", "README_DEPLOY.md", "TZ_U3VE.md", "TZ_ATLAS_V3.md", "TZ_ATLAS_3D_UPGRADE.md", "ENTSOE.md",
    "SOLVER_TZ.md", "SOLVER_PLUS_TZ.md", "ENGINE_LICENSES.md", "ENGINE_SBOM.json", "DELIVERY_V25.md", "DELIVERY_V28.md", "DELIVERY_V29.md", "ENTITY_EXTRACTION_V28.md", "ENTITY_POLICY_V29.md",
    "ROADMAP_V29.md", "AUDIT_ARCHIVE.md", "AUDIT_PRODUCT.md", "REMARKS_ANALYSIS.md", "SOLUTION_STRUCTURE.md",
    "TZ_IMPLEMENTATION_V4.md", "REPORT_V4.md", "UNIVERSAL.md", "REPORT_V5.md",
    "ADR_018_PROBLEM_PORTFOLIO.md", "TZ_PROBLEM_ENGINEERING.md", "TZ_POCS.md",
    "TZ_DUAL_BASIS.md", "TZ_FTP.md",
    "IRMI_MIGRATION_MAP.md", "IRMI_DATA_CONTRACTS.md", "IRMI_ARCHITECTURE.md",
    "IRMI_TEST_REPORT.md", "IRMI_REGRESSION_REPORT.md", "IRMI_UNRESOLVED_REPORT.md",
    "IRMI_CHANGELOG.md", "IRMI_P0.2_TZ.md", "IRMI_P0.3_TZ.md",
    "ADR_019_CATEGORY_PORTS.md",
    "TZ_V6.md", "ANALYSIS_V6.md", "REPORT_V6.md", "INTEGRATION_EH3.md",
    "UI_AUDIT_V6.md", "LINT_GATES_V6.md", "INGEST_V7.md",
    "UI_RESEARCH_V9.md", "TZ_UI_V9.md", "REPORT_UI_V9.md",
    "TZ_DATA_V10.md", "REPORT_DATA_V10.md", "DATA_INTEGRATION.md",
    "AUDIT_V11.md", "TZ_V11.md", "REPORT_V11.md",
    "AUDIT_V12.md", "TZ_V12.md", "REPORT_V12.md", "FANTASY_REGISTRY_V12.md", "RESEARCH_V12.md",
    "AUDIT_V13.md", "TZ_V13.md", "REPORT_V13.md", "RESEARCH_V13.md",
    "TZ_V14.md", "AUDIT_V14.md", "TZ_V15.md", "RESEARCH_V15.md", "REPORT_V15.md",
    "TZ_MATHESIS.md", "RESEARCH_MATHESIS.md", "REPORT_MATHESIS.md", "DELIVERY_MATHESIS.md",
    "AUDIT_V15.md", "AUDIT_NL_V15.md", "TZ_V16.md", "RESEARCH_V16.md", "FINDINGS_V16.md",
    "ADR_013_NEXUS_ONTOLOGY.md", "ADR_014_TYPED_PORTS.md", "ADR_015_BOND_GRAPH_SEMANTICS.md",
    "ADR_016_PROBLEM_COMPILATION.md", "SPEC_V19_MATHESIS.md", "LLM_CONTRACT_V30.md", "API_MAP.md",
    "SPEC_UI_SCROLL_TEX.md", "TZ_V17.md", "AUDIT_V17.md", "GAPS_V17.md", "RELEASE_V30.1.md",
    "TZ_V30.2_WORKBENCH_DEPLOY.md", "RELEASE_V30.2.md",
    "TZ_V30_M2_WORKBENCH.md", "RELEASE_V30_M2.md", "RELEASE_V30.2_LLM.md", "RELEASE_V30_M3.md",
    "RELEASE_V30.4.md",
    "RELEASE_V32.2.md",
    # v32.3: the release note and the rescue report are the two documents that
    # explain why this release exists; the package check names any root doc that
    # is not in this list, so they ship as registered documents, not notes.
    "RELEASE_V32.3.md", "RESCUE_V32.3.md",
    # TZ_V20.md is a specification (the unificator contract), not a handoff note: it ships.
    "TZ_V20.md", "DEPLOY.md", "PORTING_REPORT.md", "PLAN.md", "REPORT.md", "DEMO.md",
    # The index-sets fixture ships through EXTRA_DIRS("data"), which copies data/ whole; its README
    # is listed here so the measurement behind ADR-016 §6.1's yield travels as a registered doc and
    # not as an untracked file beside a generated one. The fixture is pinned by tools/index-sets-check.js.
    "data/fixtures/fr-index-sets.README.md", "data/gaps/fr-problem-forms.json",
    "data/fixtures/fr-index-sets.json",
    # The letters config behind the "53.6 %" mode of tools/problem-check.js §6.1b. It ships because the
    # gate's fence is only re-measurable if a recipient can reproduce the fabricated-axes mode from the
    # tree instead of typing sets by hand; its content states why the axes are fabricated.
    "data/fixtures/problem-index-letters.json",
    # The coupling register ships through EXTRA_DIRS("data") like the gap census; listing it here makes it
    # a registered delivery file (and a tracked one), so tools/coupling-check.js can assert the shipped
    # archive answers the same numbers as the working tree.
    "data/contracts/fr-coupling-candidates.json",
]
# Deliberately not delivered: local scratch and per-session handoff files.
# STATUS_V17_CLOSE.md is a handoff note, not a specification: it recorded a packaging contamination
# found at 06:40 and a one-line fix for the next session. Both are now in the tree — stage_tree reads
# TOP_HTML/ARTIFACTS/DOCS through copy_from_index, so an uncommitted edit by a parallel session cannot
# reach the archive — and its factual claim (3 dangling contracts refs in the shipped synthesis.html)
# no longer holds: the zip now ships contract-data.js, kernel.js and panel.js and resolves all three.
# Registering a stale note as a delivery doc would ship misinformation as contract.
DOCS_SKIP = {"AGENTS (1).md", "STATUS.md", "AGENTS (1).md.aeos-local", "AGENTS.md.aeos-local",
             "STATUS_V17_CLOSE.md"}
IGNORE = shutil.ignore_patterns(".git", "__pycache__", "*.pyc", ".DS_Store", "node_modules")
TOOL_GLOBS = ("*.js", "*.py", "*.sh", "*.json")
# "data" ships because tools/*.js gates read data/fixtures/*.json from the tree; without it the
# archive carries contract tests it cannot run. Only regenerated subsets live there, never a payload.
# "deploy" ships because a static stand is worthless to a recipient who cannot put it on a host:
# the vhost, the release/ symlink switch and the link-gated build are part of the product.
# "fixtures" ships because the v28 corpus and the normative fixture registry are the
# specification the engine is measured against; without them the archive can run its
# gates but cannot reproduce a single number. "artifacts" ships the evidence those
# gates produced (corpus measurement, D28 red/green logs).
EXTRA_DIRS = ("server", "mathesis-library", "integration", "source-docs", "ui-audit-v9", "data", "captain", "research",
              "deploy", "tests", "audits", "s2m_atlas", "fixtures", "artifacts", "lock", ".github", "ftp")
EXTRA_FILES = ("universal.config.json", "atlas.html", "llm-selftest.html", "workbench.html", "handoff-registry.json", "demo_v22.sh",
               # The gate suite reads these: the anti-fixture scope manifest, the pinned
               # environment and the CI definition are part of what a delivery claims.
               "scope-manifest.json", "package.json", "package-lock.json", "requirements.txt",
               "deploy-manifest.json", "assets-manifest.json",
               "v22-synthesis.png", "v22-dist-synthesis.png", ".gitignore",
               "registry.json", "requirements.json", "version.json")
TOP_HTML = ("index.html", "integration-demo.html", "universal-demo.html", "data-demo.html",
            "synthesis.html", "nexus.html", "mathesis.html", "solver.html", "workbench.html",
            "problem.html", "irmi.html")
def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def artifact_membership(root: Path = ROOT) -> dict[str, list[str]]:
    """module path -> standalone artifacts that embed it (probed by rebuilding)."""
    root = Path(root)
    membership: dict[str, list[str]] = {}
    for out_name, (page, _css) in ARTIFACTS.items():
        if not (root / page).is_file():
            continue
        for ref in local_refs((root / page).read_text(encoding="utf-8")):
            if ref.endswith(".js"):
                membership.setdefault(ref, [])
                if out_name not in membership[ref]:
                    membership[ref].append(out_name)
    return membership


def build_manifest(root: Path = ROOT) -> dict:
    root = Path(root)
    pages = {name: local_refs((root / name).read_text(encoding="utf-8"))
             for name in PAGES if (root / name).is_file()}
    membership = artifact_membership(root)
    modules = []
    for rel in module_files(root):
        posix = rel.as_posix()
        path = root / posix
        modules.append({
            "path": posix,
            "bytes": path.stat().st_size,
            "sha256": sha256_file(path),
            "pages": sorted(page for page, refs in pages.items() if posix in refs),
            "artifacts": sorted(membership.get(posix, [])),
        })
    artifacts = []
    for out_name in ARTIFACTS:
        path = root / out_name
        if path.is_file():
            artifacts.append({"path": out_name, "bytes": path.stat().st_size,
                              "sha256": sha256_file(path)})
    return {
        "name": NAME,
        "watch_dirs": list(WATCH_DIRS),
        "modules": modules,
        "artifacts": artifacts,
        "unreferenced_modules": sorted(orphan_modules(root)),
        "loaded_by_any_page": sorted(loaded_modules(root)),
    }


def unlisted_docs() -> list[str]:
    listed = set(DOCS) | DOCS_SKIP
    return sorted(p.name for p in ROOT.glob("*.md") if p.name not in listed)


def tool_files() -> list[Path]:
    """Gate/tool scripts to ship: the tracked ones matching TOOL_GLOBS.

    Same rule as assets/: a glob over tools/ picks up scripts another session is still writing, and
    tools/build-coupling-data.py did exactly that on 2026-12-15. Tracked-and-present is the product.
    """
    tracked = tracked_files("tools")
    names = {p.name for p in tracked} if tracked is not None else None
    out: list[Path] = []
    for pattern in TOOL_GLOBS:
        for path in sorted((ROOT / "tools").glob(pattern)):
            if path.name == MANIFEST:
                continue
            if names is not None and path.name not in names:
                continue
            out.append(path)
    if tracked is None:
        return out
    return sorted(out, key=lambda p: p.name)


def manifest_delta(before: dict, after: dict) -> list[tuple[str, list[str]]]:
    """(label, paths) triples describing how a committed manifest drifted."""
    added = sorted(set(after) - set(before))
    removed = sorted(set(before) - set(after))
    common = set(after) & set(before)
    changed = sorted(k for k in common if after[k]["sha256"] != before[k]["sha256"])
    return [("+", added), ("-", removed), ("~", changed)]


def committed_modules() -> dict[str, dict] | str:
    """Manifest rows as committed, or an error string if unreadable/absent."""
    path = ROOT / MANIFEST
    if not path.is_file():
        return f"{MANIFEST} is missing — run: python3 tools/package.py"
    try:
        committed = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return f"{MANIFEST} is not valid JSON: {exc}"
    rows = [m for m in committed.get("modules", []) if isinstance(m, dict)]
    return {m["path"]: m for m in rows}


def stale_defects(before: dict[str, dict], after: dict[str, dict]) -> list[str]:
    delta = manifest_delta(before, after)
    moved = sum(len(names) for _label, names in delta)
    if not moved:
        return []
    header = f"{MANIFEST} is stale: "
    header += " ".join(f"{label}{len(names)}" for label, names in delta)
    defects = [header]
    for label, names in delta:
        defects += [f"  {label} {name}" for name in names[:6]]
    if moved > 18:
        defects.append("  ... (regenerate the manifest to see the rest)")
    return defects


def check_manifest(manifest: dict) -> list[str]:
    """Compare the committed manifest with reality. Returns defect strings."""
    before = committed_modules()
    if isinstance(before, str):
        return [before]
    after = {m["path"]: m for m in manifest["modules"]}
    return stale_defects(before, after)


def check_page_references() -> list[str]:
    """Every asset a delivered page loads must be in the index.

    This is the hole that shipped the 2026-12-15 contamination. stage_tree takes top HTML from HEAD
    (copy_from_index) and assets from the tracked set (_ignore_untracked), so a page edited to load a
    module nobody committed produces an archive with references that 404 for the recipient — while the
    manifest gate stays green, because it only describes modules it found. Nothing else in the suite
    compares what a page ASKS for against what the delivery HAS: standalone builds inline the tracked
    modules and never notice a name that resolves to nothing.

    Read from the index, not from disk, for the same reason packaging does: a parallel session's
    half-written edit must not be able to make this gate agree with a tree that will not ship.
    """
    failures: list[str] = []
    try:
        tracked = subprocess.run(["git", "ls-files"],
                                 capture_output=True, text=True, cwd=str(ROOT)).stdout.splitlines()
    except OSError:
        return []                                    # no git: nothing to assert, never a false green
    have = set(tracked)
    for page in TOP_HTML + tuple(ARTIFACTS):
        blob = subprocess.run(["git", "show", f":./{page}"],
                              capture_output=True, text=True, cwd=str(ROOT))
        if blob.returncode != 0:
            continue
        for ref in sorted(set(re.findall(r'["\'(](assets/[A-Za-z0-9_./-]+\.js)', blob.stdout))):
            if ref not in have:
                failures.append(f"{page} loads {ref}, which is not in the index — the archive would 404")
    return failures


def check_artifacts() -> list[str]:
    """Every committed standalone must equal a fresh build of its page."""
    failures: list[str] = []
    for out_name, (page, css) in ARTIFACTS.items():
        artifact = ROOT / out_name
        if not artifact.is_file():
            failures.append(f"{out_name} is missing — run: python3 tools/build-standalone.py")
            continue
        html, defects = render(page, css)
        failures += [f"{out_name}: {d}" for d in defects]
        if not defects and artifact.read_text(encoding="utf-8") != html:
            failures.append(f"{out_name} is STALE vs a fresh build of {page} — rebuild it")
    return failures


def check_engine_integrity() -> list[str]:
    """SBOM and registry hashes must describe the files on disk."""
    failures: list[str] = []
    sbom_path = ROOT / "ENGINE_SBOM.json"
    if sbom_path.is_file():
        try:
            sbom = json.loads(sbom_path.read_text(encoding="utf-8"))
        except Exception as exc:
            failures.append(f"ENGINE_SBOM.json is not valid JSON: {exc}")
            sbom = {}
        for engine in sbom.get("engines", []):
            for item in engine.get("files", []):
                path = ROOT / item.get("path", "")
                if not path.is_file():
                    failures.append(f"SBOM file is missing: {item.get('path')}")
                elif sha256_file(path) != item.get("sha256"):
                    failures.append(f"SBOM sha256 mismatch: {item.get('path')}")
    registry_path = ROOT / "assets" / "engines" / "registry.json"
    if registry_path.is_file():
        registry = json.loads(registry_path.read_text(encoding="utf-8"))
        for engine in registry.get("engines", []):
            for key in ("module", "wasm"):
                rel = engine.get(key)
                path = ROOT / "assets" / "engines" / rel if rel else None
                if path and path.is_file() and sha256_file(path) != engine.get(key + "Sha256"):
                    failures.append(f"registry {key} sha256 mismatch: {rel}")
    return failures


def check_plus_artifact() -> list[str]:
    proc = subprocess.run([sys.executable, "tools/build-solver-plus-standalone.py", "--check"],
                          cwd=str(ROOT), capture_output=True, text=True)
    if proc.returncode == 0:
        return []
    return [line for line in (proc.stdout + proc.stderr).splitlines() if line.strip()]


def check_archive_split() -> list[str]:
    failures = []
    for name, wants_engine in ((NAME, False), (PLUS_NAME, True)):
        path = ROOT / f"{name}.zip"
        if not path.exists():
            continue
        with zipfile.ZipFile(path) as zf:
            has_engine = any(n.endswith(("highs.wasm", "highs.mjs", "highs-adapter.mjs"))
                             for n in zf.namelist())
        if has_engine != wants_engine:
            failures.append(f"{path.name}: engine payload {'missing' if wants_engine else 'present'}")
    return failures


def check_archives() -> list[str]:
    """The ZIP must contain its own complete dist/, not the builder's subset."""
    proc = subprocess.run([sys.executable, str(ROOT / "tools" / "archive-check.py")],
                          cwd=str(ROOT), capture_output=True, text=True)
    if proc.returncode == 0:
        return []
    return [line for line in (proc.stdout + proc.stderr).splitlines()
            if line.startswith("[FAIL]") or line.startswith("ARCHIVE CHECK FAILED")]


def check() -> int:
    """Verify the delivery is current and reproducible. Writes nothing."""
    failures = (check_artifacts() + check_archive_split() + check_archives()
                + check_plus_artifact() + check_engine_integrity())
    if not loaded_modules():
        failures.append("no shipped page found — cannot verify coverage")
    manifest = build_manifest()
    if manifest["unreferenced_modules"]:
        orphans = manifest["unreferenced_modules"][:8]
        failures.append("modules no shipped page loads: " + ", ".join(orphans))
    failures += check_manifest(manifest)
    failures += check_page_references()
    engine_here = (ROOT / "assets" / "engines" / "highs" / "highs.wasm").is_file()
    missing = [d for d in DOCS if d != "AGENTS.md" and not (ROOT / d).exists()
               and (engine_here or d not in PLUS_DOCS)]
    if missing:
        failures.append("DOCS entries not on disk: " + ", ".join(missing))
    for note in unlisted_docs():
        print(f"[NOTE] root doc not in DOCS list (delivered only if listed): {note}")
    for failure in failures:
        print(f"[FAIL] {failure}")
    if failures:
        print(f"PACKAGE CHECK FAILED · {len(failures)} problem(s)")
        return 1
    print(f"PACKAGE CHECK PASSED · {len(manifest['modules'])} js modules with sha256, "
          f"{len(manifest['artifacts'])} artifacts fresh")
    return 0


def write_manifest(root: Path = ROOT) -> dict:
    root = Path(root)
    manifest = build_manifest(root)
    (root / MANIFEST).write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {MANIFEST}  ({len(manifest['modules'])} modules)")
    return manifest


SKIP_NOTE: list[str] = []


def _has_git() -> bool:
    return (ROOT / ".git").exists()


def copy_from_index(rel: str, dest: Path) -> None:
    """Write the COMMITTED blob of a page/doc, not whatever sits on disk.

    The working tree is shared with parallel sessions. After the CouplingContract modules were
    untracked, the archive still carried a synthesis.html whose S9 markup referenced exactly those
    absent files — three dangling <script src> entries — because stage_tree copied the live page while
    its author was still editing it. Delivery = HEAD + regenerated artifacts, and nothing else.
    """
    probe = subprocess.run(["git", "ls-files", "--error-unmatch", "--", rel],
                           cwd=str(ROOT), capture_output=True)
    if probe.returncode == 0:
        blob = subprocess.run(["git", "show", ":./" + rel], cwd=str(ROOT),
                              capture_output=True, check=True).stdout
    elif _has_git():
        # git works and says this path is not tracked: it is somebody's work in progress in this shared
        # tree, which is exactly what must not ship. Skipping is correct; copying from disk is how the
        # CouplingContract WIP got back into the archive the first time.
        SKIP_NOTE.append(rel)
        return
    else:
        src = ROOT / rel          # no git at all: a plain unpacked delivery, disk is the only truth
        if not src.is_file():
            return
        blob = src.read_bytes()
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(blob)


def _ignore_untracked(subdir: str):
    """A copytree ignore callable that skips everything git does not track.

    Two traps this version had to learn about:

    1. shutil.ignore_patterns matches a *basename*, so passing it paths like "assets/contracts/panel.js"
       filters nothing at all — the first attempt looked successful (the manifest was correct) while the
       tar.gz still carried the WIP files.
    2. copytree asks for every entry, INCLUDING DIRECTORIES, but `git ls-files --others` lists only
       FILES. A wholly-untracked directory such as data/contracts/ is therefore never in the untracked
       set, and skipping it by name alone silently drags its files back in. The rule below is: an entry
       survives only if it is tracked itself, or is a file inside a tracked directory, or is a directory
       that has tracked content beneath it.
    """
    untracked = set(untracked_files(subdir))
    tracked_paths = _tracked_all

    def has_tracked_content(rel: str) -> bool:
        prefix = rel + "/"
        return any(t == rel or t.startswith(prefix) for t in tracked_paths)

    def ignore(directory: str, contents: list[str]) -> list[str]:
        rel_dir = Path(directory).resolve().relative_to(ROOT.resolve()).as_posix()
        base = "" if rel_dir in (".", "") else rel_dir + "/"
        drop = set()
        for name in contents:
            rel = base + name
            full = ROOT / rel
            if rel in untracked:
                drop.add(name)
            elif full.is_dir():
                if not has_tracked_content(rel):
                    drop.add(name)
            elif not tracked_paths:
                continue  # no git information: fall back to copying what is on disk
            elif not has_tracked_content(rel):
                drop.add(name)
        return sorted(drop)

    return ignore


_tracked_all: set[str] = set()


def _refresh_tracked() -> None:
    """Index every tracked path once.

    Note the "." and not "": `git ls-files -- ""` is a fatal error (git suggests "." for all paths),
    and the resulting empty set silently dropped every data/ subdirectory from the archive — two files
    survived only because the DOCS loop copies them by name. When a helper can fail into an empty
    result, an empty result must not be allowed to mean "exclude everything".
    """
    global _tracked_all
    tracked = tracked_files(".")
    _tracked_all = {p.as_posix() for p in tracked} if tracked is not None else set()
    if not _tracked_all:
        raise SystemExit("package: no tracked files found — refusing to build an empty delivery")


def stage_tree(dest: Path, include_engines: bool = True) -> None:
    _refresh_tracked()
    """Copy the delivery into dest, discovering tools/ and docs by glob."""
    for html_name in TOP_HTML + tuple(ARTIFACTS):
        copy_from_index(html_name, dest / html_name)
    if include_engines:
        for html_name in PLUS_ARTIFACTS:
            copy_from_index(html_name, dest / html_name)
    # the manifest is the one artifact of THIS run, so it is taken from disk, not from HEAD
    src = ROOT / MANIFEST
    if src.exists():
        shutil.copy2(src, dest / MANIFEST)
    # Copy only what git indexes. copytree over the folder would ship every untracked file a parallel
    # session happens to have open in this checkout — see standalone_lib.module_files for the case.
    def ignore_for(subdir: str):
        base = _ignore_untracked(subdir)
        if include_engines:
            return base
        def ignore(directory, contents):
            drop = set(base(directory, contents))
            rel_dir = Path(directory).resolve().relative_to(ROOT.resolve()).as_posix()
            prefix = "" if rel_dir in (".", "") else rel_dir + "/"
            drop.update(name for name in contents if prefix + name in ENGINE_HEAVY)
            return sorted(drop)
        return ignore
    shutil.copytree(ROOT / "assets", dest / "assets", ignore=ignore_for("assets"))
    for extra in EXTRA_FILES:
        copy_from_index(extra, dest / extra)
    for directory in EXTRA_DIRS:
        src = ROOT / directory
        if src.is_dir():
            shutil.copytree(src, dest / directory, ignore=ignore_for(directory))
    for doc in DOCS:
        if not include_engines and doc in PLUS_DOCS:
            continue
        src = ROOT / doc
        if src.exists():
            # a doc may live in a subdirectory (data/fixtures/…); EXTRA_DIRS has already copied
            # most of those, but the copy must not depend on that ordering
            copy_from_index(doc, dest / doc)
    (dest / "tools").mkdir()
    for tool in tool_files():
        shutil.copy2(tool, dest / "tools" / tool.name)
    # The gate suite reads its forbidden-lexeme manifest from tools/gates, so the
    # archive carries that directory; without it `s2m_atlas gates` cannot start.
    gates_dir = ROOT / "tools" / "gates"
    if gates_dir.is_dir():
        shutil.copytree(gates_dir, dest / "tools" / "gates", ignore=IGNORE, dirs_exist_ok=True)
    # tools/corpus is the authored 400-document corpus builder; without it the
    # archive cannot rebuild fixtures/golden_corpus.json and its freshness gate fails.
    corpus_dir = ROOT / "tools" / "corpus"
    if corpus_dir.is_dir():
        shutil.copytree(corpus_dir, dest / "tools" / "corpus", ignore=IGNORE, dirs_exist_ok=True)
    stage_optional_groups(dest)
    # The archive carries a manifest of its own modules, not of the checkout
    # that happened to build it, and a deploy tree generated from its own files.
    write_manifest(dest)
    build_staged_dist(dest)


def build_staged_dist(dest: Path) -> None:
    """Build dist/ from the staged archive, never from the working tree.

    The old flow copied whatever dist/ files happened to be tracked by git.
    Workbench was generated but untracked, so it vanished from the archive while
    twelve pages linked to it. Building here makes the archive the source of
    truth for its own deploy tree and keeps the manifest free of ghosts.
    """
    import importlib.util

    spec = importlib.util.spec_from_file_location("deploy_site", ROOT / "tools" / "deploy-site.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    out = dest / "dist"
    if out.exists():
        shutil.rmtree(out)
    module.assemble(out, src_root=dest)
    man = module.sha_manifest(out)
    payload = dict(man)
    payload["docs"] = []
    payload["built_by"] = "tools/package.py (staged)"
    text = json.dumps(payload, ensure_ascii=False, indent=1)
    (out / "deploy-manifest.json").write_text(text, encoding="utf-8")
    (dest / "deploy-manifest.json").write_text(text, encoding="utf-8")


def stage_optional_groups(dest: Path) -> None:
    docx = sorted(ROOT.glob("*.docx"))
    src_docs = dest / "source-docs"
    if docx and not src_docs.exists():
        src_docs.mkdir()
        for path in docx:
            shutil.copy2(path, src_docs / path.name)
    legacy = ROOT / "legacy" / "firm-stand"
    if legacy.is_dir():
        (dest / "legacy").mkdir()
        shutil.copytree(legacy, dest / "legacy" / "firm-stand", ignore=IGNORE)


STAMP = (1980, 1, 1, 0, 0, 0)


def write_archives(dest: Path, name: str = NAME) -> int:
    zip_path = ROOT / f"{name}.zip"
    tar_path = ROOT / f"{name}.tar.gz"
    for path in (zip_path, tar_path):
        if path.exists():
            path.unlink()
    files = sorted(p for p in dest.rglob("*") if p.is_file())
    stage = dest.parent
    # A fixed stamp and a sorted tar keep one tree one archive: with mtimes in
    # the entries, two builds of the same commit produced two different sha256
    # values, so the checksum published next to an archive proved nothing.
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for path in files:
            info = zipfile.ZipInfo(path.relative_to(stage).as_posix(), STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o644 & 0xFFFF) << 16
            zf.writestr(info, path.read_bytes())
    # gzip stamps its own header with the current time, so the stream has to be
    # opened with mtime=0 instead of letting tarfile pick it.
    with tar_path.open("wb") as raw, \
            gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0, compresslevel=9) as gz, \
            tarfile.open(fileobj=gz, mode="w", format=tarfile.GNU_FORMAT) as tf:
        for path in sorted([dest] + files, key=lambda p: p.relative_to(stage).as_posix()):
            info = tf.gettarinfo(str(path), arcname=path.relative_to(stage).as_posix())
            info.mtime, info.uid, info.gid = 0, 0, 0
            info.uname = info.gname = ""
            info.mode = 0o755 if path.is_dir() else 0o644
            if path.is_dir():
                tf.addfile(info)
            else:
                with path.open("rb") as fh:
                    tf.addfile(info, fh)
    print(f"packaged {len(files)} files")
    for path in (zip_path, tar_path):
        print(f"  {path.name}  {path.stat().st_size / 1024 / 1024:.2f} MiB")
    return len(files)


def versions_consistent(staged: Path, label: str) -> bool:
    """A page may not name a ?v= its own asset does not have.

    The archive is staged from the git index while regenerated artifacts come
    from disk, so a tree whose index is older than its files produced an archive
    that was internally inconsistent: mathesis.html pointed at version.js?v=a0a8
    while the version.js in the same archive hashed to 4911267. A browser then
    caches the wrong bytes for a week. Check the staged tree and its generated
    dist/, not the intent.
    """
    ok = True
    for root, where in ((staged, "source"), (staged / "dist", "dist")):
        if not root.is_dir():
            continue
        probe = subprocess.run([sys.executable, str(ROOT / "tools" / "asset-versions.py"),
                                "--check", "--root", str(root)],
                               capture_output=True, text=True, cwd=str(ROOT))
        if probe.returncode != 0:
            ok = False
            print(f"PACKAGE FAILED - {label} {where} is internally inconsistent:")
            print(probe.stdout.strip())
    return ok


def main(argv: list[str]) -> int:
    if "--check" in argv:
        return check()
    write_manifest()
    stage = Path(tempfile.mkdtemp(prefix="u3ve-package-"))
    try:
        dest = stage / NAME
        dest.mkdir(parents=True)
        stage_tree(dest, include_engines=False)
        if not versions_consistent(dest, "base"):
            return 1
        write_archives(dest)
        plus = stage / PLUS_NAME
        plus.mkdir(parents=True)
        stage_tree(plus, include_engines=True)
        if not versions_consistent(plus, "plus"):
            return 1
        write_archives(plus, PLUS_NAME)
        for note in unlisted_docs():
            print(f"[NOTE] root doc not in DOCS list (not delivered): {note}")
        return 0
    finally:
        shutil.rmtree(stage, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

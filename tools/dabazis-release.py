#!/usr/bin/env python3
"""Build the two «ДаБазис» release archives.

`results` is the complete, reproducible source snapshot: every tracked file,
the generated deploy tree and the current U3VE stand archives. `work` is the
smaller deployable set: pages, assets, data, standalone artifacts and the
documents needed to run the basket and the stand.

Usage:
    python3 tools/dabazis-release.py --version 1.4.0
    python3 tools/dabazis-release.py --version 1.4.0 --out /tmp/dabazis
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS_ARTIFACTS = (
    "u3ve-model-stand-v26.zip",
    "u3ve-model-stand-v26.tar.gz",
    "u3ve-solver-plus-v26.zip",
    "u3ve-solver-plus-v26.tar.gz",
    "dist.zip",
)
WORK_DOCS = (
    "README.md", "DEPLOY.md", "README_DEPLOY.md", "ENTSOE.md",
    "TZ_DABASIS_V1.md", "TZ_BASIS_BASKET_V1.md", "TZ_BASIS_AGGREGATE_V1.md",
    "TZ_BASIS_POSITIONS_V1.md", "ONTOLOGY_DABASIS_V1.md",
    "TZ_BASIS_V2.md", "TZ_BASIS_CONTRACTS_V1.md", "TZ_EPRP_V1.md",
    "TZ_ATLAS_V3.md", "TZ_ATLAS_3D_UPGRADE.md",
    "audits/07_BASIS_BASKET_ANALYSIS.md", "audits/09_PRODUCT_AUDIT_V1.md",
)
WORK_STANDALONE = (
    "u3ve-standalone.html", "u3ve-synthesis-standalone.html",
    "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html",
    "u3ve-solver-standalone.html", "u3ve-solver-plus-standalone.html",
)
WORK_ROOT = (
    "ope_engine_v03.js", "dual_basis_registry_v02.json",
    "Atlas_ontologicheskiy_protsessor.html",
)
SKIP_TRACKED = (".openhands/",)


def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True)


def tracked_files() -> list[str]:
    raw = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    files = [p.decode("utf-8") for p in raw.split(b"\0") if p]
    return [f for f in files if not f.startswith(SKIP_TRACKED)]


def tree_files(base: Path, prefix: str = "") -> list[tuple[Path, str]]:
    if not base.is_dir():
        return []
    out: list[tuple[Path, str]] = []
    for path in sorted(base.rglob("*")):
        if path.is_file() and "__pycache__" not in path.parts:
            out.append((path, prefix + path.relative_to(base).as_posix()))
    return out


def add(zf: zipfile.ZipFile, src: Path, arc: str, compress: bool = True) -> None:
    method = zipfile.ZIP_DEFLATED if compress else zipfile.ZIP_STORED
    zf.write(src, arc, compress_type=method, compresslevel=9 if compress else None)


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def release_notes(version: str, commit: str, files: int, raw_mib: float) -> str:
    return f"""# ДаБазис v{version}

Собрано из коммита `{commit}`.

Это релиз онтологической корзины, а не только Стенда:

- `basis.html` — каталог 2 274 узлов, многоузловая корзина, восемь независимых осей, отклонения, MR-1…MR-3, порты, требования, гейты, трассировка;
- `assets/basis/` — ядро, EPRP, агрегат, композиция, кандидаты, топология, bundle, assembly, twin, единицы, экспорт, созидаемые базисы и позиционирование ансамбля;
- `TZ_BASIS_POSITIONS_V1.md` и `ONTOLOGY_DABASIS_V1.md` — контракт позиций и онтологическая записка;
- `atlas.html` — приёмная сторона Атласа: портфель, twin, EPRP, внешние узлы;
- `Atlas_ontologicheskiy_protsessor.html` + `ope_engine_v03.js` — глубокий аудит одного узла;
- Стенд, Synthesis, Mathesis, Nexus и Solver — downstream-слой, не замена корзине.

`dabazis-results-v{version}.zip` содержит полный исходный снимок, `dist/` и текущие архивы Стенда.
`dabazis-work-v{version}.zip` содержит только то, что нужно распаковать и открыть.

Проверки перед сборкой: `bash tools/gates.sh --fast`; статические и runtime-проверки корзины — `node tools/basis-check.js`.
Файлов в results: {files}; распакованный объём: {raw_mib:.1f} MiB.
"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", required=True)
    ap.add_argument("--out", default="/tmp/dabazis-release")
    args = ap.parse_args()
    version = args.version.strip()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    commit = git("rev-parse", "HEAD").strip()
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    results = out / f"dabazis-results-v{version}.zip"
    work = out / f"dabazis-work-v{version}.zip"

    tracked = tracked_files()
    dist = ROOT / "dist"
    dist_files = tree_files(dist, "dist/") if dist.is_dir() else []
    artifacts = [(ROOT / name, name) for name in RESULTS_ARTIFACTS if (ROOT / name).is_file()]

    raw_bytes = sum((ROOT / rel).stat().st_size for rel in tracked if (ROOT / rel).is_file())
    raw_bytes += sum(src.stat().st_size for src, _ in dist_files)
    raw_bytes += sum(src.stat().st_size for src, _ in artifacts)

    with zipfile.ZipFile(results, "w", allowZip64=True) as zf:
        seen: set[str] = set()
        for rel in tracked:
            src = ROOT / rel
            arc = f"dabazis-v{version}/{rel}"
            if src.is_file() and arc not in seen:
                add(zf, src, arc)
                seen.add(arc)
        for src, rel in dist_files:
            arc = f"dabazis-v{version}/{rel}"
            if arc not in seen:
                add(zf, src, arc)
                seen.add(arc)
        for src, name in artifacts:
            add(zf, src, f"dabazis-v{version}/release/{name}", compress=False)
        manifest = {
            "schema": "dabazis.release/1.0",
            "version": version,
            "commit": commit,
            "builtAt": now,
            "trackedFiles": len(tracked),
            "distFiles": len(dist_files),
            "releaseArtifacts": [name for _, name in artifacts],
        }
        zf.writestr(f"dabazis-v{version}/RELEASE_MANIFEST.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        zf.writestr(f"dabazis-v{version}/RELEASE_NOTES.md", release_notes(version, commit, len(tracked), raw_bytes / (1024 * 1024)))

    with zipfile.ZipFile(work, "w", allowZip64=True) as zf:
        seen: set[str] = set()
        for src, rel in tree_files(dist):
            arc = f"dabazis-work-v{version}/{rel}"
            add(zf, src, arc)
            seen.add(arc)
        for name in WORK_STANDALONE + WORK_ROOT + WORK_DOCS:
            src = ROOT / name
            arc = f"dabazis-work-v{version}/{name}"
            if src.is_file() and arc not in seen:
                add(zf, src, arc)
                seen.add(arc)
        zf.writestr(f"dabazis-work-v{version}/WORK_MANIFEST.json", json.dumps({
            "schema": "dabazis.work/1.0",
            "version": version,
            "commit": commit,
            "builtAt": now,
            "entry": "index.html",
            "basis": "basis.html",
        }, ensure_ascii=False, indent=2))

    sums = out / "SHA256SUMS.txt"
    sums.write_text("".join(f"{sha256(p)}  {p.name}\n" for p in (results, work)), encoding="utf-8")
    for p in (results, work):
        with zipfile.ZipFile(p) as zf:
            raw = sum(i.file_size for i in zf.infolist()) / (1024 * 1024)
        print(f"{p.name}: {p.stat().st_size / (1024 * 1024):.1f} MiB packed, {raw:.1f} MiB raw")
    print(sums.read_text(), end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

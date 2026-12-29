"""Упаковка UOEE Atlas: архив с исходниками, сборкой, тестами и гейтами.

    python3 tools/package_atlas.py           # release/uoee-atlas-<версия>.zip
    python3 tools/package_atlas.py --check   # свежесть архива
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT / "release"
VERSION = "3.0.0"
ARCHIVE = RELEASE / f"uoee-atlas-{VERSION}.zip"
MANIFEST = RELEASE / f"uoee-atlas-{VERSION}.manifest.json"

INCLUDE_DIRS = ["src", "tools", "tests", "docs", "data"]
INCLUDE_FILES = ["package.json", "README.md", "ci/gates.sh", ".gitignore"]
# скриншоты и latest.json пересоздаются гейтами — в архив входят, но не в хеши
VOLATILE = ("ci/screens/", "ci/latest.json")


def collect() -> dict[str, Path]:
    entries: dict[str, Path] = {}
    for name in INCLUDE_FILES:
        path = ROOT / name
        if path.is_file():
            entries[name] = path
    for name in INCLUDE_DIRS:
        for path in sorted((ROOT / name).rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                entries[str(path.relative_to(ROOT))] = path
    for name in ["uoee-atlas.html", "index.html", "manifest.json"]:
        path = ROOT / "dist" / name
        if path.is_file():
            entries[f"dist/{name}"] = path
    shots = ROOT / "ci" / "screens"
    if shots.is_dir():
        for path in sorted(shots.glob("*.png")):
            entries[f"ci/screens/{path.name}"] = path
    latest = ROOT / "ci" / "latest.json"
    if latest.is_file():
        entries["ci/latest.json"] = latest
    return entries


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build() -> tuple[dict, str]:
    entries = collect()
    required = [
        "README.md", "src/00_head.html", "src/30_model.js", "src/85_screens.js", "src/92_ui.js",
        "dist/uoee-atlas.html", "data/library.json", "tools/build_atlas.py", "tools/ux_gate.py",
        "tests/core.test.mjs", "tests/knowledge.test.mjs", "ci/gates.sh",
        "docs/TZ_ATLAS_V2.md", "docs/TZ_V3.md", "docs/AUDIT_BASE.md", "docs/DECISIONS_V3.md",
        "data/knowledge.json", "data/sources.json", "data/registry.json",
        "tools/check_data.py", "tools/import_knowledge.py", "tools/import_sources.py",
    ]
    missing = [name for name in required if name not in entries]
    if missing:
        raise SystemExit(f"в архив не попадут обязательные файлы: {missing}")
    build_manifest = json.loads((ROOT / "dist" / "manifest.json").read_text(encoding="utf-8"))
    manifest = {
        "schema": "uoee.atlas.package/3.0",
        "version": VERSION,
        "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "files": len(entries),
        "build": {"sha256": build_manifest["sha256"], "bytes": build_manifest["bytes"]},
        "hashes": {name: digest(path) for name, path in sorted(entries.items())
                   if not name.startswith(VOLATILE)},
        "unhashed": [name for name in sorted(entries) if name.startswith(VOLATILE)],
    }
    return manifest, json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    manifest, text = build()
    if args.check:
        if not ARCHIVE.is_file() or not MANIFEST.is_file():
            print("архива нет — запустите tools/package_atlas.py")
            return 1
        saved = json.loads(MANIFEST.read_text(encoding="utf-8"))
        current = json.loads(text)
        saved.pop("at", None)
        current.pop("at", None)
        if saved != current:
            print("архив устарел: пересоберите tools/package_atlas.py")
            return 1
        print(f"архив свежий: {ARCHIVE.name} · {manifest['files']} файлов")
        return 0

    RELEASE.mkdir(exist_ok=True)
    entries = collect()
    with zipfile.ZipFile(ARCHIVE, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, path in sorted(entries.items()):
            archive.write(path, arcname=f"uoee-atlas-{VERSION}/{name}")
        archive.writestr(f"uoee-atlas-{VERSION}/manifest.json", text)
    MANIFEST.write_text(text, encoding="utf-8")
    sha = digest(ARCHIVE)
    (RELEASE / f"uoee-atlas-{VERSION}.sha256").write_text(f"{sha}  {ARCHIVE.name}\n", encoding="utf-8")
    print(f"архив: {ARCHIVE.relative_to(ROOT)} · {manifest['files']} файлов · "
          f"{ARCHIVE.stat().st_size / 1e6:.2f} МБ · sha256 {sha[:12]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

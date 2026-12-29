#!/usr/bin/env python3
"""Перенос библиотеки источников и реестра находок из базы (assets/*.js).

    python3 tools/import_sources.py [--check]

`b_library.js` объявляет `window.UOEE_LIBRARY`, `a_reg_blob.js` — `window.UOEE_REG_BLOB`.
Оба файла читаются Node в песочнице без DOM и печатают JSON; Python проверяет
и пишет `data/sources.json` и `data/registry.json`.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
NODE = "node"


def run_blob(path: Path, global_name: str) -> list:
    script = (
        "global.window = {};\n"
        f"require({json.dumps(str(path))});\n"
        f"process.stdout.write(JSON.stringify(window.{global_name}));\n"
    )
    out = subprocess.run([NODE, "-e", script], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def sources_payload(entries: list) -> dict:
    packs = []
    for e in entries:
        files = [{"name": f["name"], "fmt": f.get("fmt", ""), "content": f.get("content", "")} for f in e.get("files", [])]
        packs.append({
            "id": e["id"],
            "name": e["name"],
            "ns": e.get("ns", ""),
            "domain": e.get("domain", ""),
            "origin": e.get("origin", ""),
            "license": e.get("license", ""),
            "profile": e.get("profile", ""),
            "family": e.get("fmt_family", ""),
            "desc": e.get("desc_ru", ""),
            "files": files,
        })
    return {"schema": "u3ve.sources/1.0", "sources": packs}


def registry_payload(rows: list) -> dict:
    items = [
        {"id": r[0], "clause": r[1] or "", "model": r[3] or "", "text": r[4] if len(r) > 4 else ""}
        for r in rows
    ]
    return {"schema": "u3ve.registry/1.0", "items": items}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    lib = ROOT / "base" / "b_library.js"
    reg = ROOT / "base" / "a_reg_blob.js"
    for p in (lib, reg):
        if not p.is_file():
            raise SystemExit(f"нет {p} — возьмите assets/ из UOEE_TZ-.1_2026-12-26.zip")
    sources = sources_payload(run_blob(lib, "UOEE_LIBRARY"))
    registry = registry_payload(run_blob(reg, "UOEE_REG_BLOB"))
    files = sum(len(s["files"]) for s in sources["sources"])
    problems = []
    if len(sources["sources"]) < 20:
        problems.append(f"источников {len(sources['sources'])}, ожидалось 21")
    if files < 30:
        problems.append(f"файлов {files}, ожидалось 34")
    if len(registry["items"]) < 690:
        problems.append(f"находок {len(registry['items'])}, ожидалось 697")
    for item in registry["items"]:
        if not item["id"] or not item["text"]:
            problems.append(f"находка без id/текста: {item['id']}")
            break
    if problems:
        print("данные не приняты:")
        for p in problems:
            print("  -", p)
        return 1
    bodies = {
        DATA / "sources.json": json.dumps(sources, ensure_ascii=False, separators=(",", ":")),
        DATA / "registry.json": json.dumps(registry, ensure_ascii=False, separators=(",", ":")),
    }
    if args.check:
        ok = all(p.is_file() and p.read_text(encoding="utf-8").strip() == body for p, body in bodies.items())
        print(f"sources/registry: {'совпадают' if ok else 'устарели'}")
        return 0 if ok else 1
    for path, body in bodies.items():
        path.write_text(body, encoding="utf-8")
        print(f"{path.name}: {len(body) / 1e3:.0f} КБ")
    print(f"источников {len(sources['sources'])}, файлов {files}, находок {len(registry['items'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

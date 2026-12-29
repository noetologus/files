"""Сборка статического продукта UOEE Atlas: один HTML-файл из src/ + библиотека.

    python3 tools/build_atlas.py            # dist/uoee-atlas.html + manifest
    python3 tools/build_atlas.py --check    # свежесть сборки
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
DATA = ROOT / "data"
DIST = ROOT / "dist"
OUT = DIST / "uoee-atlas.html"
MANIFEST = DIST / "manifest.json"

MODULES = [
    "10_core.js", "20_rdf.js", "30_model.js", "40_layout.js", "50_graph.js",
    "60_validate.js", "70_diff.js", "75_search.js", "80_i18n.js", "85_screens.js",
    "86_knowledge.js", "87_know.js",
    "90_shell.js", "92_ui.js", "94_selfcheck.js", "99_boot.js",
]

IMPORT_BLOCK = re.compile(r"^import\s+[^;]*?from\s+\"[^\"]+\";\s*$", re.MULTILINE)
EXPORT_LIST = re.compile(r"^export\s*\{[^}]*\};?\s*$", re.MULTILINE)
EXPORT_WORD = re.compile(r"^export\s+(?=(?:async\s+)?(?:function|class|const|let|var))", re.MULTILINE)


def strip_module(text: str) -> str:
    text = IMPORT_BLOCK.sub("", text)
    text = EXPORT_LIST.sub("", text)
    text = EXPORT_WORD.sub("", text)
    return text


def read(name: str) -> str:
    return (SRC / name).read_text(encoding="utf-8")


def json_payload(name: str) -> str:
    path = DATA / name
    if not path.is_file():
        raise SystemExit(f"нет data/{name} — запустите tools/import_*.py")
    text = path.read_text(encoding="utf-8")
    if "</script" in text or "<!--" in text:
        raise SystemExit(f"небезопасная последовательность в data/{name}")
    return text


def library_payload() -> str:
    path = DATA / "library.json"
    if not path.is_file():
        raise SystemExit("нет data/library.json — запустите tools/distill_library.py")
    return path.read_text(encoding="utf-8")


def build() -> tuple[str, dict]:
    head = read("00_head.html")
    if "</body>" in head:
        head = head.split("</body>")[0]
    bundle = library_payload()
    modules = {name: strip_module(read(name)) for name in MODULES}
    script = "\n".join(f"/* ---- {name} ---- */\n{body}" for name, body in modules.items())
    know = json_payload("knowledge.json")
    extra = json_payload("sources.json")
    reg = json_payload("registry.json")
    inline = (
        f"<script>window.__LIBRARY={bundle};</script>\n"
        f"<script>window.__SOURCES={extra};window.__REGISTRY={reg};</script>\n"
        f"<script type=\"application/json\" id=\"know-data\">{know}</script>\n"
        f"<script>\n{script}\n</script>\n</body>\n</html>\n"
    )
    html = head + inline
    for marker in ("</script", "<!--"):
        for name, body in modules.items():
            if marker in body:
                raise SystemExit(f"небезопасная последовательность «{marker}» в {name}")
    if "</script" in bundle or "<!--" in bundle:
        raise SystemExit("небезопасная последовательность в data/library.json")

    sources = {}
    for path in sorted(SRC.iterdir()):
        if path.is_file():
            sources[path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
    for name in ("library.json", "knowledge.json", "sources.json", "registry.json"):
        sources[f"data/{name}"] = hashlib.sha256((DATA / name).read_bytes()).hexdigest()
    manifest = {
        "schema": "uoee.atlas.build/3.0",
        "output": "uoee-atlas.html",
        "bytes": len(html.encode("utf-8")),
        "sha256": hashlib.sha256(html.encode("utf-8")).hexdigest(),
        "modules": MODULES,
        "sources": sources,
    }
    return html, manifest


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    html, manifest = build()
    if args.check:
        if not OUT.is_file() or not MANIFEST.is_file():
            print("сборки нет — запустите без --check")
            return 1
        current = hashlib.sha256(OUT.read_bytes()).hexdigest()
        if current != manifest["sha256"]:
            print("сборка устарела: пересоберите tools/build_atlas.py")
            return 1
        print(f"сборка свежая: {manifest['sha256'][:12]} · {manifest['bytes'] / 1e6:.2f} МБ")
        return 0
    DIST.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    (DIST / "index.html").write_text(html, encoding="utf-8")
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    print(f"сборка: {OUT.relative_to(ROOT)} · {manifest['bytes'] / 1e6:.2f} МБ · sha256 {manifest['sha256'][:12]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

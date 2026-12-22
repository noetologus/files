#!/usr/bin/env python3
"""Build a single-file Solver Plus artifact with HiGHS embedded.

The base standalone keeps HiGHS as an optional package. This artifact is for
offline hand-off where the recipient gets exactly one HTML file: the module and
WASM are base64-encoded into U3VE_ENGINE_EMBED, and the registry/adapter use
that payload instead of fetching neighbouring files.
"""
from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from standalone_lib import PAGE_CSS, ROOT, build

CSS = PAGE_CSS["solver.html"]
OUT = "u3ve-solver-plus-standalone.html"
HIGH_DIR = ROOT / "assets" / "engines" / "highs"


def payload() -> dict:
    registry = json.loads((ROOT / "assets" / "engines" / "registry.json").read_text(encoding="utf-8"))
    return {
        "registry": registry,
        "highsSource": (HIGH_DIR / "highs.mjs").read_text(encoding="utf-8"),
        "adapterSource": (HIGH_DIR / "highs-adapter.mjs").read_text(encoding="utf-8"),
        "wasmBase64": base64.b64encode((HIGH_DIR / "highs.wasm").read_bytes()).decode("ascii"),
    }


def embed_script() -> str:
    # JSON is a JavaScript literal. Escape "</" so the payload cannot close the
    # script element early; keep ensure_ascii=True so no raw U+2028/U+2029.
    raw = json.dumps(payload(), ensure_ascii=True, separators=(",", ":")).replace("</", "<\\/")
    return "<script>window.U3VE_ENGINE_EMBED=" + raw + ";</script>\n"


def rewrite(html: str) -> str:
    marker = "<script>"
    if marker not in html:
        raise SystemExit("solver standalone has no script tag to anchor the engine payload")
    # The engine module is instantiated from a Blob URL. solver.html already
    # allows blob: for the same reason; add it only when the directive lacks it.
    head, _, tail = html.partition("script-src")
    directive, sep, rest = tail.partition(";")
    if "blob:" not in directive:
        html = head + "script-src" + directive + " blob:" + sep + rest
    return html.replace(marker, embed_script() + marker, 1)


def engine_available() -> bool:
    return all((HIGH_DIR / name).is_file() for name in ("highs.mjs", "highs.wasm", "highs-adapter.mjs"))


def main(argv: list[str]) -> int:
    if not engine_available():
        print("SKIP solver-plus standalone: this tree has no HiGHS payload (base archive)")
        return 0
    return build("solver.html", OUT, CSS, builder="tools/build-solver-plus-standalone.py",
                 check_only="--check" in argv, rewrite=rewrite)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

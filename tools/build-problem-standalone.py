#!/usr/bin/env python3
"""Inline problem.html, its modules, Atlas slice and demo portfolio into one file.

The resulting u3ve-problem-standalone.html opens from file:// without a server:
window.U3VE_PROBLEM_EMBED carries the same JSON that the hosted page fetches.
"""
from __future__ import annotations

import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "problem.html"
OUT = ROOT / "u3ve-problem-standalone.html"
ATLAS = ROOT / "data/atlas/problem-slice.json"
DEMO = ROOT / "data/atlas/problem-demo-portfolio.json"
FTP_REG = ROOT / "data/ftp/atlas.ftp-1.0.json"
FTP_FIX = ROOT / "data/ftp/atlas-demo.json"

LINK_RE = re.compile(r'<link rel="stylesheet" href="(assets/[^"?]+)(?:\?[^"]*)?"\s*/>')
SCRIPT_RE = re.compile(r'<script src="(assets/[^"?]+)(?:\?[^"]*)?"></script>')


def safe_script(text: str) -> str:
    return text.replace("</script", "<\\/script")


def safe_style(text: str) -> str:
    return text.replace("</style", "<\\/style")


def main(argv: list[str]) -> int:
    page = PAGE.read_text(encoding="utf-8")
    atlas = json.loads(ATLAS.read_text(encoding="utf-8"))
    demo = json.loads(DEMO.read_text(encoding="utf-8"))
    ftp = {"registry": json.loads(FTP_REG.read_text(encoding="utf-8")),
           "fixture": json.loads(FTP_FIX.read_text(encoding="utf-8"))}
    payload = json.dumps({"atlas": atlas, "demo": demo, "ftp": ftp}, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")

    def css(match: re.Match[str]) -> str:
        rel = match.group(1)
        return "<style>\n" + safe_style((ROOT / rel).read_text(encoding="utf-8")) + "\n</style>"

    def js(match: re.Match[str]) -> str:
        rel = match.group(1)
        body = safe_script((ROOT / rel).read_text(encoding="utf-8"))
        return "<script>\n" + body + "\n</script>"

    page = LINK_RE.sub(css, page)
    page = SCRIPT_RE.sub(js, page)
    marker = '<script src="assets/theme-boot.js'
    if marker in page:
        page = page.replace(marker, '<script id="u3ve-problem-embed">window.U3VE_PROBLEM_EMBED=' + payload + ';</script>\n' + marker, 1)
    else:
        page = page.replace("<body", '<body data-standalone="1"', 1)
        page = page.replace("</head>", '<script id="u3ve-problem-embed">window.U3VE_PROBLEM_EMBED=' + payload + ';</script>\n</head>', 1)

    leftovers = re.findall(r"(?:src|href)=\"(assets/[^\"]+)\"", page)
    if leftovers:
        print("still references local files: " + ", ".join(sorted(set(leftovers))), file=sys.stderr)
        return 1

    OUT.write_text(page, encoding="utf-8")
    print(f"wrote {OUT.name} ({OUT.stat().st_size / 1024 / 1024:.1f} MiB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

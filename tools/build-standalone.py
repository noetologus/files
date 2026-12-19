#!/usr/bin/env python3
"""Inline index.html's local CSS and JS into u3ve-standalone.html.

References are discovered by parsing the page, so any module index.html loads
lands in the artifact automatically. `--check` compares the committed artifact
with a fresh build and exits 3 on staleness (used by tools/gates.sh).
"""
from __future__ import annotations

import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))

from standalone_lib import build

from standalone_lib import PAGE_CSS

CSS = PAGE_CSS["index.html"]


def main(argv: list[str]) -> int:
    return build("index.html", "u3ve-standalone.html", CSS,
                 builder="tools/build-standalone.py", check_only="--check" in argv)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

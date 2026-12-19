#!/usr/bin/env python3
"""Inline synthesis.html's local CSS and JS into u3ve-synthesis-standalone.html.

See tools/build-standalone.py for the shared behaviour (`--check` = staleness
probe, dynamic discovery of local references).
"""
from __future__ import annotations

import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))

from standalone_lib import build

from standalone_lib import PAGE_CSS

CSS = PAGE_CSS["synthesis.html"]


def main(argv: list[str]) -> int:
    return build("synthesis.html", "u3ve-synthesis-standalone.html", CSS,
                 builder="tools/build-synthesis-standalone.py", check_only="--check" in argv)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

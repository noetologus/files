#!/usr/bin/env python3
"""Inline nexus.html's local CSS and JS into u3ve-nexus-standalone.html.

See tools/build-standalone.py for the shared behaviour (`--check` = staleness
probe, dynamic discovery of local references).
"""
from __future__ import annotations

import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))

from standalone_lib import build

from standalone_lib import PAGE_CSS

CSS = PAGE_CSS["nexus.html"]


def main(argv: list[str]) -> int:
    return build("nexus.html", "u3ve-nexus-standalone.html", CSS,
                 builder="tools/build-nexus-standalone.py", check_only="--check" in argv)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

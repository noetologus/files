#!/usr/bin/env python3
"""Inline solver.html's local CSS and JS into u3ve-solver-standalone.html."""
from __future__ import annotations

import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))

from standalone_lib import build

from standalone_lib import PAGE_CSS

CSS = PAGE_CSS["solver.html"]


def main(argv: list[str]) -> int:
    return build("solver.html", "u3ve-solver-standalone.html", CSS,
                 builder="tools/build-solver-standalone.py", check_only="--check" in argv)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

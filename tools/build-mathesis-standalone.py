#!/usr/bin/env python3
"""Inline mathesis.html's local CSS and JS into u3ve-mathesis-standalone.html."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from standalone_lib import build

from standalone_lib import PAGE_CSS

CSS = PAGE_CSS["mathesis.html"]


def main(argv: list[str]) -> int:
    return build("mathesis.html", "u3ve-mathesis-standalone.html", CSS,
                 builder="tools/build-mathesis-standalone.py", check_only="--check" in argv)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

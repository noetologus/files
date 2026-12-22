"""Numeric literals travel inside an AST as ``var`` nodes.

``s11_explicit`` writes ``y = 2*x`` as ``var("2")`` and ``-x`` as
``var("-1")``, so every consumer of an AST must read those names as constants
instead of looking them up as unknown symbols.
"""
from __future__ import annotations

import re

_LITERAL = re.compile(r"[+-]?\d+(?:[.,]\d+)?")


def as_constant(name: object) -> float | None:
    """Return the value of a numeric symbol name, or None for a real symbol."""
    if not isinstance(name, str):
        return None
    if _LITERAL.fullmatch(name.strip()) is None:
        return None
    return float(name.strip().replace(",", "."))

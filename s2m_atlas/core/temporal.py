"""Time intervals and Allen relations; publication time is never valid time."""
from __future__ import annotations
from datetime import datetime
from .models import TimeInterval

ALLEN = ("before", "after", "meets", "overlaps", "during", "starts", "finishes", "equals")


def relation(a: TimeInterval, b: TimeInterval) -> str:
    if a.valid_from is None or a.valid_to is None or b.valid_from is None or b.valid_to is None:
        return "unknown"
    if a.valid_to < b.valid_from:
        return "before"
    if a.valid_from > b.valid_to:
        return "after"
    if a.valid_to == b.valid_from:
        return "meets"
    if a.valid_from <= b.valid_from and a.valid_to >= b.valid_to:
        return "during" if (a.valid_from, a.valid_to) != (b.valid_from, b.valid_to) else "equals"
    if a.valid_from >= b.valid_from and a.valid_to <= b.valid_to:
        return "during"
    if a.valid_from < b.valid_from < a.valid_to < b.valid_to:
        return "overlaps"
    return "overlaps"


def disjoint(a: TimeInterval, b: TimeInterval) -> bool:
    return relation(a, b) in ("before", "after")

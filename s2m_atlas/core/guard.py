"""Input guard for dates, versions and URLs.

These tokens are metadata, not model quantities.  The extractor must see them
as opaque spans so that ``2024-01-01`` never becomes a number and ``v1.2.3``
never becomes a decimal measurement.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

DATE = re.compile(r"\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b")
VERSION = re.compile(r"(?i)\bv?\d+(?:\.\d+){2,}(?:[-+][A-Za-z0-9.]+)?\b")
URL = re.compile(r"(?i)\b(?:https?://|www\.)\S+")
IDENTIFIER = re.compile(r"(?i)\b(?:[A-Z]{2,}-\d+|[A-Za-z]+\d+[A-Za-z0-9_-]*)\b")


@dataclass(frozen=True)
class Finding:
    kind: str
    text: str
    start: int
    end: int


def scan(text: str) -> list[Finding]:
    out: list[Finding] = []
    for kind, rx in (("date", DATE), ("version", VERSION), ("url", URL), ("identifier", IDENTIFIER)):
        for m in rx.finditer(text or ""):
            out.append(Finding(kind, m.group(0), m.start(), m.end()))
    return sorted(out, key=lambda f: (f.start, f.end))


def masked(text: str) -> str:
    """Replace guarded spans with spaces, preserving offsets and sentence shape."""
    chars = list(text or "")
    for f in scan(text):
        for i in range(f.start, f.end):
            chars[i] = " "
    return "".join(chars)


def overlaps(text: str, start: int, end: int) -> Finding | None:
    for f in scan(text):
        if start < f.end and end > f.start:
            return f
    return None

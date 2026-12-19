"""Locator construction and independent provenance validation."""
from __future__ import annotations
from .errors import S2MError
from .models import Fragment, Locator


def locator_for(raw: str, start: int, end: int, *, page: int | None = None,
                cell: str | None = None, section_path: list[str] | None = None) -> Locator:
    if start < 0 or end < start or end > len(raw):
        raise S2MError("E-LOC", f"bad offsets {start}:{end} for raw length {len(raw)}")
    quote = raw[start:end]
    if not quote.strip():
        raise S2MError("E-LOC", "empty quote")
    return Locator(page=page, section_path=section_path or [], start=start, end=end,
                   cell=cell, quote=quote[:512])


def validate_fragment(fragment: Fragment) -> None:
    fragment.locator.validate_against(fragment.raw)


def provenance_ratio(fragments: list[Fragment], evidences: list) -> float:
    """L0 uses a real validator, never len(facts) by construction."""
    if not evidences:
        return 0.0
    valid = 0
    for ev in evidences:
        frag = next((f for f in fragments if f.id == ev.fragment_id), None)
        if frag is None:
            continue
        try:
            frag.locator.validate_against(frag.raw)
            valid += 1
        except S2MError:
            pass
    return valid / len(evidences)

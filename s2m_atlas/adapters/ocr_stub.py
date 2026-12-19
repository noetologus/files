"""OCR is not available in TIER-B.  Fail explicitly instead of inventing text."""
from __future__ import annotations

from ..core.errors import S2MError


def extract(data: bytes) -> str:
    raise S2MError("E-OCR", "no OCR adapter configured; provide a text-layer PDF or TXT")

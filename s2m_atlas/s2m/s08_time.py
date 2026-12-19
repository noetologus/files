"""S8: absolute/relative time and Allen relations; valid time stays separate."""
from __future__ import annotations
import re
from datetime import datetime, timezone
from ..core.models import TimeInterval
from .context import SentenceCtx, Extraction

DATE = re.compile(r"(?i)\b(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})\b")
YEAR = re.compile(r"(?i)\b(19|20)\d{2}\b")
REL = re.compile(r"(?i)\b(через|after|до|before|в течение|during)\b")


def extract_time(ctx: SentenceCtx, extraction: Extraction) -> list[dict]:
    out = []
    for m in DATE.finditer(ctx.text):
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100:
            y += 2000
        try:
            dt = datetime(y, mo, d, tzinfo=timezone.utc)
        except ValueError:
            continue
        ti = TimeInterval(valid_from=dt, valid_to=dt, precision="day")
        rec = {"interval": ti.model_dump(mode="json"), "quote": m.group(0), "fragment_id": str(ctx.fragment.id),
               "start": ctx.start + m.start(), "end": ctx.start + m.end()}
        extraction.time_intervals.append(rec)
        out.append(rec)
    for m in YEAR.finditer(ctx.text):
        if DATE.search(ctx.text):
            continue
        y = int(m.group(0))
        ti = TimeInterval(valid_from=datetime(y, 1, 1, tzinfo=timezone.utc),
                          valid_to=datetime(y, 12, 31, tzinfo=timezone.utc), precision="year")
        rec = {"interval": ti.model_dump(mode="json"), "quote": m.group(0), "fragment_id": str(ctx.fragment.id),
               "start": ctx.start + m.start(), "end": ctx.start + m.end()}
        extraction.time_intervals.append(rec)
        out.append(rec)
    return out

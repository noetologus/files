"""S3: deterministic chunking with explicit confidence; no spaCy requirement."""
from __future__ import annotations
import re
from dataclasses import dataclass

from .text import words

NOUNISH = re.compile(r"[А-Яа-яЁёA-Za-z]+")
ORDINAL = re.compile(r"(?i)\b(перв\w*|втор\w*|трет\w*|четверт\w*|first|second|third|fourth|№\s*\d+)\b")
PREPOSITIONS = {"в", "во", "на", "с", "со", "из", "от", "до", "по", "для", "при", "через", "между", "after", "before", "with", "of", "in", "at", "by", "from"}


@dataclass(frozen=True)
class Chunk:
    text: str
    head: str
    ordinal: str | None
    start: int
    end: int
    confidence: float


def chunks(sentence: str) -> list[Chunk]:
    out: list[Chunk] = []
    # Split on prepositions and punctuation; preserve word order and offsets.
    for m in re.finditer(r"[^,;:()]+", sentence):
        text = m.group(0).strip()
        if not text:
            continue
        toks = words(text)
        if not toks:
            continue
        ord_m = ORDINAL.search(text)
        ordinal = ord_m.group(1).lower() if ord_m else None
        # The last content word is a conservative head in the fallback chunker.
        content = [t for t in toks if t.lower() not in PREPOSITIONS]
        head = content[-1] if content else toks[-1]
        out.append(Chunk(text, head, ordinal, m.start(), m.end(), 0.5))
    return out

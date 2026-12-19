"""Deterministic metamorphic mutations; never changes semantic numbers."""
from __future__ import annotations

import re


def reorder_sentences(text: str) -> str:
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text) if p.strip()]
    return " ".join(reversed(parts))


def add_irrelevant(text: str) -> str:
    return text.rstrip() + " Погода была ясной."


def rename_symbols(text: str, mapping: dict[str, str]) -> str:
    out = text
    for old, new in mapping.items():
        out = re.sub(rf"\b{re.escape(old)}\b", new, out)
    return out


def split_documents(text: str) -> list[str]:
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text) if p.strip()]
    if len(parts) < 2:
        return [text]
    mid = len(parts) // 2
    return [" ".join(parts[:mid]), " ".join(parts[mid:])]

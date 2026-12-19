"""Authored golden-corpus items (TZ111 §10).

Each item carries its own ground truth: the entities a correct reconstruction
must surface, the quantities with their dimension, and whether the document
contains a contradiction or an addressable gap.  Expectations are authored with
the text, never derived from pipeline output.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Item:
    lang: str
    text: str
    entities: tuple[str, ...] = ()
    # (attribute, value, unit) — attribute is the semantic role, not a head noun.
    quantities: tuple[tuple[str, float, str], ...] = ()
    conflicts: int = 0
    gaps: int = 0
    frontier: str = ""  # "" -> content ceiling: L1 with quantities, L0 without
    notes: str = ""


def I(lang, text, entities=(), quantities=(), conflicts=0, gaps=0, frontier="", notes=""):
    return Item(lang, text, tuple(entities), tuple(quantities), conflicts, gaps, frontier, notes)


STRATA: dict[str, tuple[str, list[Item]]] = {}


def stratum(name: str, title: str):
    def register(items: list[Item]) -> list[Item]:
        if len(items) != 25:
            raise ValueError(f"stratum {name} has {len(items)} items, expected 25")
        STRATA[name] = (title, items)
        return items
    return register

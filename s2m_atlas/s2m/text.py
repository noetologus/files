"""Deterministic sentence and token boundaries; offsets always refer to the fragment raw."""
from __future__ import annotations
import re
from dataclasses import dataclass

SENTENCE_END = re.compile(r"[.!?](?=\s|$)")
WORD = re.compile(r"[A-Za-zА-Яа-яЁё]+(?:-[A-Za-zА-Яа-яЁё]+)?")
NUMBER = re.compile(r"[-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?")


@dataclass(frozen=True)
class Sentence:
    text: str
    start: int
    end: int


def split_sentences(raw: str) -> list[Sentence]:
    out: list[Sentence] = []
    start = 0
    for m in SENTENCE_END.finditer(raw):
        end = m.end()
        chunk = raw[start:end]
        if chunk.strip():
            out.append(Sentence(chunk.strip(), start + (len(chunk) - len(chunk.lstrip())), end))
        start = end
        while start < len(raw) and raw[start].isspace():
            start += 1
    if start < len(raw):
        chunk = raw[start:]
        if chunk.strip():
            out.append(Sentence(chunk.strip(), start + (len(chunk) - len(chunk.lstrip())), len(raw)))
    return out or ([Sentence(raw, 0, len(raw))] if raw.strip() else [])


def words(text: str) -> list[str]:
    return [m.group(0) for m in WORD.finditer(text)]


def numbers(text: str) -> list[str]:
    return [m.group(0) for m in NUMBER.finditer(text)]

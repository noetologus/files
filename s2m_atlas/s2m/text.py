"""Deterministic sentence and token boundaries; offsets always refer to the fragment raw."""
from __future__ import annotations
import re
from dataclasses import dataclass

SENTENCE_END = re.compile(r"[.!?](?=\s|$)")
WORD = re.compile(r"[A-Za-zА-Яа-яЁё]+(?:-[A-Za-zА-Яа-яЁё]+)?")
NUMBER = re.compile(r"[-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?(?:[eE][-+]?\d+)?")


@dataclass(frozen=True)
class Sentence:
    text: str
    start: int
    end: int


# "850 тыс. руб." is one sentence: a dot after a scale word or a unit
# abbreviation ends an abbreviation, not the sentence.
ABBREVIATIONS = {
    "тыс", "млн", "млрд", "трлн", "руб", "коп", "шт", "чел", "г", "гг", "кг", "км",
    "см", "мм", "м", "ч", "мин", "с", "л", "т", "га", "др", "напр", "рис", "табл",
    "п", "пп", "им", "ул", "д", "кв", "проц",
}
TAIL_WORD = re.compile(r"([A-Za-zА-Яа-яЁё]+)$")


def _abbreviation_before(raw: str, pos: int) -> bool:
    """A unit or scale abbreviation continues the sentence only when what follows
    is lowercase: "850 тыс. руб." stays one sentence, "200 км. Первый" splits."""
    word = TAIL_WORD.search(raw[:pos])
    if not word or word.group(1).lower() not in ABBREVIATIONS:
        return False
    rest = raw[pos + 1:].lstrip()
    return bool(rest) and rest[0].islower()


def split_sentences(raw: str) -> list[Sentence]:
    out: list[Sentence] = []
    start = 0
    for m in SENTENCE_END.finditer(raw):
        if _abbreviation_before(raw, m.start()):
            continue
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

"""Eight discrepancy classes; a true contradiction is an object, never a mean."""
from __future__ import annotations
import re
from ..core.models import Conflict
from ..core.temporal import disjoint
from .dim import dim_text


# A change states two values of one object at different times: "вырос с 100 до
# 118" and "снизился" are a delta, not a contradiction.
CHANGE = re.compile(r"(?i)(вырос\w*|выраст\w*|снизил\w*|снизит\w*|увеличил\w*|уменьшил\w*|"
                    r"поднял\w*|опустил\w*|упал\w*|упасть|сократил\w*|"
                    r"grew|rose|increased|decreased|fell|dropped|declined)")
CHANGE_RANGE = re.compile(r"(?i)\bс\s+[-+]?\d[^,;.]{0,20}\bдо\s+[-+]?\d")
# Two values of one object in one sentence are a series when the sentence names
# two time slices: "в январе 4.2, в феврале 4.8" is a trend, not a contradiction.
# A contradiction needs two assertions.  One sentence states a list unless it
# sets the values against each other: "по паспорту 48 кг, но по факту 52 кг".
CONTRAST = re.compile(r"(?i)\b(но|однако|зато|напротив|but|however|whereas|although|"
                      r"instead|against)\b|\bа\s+по\b")
SLICE = re.compile(r"(?i)\b(январ\w*|феврал\w*|март\w*|апрел\w*|ма[йя]\w*|июн\w*|июл\w*|"
                   r"август\w*|сентябр\w*|октябр\w*|ноябр\w*|декабр\w*|"
                   r"january|february|march|april|may|june|july|august|september|october|"
                   r"november|december|(?:19|20)\d{2}\s*(?:год\w*|year\w*)?|квартал\w*|quarter|"
                   r"в начале|в конце|beginning of|end of)\b")


def _is_series(a, b) -> bool:
    if not a.sentence or a.sentence != b.sentence:
        return False
    return len({m.group(0).lower() for m in SLICE.finditer(a.sentence)}) >= 2


def detect_conflicts(extraction) -> list[Conflict]:
    # Bucket by (entity, role): only quantities about the same entity can
    # contradict each other, so realistic corpora stay linear instead of
    # comparing every quantity with every other one.
    buckets: dict[tuple, list[tuple[int, object]]] = {}
    for i, q in enumerate(extraction.quantities):
        if q.value is None or q.entity_id is None:
            continue  # without an identified subject there is nothing to contradict
        # "48 вершин и 96 рёбер" counts two different objects: for a count the
        # noun is part of the object identity, not only the dimension.
        noun = (q.unit_raw or "").lower() if q.qualifiers.count else ""
        buckets.setdefault((q.entity_id, q.attribute, dim_text(q.dim), noun), []).append((i, q))
    pairs: list[tuple[int, int, object, object]] = []
    for items in buckets.values():
        for x, (i, a) in enumerate(items):
            for j, b in items[x + 1:]:
                if (a.qualifiers.currency != b.qualifiers.currency or
                        a.qualifiers.count != b.qualifiers.count or
                        a.qualifiers.period != b.qualifiers.period):
                    continue  # unit/qualifier discrepancy, not a factual contradiction
                # Compare in base units: 250 kW and 0.3 MW agree, they do not contradict.
                if abs(a.value * a.unit_factor - b.value * b.unit_factor) <= 1e-9 * max(
                        1.0, abs(a.value * a.unit_factor), abs(b.value * b.unit_factor)):
                    continue
                if a.time_scope and b.time_scope and disjoint(a.time_scope, b.time_scope):
                    continue  # temporal slices, not a contradiction
                if (a.sentence and a.sentence == b.sentence
                        and (CHANGE.search(a.sentence) or CHANGE_RANGE.search(a.sentence))):
                    continue  # a change over time, not a contradiction
                if _is_series(a, b):
                    continue  # two named time slices, not a contradiction
                # A table row states its columns in parallel: "Норма | Факт" is
                # two assertions about one object, not a list in running prose.
                table_rows = [ln for ln in (a.sentence or "").splitlines() if "|" in ln]
                # One data row compares its columns ("Норма | Факт"); two rows
                # describe different objects ("Литьё | 340", "Сборка | 280").
                if (a.sentence and a.sentence == b.sentence
                        and (len(table_rows) > 2 or (not table_rows
                                                     and not CONTRAST.search(a.sentence)))):
                    continue  # one sentence states a list, not two assertions
                pairs.append((i, j, a, b))
    pairs.sort(key=lambda p: (p[0], p[1]))
    out: list[Conflict] = []
    for _, _, a, b in pairs:
        cid = extraction.new_id("conflict", f"{a.id}:{b.id}")
        out.append(Conflict(
            id=cid, project_id=extraction.project_id, left_id=a.id, right_id=b.id,
            description=f"{a.role}: {a.value} vs {b.value}", mean_allowed=False,
        ))
    extraction.conflicts.extend(out)
    return out

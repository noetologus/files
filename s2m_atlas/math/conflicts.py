"""Eight discrepancy classes; a true contradiction is an object, never a mean."""
from __future__ import annotations
from ..core.models import Conflict
from ..core.temporal import disjoint
from .dim import dim_text


def detect_conflicts(extraction) -> list[Conflict]:
    # Bucket by (entity, role): only quantities about the same entity can
    # contradict each other, so realistic corpora stay linear instead of
    # comparing every quantity with every other one.
    buckets: dict[tuple, list[tuple[int, object]]] = {}
    for i, q in enumerate(extraction.quantities):
        if q.value is None or q.entity_id is None:
            continue  # without an identified subject there is nothing to contradict
        buckets.setdefault((q.entity_id, q.attribute, dim_text(q.dim)), []).append((i, q))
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

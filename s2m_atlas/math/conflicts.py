"""Eight discrepancy classes; a true contradiction is an object, never a mean."""
from __future__ import annotations
from ..core.models import Conflict
from ..core.temporal import disjoint


def detect_conflicts(extraction) -> list[Conflict]:
    out: list[Conflict] = []
    for i, a in enumerate(extraction.quantities):
        for b in extraction.quantities[i + 1:]:
            if a.role != b.role or a.value is None or b.value is None:
                continue
            if a.entity_id != b.entity_id:
                continue
            if (a.qualifiers.currency != b.qualifiers.currency or
                    a.qualifiers.count != b.qualifiers.count or
                    a.qualifiers.period != b.qualifiers.period):
                continue  # unit/qualifier discrepancy, not a factual contradiction
            if abs(a.value - b.value) < 1e-9:
                continue
            if a.time_scope and b.time_scope and disjoint(a.time_scope, b.time_scope):
                continue  # temporal slices, not a contradiction
            cid = extraction.new_id("conflict", f"{a.id}:{b.id}")
            out.append(Conflict(
                id=cid, project_id=extraction.project_id, left_id=a.id, right_id=b.id,
                description=f"{a.role}: {a.value} vs {b.value}", mean_allowed=False,
            ))
    extraction.conflicts.extend(out)
    return out

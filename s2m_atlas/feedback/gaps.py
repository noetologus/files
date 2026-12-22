"""Gap generation from unresolved quantities, ambiguities, DM and ladder."""
from __future__ import annotations
from ..core.enums import GapType
from ..core.models import Gap
from .gap2query import queries
from ..s2m.context import find_id


def _gap(extraction, key, question, kind, affected, importance=0.6, uncertainty=0.6):
    gid = extraction.new_id("gap", key)
    existing = find_id(extraction, "gaps", gid)
    if existing is not None:
        return existing
    g = Gap(id=gid, project_id=extraction.project_id, question=question, gap_type=kind,
            affected_ids=affected, importance=importance, uncertainty=uncertainty,
            provenance_ids=[], actions=[])
    g.actions = queries(g)
    extraction.gaps.append(g)
    return g


def generate(extraction, model) -> list[Gap]:
    for q in extraction.quantities:
        if not q.grounded:
            _gap(extraction, f"q:{q.id}", f"quantity:{q.attribute} has no carrier", GapType.QUANTITY, [q.id])
        if not q.unit_known and not q.dimensionless_declared:
            _gap(extraction, f"u:{q.id}", f"unit:{q.attribute} is unknown", GapType.UNIT, [q.id])
    for a in extraction.ambiguities:
        if a.blocking:
            kind = GapType.REFERENCE if a.kind.value in ("referential", "ellipsis") else (
                GapType.DEFINITION if a.kind.value in ("noise", "lexical") else GapType.PARAMETER)
            _gap(extraction, f"a:{a.id}", f"ambiguity:{a.kind.value} is blocking", kind, [a.fragment_id] if a.fragment_id else [])
    if model.dof > 0:
        free = sorted({u for b in model.blocks for u in b.free})
        _gap(extraction, f"dof:{model.id}", "identifiability:free variables " + ", ".join(free),
             GapType.IDENTIFIABILITY, [model.id], importance=0.8)
    if model.identifiability.status in ("NON_IDENTIFIED", "PARTIALLY_IDENTIFIED"):
        _gap(extraction, f"ident:{model.id}", "identifiability:" + "; ".join(model.identifiability.verbal),
             GapType.PARAMETER, [model.id], importance=0.9)
    for c in extraction.conflicts:
        _gap(extraction, f"c:{c.id}", f"contradiction:{c.description}; do not average",
             GapType.CONTRADICTION, [x for x in (c.left_id, c.right_id) if x], importance=0.9)
    for i, a in enumerate(extraction.quantities):
        for b in extraction.quantities[i + 1:]:
            if a.role == b.role and a.value is not None and b.value is not None and (
                    a.qualifiers.currency != b.qualifiers.currency or
                    a.qualifiers.count != b.qualifiers.count):
                _gap(extraction, f"dim:{a.id}:{b.id}",
                     f"dimension:{a.role} has incompatible qualifiers {a.qualifiers} vs {b.qualifiers}",
                     GapType.UNIT, [a.id, b.id], importance=0.7)
    if any(d.get("table_header") is False for d in extraction.diagnostics):
        _gap(extraction, "table:header", "definition:table has no header; columns are not inferred from values",
             GapType.DEFINITION, [model.id], importance=0.8)
    if model.ladder.frontier == "L4":
        _gap(extraction, f"l4:{model.id}", "relation:signed influence is absent",
             GapType.RELATION, [model.id], importance=0.7)
    if model.ladder.frontier == "L8":
        _gap(extraction, f"l8:{model.id}", "parameter:holdout calibration and intervals are absent",
             GapType.PARAMETER, [model.id], importance=0.8)
    if not extraction.quantities and not extraction.formulas:
        _gap(extraction, f"empty:{model.id}",
             "definition:no model-bearing quantity or relation was found; add a located observation",
             GapType.DEFINITION, [model.id], importance=0.8)
    return extraction.gaps

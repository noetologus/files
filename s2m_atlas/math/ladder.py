"""Honest L0-L9 ladder. Scores are clipped; L8/L9 are never awarded by data presence."""
from __future__ import annotations
from ..s2m.context import find_id
from ..core.models import LadderLevel, LadderReport, Model
from ..core.provenance import provenance_ratio

WEIGHTS = (0.05, 0.05, 0.10, 0.10, 0.10, 0.15, 0.15, 0.15, 0.10, 0.05)


def ratio(a: float, b: float) -> float:
    if b <= 0:
        return 0.0
    return max(0.0, min(1.0, a / b))


def build(extraction, model: Model, formulas, constraints, unknowns, dof: int, over: int) -> LadderReport:
    n_facts = len(extraction.evidences)
    n_sources = len({str(e.fragment_id) for e in extraction.evidences})
    n_located = sum(1 for ev in extraction.evidences
                    if (f := find_id(extraction, "fragments", ev.fragment_id)) is not None and _valid(f))
    n_terms = len(extraction.terms)
    kinds = {t.get("pos") for t in extraction.terms}
    n_sorts = len({q.role for q in extraction.quantities})
    violations = 0
    # Graph: only model-bearing vertices; isolated means no equation/relation incidence.
    vertices = {q.symbol for q in extraction.quantities if q.symbol}
    edges = len(formulas) + len(extraction.relations)
    incident = set()
    for f in formulas:
        for qid in f.symbols:
            q = find_id(extraction, "quantities", qid)
            if q and q.symbol:
                incident.add(q.symbol)
    for r in extraction.relations:
        incident.update([str(r.source_id or ""), str(r.target_id or "")])
    n_isol = len([v for v in vertices if v not in incident])
    n_signed = sum(1 for r in extraction.relations if r.sign is not None)
    n_q = len(extraction.quantities)
    n_unit_known = sum(1 for q in extraction.quantities if q.unit_known or q.dimensionless_declared)
    n_eq = len(formulas)
    n_homog = sum(1 for f in formulas if f.filters.f1)
    n_laws = sum(1 for f in formulas if f.filters.passed)
    n_vars = len(unknowns)

    levels: list[LadderLevel] = []
    def add(level, score, passed, missing, action=""):
        levels.append(LadderLevel(level=level, score=max(0.0, min(1.0, score)),
                                  passed=bool(passed), missing=missing, action=action))
    add("L0", 0.5 * ratio(n_facts, 20) + 0.3 * ratio(n_sources, 3) + 0.2 * ratio(n_located, n_facts),
        n_facts >= 1 and n_sources >= 1 and n_located == n_facts, [] if n_located == n_facts else ["located"])
    add("L1", ratio(n_terms, 30) * (0.4 + 0.15 * len(kinds & {"noun", "verb", "adj", "adv"})),
        n_terms >= 5 and "noun" in kinds and "verb" in kinds, [] if n_terms >= 5 else ["terms"])
    add("L2", 0.6 * ratio(n_sorts, 3) + 0.4 * (1 - ratio(violations, max(1, n_sorts))),
        n_sorts >= 3 and violations == 0, [] if n_sorts >= 3 else ["sorts"])
    add("L3", 0.5 * ratio(edges, 3) + 0.5 * (1 - ratio(n_isol, max(1, len(vertices))) / 0.6),
        edges >= 3 and len(vertices) > 0 and n_isol / max(1, len(vertices)) < 0.6,
        [] if edges >= 3 else ["edges"])
    add("L4", ratio(n_signed, max(1, edges)), n_signed >= 3, [] if n_signed >= 3 else ["signed"])
    add("L5", 0.5 * ratio(n_unit_known, max(1, n_q)) + 0.5 * ratio(n_homog, max(1, n_eq)),
        n_unit_known == n_q and n_homog == n_eq and n_eq >= 1, [] if n_unit_known == n_q else ["units"])
    add("L6", ratio(n_laws, 1), n_laws >= 1, [] if n_laws else ["laws"])
    l7 = 0.0 if over > 0 else (1 - ratio(dof, max(1, n_vars)) if dof > 0 else 1.0)
    add("L7", l7, dof == 0 and over == 0 and n_vars > 0, [] if dof == 0 and over == 0 else ["dof"])
    # L8 and L9 require real holdout/provenance/intervals/estimator/updates.
    add("L8", 0.0, False, ["holdout", "method provenance", "intervals"], "OP-CAL")
    add("L9", 0.0, False, ["observer bound", "estimator", "updates"], "OP-ASS")
    for lv in levels:
        if lv.level == "L3":
            lv.actual = int(edges)
        elif lv.level == "L6":
            lv.actual = int(n_laws)
    index = sum(w * lv.score for w, lv in zip(WEIGHTS, levels))
    frontier = next((lv.level for lv in levels if not lv.passed), None)
    deficits = [{"level": lv.level, "missing": lv.missing, "score": lv.score} for lv in levels if not lv.passed]
    return LadderReport(levels=levels, frontier=frontier, index=round(index, 6), deficits=deficits)


def _valid(fragment) -> bool:
    try:
        fragment.locator.validate_against(fragment.raw)
        return True
    except Exception:
        return False

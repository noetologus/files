"""Export a ResearchPackage as a Synthesis bank.

Only leaf inputs receive default ranges.  A symbol that is the left-hand side
of an equation is an output and must never also carry ``in [a, b]``: Synthesis
reads that pair as a held constant plus a derivation and reports
``solution.conflict``.
"""
from __future__ import annotations

from ..core import handoff
from ..core.models import ResearchPackage
from ..s2m.entity_policy import classify_with_reason

# The envelope quota is 32 KiB: a long document can name more participants than
# a bank can carry, and a truncated list is honest where a refused bank is not.
MAX_ENTITIES = 40


def _entity_rows(pkg: ResearchPackage, limit: int = MAX_ENTITIES) -> list[dict]:
    rows = []
    for entity in pkg.entities[:limit]:
        cls, reason = classify_with_reason(entity.canonical_name)
        rows.append({"name": entity.canonical_name, "class": cls.value,
                     "reason": reason, "kind": entity.kind,
                     "identity": entity.identity_status})
    return rows


def _leaf_symbols(pkg: ResearchPackage) -> set[str]:
    lhs = {f.lhs for f in pkg.formulas if f.lhs}
    return {q.symbol for q in pkg.quantities if q.symbol and q.symbol not in lhs}


def to_bank(pkg: ResearchPackage) -> dict:
    by_symbol = {q.symbol: q for q in pkg.quantities if q.symbol}
    # A balance whose left side is measured is an implicit equation, not an
    # assignment: keeping the measured value as a constant and the same symbol
    # as an output is the solution.conflict pair this exporter must never emit.
    measured_balance = {
        f.lhs for f in pkg.formulas
        if f.lhs and f.law_type == "balance" and by_symbol.get(f.lhs) is not None
        and by_symbol[f.lhs].value is not None
    }
    lhs = {f.lhs for f in pkg.formulas if f.lhs and f.lhs not in measured_balance}
    leaves = _leaf_symbols(pkg)
    symbols: dict[str, dict] = {}
    for q in pkg.quantities:
        if not q.symbol:
            continue
        sym = {
            "id": q.symbol,
            "role": "output" if q.symbol in lhs else ("independent" if q.symbol in leaves else "parameter"),
            "value": q.value,
            "unit": q.unit_norm if q.unit_known else "",
            "given": q.value is not None,
            "range": False,
        }
        if q.symbol in leaves:
            lo = q.interval[0] if q.interval else None
            hi = q.interval[1] if q.interval else None
            if lo is None and hi is None:
                lo, hi = -10.0, 10.0
            sym.update({"min": lo, "max": hi, "range": True})
        symbols[q.symbol] = sym
    equations = [
        {"id": str(f.id), "lhs": f.lhs, "rhs": f.rhs,
         "target": "" if f.lhs in measured_balance else f.lhs,
         "kind": "implicit" if f.lhs in measured_balance else "law",
         "basis": f.basis, "level": f.formalization_level.value,
         "homogeneous": bool(f.filters.f1) if f.filters.passed else None}
        for f in pkg.formulas if f.lhs and f.rhs
    ]
    constraints = [
        {"id": str(c.id), "lhs": c.subject, "op": c.op or "<=",
         "rhs": c.bound if c.bound is not None else 0.0, "kind": c.kind}
        for c in pkg.constraints
    ]
    return {
        "schema": "u3ve.bank/1.2",
        "id": f"mathesis-{pkg.project_id}",
        "title": "Mathesis draft model",
        "symbols": symbols,
        "equations": equations,
        "constraints": constraints,
        # Additive (ADR-016): a reader that does not know entity classes ignores
        # the field; the one that does gets the class and the rule behind it.
        "entities": _entity_rows(pkg),
        "meta": {"project": str(pkg.project_id), "tier": pkg.tier.value,
                 "frontier": pkg.models[0].ladder.frontier if pkg.models else None,
                 "entities": len(pkg.entities),
                 "entities_shown": min(len(pkg.entities), MAX_ENTITIES)},
    }


def send_bank(pkg: ResearchPackage, *, now: int = 0) -> dict:
    return handoff.seal("bank", to_bank(pkg),
                        origin={"page": "mathesis", "action": "send-bank", "ts": now})


def _mir_entity(entity) -> dict:
    row = entity.model_dump(mode="json")
    cls, reason = classify_with_reason(entity.canonical_name)
    row["class"] = cls.value
    row["class_reason"] = reason
    return row


def to_mir(pkg: ResearchPackage) -> dict:
    formulas = []
    for f in pkg.formulas:
        row = f.model_dump(mode="json")
        # The consumer refuses an equation without an explicit dimensional
        # verdict; F1 is the verdict, and `None` means it was never measured.
        row["homogeneous"] = bool(f.filters.f1) if f.filters.passed else None
        formulas.append(row)
    return {
        "schema": "u3ve.mir/1.0",
        "project_id": str(pkg.project_id),
        "tier": pkg.tier.value,
        "models": [m.model_dump(mode="json") for m in pkg.models],
        "quantities": [q.model_dump(mode="json") for q in pkg.quantities],
        "formulas": formulas,
        "constraints": [c.model_dump(mode="json") for c in pkg.constraints],
        "conditions": [c.model_dump(mode="json") for c in pkg.conditions],
        "frames": [f.model_dump(mode="json") for f in pkg.frames],
        "relations": [r.model_dump(mode="json") for r in pkg.relations],
        "entities": [_mir_entity(e) for e in pkg.entities],
        "evidences": [e.model_dump(mode="json") for e in pkg.evidences],
        "rejected": pkg.rejected,
        "gaps": [g.model_dump(mode="json") for g in pkg.gaps],
    }


def to_evidence(pkg: ResearchPackage) -> dict:
    return {"schema": "u3ve.evidence/1.0", "items": [e.model_dump(mode="json") for e in pkg.evidences]}

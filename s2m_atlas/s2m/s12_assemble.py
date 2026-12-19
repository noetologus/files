"""S12: model assembly, DM, solving, identifiability and honest ladder."""
from __future__ import annotations
from pathlib import Path
from ..core.canonical import sha256_bytes
from ..core.models import ApplicabilityDomain, Assumption, IdentReport, Model, ValidationReport
from ..math.dm import decompose, invariants as dm_invariants
from ..math.identifiability import identify
from ..math.ladder import build as build_ladder
from ..math.planner import action_for
from ..math.solver import check_constraints, solve_square
from .context import Extraction


def assemble(extraction: Extraction) -> Model:
    formulas = extraction.formulas
    by_id = {q.id: q for q in extraction.quantities}
    unknowns = []
    for f in formulas:
        for qid in f.symbols:
            q = by_id.get(qid)
            if q and q.value is None and q.symbol and q.symbol not in unknowns:
                unknowns.append(q.symbol)
    known = {q.symbol: q.value for q in extraction.quantities if q.symbol and q.value is not None}
    factors = {q.symbol: q.unit_factor for q in extraction.quantities if q.symbol}
    known_si = {k: v * factors.get(k, 1.0) for k, v in known.items()}
    blocks, dof = decompose(formulas, extraction.quantities)
    over = sum(1 for b in blocks if b.kind == "over")
    values = dict(known)
    values_si = dict(known_si)
    residual = None
    failures = []
    square = [b for b in blocks if b.kind == "square"]
    if square and unknowns:
        # One square block is the common case; solve each connected square independently.
        for b in square:
            fs = [f for f in formulas if str(f.id) in b.equations]
            vals, res, status = solve_square(fs, b.unknowns, known_si, {u: 1.0 for u in b.unknowns})
            if status == "optimal":
                values.update({u: v / factors.get(u, 1.0) for u, v in vals.items()})
                residual = res if residual is None else max(residual, res)
            else:
                failures.append({"block": b.unknowns, "status": status, "residual": res})
    elif formulas and len(formulas) == len(unknowns):
        vals, res, status = solve_square(formulas, unknowns, known_si, {u: 1.0 for u in unknowns})
        if status == "optimal":
            values.update({u: v / factors.get(u, 1.0) for u, v in vals.items()}); residual = res
        else:
            failures.append({"block": unknowns, "status": status, "residual": res})
    # Publish solved values back to the quantities.
    for q in extraction.quantities:
        if q.symbol in values:
            q.value = values[q.symbol]
    ident = identify(formulas, unknowns, values)
    cons = check_constraints(extraction.constraints, values)
    objective = None
    for fr in extraction.frames:
        if fr.predicate == "objective":
            target = next((p for p in fr.participants if p.role == "target"), None)
            direction = next((p.text for p in fr.participants if p.role == "direction"), None)
            objective = {"target": target.text if target else None, "direction": direction}
    provenance = []
    for name, value in values.items():
        q = next((x for x in extraction.quantities if x.symbol == name), None)
        provenance.append({
            "symbol": name, "value": value,
            "sourceId": str(q.provenance_ids[0]) if q and q.provenance_ids else None,
            "span": ({"start": q.locator.start, "end": q.locator.end, "quote": q.locator.quote}
                     if q and q.locator else None),
        })
    engine_path = Path(__file__).resolve().parents[1] / "math" / "solver.py"
    engine_sha = sha256_bytes(engine_path.read_bytes()) if engine_path.exists() else ""
    feasible = not failures and all(c.get("ok") is not False for c in cons)
    assumptions = []
    for c in extraction.constraints:
        if c.op in ("<", ">"):
            assumptions.append(Assumption(
                statement=f"strict inequality {c.subject} {c.op} {c.bound} is checked pointwise",
                basis="TZ 8.7", locator=c.locator, risk="low"))
    model = Model(
        id=extraction.new_id("model", "primary"), project_id=extraction.project_id,
        family="algebraic", variables=[by_id[q].id for q in []],
        equations=[f.id for f in formulas], constraints=[c.id for c in extraction.constraints],
        dof=dof, blocks=blocks, identifiability=ident,
        applicability=ApplicabilityDomain(), validation=ValidationReport(ok=not failures),
        values=values, residual=residual, objective=objective,
        solution_provenance=provenance,
        engine={"id": "builtin", "version": "25.0.0", "sha256": engine_sha},
        solver_params={"maxIter": 60, "tol": 1e-8, "lambdaMin": 1e-3,
                       "lambdaMax": 1.0, "grid": [8, 12, 24, 42, 84, 120]},
        assumptions=assumptions, feasible=feasible,
    )
    model.variables = [q.id for q in extraction.quantities if q.symbol in unknowns]
    model.parameters = [q.id for q in extraction.quantities if q.symbol in known]
    ladder = build_ladder(extraction, model, formulas, extraction.constraints, unknowns, dof, over)
    model.ladder = ladder
    extraction.diagnostics.append({"stage": "S12", "unknowns": unknowns, "known": known,
                                   "dof": dof, "over": over, "failures": failures,
                                   "constraint_checks": cons,
                                   "dm": dm_invariants(blocks, dof, len(unknowns), len(formulas)),
                                   "action": action_for(ladder.frontier)})
    return model

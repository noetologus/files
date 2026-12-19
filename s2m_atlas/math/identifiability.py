"""SVD-based identifiability with verbalised null directions."""
from __future__ import annotations
import numpy as np
from ..core.models import Formula, IdentReport
from .solver import eval_ast


def identify(formulas: list[Formula], unknowns: list[str], values: dict[str, float]) -> IdentReport:
    if not formulas or not unknowns:
        return IdentReport(status="UNDEFINED")
    base = {u: values.get(u, 1.0) for u in unknowns}
    base.update({k: v for k, v in values.items() if k not in unknowns})

    def residual(f: Formula, vals: dict[str, float]) -> float:
        return float(vals.get(f.lhs, 0.0) - eval_ast(f.ast, vals))

    jac = np.zeros((len(formulas), len(unknowns)))
    for j, u in enumerate(unknowns):
        h = 1e-6 * max(1.0, abs(base.get(u, 0.0)))
        vp = dict(base); vp[u] = base.get(u, 0.0) + h
        vm = dict(base); vm[u] = base.get(u, 0.0) - h
        for i, f in enumerate(formulas):
            jac[i, j] = (residual(f, vp) - residual(f, vm)) / (2 * h)
    try:
        _, s, vh = np.linalg.svd(jac, full_matrices=True)
    except np.linalg.LinAlgError:
        return IdentReport(status="UNTESTABLE")
    s = np.atleast_1d(s)
    smax = float(s[0]) if s.size else 0.0
    rank = int(np.sum(s > 1e-6 * smax)) if smax else 0
    null = []
    for i in range(rank, vh.shape[0]):
        vec = [float(x) for x in vh[i]]
        null.append(vec)
    if not null:
        return IdentReport(status="IDENTIFIED", intervals={u: "finite" for u in unknowns})
    verbal = []
    for vec in null:
        terms = [f"{unknowns[i]}:{vec[i]:+.3f}" for i in range(min(len(vec), len(unknowns))) if abs(vec[i]) > 1e-6]
        verbal.append("indistinguishable combination: " + ", ".join(terms))
    return IdentReport(status="PARTIALLY_IDENTIFIED" if len(null) < len(unknowns) else "NON_IDENTIFIED",
                       null_directions=null, verbal=verbal,
                       intervals={u: "unbounded" for u in unknowns})


def sensitivity(derivative: float, value: float, unit_scale: float = 1.0) -> dict:
    """A unit-scaled sensitivity, never an absolute 0.01 step."""
    step = max(1e-12, abs(unit_scale))
    return {"derivative": derivative, "step": step,
            "relative": derivative * step / max(abs(value), 1e-12)}


def profile_interval(values: list[float], chi2: list[float], threshold: float = 3.84) -> dict:
    """Profile-likelihood interval; a fully passing domain is explicitly unbounded."""
    if not values or len(values) != len(chi2):
        return {"status": "UNTESTABLE", "interval": None}
    best = min(chi2)
    keep = [v for v, c in zip(values, chi2) if c - best <= threshold]
    if len(keep) == len(values):
        return {"status": "unbounded", "interval": None,
                "verdict": "data do not constrain the quantity"}
    return {"status": "bounded", "interval": (min(keep), max(keep))}

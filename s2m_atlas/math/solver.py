"""Damped Newton solver plus exact linear path. Failures are data, not runtime errors."""
from __future__ import annotations
import math
import numpy as np
from ..core.models import Formula
from ..core.numeric import as_constant
from .constraints import evaluate as evaluate_constraint


def eval_ast(ast: dict, values: dict[str, float]) -> float:
    op = ast.get("op")
    if op == "var":
        name = ast.get("name")
        const = as_constant(name)
        return const if const is not None else float(values.get(name, 0.0))
    args = [eval_ast(a, values) for a in ast.get("args", [])]
    if op == "+":
        return sum(args)
    if op == "-":
        return args[0] - sum(args[1:])
    if op == "*":
        out = 1.0
        for a in args:
            out *= a
        return out
    if op == "/":
        out = args[0]
        for a in args[1:]:
            out /= a
        return out
    if op == "^":
        return args[0] ** (args[1] if len(args) > 1 else 1)
    if op == "exp":
        return math.exp(args[0])
    return 0.0


def _linear(ast: dict, unknowns: list[str], values: dict[str, float]):
    """Return (coeff dict, constant) if the AST is linear in unknowns, else None."""
    op = ast.get("op")
    if op == "var":
        name = ast.get("name")
        if name in unknowns:
            return {name: 1.0}, 0.0
        const = as_constant(name)
        return {}, const if const is not None else float(values.get(name, 0.0))
    args = ast.get("args", [])
    if op in ("+", "-"):
        coeff: dict[str, float] = {}
        const = 0.0
        for i, a in enumerate(args):
            got = _linear(a, unknowns, values)
            if got is None:
                return None
            sign = 1.0 if op == "+" or i == 0 else -1.0
            for k, v in got[0].items():
                coeff[k] = coeff.get(k, 0.0) + sign * v
            const += sign * got[1]
        return coeff, const
    if op == "*":
        consts: list[float] = []
        lin = None
        for a in args:
            got = _linear(a, unknowns, values)
            if got is None:
                return None
            c, b = got
            if c:
                if lin is not None:
                    return None
                lin = (c, b)
            else:
                consts.append(b)
        scale = 1.0
        for c in consts:
            scale *= c
        if lin is None:
            return {}, scale
        return {k: v * scale for k, v in lin[0].items()}, lin[1] * scale
    if op == "/" and len(args) == 2:
        a = _linear(args[0], unknowns, values)
        b = _linear(args[1], unknowns, values)
        if a is None or b is None or b[0] or abs(b[1]) < 1e-300:
            return None
        return {k: v / b[1] for k, v in a[0].items()}, a[1] / b[1]
    return None


def _solve_linear(formulas: list[Formula], unknowns: list[str], known: dict[str, float]):
    rows, rhs = [], []
    for f in formulas:
        lh = _linear({"op": "var", "name": f.lhs}, unknowns, known)
        rh = _linear(f.ast, unknowns, known)
        if lh is None or rh is None:
            return None
        coeff = dict(lh[0])
        for k, v in rh[0].items():
            coeff[k] = coeff.get(k, 0.0) - v
        rows.append([coeff.get(u, 0.0) for u in unknowns])
        rhs.append(rh[1] - lh[1])
    try:
        return np.linalg.solve(np.array(rows, dtype=float), np.array(rhs, dtype=float))
    except np.linalg.LinAlgError:
        return None


def _residuals(formulas: list[Formula], unknowns: list[str], values: dict[str, float]) -> np.ndarray:
    out = []
    for f in formulas:
        out.append(values.get(f.lhs, 0.0) - eval_ast(f.ast, values))
    return np.array(out, dtype=float)


def failure_map(status: str) -> dict:
    """Stable failure codes; bound-active stall is not a singular Jacobian."""
    table = {
        "optimal": None,
        "not-square": "not_square",
        "singular": "singular_jacobian",
        "line-search-failed": "line_search_failed",
        "max-iterations": "max_iterations",
        "bound-stall": "bound_active_stall",
        "unbounded": "unbounded",
    }
    return {"status": status, "code": table.get(status, status),
            "bound_active": status == "bound-stall",
            "singular": status == "singular"}


def solve_square(formulas: list[Formula], unknowns: list[str], known: dict[str, float],
                 initial: dict[str, float] | None = None,
                 bounds: dict[str, tuple[float, float]] | None = None,
                 grid: int = 8) -> tuple[dict[str, float], float, str]:
    if not formulas or len(formulas) != len(unknowns):
        return {}, math.inf, "not-square"
    values = dict(known)
    linear = _solve_linear(formulas, unknowns, known)
    if linear is not None:
        vals = {u: float(linear[i]) for i, u in enumerate(unknowns)}
        values.update(vals)
        return vals, float(np.linalg.norm(_residuals(formulas, unknowns, values))), "optimal"
    for u in unknowns:
        values.setdefault(u, (initial or {}).get(u, 1.0))
    x = np.array([values[u] for u in unknowns], dtype=float)
    for _ in range(60):
        values.update(dict(zip(unknowns, x)))
        f = _residuals(formulas, unknowns, values)
        norm = float(np.linalg.norm(f))
        if norm < 1e-8:
            return dict(zip(unknowns, map(float, x))), norm, "optimal"
        jac = np.zeros((len(formulas), len(unknowns)))
        for j, u in enumerate(unknowns):
            h = 1e-6 * max(1.0, abs(x[j]))
            xp = x.copy(); xp[j] += h
            values.update(dict(zip(unknowns, xp)))
            fp = _residuals(formulas, unknowns, values)
            jac[:, j] = (fp - f) / h
        try:
            step = np.linalg.solve(jac, -f)
        except np.linalg.LinAlgError:
            return {}, norm, "singular"
        lam = 1.0
        accepted = False
        while lam >= 1e-3:
            trial = x + lam * step
            if bounds:
                for j, u in enumerate(unknowns):
                    lo, hi = bounds.get(u, (-math.inf, math.inf))
                    if trial[j] < lo or trial[j] > hi:
                        # A bound-active stall is reported separately from a
                        # singular Jacobian; the point is never silently clamped.
                        return {}, norm, "bound-stall"
            values.update(dict(zip(unknowns, trial)))
            if np.linalg.norm(_residuals(formulas, unknowns, values)) < norm:
                x = trial
                accepted = True
                break
            lam /= 2
        if not accepted:
            return {}, norm, "line-search-failed"
    values.update(dict(zip(unknowns, x)))
    return dict(zip(unknowns, map(float, x))), float(np.linalg.norm(_residuals(formulas, unknowns, values))), "max-iterations"


def check_constraints(constraints, values: dict[str, float]) -> list[dict]:
    out = []
    for c in constraints:
        result = evaluate_constraint(c, values)
        result["id"] = str(c.id)
        out.append(result)
    return out

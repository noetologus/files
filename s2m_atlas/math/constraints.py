"""Constraint evaluation with the TZ 8.7 contract.

An unknown operator is E-OP, never a silent ``!=``.  Equality uses a mixed
absolute/relative tolerance because an absolute 1e-8 is unreachable for
quantities around 1e6.  Every result carries the violation magnitude and the
source locator when one is available.
"""
from __future__ import annotations

from typing import Iterable

OPS = {"<", ">", "<=", ">=", "==", "!="}


def tolerance(lhs: float, rhs: float) -> float:
    return 1e-9 + 1e-9 * max(abs(lhs), abs(rhs))


def _get(values: dict, key: str | None):
    return None if key is None else values.get(key)


def _field(obj, name: str, default=None):
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _locator(obj):
    loc = _field(obj, "locator")
    if loc is None:
        return None
    return {"start": getattr(loc, "start", None), "end": getattr(loc, "end", None),
            "quote": getattr(loc, "quote", None)}


def _compare(lhs: float, rhs: float, op: str) -> bool | None:
    if op == "<":
        return lhs < rhs
    if op == ">":
        return lhs > rhs
    if op == "<=":
        return lhs <= rhs + tolerance(lhs, rhs)
    if op == ">=":
        return lhs >= rhs - tolerance(lhs, rhs)
    if op == "==":
        return abs(lhs - rhs) <= tolerance(lhs, rhs)
    if op == "!=":
        return abs(lhs - rhs) > tolerance(lhs, rhs)
    return None


def evaluate(constraint, values: dict[str, float],
             samples: Iterable[dict[str, float]] | None = None) -> dict:
    kind = _field(constraint, "kind")
    subject = _field(constraint, "subject")
    op = _field(constraint, "op", "")
    bound = _field(constraint, "bound")
    lhs = _get(values, subject)
    out = {"constraint": subject, "kind": kind, "ok": None, "status": "unresolved",
           "locator": _locator(constraint), "violation": None}
    if kind == "bounded":
        if op not in OPS:
            return {**out, "status": "error", "code": "E-OP", "op": op}
        if lhs is None or bound is None:
            return out
        rhs = float(bound)
        ok = _compare(float(lhs), rhs, op)
        violation = 0.0 if ok else abs(float(lhs) - rhs)
        return {**out, "ok": bool(ok), "status": "checked", "lhs": lhs, "rhs": rhs,
                "violation": violation, "tolerance": tolerance(float(lhs), rhs)}
    if kind == "monotone":
        wrt = _field(constraint, "wrt")
        direction = _field(constraint, "direction")
        if not samples or direction not in (-1, 1):
            return {**out, "status": "needs_samples"}
        pts = [s for s in samples if subject in s and wrt in s]
        pts.sort(key=lambda s: s[wrt])
        worst = 0.0
        for a, b in zip(pts, pts[1:]):
            if b[wrt] == a[wrt]:
                continue
            delta = (b[subject] - a[subject]) * direction
            worst = min(worst, delta)
            if delta < -1e-9:
                return {**out, "ok": False, "status": "violated", "pair": [a, b],
                        "violation": abs(delta)}
        return {**out, "ok": len(pts) >= 2,
                "status": "checked" if len(pts) >= 2 else "needs_samples",
                "violation": abs(worst)}
    if kind == "proportional":
        wrt = _field(constraint, "wrt")
        if not samples or not wrt:
            return {**out, "status": "needs_samples"}
        ratios = [s[subject] / s[wrt] for s in samples
                  if subject in s and s.get(wrt) not in (None, 0)]
        if len(ratios) < 2:
            return {**out, "status": "needs_samples"}
        spread = max(ratios) - min(ratios)
        tol = 1e-6 * max(1.0, max(abs(r) for r in ratios))
        return {**out, "ok": spread <= tol, "status": "checked", "ratios": ratios,
                "violation": max(0.0, spread - tol)}
    if kind == "limit":
        target = _field(constraint, "wrt")
        if lhs is None or _get(values, target) is None:
            return out
        rhs = values[target]
        ok = float(lhs) <= rhs + tolerance(float(lhs), rhs)
        return {**out, "ok": ok, "status": "checked",
                "violation": 0.0 if ok else float(lhs) - rhs}
    if kind == "exclusive":
        excluded = _field(constraint, "unit", "")
        return {**out, "ok": bool(excluded), "status": "structural", "excluded": excluded}
    return out

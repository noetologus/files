"""Honest LP boundary handling.

No invented +-1e6 domain.  Strict inequalities are unsupported rather than
silently routed to a nonlinear branch; an unbounded objective is a verdict.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .constraints import OPS


@dataclass
class LinearProblem:
    sense: str
    objective: dict[str, float]
    constraints: list[dict] = field(default_factory=list)
    bounds: dict[str, tuple[float, float]] = field(default_factory=dict)
    assumptions: list[dict] = field(default_factory=list)


def _coeff(token: str) -> tuple[float, str] | None:
    m = re.fullmatch(r"([-+]?\d*\.?\d*)\*?([A-Za-z][A-Za-z0-9_]*)", token.strip())
    if not m:
        return None
    raw = m.group(1)
    value = 1.0 if raw in ("", "+") else -1.0 if raw == "-" else float(raw)
    return value, m.group(2)


def parse_linear(text: str) -> LinearProblem:
    sense = "max" if re.search(r"(?i)максимиз|maximi[sz]", text) else "min"
    obj_text = text
    m = re.search(r"(?i)(?:максимизировать|минимизировать|maximi[sz]e|minimi[sz]e)\s+(.+?)(?:\s+при\b|\s+subject\s+to\b|[,;]|$)", text)
    if m:
        obj_text = m.group(1)
    objective: dict[str, float] = {}
    for token in re.split(r"\s*\+\s*", obj_text.strip()):
        got = _coeff(token)
        if got:
            objective[got[1]] = objective.get(got[1], 0.0) + got[0]
    problem = LinearProblem(sense=sense, objective=objective)
    for m in re.finditer(r"([A-Za-z][A-Za-z0-9_]*)\s*(?:в|in)\s*\[\s*([-+]?\d+(?:\.\d+)?)\s*,\s*([-+]?\d+(?:\.\d+)?)\s*\]", text):
        problem.bounds[m.group(1)] = (float(m.group(2)), float(m.group(3)))
    for m in re.finditer(r"([A-Za-z][A-Za-z0-9_]*)\s*(<=|>=|<|>|==|!=)\s*([-+]?\d+(?:\.\d+)?)", text):
        problem.constraints.append({"lhs": {m.group(1): 1.0}, "op": m.group(2),
                                    "rhs": float(m.group(3)), "quote": m.group(0)})
    for m in re.finditer(r"([A-Za-z][A-Za-z0-9_]*)\s*\+\s*([A-Za-z][A-Za-z0-9_]*)\s*(<=|>=|<|>)\s*([-+]?\d+(?:\.\d+)?)", text):
        problem.constraints.append({"lhs": {m.group(1): 1.0, m.group(2): 1.0},
                                    "op": m.group(3), "rhs": float(m.group(4)),
                                    "quote": m.group(0)})
    return problem


def solve(problem: LinearProblem) -> dict:
    for c in problem.constraints:
        if c["op"] not in OPS:
            return {"status": "error", "code": "E-OP", "op": c["op"]}
        if c["op"] in ("<", ">"):
            return {"status": "unsupported_strict_inequality",
                    "reason": "LP boundary is strict; an explicit epsilon or mixed-integer model is required",
                    "constraint": c, "assumptions": problem.assumptions}
    if problem.sense == "max":
        for var in problem.objective:
            hi = problem.bounds.get(var, (None, None))[1]
            if hi is None:
                return {"status": "unbounded", "variable": var,
                        "reason": "no finite upper bound; add an Assumption with a source locator",
                        "assumptions": problem.assumptions}
    return {"status": "bounded", "problem": problem, "assumptions": problem.assumptions}


def from_bank(bank: dict) -> dict:
    for c in bank.get("constraints", []):
        if c.get("op") not in OPS:
            return {"status": "rejected", "code": "E-OP", "constraint": c,
                    "reason": "unknown operator is not interpreted as !="}
    return {"status": "accepted", "constraints": len(bank.get("constraints", []))}

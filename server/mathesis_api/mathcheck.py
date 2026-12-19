"""Symbolic and dimensional checks for a Mathesis bank.

This is deliberately a verifier, not a second model generator: it never invents
an equation. It answers three questions the browser core cannot answer cheaply:
does the expression parse, do both sides carry the same dimension, and can the
declared bounds/constraints be satisfied at all?
"""
from __future__ import annotations

import math
import re
from typing import Any

import sympy as sp
from sympy.parsing.sympy_parser import convert_xor, parse_expr, standard_transformations

from .units import dimension, parse_unit, ureg

TRANSFORMS = standard_transformations + (convert_xor,)
_FUNC_ALIASES = {
    "max": "Max", "min": "Min", "abs": "Abs", "ln": "log",
    "arcsin": "asin", "arccos": "acos", "arctan": "atan",
}
_LOCAL = {
    "Max": sp.Max, "Min": sp.Min, "Abs": sp.Abs, "exp": sp.exp, "log": sp.log,
    "sqrt": sp.sqrt, "sin": sp.sin, "cos": sp.cos, "tan": sp.tan,
    "asin": sp.asin, "acos": sp.acos, "atan": sp.atan, "sign": sp.sign,
}
_DIMENSIONLESS = ureg.dimensionless


def _clean_expr(text: str) -> str:
    value = str(text or "").strip()
    value = re.sub(r"\b(max|min|abs|ln|arcsin|arccos|arctan)\s*\(", lambda m: _FUNC_ALIASES[m.group(1)] + "(", value, flags=re.I)
    value = value.replace("^", "**")
    return value


def parse_expression(text: str) -> sp.Expr:
    return parse_expr(_clean_expr(text), local_dict=_LOCAL, transformations=TRANSFORMS, evaluate=False)


def _key(unit: Any) -> tuple[tuple[str, int], ...] | None:
    if unit is None:
        return None
    return tuple(sorted((str(key), int(power)) for key, power in unit.dimensionality.items()))


def _dim(expr: sp.Expr, symbols: dict[str, Any]) -> Any:
    if expr.is_Number:
        return _DIMENSIONLESS
    if expr.is_Symbol:
        return symbols.get(str(expr))
    if isinstance(expr, sp.Add):
        dims = [_dim(arg, symbols) for arg in expr.args]
        known = [d for d in dims if d is not None]
        if len(known) != len(dims):
            return None
        return known[0] if all(_key(d) == _key(known[0]) for d in known) else None
    if isinstance(expr, sp.Mul):
        result = _DIMENSIONLESS
        for arg in expr.args:
            part = _dim(arg, symbols)
            if part is None:
                return None
            result = result * part
        return result
    if isinstance(expr, sp.Pow):
        base = _dim(expr.base, symbols)
        exponent = expr.exp
        if base is None or not exponent.is_number:
            return None
        try:
            power = float(exponent)
            if power.is_integer():
                power = int(power)
            return base ** power
        except Exception:
            return None
    if isinstance(expr, (sp.Max, sp.Min, sp.Abs)):
        dims = [_dim(arg, symbols) for arg in expr.args]
        known = [d for d in dims if d is not None]
        if len(known) != len(dims):
            return None
        return known[0] if all(_key(d) == _key(known[0]) for d in known) else None
    if isinstance(expr, sp.Function):
        name = expr.func.__name__.lower()
        args = [_dim(arg, symbols) for arg in expr.args]
        if any(arg is None for arg in args):
            return None
        if name in {"exp", "log", "sin", "cos", "tan", "asin", "acos", "atan"}:
            if any(_key(arg) != _key(_DIMENSIONLESS) for arg in args):
                return None
            return _DIMENSIONLESS
        return _DIMENSIONLESS if all(_key(arg) == _key(_DIMENSIONLESS) for arg in args) else None
    return None


def _symbol_units(bank: dict) -> tuple[dict[str, Any], list[dict]]:
    symbols: dict[str, Any] = {}
    diagnostics: list[dict] = []
    for name, raw in (bank.get("symbols") or {}).items():
        unit, error = parse_unit((raw or {}).get("unit"))
        if unit is None:
            diagnostics.append({
                "code": "units.unknown", "level": "warning", "symbol": name,
                "message": error or f"unknown unit on {name}",
            })
            continue
        symbols[name] = unit
    return symbols, diagnostics


def _z3_number(value: Any) -> float | None:
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except Exception:
        return None


def _to_z3(expr: sp.Expr, variables: dict[str, Any], z3: Any) -> Any | None:
    """Convert a linear expression to Z3. Return None when the form is unsupported."""
    if expr.is_Number:
        return z3.RealVal(str(expr))
    if expr.is_Symbol:
        return variables.get(str(expr))
    if isinstance(expr, sp.Add):
        parts = [_to_z3(arg, variables, z3) for arg in expr.args]
        if any(part is None for part in parts):
            return None
        result = parts[0]
        for part in parts[1:]:
            result = result + part
        return result
    if isinstance(expr, sp.Mul):
        numeric = [arg for arg in expr.args if arg.is_Number]
        others = [arg for arg in expr.args if not arg.is_Number]
        if len(others) != 1:
            return None
        inner = _to_z3(others[0], variables, z3)
        if inner is None:
            return None
        factor = sp.Mul(*numeric) if numeric else sp.Integer(1)
        return inner * z3.RealVal(str(factor))
    return None


def _feasibility(bank: dict, symbols: dict[str, Any]) -> dict:
    """Optional Z3 pass for linear constraints plus declared symbol bounds."""
    result = {"checked": 0, "ok": True, "errors": []}
    try:
        import z3  # type: ignore
    except Exception:
        result["skipped"] = "z3-solver not installed"
        return result
    solver = z3.Solver()
    variables: dict[str, Any] = {}
    for name in symbols:
        variables[name] = z3.Real(name)
        raw = (bank.get("symbols") or {}).get(name) or {}
        # Output min/max are finite JSON placeholders (often 0/0), not a real
        # feasible box. Only leaf inputs and independent axes carry bounds.
        if raw.get("role") == "output" or raw.get("range") is False:
            continue
        lo, hi = _z3_number(raw.get("min")), _z3_number(raw.get("max"))
        if lo is not None:
            solver.add(variables[name] >= z3.RealVal(str(lo)))
        if hi is not None:
            solver.add(variables[name] <= z3.RealVal(str(hi)))
    for constraint in bank.get("constraints") or []:
        lhs, rhs = constraint.get("lhs"), constraint.get("rhs")
        op = constraint.get("op") or "=="
        if not lhs or not rhs:
            continue
        try:
            left = _to_z3(parse_expression(lhs), variables, z3)
            right = _to_z3(parse_expression(rhs), variables, z3)
        except Exception:
            continue
        if left is None or right is None:
            continue
        mapping = {
            "<=": left <= right, "<": left < right, ">=": left >= right,
            ">": left > right, "==": left == right, "=": left == right,
            "!=": left != right,
        }
        if op not in mapping:
            continue
        solver.add(mapping[op])
        result["checked"] += 1
    if result["checked"]:
        verdict = solver.check()
        if verdict == z3.unsat:
            result["ok"] = False
            result["errors"].append({
                "code": "math.infeasible", "level": "error",
                "message": "declared bounds and linear constraints are unsatisfiable",
            })
    return result


def validate_bank(bank: dict | None) -> dict:
    diagnostics: list[dict] = []
    if not isinstance(bank, dict):
        return {
            "ok": False,
            "diagnostics": [{"code": "bank.missing", "level": "error", "message": "no bank supplied"}],
            "units": {"consistent": False, "checked": 0, "errors": []},
            "equations": {"checked": 0, "parsed": 0, "errors": []},
            "conflicts": [],
        }
    symbols, unit_diagnostics = _symbol_units(bank)
    diagnostics.extend(unit_diagnostics)

    equations = bank.get("equations") or []
    targets: set[str] = set()
    for equation in equations:
        target = equation.get("target") or equation.get("lhs")
        if target:
            targets.add(str(target))

    conflicts: list[dict] = []
    for name in sorted(targets):
        raw = (bank.get("symbols") or {}).get(name) or {}
        if raw.get("range") is not False:
            conflict = {
                "code": "solution.conflict", "level": "error", "symbol": name,
                "message": f"{name} is an equation target but is exported with a range; Synthesis reads it as a held constant",
            }
            diagnostics.append(conflict)
            conflicts.append(conflict)
        if raw.get("role") not in {None, "output", "variable"}:
            diagnostics.append({
                "code": "bank.role", "level": "warning", "symbol": name,
                "message": f"{name} is an equation target but role is {raw.get('role')!r}",
            })

    equation_errors: list[dict] = []
    checked = parsed = 0
    for equation in equations:
        lhs, rhs = equation.get("lhs"), equation.get("rhs")
        if not lhs or not rhs:
            continue
        checked += 1
        try:
            left = parse_expression(lhs)
            right = parse_expression(rhs)
            parsed += 1
        except Exception as exc:
            error = {
                "code": "math.parse", "level": "error", "equation": equation.get("id"),
                "message": f"cannot parse equation: {exc}",
            }
            diagnostics.append(error)
            equation_errors.append(error)
            continue
        unknown = sorted({str(s) for s in (left.free_symbols | right.free_symbols)} - set(symbols))
        if unknown:
            diagnostics.append({
                "code": "math.unknown-symbol", "level": "warning", "equation": equation.get("id"),
                "message": "symbols outside the bank: " + ", ".join(unknown),
            })
        left_dim, right_dim = _dim(left, symbols), _dim(right, symbols)
        if left_dim is not None and right_dim is not None and _key(left_dim) != _key(right_dim):
            error = {
                "code": "units.constraint", "level": "error", "equation": equation.get("id"),
                "message": f"equation sides disagree: {left_dim.dimensionality} vs {right_dim.dimensionality}",
            }
            diagnostics.append(error)
            equation_errors.append(error)

    for constraint in bank.get("constraints") or []:
        lhs, rhs = constraint.get("lhs"), constraint.get("rhs")
        if not lhs or not rhs:
            continue
        checked += 1
        try:
            left, right = parse_expression(lhs), parse_expression(rhs)
            parsed += 1
        except Exception as exc:
            error = {
                "code": "math.parse", "level": "error", "constraint": constraint.get("id"),
                "message": f"cannot parse constraint: {exc}",
            }
            diagnostics.append(error)
            equation_errors.append(error)
            continue
        left_dim, right_dim = _dim(left, symbols), _dim(right, symbols)
        if left_dim is not None and right_dim is not None and _key(left_dim) != _key(right_dim):
            error = {
                "code": "units.constraint", "level": "error", "constraint": constraint.get("id"),
                "message": f"constraint sides disagree: {left_dim.dimensionality} vs {right_dim.dimensionality}",
            }
            diagnostics.append(error)
            equation_errors.append(error)

    feasibility = _feasibility(bank, symbols)
    diagnostics.extend(feasibility.get("errors", []))

    errors = [d for d in diagnostics if d.get("level") == "error"]
    return {
        "ok": not errors,
        "diagnostics": diagnostics,
        "units": {
            "consistent": not any(d.get("code") == "units.constraint" for d in errors),
            "checked": len(symbols),
            "errors": [d for d in errors if d.get("code") == "units.constraint"],
        },
        "equations": {"checked": checked, "parsed": parsed, "errors": equation_errors},
        "conflicts": conflicts,
        "feasibility": feasibility,
    }

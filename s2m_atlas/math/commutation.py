"""Measured non-commutativity of minimisation and reconciliation.

The experiment is deliberately small and deterministic: duplicate equations
with the same left-hand side are either dropped by minimisation or split into
alternatives by reconciliation.  The two orders do not commute, and the result
records the actual structures and measured loss.
"""
from __future__ import annotations

import copy
from typing import Any

from ..core.canonical import canonical_json, sha256_text


def _digest(value: Any) -> str:
    return sha256_text(canonical_json(value))


def minimize(structure: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    out = copy.deepcopy(structure)
    kept: dict[str, dict[str, Any]] = {}
    dropped: list[dict[str, Any]] = []
    for eq in out.get("equations", []):
        lhs = str(eq.get("lhs"))
        current = kept.get(lhs)
        if current is None:
            kept[lhs] = eq
            continue
        if eq.get("alternative"):
            kept[f"{lhs}#{eq.get('rhs')}"] = eq
            continue
        current_support = int(current.get("support", 0))
        new_support = int(eq.get("support", 0))
        if new_support > current_support:
            dropped.append(current)
            kept[lhs] = eq
        else:
            dropped.append(eq)
    out["equations"] = list(kept.values())
    loss = {"dropped": len(dropped), "kept": len(out["equations"]), "digest": _digest(out)}
    return out, loss


def reconcile(structure: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    out = copy.deepcopy(structure)
    groups: dict[str, list[dict[str, Any]]] = {}
    for eq in out.get("equations", []):
        groups.setdefault(str(eq.get("lhs")), []).append(eq)
    equations: list[dict[str, Any]] = []
    assumptions: list[str] = []
    for lhs, group in groups.items():
        if len(group) == 1:
            equations.append(group[0])
            continue
        for eq in group:
            split = dict(eq)
            split["alternative"] = True
            split["assumption"] = f"competing definition of {lhs} retained; no averaging"
            equations.append(split)
        assumptions.append(f"{lhs}:{len(group)} competing definitions")
    out["equations"] = equations
    info = {"alternatives": len(equations), "assumptions": assumptions, "digest": _digest(out)}
    return out, info


def run_experiment(structure: dict[str, Any] | None = None) -> dict[str, Any]:
    source = structure or {
        "equations": [
            {"lhs": "throughput", "rhs": "capacity*load_factor", "support": 3},
            {"lhs": "throughput", "rhs": "measured_output/period", "support": 2},
            {"lhs": "cost", "rhs": "unit_cost*volume", "support": 2},
        ],
        "constraints": [{"lhs": "load_factor", "op": "<=", "rhs": "1"}],
    }
    min_first, min_loss = minimize(source)
    min_then_rec, rec_after_min = reconcile(min_first)
    rec_first, rec_info = reconcile(source)
    rec_then_min, min_after_rec = minimize(rec_first)
    same = canonical_json(min_then_rec) == canonical_json(rec_then_min)
    return {
        "source": source,
        "orders": {
            "minimize_then_reconcile": {"structure": min_then_rec, "min_loss": min_loss,
                                        "reconcile": rec_after_min},
            "reconcile_then_minimize": {"structure": rec_then_min, "reconcile": rec_info,
                                        "min_loss": min_after_rec},
        },
        "measured_loss": {
            "minimize_then_reconcile": len(min_then_rec.get("equations", [])),
            "reconcile_then_minimize": len(rec_then_min.get("equations", [])),
        },
        "commutes": same,
        "verdict": "NONCOMMUTATIVE" if not same else "COMMUTATIVE",
        "source_digest": _digest(source),
        "min_then_rec_digest": _digest(min_then_rec),
        "rec_then_min_digest": _digest(rec_then_min),
    }

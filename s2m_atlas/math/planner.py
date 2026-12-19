"""Deficit planner: one named, addressed action at a time."""
from __future__ import annotations

REGISTRY = [
    ("OP-CQ", "formulate questions", "cqs", 0.9, 1, "L0"),
    ("OP-ING", "collect located facts", "evidence", 0.8, 3, "L0"),
    ("OP-LEX", "extend lexicon", "terms", 0.7, 2, "L1"),
    ("OP-ONT", "type sorts", "sorts", 0.8, 2, "L2"),
    ("OP-GRAPH", "link entities", "graph", 0.7, 2, "L3"),
    ("OP-SIGN", "justify signs", "signed", 0.8, 1, "L4"),
    ("OP-UNIT", "units and roles", "quantities", 0.8, 2, "L5"),
    ("OP-BAL", "balances", "laws", 0.9, 2, "L6"),
    ("OP-CLO", "closures", "equations", 0.8, 2, "L7"),
    ("OP-CAL", "data, calibration, holdout", "validation", 0.9, 3, "L8"),
    ("OP-ASS", "state estimator", "twin", 0.8, 4, "L9"),
]


def action_for(frontier: str | None) -> dict:
    if not frontier:
        return {"id": "OP-NONE", "action": "no action", "query": "", "effect": 0.0, "cost": 0.0}
    candidates = [r for r in REGISTRY if r[5] == frontier]
    if not candidates:
        candidates = [r for r in REGISTRY if r[5] == "L0"]
    best = max(candidates, key=lambda r: r[3] / r[4])
    return {"id": best[0], "action": best[1], "produces": best[2],
            "effect": best[3], "cost": best[4], "level": best[5],
            "query": _query(best[0])}


def _query(op: str) -> str:
    return {
        "OP-SIGN": "For each relation, obtain an explicit source sentence with direction or a controlled experiment.",
        "OP-CAL": "Provide a holdout table with indices, calibration method and measurement intervals.",
        "OP-UNIT": "Provide the unit and carrier for each unbound quantity.",
        "OP-ING": "Provide a source fragment with a verifiable locator.",
        "OP-LEX": "Provide additional sentences that use the missing term in a model-bearing role.",
        "OP-ONT": "Provide typed sort information for the ambiguous entity.",
        "OP-GRAPH": "Provide a sentence linking the isolated entity to an existing model node.",
        "OP-BAL": "Provide a balance or closure statement with roles and dimensions.",
        "OP-CLO": "Provide an independent equation closing the free variable.",
        "OP-ASS": "Provide observations and an estimator for the twin.",
        "OP-CQ": "Formulate the next research question from the named gap.",
    }.get(op, "Provide the missing evidence.")

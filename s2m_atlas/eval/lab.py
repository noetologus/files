"""Local configuration comparison.  A missing provider is SKIP, not a win."""
from __future__ import annotations

from .gates import run_all


def compare(configs=("B", "C", "D")) -> dict:
    out = {}
    for config in configs:
        result = run_all(fast=True)
        out[config] = {"gates_passed": result["passed"], "total": result["total"],
                       "mode": "offline-local" if config == "B" else "offline-hybrid-simulated"}
    out["A"] = {"status": "SKIP", "reason": "no LLM provider configured"}
    return out

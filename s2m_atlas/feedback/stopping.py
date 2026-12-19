"""Stopping statuses; resource limits are never reported as task sufficiency."""
from __future__ import annotations


def status(model, budget_exhausted: bool = False) -> str:
    if budget_exhausted:
        return "RESOURCE_LIMITED"
    if model.ladder.frontier is None:
        return "RESEARCH_COMPLETE"
    if model.ladder.frontier in ("L8", "L9"):
        return "EARLY_USABLE"
    return "BLOCKED"

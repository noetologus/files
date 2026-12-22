"""Acceptance card helper; separates structural pass from human-only gates."""
from __future__ import annotations

from .gates import run_all


def card() -> dict:
    result = run_all(fast=True)
    return {
        "product": "S2M-ATLAS v27",
        "tier": "B",
        "structural_gates": "PASS" if result["ok"] else "FAIL",
        "passed": result["passed"],
        "total": result["total"],
        "checks": result["checks"],
        "golden_corpus": "SKIP: 425-text corpus is not bundled",
        "human_verification": "SKIP: 60-text human verification is a HUMAN_GATE",
        "production_ready": False,
    }

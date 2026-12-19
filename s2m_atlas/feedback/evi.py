"""EVI-lite; heuristic mode is explicit and never presented as a probability model."""
from __future__ import annotations


def profile(action) -> dict:
    return {"mode": "heuristic", "InfoGain": action.effect, "ModelDiscrimination": action.effect * 0.8,
            "GapReduction": action.effect, "VerificationValue": 0.5, "Cost": action.cost, "Risk": 0.2,
            "EVI": round(action.effect / max(0.1, action.cost), 3)}


def rank(actions) -> list:
    return sorted(actions, key=lambda a: (-(a.effect / max(0.1, a.cost)), a.cost))

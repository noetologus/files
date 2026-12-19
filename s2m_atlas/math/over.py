"""Over-determined block classification with the TZ 8.5 5% rule."""
from __future__ import annotations


def classify(residuals: list[float], scale: float | None = None) -> dict:
    if not residuals:
        return {"status": "empty", "redundant": False, "conflict": False}
    bound = 0.05 * (abs(scale) if scale not in (None, 0) else max(abs(x) for x in residuals) or 1.0)
    worst = max(abs(x) for x in residuals)
    if worst < bound:
        return {"status": "redundant", "redundant": True, "conflict": False,
                "worst": worst, "threshold": bound, "mean_allowed": False}
    return {"status": "conflict", "redundant": False, "conflict": True,
            "worst": worst, "threshold": bound,
            "resolutions": ["split_concept", "authority", "range"], "mean_allowed": False}

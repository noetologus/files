"""Honest metrics: bounded scores, Wilson intervals, no hidden averaging."""
from __future__ import annotations

import math


def clip(value: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, float(value)))


def ratio(a: float, b: float) -> float:
    return clip(a / b) if b > 0 else 0.0


def wilson(successes: int, total: int, z: float = 1.96) -> tuple[float, float]:
    if total <= 0:
        return 0.0, 1.0
    # The interval is also computed over stored artifacts, so a counter that
    # exceeds its total must widen the interval, not raise a domain error.
    p = clip(successes / total)
    denom = 1 + z * z / total
    centre = (p + z * z / (2 * total)) / denom
    half = z * math.sqrt((p * (1 - p) + z * z / (4 * total)) / total) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def width(successes: int, total: int) -> float:
    lo, hi = wilson(successes, total)
    return hi - lo


def monotonicity_def(series: list[float], direction: int = 1) -> dict:
    """Return the first monotonicity drop as an explicit Deficit, not an average."""
    worst = 0.0
    at = None
    for i in range(1, len(series)):
        delta = (series[i] - series[i - 1]) * direction
        if delta < worst:
            worst, at = delta, i
    return {"ok": at is None, "deficit": abs(worst), "index": at,
            "kind": "Deficit" if at is not None else None}

"""Buckingham Pi groups over exact rational dimensions."""
from __future__ import annotations

from fractions import Fraction
from typing import Iterable


def _fraction(value: float | int) -> Fraction:
    return Fraction(str(value)).limit_denominator(10**6)


def rank(matrix: list[list[Fraction]]) -> int:
    a = [row[:] for row in matrix]
    rows = len(a)
    cols = len(a[0]) if rows else 0
    r = 0
    for c in range(cols):
        pivot = next((i for i in range(r, rows) if a[i][c] != 0), None)
        if pivot is None:
            continue
        a[r], a[pivot] = a[pivot], a[r]
        pv = a[r][c]
        a[r] = [x / pv for x in a[r]]
        for i in range(rows):
            if i != r and a[i][c] != 0:
                factor = a[i][c]
                a[i] = [x - factor * y for x, y in zip(a[i], a[r])]
        r += 1
        if r == rows:
            break
    return r


def pi_groups(dimensions: Iterable[dict[str, float]]) -> list[dict[str, Fraction]]:
    """Return a basis of dimensionless exponent combinations (v0, v1, ...)."""
    vectors = [dict(d) for d in dimensions]
    if not vectors:
        return []
    bases = sorted({k for d in vectors for k in d})
    matrix = [[_fraction(d.get(b, 0)) for b in bases] for d in vectors]
    r = rank(matrix)
    # Null space of A^T: A has variables as rows and base dimensions as columns.
    a = [[matrix[i][j] for i in range(len(matrix))] for j in range(len(matrix[0]))]
    rows, cols = len(a), len(a[0]) if a else 0
    pivot_cols: list[int] = []
    rr = 0
    for c in range(cols):
        pivot = next((i for i in range(rr, rows) if a[i][c] != 0), None)
        if pivot is None:
            continue
        a[rr], a[pivot] = a[pivot], a[rr]
        pv = a[rr][c]
        a[rr] = [x / pv for x in a[rr]]
        for i in range(rows):
            if i != rr and a[i][c] != 0:
                f = a[i][c]
                a[i] = [x - f * y for x, y in zip(a[i], a[rr])]
        pivot_cols.append(c)
        rr += 1
    free_cols = [c for c in range(cols) if c not in pivot_cols]
    groups: list[dict[str, Fraction]] = []
    for free in free_cols:
        vec = {f"v{j}": Fraction(0) for j in range(len(vectors))}
        vec[f"v{free}"] = Fraction(1)
        for row_i, pc in enumerate(pivot_cols):
            vec[f"v{pc}"] = -a[row_i][free]
        groups.append(vec)
    assert len(groups) == len(vectors) - r
    return groups


def is_dimensionless(group: dict[str, Fraction], dimensions: list[dict[str, float]]) -> bool:
    total: dict[str, Fraction] = {}
    for name, exp in group.items():
        i = int(name[1:])
        for base, power in dimensions[i].items():
            total[base] = total.get(base, Fraction(0)) + _fraction(power) * exp
    return all(v == 0 for v in total.values())

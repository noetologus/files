"""Dulmage-Mendelsohn style decomposition on equations x unknowns."""
from __future__ import annotations
from collections import defaultdict, deque
from ..core.models import DMBlock, Formula, Quantity


def _unknowns(formula: Formula, by_id: dict) -> list[str]:
    names = []
    for qid in formula.symbols:
        q = by_id.get(qid)
        if q and q.value is None:
            names.append(q.symbol or q.attribute)
    return sorted(set(names))


def decompose(formulas: list[Formula], quantities: list[Quantity]) -> tuple[list[DMBlock], int]:
    by_id = {q.id: q for q in quantities}
    eqs = [(f, _unknowns(f, by_id)) for f in formulas]
    # bipartite adjacency equation <-> unknown
    adj: dict[str, set[str]] = defaultdict(set)
    for f, unks in eqs:
        for u in unks:
            adj[f"eq:{f.id}"].add(f"u:{u}")
            adj[f"u:{u}"].add(f"eq:{f.id}")
    seen: set[str] = set()
    blocks: list[DMBlock] = []
    dof = 0
    for f, _ in eqs:
        node = f"eq:{f.id}"
        if node in seen:
            continue
        comp = []
        dq = deque([node]); seen.add(node)
        while dq:
            cur = dq.popleft(); comp.append(cur)
            for nb in adj[cur]:
                if nb not in seen:
                    seen.add(nb); dq.append(nb)
        e_ids = [x[3:] for x in comp if x.startswith("eq:")]
        u_names = sorted(x[2:] for x in comp if x.startswith("u:"))
        # A maximum matching size on this small component (Kuhn).
        match: dict[str, str] = {}
        def aug(u: str, vis: set[str]) -> bool:
            for nb in adj[f"u:{u}"]:
                e = nb[3:]
                if e in vis:
                    continue
                vis.add(e)
                if e not in match or aug(match[e], vis):
                    match[e] = u
                    return True
            return False
        for u in u_names:
            aug(u, set())
        free = sorted(set(u_names) - set(match.values()))
        kind = "square" if len(e_ids) == len(u_names) else ("over" if len(e_ids) > len(u_names) else "under")
        blocks.append(DMBlock(kind=kind, equations=sorted(e_ids), unknowns=u_names, free=free))
        dof += len(free)
    blocks.sort(key=lambda b: (b.kind, b.equations))
    return blocks, dof


def hopcroft_karp(left: list[str], right: list[str], edges: dict[str, set[str]]) -> dict[str, str]:
    """Maximum bipartite matching (Hopcroft-Karp) used by the DM invariant gate."""
    pair_u = {u: None for u in left}
    pair_v = {v: None for v in right}
    dist: dict[str, int] = {}

    def bfs() -> bool:
        q = deque()
        for u in left:
            if pair_u[u] is None:
                dist[u] = 0
                q.append(u)
            else:
                dist[u] = -1
        found = False
        while q:
            u = q.popleft()
            for v in edges.get(u, set()):
                nxt = pair_v.get(v)
                if nxt is None:
                    found = True
                elif dist.get(nxt, -1) < 0:
                    dist[nxt] = dist[u] + 1
                    q.append(nxt)
        return found

    def dfs(u: str) -> bool:
        for v in edges.get(u, set()):
            nxt = pair_v.get(v)
            if nxt is None or (dist.get(nxt) == dist.get(u, 0) + 1 and dfs(nxt)):
                pair_u[u] = v
                pair_v[v] = u
                return True
        dist[u] = -1
        return False

    while bfs():
        for u in left:
            if pair_u[u] is None:
                dfs(u)
    return {u: v for u, v in pair_u.items() if v is not None}


def invariants(blocks: list[DMBlock], dof: int, n_unknowns: int, n_equations: int) -> dict:
    """D1-D6: coverage exactly once, dof=sum(free), deterministic ordering."""
    seen_eq: list[str] = []
    seen_u: list[str] = []
    for b in blocks:
        seen_eq.extend(b.equations)
        seen_u.extend(b.unknowns)
    d1 = len(seen_eq) == len(set(seen_eq)) == n_equations
    d2 = len(seen_u) == len(set(seen_u)) == n_unknowns
    d3 = dof == sum(len(b.free) for b in blocks)
    d4 = all(b.kind in ("under", "square", "over") for b in blocks)
    d5 = all((b.kind == "square") == (len(b.equations) == len(b.unknowns)) for b in blocks)
    d6 = blocks == sorted(blocks, key=lambda b: (b.kind, b.equations))
    return {"D1": d1, "D2": d2, "D3": d3, "D4": d4, "D5": d5, "D6": d6,
            "ok": all((d1, d2, d3, d4, d5, d6))}

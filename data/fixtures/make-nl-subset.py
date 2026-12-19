"""
Regenerate data/fixtures/nl-payload-subset.json from a live Netherlands Atlas snapshot.

Read-only on the sources:
  NODES  = /root/projects/france/data/raw/level4-payload.json
           (NL node tree WITH the math layer: 1559 nodes, 1010 nodes carrying math.items)
  SERIES = /root/projects/france/data/raw/nl-live.html  ->  `const DATA = {...}` .series
           (2045 rows; this is where the NL atlas publishes its numeric rows)

Why two sources: the shipped NL skeleton (data/nl/atlas-skeleton.json.gz) stores math
as a count, not as tex; the formulas are loaded on demand from data/heavy/<chunk>.js,
which is not present in this checkout. level4-payload.json is the NL snapshot that does
carry math.items[].tex, so the fixture takes its nodes there and its rows from the live
DATA blob, joined by node.series id.

The output keeps the SAME payload canon and the SAME node fields as fr-payload-subset.py,
plus the NL-only `series` declaration channel (`ds` is the France name for it). Selection
order is fixed, so the file is byte-stable for a given pair of sources.

  python3 data/fixtures/make-nl-subset.py
"""
import json
import os
import collections

NODES = "/root/projects/france/data/raw/level4-payload.json"
LIVE = "/root/projects/france/data/raw/nl-live.html"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "nl-payload-subset.json")
MAX_NODES = 56
MAX_POINTS = 24


def live_data(path):
    """Extract the `const DATA = {...}` object the NL shell embeds."""
    text = open(path, encoding="utf8", errors="replace").read()
    start = text.find("{", text.find("const DATA ="))
    return json.JSONDecoder().raw_decode(text, start)[0]


def main():
    nodes = json.load(open(NODES))
    live = live_data(LIVE)
    by = {n["i"]: n for n in nodes}
    rows = {s["id"]: s for s in live.get("series") or []}

    def items_of(n):
        math = n.get("math")
        if not isinstance(math, dict):
            return []
        return [x for x in (math.get("items") or []) if isinstance(x, dict) and str(x.get("tex") or "").strip()]

    def chain(i):
        out, cur, guard = [], i, 0
        while cur in by and guard < 64:
            out.append(cur)
            cur = by[cur].get("p")
            guard += 1
        return list(reversed(out))

    kept = []

    def take(i):
        for a in chain(i):
            if a not in kept:
                kept.append(a)

    roots = [n for n in nodes if not n.get("p")]
    root = roots[0] if roots else nodes[0]
    take(root["i"])

    # 1) every top block: the branch spine coverage()/by_branch must see
    for kid in root.get("kids") or []:
        if kid in by:
            take(kid)

    # 2) one math-rich node per branch, preferring one that declares series
    seen_branch = set()
    for n in nodes:
        ch = chain(n["i"])
        br = ch[1] if len(ch) > 1 else None
        if not br or br in seen_branch:
            continue
        if items_of(n) and n.get("series"):
            take(n["i"])
            seen_branch.add(br)

    # 3) nodes whose declared rows actually resolve (the scoped-binding path)
    resolved = 0
    for n in nodes:
        if resolved >= 6:
            break
        if not items_of(n):
            continue
        if any(s in rows for s in (n.get("series") or [])):
            take(n["i"])
            resolved += 1

    # 4) two multi-item nodes (an item may split into several equation parts)
    rich = 0
    for n in nodes:
        if rich >= 3:
            break
        if len(items_of(n)) >= 3:
            take(n["i"])
            rich += 1

    # 5) a math-free node and a node whose math is not a dict: both must stay out of the bank
    for n in nodes:
        if not items_of(n) and n["i"] != root["i"]:
            take(n["i"])
            break
    for n in nodes:
        if isinstance(n.get("math"), str):
            take(n["i"])
            break

    # 6) deep chains for maxDepth, deterministic by id
    deep = sorted([n for n in nodes if (n.get("d") or 0) >= 4 and items_of(n)], key=lambda n: n["i"])
    for n in deep:
        if len([k for k in kept if (by[k].get("d") or 0) >= 4]) >= 6:
            break
        take(n["i"])

    kept = kept[:MAX_NODES]
    byk = set(kept)

    out = []
    for i in kept:
        n = by[i]
        math = n.get("math")
        items = items_of(n)
        rec = {"i": i, "p": n.get("p"), "t": n.get("t"), "d": n.get("d"), "l": n.get("l"),
               "prob": n.get("prob", ""), "tier": n.get("tier", ""), "hyp_n": n.get("hyp_n", 0),
               "kids": [k for k in (n.get("kids") or []) if k in byk]}
        if isinstance(math, str):
            # faithful copy of the anomaly present in the source payload: here `math`
            # is a bare string, not {items:[…]}, so the converter must skip it
            rec["math"] = math
        elif items:
            rec["math"] = {"n": len(items), "items": [
                {"title": it.get("title", ""), "tex": it.get("tex", ""), "tag": it.get("tag", "")}
                for it in items]}
        if n.get("series"):
            rec["series"] = list(n["series"])
        out.append(rec)

    used = []
    for n in out:
        for s in n.get("series") or []:
            if s not in used:
                used.append(s)
    series = []
    for sid in sorted(used):
        s = rows.get(sid)
        if not s:
            continue  # a dangling declaration stays dangling — the fixture must not invent a row
        xs = list(s.get("years") or s.get("x") or [])[:MAX_POINTS]
        ys = list(s.get("values") or [])[:len(xs)]
        series.append({"id": sid, "title": s.get("title", sid), "unit": s.get("unit", ""),
                       "kind": s.get("kind", "years"), "years": xs, "values": ys,
                       "source": s.get("source", ""), "truncated": True})

    declared = set()
    for n in out:
        declared.update(n.get("series") or [])
    math_nodes = [n for n in out if isinstance(n.get("math"), dict) and n["math"].get("items")]
    payload = {
        "nodes": out,
        "links": [{"s": n["p"], "t": n["i"]} for n in out if n.get("p")],
        "quiz": [], "roles": {}, "series": series,
        "meta": {
            "title": "Атлас проблем энергосистем Нидерландов (payload subset)",
            "source": NODES + " + " + LIVE,
            "generated": "2026-12-14",
            "with_math": len(math_nodes),
            "with_series": sum(1 for n in out if n.get("series")),
            "nodes_total": len(out),
            "series_total": len(series),
            "series_declared": len(declared),
            "series_dangling": len([s for s in declared if s not in rows]),
            "note": ("NL subset of the Netherlands Atlas: nodes carry math.items[].tex, rows "
                     "come from the live DATA.series blob, truncated to %d points each. NL names "
                     "its declared rows `series` (France names them `ds`); %d declared ids have "
                     "no row in DATA.series and are kept unresolved on purpose."
                     % (MAX_POINTS, len([s for s in declared if s not in rows]))),
        },
    }
    txt = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf8").write(txt)
    print("nodes", len(out), "bytes", len(txt.encode()),
          "math", payload["meta"]["with_math"],
          "items", sum(len(n["math"]["items"]) for n in math_nodes),
          "nomath", len(out) - len(math_nodes),
          "series", len(series), "rows_with_unit", sum(1 for s in series if s["unit"]),
          "declared", payload["meta"]["series_declared"],
          "dangling", payload["meta"]["series_dangling"],
          "deep4", sum(1 for n in out if (n.get("d") or 0) >= 4))


if __name__ == "__main__":
    main()

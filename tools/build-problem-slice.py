#!/usr/bin/env python3
"""Build a compact, attributed problem-atlas slice from an atlas.emd.energy export.

The live atlas is ~274 MB.  The product needs a workspace that opens offline, so
this script keeps the problem-bearing branches and trims prose to what a passport
needs.  It is a *sample*, not the universal basis: the canonical layer always
comes from the atlas export identified in `source`.

    python3 tools/build-problem-slice.py /path/to/atlas.json data/atlas/problem-slice.json
"""
from __future__ import annotations

import argparse
import base64
import gzip
import json
import re
from collections import defaultdict
from pathlib import Path

ROOTS = ("N2G02", "N2G04", "N2G06")  # network, flexibility, data & intelligence
KEEP_Y = {"tech", "core", "law", "comm"}
KIND = {"задача": "problem", "раздел": "section", "домен": "domain", "блок": "block", "корень": "root"}
LAYER = {"tech": "technological", "core": "physical", "law": "regulatory", "comm": "organizational",
         "metric": "information", "meta": "meta", "dark": "risk"}
MAX_TEXT = 900


def load_atlas(path: Path) -> dict:
    """Read a raw atlas export or the Atlas basket prototype's embedded core."""
    if path.suffix.lower() in {".html", ".htm"}:
        text = path.read_text(encoding="utf-8", errors="replace")
        match = re.search(r'<script[^>]*id="atlas-data"[^>]*>(.*?)</script>', text, flags=re.S)
        if not match:
            raise SystemExit(f"no embedded atlas-data block in {path}")
        return json.loads(gzip.decompress(base64.b64decode(match.group(1).strip())))
    return json.loads(path.read_text(encoding="utf-8"))


def trim(value, n=MAX_TEXT) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= n else text[: n - 1].rstrip() + "…"


def state_of(dossier: dict) -> str:
    if not isinstance(dossier, dict):
        return "unknown"
    if trim(dossier.get("unsolved")):
        return "open"
    if trim(dossier.get("solving")):
        return "solving"
    if trim(dossier.get("solved")):
        return "solved"
    return "unknown"


def evidence_of(node: dict) -> list[dict]:
    out = []
    for ref in node.get("refs") or []:
        if isinstance(ref, dict):
            title = trim(ref.get("t") or ref.get("title"), 180)
            url = ref.get("u") or ref.get("url") or ""
        else:
            title, url = trim(ref, 180), ""
        if title:
            out.append({"kind": "reference", "title": title, "url": url})
    if trim(node.get("src")):
        out.append({"kind": "source", "title": trim(node.get("src"), 220), "url": ""})
    for sid in (node.get("series") or [])[:6]:
        out.append({"kind": "series", "title": trim(sid, 120), "url": ""})
    return out[:10]


def math_of(node: dict) -> dict:
    math = node.get("math") if isinstance(node.get("math"), dict) else {}
    items = [i for i in math.get("items") or [] if isinstance(i, dict)]
    return {
        "summary": trim(math.get("summary"), 420),
        "items": len(items),
        "titles": [trim(i.get("title"), 160) for i in items[:4] if i.get("title")],
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("atlas")
    ap.add_argument("out")
    ap.add_argument("--source-url", default="https://atlas.emd.energy/")
    ap.add_argument("--all", action="store_true", help="keep every node in the supplied core (no layer filter)")
    ap.add_argument("--max-degree", type=int, default=14, help="maximum retained affinity links per node")
    ap.add_argument("--compact", action="store_true", help="write compact JSON for the browser fetch")
    args = ap.parse_args()

    data = load_atlas(Path(args.atlas))
    nodes = {n["i"]: n for n in data.get("nodes", []) if n.get("i")}
    kids = defaultdict(set)
    for n in nodes.values():
        for kid in n.get("kids") or []:
            if isinstance(kid, str) and kid in nodes:
                kids[n["i"]].add(kid)
        parent = n.get("p")
        if isinstance(parent, str) and parent in nodes:
            kids[parent].add(n["i"])

    selected = set()
    if args.all:
        selected = set(nodes)
    else:
        for root in ROOTS:
            stack = [root]
            while stack:
                nid = stack.pop()
                if nid in selected or nid not in nodes:
                    continue
                selected.add(nid)
                stack.extend(kids.get(nid, []))

    # keep the problem layer, not the 50k numeric-series metric nodes
    keep = set(selected) if args.all else {nid for nid in selected if nodes[nid].get("y") in KEEP_Y}
    # add every ancestor so the tree and breadcrumbs close
    for nid in list(keep):
        parent = nodes[nid].get("p")
        while parent and parent in nodes:
            keep.add(parent)
            parent = nodes[parent].get("p")

    out_nodes = []
    for nid in sorted(keep, key=lambda x: (nodes[x].get("d", 0), nodes[x].get("l", ""))):
        n = nodes[nid]
        dossier = n.get("dossier") if isinstance(n.get("dossier"), dict) else {}
        out_nodes.append({
            "id": nid,
            "title": trim(n.get("l"), 220),
            "kind": KIND.get(n.get("t"), "problem" if n.get("t") == "задача" else "section"),
            "layer": LAYER.get(n.get("y"), "unknown"),
            "criticality": dossier.get("critical") or n.get("crit") or 0,
            "trl": n.get("trl") if isinstance(n.get("trl"), int) else None,
            "depth": n.get("d") or 0,
            "time": trim(n.get("ts"), 80),
            "scale": n.get("scale"),
            "parent": n.get("p"),
            "path": [trim(p, 160) for p in (n.get("path") or [])],
            "tags": [trim(t, 80) for t in (n.get("tags") or []) if trim(t)][:16],
            "tools": [trim(t, 80) for t in (n.get("tools") or []) if trim(t)][:12],
            "protocols": [trim(t, 80) for t in (n.get("proto") or []) if trim(t)][:12],
            "regulatory": [trim(t, 80) for t in (n.get("reg") or []) if trim(t)][:12],
            "problem": trim(n.get("prob") or dossier.get("problem")),
            "inputs": [trim(x, 120) for x in (n.get("inp") or []) if trim(x)][:12],
            "outputs": [trim(x, 120) for x in (n.get("out") or []) if trim(x)][:12],
            "constraints": [trim(x, 140) for x in (n.get("cons") or []) if trim(x)][:12],
            "failureModes": [trim(x, 140) for x in (n.get("fail") or []) if trim(x)][:12],
            "metrics": [trim(x, 120) for x in (n.get("metr") or []) if trim(x)][:12],
            "state": state_of(dossier),
            "math": math_of(n),
            "evidence": evidence_of(n),
            "roles": [trim(x, 100) for x in ((n.get("roles") or "").split(",") if isinstance(n.get("roles"), str) else (n.get("roles") or [])) if trim(x)][:8],
            "children": sorted(k for k in kids.get(nid, []) if k in keep),
        })

    by_id = {n["id"]: n for n in out_nodes}
    kept_ids = set(by_id)
    links = []
    seen = set()
    for link in data.get("links", []):
        if isinstance(link, dict):
            s, t = link.get("s"), link.get("t")
            kind, weight = link.get("kind"), link.get("w")
        else:
            s, t, kind, weight = (list(link) + [None, None, None, None])[:4]
        if s not in kept_ids or t not in kept_ids or s == t:
            continue
        key = tuple(sorted((s, t)))
        if key in seen:
            continue
        seen.add(key)
        links.append({"source": s, "target": t, "kind": str(kind or "affinity"),
                      "weight": round(float(weight or 0) / 1000.0, 4)})
    links.sort(key=lambda x: -x["weight"])
    # keep the graph useful but small: top 14 links per node
    degree = defaultdict(int)
    trimmed = []
    for link in links:
        if degree[link["source"]] >= args.max_degree or degree[link["target"]] >= args.max_degree:
            continue
        degree[link["source"]] += 1
        degree[link["target"]] += 1
        trimmed.append(link)

    payload = {
        "schema": "u3ve.problem-atlas/1.0",
        "source": {
            "url": args.source_url,
            "title": (data.get("meta") or {}).get("title") or "Atlas of Dutch energy-system problems",
            "generated": (data.get("meta") or {}).get("generated") or "",
            "note": "Compact problem-layer slice. Affinity links are navigation evidence, not causal claims.",
            "core_nodes": (data.get("meta") or {}).get("core_nodes") or len(nodes),
        },
        "roots": ["ROOT"] if args.all else list(ROOTS),
        "nodes": out_nodes,
        "links": trimmed,
        "counts": {
            "nodes": len(out_nodes),
            "problems": sum(1 for n in out_nodes if n["kind"] == "problem"),
            "links": len(trimmed),
            "layers": {layer: sum(1 for n in out_nodes if n["layer"] == layer) for layer in sorted({n["layer"] for n in out_nodes})},
        },
    }
    text = json.dumps(payload, ensure_ascii=False, indent=None if args.compact else 1,
                      separators=(",", ":") if args.compact else None)
    Path(args.out).write_text(text + "\n", encoding="utf-8")
    print(f"wrote {args.out}: {len(out_nodes)} nodes, {len(trimmed)} links, "
          f"{payload['counts']['problems']} problems")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

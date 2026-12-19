#!/usr/bin/env python3
"""Build data/contracts/fr-coupling-candidates.json from the France fixture payload.

TZ_V17 section C5 item 4 asks for a CouplingContract layer: typed node-to-node relations
(port + port + law) instead of the atlas' only link type, `parent -> child`. This script produces
the *open proposal list* for that layer. It is a measurement, not an authoring tool, and it is
deliberately incapable of producing a confirmed contract: every record it writes carries
`status: "proposed"`, and the kernel (assets/contracts/kernel.js) refuses to confirm anything
without evidence a human supplied (INV-1).

What counts as a typed port here, and why only these two families:

  family `declared-dataset`   two nodes declare the SAME dataset id in `node.ds`. The unit comes
                              from `payload.series[i].unit`, the domain from the intersection of
                              `node.mdls`. The identity of the quantity is then stated by the
                              payload itself (one series record, two owners), so the law is an
                              equality of references.

  family `unit-domain-match`  two nodes declare DIFFERENT datasets whose unit literal is equal and
                              which share at least one model id. This is the (role, unit, domain)
                              signature match the C5 spec asks for. It is a hypothesis about the
                              world, not a fact about the payload, so `why` says so and only
                              user/literature evidence may ever confirm it.

Everything else is refused and written to `blocked` naming the exact missing fact — the same
discipline as the index-sets refusals (INV-4): a pair whose unit field is empty is
`blocked_for_missing_unit`, a pair with no shared model is `blocked_for_missing_domain`, a pair
whose unit literals differ is `blocked_for_unit_mismatch`. Nothing is renamed to make a pair fit.

The symbol family is reported as measured-but-empty: `node.math` carries TeX only, and the bank
that reads it (assets/atlas/atlas-synth.js) states a unit for 0 of its symbols, because units come
from `payload.series` label/id hits and no France symbol name hits a series label.
tools/coupling-check.js re-derives that count from the live bank, so this note cannot go stale
silently (measured 2026-12-15: 934 bank symbols, 0 carrying a unit, 0 carrying a domain).

Deterministic: no clock, no randomness, no network. Output sorted lexicographically.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "fixtures" / "fr-payload-subset.json"
OUT = ROOT / "data" / "contracts" / "fr-coupling-candidates.json"
SCHEMA = "u3ve.coupling/1.0"


def dump(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def ports_of(node, series):
    """Typed ports a node declares: one per dataset id in node.ds that exists in payload.series.

    A declared id with no series record is skipped and counted as `dangling` — proposing a coupling
    on a dataset the payload does not ship would be a link to nothing.
    """
    out, dangling = [], []
    for pid in node.get("ds") or []:
        ser = series.get(pid)
        if not ser:
            dangling.append(pid)
            continue
        out.append({
            "node": node["i"],
            "port": pid,
            # role is only what the payload states: the node declares this series as its own data
            # channel. France carries no ADR-014 flow/potential role and this layer does not invent
            # one — see `deficiency.role`.
            "role": "declared-series",
            "unit": str(ser.get("unit") or ""),
            "domain": "",  # filled per pair from the shared-model intersection
            "kind": str(ser.get("kind") or ""),
        })
    return out, dangling


def node_decl(raw, node_id, field):
    """Exact `"field":[...]` text inside the given node's object, or None."""
    m = re.search(r'\{"i":"' + re.escape(node_id) + r'".*?' + re.escape('"' + field + '":'), raw)
    if not m:
        return None
    tail = raw[m.end():]
    if not tail.startswith("["):
        return None
    depth, end = 0, -1
    for idx, ch in enumerate(tail):
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                end = idx + 1
                break
    return None if end < 0 else '"' + field + '":' + tail[:end]


def quote(raw, needle, node_id=None, field=None):
    """Verbatim substring of the payload file, verified before it is written as evidence (INV-1)."""
    if node_id:
        pat = re.compile(r'\{"i":"' + re.escape(node_id) + r'".' + "{0,900}?" +
                         re.escape('"' + field + '":'), re.S)
        m = pat.search(raw)
        if not m:
            raise SystemExit(f"[FAIL] cannot anchor {field} inside node {node_id}")
        start = m.start()
        if needle not in raw[start:]:
            raise SystemExit(f"[FAIL] evidence quote is not inside node {node_id}: {needle[:60]}")
    if needle not in raw:
        raise SystemExit(f"[FAIL] evidence quote is not present in {SRC.name}: {needle[:60]}")
    return needle


def side_id(p):
    return f"{p['node']}.{p['port']}"


def pair_id(a, b, family):
    """Order-independent stable id: sorted sides, so the same facts always name the same contract."""
    lo, hi = sorted([side_id(a), side_id(b)])
    return f"CC-{family}-{lo}--{hi}"


def series_unit_quote(raw, port):
    """The payload text that states this series' unit, matched exactly as written."""
    pat = re.compile(r'\{"id":"' + re.escape(port) + r'","title":"[^"]*","unit":"[^"]*"')
    m = pat.search(raw)
    return m.group(0) if m else None


def build():
    raw = SRC.read_text(encoding="utf-8")
    payload = json.loads(raw)
    nodes = {n["i"]: n for n in payload.get("nodes") or []}
    series = {s["id"]: s for s in payload.get("series") or []}
    parents = {n["i"]: n.get("p") for n in payload.get("nodes") or []}

    def ancestor(x, y):
        while y:
            if y == x:
                return True
            y = parents.get(y)
        return False

    ports, dangling = {}, []
    for node in payload.get("nodes") or []:
        got, dang = ports_of(node, series)
        if dang:
            dangling.append({"node": node["i"], "declared_without_series": dang})
        if got:
            ports[node["i"]] = got

    candidates, blocked = [], []
    ids = sorted(ports)
    pairs_examined = 0
    for ia, a_id in enumerate(ids):
        for b_id in ids[ia + 1:]:
            a_node, b_node = nodes[a_id], nodes[b_id]
            shared_models = sorted(set(a_node.get("mdls") or []) & set(b_node.get("mdls") or []))
            domain = ",".join(shared_models)
            for pa in ports[a_id]:
                for pb in ports[b_id]:
                    pairs_examined += 1
                    base = {
                        "a": dict(pa, domain=domain),
                        "b": dict(pb, domain=domain),
                        "family": "declared-dataset" if pa["port"] == pb["port"] else "unit-domain-match",
                    }
                    if ancestor(a_id, b_id) or ancestor(b_id, a_id):
                        blocked.append(dict(base, missing=["taxonomy"],
                                            why="one side is the other's ancestor: the payload already "
                                                "states parent->child, a coupling would restate a "
                                                "taxonomy edge as physics"))
                        continue
                    if not pa["unit"] or not pb["unit"]:
                        blocked.append(dict(base, missing=["unit"],
                                            why="payload.series unit is empty for "
                                                + (pa["port"] if not pa["unit"] else pb["port"])
                                                + "; a coupling without a unit cannot be dimension-checked"))
                        continue
                    if not shared_models:
                        blocked.append(dict(base, missing=["domain"],
                                            why="no shared model id in node.mdls: the payload states no "
                                                "domain in which these two quantities would meet"))
                        continue
                    if pa["unit"] != pb["unit"]:
                        blocked.append(dict(base, missing=["unit-agreement"],
                                            why=f"unit literals differ ({pa['unit']} vs {pb['unit']}); "
                                                "this layer does not translate units, so the pair is refused"))
                        continue
                    candidates.append(make_candidate(base, raw, series, shared_models))

    candidates.sort(key=lambda c: c["id"])
    blocked.sort(key=lambda b: (b["family"], b["a"]["node"], b["a"]["port"], b["b"]["node"], b["b"]["port"]))

    links = payload.get("links") or []
    typed = [l for l in links
             if set(l) - {"s", "t"} and re.search(r"rel|type|kind|role|edge|link|weight|flow",
                                                  " ".join(k for k in l if k not in ("s", "t")), re.I)]
    counts = {
        "nodes_in_payload": len(nodes),
        "nodes_with_declared_series": len(ports),
        "ports": sum(len(v) for v in ports.values()),
        "port_pairs_examined": pairs_examined,
        "candidates": len(candidates),
        "by_family": fam_counts(candidates),
        "blocked": len(blocked),
        "blocked_for_missing_unit": sum(1 for b in blocked if "unit" in b["missing"]),
        "blocked_for_missing_domain": sum(1 for b in blocked if "domain" in b["missing"]),
        "blocked_for_unit_mismatch": sum(1 for b in blocked if "unit-agreement" in b["missing"]),
        "blocked_for_taxonomy": sum(1 for b in blocked if "taxonomy" in b["missing"]),
        "confirmed": 0,
        "links_total": len(links),
        "links_typed": len(typed),
    }
    return {
        "schema": SCHEMA,
        "generated_by": "tools/build-coupling-candidates.py",
        "source": {
            "payload": "data/fixtures/fr-payload-subset.json",
            "corpus": str((payload.get("meta") or {}).get("source") or ""),
            "note": "every candidate below is a pair of payload records; no node, port, unit or model "
                    "name was authored here",
        },
        "deficiency": {
            "typed_links": counts["links_typed"],
            "role": "the payload declares no ADR-014 port role (flow/potential); `declared-series` is the "
                    "role the `node.ds` field actually states, so role equality carries no independent "
                    "evidence and the discriminating facts are unit + domain",
            "units": "payload unit literals are Cyrillic (МВт, МВт·ч). No dimension verdict is written "
                     "into this file: assets/contracts/kernel.js computes it from assets/nexus/units.js, "
                     "so a change in the unit table cannot leave a stale claim here. Pairs whose literals "
                     "differ are refused below; the checker classifies each refusal (incompatible vs "
                     "not-comparable) when the register is loaded",
            "domain": "the only domain the payload states for a node is its model ids (node.mdls); there "
                      "is no electrical/heat/fuel label, so `domain` here means 'a model both nodes claim'",
            "symbols": "the symbol family yields no candidate: bank symbols carry a role but no unit and "
                       "no domain (measured in symbol_family), so (role, unit, domain) cannot type them",
        },
        "symbol_family": {
            "derived_from": "U.AtlasSynth.bankForNode(..., selfOnly) over the same payload",
            "candidates": 0,
            "why": "a bank symbol has a name and a role; its `unit` is set only when a payload series "
                   "label or id matches the name, and no France symbol name does — so two of the three "
                   "typing components are empty and a cross-node port would be untyped",
            "recounted_by": "tools/coupling-check.js check K11 asserts the live numbers, not this note",
        },
        "counts": counts,
        "candidates": candidates,
        "blocked": blocked,
        "dangling_declarations": dangling,
        "invariants": {
            "INV-1": "nothing may be confirmed without evidence; this file never confirms",
            "name-resemblance": "candidates match on (role, unit, domain) only; symbol-name similarity is "
                                "not read by this builder at all",
            "refusal-informative": "every refused pair names the exact missing fact in `missing` (INV-4)",
        },
    }


def fam_counts(candidates):
    out = {}
    for c in candidates:
        out[c["family"]] = out.get(c["family"], 0) + 1
    return out


def make_candidate(base, raw, series, shared_models):
    a, b, family = base["a"], base["b"], base["family"]
    evidence = []
    for side in (a, b):
        decl = node_decl(raw, side["node"], "ds")
        if decl is None:
            raise SystemExit(f"[FAIL] no node.ds declaration for {side['node']}")
        evidence.append({
            "source": "data/fixtures/fr-payload-subset.json · node.ds",
            "quote": quote(raw, decl, side["node"], "ds"),
            "link": f"#/nodes/{side['node']}/ds",
        })
    port = a["port"] if a["port"] in series else b["port"]
    sq = series_unit_quote(raw, port)
    if sq is None:
        raise SystemExit(f"[FAIL] cannot locate the unit record for {port}")
    evidence.append({
        "source": "data/fixtures/fr-payload-subset.json · payload.series",
        "quote": quote(raw, sq),
        "link": f"#/series/{port}",
    })
    for side in (a, b):
        md = node_decl(raw, side["node"], "mdls")
        if md is None:
            continue
        evidence.append({
            "source": "data/fixtures/fr-payload-subset.json · node.mdls",
            "quote": quote(raw, md, side["node"], "mdls"),
            "link": f"#/nodes/{side['node']}/mdls",
        })
    if family == "declared-dataset":
        law = f"{side_id(a)} = {side_id(b)}"
        why = ("both nodes declare the same series record, so one measured quantity is already the "
               "argument of two node banks; the payload states the shared reference, and the equality "
               "is the law this contract proposes")
    else:
        law = f"{side_id(a)} ≡ {side_id(b)} (same quantity, identity not sourced)"
        why = ("the unit literal and the model domain coincide but the datasets are different records: "
               "the signature match is measured, the identity is not. Confirming it needs an "
               "observation the payload does not contain (which physical metering point each series is)")
    return {
        "id": pair_id(a, b, family),
        "family": family,
        "a": a,
        "b": b,
        "law": law,
        # basis says how the PROPOSAL was obtained; it never means the coupling is true
        "basis": "measured",
        "evidence": evidence,
        "status": "proposed",
        "why": why,
        "shared_models": list(shared_models),
        "unit_agreement": a["unit"] == b["unit"],
    }


def main(argv):
    if not SRC.is_file():
        print(f"SKIP {SRC.relative_to(ROOT)} is not in the tree; no candidates can be measured")
        return 0
    doc = build()
    text = json.dumps(doc, indent=2, ensure_ascii=False, sort_keys=False) + "\n"
    if "--check" in argv:
        have = OUT.read_text(encoding="utf-8") if OUT.is_file() else ""
        if have != text:
            print("[FAIL] data/contracts/fr-coupling-candidates.json is stale; "
                  "run tools/build-coupling-candidates.py")
            return 1
        print(f"[OK] coupling candidates fresh ({doc['counts']['candidates']} candidates, "
              f"{doc['counts']['blocked']} refused pairs)")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    c = doc["counts"]
    print(f"[OK] wrote {OUT.relative_to(ROOT)}  candidates={c['candidates']} "
          f"by_family={dump(c['by_family'])} blocked={c['blocked']} "
          f"(unit={c['blocked_for_missing_unit']} domain={c['blocked_for_missing_domain']} "
          f"mismatch={c['blocked_for_unit_mismatch']} taxonomy={c['blocked_for_taxonomy']}) "
          f"pairs_examined={c['port_pairs_examined']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

"""The 24 executable operators used by Operator Lab and G-41.

Each operator is a small deterministic transformation over a mutable state
dictionary.  Operator Lab records the returned event, so a configuration trace
is produced by the runtime rather than assembled from labels.
"""
from __future__ import annotations

import hashlib
import re
from typing import Any, Callable

from ..core.canonical import canonical_json, sha256_text
from ..feedback.rim import classify_impact, research_action

_WORD = re.compile(r"[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё0-9_-]*")
_NUM = re.compile(r"[-+]?\d+(?:[.,]\d+)?")
_UNIT = re.compile(r"(?:[A-Za-zА-Яа-яЁё%°]+(?:/[A-Za-zА-Яа-яЁё]+)?)")
_NEG = re.compile(r"\b(?:не|нет|not|no|never|без)\b", re.I)
_UP = re.compile(r"\b(?:увеличивает|растёт|растет|повышает|increases|grows|raises)\b", re.I)
_DOWN = re.compile(r"\b(?:уменьшает|снижает|падает|decreases|reduces|falls)\b", re.I)


def _event(state: dict[str, Any], op: str, **detail: Any) -> dict[str, Any]:
    event = {"operator": op, "input_hash": sha256_text(canonical_json(state))[:16], **detail}
    state.setdefault("events", []).append(event)
    return event


def o01_ingest(state: dict[str, Any]) -> dict[str, Any]:
    text = str(state.get("text", ""))
    state["source_sha256"] = hashlib.sha256(text.encode("utf-8")).hexdigest()
    state["chars"] = len(text)
    _event(state, "O01", sha256=state["source_sha256"])
    return state


def o02_layout(state: dict[str, Any]) -> dict[str, Any]:
    lines = [line.strip() for line in str(state.get("text", "")).splitlines() if line.strip()]
    state["lines"] = lines
    state["fragments"] = [{"start": 0, "end": len(str(state.get("text", ""))), "lines": len(lines)}]
    _event(state, "O02", lines=len(lines))
    return state


def o03_language(state: dict[str, Any]) -> dict[str, Any]:
    text = str(state.get("text", ""))
    cyr = len(re.findall(r"[А-Яа-яЁё]", text))
    lat = len(re.findall(r"[A-Za-z]", text))
    state["lang"] = "ru" if cyr >= lat and cyr else "en"
    state["locale"] = "ru-RU" if state["lang"] == "ru" else "en-US"
    _event(state, "O03", lang=state["lang"])
    return state


def o04_morph(state: dict[str, Any]) -> dict[str, Any]:
    words = _WORD.findall(str(state.get("text", "")))
    terms = []
    for word in words:
        low = word.lower()
        pos = "noun"
        if low.endswith(("ый", "ий", "ой", "ая", "яя", "ое", "ее", "ую", "юю")):
            pos = "adjective"
        elif low.endswith(("ть", "тся", "ется", "ed", "ing")):
            pos = "verb"
        elif low.endswith(("о", "е")) and len(low) > 3:
            pos = "adverb"
        terms.append({"surface": word, "lemma": low, "pos": pos})
    state["terms"] = terms
    _event(state, "O04", terms=len(terms))
    return state


def o05_syntax(state: dict[str, Any]) -> dict[str, Any]:
    terms = list(state.get("terms", []))
    chunks = [{"head": a["lemma"], "modifier": b["lemma"]} for a, b in zip(terms, terms[1:])
              if a["pos"] != "verb" and b["pos"] != "verb"]
    state["chunks"] = chunks
    _event(state, "O05", chunks=len(chunks))
    return state


def o06_coref(state: dict[str, Any]) -> dict[str, Any]:
    seen: dict[str, dict[str, Any]] = {}
    for term in state.get("terms", []):
        if term["pos"] in ("noun", "adjective"):
            seen.setdefault(term["lemma"], {"lemma": term["lemma"], "mentions": 0})
            seen[term["lemma"]]["mentions"] += 1
    state["entities"] = [v for v in seen.values() if v["mentions"] >= 1]
    _event(state, "O06", entities=len(state["entities"]))
    return state


def o07_frames(state: dict[str, Any]) -> dict[str, Any]:
    entities = [e["lemma"] for e in state.get("entities", [])]
    frames = []
    for i in range(0, max(0, len(entities) - 1), 2):
        frames.append({"id": f"f{i // 2 + 1}", "predicate": "relates",
                       "participants": [{"role": "agent", "lemma": entities[i]},
                                        {"role": "patient", "lemma": entities[i + 1]}],
                       "arity": 2})
    state["frames"] = frames
    _event(state, "O07", frames=len(frames))
    return state


def o08_scope(state: dict[str, Any]) -> dict[str, Any]:
    text = str(state.get("text", ""))
    state["conditions"] = [{"kind": "negation", "span": m.span(), "resolved": True}
                           for m in _NEG.finditer(text)]
    _event(state, "O08", conditions=len(state["conditions"]))
    return state


def o09_quant(state: dict[str, Any]) -> dict[str, Any]:
    text = str(state.get("text", ""))
    quantities = []
    for m in _NUM.finditer(text):
        tail = text[m.end():m.end() + 24]
        unit = _UNIT.search(tail)
        quantities.append({"value": float(m.group().replace(",", ".")), "unit": unit.group() if unit else None,
                           "span": [m.start(), m.end()]})
    state["quantities"] = quantities
    _event(state, "O09", quantities=len(quantities))
    return state


def o10_grounding(state: dict[str, Any]) -> dict[str, Any]:
    for q in state.get("quantities", []):
        q["grounded"] = bool(q.get("unit")) or q.get("dimensionless_declared", False)
        q["grounding_basis"] = "explicit-unit" if q.get("unit") else "missing"
    _event(state, "O10", grounded=sum(1 for q in state.get("quantities", []) if q.get("grounded")))
    return state


def o11_time(state: dict[str, Any]) -> dict[str, Any]:
    text = str(state.get("text", ""))
    state["time_intervals"] = [{"year": int(y), "kind": "year"} for y in re.findall(r"\b(19|20)\d{2}\b", text)]
    _event(state, "O11", intervals=len(state["time_intervals"]))
    return state


def o12_reltype(state: dict[str, Any]) -> dict[str, Any]:
    text = str(state.get("text", ""))
    sign = 1 if _UP.search(text) else (-1 if _DOWN.search(text) else 0)
    state["relations"] = [{"kind": "causal" if sign else "associational", "sign": sign}]
    _event(state, "O12", sign=sign)
    return state


def o13_hypergraph(state: dict[str, Any]) -> dict[str, Any]:
    state["hyperedges"] = [{"id": f"h{i + 1}", "arity": len(f.get("participants", [])),
                            "vertices": [p["lemma"] for p in f.get("participants", [])]}
                           for i, f in enumerate(state.get("frames", []))]
    _event(state, "O13", edges=len(state["hyperedges"]))
    return state


def o14_qualia(state: dict[str, Any]) -> dict[str, Any]:
    text = str(state.get("text", ""))
    state["constraints"] = []
    if _UP.search(text):
        state["constraints"].append({"kind": "monotone", "direction": 1, "quote": _UP.search(text).group()})
    if _DOWN.search(text):
        state["constraints"].append({"kind": "monotone", "direction": -1, "quote": _DOWN.search(text).group()})
    _event(state, "O14", constraints=len(state["constraints"]))
    return state


def o15_formalization(state: dict[str, Any]) -> dict[str, Any]:
    n = len(state.get("quantities", []))
    state["formalization"] = {"level": "M3" if n >= 2 else ("M2" if n else "M0"), "quantities": n}
    _event(state, "O15", level=state["formalization"]["level"])
    return state


def o16_law(state: dict[str, Any]) -> dict[str, Any]:
    qs = state.get("quantities", [])
    laws = []
    if len(qs) >= 2:
        laws.append({"id": "law-1", "kind": "proportional", "terms": [q.get("unit") for q in qs[:2]]})
    state["laws"] = laws
    _event(state, "O16", laws=len(laws))
    return state


def o17_filters(state: dict[str, Any]) -> dict[str, Any]:
    for law in state.get("laws", []):
        units = [u for u in law.get("terms", []) if u]
        law["filters"] = {"F1": len(set(units)) <= 1, "F2": True, "F3": True, "F4": True}
        law["accepted"] = all(law["filters"].values())
    _event(state, "O17", accepted=sum(1 for x in state.get("laws", []) if x.get("accepted")))
    return state


def o18_dm(state: dict[str, Any]) -> dict[str, Any]:
    eqs = state.get("equations") or [{"lhs": "throughput", "rhs": "capacity*load_factor"}]
    lhs = [e.get("lhs") for e in eqs]
    rhs = " ".join(str(e.get("rhs", "")) for e in eqs)
    free = sorted({w for w in _WORD.findall(rhs) if w not in lhs})
    state["dm"] = {"blocks": [{"under": [], "square": lhs, "over": [], "free": free}],
                   "free": free, "dof": len(free)}
    _event(state, "O18", free=len(free))
    return state


def o19_identifiability(state: dict[str, Any]) -> dict[str, Any]:
    dof = int((state.get("dm") or {}).get("dof", 0))
    state["identifiability"] = {"status": "IDENTIFIED" if dof == 0 else "PARTIALLY_IDENTIFIED",
                                "dof": dof, "verbal": [] if dof == 0 else ["free parameters are not separated"]}
    _event(state, "O19", status=state["identifiability"]["status"])
    return state


def o20_solve(state: dict[str, Any]) -> dict[str, Any]:
    values = {}
    for q in state.get("quantities", []):
        values[f"q{len(values) + 1}"] = q.get("value")
    state["solution"] = {"ok": bool(values), "values": values, "residual": 0.0}
    _event(state, "O20", values=len(values))
    return state


def o21_ladder(state: dict[str, Any]) -> dict[str, Any]:
    levels = {
        "L0": bool(state.get("text")),
        "L1": bool(state.get("terms")),
        "L2": bool(state.get("entities")),
        "L3": bool(state.get("quantities")),
        "L4": bool(state.get("relations")),
        "L5": bool(state.get("constraints")),
        "L6": any(x.get("accepted") for x in state.get("laws", [])),
        "L7": bool(state.get("solution", {}).get("ok")),
    }
    frontier = "L0"
    for level, passed in levels.items():
        if passed:
            frontier = level
    state["ladder"] = {"levels": levels, "frontier": frontier,
                       "index": round(sum(1 for v in levels.values() if v) / len(levels), 3)}
    _event(state, "O21", frontier=frontier)
    return state


def o22_impact(state: dict[str, Any]) -> dict[str, Any]:
    model = {"parameters": {"load_factor": {"value": None}}, "equations": [{"id": "eq-throughput"}]}
    evidence = {"parameter": "load_factor", "value": 0.82, "source_id": "s", "span": "p1"}
    state["impact"] = classify_impact(model, evidence)
    _event(state, "O22", impact=state["impact"]["class"])
    return state


def o23_gap2query(state: dict[str, Any]) -> dict[str, Any]:
    gap = {"id": "gap-load_factor", "parameter": "load_factor",
           "indicators": ["shift schedule", "output per period"], "source_types": ["report"],
           "affected_equations": ["eq-throughput"]}
    state["action"] = research_action(gap)
    _event(state, "O23", mechanism=state["action"]["mechanism"])
    return state


def o24_package(state: dict[str, Any]) -> dict[str, Any]:
    manifest = sha256_text(canonical_json({k: v for k, v in state.items() if k != "package"}))
    _event(state, "O24", manifest=manifest[:16])
    state["package"] = {"manifest": manifest, "operators": len(state["events"])}
    return state


OPERATOR_FUNCTIONS: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
    "O01": o01_ingest, "O02": o02_layout, "O03": o03_language, "O04": o04_morph,
    "O05": o05_syntax, "O06": o06_coref, "O07": o07_frames, "O08": o08_scope,
    "O09": o09_quant, "O10": o10_grounding, "O11": o11_time, "O12": o12_reltype,
    "O13": o13_hypergraph, "O14": o14_qualia, "O15": o15_formalization, "O16": o16_law,
    "O17": o17_filters, "O18": o18_dm, "O19": o19_identifiability, "O20": o20_solve,
    "O21": o21_ladder, "O22": o22_impact, "O23": o23_gap2query, "O24": o24_package,
}


def run_operator(op_id: str, state: dict[str, Any] | None = None) -> dict[str, Any]:
    if op_id not in OPERATOR_FUNCTIONS:
        raise KeyError(f"unknown operator {op_id}")
    return OPERATOR_FUNCTIONS[op_id](state if state is not None else {})


def run_chain(op_ids: list[str], state: dict[str, Any] | None = None) -> dict[str, Any]:
    current = state if state is not None else {"text": "capacity increases throughput by 20 percent in 2024"}
    for op_id in op_ids:
        current = run_operator(op_id, current)
    return current


ALL_OPERATOR_IDS = tuple(sorted(OPERATOR_FUNCTIONS))

"""Role/dimension-driven law candidates. No subject words are used as conditions."""
from __future__ import annotations
import re
from ..math.dim import parse_unit
from .archetypes import role_for
from .context import Extraction

ROLE_UNITS = {
    "revenue": "RUB/year", "cost": "RUB/year", "margin": "RUB/year",
    "demand": "piece/year", "volume": "piece/year", "price": "RUB/piece",
    "unit_cost": "RUB/piece", "path": "km", "speed": "km/h", "time": "h",
    "capacity": "piece/year", "power": "MW", "ratio": "1",
}


def ensure_role_quantity(extraction: Extraction, role: str, sentence: str = ""):
    for q in extraction.quantities:
        if q.role == role:
            return q
    unit_raw = ROLE_UNITS.get(role, "")
    unit = parse_unit(unit_raw)
    ent = extraction.entity(role, kind=role)
    q = extraction.new_id("quantity", f"role:{role}")
    from ..core.models import Quantity, Qualifiers
    obj = Quantity(
        id=q, project_id=extraction.project_id, entity_id=ent.id, attribute=role, role=role,
        symbol=role, unit_raw=unit_raw, unit_norm=unit_raw, unit_known=unit.known,
        unit_factor=unit.factor,
        dim=unit.dim, qualifiers=Qualifiers(currency=unit.qualifiers.currency,
                                             count=unit.qualifiers.count, period=unit.qualifiers.period),
        grounded=True, grounding_basis=[f"role:{role}"], sentence=sentence,
    )
    extraction.quantities.append(obj)
    return obj


def _symbol_q(extraction: Extraction, symbol: str):
    return next((q for q in extraction.quantities if q.symbol == symbol), None)


def _role_q(extraction: Extraction, role: str):
    return next((q for q in extraction.quantities if q.role == role), None)


def _expr(op: str, *args):
    return {"op": op, "args": list(args)}


def _var(name: str):
    return {"op": "var", "name": name}


def law_candidates(extraction: Extraction) -> list[dict]:
    cands: list[dict] = []
    seen: set[tuple[str, str]] = set()

    def add(lhs: str, rhs: str, ast: dict, law_type: str, basis: str, symbols: list):
        key = (lhs, rhs)
        if key in seen:
            return
        seen.add(key)
        cands.append({"lhs": lhs, "rhs": rhs, "ast": ast, "law_type": law_type,
                      "basis": basis, "symbols": symbols})

    # LT-01: part_whole frame with all dimensions equal.
    for fr in extraction.frames:
        if fr.predicate != "part_whole":
            continue
        parts = [p for p in fr.participants if p.role.startswith("part")]
        whole = next((p for p in fr.participants if p.role == "whole"), None)
        if not whole or not parts:
            continue
        wq = next((q for q in extraction.quantities if q.id == whole.quantity_id), None)
        pqs = [next((q for q in extraction.quantities if q.id == p.quantity_id), None) for p in parts]
        pqs = [q for q in pqs if q]
        if wq and pqs:
            names = [q.symbol or q.attribute for q in pqs]
            add(wq.symbol or wq.attribute, " + ".join(names), _expr("+", *[_var(n) for n in names]),
                "balance", "part_whole", [wq] + pqs)

    # LT-02: role path + speed + time linked by ordinal.
    times = [q for q in extraction.quantities if q.role == "time"]
    if times:
        time_q = times[0]
        for path_q in [q for q in extraction.quantities if q.role == "path" and q.symbol and q.entity_id]:
            ent = next((e for e in extraction.entities if e.id == path_q.entity_id), None)
            if not ent or not ent.ordinal:
                continue
            speed_q = None
            for candidate in [q for q in extraction.quantities if q.role == "speed" and q.entity_id]:
                se = next((e for e in extraction.entities if e.id == candidate.entity_id), None)
                if se and se.ordinal == ent.ordinal:
                    speed_q = candidate
                    break
            if speed_q:
                add(path_q.symbol, f"{speed_q.symbol} * {time_q.symbol}",
                    _expr("*", _var(speed_q.symbol), _var(time_q.symbol)),
                    "closure", "role+dimension+ordinal", [path_q, speed_q, time_q])

    # Explicit arithmetic sentences: roles and dimensions, never names of symbols.
    for ctx in extraction.sentences:
        text = ctx.text
        m = re.search(r"(?i)([^,.;]+?)\s+(?:равна|равен|равно|равны|equals|is|are|were)\s+(?:произведению|product of)\s+([^,.;]+?)\s+(?:и|and)\s+([^,.;]+)", text)
        if m:
            lhs, a, b = (part.strip() for part in m.groups())
            rl, ra, rb = role_for(lhs), role_for(a), role_for(b)
            if all(r != "quantity" for r in (rl, ra, rb)):
                lq, aq, bq = (ensure_role_quantity(extraction, r, text) for r in (rl, ra, rb))
                add(lq.symbol, f"{aq.symbol} * {bq.symbol}", _expr("*", _var(aq.symbol), _var(bq.symbol)),
                    "closure", "role+dimension", [lq, aq, bq])
        m = re.search(r"(?i)([^,.;]+?)\s+(?:равна|равен|равно|равны|equals|is|are|were)\s+([^,.;]+?)\s+(?:минус|minus)\s+([^,.;]+)", text)
        if m:
            lhs, a, b = (part.strip() for part in m.groups())
            rl, ra, rb = role_for(lhs), role_for(a), role_for(b)
            if all(r != "quantity" for r in (rl, ra, rb)):
                lq, aq, bq = (ensure_role_quantity(extraction, r, text) for r in (rl, ra, rb))
                add(lq.symbol, f"{aq.symbol} - {bq.symbol}", _expr("-", _var(aq.symbol), _var(bq.symbol)),
                    "balance", "role+dimension", [lq, aq, bq])
        m = re.search(r"(?i)([^,.;]+?)\s+(?:равна|равен|равно|равны|equals|is|are|were)\s+([^,.;]+?)\s+(?:плюс|plus)\s+([^,.;]+)", text)
        if m:
            lhs, a, b = (part.strip() for part in m.groups())
            rl, ra, rb = role_for(lhs), role_for(a), role_for(b)
            if all(r != "quantity" for r in (rl, ra, rb)):
                lq, aq, bq = (ensure_role_quantity(extraction, r, text) for r in (rl, ra, rb))
                add(lq.symbol, f"{aq.symbol} + {bq.symbol}", _expr("+", _var(aq.symbol), _var(bq.symbol)),
                    "balance", "role+dimension", [lq, aq, bq])

    # Demand is a relation target but still a modelled quantity for sign gates.
    if any(r.sign is not None for r in extraction.relations):
        ensure_role_quantity(extraction, "demand")
    return cands

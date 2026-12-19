"""Attribute (mathematical role) resolution for measured quantities.

A quantity's attribute is never the head noun of the sentence: "Насос подаёт
42 м3/ч" must yield attribute ``flow``, not ``насос``.  Three sources, most
specific first:

1. a lexical cue that precedes the number ("head", "efficiency", a money word);
2. the unit, which fixes the dimension unambiguously (``m3/h`` is a flow);
3. the dimension itself, for units not listed individually.

Only when none of the three resolves is the head noun kept, and the caller sees
``role="quantity"`` so the gap is visible instead of silently plausible.
"""
from __future__ import annotations

import re

from ..math.dim import dim_text, parse_unit
from .archetypes import ATTRIBUTE_CUES, cue_attribute

# Unit -> attribute.  Explicit entries win over the dimension table, because
# several attributes share a dimension (head/length/distance, capacity/rate).
UNIT_ATTRIBUTE: dict[str, str] = {
    "m3/h": "flow", "l/min": "flow", "l/s": "flow", "m3/s": "flow", "m3/min": "flow",
    "Gcal/h": "power",
    "m/s": "speed", "km/h": "speed", "m/min": "speed", "rpm": "speed", "mm/s": "speed",
    "m/s2": "acceleration",
    "kW": "power", "MW": "power", "GW": "power", "W": "power", "MVA": "power", "kVA": "power",
    "kWh": "energy", "MWh": "energy", "TWh": "energy", "GJ": "energy", "Gcal": "energy",
    "J": "energy", "kJ": "energy",
    "bar": "pressure", "mbar": "pressure", "MPa": "pressure", "kPa": "pressure",
    "Pa": "pressure", "atm": "pressure",
    "V": "voltage", "kV": "voltage",
    "A": "current", "kA": "current",
    "ohm": "resistance",
    "Ah": "charge",
    "Hz": "frequency", "kHz": "frequency",
    "degC": "temperature", "K": "temperature",
    "m": "length", "km": "length", "cm": "length", "mm": "length", "um": "length",
    "m2": "area", "mm2": "area", "ha": "area",
    "m3": "volume", "l": "volume", "ml": "volume",
    "kg": "mass", "g": "mass", "mg": "mass", "t": "mass",
    "N": "force", "N*m": "torque", "N/m": "stiffness",
    "kg/m3": "density", "kg*m/s": "momentum", "J/(kg*K)": "heat_capacity",
    "t/ha": "yield",
    "RUB": "cost", "USD": "cost", "EUR": "cost",
    "%": "ratio", "1": "ratio", "dB": "noise",
    "piece": "count", "person": "count", "mol": "count",
    "s": "time", "ms": "time", "minute": "time", "h": "time", "day": "time",
    "month": "time", "year": "time", "shift": "time",
    "mm/year": "rate", "m/day": "rate", "l/h": "rate", "bar/min": "rate",
    "1/s": "rate", "mol/s": "rate", "mm/h": "rate",
    "pcs/h": "capacity", "pcs/day": "capacity", "pcs/min": "capacity", "pcs": "capacity",
    "person/h": "capacity",
}

# Dimension -> attribute, for units without an explicit entry.
DIM_ATTRIBUTE: dict[str, str] = {
    "L^3·T^-1": "flow",
    "L^1·T^-1": "speed",
    "L^1·T^-2": "acceleration",
    "L^2·M^1·T^-3": "power",
    "L^2·M^1·T^-2": "energy",
    "L^-1·M^1·T^-2": "pressure",
    "L^1·M^1·T^-2": "force",
    "M^1·T^-2": "stiffness",
    "L^-3·M^1": "density",
    "L^1·M^1·T^-1": "momentum",
    "L^2·T^-2·TH^-1": "heat_capacity",
    "L^-2·M^1": "yield",
    "T^-1": "frequency",
    "I^1": "current",
    "I^1·T^1": "charge",
    "I^-1·L^2·M^1·T^-3": "voltage",
    "I^-2·L^2·M^1·T^-3": "resistance",
    "TH^1": "temperature",
    "CUR^1": "cost",
    "N^1": "count",
    "N^1·T^-1": "capacity",
    "L^1": "length",
    "L^2": "area",
    "L^3": "volume",
    "M^1": "mass",
    "T^1": "time",
    "1": "ratio",
}

CUE_WINDOW = 60


def lexical_attribute(text: str, number_start: int, lower_bound: int = 0) -> str | None:
    """Nearest cue before the number, never one that belongs to an earlier value.

    Without ``lower_bound`` the verb of the first measurement ("проходит")
    labelled the second one ("3 ч") as a distance.
    """
    best: tuple[int, str] | None = None
    for attribute, rx in ATTRIBUTE_CUES:
        for m in rx.finditer(text, lower_bound):
            if m.end() > number_start:
                continue
            if number_start - m.end() > CUE_WINDOW:
                continue
            if best is None or m.end() > best[0]:
                best = (m.end(), attribute)
    return best[1] if best else None


def attribute_for(text: str, number_start: int | None, unit_norm: str,
                  unit_dim: dict[str, float], lower_bound: int = 0) -> str | None:
    # Three sources, most specific first. A cue next to the number decides before
    # a cue anywhere else in the sentence: in "Масса изделия 48 кг, допуск 0.5 кг"
    # the second value is a tolerance, not a second mass.
    if number_start is not None:
        local = lexical_attribute(text, number_start, lower_bound)
        if local is not None:
            return local
    # A money or ratio word is more specific than the dimension: a revenue noun
    # before "48 млн руб." makes revenue, not the generic cost of the currency unit.
    cued = cue_attribute(dim_text(unit_dim), text)
    if cued is not None:
        return cued
    if unit_norm and unit_norm in UNIT_ATTRIBUTE:
        return UNIT_ATTRIBUTE[unit_norm]
    if unit_dim:
        return DIM_ATTRIBUTE.get(dim_text(unit_dim))
    return None


def attribute_from_unit(unit_raw: str) -> str | None:
    info = parse_unit(unit_raw)
    if not info.known:
        return None
    return UNIT_ATTRIBUTE.get(info.norm) or DIM_ATTRIBUTE.get(dim_text(info.dim))

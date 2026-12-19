"""Pint-backed unit parsing with a small Russian/engineering alias table."""
from __future__ import annotations

import re

import pint

ureg = pint.UnitRegistry()
for _definition in ("EUR = [currency]", "USD = [currency]", "RUB = [currency]"):
    try:
        ureg.define(_definition)
    except Exception:
        pass

ALIASES = {
    "МВт·ч": "MWh", "МВт*ч": "MWh", "мВт·ч": "mWh", "кВт·ч": "kWh",
    "МВт": "MW", "мВт": "mW", "кВт": "kW", "Вт": "W",
    "МДж": "MJ", "кДж": "kJ", "Дж": "J",
    "м3": "m^3", "м³": "m^3", "м2": "m^2", "м²": "m^2",
    "куб.м": "m^3", "кв.м": "m^2",
    "°C": "degC", "°F": "degF",
    "€": "EUR", "₽": "RUB", "$": "USD",
    "%": "percent", "шт": "count", "ед": "count", "чел": "count",
    "ч": "h", "мин": "min", "с": "s", "сут": "day",
    "т": "t", "кг": "kg", "г": "g", "км": "km", "м": "m", "см": "cm", "мм": "mm",
    "л": "L", "мл": "mL", "бар": "bar", "Па": "Pa", "кПа": "kPa", "МПа": "MPa",
    "об/мин": "rpm", "км/ч": "km/h", "м/с": "m/s",
}

_ALIAS_RE = re.compile("|".join(sorted((re.escape(k) for k in ALIASES), key=len, reverse=True)))
_SPACE = re.compile(r"\s+")
_EMPTY = {"", "-", "—", "–", "1", "dimensionless", "unitless", "none", "null"}


def normalize_unit(value: object) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    if text.lower() in _EMPTY:
        return ""
    text = _ALIAS_RE.sub(lambda m: ALIASES[m.group(0)], text)
    text = text.replace("·", "*").replace("⋅", "*").replace("−", "-")
    text = _SPACE.sub("", text)
    return text


def parse_unit(value: object) -> tuple[pint.Unit | None, str]:
    """Return (unit, error). Empty/unknown dimensions are a valid dimensionless unit."""
    text = normalize_unit(value)
    if not text:
        return ureg.dimensionless, ""
    try:
        return ureg.Unit(text), ""
    except Exception as exc:
        return None, f"unknown unit {value!r}: {exc}"


def dimension(value: object) -> tuple[tuple[str, int], ...] | None:
    unit, error = parse_unit(value)
    if unit is None:
        return None
    return tuple(sorted((str(key), int(power)) for key, power in unit.dimensionality.items()))


def dimension_text(value: object) -> str:
    unit, error = parse_unit(value)
    if unit is None:
        return "?"
    return str(unit.dimensionality) or "1"


def same_dimension(a: object, b: object) -> bool:
    da, db = dimension(a), dimension(b)
    return da is not None and db is not None and da == db


def known_units() -> list[str]:
    return sorted(ALIASES)

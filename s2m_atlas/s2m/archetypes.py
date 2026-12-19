"""Role patterns and expected dimensions. Domain words live here, never in law conditions.

Law templates may only consult role, dim, frame, entity and qualifiers (TZ 11.2).
"""
from __future__ import annotations
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Archetype:
    role: str
    pattern: str
    dim: str
    typical_units: tuple[str, ...] = ()


ARCHETYPES = (
    Archetype("path", r"расстоян|дистанц|путь|длин|path|distance|length", "L"),
    Archetype("speed", r"скорост|speed|velocity", "L/T"),
    Archetype("time", r"врем|длительност|time|duration|hour", "T"),
    Archetype("unit_cost", r"себестоимост|unit cost|cost per", "CUR/N"),
    Archetype("price", r"цен[аыуе]?|\bprice\b|unit price", "CUR/N"),
    Archetype("revenue", r"выручк|доход|revenue|sales", "CUR/T"),
    Archetype("cost", r"затрат|издержк|расход|cost|expense", "CUR/T"),
    Archetype("margin", r"марж|прибыл|margin|profit", "CUR/T"),
    Archetype("mass", r"масс[аыу]?|\bвес\b|mass|weight", "M"),
    Archetype("area", r"площад|area", "L^2"),
    Archetype("force", r"сил[аыу]|\bforce\b", "M*L/T^2"),
    Archetype("pressure", r"давлен|pressure", "M/(L*T^2)"),
    Archetype("energy", r"энерги|energy|work", "M*L^2/T^2"),
    Archetype("voltage", r"напряжен|voltage", "M*L^2/(T^3*I)"),
    Archetype("volume", r"объ[её]м|выпуск|производств|output|volume|throughput", "N/T"),
    Archetype("demand", r"спрос|потребност|demand", "N/T"),
    Archetype("capacity", r"мощь?ност|производительност|пропускн|capacity|rate", "N/T"),
    Archetype("power", r"мощь?ност|power", "M*L^2/T^3"),
    Archetype("headcount", r"численност|штат|сотрудник|headcount|staff", "N"),
    Archetype("ratio", r"доля|киум|коэффициент|процент|ratio|share|percent", "1"),
    Archetype("stock", r"запас|остаток|stock|inventory", "N"),
    Archetype("inflow", r"приход|поступлен|inflow", "N/T"),
    Archetype("outflow", r"расход|выбыт|outflow", "N/T"),
    Archetype("temperature", r"температур|temperature", "TH"),
    Archetype("quantity", r"количеств|amount|quantity", "N"),
)

_COMPILED = tuple((a, re.compile(a.pattern, re.IGNORECASE)) for a in ARCHETYPES)


def role_for(text: str, unit_norm: str = "") -> str:
    t = (text or "").lower()
    # A power unit disambiguates the otherwise shared capacity/power stem.
    if unit_norm in ("W", "kW", "MW", "GW"):
        return "power"
    for arch, rx in _COMPILED:
        if rx.search(t):
            return arch.role
    return "quantity"


def expected_dim(role: str) -> str:
    for arch in ARCHETYPES:
        if arch.role == role:
            return arch.dim
    return "1"


def role_patterns(role: str) -> tuple[str, ...]:
    for arch in ARCHETYPES:
        if arch.role == role:
            return (arch.pattern,)
    return ()


FRAME_PATTERNS = {
    "part_whole": r"состоит из|consists of|composed of|is made of|включает|includes",
    "objective": r"цель|goal|objective|minimi[sz]|maximi[sz]",
    "supply": r"поставля|supplies|supply|deliver|отгруж",
    "produce": r"производит|produces|manufactur|выпускает",
    "consume": r"потребля|consumes|uses up",
    "move": r"движ|moves|travel|встреч|meeting",
    "change": r"растёт|растет|падает|снижа|увеличива|уменьша|increases|decreases|grows|falls",
    "measure": r"равн|равен|равна|составля|is|equals|was|were",
}

ORDINAL_PATTERN = r"(?P<ord>перв\w*|втор\w*|трет\w*|четверт\w*|first|second|third|fourth|№\s*\d+|[A-ZА-Я](?![a-zа-я]))"

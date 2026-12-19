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


# anti-fixture: allow-begin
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
# anti-fixture: allow-end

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

# anti-fixture: allow-begin
# Attribute cues: the nearest cue before a number names its mathematical role.
# They live here with the other domain words; law conditions never read them.
ATTRIBUTE_CUES: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (attribute, re.compile(pattern, re.I)) for attribute, pattern in (
        ("efficiency", r"\b(кпд|efficiency)\b"),
        ("accuracy", r"\b(погрешност\w*|точност\w*|accuracy|tolerance class)\b"),
        ("head", r"\b(напор\w*|head)\b"),
        ("flow", r"\b(расход\w*|подач\w*|дебит\w*|flow|flow rate|discharge)\b"),
        ("pressure", r"\b(давлени\w*|pressure)\b"),
        ("temperature", r"\b(температур\w*|temperature)\b"),
        ("humidity", r"\b(влажност\w*|humidity)\b"),
        ("noise", r"\b(шум\w*|noise|db)\b"),
        ("mass", r"\b(масс\w*|вес\w*|mass|weight)\b"),
        ("distance", r"\b(проход\w*|проезж\w*|проехал\w*|пробег\w*|расстояни\w*|distance|mileage)\b"),
        ("length", r"\b(длин\w*|протяжённост\w*|length)\b"),
        ("distance", r"\b(расстояни\w*|пробег\w*|distance)\b"),
        ("area", r"\b(площад\w*|area)\b"),
        ("volume", r"\b(объём\w*|объем\w*|volume)\b"),
        ("speed", r"\b(скорост\w*|speed|velocity)\b"),
        ("power", r"\b(мощност\w*|power)\b"),
        ("energy", r"\b(энерги\w*|energy|потреблени\w*)\b"),
        ("voltage", r"\b(напряжени\w*|voltage)\b"),
        ("current", r"\b(ток\w*|current)\b"),
        ("frequency", r"\b(частот\w*|frequency)\b"),
        ("capacity", r"\b(пропускн\w*|производительност\w*|capacity|throughput)\b"),
        ("count", r"\b(количеств\w*|численност\w*|count|number of)\b"),
        ("ratio", r"\b(дол\w*|доля|процент\w*|share|ratio|rate of)\b"),
        ("margin", r"\b(маржа|марж\w*|margin)\b"),
        ("revenue", r"\b(выручк\w*|оборот\w*|revenue|turnover)\b"),
        ("unit_cost", r"\b(тариф\w*|цена за|unit cost|tariff)\b"),
        ("price", r"\b(цена|цену|price)\b"),
        ("cost", r"\b(стоимост\w*|затрат\w*|себестоимост\w*|cost|costs|expense\w*)\b"),
        # Service life is a nominal duration, process time is elapsed time; the
        # corpus keeps them apart, so the cue must too.
        ("duration", r"\b(срок\w*|ресурс\w*|гарантийн\w*|lifetime|service life)\b"),
        ("time", r"\b(врем\w*|длительност\w*|цикл\w*|простой|смен\w*|time|duration)\b"),
        ("load", r"\b(нагрузк\w*|load)\b"),
        ("force", r"\b(сила|усили\w*|force)\b"),
        ("degree", r"\b(степен\w*|градус\w*|угол\w*|degree)\b"),
        ("diameter", r"\b(диаметр\w*|diameter|bore)\b"),
        ("tolerance", r"\b(допуск\w*|tolerance)\b"),
        ("thickness", r"\b(толщин\w*|thickness)\b"),
        ("density", r"\b(плотност\w*|density)\b"),
        ("torque", r"\b(крутящ\w*|момент\w*|torque)\b"),
        ("stiffness", r"\b(жёсткост\w*|жесткост\w*|stiffness)\b"),
        ("rate", r"\b(ставк\w*|rate per|interest rate)\b"),
    )
)
# anti-fixture: allow-end


# A dimension decides the class, a domain word decides the member: currency is
# always "CUR^1", but выручка/себестоимость/цена are different attributes.
# anti-fixture: allow-begin
CUE_ATTRIBUTES: tuple[tuple[str, tuple[tuple[str, str], ...]], ...] = (
    ("CUR^1", (
        (r"выручк\w*|доход\w*|оборот\w*|revenue|sales", "revenue"),
        (r"себестоимост\w*|unit cost|cost per", "unit_cost"),
        (r"цен\w*|price", "price"),
        (r"прибыл\w*|маржа\w*|profit|margin", "profit"),
        (r"затрат\w*|расход\w*|cost|spend", "cost"),
    )),
    ("1", (
        (r"кпд|efficiency", "efficiency"),
        (r"влажност\w*|humidity", "humidity"),
        (r"точност\w*|погрешност\w*|accuracy|tolerance", "accuracy"),
        (r"марж\w*|margin", "margin"),
        (r"скидк\w*|discount", "discount"),
        # One name for one concept: the corpus classifies "доля" as ratio.
        (r"дол\w*|share", "ratio"),
        # A dimensionless noun declares the value's own dimension, so a bare
        # number after it is a quantity without inventing a physical unit.
        (r"плотност\w*|density", "density"),
        (r"индекс\w*|index", "index"),
        (r"числ\w*|number of", "count"),
        (r"глубин\w*|depth", "count"),
    )),
)
# anti-fixture: allow-end


def cue_attribute(dim: str, text: str) -> str | None:
    """Most specific attribute a domain word allows for this dimension."""
    for expected_dim, rules in CUE_ATTRIBUTES:
        if dim != expected_dim:
            continue
        for pattern, attribute in rules:
            if re.search(pattern, text, re.I):
                return attribute
    return None

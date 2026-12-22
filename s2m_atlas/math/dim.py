"""Dimensions and unit parsing with CUR/CNT/PER qualifiers.

Unknown units are never guessed: known=False and the caller creates E-UNIT/Gap.
"""
from __future__ import annotations
from dataclasses import dataclass, field
import re

BASE = ("M", "L", "T", "I", "TH", "N", "J", "CUR")


@dataclass(frozen=True)
class Qualifiers:
    currency: str | None = None
    count: str | None = None
    period: str | None = None

    def compatible(self, other: "Qualifiers") -> bool:
        return (self.currency == other.currency and self.count == other.count
                and self.period == other.period)


@dataclass(frozen=True)
class UnitInfo:
    raw: str
    norm: str
    dim: dict[str, float]
    qualifiers: Qualifiers = field(default_factory=Qualifiers)
    factor: float = 1.0
    known: bool = False
    dimensionless_declared: bool = False

    def compatible(self, other: "UnitInfo") -> bool:
        return dims_equal(self.dim, other.dim) and self.qualifiers.compatible(other.qualifiers)


def _norm(raw: str) -> str:
    s = (raw or "").strip().strip(".,;:!?").replace(" ", "")
    s = s.replace("·", "*").replace("⋅", "*").replace("×", "*")
    s = s.replace("²", "^2").replace("³", "^3")
    return s


# anti-fixture: allow-begin
ALIASES = {
    # length
    "m": "m", "м": "m", "km": "km", "км": "km", "cm": "cm", "см": "cm", "mm": "mm", "мм": "mm",
    # time
    "s": "s", "с": "s", "sec": "s", "сек": "s", "h": "h", "ч": "h", "hour": "h", "hours": "h",
    "day": "day", "день": "day", "сут": "day", "сутки": "day", "дней": "day", "year": "year", "год": "year",
    "года": "year", "лет": "year", "month": "month", "мес": "month", "месяц": "month", "shift": "shift",
    "смена": "shift", "смену": "shift", "смен": "shift", "час": "h", "часа": "h", "часов": "h",
    "minute": "minute", "min": "minute", "минут": "minute", "минута": "minute", "минуты": "minute",
    "kg": "kg", "кг": "kg", "g": "g", "г": "g", "mg": "mg", "мг": "mg",
    "t": "t", "т": "t", "ton": "t", "tonne": "t", "тонн": "t", "тонна": "t", "тонны": "t",
    "n": "N", "н": "N", "newton": "N", "pa": "Pa", "па": "Pa", "kpa": "kPa", "кпа": "kPa",
    "j": "J", "дж": "J", "kj": "kJ", "кдж": "kJ", "v": "V", "в": "V", "volt": "V", "вольт": "V",
    # power / energy
    "w": "W", "вт": "W", "kw": "kW", "квт": "kW", "mw": "MW", "мвт": "MW", "gw": "GW", "гвт": "GW", "tw": "TW", "твт": "TW",
    "kwh": "kWh", "квтч": "kWh", "кВт·ч": "kWh", "квт·ч": "kWh", "mwh": "MWh", "мвтч": "MWh",
    # currency
    "rub": "RUB", "rur": "RUB", "руб": "RUB", "₽": "RUB", "rubles": "RUB", "ruble": "RUB",
    "roubles": "RUB", "rouble": "RUB",
    "usd": "USD", "$": "USD", "dollars": "USD", "dollar": "USD",
    "eur": "EUR", "€": "EUR", "euros": "EUR", "euro": "EUR",
    # Dutch (nl is a target language): a currency, a count or a period noun
    # after a number is the unit, as in the Russian inflections below.
    "euro's": "EUR",
    # count
    "piece": "piece", "pieces": "piece", "шт": "piece", "pcs": "piece", "дет": "piece", "деталь": "piece",
    "person": "person", "people": "person", "чел": "person", "человек": "person",
    # ratio
    "%": "%", "percent": "%", "процент": "%", "проц": "%",
    # temperature
    "c": "degC", "°c": "degC", "degc": "degC", "ц": "degC",
    # area/volume
    "m2": "m2", "м2": "m2", "m²": "m2", "м²": "m2", "m3": "m3", "м3": "m3", "m³": "m3", "м³": "m3",
    "l": "l", "л": "l", "ml": "ml", "мл": "ml", "mm2": "mm2", "мм2": "mm2",
    "ha": "ha", "га": "ha", "um": "um", "мкм": "um", "ms": "ms", "мс": "ms",
    "s2": "s2", "с2": "s2", "k": "K", "к": "K", "kelvin": "K",
    # electrical / magnetic
    "a": "A", "а": "A", "amp": "A", "ampere": "A", "ka": "kA", "ка": "kA",
    "kv": "kV", "кв": "kV", "ohm": "ohm", "ом": "ohm", "ω": "ohm",
    "hz": "Hz", "гц": "Hz", "khz": "kHz", "кгц": "kHz",
    "ah": "Ah", "ач": "Ah", "mva": "MVA", "мва": "MVA", "kva": "kVA", "ква": "kVA",
    "db": "dB", "дб": "dB",
    # pressure / energy / rate
    "bar": "bar", "бар": "bar", "mbar": "mbar", "мбар": "mbar",
    "mpa": "MPa", "мпа": "MPa", "atm": "atm", "атм": "atm",
    "gj": "GJ", "гдж": "GJ", "gcal": "Gcal", "гкал": "Gcal",
    "twh": "TWh", "твтч": "TWh", "твт·ч": "TWh", "rpm": "rpm", "об/мин": "rpm",
    "mol": "mol", "моль": "mol", "1": "1",
    # Russian inflections: a count, a duration or a currency noun after a number
    # is the unit, otherwise "4 линии" and "48 млн рублей" are dropped entirely.
    "штук": "piece", "штука": "piece", "штуки": "piece",
    "задач": "piece", "задача": "piece", "задачи": "piece",
    "узлов": "piece", "узел": "piece", "узла": "piece", "узлы": "piece",
    "линия": "piece", "линии": "piece", "линий": "piece",
    "изделие": "piece", "изделия": "piece", "изделий": "piece",
    "детали": "piece", "деталей": "piece",
    "станок": "piece", "станка": "piece", "станков": "piece",
    "комплект": "piece", "комплекта": "piece", "комплектов": "piece",
    "рейс": "piece", "рейса": "piece", "рейсов": "piece",
    "заказ": "piece", "заказа": "piece", "заказов": "piece",
    "партия": "piece", "партии": "piece", "партий": "piece",
    "вагон": "piece", "вагона": "piece", "вагонов": "piece",
    "контейнер": "piece", "контейнера": "piece", "контейнеров": "piece",
    "человека": "person", "людей": "person",
    "сотрудник": "person", "сотрудника": "person", "сотрудников": "person",
    "оператор": "person", "оператора": "person", "операторов": "person",
    "водитель": "person", "водителя": "person", "водителей": "person",
    "клиент": "person", "клиента": "person", "клиентов": "person",
    "рубль": "RUB", "рубля": "RUB", "рублей": "RUB", "евро": "EUR",
    "год": "year", "года": "year", "лет": "year",
    "месяц": "month", "месяца": "month", "месяцев": "month",
    "день": "day", "дня": "day", "дней": "day",
    "час": "h", "часа": "h", "часов": "h",
    "минута": "minute", "минуты": "minute", "минут": "minute",
    "секунда": "s", "секунды": "s", "секунд": "s",
    "неделя": "week", "недели": "week", "недель": "week",
    "stuk": "piece", "stuks": "piece", "pallet": "piece", "pallets": "piece",
    "doos": "piece", "dozen": "piece", "partij": "piece", "bestelling": "piece",
    "kilogram": "kg", "kilogrammen": "kg", "kilo": "kg",
    "liter": "l", "liters": "l", "tonnen": "t",
    "tonnes": "t", "tons": "t", "kilometres": "km", "metres": "m",
    "centimetres": "cm", "millimetres": "mm", "kilograms": "kg", "hours": "h",
    "graad": "degC", "graden": "degC",
    "minuut": "minute", "minuten": "minute", "uur": "h", "uren": "h",
    "dag": "day", "dagen": "day", "week": "week", "weken": "week",
    "maand": "month", "maanden": "month", "jaar": "year", "jaren": "year",
    "seconde": "s", "seconden": "s", "ploeg": "shift", "ploegen": "shift",
    "dienst": "shift", "diensten": "shift",
    "смена": "shift", "смены": "shift", "смен": "shift",
    "мин": "minute",
    "бутылка": "piece", "бутылки": "piece", "бутылок": "piece",
    "ящик": "piece", "ящика": "piece", "ящиков": "piece",
    "коробка": "piece", "коробки": "piece", "коробок": "piece",
    "паллета": "piece", "паллеты": "piece", "паллет": "piece",
    "мешок": "piece", "мешка": "piece", "мешков": "piece",
    "рулон": "piece", "рулона": "piece", "рулонов": "piece",
    "лист": "piece", "листа": "piece", "листов": "piece",
    "пачка": "piece", "пачки": "piece", "пачек": "piece",
    "упаковка": "piece", "упаковки": "piece", "упаковок": "piece",
    "канистра": "piece", "канистры": "piece", "канистр": "piece",
    # graph and network counts: a number before these nouns is a count, not a
    # stray integer.  Without them "48 вершин и 96 рёбер" produced nothing.
    "точка": "piece", "точки": "piece", "точек": "piece",
    "машина": "piece", "машины": "piece", "машин": "piece",
    "узел": "piece", "узла": "piece", "узлов": "piece", "узлы": "piece",
    "вершина": "piece", "вершины": "piece", "вершин": "piece",
    "ребро": "piece", "ребра": "piece", "рёбер": "piece",
    "связь": "piece", "связи": "piece", "связей": "piece",
    "кольцо": "piece", "кольца": "piece", "колец": "piece",
    "уровень": "piece", "уровня": "piece", "уровней": "piece",
    "поставщик": "piece", "поставщика": "piece", "поставщиков": "piece",
    "единица": "piece", "единицы": "piece", "единиц": "piece",
}
# anti-fixture: allow-end

# A count rate names its period in words: "1200 бутылок в час" is piece/h.
# anti-fixture: allow-begin
PERIOD_UNIT = {"час": "h", "часа": "h", "часов": "h", "минуту": "min", "минуты": "min",
               "мин": "min", "сутки": "day", "суток": "day", "день": "day", "дня": "day",
               "месяц": "month", "месяца": "month", "год": "year", "года": "year",
               "смену": "shift", "смены": "shift", "неделю": "week", "недели": "week",
               "hour": "h", "minute": "min", "day": "day", "month": "month", "year": "year",
               "shift": "shift", "week": "week", "second": "s", "seconds": "s",
               "minuut": "min", "minuten": "min", "uur": "h", "uren": "h",
               "dag": "day", "dagen": "day", "week": "week", "weken": "week",
               "maand": "month", "maanden": "month", "jaar": "year", "jaren": "year",
               "seconde": "s", "seconden": "s", "ploeg": "shift", "ploegen": "shift",
               "dienst": "shift", "diensten": "shift",
               "секунду": "s", "секунды": "s", "секунд": "s"}
# anti-fixture: allow-end

BASE_UNITS: dict[str, UnitInfo] = {
    "m": UnitInfo("m", "m", {"L": 1}, factor=1.0, known=True),
    "km": UnitInfo("km", "km", {"L": 1}, factor=1000.0, known=True),
    "cm": UnitInfo("cm", "cm", {"L": 1}, factor=0.01, known=True),
    "mm": UnitInfo("mm", "mm", {"L": 1}, factor=0.001, known=True),
    "s": UnitInfo("s", "s", {"T": 1}, factor=1.0, known=True),
    "h": UnitInfo("h", "h", {"T": 1}, factor=3600.0, known=True),
    "day": UnitInfo("day", "day", {"T": 1}, factor=86400.0, known=True),
    "year": UnitInfo("year", "year", {"T": 1}, factor=31536000.0, known=True),
    "month": UnitInfo("month", "month", {"T": 1}, factor=2628000.0, known=True),
    "shift": UnitInfo("shift", "shift", {"T": 1}, factor=28800.0, known=True),
    "minute": UnitInfo("minute", "minute", {"T": 1}, factor=60.0, known=True),
    "kg": UnitInfo("kg", "kg", {"M": 1}, factor=1.0, known=True),
    "g": UnitInfo("g", "g", {"M": 1}, factor=0.001, known=True),
    "mg": UnitInfo("mg", "mg", {"M": 1}, factor=1e-6, known=True),
    "t": UnitInfo("t", "t", {"M": 1}, factor=1000.0, known=True),
    "N": UnitInfo("N", "N", {"M": 1, "L": 1, "T": -2}, factor=1.0, known=True),
    "Pa": UnitInfo("Pa", "Pa", {"M": 1, "L": -1, "T": -2}, factor=1.0, known=True),
    "kPa": UnitInfo("kPa", "kPa", {"M": 1, "L": -1, "T": -2}, factor=1000.0, known=True),
    "J": UnitInfo("J", "J", {"M": 1, "L": 2, "T": -2}, factor=1.0, known=True),
    "kJ": UnitInfo("kJ", "kJ", {"M": 1, "L": 2, "T": -2}, factor=1000.0, known=True),
    "V": UnitInfo("V", "V", {"M": 1, "L": 2, "T": -3, "I": -1}, factor=1.0, known=True),
    "W": UnitInfo("W", "W", {"M": 1, "L": 2, "T": -3}, factor=1.0, known=True),
    "kW": UnitInfo("kW", "kW", {"M": 1, "L": 2, "T": -3}, factor=1000.0, known=True),
    "MW": UnitInfo("MW", "MW", {"M": 1, "L": 2, "T": -3}, factor=1e6, known=True),
    "GW": UnitInfo("GW", "GW", {"M": 1, "L": 2, "T": -3}, factor=1e9, known=True),
    "TW": UnitInfo("TW", "TW", {"M": 1, "L": 2, "T": -3}, factor=1e12, known=True),
    "kWh": UnitInfo("kWh", "kWh", {"M": 1, "L": 2, "T": -2}, factor=3.6e6, known=True),
    "MWh": UnitInfo("MWh", "MWh", {"M": 1, "L": 2, "T": -2}, factor=3.6e9, known=True),
    "RUB": UnitInfo("RUB", "RUB", {"CUR": 1}, Qualifiers(currency="RUB"), known=True),
    "USD": UnitInfo("USD", "USD", {"CUR": 1}, Qualifiers(currency="USD"), known=True),
    "EUR": UnitInfo("EUR", "EUR", {"CUR": 1}, Qualifiers(currency="EUR"), known=True),
    "piece": UnitInfo("piece", "piece", {"N": 1}, Qualifiers(count="piece"), known=True),
    "person": UnitInfo("person", "person", {"N": 1}, Qualifiers(count="person"), known=True),
    "%": UnitInfo("%", "1", {}, dimensionless_declared=True, known=True, factor=0.01),
    "degC": UnitInfo("degC", "degC", {"TH": 1}, known=True),
    "m2": UnitInfo("m2", "m2", {"L": 2}, known=True),
    "m3": UnitInfo("m3", "m3", {"L": 3}, known=True),
    "l": UnitInfo("l", "l", {"L": 3}, factor=1e-3, known=True),
    "ml": UnitInfo("ml", "ml", {"L": 3}, factor=1e-6, known=True),
    "mm2": UnitInfo("mm2", "mm2", {"L": 2}, factor=1e-6, known=True),
    "ha": UnitInfo("ha", "ha", {"L": 2}, factor=1e4, known=True),
    "um": UnitInfo("um", "um", {"L": 1}, factor=1e-6, known=True),
    "ms": UnitInfo("ms", "ms", {"T": 1}, factor=1e-3, known=True),
    "s2": UnitInfo("s2", "s2", {"T": 2}, factor=1.0, known=True),
    "K": UnitInfo("K", "K", {"TH": 1}, known=True),
    "A": UnitInfo("A", "A", {"I": 1}, known=True),
    "kA": UnitInfo("kA", "kA", {"I": 1}, factor=1e3, known=True),
    "kV": UnitInfo("kV", "kV", {"M": 1, "L": 2, "T": -3, "I": -1}, factor=1e3, known=True),
    "ohm": UnitInfo("ohm", "ohm", {"M": 1, "L": 2, "T": -3, "I": -2}, known=True),
    "Hz": UnitInfo("Hz", "Hz", {"T": -1}, known=True),
    "kHz": UnitInfo("kHz", "kHz", {"T": -1}, factor=1e3, known=True),
    "rpm": UnitInfo("rpm", "rpm", {"T": -1}, factor=1 / 60.0, known=True),
    "Ah": UnitInfo("Ah", "Ah", {"I": 1, "T": 1}, factor=3600.0, known=True),
    "MVA": UnitInfo("MVA", "MVA", {"M": 1, "L": 2, "T": -3}, factor=1e6, known=True),
    "kVA": UnitInfo("kVA", "kVA", {"M": 1, "L": 2, "T": -3}, factor=1e3, known=True),
    "dB": UnitInfo("dB", "dB", {}, dimensionless_declared=True, known=True),
    "1": UnitInfo("1", "1", {}, dimensionless_declared=True, known=True),
    "bar": UnitInfo("bar", "bar", {"M": 1, "L": -1, "T": -2}, factor=1e5, known=True),
    "mbar": UnitInfo("mbar", "mbar", {"M": 1, "L": -1, "T": -2}, factor=100.0, known=True),
    "MPa": UnitInfo("MPa", "MPa", {"M": 1, "L": -1, "T": -2}, factor=1e6, known=True),
    "atm": UnitInfo("atm", "atm", {"M": 1, "L": -1, "T": -2}, factor=101325.0, known=True),
    "GJ": UnitInfo("GJ", "GJ", {"M": 1, "L": 2, "T": -2}, factor=1e9, known=True),
    "Gcal": UnitInfo("Gcal", "Gcal", {"M": 1, "L": 2, "T": -2}, factor=4.184e9, known=True),
    "TWh": UnitInfo("TWh", "TWh", {"M": 1, "L": 2, "T": -2}, factor=3.6e15, known=True),
    "mol": UnitInfo("mol", "mol", {"N": 1}, Qualifiers(count="mol"), known=True),
}


def dims_equal(a: dict[str, float], b: dict[str, float], eps: float = 1e-9) -> bool:
    keys = set(a) | set(b)
    return all(abs(a.get(k, 0.0) - b.get(k, 0.0)) < eps for k in keys)


def dim_mul(a: dict[str, float], b: dict[str, float], sign: int = 1) -> dict[str, float]:
    out = dict(a)
    for k, v in b.items():
        out[k] = out.get(k, 0.0) + sign * v
        if abs(out[k]) < 1e-12:
            del out[k]
    return out


def dim_pow(a: dict[str, float], p: float) -> dict[str, float]:
    return {k: v * p for k, v in a.items() if abs(v * p) > 1e-12}


def _strip_outer(expr: str) -> str:
    expr = expr.strip()
    while expr.startswith("(") and expr.endswith(")"):
        depth = 0
        for i, ch in enumerate(expr):
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0 and i != len(expr) - 1:
                    return expr
        expr = expr[1:-1].strip()
    return expr


def _top_split(expr: str, op: str) -> tuple[str, str] | None:
    depth = 0
    for i, ch in enumerate(expr):
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == op and depth == 0:
            return expr[:i], expr[i + 1:]
    return None


def _merge_qual(a: Qualifiers, b: Qualifiers) -> Qualifiers:
    return Qualifiers(a.currency or b.currency, a.count or b.count, a.period or b.period)


def _parse_expr(expr: str, sign: int = 1) -> UnitInfo:
    expr = _strip_outer(expr)
    if not expr:
        return UnitInfo("", "", {}, known=False)
    # exact alias first (m2, kWh, ...)
    key = expr.lower()
    if key in ALIASES:
        base = BASE_UNITS[ALIASES[key]]
        return UnitInfo(expr, base.norm, dict(base.dim), base.qualifiers,
                        base.factor ** sign, base.known, base.dimensionless_declared)
    split = _top_split(expr, "/")
    if split:
        left, right = split
        a = _parse_expr(left, 1)
        b = _parse_expr(right, 1)
        if not (a.known and b.known):
            return UnitInfo(expr, expr, {}, known=False)
        dim = dim_mul(a.dim, b.dim, -1)
        qual = _merge_qual(a.qualifiers, b.qualifiers)
        return UnitInfo(expr, expr, dim, qual, a.factor / b.factor, True, False)
    split = _top_split(expr, "*")
    if split:
        left, right = split
        a = _parse_expr(left, sign)
        b = _parse_expr(right, sign)
        if not (a.known and b.known):
            return UnitInfo(expr, expr, {}, known=False)
        dim = dim_mul(a.dim, b.dim, 1)
        qual = _merge_qual(a.qualifiers, b.qualifiers)
        return UnitInfo(expr, expr, dim, qual, a.factor * b.factor, True, False)
    m = re.fullmatch(r"(.+?)(?:\^([0-9]+))?", expr)
    if not m:
        return UnitInfo(expr, expr, {}, known=False)
    name, exp = m.group(1), int(m.group(2) or 1)
    if name == expr:
        return UnitInfo(expr, expr, {}, known=False)
    info = _parse_expr(name, sign)
    if not info.known:
        return UnitInfo(expr, expr, {}, known=False)
    norm = info.norm if exp == 1 else f"{info.norm}^{exp}"
    return UnitInfo(expr, norm, dim_pow(info.dim, exp), info.qualifiers,
                    info.factor ** exp, True, info.dimensionless_declared)


def parse_unit(raw: str) -> UnitInfo:
    text = _norm(raw)
    if not text:
        return UnitInfo(raw, "", {}, known=False)
    info = _parse_expr(text)
    if not info.known:
        return UnitInfo(raw, text, {}, known=False)
    qual = info.qualifiers
    # A per-period qualifier only belongs to count/currency rates, not to speed.
    if info.dim.get("T") == -1 and (qual.count or qual.currency):
        qual = Qualifiers(qual.currency, qual.count, "period")
    return UnitInfo(raw, info.norm, info.dim, qual, info.factor, True, info.dimensionless_declared)

def dim_text(dim: dict[str, float]) -> str:
    if not dim:
        return "1"
    return "·".join(f"{k}^{v:g}" for k, v in sorted(dim.items()))

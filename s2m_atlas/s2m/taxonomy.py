"""The closed attribute taxonomy and the rules that fill it.

The corpus is the specification (TZ111 §10): every measured value carries one of
the 45 classes below and nothing else, so a class outside this set is a bug, not
a new idea, and the gate suite fails on it.

Resolution is local, because a sentence can hold two values of different classes:
"Допуск на диаметр 50 мм составляет 0.2 мм" measures a diameter and a tolerance.
The number attaches to a noun phrase; that phrase's head names the class. When
the number follows a verb, the clause subject names it. A construction outranks
both: "растёт на 0.2 бар в минуту" is a rate even though "бар" is a pressure.
"""
from __future__ import annotations

import re

from .s02_morph import analyse

# The 45 classes the corpus measures. Adding one is a specification change: it
# needs a corpus document that uses it and a rule that reaches it.
ATTRIBUTE_CLASSES = frozenset({
    "acceleration", "accuracy", "area", "capacity", "cost", "count", "current",
    "degree", "density", "diameter", "distance", "duration", "efficiency",
    "energy", "flow", "force", "frequency", "head", "heat_capacity", "humidity",
    "index", "length", "load", "margin", "mass", "momentum", "noise", "power",
    "pressure", "price", "rate", "ratio", "resistance", "revenue", "speed",
    "stiffness", "temperature", "thickness", "time", "tolerance", "torque",
    "unit_cost", "voltage", "volume", "weight",
    # Explicit abstention, never a measurement: a value whose class the text
    # does not name carries "unknown" and a typed gap.
    "unknown",
})

# Property noun -> class. The corpus vocabulary, not a thesaurus: a word enters
# here when a corpus document measures that class with it.
PROPERTY_CLASSES: tuple[tuple[str, str], ...] = (
    (r"себестоимост|тариф|kostprijs", "unit_cost"),
    (r"стоимост|kosten", "cost"),
    (r"цен|чек|курс|prijs", "price"),
    (r"выручк|доход|оборот|omzet", "revenue"),
    (r"прибыл|winst", "revenue"),
    (r"марж|рентабельн|marge", "margin"),
    (r"скидк|коэффициент|ставк|korting|aandeel", "ratio"),
    (r"индекс", "index"),
    (r"допуск|tolerantie", "tolerance"),
    (r"диаметр|doorgang", "diameter"),
    (r"толщин|dikte", "thickness"),
    (r"плотност|dichtheid", "density"),
    (r"тепло[её]мк", "heat_capacity"),
    (r"ж[её]сткост", "stiffness"),
    (r"крутящ|момент", "torque"),
    (r"импульс", "momentum"),
    (r"срок|ресурс|гарантийн|levensduur", "duration"),
    (r"врем|длительн|цикл|простой|смен|tijd|duur", "time"),
    (r"напор|head|opvoerhoogte|pershoogte", "head"),
    (r"расход|подач|дебит|flow|debiet", "flow"),
    (r"давлен|pressure|druk", "pressure"),
    (r"температур|temperature|temperatuur", "temperature"),
    (r"влажност|humidity|vochtigheid", "humidity"),
    (r"шум|noise|geluid|lawaai", "noise"),
    (r"масс|mass|massa", "mass"),
    (r"вес|weight|gewicht", "weight"),
    (r"объ[её]м|ёмкост|емкост|volume|inhoud", "volume"),
    (r"скорост|speed|velocity|snelheid", "speed"),
    (r"ускорен|acceleration", "acceleration"),
    (r"мощност|power|vermogen", "power"),
    (r"нагрузк|load|belasting", "load"),
    (r"энерг|потреблен|energy|energie", "energy"),
    (r"напряжен|voltage|spanning", "voltage"),
    (r"ток|current|stroomsterkte|stroom", "current"),
    (r"частот|frequency|frequentie", "frequency"),
    (r"производительн|пропускн|capacity|capaciteit|doorvoer", "capacity"),
    (r"площад|area|oppervlak", "area"),
    (r"длин|length|lengte", "length"),
    (r"расстоян|пробег|distance|afstand", "distance"),
    (r"кпд|efficiency|rendement", "efficiency"),
    (r"погрешност|точност|ошибк|accuracy", "accuracy"),
    (r"степен|градус|угол|degree", "degree"),
    (r"количеств|численност|count|aantal", "count"),
    (r"сопротивлен|resistance", "resistance"),
    (r"усили|сил|force|kracht", "force"),
    (r"дол(?:я|и|ю|ей|ям|ями|ях)\b", "ratio"),
    # English property words: the corpus mixes languages in one stratum, and a
    # table header can be English while its values are Russian.
    (r"price\b", "price"), (r"cost\b", "cost"), (r"revenue\b", "revenue"),
    (r"profit\b", "revenue"), (r"margin\b", "margin"), (r"rate\b", "rate"),
    (r"ratio\b", "ratio"), (r"share\b", "ratio"), (r"index\b", "index"),
    (r"tolerance\b", "tolerance"), (r"diameter\b", "diameter"),
    (r"thickness\b", "thickness"), (r"density\b", "density"),
    (r"torque\b", "torque"), (r"momentum\b", "momentum"),
    (r"stiffness\b", "stiffness"), (r"heat capacity\b", "heat_capacity"),
    (r"duration\b", "duration"), (r"lifetime\b", "duration"),
    (r"flow\b", "flow"), (r"pressure\b", "pressure"),
    (r"temperature\b", "temperature"), (r"humidity\b", "humidity"),
    (r"noise\b", "noise"), (r"mass\b", "mass"), (r"weight\b", "weight"),
    (r"volume\b", "volume"), (r"speed\b", "speed"), (r"velocity\b", "speed"),
    (r"acceleration\b", "acceleration"), (r"power\b", "power"), (r"load\b", "load"),
    (r"energy\b", "energy"), (r"voltage\b", "voltage"), (r"current\b", "current"),
    (r"frequency\b", "frequency"), (r"capacity\b", "capacity"),
    (r"area\b", "area"), (r"length\b", "length"), (r"distance\b", "distance"),
    (r"efficiency\b", "efficiency"), (r"accuracy\b", "accuracy"),
    (r"degree\b", "degree"), (r"count\b", "count"), (r"resistance\b", "resistance"),
    (r"force\b", "force"), (r"head\b", "head"),
)

_COMPILED_PROPERTY = tuple((re.compile(r"(?<![а-яa-z])(?:" + p + r")", re.I), cls)
                           for p, cls in PROPERTY_CLASSES)

# A phrase decides before its head word: "скорость реакции" is a rate, not a speed.
PHRASE_CLASSES: tuple[tuple[re.Pattern[str], str], ...] = tuple(
    (re.compile(p, re.I), cls) for p, cls in (
        (r"скорост\w*\s+(?:реакци|рост|коррози|изменени)", "rate"),
        (r"темп\w*\s+(?:рост|прирост)", "rate"),
        (r"расход\s+топлива", "volume"),
    )
)

# The clause boundary resets the window: a value after a comma belongs to the
# words after that comma.
CLAUSE_BREAK = re.compile(r"[,;:()|]|\bпри\b|\bи\b|\bа\b|\bно\b|\bдля\b|\bс\b|\band\b|\bbut\b|\bor\b|\ben\b|\bmaar\b", re.I)
WORD = re.compile(r"[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё-]*")
# The morphology table reads several prepositions as nouns, so the chain walk
# stops at an explicit list instead of trusting the part of speech.
PREPOSITIONS = frozenset({
    "в", "во", "на", "с", "со", "от", "до", "по", "для", "при", "из", "к", "ко",
    "о", "об", "под", "над", "без", "через", "между", "после", "перед", "около",
    "вокруг", "кроме", "сквозь", "вдоль", "про", "у", "за", "in", "on", "at",
    "from", "to", "of", "for", "with", "per", "over", "under", "by",
})

RATE_CUE = re.compile(r"\b(раст[её]т|растут|снижа\w*|уменьша\w*|увеличива\w*|"
                      r"падает|падают|decays?|grows?|increases?|decreases?)\b", re.I)
PER_TIME = re.compile(r"(/\s*(s|min|h|day|year|month)|\bв\s+(секунду|минуту|час|сутки|год|месяц)\b|"
                      r"\bper\s+(second|minute|hour|day|year)\b)", re.I)
PER_UNIT = re.compile(r"\bза\s+\S+|/\s*\S+", re.I)
GRAPH_NOUNS = re.compile(r"\b(узел\w*|вершин\w*|ребр\w*|связ\w*|поставщик\w*|"
                         r"node|vertex|edge|graph)\b", re.I)

# A percentage is a ratio unless the property names a class measured in percent
# by definition.
RATIO_KEEPERS = frozenset({"ratio", "margin", "efficiency", "accuracy", "humidity",
                           "index", "noise"})

# A property the unit contradicts. "Пропускная способность 250 м3/ч" is a flow:
# the corpus measures capacity in pieces per time and in ampere-hours.
PROPERTY_YIELDS_TO_UNIT: dict[str, frozenset[str]] = {
    "capacity": frozenset({"flow"}),
    "volume": frozenset({"flow", "capacity"}),
    "flow": frozenset({"volume", "mass"}),
    "load": frozenset({"power"}),
    "frequency": frozenset({"speed"}),
    "weight": frozenset({"mass"}),
    "mass": frozenset({"weight"}),
}


RANGE_PREPOSITIONS = re.compile(r"\b(?:от|до|с|from|to|between)\s*$", re.I)


def _is_range_pp(segment: str) -> bool:
    """ "с 100 до 118" keeps the clause subject; "на 100 км" does not."""
    return bool(RANGE_PREPOSITIONS.search(segment.rstrip()))


def _class_of_word(word: str) -> str | None:
    for rx, cls in _COMPILED_PROPERTY:
        if rx.search(word or ""):
            return cls
    return None


def _clause_segment(text: str, number_start: int, lower_bound: int = 0) -> str:
    # The clause boundary is punctuation, not the previous number: "15–18 %"
    # is one clause and the property before 15 also names 18.
    head = text[max(0, number_start - 90):number_start]
    cut = 0
    for m in CLAUSE_BREAK.finditer(head):
        cut = m.end()
    return head[cut:]


def _phrase_class(segment: str) -> str | None:
    for rx, cls in PHRASE_CLASSES:
        if rx.search(segment):
            return cls
    return None


def _noun_phrase(segment: str) -> tuple[str | None, bool, str]:
    """(head noun, introduced by a preposition, phrase text) of the phrase at the end.

    "Сила давления" is one phrase whose head is "сила"; "на диаметр" is a
    prepositional phrase whose head is "диаметр"; a number after a verb has no
    phrase at all, and then the clause subject speaks for it.
    """
    tokens = list(WORD.finditer(segment))
    chain: list[str] = []
    start = len(segment)
    for m in reversed(tokens):
        word = m.group(0)
        if word.lower() in PREPOSITIONS:
            # The phrase is the words after the preposition, so its own head wins:
            # "на диаметр 50" is a diameter even though "Допуск" opened the clause.
            head = _first_noun(chain)
            if head is not None:
                return (head, True, segment[start:])
            # "диаметром около 108": the property sits before the preposition and
            # still names the value. "28 л на 100 км" has a unit there instead.
            before = segment[:m.start()].rstrip()
            prev = WORD.search(before[::-1])
            if prev is not None:
                word_before = prev.group(0)[::-1]
                cls = _class_of_word(word_before)
                if cls is not None:
                    return (word_before, True, segment[start:])
            return (None, True, segment[start:])
        info = analyse(word)
        if info.pos in ("noun", "adj", "participle"):
            chain.append(word)
            start = m.start()
            continue
        break
    return (_first_noun(chain), False, segment[start:])


def _first_noun(chain: list[str]) -> str | None:
    for word in reversed(chain):
        if analyse(word).pos == "noun":
            return word
    return None


def _clause_head(segment: str) -> str | None:
    """First property noun of the clause, used when the number follows a verb."""
    for m in WORD.finditer(segment):
        cls = _class_of_word(m.group(0))
        if cls is not None:
            return m.group(0)
    return None


def _sentence_prefix(text: str, number_start: int, lower_bound: int = 0) -> str:
    head = text[max(lower_bound, number_start - 160):number_start]
    cut = max(head.rfind(". "), head.rfind("; "), head.rfind("\n"))
    return head[cut + 1:] if cut >= 0 else head


def _tail_class(text: str, number_start: int) -> str | None:
    """A property named right after the unit: "28 m head".

    The scan stops at a preposition or punctuation, so "40 м3/ч при напоре 32 м"
    does not read the second value's noun as the first value's class.
    """
    tail = re.split(r"[,;:.()|]", text[number_start:number_start + 24])[0]
    tail = re.sub(r"^[\d\s.,]+", "", tail)
    words = WORD.findall(tail)
    # The first word is the unit itself; only the word right after it can name
    # the class, and only when no punctuation ended the phrase.
    for word in words[1:2]:
        if word.lower() in PREPOSITIONS:
            return None
        cls = _class_of_word(word)
        if cls is not None:
            return cls
    return None


def _construction(text: str, number_start: int, unit_cls: str | None,
                  unit_norm: str) -> str | None:
    window = text[max(0, number_start - 70):number_start]
    tail = text[number_start:number_start + 40]
    if RATE_CUE.search(window) and (PER_TIME.search(tail) or PER_TIME.search(unit_norm or "")):
        # A dimensionless change stays a ratio: "выросла на 14 % за квартал".
        return "ratio" if unit_cls == "ratio" else "rate"
    if GRAPH_NOUNS.search(window) and re.search(r"\b(степен|связ|зависит|имеет)\b", window, re.I):
        return "degree"
    if re.search(r"\bвес\b", window, re.I) and unit_norm in ("", "1"):
        return "weight"
    if re.search(r"\bиз\s+\d+\s+\w+", tail):
        return "count"
    return None


def reconcile(named: str | None, unit_cls: str | None, segment: str = "",
              tail: str = "") -> str | None:
    """Let the unit, the percent rule and the per-unit construction overrule a noun."""
    basis = segment + " " + tail
    if named == "cost" and (PER_UNIT.search(basis)
                            or re.search(r"\b(час|сутк|км|паллет|шт)\w*", basis, re.I)):
        return "unit_cost"
    if unit_cls == "ratio" and named is not None and named not in RATIO_KEEPERS:
        return "ratio"
    # "Расход за смену 320 м3": the period is a qualifier, and the unit names
    # the measured class.  Without this the period preposition won the class.
    if (named == "time" and unit_cls and unit_cls != "time"
            and re.search(r"(?i)\b(?:за|в течение)\s+(?:\S+\s+)?(?:смен|сут|час|месяц|год|период)", segment)):
        return unit_cls
    if named and unit_cls and unit_cls in PROPERTY_YIELDS_TO_UNIT.get(named, frozenset()):
        return unit_cls
    return named


def _table_class(text: str, number_start: int) -> str | None:
    """The class named by a table header or row label.

    A table is a grammar of its own: "Котёл | Мощность | КПД" says that the
    second column is power and the third is efficiency, and no amount of
    sentence-local morphology recovers that from the data row alone.
    """
    lines = text.splitlines()
    header: list[str] | None = None
    offset = 0
    for line in lines:
        cells = [c.strip() for c in line.split("|")]
        start = offset
        offset += len(line) + 1
        if len(cells) < 2:
            continue
        if header is None:
            if not any(re.search(r"\d", c) for c in cells):
                header = cells
            continue
        if number_start < start or number_start > start + len(line):
            continue
        # Walk the raw cells to keep their offsets, then let the header name the
        # column. A row label (first cell, or the cell before a value in a
        # transposed table) names it when the header does not.
        pos = start
        parts = line.split("|")
        for i, raw in enumerate(parts):
            cell_end = pos + len(raw)
            if pos <= number_start <= cell_end:
                named = _class_of_word(raw.strip()) if i else None
                if named is None and header and i < len(header):
                    named = _class_of_word(header[i])
                if named is None and i:
                    named = _class_of_word(parts[i - 1].strip())
                if named is None and parts:
                    named = _class_of_word(parts[0].strip())
                return named
            pos = cell_end + 1
    return None


def resolve_attribute(text: str, number_start: int | None, unit_cls: str | None,
                      unit_norm: str = "", lower_bound: int = 0) -> str | None:
    """The corpus class of the value that starts at ``number_start``."""
    if number_start is None:
        return None
    tabular = _table_class(text, number_start)
    if tabular is not None:
        return tabular
    segment = _clause_segment(text, number_start, lower_bound)
    built = _construction(text, number_start, unit_cls, unit_norm)
    if built is not None:
        return built
    head, prepositional, phrase = _noun_phrase(segment)
    # A prepositional phrase with a noun head ("на ось 8 т", "по проекту 18 %")
    # still belongs to the clause subject; one that is only a preposition and a
    # number ("на 100 км") takes its class from the unit alone.
    allow_clause_head = (not prepositional) or head is not None or _is_range_pp(segment)
    named = (_phrase_class(phrase)
             or _class_of_word(head or "")
             or (_class_of_word(_clause_head(segment) or "") if allow_clause_head else None)
             or _tail_class(text, number_start))
    if named is None and allow_clause_head:
        # Subject ellipsis: "выручка составила 4.2, в феврале 4.8" keeps measuring
        # revenue. Only the sentence before the number is searched, never a
        # value that already took its own class.
        named = _class_of_word(_clause_head(_sentence_prefix(text, number_start, lower_bound)) or "")
    return reconcile(named, unit_cls, segment, text[number_start:number_start + 30]) or unit_cls

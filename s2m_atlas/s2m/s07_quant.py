"""S7: locale numbers, units, symbolic quantities, grounding and constraints."""
from __future__ import annotations
import re
from ..core.enums import EpistemicStatus
from ..core.guard import overlaps as guarded_overlap
from ..core.models import Evidence, ExtractionMeta, Quantity, QuantityAlternative, Qualifiers, Constraint
from ..core.provenance import locator_for
from ..math.dim import PERIOD_UNIT, parse_unit
from ..math.num import SCALES, WORD_NUMBERS, apply_scale, parse_number
from .archetypes import role_for
from .entity_policy import (EVENT_NOUNS, MEASURE_NOUNS, MEDIUM_NOUNS, META_NOUNS,
                            THING_NOUNS, is_instance_head, is_measure,
                            is_nonparticipant, is_process as _is_process, is_property)
from .nl_morph import (is_adj as nl_adj, is_function as nl_function,
                        is_noun as nl_noun, is_verb as nl_verb,
                        split_compound)
from .taxonomy import ATTRIBUTE_CLASSES
from .taxonomy import _class_of_word
from .lemmas import is_known, lemma as morph_lemma, repair_text
from .roles import attribute_for
from .s02_morph import (EN_ADJ, EN_FUNCTION, EN_NOUNS, EN_VERBS, NOUN_EXCEPTIONS,
                        analyse, head_noun, lemma_noun)
from .context import SentenceCtx, Extraction, find_id
from .s04_coref import ordinal_key, _head
from .s00_ingest import INJECTION

# A number ends on a digit: the OCR class may sit between digits ("1O0") but
# must not swallow the first letter of the unit ("1450 об/мин" lost its "о").
# A space inside a number is a thousands group only when it holds exactly
# three digits: "1 200" is 1200, while "850 2" is 850 and a stray 2. The group
# may hold an OCR letter ("1 2O0" is 1200), otherwise the leading group is lost.
NUM = re.compile(r"(?<![\w])[-+]?\d(?:[\dOoОо]*(?:[ \u00a0\u202f][\dOoОо]{3}(?![\dOoОо]))*[\dOoОо]*)?(?:[.,]\d+)?(?:[eE][-+]?\d+)?")
UNIT = re.compile(r"(?i)(?:[A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)")
SCALE = re.compile(r"(?i)\b(тыс|тысяч|млн|million|млрд|billion|thousand|duizend|miljoen|miljard)\b")
COPULA = re.compile(r"(?i)\b(равна|равен|равно|составляет|составила|составил|составило|is|are|was|were|equals|equal|becomes)\b")
BOUND = re.compile(r"(?i)(не более|не выше|максимум|at most|no more than|up to|≤|<=|не менее|не ниже|минимум|at least|no less than|≥|>=|строго больше|строго меньше|более|выше|менее|ниже|greater than|less than)")
SYMBOLIC_BOUNDS = {"≤", "<=", "≥", ">="}
APPROX = re.compile(r"(?i)(около|примерно|approximately|about|around|±)")
# A change verb makes "0.6 м в сутки" a rate; without one "руб. в месяц" stays
# an amount, so the period must not attach to every unit.
CHANGE = re.compile(r"(?i)\b(снижа\w*|растёт|растет|растут|увеличива\w*|уменьша\w*|"
                    r"падает|падают|повыша\w*|понижа\w*|вырос\w*|упал\w*|"
                    r"grows?|falls?|drops?|rises?|increases?|decreases?|declines?)")
MONTHS = re.compile(r"(?i)\b(январ\w*|феврал\w*|март\w*|апрел\w*|ма[йя]\w*|июн\w*|июл\w*|август\w*|сентябр\w*|октябр\w*|ноябр\w*|декабр\w*|january|february|march|april|may|june|july|august|september|october|november|december)\b")
# Attributes that declare a dimensionless value; a bare number with one of
# these cues is a quantity with unit "1", not a guess at a physical unit.
DIMENSIONLESS_ATTRIBUTES = {"ratio", "index", "share", "margin", "efficiency",
                            "humidity", "accuracy", "discount"}
DISPLAY = {"км": "km", "м": "m", "ч": "h", "с": "s", "руб": "RUB", "шт": "piece", "год": "year",
           "чел": "person", "м²": "m2", "м³": "m3", "кВт": "kW", "МВт": "MW", "°C": "degC"}


def display_unit(raw: str) -> str:
    if not raw:
        return ""
    info = parse_unit(raw)
    if info.known and not info.dim and info.factor != 1.0:
        # "%" is dimensionless but its factor carries meaning: display it as
        # written instead of collapsing it to "1" next to an unnormalised value.
        return raw.strip()
    if info.known and "/" not in raw and "*" not in raw and "·" not in raw:
        return info.norm
    # Replace whole tokens in composites, never substrings of words like "часов".
    # The alias table, not the short display list, decides the token: "т/ч" is
    # the same unit as "t/h" and the bank must not carry two spellings of it.
    from ..math.dim import ALIASES
    # Only a token that is not already Latin is rewritten: "min" is canonical
    # and must not become "minute", and a Dutch count noun keeps its own
    # spelling ("stuks/shift"), while "т/ч" and "об/мин" become t/h and rpm.
    table = {a: b for a, b in ALIASES.items() if not a.isascii()}
    table.update(DISPLAY)
    out = raw
    for a, b in sorted(table.items(), key=lambda kv: -len(kv[0])):
        out = re.sub(rf"(?<![A-Za-zА-Яа-яЁё]){re.escape(a)}(?![A-Za-zА-Яа-яЁё])", b, out)
    return out


STOP = {
    "за", "при", "в", "во", "на", "от", "до", "с", "со", "из", "по", "для", "к", "ко",
    "о", "об", "под", "над", "без", "через", "после", "между", "и", "или", "а", "но",
    "это", "этот", "эта", "эти", "он", "она", "оно", "они", "его", "её", "их",
    "at", "in", "on", "for", "with", "by", "from", "to", "of", "the", "a", "an",
    "and", "or", "is", "are", "was", "were", "as", "per", "than", "then",
    "нет", "чем", "когда", "если", "что", "чтобы", "так", "как",
}
ORDINAL_STEMS = ("перв", "втор", "трет", "четверт", "пят", "шест", "седьм",
                 "восьм", "девят", "десят", "прошл", "предыдущ", "следующ", "текущ")
ID_TAG = re.compile(r"(?i)^[а-яa-z]{1,4}-\d{1,4}$")
UNIT_LIKE = re.compile(r"(?i)^[A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]{0,6}$")


def _trusted_unit(raw: str) -> str:
    """A word after a number is a unit only if the unit table knows it.

    Without this guard the verb in "Насос 1 подаёт 40 м3/ч" became the unit of
    the identifier 1, and every such token produced a bogus quantity.
    """
    if not raw:
        return ""
    if parse_unit(raw).known:
        return raw
    if UNIT_LIKE.match(raw) and any(ch in raw for ch in ("/", "·", "*", "^")):
        return raw
    return ""


def _last_int(text: str) -> str | None:
    """Trailing small integer: the ordinal part of "Насос 1" or "НЦ-63".

    Only a trailing number is an ordinal.  A number in the middle of the phrase
    is a value: "Расход воды 12 л/мин при давлении" made "давление:12".
    """
    m = re.search(r"(?<![\w.,])(\d{1,3})\s*$", text or "")
    # "Насос 63" is a model number only when it is small enough to be an index;
    # a three-digit number is a value that leaked into the phrase.
    return m.group(1) if m and int(m.group(1)) <= 20 else None


def _subject(text: str, number_start: int) -> str:
    matches = [m for m in COPULA.finditer(text) if m.start() < number_start]
    if matches:
        prefix = text[:matches[-1].start()]
    else:
        prefix = text[:number_start]
    prefix = re.split(
        r"(?i)\b(?:имеет|имеют|потребляет|потребляют|производит|производят|выпускает|"
        r"перевозит|достигает|подаёт|подают|выдаёт|выдают|перекачивает|перекачивают|"
        r"расходует|расходуют|delivers|deliver|carries|carry|produces|produce|"
        r"consumes|consume|supplies|supply|moves|move)\b", prefix)[0]
    prefix = re.split(r"[,;.]", prefix)[-1]
    # A second value in the same sentence names its own object: "22 degC and
    # pressure is 6 bar" is about the pressure, not about the temperature.
    prefix = re.split(r"(?i)\b(?:and|и|а|but|но)\b", prefix)[-1]
    return prefix.strip(" ,;:—-")


def _symbol_value(text: str, unit_text: str) -> str | None:
    m = re.search(r"(?i)(?:^|\b)([A-Za-z][A-Za-z0-9_]*)\s*(?:равен|равна|равно|equals|is)?\s*$", text.strip())
    if not m:
        m = re.search(r"(?i)(?:через|after|in)\s+([A-Za-z][A-Za-z0-9_]*)\s+([A-Za-zА-Яа-яЁё/]+)", text)
    return m.group(1) if m else None


UNIT_TOKEN = re.compile(
    r"(?i)\s*(?:(тыс|тысяч|млн|million|млрд|billion|thousand|duizend|miljoen|miljard)\.?\s*)?"
    r"(1\s*/\s*[A-Za-zА-Яа-яЁё]+|"
    r"[A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*"
    r"(?:\([A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]+\))?)"
)
PER_TAIL = re.compile(r"(?i)\s*(?:per|в)\s+([A-Za-zА-Яа-яЁё]+)")
NL_PERIODS = frozenset({"uur", "dag", "week", "maand", "jaar", "seconde", "minuut",
                        "kwartaal", "etmaal"})
ADJECTIVE_TAIL = re.compile(r"(?i)\s*([A-Za-zА-Яа-яЁё-]+)\s+")
_PERIOD_ALT = "|".join(re.escape(k) for k in sorted(PERIOD_UNIT, key=len, reverse=True))
# "входящих" is a participle that the morphology table calls a noun, so the
# ending decides: an adjective may stand between the number and its unit.
ADJECTIVE_ENDING = re.compile(r"(?i)(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ых|их|ому|ему|ым|им|ую|юю|ом|ем)$")


def _period_rate(tail: str, scale: str | None, pos: int):
    """'0.02 per second' names its period instead of a unit: the rate is 1/s."""
    pm = PER_TAIL.match(tail)
    if not pm:
        return None
    period = PERIOD_UNIT.get(pm.group(1).lower().strip(".,;:"))
    if not period:
        return None
    return f"1/{period}", scale, pos + pm.end()


# "1200 бутылок в час" is a rate: the count unit composes with the period.
# "850 тыс. руб. в месяц" is not — a monthly rent is still an amount.
def _unit_after(text: str, pos: int) -> tuple[str, str | None, int]:
    tail = text[pos:]
    scale = None
    sm = SCALE.search(tail)
    if sm:
        scale = sm.group(1).lower()
    rate = _period_rate(tail, scale, pos)
    if rate:
        return rate
    # A unit starts after optional scale word and whitespace.
    # "850 тыс. руб." abbreviates the scale with a dot; without the dot the
    # scale group backtracks and "тыс." is read as the unit.
    body, offset = tail, 0
    m = UNIT_TOKEN.match(body)
    unit = _trusted_unit(m.group(2).strip(".,;:")) if m else ""
    if not unit:
        # "5 входящих связей": one adjective may stand between number and unit.
        am = ADJECTIVE_TAIL.match(tail)
        if am and (analyse(am.group(1)).pos == "adjective"
                   or ADJECTIVE_ENDING.search(am.group(1))):
            body, offset = tail[am.end():], am.end()
            m = UNIT_TOKEN.match(body)
            unit = _trusted_unit(m.group(2).strip(".,;:")) if m else ""
    if not unit:
        # "500 calls per minute": the count noun is the object, not a unit,
        # and the period after "per" makes the value a rate.
        nm = re.match(r"(?i)\s+([A-Za-z][A-Za-z-]{2,})\s+(?:per|в)\s+([A-Za-z]+)", tail)
        if nm and _noun_like(["", nm.group(1)], 1):
            period = PERIOD_UNIT.get(nm.group(2).lower().strip(".,;:"))
            if period:
                return f"1/{period}", scale, pos + nm.end()
        return "", scale, pos
    end = pos + offset + m.end(2)
    info = parse_unit(unit)
    if info.known:
        # "340 pieces per shift" and "40 m3 per uur" both divide by a period:
        # the count becomes a rate and the volume becomes a flow.  A currency
        # keeps its own unit in Russian ("руб. в год"), so only the Dutch
        # period words attach to a non-count unit.
        pm = PER_TAIL.match(text[end:])
        if pm:
            word = pm.group(1).lower().strip(".,;:")
            period = PERIOD_UNIT.get(word)
            if period and (info.dim == {"N": 1} or word in NL_PERIODS):
                return f"{unit}/{period}", scale, end + pm.end()
    return unit, scale, end


def _quantity(extraction: Extraction, ctx: SentenceCtx, subject: str, value: float | None,
              raw_num: str, unit_raw: str, symbol: str | None, approx: bool,
              interval: tuple[float, float] | None = None, alternatives=None,
              constraint: bool = False, number_start: int | None = None,
              fallback_entity=None, cue_from: int = 0,
              allow_property: bool = True) -> Quantity | None:
    unit = parse_unit(unit_raw)
    role = role_for(subject or ctx.text, unit.norm)
    if role == "quantity":
        if unit.dim == {"M": 1}:
            role = "mass"
        elif unit.dim == {"L": 2}:
            role = "area"
        elif unit.dim == {"L": 3}:
            role = "volume"
        elif unit.dim == {"M": 1, "L": 1, "T": -2}:
            role = "force"
    if unit.norm == "degC":
        role = "temperature"
    if role == "quantity" and unit.dim == {"T": 1} and symbol:
        role = "time"
    if role == "quantity" and unit.dim == {"N": 1, "T": -1}:
        role = "capacity"
    if role == "quantity" and unit_raw in ("%", "percent", "процент"):
        role = "ratio"
    head_text = subject or ""
    ordk = ordinal_key(head_text) or _last_int(head_text)
    # A value whose object is unnamed must not invent one: falling back to the
    # role produced entities called "quantity" or "power", which are placeholders
    # wearing an object's clothes. The quantity stays ungrounded instead.
    head = _entity_noun(head_text) or head_noun(head_text) or _head(head_text)
    same_property = None
    if head and _is_property(head) and extraction.entities:
        # The same property measured twice names one object, which is what a
        # conflict needs.  A property with no twin is still the measured object
        # when the phrase names nothing else.
        same_property = next((e for e in extraction.entities
                              if e.canonical_name == head), None)
    grounded = False
    basis: list[str] = []
    entity = None
    if ordk and head and head not in STOP and is_instance_head(head):
        # An ordinal keeps its own identity: the first path is not the second.
        # An ordinal names a distinct instance ("частота первого прибора"), so it
        # is a participant even when the noun is a property.
        entity = extraction.entity(f"{head}:{ordk}", kind=head, ordinal=ordk)
        grounded, basis = True, [f"ordinal:{ordk}"]
    elif same_property is not None:
        entity = same_property
        grounded, basis = True, [f"same-property:{same_property.canonical_name}"]
    elif (head and head not in STOP and not _generic(head)
          and not _starts(head, TEMPORAL_NOUNS) and not _starts(head, UNIT_NOUNS)):
        entity = extraction.entity(head, kind=head, secondary=_is_property(head))
        grounded, basis = True, [f"subject:{head}"]
    elif symbol:
        entity = extraction.entity(f"symbol:{symbol}", kind="symbol")
        grounded, basis = True, [f"symbol:{symbol}"]
    if entity is None and fallback_entity is not None:
        entity = fallback_entity
        grounded, basis = True, ["sentence-subject"]
    if symbol is None and not constraint:
        if ordk and role == "path":
            symbol = "x" if ordk == "1" else "y" if ordk == "2" else f"p{ordk}"
        elif ordk and role == "speed":
            symbol = f"v{ordk}"
        elif role == "time":
            symbol = "t"
        elif role not in ("quantity", "unknown"):
            symbol = role
    if role == "ratio" and not unit_raw:
        unit = parse_unit("%")
        unit_raw = "1"
        unit = parse_unit("1")
        # An explicit ratio role is dimensionless by declaration, not by guessing a unit.
        unit = unit.__class__(unit_raw, "1", {}, dimensionless_declared=True, known=True)
    if symbol and any(q.symbol == symbol for q in extraction.quantities):
        # Same role in another document/slice must not overwrite the first value.
        n = 2
        while any(q.symbol == f"{symbol}_{n}" for q in extraction.quantities):
            n += 1
        symbol = f"{symbol}_{n}"
    qid = extraction.new_id("quantity", f"{ctx.fragment.id}:{ctx.start}:{subject}:{raw_num}:{unit_raw}")
    existing = find_id(extraction, "quantities", qid)
    if existing is not None:
        return existing
    loc = locator_for(ctx.fragment.raw, ctx.start, ctx.end)
    qual = Qualifiers(currency=unit.qualifiers.currency, count=unit.qualifiers.count, period=unit.qualifiers.period)
    q = Quantity(
        id=qid, project_id=extraction.project_id, entity_id=entity.id if entity else None,
        attribute=attribute_for(ctx.text, number_start, unit.norm, unit.dim, cue_from)
                  or (role if role in ATTRIBUTE_CLASSES else "unknown"),
        role=role, value=value, symbol=symbol, interval=interval,
        approx=approx, tolerance=0.10 if approx else None,
        unit_raw=unit_raw, unit_norm=display_unit(unit_raw) if unit_raw else "",
        unit_known=unit.known, unit_factor=unit.factor, dimensionless_declared=unit.dimensionless_declared,
        dim=unit.dim, qualifiers=qual, grounded=grounded, grounding_basis=basis,
        locator=loc, sentence=ctx.text, provenance_ids=[ctx.fragment.id],
        confidence={"extraction": 0.9 if unit.known else 0.5, "source": 0.6, "support": 0.0},
        epistemic=EpistemicStatus.REPORTED,
        alternatives=alternatives or [],
    )
    extraction.quantities.append(q)
    extraction.evidences.append(Evidence(
        id=extraction.new_id("evidence", f"q:{qid}"), project_id=extraction.project_id,
        fragment_id=ctx.fragment.id, kind="measurement" if value is not None else "assertion",
        proposition={"quantity_id": str(q.id), "role": role, "value": value,
                     "symbol": symbol, "unit": q.unit_norm, "quote": ctx.text},
        polarity="positive", extraction=ExtractionMeta(method="s07-local", confidence=0.9),
        provenance_ids=[ctx.fragment.id],
    ))
    return q


def extract_constraints(ctx: SentenceCtx, extraction: Extraction) -> list[Constraint]:
    text = ctx.text
    m = BOUND.search(text)
    if not m:
        return []
    after = text[m.end():]
    nm = NUM.search(after)
    if not nm:
        return []
    unit_raw, scale, _ = _unit_after(after, nm.end())
    locale = ctx.locale
    value, alts = parse_number(nm.group(0), locale)
    value = apply_scale(value, scale)
    if value is None and alts:
        extraction.ambiguities.append(_ambiguity(extraction, ctx, "numeric_locale", alts))
        value = alts[0][0]
    subject = _subject(text, m.start())
    role = role_for(subject or text, parse_unit(unit_raw).norm)
    unit = parse_unit(unit_raw)
    marker = m.group(1).lower()
    if marker in ("не более", "не выше", "максимум", "at most", "no more than", "up to", "≤", "<="):
        op = "<="
    elif marker in ("не менее", "не ниже", "минимум", "at least", "no less than", "≥", ">="):
        op = ">="
    elif "больше" in marker or "более" in marker or "выше" in marker or "greater" in marker:
        op = ">"
    elif "меньше" in marker or "менее" in marker or "ниже" in marker or "less" in marker:
        op = "<"
    else:
        op = "<="
    if unit_raw == "%":
        # Keep the written bound; the unit's factor 0.01 is the normalisation.
        unit = parse_unit("%")
    conds = [c.id for c in extraction.conditions if str(ctx.fragment.id) in [str(p) for p in c.provenance_ids]]
    cid = extraction.new_id("constraint", f"{ctx.fragment.id}:{ctx.start}:{role}:{op}:{value}")
    c = Constraint(
        id=cid, project_id=extraction.project_id, kind="bounded", subject=role, subject_id=None,
        op=op, bound=value, unit=display_unit(unit_raw), quote=ctx.text,
        locator=locator_for(ctx.fragment.raw, ctx.start, ctx.end), condition_ids=conds,
        provenance_ids=[ctx.fragment.id],
    )
    extraction.constraints.append(c)
    extraction.evidences.append(Evidence(
        id=extraction.new_id("evidence", f"c:{cid}"), project_id=extraction.project_id,
        fragment_id=ctx.fragment.id, kind="rule",
        proposition={"constraint_id": str(c.id), "subject": role, "op": op, "bound": value, "unit": c.unit},
        extraction=ExtractionMeta(method="s07-local", confidence=0.9),
        provenance_ids=[ctx.fragment.id],
    ))
    return [c]


def _ambiguity(extraction, ctx, kind, alts):
    from ..core.enums import AmbiguityKind
    from ..core.models import Alternative, Ambiguity
    if len(alts) < 2:
        base = alts[0][0] if alts else 0.0
        alts = [(base, "locale reading"), (base, "unresolved alternative")]
    return Ambiguity(
        id=extraction.new_id("ambiguity", f"{ctx.fragment.id}:{ctx.start}:{kind}"),
        project_id=extraction.project_id, kind=AmbiguityKind(kind), fragment_id=ctx.fragment.id,
        alternatives=[Alternative(label=str(v), basis=b, confidence=0.5) for v, b in alts],
        blocking=True,
    )


SPATIAL = {"в", "во", "на", "от", "до", "из", "к", "ко", "с", "со", "через", "между",
           "при", "под", "над", "о", "об", "для", "по",
           "in", "on", "at", "from", "to", "of", "for", "with",
           "aan", "van", "bij", "met", "voor", "naar", "door", "om", "uit",
           "over", "onder", "tussen", "zonder", "tijdens", "binnen", "buiten",
           "vanaf", "volgens", "richting", "per"}
# A determiner opens a noun phrase, so the next word is a noun even when the
# morphology table has no entry for it: "The pump delivers 36 m3/h".
DETERMINERS = {"the", "a", "an", "this", "that", "these", "those", "each", "every",
               "этот", "эта", "эти", "каждый", "каждая", "каждое"}


# anti-fixture: allow-begin
# Property nouns the archetype table does not model: a genitive dependent is the
# object ("теплоёмкость воды" is about water, "срок службы кабеля" about a cable).
# A time word is never the object a value describes.
# Stems, because lemma_noun() strips the final vowel: "сутки" arrives as "сутк".
TEMPORAL_NOUNS = {"год", "месяц", "день", "квартал", "неделя", "час", "минута", "лет", "врем",
                  "понедельник", "вторник", "сред", "четверг", "пятниц", "суббот",
                  "воскресен",
                  "январ", "феврал", "март", "апрел", "июн", "июл", "август",
                  "сентябр", "октябр", "ноябр", "декабр", "пик", "сутк",
                  "january", "february", "march", "april", "may", "june", "july",
                  "august", "september", "october", "november", "december",
                  "januari", "februari", "maart", "mei", "juni", "juli",
                  "augustus", "oktober", "december", "kwartaal", "week", "maand",
                  "jaar", "dag", "uur", "minuut", "seconde", "periode",
                  "секунда", "сутки", "year", "month", "day", "week",
                  "hour", "minute", "quarter", "time",
                  "минут", "сутк", "суток", "недел", "секунд", "дн", "квартал"}
# Unit words measure an object, they are never the object: "5 бар" does not make
# "бар" an entity.  Listed as stems for the same reason as TEMPORAL_NOUNS.
UNIT_NOUNS = {"бар", "паскал", "вольт", "ампер", "ватт", "процент", "раз", "штук",
              "тонн", "грамм", "килограмм", "литр", "джоул", "ньютон", "герц",
              "кельвин", "ом", "мбит", "гигабайт", "мегабайт",
              "мпа", "кпа", "гпа", "квт", "мвт", "гвт", "вт", "кг", "км", "мм",
              "см", "мин", "квтч", "гкал", "гбит", "мбайт", "гбайт", "об",
              # Currency and scale words measure, they are not objects.
              "руб", "рубл", "доллар", "долл", "евро", "тыс", "млн", "млрд",
              "тысяч", "million", "billion", "thousand", "usd", "eur", "rub",
              "min", "mins", "sec", "pcs", "pieces", "tonnes", "tons", "hours",
              "hour", "days", "rpm", "mwh", "kwh"}
# anti-fixture: allow-end


# A generic word names no concrete thing, so a property keeps the entity: a
# property measured across two generic landmarks stays the entity.
GENERIC_NOUNS = {"тел", "тело", "тела", "теле", "телом", "телу", "пункт", "точк", "объект", "элемент",
                 "субъект", "сторон", "body", "point", "points", "object",
                 "element", "item", "значени", "величин", "норм", "параметр", "факт",
                 "равн", "план", "прогноз", "выш", "ниж", "больш", "меньш", "прошл",
                 "неизвестн", "известн", "сопоставим", "достаточн", "необходим",
                 "затем", "далее", "итого", "всего", "также", "указан", "приведен",
                 "the", "and", "for", "with", "from", "het", "der", "die", "das",
                 "over", "under", "per", "тк", "др", "проч", "связан",
                 "over", "under", "per", "тк", "т.к", "др", "проч",
                 "les", "los", "las", "une", "una", "und", "een", "van", "von",
                 "показател", "данн", "информаци"}


# Nouns that carry an attribute of something else ("уровень шума"): the thing is
# the dependent, not the carrier.  A balance ("остаток") is a thing, not a carrier.
# Nouns that name a stored amount rather than an attribute: the balance is the
# thing, however the table tags it.
# Entity identity is decided in one place: s2m/entity_policy.py.
_is_property = is_property


TOKEN_RX = re.compile(r"[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё-]*|[,;:.()|!?]")
WORD_START = re.compile(r"[A-Za-zА-Яа-яЁё]")
# Headers that name a category rather than a thing: the row value is the object.
TABLE_CATEGORY = ("издели", "товар", "прибор", "параметр", "продукт", "материал",
                  "позици", "наименовани", "оборудовани", "устройств", "показател")
TABLE_TEMPORAL = ("месяц", "год", "квартал", "недел", "день", "дата", "период")
# A short participle is a state ("кредит выдан"), and an anaphoric adjective
# points at an object named earlier ("меньше, чем предыдущий"); neither names
# an object.  The table has no participle class, so the forms are listed.
SHORT_PARTICIPLES = ("выдан", "передан", "продан", "задан", "создан", "доказан",
                     "показан", "указан", "назван", "связан", "измерен", "проверен")
ANAPHOR_ADJ = ("предыдущ", "следующ")
# A verb whose object is a material the process moves, so the object is a
# participant: "насос перекачивает воду".  For other verbs the object measures
# the subject ("кран поднимает груз"), and the corpus keeps only the subject.
# A process noun ("вращение", "испытание") is not a participant: a property
# plus a process noun stays the property, a property plus a thing is the thing.
PROCESS_NOUNS = ("вращени", "испытани", "измерени", "эксплуатаци", "обслуживани",
                 "производств", "поставк", "доставк", "обработк", "монтаж", "наладк",
                 "работ", "ремонт", "хранени", "перевозк", "погрузк", "разгрузк",
                 "обучени", "внедрени", "контрол", "учет", "учёт", "расчет", "расчёт",
                 "потреблени", "проектировани", "строительств", "движени", "течени")


def _ru_process(name: str) -> bool:
    """A Russian process noun.  Entity selection uses this, not the class.

    The corpus keeps a process as a legitimate thing ("Поставка занимает 3 дня"),
    so a Latin process word must classify as a process without being struck from
    the entity list.
    """
    return (name or "").lower().replace("ё", "е").startswith(PROCESS_NOUNS)
# Monitoring verbs name the property they watch, so that property is the object.
MEASURE_VERBS = ("контролир", "измеря", "регистрир", "отслежива", "проверя",
                 "monitors", "measures", "checks", "inspects",
                 "meet", "controleert", "registreert", "bewaakt", "inspecteert")
IRREGULAR_VERBS = {"составил", "составила", "составило", "составили", "был", "была",
                   "было", "были", "стал", "стала", "стало", "стали", "равен",
                   "равна", "равно", "равны", "вырос", "выросла", "снизился",
                   "упал", "упала", "оказался", "оказалась"}
TRANSFER_VERBS = ("перекачива", "пода", "нагнета", "задержива", "фильтру", "транспортир",
                  "доставля", "перемеща", "везёт", "везет", "несёт", "несет",
                  "carries", "carry", "pumps", "pump", "filters", "filter",
                  "transfers", "transfer", "moves", "move", "supplies", "supply",
                  "delivers", "deliver", "feeds", "feed", "transports", "transport",
                  "levert", "leveren", "pompt", "pompen", "verpompt", "vervoert",
                  "vervoeren", "verplaatst", "brengt", "brengen", "ontvangt",
                  "ontvangen", "geeft", "geven", "stuurt", "sturen", "voert",
                  "voeren", "verwarmt", "verwarmen", "koelt", "koelen",
                  "verwerkt", "verwerken", "verwerkten", "behandelt",
                  "behandelen")


def _noun_like(tokens: list[str], i: int) -> bool:
    """A noun, including the cases the table reads as another part of speech.

    The table calls genitive "вала" and "котла" a feminine past tense, "водой" an
    adjective, "контуре" an adverb and every English noun "other".  Each rule
    below restores the noun from its context, not from a word list.
    """
    token = tokens[i]
    low = token.lower()
    info = analyse(token)
    if info.pos == "noun":
        return True
    if low.isascii() and low.isalpha():
        if nl_verb(low) and not is_known(low):
            return False
        return (low not in EN_FUNCTION and low not in EN_ADJ and low not in EN_VERBS
                and info.pos != "adj")
    prev = tokens[i - 1].lower() if i else ""
    prev_pos = analyse(tokens[i - 1]).pos if i else ""
    if info.pos == "verb":
        # The dictionary decides before the ending does: "агрегат" and "кредит"
        # end like a third-person verb, but the lemma file knows both as nouns.
        if info.confidence <= 0.5 and is_known(low):
            return True
        # A reflexive verb ("уточняется") is never a genitive noun, whatever it
        # ends with.  A spatial preposition also makes the next form a noun:
        # "давление в магистрали" measures the main, not the pressure.
        return ((prev_pos in ("noun", "adj") or prev in SPATIAL)
                and low.endswith(("а", "я", "ы", "и"))
                and not low.endswith(("тся", "ться")))
    if info.pos == "adj":
        # Genitive plural after a noun ("испытаний") and the instrumental case
        # after a verb ("обеспечивает водой") both read as adjectives.
        return (prev_pos == "noun" and low.endswith(("ий", "ей", "ов", "ев"))) or (
            prev_pos == "verb" and low.endswith(("ой", "ей", "ью", "ом", "ем")))
    if "-" in low and low.replace("-", "").isalpha():
        # A compound noun ("дизель-генератор") is one word, whatever the table says.
        return True
    if info.pos in ("adverb", "other"):
        # "в контуре": the prepositional case reads as an adverb, and so does a
        # genitive after a noun ("партии краски").
        return prev in SPATIAL or (prev_pos == "noun" and low.endswith(("и", "ы", "а", "я")))
    return False


def _lemmas(tokens: list[str], idxs: list[int]) -> list[str]:
    out: list[str] = []
    for i in idxs:
        token = tokens[i]
        if "?" in token or "*" in token:
            continue
        low = token.lower()
        if low in EN_FUNCTION or low in EN_ADJ or low in SPATIAL or low in DETERMINERS:
            continue
        if low.isascii() and nl_function(low):
            continue
        if low in IRREGULAR_VERBS or not _noun_like(tokens, i):
            continue
        if low.isascii() and parse_unit(low).known:
            # "6 bar" names a unit, not the measured object.
            continue
        info = analyse(token)
        # A reflexive verb ("ускорился") is not a noun whatever follows it, and
        # the table calls it a noun at confidence 0.50 because of the final -ся.
        # The same ending carries real nouns ("ось"), so the dictionary decides
        # instead of the suffix.
        if low.endswith(("ся", "сь")) and not is_known(morph_lemma(token)):
            continue
        lemma = morph_lemma(token)
        # A listed Dutch compound names its head: "verwarmingssysteem" is the
        # system, and the modifier says which one.
        parts = split_compound(token) if token.isascii() else None
        if parts:
            lemma = parts[1]
        if (len(lemma) < 3 or lemma in STOP or _starts(lemma, TEMPORAL_NOUNS)
                or _starts(lemma, UNIT_NOUNS)):
            continue
        out.append(lemma)
    return out


def _entity_noun(phrase: str) -> str | None:
    """The object a value describes, not the property word that measures it.

    "Расход воды" is a flow of water, so the entity is water; "Сила давления" is
    a force of pressure, and with no object in the phrase the measured property
    is the entity.  A generic word ("значение", "величина") never is.
    """
    # "Расх??д воды": a damaged token is repaired from the dictionary when the
    # damage is unambiguous, and dropped otherwise.
    phrase = repair_text(phrase or "")
    words = TOKEN_RX.findall(phrase)
    # "Netspanning" is the voltage of the net and "stroomsnelheid" the speed of
    # the flow: a property head names the property, and the object is the
    # modifier.  A thing head names the object itself ("verwarmingssysteem").
    content = [w for w in words if not (w.isascii() and nl_function(w.lower()))]
    if len(content) == 1:
        parts = split_compound(content[0])
        if parts:
            return parts[0] if _is_property(parts[1]) else parts[1]
    # A compound is expanded in place, so the phrase-level rules (a genitive
    # after a noun, a preposition before one) keep the context they need.
    expanded: list[str] = []
    for word in words:
        parts = split_compound(word) if word.isascii() else None
        expanded.extend(parts if parts else [word])
    words = expanded
    lemmas = _lemmas(words, list(range(len(words))))
    # A pronoun or a stop word is not the object the phrase names: "Этот
    # агрегат" is about the aggregate, and the pronoun only points at it.
    found = [lemma for lemma in lemmas
             if not _generic(lemma) and lemma not in STOP and len(lemma) >= 3]
    if len(found) > 1 and (ordinal_key(found[0]) or analyse(found[0]).pos == "adj"):
        # An ordinal or an adjective modifies the noun that follows it, and that
        # noun is the head.
        nouns = [lemma for lemma in found if not ordinal_key(lemma)
                 and analyse(lemma).pos != "adj"]
        found = nouns or found
    if not found:
        return None
    if not _is_property(found[0]) or found[0].startswith(THING_NOUNS):
        return found[0]

    # A property with a concrete dependent is about the dependent.  The genitive
    # chain names the thing ("расход воды"), a prepositional phrase names where
    # or of what ("давление в контуре"), and only the chain is a thing.
    prep_at = len(words)
    for i, word in enumerate(words):
        if word.lower() in SPATIAL:
            prep_at = i
            break
    tail = [lemma for i, lemma in enumerate(lemmas)
            if i and not lemma.startswith(PROCESS_NOUNS) and not _generic(lemma)
            and not _np(lemma)]
    # "Влажность воздуха" and "давление газа" measure the air and the gas, so a
    # medium word is a legitimate genitive dependent.  Only the prepositional
    # branch below refuses a medium ("давление в контуре" is about the circuit).
    chain = [lemma for i, lemma in enumerate(lemmas)
             if i and i < prep_at and not lemma.startswith(PROCESS_NOUNS)
             and not _generic(lemma)]
    after = [lemma for i, lemma in enumerate(lemmas)
             if i and i >= prep_at and not lemma.startswith(PROCESS_NOUNS)
             and not _generic(lemma) and not _np(lemma)]
    for group in (chain, after):
        things = [lemma for lemma in group if not _is_property(lemma)]
        if things:
            return things[-1] if group is chain else things[0]
    # A dependent that is itself an attribute is still the dependent: "доля
    # потерь" is about the losses.
    for group in (chain, after, tail):
        if group:
            return group[-1] if group is not after else group[0]
    # "Стоимость часа работы" measures the work, and a process is a thing when
    # it is the only dependent the phrase has.
    for i, lemma in enumerate(lemmas):
        if i and lemma.startswith("работ"):
            # "Стоимость часа работы" measures the work itself.
            return lemma
    return found[0]


CASE_SUFFIXES = ("", "а", "я", "ы", "и", "е", "у", "ю", "ой", "ей", "ом", "ем",
                 "ам", "ям", "ах", "ях", "ов", "ев", "ий", "ью", "ь", "лей", "ья")


def _starts(lemma: str, vocab) -> bool:
    """A vocabulary stem plus a case ending, never an arbitrary continuation.

    Prefix matching alone made "частота" a time word, because it starts with
    "час".
    """
    for word in vocab:
        if lemma == word:
            return True
        if lemma.startswith(word) and lemma[len(word):] in CASE_SUFFIXES:
            return True
    return False


def _np(name: str) -> bool:
    """A medium, an event or a metadata noun, matched on the word and its stem."""
    return is_nonparticipant(name) or is_nonparticipant(lemma_noun(name))


def _generic(lemma: str) -> bool:
    return _starts(lemma, GENERIC_NOUNS)


def _table_entities(text: str) -> list[tuple[str, bool]]:
    """The objects a table measures: a transposed label, a row label or a header."""
    lines = [ln for ln in text.splitlines() if "|" in ln]
    if len(lines) < 2:
        return []
    header = [c.strip() for c in lines[0].split("|")]
    rows = [[c.strip() for c in ln.split("|")] for ln in lines[1:]]

    def name(cell: str) -> str:
        # A header is compared against the lexicon and the policy, so it has to
        # be a lemma: the stem "труб" is not a noun and would read as a category.
        return morph_lemma(lemma_noun(analyse(cell).lemma)) if cell else ""

    if any(re.search(r"\d", c) for c in header):
        # Transposed table: "Насос | Подача | 40 м3/ч" labels the object in column 0.
        label = name(header[0])
        if label and not _starts(label, TABLE_CATEGORY) and not _generic(label):
            return [(label, False)]
        # "Показатель | 2024 | 2025" names the table, not the object; the row
        # labels carry the objects the table measures.
        return [(name(row[0]), False) for row in rows if row and name(row[0])]
    first = header[0].lower()
    if first.startswith(TABLE_TEMPORAL):
        # A time header names slices, not objects; the column headers are objects.
        return [(name(cell), False) for cell in header[1:] if _class_of_word(cell)]
    # The first header names the category the rows instantiate, and a row label
    # is an instance of it, not a second object.  A generic header names nothing,
    # and then the rows carry the objects.
    head_label = name(header[0])
    if (head_label and not _generic(head_label)
            and not _starts(head_label, TABLE_CATEGORY)
            and is_instance_head(head_label)):
        return [(head_label, False)]
    labels: list[tuple[str, bool]] = []
    for row in rows:
        cell = row[0] if row else ""
        low = cell.lower()
        if (not cell or _starts(low, TABLE_CATEGORY) or _starts(low, TABLE_TEMPORAL)
                or _generic(name(cell))):
            continue
        label = name(cell)
        if label and label not in [x for x, _ in labels]:
            labels.append((label, False))
    if labels:
        return labels
    label = name(header[0])
    return [(label, False)] if label else []


def ensure_participants(ctx: SentenceCtx, extraction: Extraction) -> None:
    """The sentence's participants become entities: subject, objects, complements.

    A document without numbers still has things in it, and the research loop
    needs them to attach a gap to.  The subject keeps the property-versus-object
    rule of `_entity_noun`; a verb object is a participant even when it names a
    property ("контролирует температуру"); a prepositional complement is one
    unless it is a property and the sentence already named something else.
    """
    text = repair_text(ctx.text)
    if not text.strip():
        return
    table = _table_entities(ctx.fragment.raw)
    if table:
        for name, secondary in table:
            extraction.entity(name, kind=name,
                              secondary=secondary or _starts(name, TEMPORAL_NOUNS))
        return
    matches = list(TOKEN_RX.finditer(text))
    words = [m.group(0) for m in matches if WORD_START.match(m.group(0))]
    if not words:
        return
    segments: list[tuple[str, list[int], int, str]] = []
    current: list[int] = []
    current_at = 0
    role, prep, verb = "subject", False, ""

    def flush() -> None:
        nonlocal current
        if current:
            segments.append(("complement" if prep else role, current, current_at, verb))
            current = []

    wi = -1
    for m in matches:
        token = m.group(0)
        if token in "()":
            continue
        if text[m.start() - 1:m.start()] == "?" or text[m.end():m.end() + 1] == "?":
            # "Расх??д" is a damaged token, not a name.
            continue
        if not WORD_START.match(token):
            flush()
            prep = False
            continue
        wi += 1
        low = token.lower()
        if low in SPATIAL and low not in ("об", "о"):
            flush()
            prep = True
            continue
        # "Кредит выдан" is a clause: the short participle is its predicate, and
        # without it the whole clause reads as one subject phrase.
        if low in IRREGULAR_VERBS or low in SHORT_PARTICIPLES or (
                (analyse(token).pos == "verb" or low in EN_VERBS or nl_verb(low))
                and not _noun_like(words, wi)):
            flush()
            role, prep, verb = "object", False, low
            continue
        if not current:
            current_at = m.start()
        current.append(wi)
    flush()

    emitted: list[str] = []
    properties: list[str] = []

    def emit(lemma: str, ordinal: str | None = None, secondary: bool = False) -> None:
        if (not lemma or lemma in STOP or len(lemma) < 3 or _starts(lemma, TEMPORAL_NOUNS)
                or _starts(lemma, UNIT_NOUNS) or _generic(lemma) or lemma in emitted):
            return
        # An adjective names a property of the object, not the object.  It stays a
        # participant only when the document names nothing else
        # (demote_secondary decides).
        if not secondary and analyse(lemma).pos == "adj" and not is_known(lemma):
            secondary = True
        # Confidence 0.45 is the last fallback: any Cyrillic word of three
        # letters.  Such a word has no case, no suffix and no dictionary entry
        # ("выдан", "нет", "изолирован"), so it cannot be the object the text is
        # about while another participant is named.
        if not secondary and analyse(lemma).confidence <= 0.45 and not is_known(lemma):
            secondary = True
        # A document talking about itself ("страница", "контекст") names no object.
        if not secondary and (lemma.startswith(META_NOUNS)
                              or lemma_noun(lemma).startswith(META_NOUNS)):
            secondary = True
        # A medium is what the object moves through, and an event is when it
        # happens; neither is the object.
        if not secondary and (lemma.startswith(MEDIUM_NOUNS + EVENT_NOUNS)
                              or lemma_noun(lemma).startswith(MEDIUM_NOUNS + EVENT_NOUNS)):
            secondary = True
        # A short participle is a state, not an object: "изолирован", "повреждена",
        # "незначительны".  The table has no participle class, so the ending is the
        # signal, and only when the word is outside the lemma dictionary.
        if (not secondary and not is_known(lemma) and len(lemma) > 5
                and lemma.endswith(("ован", "ирован", "ены", "ена", "аны", "ана"))
                and not lemma.endswith(("ность", "ость"))):
            secondary = True
        # An ordinal numeral is a determiner, never the object: "в первом
        # квартале" names the quarter, and the quarter is not the first.
        if not secondary and lemma.startswith(ORDINAL_STEMS):
            secondary = True
        # An equipment tag ("ДТ-1", "М-7", "кв-1") is an identifier, not an object;
        # the object is the noun the tag is attached to.
        if not secondary and ID_TAG.match(lemma):
            secondary = True
        emitted.append(lemma)
        name = lemma.split("-")[-1]
        if ordinal:
            # "путь:1" and "путь:2" are two objects, not qualifiers of one.
            extraction.entity(f"{name}:{ordinal}", kind=lemma, ordinal=ordinal)
        else:
            extraction.entity(name, kind=lemma, secondary=secondary)

    subject_seen = False
    subject_head = ""
    for role_name, idxs, at, verb in segments:
        # Only the opening phrase may name a property as the entity; a later
        # comma-separated phrase describes the same object ("допуск 0.5 кг").
        if role_name == "subject" and not subject_seen:
            subject_seen = True
            subject = _entity_noun(" ".join(words[i] for i in idxs))
            if not subject:
                continue
            ordinal = None
            if len(idxs) == 1:
                # "Насос 1" is one entity with an ordinal; in "Расход воды 12 л/мин"
                # the number is a value, and it is not directly after the noun.
                tail = re.match(r"\s*(?:№\s*)?(\d{1,3})(?![\w.,?°])\s*([A-Za-zА-Яа-яЁё°%]*)",
                                text[at + len(words[idxs[0]]):])
                # "Насос 1 выдаёт" is an ordinal; "Напряжение 220 В" is a value,
                # and so is "Температура 8? °C" with a damaged number.  An ordinal
                # needs a noun the morphology recognises: "во вторник 92" is a
                # day, not a second object, and "per 0.02" is not an object at all.
                info = analyse(subject)
                if (tail and int(tail.group(1)) <= 20
                        and info.pos == "noun"
                        and (info.confidence >= 0.5 or is_known(subject))
                        and not (tail.group(2) and parse_unit(tail.group(2)).known)):
                    ordinal = tail.group(1)
            subject_head = subject
            # The grammatical subject is a participant by construction: a
            # sentence about a measured property still says what it belongs to.
            # A measure whose owner is named elsewhere is only a qualifier:
            # "Давление в контуре 6 бар" is about the circuit.  A relation
            # ("между") names its participants, so the measure stays the object.
            # The subject is a qualifier only when the phrase handed back a
            # dependent instead of the measure itself ("давление в контуре"
            # gives the circuit).  "Объём равен 4000" keeps the measure.
            # The sentence names its object once: when the whole phrase yields a
            # different object than the subject segment, the subject is the
            # qualifier ("Давление в контуре" is about the circuit).
            # The owner rule fires only when the phrase yields a *dependent*
            # noun.  A subject that starts with the noun it yields is that
            # noun plus a value ("напряжение ?00 В"), not a phrase about
            # something else.
            # A subject is a qualifier only when the noun the phrase yields is
            # not the first noun of the subject: "Давление в контуре" is about
            # the circuit, while "напряжение ?00 В" is about the voltage.
            owner_noun = _entity_noun(subject)
            first_noun = next((w for w in subject.split() if analyse(w).pos == "noun"), "")
            owner = ("между" not in text.lower() and owner_noun not in (None, "")
                     and bool(first_noun) and first_noun.lower() != owner_noun)
            # "Отклонения незначительны" evaluates the subject; it does not
            # introduce a participant.  The adjective predicate demotes it, and
            # demote_secondary keeps it only when the document has nothing else.
            predicate_adj = any(analyse(w).pos == "adj"
                                for w in words[idxs[-1] + 1:])
            emit(subject, ordinal,
                 secondary=predicate_adj or (is_measure(subject) and owner
                                             and not _defines(subject, ctx.text)))
            # "Насос (pump)" and "The pump, насос," give the object two names,
            # and a reader of either language needs the one they use.
            phrase = [words[i] for i in idxs]
            if (any(w.isascii() and w.isalpha() for w in phrase)
                    and any(not w.isascii() for w in phrase)):
                for lemma in _lemmas(words, idxs):
                    # A Latin measure beside its Cyrillic name ("Масса weight")
                    # is the second name of the same object, so the property rule
                    # does not apply to it.
                    if not _is_property(lemma) or (lemma.isascii() and is_measure(lemma)):
                        emit(lemma)
        elif role_name == "object":
            # The object of a transfer verb is a participant ("перекачивает
            # воду"); any other object measures the subject ("имеет длину",
            # "поднимает груз") and becomes the entity only if nothing else does.
            transfer = verb.startswith(TRANSFER_VERBS)
            measure = verb.startswith(MEASURE_VERBS)
            for lemma in _lemmas(words, idxs):
                process = lemma.startswith(PROCESS_NOUNS) and not lemma.startswith("работ")
                if measure or (transfer and not _is_property(lemma)):
                    emit(lemma, secondary=process)
                else:
                    emit(lemma, secondary=True)
        else:
            # "Промежуток между пунктами" is about the points: a relation
            # names its participants.  A transfer names its destination too.
            # "Промежуток между пунктами" is about the points because the gap is
            # what is measured; in "Зависимость между модулями" the modules
            # qualify the dependence.
            related = (("между" in text.lower() and _is_property(subject_head))
                       or verb.startswith(TRANSFER_VERBS))
            # "при потоке 30 м3/ч" states a condition of the measurement, not a
            # second object: the document is about the pipe, and the flow is how
            # it was measured.  The qualifier stands only while another
            # participant exists.
            condition = idxs and words[idxs[0] - 1].lower() == "при"
            for lemma in _lemmas(words, idxs):
                process = lemma.startswith(PROCESS_NOUNS) and not lemma.startswith("работ")
                emit(lemma, secondary=not related or _is_property(lemma) or process
                     or condition)
    if emitted:
        for i, word in enumerate(words):
            if not (word.isascii() and word.isalpha()) or len(word) < 3:
                continue
            for j in range(max(0, i - 2), min(len(words), i + 3)):
                other = words[j]
                if other.isascii() or not other.isalpha():
                    continue
                for k in (i, j):
                    for lemma in _lemmas(words, [k]):
                        # Both names of one object are participants, and the
                        # gloss stays primary even when the other name came
                        # through a qualifier segment.
                        if lemma in STOP or len(lemma) < 3 or _generic(lemma):
                            continue
                        extraction.entity(lemma.split("-")[-1], kind=lemma)
    # A property is an entity only when the document names nothing else: in
    # "Масса изделия 48 кг, допуск 0.5 кг" the object is the product, and the
    # second measurement describes it rather than introducing a participant.
    if not emitted and not extraction.entities:
        for lemma in properties:
            emit(lemma, secondary=True)


def drop_modifier_entities(extraction: Extraction) -> None:
    """An adjective or an ordinal names a property, never the object itself.

    "Индекс в первом квартале" is about the index, and "этот агрегат ...
    предыдущий" compares two aggregates.  Such a word stays a participant only
    when nothing else is named.  The frames and relations passes run after `demote_secondary`, so
    the rule is applied again once every entity is in place.
    """
    def modifier(name: str) -> bool:
        if name in SHORT_PARTICIPLES or name.startswith(ANAPHOR_ADJ):
            return True
        if (analyse(name).pos == "adj" and not is_known(name)) or name.startswith(ORDINAL_STEMS):
            return True
        # "изолирован", "повреждена": a short participle is a state, not a thing.
        return (len(name) > 5 and name.endswith(("ован", "ирован", "ены", "ена",
                                                 "аны", "ана"))
                and not name.endswith(("ность", "ость")))

    others = [e for e in extraction.entities if not modifier(e.canonical_name)]
    if not others:
        return
    for ent in list(extraction.entities):
        if ent in others:
            continue
        for q in extraction.quantities:
            if q.entity_id == ent.id:
                q.entity_id = None
                q.grounded = False
        extraction.entities.remove(ent)


def extract_quantities(ctx: SentenceCtx, extraction: Extraction) -> list[Quantity]:
    # "08:00" is a clock reading: blank it out so neither half is read as a
    # number and the value that follows keeps its own span.
    text = re.sub(r"\b\d{1,2}:\d{2}\b", lambda m: " " * len(m.group(0)), ctx.text)
    out: list[Quantity] = []
    ensure_participants(ctx, extraction)
    if INJECTION.search(text):
        extraction.security_events.append({"kind": "E-INJECTION", "fragment_id": str(ctx.fragment.id),
                                           "action": "treated as data; quantity extraction skipped"})
        return out
    table_entity = None
    if "|" in text:
        labels = _table_entities(ctx.fragment.raw)
        if labels:
            name = labels[0][0]
            table_entity = extraction.entity(name, kind=name)
    lines = [ln for ln in text.splitlines() if ln.strip()]
    # A header + numeric rows is a table.  Columns are taken from the header only;
    # values are never used to invent a header (TZ T-18).
    if len(lines) >= 2 and all("," in ln for ln in lines):
        header = [c.strip() for c in lines[0].split(",")]
        roles = [role_for(h) for h in header]
        data = [[c.strip() for c in ln.split(",")] for ln in lines[1:]]
        numeric = all(re.fullmatch(r"[-+]?\d+(?:[.,]\d+)?", c or "x") for row in data for c in row)
        if numeric and sum(r != "quantity" for r in roles) >= 2:
            extraction.diagnostics.append({"stage": "S7", "table_header": True,
                                           "fragment_id": str(ctx.fragment.id)})
            units = []
            for h in header:
                found = next((t for t in re.findall(r"[A-Za-zА-Яа-яЁё°%$€₽/·*^²³]+", h)
                              if parse_unit(t).known), "")
                units.append(found)
            for row in data:
                for h, role, unit_raw, cell in zip(header, roles, units, row):
                    if role == "quantity":
                        continue
                    value, alts = parse_number(cell, ctx.locale)
                    if value is None:
                        continue
                    q = _quantity(extraction, ctx, h, value, cell, unit_raw, None, False)
                    if q:
                        out.append(q)
            return out
    if len(lines) >= 3 and all(len(ln.split(",")) >= 2 for ln in lines) and all(
            all(re.fullmatch(r"[-+]?\d+(?:[.,]\d+)?", c.strip() or "x") for c in ln.split(",")) for ln in lines):
        extraction.diagnostics.append({"stage": "S7", "table_header": False,
                                       "fragment_id": str(ctx.fragment.id)})
        return out
    # A bound is a constraint and a reading: "не более 250 кВт" is power 250
    # with op "<=", so the quantity is emitted with bound_op/bound and the
    # value is not lost to the constraint.
    constraints = extract_constraints(ctx, extraction)
    if constraints:
        bm = BOUND.search(text)
        # A symbolic limit ("КИУМ ≤ 40%") is notation for a constraint, not a
        # reading; the words are how a document states a measured value.
        if bm and bm.group(1).strip() in SYMBOLIC_BOUNDS:
            return out
        if bm:
            after = text[bm.end():]
            nm = NUM.search(after)
            if nm:
                unit_raw, scale, _ = _unit_after(after, nm.end())
                value = apply_scale(parse_number(nm.group(0), ctx.locale)[0], scale)
                prior = [(o.attribute, o.value) for o in list(out) + list(extraction.quantities)]
                q = _quantity(extraction, ctx, _subject(text, bm.start()), value,
                              nm.group(0), unit_raw, None, bool(APPROX.search(text)),
                              number_start=bm.end() + nm.start())
                if q and (q.attribute, q.value) not in prior:
                    q.bound_op, q.bound = constraints[0].op, constraints[0].bound
                    # A bound is evidence for the constraint, not a second
                    # variable: without a symbol it cannot collide with the
                    # value it bounds or dilute the ladder index.
                    q.symbol = None
                    out.append(q)
                elif q is not None:
                    # A repeated value with a bound is one measurement, not a
                    # second reading: the bound belongs to the value that
                    # already exists.
                    extraction.quantities = [x for x in extraction.quantities if x.id != q.id]
                    extraction.evidences = [e for e in extraction.evidences
                                            if e.proposition.get("quantity_id") != str(q.id)]
                    prev = next((x for x in extraction.quantities
                                 if x.attribute == q.attribute and x.value == q.value), None)
                    if prev is not None and prev.bound_op is None:
                        prev.bound_op, prev.bound = constraints[0].op, constraints[0].bound
        return out
    approx = bool(APPROX.search(text))
    last_entity = None
    range_spans: list[tuple[int, int]] = []
    # "от A до B" / "from A to B" names both ends of the range: the corpus
    # labels them as two readings, not as an interval object.
    for rm in re.finditer(r"(?i)(?:от|from)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s+(?:до|to)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s*([A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)?", text):
        a, b = parse_number(rm.group(1), ctx.locale)[0], parse_number(rm.group(2), ctx.locale)[0]
        if a is None or b is None:
            continue
        unit_raw = (rm.group(3) or "").rstrip(".")
        subject = _subject(text, rm.start())
        for value, raw in ((a, rm.group(1)), (b, rm.group(2))):
            q = _quantity(extraction, ctx, subject, value, raw, unit_raw, None, approx,
                          number_start=rm.start(), fallback_entity=last_entity)
            if q:
                out.append(q)
                if q.entity_id:
                    last_entity = find_id(extraction, "entities", q.entity_id) or last_entity
        range_spans.append(rm.span())
    # "с A до B <unit>" is a change over time: both readings are values, and the
    # unit at the tail belongs to both ("упал с 45 до 38 т в сутки").
    for rm in re.finditer(r"(?i)(?<![\w])(?:с|со)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s+(?:до|to)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s*([A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)?", text):
        a, b = parse_number(rm.group(1), ctx.locale)[0], parse_number(rm.group(2), ctx.locale)[0]
        if a is None or b is None:
            continue
        unit_raw = (rm.group(3) or "").rstrip(".")
        subject = _subject(text, rm.start())
        for value, raw in ((a, rm.group(1)), (b, rm.group(2))):
            q = _quantity(extraction, ctx, subject, value, raw, unit_raw, None, approx,
                          number_start=rm.start(), fallback_entity=last_entity)
            if q:
                out.append(q)
                if q.entity_id:
                    last_entity = find_id(extraction, "entities", q.entity_id) or last_entity
        range_spans.append(rm.span())
    # Symbolic value: "path first equals x km", "meeting after t hours".
    for m in re.finditer(r"(?i)(?:\bравен|\bравна|\bравно|\bequals|\bis)\s+([A-Za-z][A-Za-z0-9_]*)\s*([A-Za-zА-Яа-яЁё/]+)?", text):
        sym = m.group(1)
        unit_raw = m.group(2) or ""
        if not re.fullmatch(r"[A-Za-z][A-Za-z0-9]?", sym):
            continue
        if sym.lower() in {"to", "is", "be", "of", "in", "on", "at", "as", "by", "or", "an", "and", "if", "it"}:
            continue
        if unit_raw and not parse_unit(unit_raw).known:
            continue
        subject = _subject(text, m.start() + 1)
        q = _quantity(extraction, ctx, subject, None, sym, unit_raw, sym, approx)
        if q:
            out.append(q)
    # "after t hours" / "через t часов"
    for m in re.finditer(r"(?i)(?:через|after|in)\s+([A-Za-z][A-Za-z0-9_]*)\s+([A-Za-zА-Яа-яЁё/]+)", text):
        sym, unit_raw = m.group(1), m.group(2)
        # "in the heating system" is a prepositional phrase, not a symbol: an
        # article or an unknown unit never names a period.
        if sym.lower() in EN_FUNCTION or not parse_unit(unit_raw).known:
            continue
        q = _quantity(extraction, ctx, text[:m.start()], None, sym, unit_raw, sym, approx)
        if q:
            out.append(q)
    # Russian number words followed by a unit.
    word_pat = r"(?i)\b(" + "|".join(sorted(WORD_NUMBERS, key=len, reverse=True)) + r")\b\s*([A-Za-zА-Яа-яЁё/]+)"
    for m in re.finditer(word_pat, text):
        raw_num, unit_raw = m.group(1), m.group(2)
        if parse_unit(unit_raw).known is False:
            continue
        if re.search(r"(?i)(не более|не менее|at most|at least)\s*$", text[:m.start()]):
            continue
        subject = _subject(text, m.start())
        q = _quantity(extraction, ctx, subject, parse_number(raw_num, ctx.locale)[0], raw_num,
                      unit_raw, None, approx, number_start=m.start(), fallback_entity=last_entity)
        if q:
            out.append(q)
            if q.entity_id:
                last_entity = find_id(extraction, "entities", q.entity_id) or last_entity
    # Numeric values, including OCR-like O/О inside the number.
    prev_end = 0
    for m in NUM.finditer(text):
        if any(a <= m.start() < b for a, b in range_spans):
            continue
        if guarded_overlap(text, m.start(), m.end()):
            continue
        token = m.group(0)
        if not re.search(r"\d", token.replace("O", "0").replace("О", "0")):
            continue
        after = text[m.end():]
        # Dates are time, not quantities: skip every number inside d.m.y.
        if any(dm.start() <= m.start() < dm.end() for dm in re.finditer(r"\d{1,2}[./-]\d{1,2}[./-]\d{2,4}", text)):
            continue
        unit_raw, scale, unit_end = _unit_after(text, m.end())
        if not unit_raw:
            # "28–30 л" writes the unit once, after the second number.
            dash = re.match(r"\s*[–—-]\s*[-+]?\d[\d\s.,]*", text[m.end():])
            if dash:
                tail_unit, tail_scale, _ = _unit_after(text, m.end() + dash.end())
                if tail_unit and parse_unit(tail_unit).known:
                    unit_raw, scale = tail_unit, tail_scale
        # A percentage is a share of a period, not a rate: "1.8 % в год" is
        # dimensionless and stays a ratio.
        if unit_raw and "/" not in unit_raw and unit_raw.strip() not in ("%", "процент", "percent"):
            cue = attribute_for(text, m.start(), unit_raw, {})
            if cue == "rate" or CHANGE.search(text):
                pm = PER_TAIL.match(text[unit_end:])
                period = PERIOD_UNIT.get(pm.group(1).lower().strip(".,;:")) if pm else None
                if period:
                    unit_raw = f"{parse_unit(unit_raw).norm or unit_raw}/{period}"
        # A month directly after the number is a date ("1 июня"), not a value.
        # The check must not fire when a unit intervenes: "4.2 млн руб. за январь"
        # is a January amount, and a 20-character window also hid "92.4, 1 июля".
        if not unit_raw and MONTHS.match(after.lstrip()):
            continue
        # A calendar year ("в 2024 году") is a date; any other number with a year
        # unit is a duration ("период полураспада 5730 лет").
        if (unit_raw.lower() in ("год", "года", "лет")
                and re.fullmatch(r"(19|20)\d{2}", token.strip())):
            continue
        # "КВ-1" and "ДТ-1" are labels, not measurements.
        if re.search(r"[A-Za-zА-Яа-яЁё]-$", text[:m.start()]):
            continue
        # "28 л на 100 км" is a norm: the distance is the base the amount is
        # given per, not a second measurement.
        if (out and unit_raw and parse_unit(unit_raw).dim == {"L": 1}
                and re.search(r"(?i)\bна\s*$", text[max(0, m.start() - 5):m.start()])):
            continue
        cue_wide = False
        scale_count = False
        value, alts = parse_number(token, ctx.locale)
        # A mixed-script text has no locale, so the value arrives as alternatives;
        # the scale word applies to every reading, not only to a chosen one.
        if alts:
            alts = [(apply_scale(a, scale), loc) for a, loc in alts]
        value = apply_scale(value, scale)
        if value is None and alts:
            extraction.ambiguities.append(_ambiguity(extraction, ctx, "numeric_locale", alts))
            value = alts[0][0]
        if value is None:
            continue
        subject = "" if table_entity else _subject(text, m.start())
        # A bare year is a time, not a quantity.
        if not unit_raw and re.fullmatch(r"(19|20)\d{2}", token.strip()):
            continue
        role_guess = role_for(_subject(text, m.start()) or text, parse_unit(unit_raw).norm)
        if not unit_raw:
            cue = attribute_for(text, m.start(), "", {})
            if cue in ("count", "degree"):
                unit_raw = "piece"  # "степень узла 3" is a count, not a dimensionless guess
            elif cue in DIMENSIONLESS_ATTRIBUTES:
                # "плотность графа 0.28" declares its own dimension: no unit is
                # guessed, the value is dimensionless by the cue that names it.
                unit_raw = "1"
            elif scale is not None:
                # "1.2 млн" names a count: the scale word carries the magnitude,
                # so the value is not a bare number to drop.  A class named by
                # the sentence subject ("Revenue was 4.2 million") keeps its own
                # dimension, so the cue window is not bounded by the previous
                # value and the unit stays dimensionless.
                cue_wide = True
                wide = attribute_for(text, m.start(), "", {}, 0)
                if wide and wide not in ("count", "degree"):
                    scale_count = True
                else:
                    unit_raw = "piece"
            elif role_guess == "quantity":
                continue  # a bare number is not a model quantity
        if INJECTION.search(text):
            continue
        # "%" keeps the written number: the unit carries factor 0.01, so dividing
        # here normalised the value twice for every consumer of unit_factor.
        q = _quantity(extraction, ctx, subject, value, token, unit_raw, None, approx,
                      number_start=m.start(), fallback_entity=table_entity or last_entity,
                      cue_from=0 if cue_wide else prev_end, allow_property=not out)
        # The next cue window starts after this value's unit: otherwise the
        # "%" of "0.5 %" attributes the following "30 мс" to accuracy.
        prev_end = unit_end or m.end()
        if q:
            if scale_count:
                # A dimensionless class ("revenue") with a scale word: the unit
                # is not written, so the value is dimensionless, not a ratio.
                if q.attribute in ("ratio", "quantity", "unknown"):
                    q.attribute = "count"
                q.unit_raw, q.unit_norm, q.dim = "1", "1", {}
            # The bound may be read before the sentence that measures the same
            # value.  Then the value that owns the symbol inherits the bound and
            # the bound-only reading goes.
            twin = next((o for o in extraction.quantities
                         if o.id != q.id and o.attribute == q.attribute
                         and o.value == q.value and o.bound_op), None)
            if twin is not None:
                q.bound_op, q.bound = twin.bound_op, twin.bound
                extraction.quantities = [o for o in extraction.quantities if o.id != twin.id]
                extraction.evidences = [e for e in extraction.evidences
                                        if e.proposition.get("quantity_id") != str(twin.id)]
            out.append(q)
            if q.entity_id:
                last_entity = find_id(extraction, "entities", q.entity_id) or last_entity
    # "12 m3 of water" and "95 % of particles from the water" name their medium
    # after the value, so the noun after of/from is a participant too.
    for m in re.finditer(r"(?i)\b(?:of|from|van|uit)\s+(?:the\s+|de\s+|het\s+)?([A-Za-z][A-Za-z-]{2,})\b", text):
        if not re.search(r"\d", text[max(0, m.start() - 60):m.start()]):
            continue
        word = m.group(1).lower()
        if word in EN_FUNCTION or word in EN_ADJ or word in EN_VERBS:
            continue
        if not (analyse(word).pos == "noun" or word in EN_NOUNS):
            continue
        extraction.entity(lemma_noun(word), kind=word)
    # Dutch and English also name the medium without a preposition: "12 m3 water",
    # "40 l diesel".  A unit followed by a listed noun is the same relation.
    for m in re.finditer(r"(?i)\b([A-Za-z°µ][A-Za-z°µ0-9/^²³·*]*)\s+(?:de\s+|het\s+|the\s+)?([A-Za-z][A-Za-z-]{2,})\b", text):
        if not parse_unit(m.group(1)).known:
            continue
        if not re.search(r"\d", text[max(0, m.start() - 12):m.start()]):
            continue
        word = m.group(2).lower()
        if (word in EN_FUNCTION or word in EN_ADJ or word in EN_VERBS
                or nl_function(word) or nl_verb(word) or nl_adj(word)
                or is_measure(word) or is_property(word)):
            continue
        if not (analyse(word).pos == "noun" or word in EN_NOUNS or nl_noun(word)):
            continue
        extraction.entity(lemma_noun(word), kind=word)
    return out


def _defines(name: str, text: str) -> bool:
    """The document states a relation for this name, so it is an equation subject."""
    flat = (text or "").lower().replace("ё", "е")
    # "составляет 2.5 %" assigns a value to the measure; it is not a relation
    # between measures, and treating it as one kept the qualifier alive.
    return bool(re.search(rf"\b{re.escape(name.lower().replace('ё', 'е'))}\b[^.]{{0,40}}"
                          r"(?:=|\bрав\w*\b|состоит|обратно|прямо|consist|equal|"
                          r"пропорционал)", flat))


PREPOSITIONAL = ("при", "в", "во", "на", "с", "со", "от", "до", "из", "к", "ко",
                  "по", "под", "над", "о", "об", "для", "через", "между")


def _after_preposition(name: str, text: str) -> bool:
    """Whether the name appears as a prepositional complement, not as a subject."""
    flat = (text or "").lower().replace("ё", "е")
    words = "|".join(PREPOSITIONAL)
    # The complement is in an oblique case ("при токе"), so the stem is matched.
    return bool(re.search(rf"\b(?:{words})\s+{re.escape(name.lower().replace('ё', 'е'))}\w*", flat))


def _bilingual_twin(name: str, text: str) -> str | None:
    """The Latin-script twin a measure is followed by in the same phrase."""
    flat = (text or "").lower().replace("ё", "е")
    m = re.search(rf"\b{re.escape(name.lower().replace('ё', 'е'))}\b[^\w]{{0,3}}([a-z][a-z-]{{1,}})", flat)
    if not m:
        return None
    word = m.group(1)
    # A function word is not a second name: "druk in de leiding" pairs the
    # measure with the preposition "in", not with a twin.
    if word in EN_FUNCTION or nl_function(word):
        return None
    if not parse_unit(word).known:
        return word
    return None


def _predicate_adj_after(name: str, text: str) -> bool:
    """Whether the word is the subject of an adjective predicate.

    "Отклонения незначительны" is an evaluation of the deviation; the adjective
    follows the noun in the same clause.  A comma, a full stop or a preposition
    between them breaks the link.
    """
    stem = (name or "").strip().lower()
    if len(stem) < 3:
        return False
    # The canonical name is a lemma ("отклонение") and the text carries a form
    # ("отклонения"); five letters identify the word without matching a
    # different one.
    stem = stem[:5]
    # A predicate closes its clause: "отклонения незначительны."  A word in the
    # middle of a noun phrase ("историю изменений модели") is not a predicate,
    # even when its ending looks adjectival.
    for m in re.finditer(rf"(?i)\b{re.escape(stem)}\w*\s+([А-Яа-яЁёA-Za-z]+)(?=\s*[.,;:!?]|$)", text):
        word = m.group(1)
        if analyse(word).pos == "adj":
            return True
    return False


def _bilingual_pair(name: str, text: str) -> bool:
    return _bilingual_twin(name, text) is not None


COPULA_WORDS = (r"(?:is|are|was|were|equals|equal|составляет|составляют|"
                r"равен|равна|равно|равны)")


def _names_owner(lemma: str, text: str) -> bool:
    """Whether the measure is followed by the thing it measures.

    "De druk in de leiding" and "Cost of delivery" name the owner after the
    measure, so the measure is a qualifier even when a copula follows it.
    """
    return bool(re.search(
        rf"(?i)\b{re.escape(lemma)}\w*\s+(?:van|of|in|op|aan|bij|voor)\s+"
        rf"(?:de\s+|het\s+|the\s+|a\s+|an\s+)?[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё-]+",
        text))


def _copular_subject(lemma: str, text: str) -> bool:
    """A measure joined to its value by a copula is the subject, not a qualifier.

    "Temperature is 22 degC" reports the temperature, so the temperature is a
    participant.  "Температура воздуха 22 °C", "De druk in de leiding is 6 bar"
    and "ток 2 А" name the measure as a qualifier of an owner, so only that
    participant stands.
    """
    if _names_owner(lemma, text):
        return False
    return bool(re.search(rf"(?i)\b{re.escape(lemma)}\w*\s+{COPULA_WORDS}\b", text))


def demote_secondary(extraction: Extraction) -> None:
    """Keep a secondary participant only when it is all the document has.

    "Изделия в цехе" is about the products; "В цехе 1200 паллет" is about the
    room.  A property or a place is a participant only when no thing is named.
    A property keeps its identity when it carries two distinct values, because
    that pair is what a contradiction needs.
    """
    if not extraction.entities:
        return
    if not extraction.quantities:
        # Nothing is measured, so nothing is a mere qualifier: a sentence about
        # a system and its pressure names both.  The exception is a clause whose
        # predicate is an adjective: "отклонения незначительны" evaluates the
        # subject, and the evaluation does not introduce a participant.  It is
        # dropped only while another participant remains, so a document about a
        # single evaluated property still names it.
        text = " ".join(getattr(f, "raw", "") or "" for f in extraction.fragments)
        evaluated = {ent.id for ent in extraction.entities
                     if _predicate_adj_after(ent.canonical_name, text)}
        extraction.secondary_entities.clear()
        if len(extraction.entities) > len(evaluated):
            extraction.entities[:] = [e for e in extraction.entities if e.id not in evaluated]
        # An event after a preposition is an adverbial, not a participant:
        # "приводит в движение генератор" is about the turbine and the generator.
        # The same word as a subject or a genitive dependent stays ("траектория
        # движения", "воздух в пневмосистему").
        words = TOKEN_RX.findall(text)
        adverbial = {w.lower() for i, w in enumerate(words)
                     if i and words[i - 1].lower() in SPATIAL
                     and w.lower().startswith(EVENT_NOUNS + MEDIUM_NOUNS)}
        # A bare noun phrase has no predicate to say what is measured, so a
        # measure that a preposition hands to a thing describes that thing:
        # "Давление в контуре" is about the circuit.  A clause keeps both
        # ("Система регулирует давление в контуре").
        bare = not any(analyse(w).pos == "verb" or w.lower() in EN_VERBS
                       or nl_verb(w.lower()) for w in words)

        def qualifier(ent) -> bool:
            name = ent.canonical_name
            if name.startswith(META_NOUNS) or name in adverbial:
                return True
            return bare and is_measure(name) and bool(re.search(
                rf"(?i)\b{re.escape(name)}\w*\s+(?:{'|'.join(sorted(SPATIAL))})\b", text))

        kept = [ent for ent in extraction.entities if not qualifier(ent)]
        if kept:
            extraction.entities[:] = kept
        return
    primary = [e for e in extraction.entities if e.id not in extraction.secondary_entities]
    values: dict = {}
    for q in extraction.quantities:
        if q.entity_id is not None and q.value is not None:
            values.setdefault(q.entity_id, set()).add(q.value)
    keep = {e.id for e in primary}
    # K3: a measure names the quantity, not the thing that carries it.  When the
    # document also names a non-measure participant, the measure is a qualifier:
    # "Стоимость доставки 1200 руб." is about the delivery, and "Допуск на
    # диаметр 0.2 мм" is about the diameter.
    # An ordinal names one instance, and an instance is an object even when the
    # noun is a measure.
    things = [e for e in primary if (not is_measure(e.canonical_name)
                                     and not _ru_process(e.canonical_name)
                                     and not _np(e.canonical_name))
              or e.ordinal]
    if things:
        keep = {e.id for e in things}
        # A bilingual document names one measure twice, once per language, and
        # both names are the same object.  The second name stands immediately
        # after the first, so the pair is visible in the text and needs no list
        # of translations.
        text = " ".join(getattr(f, "raw", "") or "" for f in extraction.fragments)
        # The twin is itself a measure ("weight"), so it is named by the pair
        # rather than by a list of translations.
        twins = {_bilingual_twin(e.canonical_name, text) for e in primary
                 if is_measure(e.canonical_name)}
        twins.discard(None)
        # A counted object is what an English rate counts: "500 calls per
        # minute" names the calls, not only the server that serves them.  The
        # Russian ground truth reads "500 ящиков в час" as a property of the
        # conveyor, so the rule stays with the English oblique-free complement.
        counted = {e.id for e in extraction.entities
                   if e.canonical_name.isascii()
                   and re.search(rf"(?i)\b{re.escape(e.canonical_name)}s?\b\s+(?:per|в)\s+"
                                rf"(?:{_PERIOD_ALT})", text)}
        keep |= counted
        keep |= {e.id for e in extraction.entities
                 if e.canonical_name in twins
                 or (is_measure(e.canonical_name) and _bilingual_pair(e.canonical_name, text))}
        # A measure the document defines is the subject of an equation, and an
        # equation without its subject is not a model.  Only a measure that
        # merely carries a value is a qualifier.
        defined = [e for e in extraction.entities
                   if is_measure(e.canonical_name) and _defines(e.canonical_name, text)]
        if defined:
            # A document that states relations between measures is a model of
            # measures: every parameter in it is a participant, not a qualifier.
            keep |= {e.id for e in extraction.entities if is_measure(e.canonical_name)}
        else:
            keep |= {e.id for e in defined}
    else:
        # A measure and a process together: the measure is what the sentence
        # reports, and the process only qualifies it.
        measures = [e for e in primary if is_measure(e.canonical_name)]
        processes = [e for e in primary if _ru_process(e.canonical_name)]
        if measures:
            keep = {e.id for e in measures}
        elif processes:
            keep = {e.id for e in processes}
    if not primary:
        # Nothing is primary: the qualifier that carries a value is what the text
        # is about, and a thing outranks a measure among those.  "Стоимость
        # доставки 1200 руб." measures the delivery, not the cost.
        carriers = [e for e in extraction.entities if values.get(e.id)]
        things = [e for e in carriers if not is_measure(e.canonical_name)]
        if things:
            keep = {e.id for e in things}
        elif carriers:
            # With no thing named, a measure that carries a value is what the
            # document reports: "Частота 50 Гц, напряжение 220 В".  A measure in
            # a prepositional complement still qualifies the subject: "при токе
            # 0.5 А" is a condition of the voltage, not a second object.
            text = " ".join(getattr(f, "raw", "") or "" for f in extraction.fragments)
            measures = [e for e in carriers if is_measure(e.canonical_name)
                        and not _after_preposition(e.canonical_name, text)]
            keep = {e.id for e in measures} or {carriers[0].id}
        else:
            # With no value anywhere, the thing outranks the property.
            things = [e for e in extraction.entities if not is_measure(e.canonical_name)]
            keep = {(things or extraction.entities)[0].id}
    # A measure joined to its value by a copula is the subject of the clause:
    # "Temperature is 22 degC and pressure is 6 bar" names both, while
    # "Температура воздуха 22 °C" keeps only the air.
    text_all = " ".join(getattr(f, "raw", "") or "" for f in extraction.fragments)
    keep |= {e.id for e in extraction.entities
             if values.get(e.id) and _copular_subject(e.canonical_name, text_all)}
    for ent in extraction.entities:
        if ent.id in keep:
            continue
        carried = values.get(ent.id, set())
        if primary and _is_property(ent.canonical_name) and len(carried) >= 2:
            # Two values of one property in a document that also names a thing
            # are a contradiction, and a contradiction needs its subject.
            keep.add(ent.id)
    removable = {e.id for e in extraction.entities
                 if e.kind != "symbol"
                 and (e.id in extraction.secondary_entities
                      or is_measure(e.canonical_name)
                      or _ru_process(e.canonical_name)
                      or _np(e.canonical_name))}
    for ent in list(extraction.entities):
        if ent.id in keep or ent.id not in removable:
            continue
        for q in extraction.quantities:
            if q.entity_id == ent.id:
                # The value keeps the owner the phrase named ("Cost of delivery
                # is 1200 rubles"): demoting the property must not unground it.
                owner = next((b.split(":", 1)[1] for b in q.grounding_basis
                              if b.startswith("subject:")), None)
                target = next((e for e in extraction.entities
                               if owner and e.canonical_name == owner), None)
                q.entity_id = target.id if target else None
                q.grounded = target is not None
                q.grounding_basis.append("demoted:qualifier")
        extraction.entities.remove(ent)
    extraction.secondary_entities.clear()

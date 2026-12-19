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
from .taxonomy import ATTRIBUTE_CLASSES
from .roles import attribute_for
from .s02_morph import EN_ADJ, EN_FUNCTION, analyse, head_noun, lemma_noun
from .context import SentenceCtx, Extraction, find_id
from .s04_coref import ordinal_key, _head
from .s00_ingest import INJECTION

# A number ends on a digit: the OCR class may sit between digits ("1O0") but
# must not swallow the first letter of the unit ("1450 об/мин" lost its "о").
NUM = re.compile(r"(?<![\w])[-+]?\d(?:[\d\s\u00a0\u202fOoОо]*\d)?(?:[.,]\d+)?")
UNIT = re.compile(r"(?i)(?:[A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)")
SCALE = re.compile(r"(?i)\b(тыс|тысяч|млн|million|млрд|billion|thousand)\b")
COPULA = re.compile(r"(?i)\b(равна|равен|равно|составляет|составила|составил|составило|is|are|was|were|equals|equal|becomes)\b")
BOUND = re.compile(r"(?i)(не более|не выше|максимум|at most|no more than|up to|≤|<=|не менее|не ниже|минимум|at least|no less than|≥|>=|строго больше|строго меньше|более|выше|менее|ниже|greater than|less than)")
APPROX = re.compile(r"(?i)(около|примерно|approximately|about|around|±)")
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
    out = raw
    for a, b in sorted(DISPLAY.items(), key=lambda kv: -len(kv[0])):
        out = re.sub(rf"(?<![A-Za-zА-Яа-яЁё]){re.escape(a)}(?![A-Za-zА-Яа-яЁё])", b, out)
    return out


STOP = {
    "за", "при", "в", "во", "на", "от", "до", "с", "со", "из", "по", "для", "к", "ко",
    "о", "об", "под", "над", "без", "через", "после", "между", "и", "или", "а", "но",
    "это", "этот", "эта", "эти", "он", "она", "оно", "они", "его", "её", "их",
    "at", "in", "on", "for", "with", "by", "from", "to", "of", "the", "a", "an",
    "and", "or", "is", "are", "was", "were", "as", "per", "than", "then",
}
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
    return m.group(1) if m else None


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
    return re.split(r"[,;.]", prefix)[-1].strip(" ,;:—-")


def _symbol_value(text: str, unit_text: str) -> str | None:
    m = re.search(r"(?i)(?:^|\b)([A-Za-z][A-Za-z0-9_]*)\s*(?:равен|равна|равно|equals|is)?\s*$", text.strip())
    if not m:
        m = re.search(r"(?i)(?:через|after|in)\s+([A-Za-z][A-Za-z0-9_]*)\s+([A-Za-zА-Яа-яЁё/]+)", text)
    return m.group(1) if m else None


UNIT_TOKEN = re.compile(
    r"(?i)\s*(?:(тыс|тысяч|млн|million|млрд|billion|thousand)\.?\s*)?"
    r"(1\s*/\s*[A-Za-zА-Яа-яЁё]+|[A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)"
)
PER_TAIL = re.compile(r"(?i)\s*(?:per|в)\s+([A-Za-zА-Яа-яЁё]+)")
ADJECTIVE_TAIL = re.compile(r"(?i)\s*([A-Za-zА-Яа-яЁё-]+)\s+")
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
        return "", scale, pos
    end = pos + offset + m.end(2)
    info = parse_unit(unit)
    if info.known and info.dim == {"N": 1}:
        pm = PER_TAIL.match(text[end:])
        if pm:
            period = PERIOD_UNIT.get(pm.group(1).lower().strip(".,;:"))
            if period:
                return f"{unit}/{period}", scale, end + pm.end()
    return unit, scale, end


def _quantity(extraction: Extraction, ctx: SentenceCtx, subject: str, value: float | None,
              raw_num: str, unit_raw: str, symbol: str | None, approx: bool,
              interval: tuple[float, float] | None = None, alternatives=None,
              constraint: bool = False, number_start: int | None = None,
              fallback_entity=None, cue_from: int = 0) -> Quantity | None:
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
    ordk = ordinal_key(subject or "") or _last_int(subject or "")
    # A value whose object is unnamed must not invent one: falling back to the
    # role produced entities called "quantity" or "power", which are placeholders
    # wearing an object's clothes. The quantity stays ungrounded instead.
    head = _entity_noun(subject or "") or head_noun(subject or "") or _head(subject or "")
    grounded = False
    basis: list[str] = []
    entity = None
    if ordk and head and head not in STOP:
        entity = extraction.entity(f"{head}:{ordk}", kind=head, ordinal=ordk)
        grounded, basis = True, [f"ordinal:{ordk}"]
    elif head and head not in STOP:
        entity = extraction.entity(head, kind=head)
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
           "in", "on", "at", "from", "to", "of", "for", "with"}
# A determiner opens a noun phrase, so the next word is a noun even when the
# morphology table has no entry for it: "The pump delivers 36 m3/h".
DETERMINERS = {"the", "a", "an", "this", "that", "these", "those", "each", "every",
               "этот", "эта", "эти", "каждый", "каждая", "каждое"}


# anti-fixture: allow-begin
# Property nouns the archetype table does not model: a genitive dependent is the
# object ("теплоёмкость воды" is about water, "срок службы кабеля" about a cable).
PROPERTY_PREFIXES = ("теплоемк", "влажн", "толщин", "частот", "срок", "ресурс",
                     "стоимост", "потер", "диаметр", "плотност", "нагрузк",
                     "производительност", "объем")
# A time word is never the object a value describes.
# Stems, because lemma_noun() strips the final vowel: "сутки" arrives as "сутк".
TEMPORAL_NOUNS = {"год", "месяц", "день", "квартал", "неделя", "час", "минута",
                  "секунда", "сутки", "year", "month", "day", "week",
                  "hour", "minute", "quarter", "time",
                  "минут", "сутк", "суток", "недел", "секунд", "дн", "квартал"}
# Unit words measure an object, they are never the object: "5 бар" does not make
# "бар" an entity.  Listed as stems for the same reason as TEMPORAL_NOUNS.
UNIT_NOUNS = {"бар", "паскал", "вольт", "ампер", "ватт", "процент", "раз", "штук",
              "тонн", "грамм", "килограмм", "литр", "джоул", "ньютон", "герц",
              "кельвин", "ом", "мбит", "гигабайт", "мегабайт"}
# anti-fixture: allow-end


# A generic word names no concrete thing, so a property keeps the entity: a
# property measured across two generic landmarks stays the entity.
GENERIC_NOUNS = {"тел", "тело", "тела", "теле", "телом", "телу", "пункт", "точк", "систем", "объект", "элемент",
                 "субъект", "сторон", "body", "point", "points", "object", "system",
                 "element", "item"}


def _is_property(lemma: str) -> bool:
    return role_for(lemma) != "quantity" or lemma.startswith(PROPERTY_PREFIXES)


def _entity_noun(phrase: str) -> str | None:
    """The object a value describes, not the property word that measures it.

    A property noun names what is measured, not what is described: "расход воды"
    is a flow of water, so the entity is "вода", while "манометр класса 1.5" is a
    manometer.  The rule: when the first noun is a property word, the object is
    the last noun of the phrase, otherwise the first noun is the head.  A word
    after a spatial preposition counts as a noun, because the morphology table
    reads the prepositional case of many nouns as an adverb.
    """
    tokens = re.findall(r"[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё-]*", phrase or "")
    found: list[str] = []
    for i, token in enumerate(tokens):
        info = analyse(token)
        prev = tokens[i - 1].lower() if i else ""
        if token.lower() in EN_FUNCTION or token.lower() in EN_ADJ:
            continue
        if token.lower() in SPATIAL or token.lower() in DETERMINERS:
            continue
        is_noun = info.pos == "noun" or (
            i > 0 and prev in SPATIAL and info.pos != "verb") or (
            i > 0 and prev in DETERMINERS and info.pos not in ("verb", "adj"))
        if not is_noun:
            continue
        lemma = lemma_noun(info.lemma)
        if len(lemma) < 3 or lemma in STOP or lemma in TEMPORAL_NOUNS or lemma in UNIT_NOUNS:
            continue
        found.append(lemma)
    if not found:
        return None
    objects = [lemma for lemma in found if lemma not in GENERIC_NOUNS]
    if _is_property(found[0]) and len(objects) > 1:
        return objects[-1]
    # In a passive clause the property follows the predicate and is what the
    # value describes, so the trailing property noun is the entity.
    if len(found) > 1 and _is_property(found[-1]) and any(
            analyse(token).pos == "verb" for token in tokens):
        return found[-1]
    return found[0]


def ensure_participants(ctx: SentenceCtx, extraction: Extraction) -> None:
    """S4/S5-lite: the sentence subject and its spatial objects become entities.

    Without this pass a document without numbers produced no entities at all,
    so the research loop had nothing to attach a gap to.
    """
    matches = list(re.finditer(r"[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё-]*", ctx.text))
    if not matches:
        return
    verb_at, nouns = len(ctx.text), []
    for m in matches:
        info = analyse(m.group(0))
        if info.pos == "verb":
            verb_at = m.start()
            break
        if info.pos == "noun":
            nouns.append(m)
    phrase = ctx.text[:verb_at]
    first_number = re.search(r"\d", phrase)
    if first_number:
        phrase = phrase[:first_number.start()]
    subject = _entity_noun(phrase)
    if subject and subject not in STOP and len(subject) >= 3:
        # "Насос 1" is one entity with an ordinal.  The number must follow a lone
        # noun: in "Расход воды 12 л/мин" it is a value, not an ordinal.
        ordinal = None
        if len(nouns) == 1:
            ordinal = re.match(r"\s*(?:№\s*)?(\d{1,3})(?![\w.,])", ctx.text[nouns[0].end():])
        if ordinal:
            extraction.entity(f"{subject}:{ordinal.group(1)}", kind=subject, ordinal=ordinal.group(1))
        else:
            extraction.entity(subject, kind=subject)
    for i, m in enumerate(matches):
        info = analyse(m.group(0))
        if info.pos != "noun" or i == 0:
            continue
        prev = matches[i - 1].group(0).lower()
        if prev not in SPATIAL:
            continue
        lemma = lemma_noun(info.lemma)
        if lemma in STOP or len(lemma) < 3 or lemma in TEMPORAL_NOUNS:
            continue
        extraction.entity(lemma, kind=lemma)


def extract_quantities(ctx: SentenceCtx, extraction: Extraction) -> list[Quantity]:
    text = ctx.text
    out: list[Quantity] = []
    ensure_participants(ctx, extraction)
    if INJECTION.search(text):
        extraction.security_events.append({"kind": "E-INJECTION", "fragment_id": str(ctx.fragment.id),
                                           "action": "treated as data; quantity extraction skipped"})
        return out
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
    # Constraints are not quantities; their bound must not inflate q counts.
    constraints = extract_constraints(ctx, extraction)
    if constraints:
        return out
    approx = bool(APPROX.search(text))
    last_entity = None
    range_spans: list[tuple[int, int]] = []
    # "от A до B" / "from A to B" -> interval, never a silent point value.
    for rm in re.finditer(r"(?i)(?:от|from)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s+(?:до|to)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s*([A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)?", text):
        a, b = parse_number(rm.group(1), ctx.locale)[0], parse_number(rm.group(2), ctx.locale)[0]
        if a is None or b is None:
            continue
        unit_raw = rm.group(3) or ""
        subject = _subject(text, rm.start())
        q = _quantity(extraction, ctx, subject, None, rm.group(0), unit_raw, None, approx,
                      interval=(min(a, b), max(a, b)), number_start=rm.start(),
                      fallback_entity=last_entity)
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
        unit_raw, scale, _ = _unit_after(text, m.end())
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
        value, alts = parse_number(token, ctx.locale)
        value = apply_scale(value, scale)
        if value is None and alts:
            extraction.ambiguities.append(_ambiguity(extraction, ctx, "numeric_locale", alts))
            value = alts[0][0]
        if value is None:
            continue
        subject = _subject(text, m.start())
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
            elif role_guess == "quantity":
                continue  # a bare number is not a model quantity
        if INJECTION.search(text):
            continue
        # "%" keeps the written number: the unit carries factor 0.01, so dividing
        # here normalised the value twice for every consumer of unit_factor.
        q = _quantity(extraction, ctx, subject, value, token, unit_raw, None, approx,
                      number_start=m.start(), fallback_entity=last_entity, cue_from=prev_end)
        prev_end = m.end()
        if q:
            out.append(q)
            if q.entity_id:
                last_entity = find_id(extraction, "entities", q.entity_id) or last_entity
    return out

"""S7: locale numbers, units, symbolic quantities, grounding and constraints."""
from __future__ import annotations
import re
from ..core.enums import EpistemicStatus
from ..core.guard import overlaps as guarded_overlap
from ..core.models import Evidence, ExtractionMeta, Quantity, QuantityAlternative, Qualifiers, Constraint
from ..core.provenance import locator_for
from ..math.dim import parse_unit
from ..math.num import SCALES, WORD_NUMBERS, apply_scale, parse_number
from .archetypes import role_for
from .s02_morph import head_noun
from .context import SentenceCtx, Extraction
from .s04_coref import ordinal_key, _head
from .s00_ingest import INJECTION

NUM = re.compile(r"(?<![\w])[-+]?\d[\d\s\u00a0\u202fOoОо]*(?:[.,]\d+)?")
UNIT = re.compile(r"(?i)(?:[A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)")
SCALE = re.compile(r"(?i)\b(тыс|тысяч|млн|million|млрд|billion|thousand)\b")
COPULA = re.compile(r"(?i)\b(равна|равен|равно|составляет|составила|составил|составило|is|are|was|were|equals|equal|becomes)\b")
BOUND = re.compile(r"(?i)(не более|не выше|максимум|at most|no more than|up to|≤|<=|не менее|не ниже|минимум|at least|no less than|≥|>=|строго больше|строго меньше|более|выше|менее|ниже|greater than|less than)")
APPROX = re.compile(r"(?i)(около|примерно|approximately|about|around|±)")
MONTHS = re.compile(r"(?i)\b(январ\w*|феврал\w*|март\w*|апрел\w*|ма[йя]\w*|июн\w*|июл\w*|август\w*|сентябр\w*|октябр\w*|ноябр\w*|декабр\w*|january|february|march|april|may|june|july|august|september|october|november|december)\b")
DISPLAY = {"км": "km", "м": "m", "ч": "h", "с": "s", "руб": "RUB", "шт": "piece", "год": "year",
           "чел": "person", "м²": "m2", "м³": "m3", "кВт": "kW", "МВт": "MW", "°C": "degC"}


def display_unit(raw: str) -> str:
    if not raw:
        return ""
    info = parse_unit(raw)
    if info.known and "/" not in raw and "*" not in raw and "·" not in raw:
        return info.norm
    # Replace whole tokens in composites, never substrings of words like "часов".
    out = raw
    for a, b in sorted(DISPLAY.items(), key=lambda kv: -len(kv[0])):
        out = re.sub(rf"(?<![A-Za-zА-Яа-яЁё]){re.escape(a)}(?![A-Za-zА-Яа-яЁё])", b, out)
    return out


def _subject(text: str, number_start: int) -> str:
    matches = [m for m in COPULA.finditer(text) if m.start() < number_start]
    if matches:
        prefix = text[:matches[-1].start()]
    else:
        prefix = text[:number_start]
    prefix = re.split(r"(?i)\b(?:имеет|имеют|потребляет|потребляют|производит|производят|выпускает|перевозит|достигает)\b", prefix)[0]
    return re.split(r"[,;.]", prefix)[-1].strip(" ,;:—-")


def _symbol_value(text: str, unit_text: str) -> str | None:
    m = re.search(r"(?i)(?:^|\b)([A-Za-z][A-Za-z0-9_]*)\s*(?:равен|равна|равно|equals|is)?\s*$", text.strip())
    if not m:
        m = re.search(r"(?i)(?:через|after|in)\s+([A-Za-z][A-Za-z0-9_]*)\s+([A-Za-zА-Яа-яЁё/]+)", text)
    return m.group(1) if m else None


def _unit_after(text: str, pos: int) -> tuple[str, str | None, int]:
    tail = text[pos:]
    scale = None
    sm = SCALE.search(tail)
    if sm:
        scale = sm.group(1).lower()
    # A unit starts after optional scale word and whitespace.
    m = re.match(r"(?i)\s*(?:(тыс|тысяч|млн|million|млрд|billion|thousand)\s*)?([A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)", tail)
    if not m:
        return "", scale, pos
    return m.group(2).strip(".,;:"), scale, pos + m.end(2)


def _quantity(extraction: Extraction, ctx: SentenceCtx, subject: str, value: float | None,
              raw_num: str, unit_raw: str, symbol: str | None, approx: bool,
              interval: tuple[float, float] | None = None, alternatives=None,
              constraint: bool = False) -> Quantity | None:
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
    ordk = ordinal_key(subject or ctx.text)
    head = _head(subject or "") or role
    grounded = False
    basis: list[str] = []
    entity = None
    if ordk:
        entity = extraction.entity(f"{head}:{ordk}", kind=head, ordinal=ordk)
        grounded, basis = True, [f"ordinal:{ordk}"]
    elif role != "quantity":
        entity = extraction.entity(role, kind=role)
        grounded, basis = True, [f"role:{role}"]
    elif symbol:
        entity = extraction.entity(f"symbol:{symbol}", kind="symbol")
        grounded, basis = True, [f"symbol:{symbol}"]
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
    if any(q.id == qid for q in extraction.quantities):
        return next(q for q in extraction.quantities if q.id == qid)
    loc = locator_for(ctx.fragment.raw, ctx.start, ctx.end)
    qual = Qualifiers(currency=unit.qualifiers.currency, count=unit.qualifiers.count, period=unit.qualifiers.period)
    q = Quantity(
        id=qid, project_id=extraction.project_id, entity_id=entity.id if entity else None,
        attribute=head_noun(subject or "") or role, role=role, value=value, symbol=symbol, interval=interval,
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
        value = (value or 0.0) / 100.0
        unit_raw = "1"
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


def extract_quantities(ctx: SentenceCtx, extraction: Extraction) -> list[Quantity]:
    text = ctx.text
    out: list[Quantity] = []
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
    range_spans: list[tuple[int, int]] = []
    # "от A до B" / "from A to B" -> interval, never a silent point value.
    for rm in re.finditer(r"(?i)(?:от|from)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s+(?:до|to)\s+([-+]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?)\s*([A-Za-zА-Яа-яЁё°%$€₽][A-Za-zА-Яа-яЁё0-9°%$€₽/·*^²³.]*)?", text):
        a, b = parse_number(rm.group(1), ctx.locale)[0], parse_number(rm.group(2), ctx.locale)[0]
        if a is None or b is None:
            continue
        unit_raw = rm.group(3) or ""
        subject = _subject(text, rm.start())
        q = _quantity(extraction, ctx, subject, None, rm.group(0), unit_raw, None, approx,
                      interval=(min(a, b), max(a, b)))
        if q:
            out.append(q)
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
        q = _quantity(extraction, ctx, subject, parse_number(raw_num, ctx.locale)[0], raw_num, unit_raw, None, approx)
        if q:
            out.append(q)
    # Numeric values, including OCR-like O/О inside the number.
    for m in NUM.finditer(text):
        if any(a <= m.start() < b for a, b in range_spans):
            continue
        if guarded_overlap(text, m.start(), m.end()):
            continue
        token = m.group(0)
        if not re.search(r"\d", token.replace("O", "0").replace("О", "0")):
            continue
        after = text[m.end():]
        if MONTHS.search(after[:20]):
            continue
        # Dates are time, not quantities: skip every number inside d.m.y.
        if any(dm.start() <= m.start() < dm.end() for dm in re.finditer(r"\d{1,2}[./-]\d{1,2}[./-]\d{2,4}", text)):
            continue
        unit_raw, scale, _ = _unit_after(text, m.end())
        if unit_raw.lower() in ("год", "года", "лет") and len(token) == 4:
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
        if not unit_raw and role_guess == "quantity":
            continue  # a bare number is not a model quantity
        if INJECTION.search(text):
            continue
        if unit_raw == "%":
            value = value / 100.0
        q = _quantity(extraction, ctx, subject, value, token, unit_raw, None, approx)
        if q:
            out.append(q)
    return out

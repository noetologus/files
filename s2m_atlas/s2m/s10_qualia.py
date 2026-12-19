"""S10: qualitative constraints with mandatory, verifiable source quotes.

Only role names and dimensions are used here.  The module deliberately does not
depend on any fixture noun: a constraint is created from a linguistic pattern,
then grounded through the role registry.
"""
from __future__ import annotations

import re

from ..core.models import Constraint, Evidence, ExtractionMeta
from ..core.provenance import locator_for
from .archetypes import role_for
from .context import SentenceCtx, Extraction

MONOTONE_UP = re.compile(
    r"(?i)(?P<a>[^,.;]+?)\s+(?:раст[её]т|растут|увеличива\w*|возраста\w*|grows?|increases?)\s+"
    r"(?:с\s+ростом|with\s+(?:the\s+)?growth\s+of|with)\s+(?P<b>[^,.;]+)"
)
MONOTONE_DOWN = re.compile(
    r"(?i)(?P<a>[^,.;]+?)\s+(?:пада\w*|снижа\w*|уменьша\w*|убыва\w*|falls?|decreases?)\s+"
    r"(?:с\s+ростом|with\s+(?:the\s+)?growth\s+of|with)\s+(?P<b>[^,.;]+)"
)
PROPORTIONAL = re.compile(
    r"(?i)(?P<a>[^,.;]+?)\s+(?:пропорциональн\w*|proportional\s+to)\s+(?P<b>[^,.;]+)"
)
DOMINANT = re.compile(
    r"(?i)(?P<a>[^,.;]+?)\s+(?:доминиру\w*|dominant\s+over|dominates?)\s+(?P<b>[^,.;]+)"
)
LIMIT = re.compile(
    r"(?i)(?P<a>[^,.;]+?)\s+(?:ограничива\w*|лимитиру\w*|limits?|caps?)\s+(?P<b>[^,.;]+)"
)
EXCLUSIVE = re.compile(
    r"(?i)(?:кроме|за исключением|excluding|except)\s+(?P<b>[^,.;]+)"
)
POSITIVE = re.compile(r"(?i)(?P<a>[^,.;]+?)\s+(?:положительн\w*|positive)")
NEGATIVE = re.compile(r"(?i)(?P<a>[^,.;]+?)\s+(?:отрицательн\w*|negative)")


def _role(phrase: str) -> str:
    return role_for(phrase)


def _add(extraction: Extraction, ctx: SentenceCtx, kind: str, subject: str, *,
         wrt: str | None = None, direction: int | None = None,
         excluded: str | None = None, op: str = "", bound: float | None = None) -> Constraint | None:
    subject_role = _role(subject)
    if subject_role == "quantity" or not subject.strip():
        return None
    wrt_role = _role(wrt or "") if wrt else None
    if wrt and wrt_role == "quantity":
        return None
    key = f"{ctx.fragment.id}:{ctx.start}:{kind}:{subject_role}:{wrt_role}:{direction}:{excluded}"
    cid = extraction.new_id("constraint", key)
    if any(c.id == cid for c in extraction.constraints):
        return next(c for c in extraction.constraints if c.id == cid)
    c = Constraint(
        id=cid, project_id=extraction.project_id, kind=kind, subject=subject_role,
        wrt=wrt_role, direction=direction, strict=False, op=op, bound=bound,
        quote=ctx.text,
        locator=locator_for(ctx.fragment.raw, ctx.start, ctx.end),
        provenance_ids=[ctx.fragment.id],
    )
    if excluded:
        c.op = "exclusive"
        c.unit = excluded.strip()
    extraction.constraints.append(c)
    extraction.evidences.append(Evidence(
        id=extraction.new_id("evidence", f"qualia:{cid}"), project_id=extraction.project_id,
        fragment_id=ctx.fragment.id, kind="rule",
        proposition={"constraint_id": str(c.id), "kind": kind,
                     "subject": c.subject, "wrt": c.wrt, "direction": c.direction,
                     "quote": ctx.text},
        extraction=ExtractionMeta(method="s10-local", confidence=0.9),
        provenance_ids=[ctx.fragment.id],
    ))
    return c


def extract_qualitative(ctx: SentenceCtx, extraction: Extraction) -> list[Constraint]:
    """Extract the six TZ constraint kinds without inventing values."""
    text = ctx.text
    out: list[Constraint] = []
    for rx, direction in ((MONOTONE_UP, 1), (MONOTONE_DOWN, -1)):
        for m in rx.finditer(text):
            c = _add(extraction, ctx, "monotone", m.group("a"), wrt=m.group("b"), direction=direction)
            if c:
                out.append(c)
    for m in PROPORTIONAL.finditer(text):
        c = _add(extraction, ctx, "proportional", m.group("a"), wrt=m.group("b"))
        if c:
            out.append(c)
    for m in DOMINANT.finditer(text):
        c = _add(extraction, ctx, "dominant", m.group("a"), wrt=m.group("b"))
        if c:
            out.append(c)
    for m in LIMIT.finditer(text):
        c = _add(extraction, ctx, "limit", m.group("a"), wrt=m.group("b"))
        if c:
            out.append(c)
    for m in EXCLUSIVE.finditer(text):
        c = _add(extraction, ctx, "exclusive", m.group("b"), excluded=m.group("b"))
        if c:
            out.append(c)
    for rx, op, bound in ((POSITIVE, ">", 0.0), (NEGATIVE, "<", 0.0)):
        for m in rx.finditer(text):
            c = _add(extraction, ctx, "bounded", m.group("a"), op=op, bound=bound)
            if c:
                out.append(c)
    return out

"""S6: negation, modality, conditions, exceptions and scope."""
from __future__ import annotations
import re
from ..core.enums import EpistemicStatus
from ..core.models import Condition
from .context import SentenceCtx, Extraction

NEG = re.compile(r"(?i)\b(не|нет|ни|без|отсутству\w*|запреща\w*|not|no|never|without|fails to)\b")
UPPER = re.compile(r"(?i)(не более|не выше|максимум|at most|no more than|up to|≤|<=)")
LOWER = re.compile(r"(?i)(не менее|не ниже|минимум|at least|no less than|≥|>=)")
STRICT = re.compile(r"(?i)(строго|более|выше|менее|ниже|greater than|less than)")
COND = re.compile(r"(?i)\b(если|при|в случае|когда|if|when|provided that)\b")
EXCEPT = re.compile(r"(?i)\b(кроме|за исключением|помимо|не учитыва\w*|не принима\w*|исключа\w*|except|other than|excluding)\b")
MODAL = re.compile(r"(?i)\b(может|возможно|вероятно|обычно|должен|обязан|may|might|usually|must)\b")
APPROX = re.compile(r"(?i)(около|примерно|approximately|about|around|±)")
QUANT = re.compile(r"(?i)\b(все|каждый|любой|некоторые|большинство|all|each|some|most)\b")
UNRESOLVED = re.compile(r"(?i)(по графику|как в прошлый раз|остальное|это|the latter|as before)")


def scope_for(ctx: SentenceCtx, extraction: Extraction, key: str) -> list[Condition]:
    text = ctx.text
    conditions: list[Condition] = []
    if COND.search(text):
        conditions.append(Condition(
            id=extraction.new_id("condition", f"{ctx.fragment.id}:if:{key}"), project_id=extraction.project_id,
            kind="if", expr={"marker": COND.search(text).group(1)}, scope_resolved=True,
            polarity="positive",
            locator=None, provenance_ids=[ctx.fragment.id],
        ))
    if EXCEPT.search(text):
        conditions.append(Condition(
            id=extraction.new_id("condition", f"{ctx.fragment.id}:except:{key}"), project_id=extraction.project_id,
            kind="except", expr={"marker": EXCEPT.search(text).group(1)}, scope_resolved=True,
            provenance_ids=[ctx.fragment.id],
        ))
    if NEG.search(text) and not (UPPER.search(text) or LOWER.search(text)) and not any(
            c.polarity == "negative" for c in conditions):
        conditions.append(Condition(
            id=extraction.new_id("condition", f"{ctx.fragment.id}:neg:{key}"), project_id=extraction.project_id,
            kind="if", expr={"negation": NEG.search(text).group(1)}, polarity="negative",
            scope_resolved=True, provenance_ids=[ctx.fragment.id],
        ))
    if UNRESOLVED.search(text) and not conditions:
        conditions.append(Condition(
            id=extraction.new_id("condition", f"{ctx.fragment.id}:unresolved:{key}"),
            project_id=extraction.project_id, kind="if",
            expr={"unresolved": UNRESOLVED.search(text).group(1)}, scope_resolved=False,
            provenance_ids=[ctx.fragment.id],
        ))
    for c in conditions:
        if c not in extraction.conditions:
            extraction.conditions.append(c)
    return conditions


def epistemic_for(text: str, base: EpistemicStatus = EpistemicStatus.REPORTED) -> EpistemicStatus:
    if APPROX.search(text) or MODAL.search(text):
        return EpistemicStatus.REPORTED
    return base

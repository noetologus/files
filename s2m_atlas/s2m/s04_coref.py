"""S4: precision-first identity and ordinal_link.

A merge requires score >= .75, two independent positive signals and no veto.
The fallback only creates candidates; it never silently merges.
"""
from __future__ import annotations
import re
from ..core.models import Entity, IdentityCandidate
from ..core.ids import uid
from .archetypes import ORDINAL_PATTERN
from .entity_policy import is_instance_head
from .context import find_id

# "№ 7" has no word boundary before the sign, so the number form is its own
# alternative: a leading \b would make it unreachable.
_WORD_ORD = r"\b(?:перв\w*|втор\w*|трет\w*|четверт\w*|first|second|third|fourth)\b"
ORD = re.compile(r"(?i)(?:(?P<word>" + _WORD_ORD[2:-2] + r")|(?P<num>№\s*\d+))")
HEAD_AFTER = re.compile(r"(?i)(?:" + _WORD_ORD + r"|№\s*\d+)\s+([A-Za-zА-Яа-яЁё]+)")
HEAD_BEFORE = re.compile(r"(?i)([A-Za-zА-Яа-яЁё]+)\s+(?:" + _WORD_ORD + r"|№\s*\d+)")
ORD_MAP = {"перв": "1", "first": "1", "втор": "2", "second": "2", "трет": "3", "third": "3", "четверт": "4", "fourth": "4"}


def ordinal_key(text: str) -> str | None:
    m = ORD.search(text)
    if not m:
        return None
    raw = (m.group("word") or m.group("num")).lower().replace(" ", "")
    if raw.startswith("№"):
        return raw
    for prefix, key in ORD_MAP.items():
        if raw.startswith(prefix):
            return key
    return raw


def _head(text: str) -> str | None:
    m = HEAD_AFTER.search(text) or HEAD_BEFORE.search(text)
    return m.group(1).lower() if m else None


def entities_from_sentence(ctx, extraction) -> list[Entity]:
    out = []
    ord_key = ordinal_key(ctx.text)
    if ord_key:
        head = _head(ctx.text) or ""
        if is_instance_head(head):
            ent = extraction.entity(f"{head}:{ord_key}", kind=head, ordinal=ord_key)
            out.append(ent)
    # Explicit stable identifiers are resolved; a bare name is only a candidate
    # when a conflicting ordinal exists.
    # "Node" starts with "No": the marker needs a separator, or the word
    # itself becomes an identifier.  "№ подаёт" is a damaged number, so the
    # number-sign branch requires a digit.
    for m in re.finditer(r"(?i)(?:№\s*(\d[\w-]*)|\b(?:no\.|id\s*[:#])\s*([\w-]+))", ctx.text):
        ident = m.group(1) or m.group(2)
        ent = extraction.entity(f"id:{ident}", kind="object", aliases=[m.group(0)])
        out.append(ent)
    for m in re.finditer(r"(?i)\b(организаци\w*|компани\w*|оборудовани\w*|площадк\w*|центр\w*|поставщик\w*)\s+([A-Z])\b", ctx.text):
        head, ident = m.group(1).lower(), m.group(2)
        ent = extraction.entity(f"{head}:{ident}", kind=head, aliases=[m.group(0)])
        out.append(ent)
    return out


def candidate(entity: Entity, other: Entity, *, exact_name: bool, ordinal: bool,
              type_compatible: bool = True) -> IdentityCandidate:
    score = 0.0
    pos, neg = [], []
    if exact_name:
        score += 0.4; pos.append("canonical_name")
    if ordinal:
        score += 0.3; pos.append("ordinal_link")
    if entity.kind == other.kind:
        score += 0.2; pos.append("head_lemma")
    if not type_compatible:
        score -= 1.0; neg.append("incompatible_type")
    return IdentityCandidate(entity_id=other.id, canonical_name=other.canonical_name,
                             score=max(0.0, min(1.0, score)), positive=pos, negative=neg)


def merge_decision(entity: Entity, other: Entity, *, exact_name: bool = False,
                   stable_id: bool = False, ordinal: bool = False,
                   pronoun: bool = False, context: bool = False,
                   type_compatible: bool = True, unit_compatible: bool = True,
                   period_mismatch: bool = False) -> dict:
    """Precision-first merge: score >= .75, two independent signals, no veto."""
    score = 0.0
    positive: list[str] = []
    negative: list[str] = []
    if exact_name:
        score += 0.4; positive.append("canonical_name")
    if stable_id:
        score += 0.6; positive.append("stable_identifier")
    if entity.kind == other.kind:
        score += 0.2; positive.append("head_lemma")
    if ordinal:
        score += 0.3; positive.append("ordinal_link")
    if pronoun:
        score += 0.25; positive.append("pronoun_agreement")
    if context:
        score += 0.2; positive.append("context_attributes")
    if not type_compatible:
        score -= 1.0; negative.append("incompatible_type")
    if not unit_compatible:
        score -= 0.8; negative.append("incompatible_units")
    if period_mismatch:
        score -= 0.3; negative.append("period_mismatch")
    resolved = score >= 0.75 and len(positive) >= 2 and not negative
    return {"resolved": resolved, "score": max(0.0, min(1.0, score)),
            "positive": positive, "negative": negative,
            "status": "resolved" if resolved else "candidate"}


def identity_ambiguity(extraction, entity: Entity, candidates: list[IdentityCandidate]) -> None:
    from ..core.enums import AmbiguityKind
    from ..core.models import Alternative, Ambiguity
    if not candidates:
        return
    aid = extraction.new_id("ambiguity", f"identity:{entity.id}")
    if find_id(extraction, "ambiguities", aid) is not None:
        return
    extraction.ambiguities.append(Ambiguity(
        id=aid, project_id=extraction.project_id, kind=AmbiguityKind.IDENTITY,
        fragment_id=None,
        alternatives=[Alternative(label=c.canonical_name, basis=",".join(c.positive) or "candidate",
                                  confidence=c.score) for c in candidates[:3]] +
                     [Alternative(label="unresolved", basis="precision-first", confidence=0.0)],
        blocking=True,
    ))

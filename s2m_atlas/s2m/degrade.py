"""P11: unresolved input becomes an object plus a gap, never an exception."""
from __future__ import annotations
import re
from ..core.enums import AmbiguityKind, GapType
from ..core.models import Alternative, Ambiguity, Gap, LatentItem, Trigger
from .context import SentenceCtx, Extraction
from ..feedback.gap2query import queries

REFERENTIAL = re.compile(r"(?i)\b(он|она|оно|это|указанн\w*|по графику|as before|the latter)\b")
ELLIPSIS = re.compile(r"(?i)(как в прошлый раз|остальное|same as before|as before)")
NOISE = re.compile(r"(?i)([0-9][A-Za-zА-Яа-я][0-9]|[OО][0-9]|[0-9][OО])")


def detect(ctx: SentenceCtx, extraction: Extraction) -> list[Ambiguity]:
    out = []
    if REFERENTIAL.search(ctx.text):
        aid = extraction.new_id("ambiguity", f"{ctx.fragment.id}:{ctx.start}:referential")
        if not any(a.id == aid for a in extraction.ambiguities):
            a = Ambiguity(
                id=aid, project_id=extraction.project_id, kind=AmbiguityKind.REFERENTIAL,
                fragment_id=ctx.fragment.id,
                alternatives=[Alternative(label="nearest antecedent", basis="salience", confidence=0.5),
                              Alternative(label="unresolved", basis="no antecedent", confidence=0.5)],
                blocking=True,
            )
            extraction.ambiguities.append(a); out.append(a)
    if ELLIPSIS.search(ctx.text):
        aid = extraction.new_id("ambiguity", f"{ctx.fragment.id}:{ctx.start}:ellipsis")
        if not any(a.id == aid for a in extraction.ambiguities):
            a = Ambiguity(
                id=aid, project_id=extraction.project_id, kind=AmbiguityKind.ELLIPSIS,
                fragment_id=ctx.fragment.id,
                alternatives=[Alternative(label="prior document", basis="deixis", confidence=0.5),
                              Alternative(label="unresolved", basis="no prior document", confidence=0.5)],
                blocking=True,
            )
            extraction.ambiguities.append(a); out.append(a)
    return out


def latent_for_fragment(fragment, extraction: Extraction) -> LatentItem | None:
    """A fragment without a current formal role is retained, never deleted."""
    if any(str(fragment.id) in [str(p) for p in q.provenance_ids] for q in extraction.quantities):
        return None
    if any(str(fragment.id) in [str(p) for p in f.provenance_ids] for f in extraction.formulas):
        return None
    lid = extraction.new_id("latent", str(fragment.id))
    if any(x.id == lid for x in extraction.latent):
        return next(x for x in extraction.latent if x.id == lid)
    item = LatentItem(id=lid, project_id=extraction.project_id, fragment_id=fragment.id,
                      signals=["no-quantity", "no-formula"],
                      triggers=[Trigger(kind="new_entity", match={"fragment": str(fragment.id)}),
                                Trigger(kind="new_relation", match={"fragment": str(fragment.id)})])
    extraction.latent.append(item)
    return item

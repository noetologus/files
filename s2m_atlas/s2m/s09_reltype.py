"""S9: relation typing; associational by default, causal only with an explicit basis."""
from __future__ import annotations
import re
from ..core.enums import CausalClass, EpistemicStatus
from ..core.models import Evidence, ExtractionMeta, Relation
from ..core.provenance import locator_for
from .archetypes import role_for
from .context import SentenceCtx, Extraction, find_id


def _role(phrase: str) -> str:
    return role_for(phrase)


def extract_relations(ctx: SentenceCtx, extraction: Extraction) -> list[Relation]:
    text = ctx.text
    out: list[Relation] = []
    patterns = [
        # English cues carry their own preposition, so "grows with" is a pattern
        # of its own and does not borrow the Russian "с ростом" tail.
        (r"(?i)(?P<a>[^,.;]+?)\s+is\s+inversely\s+proportional\s+to\s+(?P<b>[^,.;]+)", -1, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+is\s+proportional\s+to\s+(?P<b>[^,.;]+)", 1, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+(?:grows|increases|rises)\s+with\s+(?P<b>[^,.;]+)", 1, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+(?:falls|decreases|drops)\s+with\s+(?P<b>[^,.;]+)", -1, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+(?:растёт|растет|растут|увеличивается|grows|increases)\s+с\s+ростом\s+(?P<b>[^,.;]+)", 1, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+(?:падает|падают|снижается|уменьшается|falls|decreases)\s+с\s+ростом\s+(?P<b>[^,.;]+)", -1, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+зависит\s+от\s+(?P<b>[^,.;]+)", None, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+(?:связан[ао]?|correlates?)\s+с\s+(?P<b>[^,.;]+)", None, CausalClass.ASSOCIATIONAL),
        (r"(?i)(?P<a>[^,.;]+?)\s+(?:увеличивает|increases)\s+(?P<b>[^,.;]+)", 1, CausalClass.CAUSAL),
    ]
    for pattern, sign, cls in patterns:
        for m in re.finditer(pattern, text):
            a, b = m.group("a").strip(), m.group("b").strip()
            ra, rb = _role(a), _role(b)
            if ra == "quantity" or rb == "quantity":
                continue
            rid = extraction.new_id("relation", f"{ctx.fragment.id}:{ctx.start}:{ra}:{rb}:{sign}")
            if find_id(extraction, "relations", rid) is not None:
                continue
            # A causal promotion needs an explicit mechanism or intervention; otherwise
            # the safe class is associational.
            if cls == CausalClass.CAUSAL and not re.search(r"(?i)механизм|mechanism|эксперимент|intervention", text):
                cls = CausalClass.ASSOCIATIONAL
            rel = Relation(
                id=rid, project_id=extraction.project_id, rel_type="associates",
                epistemic_class="observed", causal_class=cls,
                sign=sign, sign_basis="text" if sign is not None else None,
                locator=locator_for(ctx.fragment.raw, ctx.start, ctx.end),
                provenance_ids=[ctx.fragment.id],
                confidence={"extraction": 0.85, "source": 0.6, "support": 0.0},
            )
            extraction.relations.append(rel)
            extraction.evidences.append(Evidence(
                id=extraction.new_id("evidence", f"rel:{rid}"), project_id=extraction.project_id,
                fragment_id=ctx.fragment.id, kind="assertion",
                proposition={"relation_id": str(rel.id), "from": ra, "to": rb,
                             "causal_class": cls.value, "sign": sign},
                extraction=ExtractionMeta(method="s09-local", confidence=0.85),
                provenance_ids=[ctx.fragment.id],
            ))
            out.append(rel)
    return out

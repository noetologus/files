"""Every Evidence gets an impact class or an explicit NO_MATERIAL_IMPACT reason."""
from __future__ import annotations
from ..s2m.context import find_id
from ..core.models import ModelImpact


def classify(extraction) -> list[ModelImpact]:
    out = []
    for ev in extraction.evidences:
        prop = ev.proposition or {}
        if "quantity_id" in prop:
            cls, reason = "PARAM_UPDATE", "quantity value or symbol was incorporated"
        elif "constraint_id" in prop:
            cls, reason = "CONSTRAINT_ADD", "bounded constraint was added"
        elif "relation_id" in prop:
            cls, reason = "DEP_ADD", "typed relation was added"
        elif "frame_id" in prop:
            cls, reason = "DEP_ADD", "n-ary frame was added"
        else:
            cls, reason = "NO_MATERIAL_IMPACT", "evidence is retained but no model node changed"
        iid = extraction.new_id("impact", f"{ev.id}")
        if find_id(extraction, "impacts", iid) is not None:
            continue
        out.append(ModelImpact(
            id=iid, project_id=extraction.project_id, new_evidence_ids=[ev.id],
            impact_class=cls, reason=reason,
            affected={k: str(v) for k, v in prop.items() if k.endswith("_id")},
        ))
    extraction.impacts.extend(out)
    return out

"""Gap -> concrete, addressed research queries (never a generic object search)."""
from __future__ import annotations
from ..core.models import ResearchAction


def queries(gap) -> list[ResearchAction]:
    role = gap.question.split(":")[0] if ":" in gap.question else gap.gap_type.value
    if gap.gap_type.value == "unit":
        return [ResearchAction(action="find unit declaration", source_type="specification",
                               query=f"Find the unit and carrier for {role}; cite the table row or parameter line.", effect=0.8, cost=1.0)]
    if gap.gap_type.value == "relation":
        return [ResearchAction(action="obtain direction evidence", source_type="source sentence",
                               query="Find a sentence that states direction (increases/decreases) with subject, object and condition.", effect=0.8, cost=1.0)]
    if gap.gap_type.value == "identifiability":
        return [ResearchAction(action="independent measurement", source_type="measurement table",
                               query="Provide an independent measurement that separates the named indistinguishable parameters.", effect=0.9, cost=2.0)]
    if gap.gap_type.value == "parameter":
        return [ResearchAction(action="calibration data", source_type="time series",
                               query="Provide a holdout series with indices and measurement intervals for the named parameter.", effect=0.9, cost=3.0)]
    if gap.gap_type.value == "contradiction":
        return [ResearchAction(action="resolve contradiction", source_type="independent source",
                               query="Find which claim is authoritative for the same entity and period; do not average.", effect=0.9, cost=2.0)]
    if gap.gap_type.value == "reference":
        return [ResearchAction(action="resolve reference", source_type="prior document",
                               query="Provide the antecedent document for the referring expression.", effect=0.7, cost=1.0)]
    if gap.gap_type.value == "definition":
        return [ResearchAction(action="obtain header", source_type="table metadata",
                               query="Provide the table header or column definitions; do not infer columns from values.", effect=0.8, cost=1.0)]
    return [ResearchAction(action="collect located evidence", source_type="source fragment",
                           query=f"Provide a source fragment with a verifiable locator for {role}.", effect=0.6, cost=1.0)]

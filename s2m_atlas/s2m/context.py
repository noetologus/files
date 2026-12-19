"""Internal extraction context shared by S0-S12; not part of the serialized MIR."""
from __future__ import annotations
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from ..core.ids import uid
from ..core.models import (
    Ambiguity, Condition, Conflict, Constraint, Entity, Evidence, Formula, Frame,
    Fragment, Gap, LatentItem, ModelImpact, Quantity, Relation, Source, Term,
)


@dataclass
class SentenceCtx:
    fragment: Fragment
    text: str
    start: int
    end: int
    lang: str
    locale: str
    translit_suspect: bool = False
    mixed_script: bool = False
    noise: bool = False


@dataclass
class Extraction:
    project_id: UUID
    acquired_at: datetime
    sources: list[Source] = field(default_factory=list)
    fragments: list[Fragment] = field(default_factory=list)
    sentences: list[SentenceCtx] = field(default_factory=list)
    terms: list[dict] = field(default_factory=list)
    evidences: list[Evidence] = field(default_factory=list)
    entities: list[Entity] = field(default_factory=list)
    quantities: list[Quantity] = field(default_factory=list)
    frames: list[Frame] = field(default_factory=list)
    relations: list[Relation] = field(default_factory=list)
    conditions: list[Condition] = field(default_factory=list)
    constraints: list[Constraint] = field(default_factory=list)
    formulas: list[Formula] = field(default_factory=list)
    ambiguities: list[Ambiguity] = field(default_factory=list)
    gaps: list[Gap] = field(default_factory=list)
    latent: list[LatentItem] = field(default_factory=list)
    impacts: list[ModelImpact] = field(default_factory=list)
    conflicts: list[Conflict] = field(default_factory=list)
    diagnostics: list[dict] = field(default_factory=list)
    rejected: list[dict] = field(default_factory=list)
    alternatives: list[dict] = field(default_factory=list)
    time_intervals: list[dict] = field(default_factory=list)
    security_events: list[dict] = field(default_factory=list)

    def new_id(self, kind: str, key: str):
        return uid(self.project_id, kind, key)

    def entity(self, canonical: str, kind: str = "object", ordinal: str | None = None,
               aliases: list[str] | None = None) -> Entity:
        key = f"{kind}:{canonical}:{ordinal or ''}"
        eid = self.new_id("entity", key)
        for e in self.entities:
            if e.id == eid:
                return e
        ent = Entity(id=eid, project_id=self.project_id, canonical_name=canonical,
                     kind=kind, ordinal=ordinal, aliases=aliases or [])
        self.entities.append(ent)
        return ent

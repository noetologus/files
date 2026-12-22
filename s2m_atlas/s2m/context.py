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
class _IdIndex:
    """Lazy id -> object map over an append-only collection."""
    collection: list
    seen: int = 0
    map: dict[UUID, object] = field(default_factory=dict)

    def get(self, obj_id):
        coll = self.collection
        if self.seen != len(coll):
            for obj in coll[self.seen:]:
                self.map.setdefault(obj.id, obj)
            self.seen = len(coll)
        return self.map.get(obj_id)


def find_id(extraction, collection: str, obj_id):
    """O(1) id lookup; caches live on the extraction, so duck-typed contexts work too."""
    cache = extraction.__dict__.setdefault("_id_indexes", {})
    idx = cache.get(collection)
    if idx is None:
        idx = cache[collection] = _IdIndex(getattr(extraction, collection))
    return idx.get(obj_id)


def collect_provenance(extraction, collection: str = "formulas") -> set[UUID]:
    cache = extraction.__dict__.setdefault("_prov_cache", {})
    coll = getattr(extraction, collection)
    seen, ids = cache.get(collection, (0, set()))
    if seen != len(coll):
        for obj in coll[seen:]:
            ids.update(obj.provenance_ids)
        cache[collection] = (len(coll), ids)
    return ids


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
    # Ids of entities that only qualify a measurement (a property, a place, a
    # document).  A document that names a thing is not also about its places.
    secondary_entities: set = field(default_factory=set)
    primary_entities: set = field(default_factory=set)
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

    def find(self, collection: str, obj_id: UUID):
        return find_id(self, collection, obj_id)

    def provenance_ids(self, collection: str = "formulas") -> set[UUID]:
        return collect_provenance(self, collection)

    def entity(self, canonical: str, kind: str = "object", ordinal: str | None = None,
               aliases: list[str] | None = None, secondary: bool = False) -> Entity:
        key = f"{kind}:{canonical}:{ordinal or ''}"
        eid = self.new_id("entity", key)
        existing = self.find("entities", eid)
        if existing is not None:
            self._mark(existing, secondary)
            return existing
        ent = Entity(id=eid, project_id=self.project_id, canonical_name=canonical,
                     kind=kind, ordinal=ordinal, aliases=aliases or [])
        self.entities.append(ent)
        self._mark(ent, secondary)
        return ent

    def _mark(self, ent: Entity, secondary: bool) -> None:
        # One mention as a thing makes the entity a thing: a later qualifier
        # mention ("Давление в контуре" after "контур") does not demote it.
        if secondary:
            if ent.id not in self.primary_entities:
                self.secondary_entities.add(ent.id)
        else:
            self.primary_entities.add(ent.id)
            self.secondary_entities.discard(ent.id)

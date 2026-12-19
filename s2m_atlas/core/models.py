"""MIR v1.0 Pydantic schemas. All objects use extra='forbid'."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .enums import (
    AmbiguityKind, CausalClass, EpistemicStatus, FormalizationLevel, GapType,
    ObjectStatus, Tier,
)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", validate_assignment=True)


class Locator(StrictModel):
    page: int | None = None
    section_path: list[str] = Field(default_factory=list)
    start: int = 0
    end: int = 0
    cell: str | None = None
    bbox: tuple[float, float, float, float] | None = None
    quote: str = ""

    def validate_against(self, raw: str) -> None:
        from .errors import S2MError
        if self.start < 0 or self.end < self.start or self.end > len(raw):
            raise S2MError("E-LOC", "locator offsets out of bounds", locator=self)
        actual = raw[self.start:self.end]
        if " ".join(actual.split()) != " ".join(self.quote.split()):
            raise S2MError("E-LOC", f"locator quote mismatch: {actual!r} != {self.quote!r}", locator=self)
        if len(self.quote) > 512:
            raise S2MError("E-LOC", "locator quote exceeds 512 characters", locator=self)


class ConfidenceProfile(StrictModel):
    extraction: float = Field(ge=0.0, le=1.0, default=0.5)
    source: float = Field(ge=0.0, le=1.0, default=0.5)
    support: float = Field(ge=0.0, le=1.0, default=0.0)


class TimeInterval(StrictModel):
    valid_from: datetime | None = None
    valid_to: datetime | None = None
    precision: Literal["exact", "day", "month", "year", "approx", "unknown"] = "unknown"
    duration_seconds: float | None = None


class TransactionInterval(StrictModel):
    transaction_from: datetime
    transaction_to: datetime | None = None
    observed_at: datetime | None = None
    published_at: datetime | None = None


class NoiseProfile(StrictModel):
    ocr_suspect: bool = False
    char_error_rate_est: float = 0.0
    mixed_script: bool = False
    broken_layout: bool = False


class ReliabilityProfile(StrictModel):
    origin: str = "unknown"
    directness: float = 0.5
    independence: float = 0.5
    scope: str = "unknown"


class ExtractionMeta(StrictModel):
    method: str
    version: str = "1.0"
    tier: Tier = Tier.B
    confidence: float = Field(ge=0.0, le=1.0, default=0.5)


class MIRBase(StrictModel):
    id: UUID
    project_id: UUID
    object_type: str
    schema_version: str = "1.0"
    status: ObjectStatus = ObjectStatus.CANDIDATE
    epistemic: EpistemicStatus = EpistemicStatus.REPORTED
    provenance_ids: list[UUID] = Field(default_factory=list)
    context_ids: list[UUID] = Field(default_factory=list)
    valid_time: TimeInterval | None = None
    transaction_time: TransactionInterval | None = None
    supersedes_ids: list[UUID] = Field(default_factory=list)
    created_by: str = "operator@1.0"
    confidence: ConfidenceProfile = Field(default_factory=ConfidenceProfile)


class Source(MIRBase):
    object_type: Literal["source"] = "source"
    kind: Literal["file", "url", "db", "manual", "api"] = "file"
    uri: str | None = None
    title: str | None = None
    publisher: str | None = None
    lang_declared: str | None = None
    sha256: str
    acquired_at: datetime
    published_at: datetime | None = None
    parent_source_ids: list[UUID] = Field(default_factory=list)
    independence_group_id: UUID | None = None
    reliability: ReliabilityProfile = Field(default_factory=ReliabilityProfile)


class Fragment(MIRBase):
    object_type: Literal["fragment"] = "fragment"
    source_id: UUID
    locator: Locator
    raw: str
    sha256: str
    kind: str = "text"
    lang_detected: str | None = None
    noise_profile: NoiseProfile | None = None
    sentences: list[dict] = Field(default_factory=list)
    unreadable: bool = False


class Evidence(MIRBase):
    object_type: Literal["evidence"] = "evidence"
    fragment_id: UUID
    kind: Literal["observation", "measurement", "assertion", "definition",
                  "hypothesis", "rule", "requirement", "negation", "question"]
    proposition: dict
    polarity: Literal["positive", "negative"] = "positive"
    extraction: ExtractionMeta


class IdentityCandidate(StrictModel):
    entity_id: UUID | None = None
    canonical_name: str
    score: float = Field(ge=0.0, le=1.0, default=0.0)
    positive: list[str] = Field(default_factory=list)
    negative: list[str] = Field(default_factory=list)


class Entity(MIRBase):
    object_type: Literal["entity"] = "entity"
    canonical_name: str
    kind: str = "object"
    aliases: list[str] = Field(default_factory=list)
    identity_status: Literal["resolved", "candidate", "split_required"] = "resolved"
    identity_candidates: list[IdentityCandidate] = Field(default_factory=list)
    ordinal: str | None = None


class Participant(StrictModel):
    entity_id: UUID | None = None
    quantity_id: UUID | None = None
    role: str
    order: int | None = None
    text: str | None = None


class ProjectionLoss(StrictModel):
    lost_roles: list[str] = Field(default_factory=list)
    lost_jointness: bool = True
    reason: str = "pair projection"


class Frame(MIRBase):
    object_type: Literal["frame"] = "frame"
    predicate: str
    participants: list[Participant]
    role_schema: dict[str, str] = Field(default_factory=dict)
    arity: int
    condition_ids: list[UUID] = Field(default_factory=list)
    span: Locator | None = None
    projection_loss: ProjectionLoss | None = None

    @model_validator(mode="after")
    def _arity(self):
        if self.arity != len(self.participants):
            from .errors import S2MError
            raise S2MError("E-ARITY", f"arity {self.arity} != participants {len(self.participants)}")
        return self


class Qualifiers(StrictModel):
    currency: str | None = None
    count: str | None = None
    period: str | None = None


class QuantityAlternative(StrictModel):
    value: float | None = None
    unit_norm: str = ""
    basis: str = ""
    confidence: float = Field(ge=0.0, le=1.0, default=0.5)


class Quantity(MIRBase):
    object_type: Literal["quantity"] = "quantity"
    entity_id: UUID | None = None
    attribute: str
    role: str = "unknown"
    value: float | None = None
    symbol: str | None = None
    interval: tuple[float, float] | None = None
    approx: bool = False
    tolerance: float | None = None
    unit_raw: str = ""
    unit_norm: str = ""
    unit_known: bool = False
    unit_factor: float = 1.0
    dimensionless_declared: bool = False
    dim: dict[str, float] = Field(default_factory=dict)
    qualifiers: Qualifiers = Field(default_factory=Qualifiers)
    grounded: bool = False
    grounding_basis: list[str] = Field(default_factory=list)
    time_scope: TimeInterval | None = None
    condition_ids: list[UUID] = Field(default_factory=list)
    alternatives: list[QuantityAlternative] = Field(default_factory=list)
    bound_op: str | None = None
    bound: float | None = None
    locator: Locator | None = None
    sentence: str = ""


class Condition(MIRBase):
    object_type: Literal["condition"] = "condition"
    kind: Literal["if", "unless", "except", "always", "usually", "may", "must", "forbid"]
    expr: dict = Field(default_factory=dict)
    scope_ids: list[UUID] = Field(default_factory=list)
    scope_resolved: bool = False
    polarity: Literal["positive", "negative"] = "positive"
    locator: Locator | None = None


class Constraint(MIRBase):
    object_type: Literal["constraint"] = "constraint"
    kind: Literal["bounded", "monotone", "proportional", "dominant", "limit", "exclusive"]
    subject_id: UUID | None = None
    subject: str
    op: str = ""
    bound: float | None = None
    unit: str = ""
    wrt: str | None = None
    direction: int | None = None
    strict: bool = False
    condition_ids: list[UUID] = Field(default_factory=list)
    locator: Locator | None = None
    quote: str = ""


class Relation(MIRBase):
    object_type: Literal["relation"] = "relation"
    rel_type: str
    epistemic_class: Literal["observed", "derived", "hypothesized"] = "observed"
    causal_class: CausalClass = CausalClass.ASSOCIATIONAL
    source_id: UUID | None = None
    target_id: UUID | None = None
    sign: Literal[-1, 0, 1] | None = None
    sign_basis: str | None = None
    mechanism_hypothesis_id: UUID | None = None
    condition_ids: list[UUID] = Field(default_factory=list)
    locator: Locator | None = None


class Assumption(StrictModel):
    statement: str
    basis: str
    locator: Locator | None = None
    risk: Literal["low", "med", "high"] = "med"


class FilterReport(StrictModel):
    f1: bool = False
    f2: bool = False
    f3: bool = False
    f4: bool = False
    reasons: list[str] = Field(default_factory=list)
    passed: bool = False


class Formula(MIRBase):
    object_type: Literal["formula"] = "formula"
    lhs: str
    rhs: str
    ast: dict = Field(default_factory=dict)
    law_type: Literal["balance", "closure", "empirical", "constraint", "definition"] = "closure"
    basis: str = ""
    formalization_level: FormalizationLevel = FormalizationLevel.M2
    symbols: list[UUID] = Field(default_factory=list)
    assumptions: list[Assumption] = Field(default_factory=list)
    filters: FilterReport = Field(default_factory=FilterReport)
    homogeneous: bool | None = None
    alternatives_of: UUID | None = None
    quote: str = ""
    locator: Locator | None = None
    rejected_reason: str | None = None


class DMBlock(StrictModel):
    kind: Literal["under", "square", "over"]
    equations: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)
    free: list[str] = Field(default_factory=list)


class IdentReport(StrictModel):
    status: Literal["IDENTIFIED", "PARTIALLY_IDENTIFIED", "NON_IDENTIFIED", "UNTESTABLE", "UNDEFINED"] = "UNDEFINED"
    null_directions: list[list[float]] = Field(default_factory=list)
    verbal: list[str] = Field(default_factory=list)
    intervals: dict[str, str] = Field(default_factory=dict)


class ValidationReport(StrictModel):
    ok: bool = True
    checks: list[dict] = Field(default_factory=list)
    holdout: int = 0
    method: str = "none"
    provenance: bool = False
    intervals: int = 0
    estimator: str | None = None
    updates: int = 0


class ApplicabilityDomain(StrictModel):
    ranges: dict[str, list[float]] = Field(default_factory=dict)
    notes: list[str] = Field(default_factory=list)


class LadderLevel(StrictModel):
    level: str
    score: float = Field(ge=0.0, le=1.0)
    passed: bool
    actual: int | float | None = None
    missing: list[str] = Field(default_factory=list)
    action: str = ""


class LadderReport(StrictModel):
    levels: list[LadderLevel] = Field(default_factory=list)
    frontier: str | None = None
    index: float = Field(ge=0.0, le=1.0, default=0.0)
    deficits: list[dict] = Field(default_factory=list)


class Model(MIRBase):
    object_type: Literal["model"] = "model"
    family: Literal["algebraic", "inequality", "functional", "dynamic", "probabilistic",
                    "graph", "optimization", "logical", "hybrid"] = "algebraic"
    variables: list[UUID] = Field(default_factory=list)
    parameters: list[UUID] = Field(default_factory=list)
    equations: list[UUID] = Field(default_factory=list)
    constraints: list[UUID] = Field(default_factory=list)
    dof: int = 0
    blocks: list[DMBlock] = Field(default_factory=list)
    identifiability: IdentReport = Field(default_factory=IdentReport)
    applicability: ApplicabilityDomain = Field(default_factory=ApplicabilityDomain)
    validation: ValidationReport = Field(default_factory=ValidationReport)
    ladder: LadderReport = Field(default_factory=LadderReport)
    values: dict[str, float] = Field(default_factory=dict)
    residual: float | None = None
    objective: dict | None = None
    solution_provenance: list[dict] = Field(default_factory=list)
    engine: dict = Field(default_factory=dict)
    solver_params: dict = Field(default_factory=dict)
    assumptions: list[Assumption] = Field(default_factory=list)
    feasible: bool = True


class ResearchAction(StrictModel):
    action: str
    query: str
    source_type: str
    effect: float = 0.5
    cost: float = 1.0
    mode: str = "heuristic"


class Term(MIRBase):
    object_type: Literal["term"] = "term"
    text: str
    lemma: str
    pos: str
    count: int = 1
    cvalue: float = 0.0
    spec: float = 0.0
    fallback: bool = False


class Conflict(MIRBase):
    object_type: Literal["conflict"] = "conflict"
    left_id: UUID | None = None
    right_id: UUID | None = None
    description: str = ""
    resolutions: list[str] = Field(default_factory=lambda: ["split_concept", "authority", "range"])
    mean_allowed: bool = False


class Gap(MIRBase):
    object_type: Literal["gap"] = "gap"
    question: str
    gap_type: GapType
    affected_ids: list[UUID] = Field(default_factory=list)
    importance: float = Field(ge=0.0, le=1.0, default=0.5)
    uncertainty: float = Field(ge=0.0, le=1.0, default=0.5)
    actions: list[ResearchAction] = Field(default_factory=list)
    cost_estimate: dict = Field(default_factory=dict)


class Alternative(StrictModel):
    label: str
    basis: str
    confidence: float = Field(ge=0.0, le=1.0, default=0.5)


class Ambiguity(MIRBase):
    object_type: Literal["ambiguity"] = "ambiguity"
    kind: AmbiguityKind
    fragment_id: UUID | None = None
    alternatives: list[Alternative]
    resolution_status: Literal["open", "resolved", "deferred"] = "open"
    blocking: bool = True

    @model_validator(mode="after")
    def _at_least_two(self):
        if len(self.alternatives) < 2:
            from .errors import S2MError
            raise S2MError("E-SCHEMA", "ambiguity needs at least two alternatives")
        return self


class ModelImpact(MIRBase):
    object_type: Literal["model_impact"] = "model_impact"
    new_evidence_ids: list[UUID] = Field(default_factory=list)
    impact_class: str
    reason: str
    affected: dict = Field(default_factory=dict)
    new_gap_ids: list[UUID] = Field(default_factory=list)


class Trigger(StrictModel):
    kind: Literal["new_entity", "new_role", "new_hypothesis", "new_gap",
                  "new_relation", "contradiction", "new_time_interval"]
    match: dict = Field(default_factory=dict)


class LatentItem(MIRBase):
    object_type: Literal["latent"] = "latent"
    fragment_id: UUID
    signals: list[str] = Field(default_factory=list)
    triggers: list[Trigger] = Field(default_factory=list)
    activation_history: list[dict] = Field(default_factory=list)


class ChangeSet(StrictModel):
    id: UUID
    project_id: UUID
    base_mir_version: int
    created_by: str
    reason: str
    additions: list[Any] = Field(default_factory=list)
    updates: list[dict] = Field(default_factory=list)
    supersessions: list[dict] = Field(default_factory=list)
    evidence_refs: list[UUID] = Field(default_factory=list)
    validation: ValidationReport = Field(default_factory=ValidationReport)


class ReproManifest(StrictModel):
    version: str
    seed: int
    tier: Tier
    llm: bool = False
    input_hashes: list[str] = Field(default_factory=list)
    canonical_sha256: str = ""
    generated_at: datetime | None = None
    clock: str = "fixed"


class ResearchPackage(StrictModel):
    schema_version: str = "1.0"
    project_id: UUID
    tier: Tier = Tier.B
    mir_snapshot: dict
    models: list[Model] = Field(default_factory=list)
    validations: list[ValidationReport] = Field(default_factory=list)
    ambiguities: list[Ambiguity] = Field(default_factory=list)
    gaps: list[Gap] = Field(default_factory=list)
    impacts: list[ModelImpact] = Field(default_factory=list)
    latent: list[LatentItem] = Field(default_factory=list)
    trajectory: list[dict] = Field(default_factory=list)
    manifest: ReproManifest
    sources: list[Source] = Field(default_factory=list)
    fragments: list[Fragment] = Field(default_factory=list)
    evidences: list[Evidence] = Field(default_factory=list)
    entities: list[Entity] = Field(default_factory=list)
    quantities: list[Quantity] = Field(default_factory=list)
    frames: list[Frame] = Field(default_factory=list)
    relations: list[Relation] = Field(default_factory=list)
    conditions: list[Condition] = Field(default_factory=list)
    constraints: list[Constraint] = Field(default_factory=list)
    formulas: list[Formula] = Field(default_factory=list)
    terms: list[dict] = Field(default_factory=list)
    rejected: list[dict] = Field(default_factory=list)
    diagnostics: list[dict] = Field(default_factory=list)
    alternatives: list[dict] = Field(default_factory=list)

"""Модели БД (§5). Типы переносимы: JSON вместо JSONB, JSON-массивы вместо text[]."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy import JSON
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> datetime:
    """Текущее время в UTC (единственный источник времени в слое БД)."""
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    """Базовый класс декларативных моделей."""


class Workspace(Base):
    __tablename__ = "workspace"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    settings: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)


class Source(Base):
    __tablename__ = "source"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("workspace.id"))
    filename: Mapped[str | None] = mapped_column(Text)
    mime: Mapped[str | None] = mapped_column(Text)
    size: Mapped[int | None] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    uri: Mapped[str | None] = mapped_column(Text)
    license: Mapped[str | None] = mapped_column(Text)
    source_version: Mapped[str | None] = mapped_column(Text)
    import_profile: Mapped[str | None] = mapped_column(Text)
    adapter_id: Mapped[str | None] = mapped_column(Text)
    adapter_version: Mapped[str | None] = mapped_column(Text)
    object_key: Mapped[str] = mapped_column(Text, nullable=False)
    imported_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    __table_args__ = (UniqueConstraint("workspace_id", "sha256", "import_profile", name="uq_source_idem"),)


class Model(Base):
    __tablename__ = "model"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    source_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("source.id"))
    profile: Mapped[str] = mapped_column(Text, nullable=False)
    model_kind: Mapped[str] = mapped_column(Text, nullable=False)
    namespace_iri: Mapped[str | None] = mapped_column(Text)
    label: Mapped[str | None] = mapped_column(Text)
    elements_count: Mapped[int | None] = mapped_column(Integer)
    relations_count: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)


class Revision(Base):
    __tablename__ = "revision"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    model_id: Mapped[str] = mapped_column(String(36), ForeignKey("model.id"), nullable=False)
    parent_revision_id: Mapped[str | None] = mapped_column(String(36))
    rev_no: Mapped[int] = mapped_column(Integer, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    native_ref: Mapped[str] = mapped_column(Text, nullable=False)
    created_by: Mapped[str | None] = mapped_column(Text)
    operation_id: Mapped[str | None] = mapped_column(String(36))
    branch: Mapped[str] = mapped_column(Text, nullable=False, default="main")
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    __table_args__ = (UniqueConstraint("model_id", "rev_no", name="uq_revision_no"),)


class IRObjectRow(Base):
    __tablename__ = "ir_object"
    internal_uid: Mapped[str] = mapped_column(String(36), primary_key=True)
    revision_id: Mapped[str] = mapped_column(String(36), ForeignKey("revision.id"), nullable=False)
    canonical_type: Mapped[str] = mapped_column(Text, nullable=False)
    native_type: Mapped[str] = mapped_column(Text, nullable=False)
    native_id: Mapped[str] = mapped_column(Text, nullable=False)
    namespace_id: Mapped[str | None] = mapped_column(String(36))
    identity_key: Mapped[str] = mapped_column(Text, nullable=False)
    preferred_label: Mapped[str | None] = mapped_column(Text)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    signature: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    validation_status: Mapped[str] = mapped_column(Text, nullable=False, default="unknown")
    mapping_status: Mapped[str] = mapped_column(Text, nullable=False, default="unmapped")
    role_flags: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    native_payload_ref: Mapped[str | None] = mapped_column(Text)
    provenance_ref: Mapped[str] = mapped_column(String(36), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    __table_args__ = (
        UniqueConstraint("revision_id", "identity_key", name="uq_ir_object_identity"),
        Index("ix_ir_object_rev_type", "revision_id", "canonical_type"),
    )


class IREdgeRow(Base):
    __tablename__ = "ir_edge"
    edge_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    revision_id: Mapped[str] = mapped_column(String(36), ForeignKey("revision.id"), nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    src_uid: Mapped[str] = mapped_column(String(36), nullable=False)
    dst_uid: Mapped[str] = mapped_column(String(36), nullable=False)
    native_predicate: Mapped[str] = mapped_column(Text, nullable=False)
    interpretation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    properties: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    provenance_ref: Mapped[str] = mapped_column(String(36), nullable=False)
    weight: Mapped[float | None] = mapped_column(Float)
    __table_args__ = (
        Index("ix_ir_edge_src", "revision_id", "src_uid", "kind"),
        Index("ix_ir_edge_dst", "revision_id", "dst_uid", "kind"),
    )


class ProvRecord(Base):
    __tablename__ = "prov_record"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    revision_id: Mapped[str | None] = mapped_column(String(36))
    subject_uid: Mapped[str | None] = mapped_column(String(36))
    subject_kind: Mapped[str] = mapped_column(Text, nullable=False)
    source_id: Mapped[str | None] = mapped_column(String(36))
    native_locator: Mapped[str | None] = mapped_column(Text)
    operation_id: Mapped[str | None] = mapped_column(String(36))
    agent: Mapped[str] = mapped_column(Text, nullable=False, default="uoee")
    actor: Mapped[str] = mapped_column(Text, nullable=False, default="agent")
    ts: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    prev_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    entry_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    seq: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class ProvStatement(Base):
    __tablename__ = "prov_statement"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    prov_id: Mapped[str] = mapped_column(String(36), ForeignKey("prov_record.id"), nullable=False)
    subject: Mapped[str] = mapped_column(Text, nullable=False)
    predicate: Mapped[str] = mapped_column(Text, nullable=False)
    object: Mapped[str] = mapped_column(Text, nullable=False)
    graph: Mapped[str | None] = mapped_column(Text)
    native_locator: Mapped[str | None] = mapped_column(Text)


class OperationRow(Base):
    __tablename__ = "operation"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str] = mapped_column(Text, nullable=False)
    params: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    input_revisions: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    params_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    result: Mapped[dict | None] = mapped_column(JSON)
    diagnostics: Mapped[list | None] = mapped_column(JSON)
    preview_hash: Mapped[str | None] = mapped_column(String(64))
    applied_hash: Mapped[str | None] = mapped_column(String(64))
    reversible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    applied_at: Mapped[datetime | None] = mapped_column()
    actor: Mapped[str | None] = mapped_column(Text)


class ChangesetRow(Base):
    __tablename__ = "changeset"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    operation_id: Mapped[str] = mapped_column(String(36), nullable=False)
    revision_id: Mapped[str | None] = mapped_column(String(36))
    change_type: Mapped[str] = mapped_column(Text, nullable=False)
    target_uid: Mapped[str] = mapped_column(String(36), nullable=False)
    before: Mapped[dict | None] = mapped_column(JSON)
    after: Mapped[dict | None] = mapped_column(JSON)
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class ModuleArtifactRow(Base):
    __tablename__ = "module_artifact"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    revision_id: Mapped[str | None] = mapped_column(String(36))
    source_revision_id: Mapped[str | None] = mapped_column(String(36))
    manifest: Mapped[dict] = mapped_column(JSON, nullable=False)
    deps: Mapped[dict] = mapped_column(JSON, nullable=False)
    extraction_rules: Mapped[dict] = mapped_column(JSON, nullable=False)
    guarantee_level: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    checks: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)


class MappingRow(Base):
    __tablename__ = "mapping"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    src_uid: Mapped[str] = mapped_column(String(36), nullable=False)
    dst_uid: Mapped[str] = mapped_column(String(36), nullable=False)
    mapping_type: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[float | None] = mapped_column(Numeric(4, 3))
    evidence: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    counter_evidence: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    algorithm: Mapped[str | None] = mapped_column(Text)
    human_decision: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)


class ValidationRunRow(Base):
    __tablename__ = "validation_run"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    revision_id: Mapped[str] = mapped_column(String(36), nullable=False)
    level: Mapped[str] = mapped_column(Text, nullable=False)
    mechanism: Mapped[str] = mapped_column(Text, nullable=False)
    engine: Mapped[str] = mapped_column(Text, nullable=False)
    profile: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    report: Mapped[dict] = mapped_column(JSON, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column()
    finished_at: Mapped[datetime | None] = mapped_column()


class TestCaseRow(Base):
    __tablename__ = "test_case"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    input: Mapped[dict] = mapped_column(JSON, nullable=False)
    expected: Mapped[dict] = mapped_column(JSON, nullable=False)
    actual: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str | None] = mapped_column(Text)
    diagnostics: Mapped[list | None] = mapped_column(JSON)
    revision_id: Mapped[str | None] = mapped_column(String(36))
    executed_at: Mapped[datetime | None] = mapped_column()


class ControlQueryRow(Base):
    __tablename__ = "control_query"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    label: Mapped[str] = mapped_column(Text, nullable=False)
    language: Mapped[str] = mapped_column(Text, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    expected_bindings: Mapped[dict | None] = mapped_column(JSON)


class AITaskRow(Base):
    __tablename__ = "ai_task"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    goal: Mapped[str | None] = mapped_column(Text)
    context: Mapped[dict | None] = mapped_column(JSON)
    input_objects: Mapped[list | None] = mapped_column(JSON)
    sources: Mapped[list | None] = mapped_column(JSON)
    model_id: Mapped[str | None] = mapped_column(Text)
    model_version: Mapped[str | None] = mapped_column(Text)
    algorithm: Mapped[str | None] = mapped_column(Text)
    result: Mapped[dict | None] = mapped_column(JSON)
    confidence: Mapped[float | None] = mapped_column(Numeric(4, 3))
    evidence: Mapped[list | None] = mapped_column(JSON)
    checks: Mapped[list | None] = mapped_column(JSON)
    cost_usd: Mapped[float | None] = mapped_column(Numeric(10, 4))
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    changes: Mapped[list | None] = mapped_column(JSON)
    approval_status: Mapped[str] = mapped_column(Text, nullable=False, default="pending")


class JobRow(Base):
    __tablename__ = "job"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    workspace_id: Mapped[str | None] = mapped_column(String(36))
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str] = mapped_column(Text, nullable=False)
    progress: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    counters: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    params: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    steps: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    error: Mapped[str | None] = mapped_column(Text)
    diagnostics: Mapped[list | None] = mapped_column(JSON)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    result_ref: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column()


class AiLedgerRow(Base):
    __tablename__ = "ai_ledger"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    operation_id: Mapped[str | None] = mapped_column(String(36))
    function: Mapped[str] = mapped_column(Text, nullable=False)
    request: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    response: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    model: Mapped[str] = mapped_column(Text, nullable=False, default="uoee-heuristic-v1")
    confidence: Mapped[float | None] = mapped_column(Float)
    approval_state: Mapped[str] = mapped_column(Text, nullable=False, default="auto")
    approved_by: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)


class AuditLogRow(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor: Mapped[str | None] = mapped_column(Text)
    action: Mapped[str | None] = mapped_column(Text)
    target: Mapped[str | None] = mapped_column(Text)
    ts: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)
    payload: Mapped[dict | None] = mapped_column(JSON)


class IdempotencyRow(Base):
    __tablename__ = "idempotency"
    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    params_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    response: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(nullable=False, default=utcnow)

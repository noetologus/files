"""Adapter SDK: 12 методов, точные сигнатуры (§4)."""
from __future__ import annotations

import base64

from typing import Any, Iterator, Protocol, Sequence

from pydantic import BaseModel, ConfigDict, Field


class SourceRef(BaseModel):
    """Ссылка на исходный файл (L0)."""

    uri: str
    filename: str
    mime: str | None = None
    size: int
    sha256: str
    declared_profile: str | None = None


class Diagnostic(BaseModel):
    """Диагностика адаптера (русское сообщение обязательно)."""

    code: str
    severity: str
    message_ru: str
    element_refs: list[str] = Field(default_factory=list)
    help_id: str | None = None


class DetectResult(BaseModel):
    """Результат определения формата."""

    format_id: str
    format_version: str | None = None
    confidence: float
    model_kind: str
    evidence: list[str] = Field(default_factory=list)


class InspectResult(BaseModel):
    """Результат осмотра источника."""

    files: int
    namespaces: list[str] = Field(default_factory=list)
    estimated_elements: int | None = None
    dependencies: list[str] = Field(default_factory=list)
    warnings: list[Diagnostic] = Field(default_factory=list)


class UnknownConstruct(BaseModel):
    """Неизвестная конструкция: сохраняется без потерь + WARNING."""

    model_config = ConfigDict(populate_by_name=True)

    construct_name: str = Field(alias="construct")
    native_id: str
    payload_ref: str | None = None
    severity: str = "warning"


class ParseResult(BaseModel):
    """Результат разбора в native-модель."""

    native_model_ref: str
    elements_count: int
    statements_count: int
    unknown_constructs: list[UnknownConstruct] = Field(default_factory=list)
    lossy_constructs: list[UnknownConstruct] = Field(default_factory=list)


class ParseOptions(BaseModel):
    """Опции разбора."""

    strict: bool = False
    max_elements: int | None = None
    preserve_payloads: bool = True
    profile: str | None = None


class CapabilityReport(BaseModel):
    """Честный отчёт о возможностях адаптера."""

    adapter_id: str
    adapter_version: str
    formats: list[str]
    standard_versions: list[str]
    supported_constructs: list[str]
    partial_constructs: list[str]
    unsupported_constructs: list[str]
    semantic_completeness: float
    reverse_export: str
    reasoning_profile: str | None
    fixture_set_sha256: str
    compatibility: str


class DependencyDecl(BaseModel):
    """Объявление внешней зависимости."""

    target_iri: str
    version: str | None = None
    resolution: str = "unresolved"
    sha256: str | None = None
    license: str | None = None
    locator: str | None = None


class LossItem(BaseModel):
    """Одна потеря семантики."""

    category: str
    detail: str
    criticality: str
    element_refs: list[str] = Field(default_factory=list)


class LossReport(BaseModel):
    """Отчёт о потерях: 9 разделов, критичность, ссылки."""

    adapter_id: str
    native_ref: str
    ir_revision: str | None = None
    lossless: bool
    items: list[LossItem] = Field(default_factory=list)
    summary: dict[str, Any] = Field(default_factory=dict)
    unknown_constructs: list[UnknownConstruct] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class ExportArtifact(BaseModel):
    """Артефакт экспорта; бинарные форматы (ZIP, XLSX) отдаются через `content_b64`."""

    format_id: str
    filename: str
    content: str = ""
    sha256: str
    media_type: str = "text/plain"
    roundtrip_isomorphic: bool | None = None
    digest: str | None = None
    content_b64: str | None = None

    @property
    def binary(self) -> bool:
        """Артефакт бинарный: содержимое передаётся в base64."""
        return self.content_b64 is not None

    def payload_bytes(self) -> bytes:
        """Байты артефакта независимо от способа передачи."""
        if self.content_b64 is not None:
            return base64.b64decode(self.content_b64)
        return self.content.encode("utf-8")


class ValidationRunModel(BaseModel):
    """Результат валидации native-модели."""

    engine: str
    profile: str | None = None
    status: str
    findings: list[Diagnostic] = Field(default_factory=list)
    covered_constructs: list[str] = Field(default_factory=list)
    not_covered: list[str] = Field(default_factory=list)


class Statement(BaseModel):
    """RDF-утверждение (lossless)."""

    s: str
    p: str
    o: str
    o_kind: str = "iri"
    datatype: str | None = None
    lang: str | None = None
    graph: str | None = None


class ParserAdapter(Protocol):
    """Контракт адаптера: 12 методов, генератор для IR."""

    id: str
    version: str

    def detect_format(self, src: SourceRef) -> DetectResult: ...

    def inspect_source(self, src: SourceRef) -> InspectResult: ...

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]: ...

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult: ...

    def validate_native(self, native_ref: str) -> ValidationRunModel: ...

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[Any]: ...

    def extract_dependencies(self, native_ref: str) -> list[DependencyDecl]: ...

    def iter_statements(self, native_ref: str) -> Iterator[Statement]: ...

    def diagnostics(self) -> list[Diagnostic]: ...

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact: ...

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport: ...

    def capability_report(self) -> CapabilityReport: ...


ADAPTER_METHODS: tuple[str, ...] = (
    "detect_format",
    "inspect_source",
    "extract_metadata",
    "parse_native",
    "validate_native",
    "project_to_ir",
    "extract_dependencies",
    "iter_statements",
    "diagnostics",
    "export_native",
    "loss_report",
    "capability_report",
)


def check_adapter_contract(adapter: Any) -> list[str]:
    """Проверяет наличие всех 12 методов и статических атрибутов."""
    problems: list[str] = []
    for name in ("id", "version"):
        if not isinstance(getattr(adapter, name, None), str):
            problems.append(f"адаптер не объявляет {name}")
    for name in ADAPTER_METHODS:
        if not callable(getattr(adapter, name, None)):
            problems.append(f"адаптер не реализует метод {name}")
    return problems

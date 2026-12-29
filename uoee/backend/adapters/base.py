"""Общая база адаптеров: контекст, возможности, диагностика, помощники."""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Iterable, Sequence

from backend.archive.store import ObjectStore
from backend.core.config import SETTINGS, Settings
from backend.ir.models import IRDocument
from backend.native.store import NativeStore
from backend.ports.adapter import CapabilityReport, Diagnostic, SourceRef


EXPORT_FORMATS: tuple[str, ...] = (
    "rdf.turtle", "rdf.ntriples", "rdf.nquads", "rdf.trig", "rdf.jsonld", "rdf.xml",
    "owl.rdfxml", "owl.functional", "dtdl.v3", "jsonschema.2020-12", "csv.tabular",
    "xlsx.tabular", "uoee.custom", "zip", "cim.iec61970", "integract.v9",
)


@dataclass
class AdapterContext:
    """Зависимости адаптера: L0, L1 и загрузчик IR (порт, без импорта сервисов)."""

    archive: ObjectStore
    native: NativeStore
    ir_loader: Callable[[str], IRDocument] | None = None
    settings: Settings = SETTINGS


@dataclass
class AdapterSpec:
    """Статическая декларация возможностей адаптера."""

    id: str
    version: str
    formats: Sequence[str]
    standard_versions: Sequence[str]
    supported: Sequence[str]
    partial: Sequence[str] = ()
    unsupported: Sequence[str] = ()
    completeness: float = 1.0
    reverse_export: str = "full"
    reasoning_profile: str | None = None
    compatibility: str = "uoee.ir/1.0"


class BaseAdapter:
    """Базовая реализация: чтение источника, диагностика, capability_report."""

    spec: AdapterSpec = AdapterSpec(id="base", version="0.0", formats=(), standard_versions=(),
                                    supported=(), completeness=0.0, reverse_export="none")

    def __init__(self, ctx: AdapterContext) -> None:
        self.ctx = ctx
        self._diagnostics: list[Diagnostic] = []

    @property
    def id(self) -> str:
        """Идентификатор адаптера."""
        return self.spec.id

    @property
    def version(self) -> str:
        """Версия адаптера."""
        return self.spec.version

    def read_source(self, src: SourceRef) -> bytes:
        """Читает исходник из L0 с проверкой sha256."""
        return self.ctx.archive.read_bytes(src.sha256)

    def text(self, src: SourceRef) -> str:
        """Читает исходник как UTF-8 (с BOM-снятием)."""
        return self.read_source(src).decode("utf-8-sig", errors="replace")

    def add_diagnostic(self, code: str, severity: str, message_ru: str, *,
                       element_refs: Iterable[str] = (), help_id: str | None = None) -> None:
        """Добавляет диагностику адаптера."""
        self._diagnostics.append(
            Diagnostic(code=code, severity=severity, message_ru=message_ru,
                       element_refs=list(element_refs), help_id=help_id)
        )

    def diagnostics(self) -> list[Diagnostic]:
        """Накопленные диагностики."""
        return list(self._diagnostics)

    def reset_diagnostics(self) -> None:
        """Очищает накопленные диагностики."""
        self._diagnostics.clear()

    def capability_report(self) -> CapabilityReport:
        """Статический отчёт о возможностях (проверяется контрактным тестом)."""
        spec = self.spec
        return CapabilityReport(
            adapter_id=spec.id,
            adapter_version=spec.version,
            formats=list(spec.formats),
            standard_versions=list(spec.standard_versions),
            supported_constructs=list(spec.supported),
            partial_constructs=list(spec.partial),
            unsupported_constructs=list(spec.unsupported),
            semantic_completeness=spec.completeness,
            reverse_export=spec.reverse_export,
            reasoning_profile=spec.reasoning_profile,
            fixture_set_sha256=fixture_manifest_digest(),
            compatibility=spec.compatibility,
        )

    def ir_document(self, ir_revision: str) -> IRDocument:
        """Загружает IR-ревизию через порт (для экспорта)."""
        if self.ctx.ir_loader is None:
            from backend.core.errors import err

            raise err("UOEE-E5001", detail="загрузчик IR не подключён к адаптеру")
        return self.ctx.ir_loader(ir_revision)


def fixture_manifest_digest() -> str:
    """Дайджест манифеста фикстур (или пустая строка, если манифеста нет)."""
    path = SETTINGS.contracts_dir / "fixtures-manifest.yaml"
    if not path.exists():
        return ""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def local_name(iri: str) -> str:
    """Локальное имя IRI (после # или последнего /)."""
    if "#" in iri:
        return iri.rsplit("#", 1)[1]
    return iri.rstrip("/").rsplit("/", 1)[-1]


def native_payload_ref_for(iri: str) -> str:
    """Указатель `obj://` на элемент native-полезной нагрузки (контракт `ObjRef`).

    Схема IR допускает только `^obj://[A-Za-z0-9._/-]+$`, поэтому IRI приводится к
    слаг-форме, а суффикс хеша сохраняет уникальность разных IRI.
    """
    slug = re.sub(r"[^A-Za-z0-9._/-]+", "/", iri).strip("/")[:120]
    digest = hashlib.sha256(iri.encode("utf-8")).hexdigest()[:12]
    return f"obj://native/{slug}-{digest}" if slug else f"obj://native/{digest}"


def namespace_of(iri: str) -> str:
    """Пространство имён IRI (включая разделитель)."""
    if "#" in iri:
        return iri.rsplit("#", 1)[0] + "#"
    if "/" in iri:
        return iri.rsplit("/", 1)[0] + "/"
    return ""


def guess_kind_by_name(name: str) -> str:
    """Честная эвристика рода модели по имени файла (не по содержимому)."""
    low = name.lower()
    if any(token in low for token in ("owl", "ontology", "онтолог")):
        return "ontology"
    if any(token in low for token in ("schema", "схем")):
        return "schema"
    if any(token in low for token in ("vocab", "словар")):
        return "vocabulary"
    if any(token in low for token in ("dtdl", "cim", "model")):
        return "information_model"
    if low.endswith((".csv", ".xlsx")):
        return "information_model"
    if low.endswith((".html", ".htm")):
        return "corpus"
    return "document"

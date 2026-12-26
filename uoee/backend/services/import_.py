"""Импорт §7: 13 шагов, честные счётчики, идемпотентность, provenance."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.base import AdapterContext
from backend.adapters.registry import AdapterRegistry
from backend.core.errors import UoeeError, err
from backend.core.identity import uuid7
from backend.workers.guards import guard_source
from backend.workers.limits import limits
from backend.workers.runner import run_isolated
from backend.db.models import Model, Revision, Source
from backend.ir.builder import IRBuilder
from backend.ir.models import IRDocument
from backend.ir.validate import validate_imported_document
from backend.ports.adapter import ParseOptions, SourceRef
from backend.services.operations import ApplyOutcome, OperationService, PreviewOutcome
from backend.services.provenance import ProvenanceService
from backend.services.revisions import RevisionStore


@dataclass
class ImportOptions:
    """Опции импорта (шаг 1..13)."""

    profile: str | None = None
    resolve_deps: bool = False
    extract_all: bool = True
    premap: bool = False
    keep_originals: bool = True
    expand_zip: bool = True
    actor: str = "agent"


@dataclass
class ImportResult:
    """Результат импорта: идентификаторы, счётчики, диагностика."""

    model_id: str
    revision_id: str
    source_id: str
    operation_id: str
    format_id: str
    adapter_id: str
    model_kind: str
    counters: dict[str, Any] = field(default_factory=dict)
    diagnostics: list[dict[str, Any]] = field(default_factory=list)
    loss_report: dict[str, Any] | None = None
    capability: dict[str, Any] | None = None
    dangling: list[dict[str, Any]] = field(default_factory=list)
    duplicates: list[str] = field(default_factory=list)
    children: list[str] = field(default_factory=list)
    reused: bool = False
    elapsed_s: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        """Сериализация для API."""
        return {
            "model_id": self.model_id,
            "revision_id": self.revision_id,
            "source_id": self.source_id,
            "operation_id": self.operation_id,
            "format_id": self.format_id,
            "adapter_id": self.adapter_id,
            "model_kind": self.model_kind,
            "counters": self.counters,
            "diagnostics": self.diagnostics,
            "loss_report": self.loss_report,
            "capability": self.capability,
            "dangling": self.dangling[:50],
            "duplicates": self.duplicates[:50],
            "children": self.children,
            "reused": self.reused,
            "elapsed_s": round(self.elapsed_s, 3),
        }


class ImportService:
    """Пайплайн импорта: источник → native → IR → ревизия → каталог."""

    def __init__(self, session: Session, ctx: AdapterContext | None = None,
                 registry: AdapterRegistry | None = None,
                 progress: Callable[[dict[str, Any]], None] | None = None) -> None:
        self.session = session
        self.ctx = ctx or AdapterContext(archive=_default_archive(), native=_default_native(),
                                         ir_loader=self.load_ir)
        self.registry = registry or AdapterRegistry(self.ctx)
        self.ctx.ir_loader = self.load_ir
        self.revisions = RevisionStore(session)
        self.operations = OperationService(session)
        self.provenance = ProvenanceService(session)
        self.progress = progress or (lambda _counters: None)

    def load_ir(self, revision_id: str) -> IRDocument:
        """Загрузчик IR для адаптеров (порт)."""
        return self.revisions.load(revision_id)

    def import_bytes(self, data: bytes, filename: str, *, workspace_id: str | None = None,
                     options: ImportOptions | None = None, uri: str | None = None) -> ImportResult:
        """Импорт из памяти: шаги 1–13 §7."""
        started = time.monotonic()
        options = options or ImportOptions()
        guard_source(data, filename)
        sha256, size = self.ctx.archive.put_bytes(data)
        src = SourceRef(uri=uri or f"file:///{filename}", filename=filename, mime=None, size=size,
                        sha256=sha256, declared_profile=options.profile)
        candidate = self.registry.resolve(src, options.profile)
        adapter = candidate.adapter
        counters: dict[str, Any] = {"received": 1, "bytes": size, "format_id": candidate.detect.format_id,
                                    "adapter_id": adapter.id}
        self.progress(counters)
        inspect = adapter.inspect_source(src)
        counters["namespaces"] = len(inspect.namespaces)
        counters["estimated_elements"] = inspect.estimated_elements or 0
        existing = self._existing_source(workspace_id, sha256, options.profile or candidate.detect.format_id)
        operation = self.operations.create(kind="import", params={"filename": filename, "profile": options.profile},
                                           input_revisions=[], workspace_id=workspace_id,
                                           actor=options.actor)
        self.operations.preview(operation.id, lambda _row: PreviewOutcome(
            result={"format_id": candidate.detect.format_id, "model_kind": candidate.detect.model_kind,
                    "estimated_elements": inspect.estimated_elements,
                    "namespaces": inspect.namespaces[:50], "dependencies": inspect.dependencies},
            diagnostics=[w.model_dump() for w in inspect.warnings],
            loss_report={"lossless": True, "items": [], "summary": {"stage": "preview"}},
        ))
        preview_hash = operation.preview_hash
        state: dict[str, Any] = {"revision_id": None, "model_id": None, "source_id": None}

        def apply_fn(row: Any, preview: PreviewOutcome) -> ApplyOutcome:
            return self._apply_import(row, preview, src=src, adapter=adapter, candidate=candidate,
                                      existing=existing, workspace_id=workspace_id, options=options,
                                      counters=counters, state=state)

        applied = self.operations.apply(operation.id, preview_hash, apply_fn)
        revision_id = str(applied["result"]["revision_id"])
        document = state.get("document") or self.revisions.load(revision_id)
        findings = validate_imported_document(document)
        revision_row = self.revisions.get(revision_id)
        native_ref = revision_row.native_ref if revision_row and revision_row.native_ref else ""
        if not native_ref or not self.ctx.native.exists(native_ref):
            native_ref = _native_ref(candidate, sha256)
        loss = adapter.loss_report(native_ref, revision_id)
        capability = adapter.capability_report().model_dump()
        counters.update({"elements": len(document.objects), "edges": len(document.edges),
                         "statements": sum(1 for o in document.objects if o.canonical_type == "Statement"),
                         "dangling": len(state.get("dangling", [])), "findings": len(findings)})
        self.progress(counters)
        return ImportResult(
            model_id=str(state["model_id"]), revision_id=revision_id, source_id=str(state["source_id"]),
            operation_id=operation.id, format_id=candidate.detect.format_id, adapter_id=adapter.id,
            model_kind=candidate.detect.model_kind, counters=counters,
            diagnostics=[d.model_dump() for d in adapter.diagnostics()] + findings,
            loss_report=loss.model_dump(), capability=capability,
            dangling=list(state.get("dangling", [])), duplicates=list(state.get("duplicates", [])),
            children=list(state.get("children", [])),
            reused=bool(state.get("reused", False)), elapsed_s=time.monotonic() - started,
        )

    def _existing_source(self, workspace_id: str | None, sha256: str, profile: str) -> Source | None:
        return self.session.execute(
            select(Source).where(Source.workspace_id == workspace_id, Source.sha256 == sha256,
                                 Source.import_profile == profile)
        ).scalar_one_or_none()

    def _parse(self, src: SourceRef, adapter: Any, options: ImportOptions,
               counters: dict[str, Any]) -> Any:
        """Разбор источника в изолированном процессе с лимитами §15.3."""
        lim = limits()
        if src.size > lim.max_file_bytes:
            raise err("UOEE-E1005", size=src.size, limit=lim.max_file_bytes)
        parse_options = ParseOptions(profile=options.profile)
        try:
            outcome = run_isolated(lambda: adapter.parse_native(src, parse_options), step="parse", lim=lim)
        except UoeeError as error:
            if error.code != "UOEE-E5001":
                raise
            return adapter.parse_native(src, parse_options)
        return outcome

    def _apply_import(self, row: Any, preview: PreviewOutcome, *, src: SourceRef, adapter: Any,
                      candidate: Any, existing: Source | None, workspace_id: str | None,
                      options: ImportOptions, counters: dict[str, Any],
                      state: dict[str, Any]) -> ApplyOutcome:
        orphan_model: str | None = None
        if existing is not None:
            reused = self._reuse_existing(existing, src, counters, state)
            if reused is not None:
                return reused
            orphan_model = self._orphan_model_id(existing)
        parse = self._parse(src, adapter, options, counters)
        counters["parsed_elements"] = parse.elements_count
        counters["unknown_constructs"] = len(parse.unknown_constructs)
        for item in parse.lossy_constructs:
            adapter.add_diagnostic("UOEE-E1007", "warning",
                                   f"Конструкция {item.construct_name} не перенесена в IR "
                                   f"(троек: {item.payload_ref or 0}).",
                                   element_refs=[item.construct_name], help_id="help.formats.unknown")
        self.progress(counters)
        model_id = orphan_model or uuid7()
        revision_id = uuid7()
        source_id = existing.id if existing is not None else uuid7()
        def prov_for(locator: str | None) -> str:
            return uuid7()

        builder = IRBuilder(source_model_id=model_id, source_revision_id=revision_id,
                            profile=_profile_for(adapter, candidate),
                            prov_ref_factory=prov_for)
        for item in adapter.project_to_ir(parse.native_model_ref, builder.profile):
            if hasattr(item, "canonical_type"):
                builder.add(item)
            else:
                builder.add_edge(item)
        result = builder.build(revision_id)
        document = result.document
        if existing is None:
            self.session.add(Source(id=source_id, workspace_id=workspace_id, filename=src.filename, mime=src.mime,
                                    size=src.size, sha256=src.sha256, uri=src.uri, license=None,
                                    source_version=None,
                                    import_profile=options.profile or candidate.detect.format_id,
                                    adapter_id=adapter.id, adapter_version=adapter.version,
                                    object_key=self.ctx.archive.key_for(src.sha256)))
            self.session.flush()
        if orphan_model is None:
            self.session.add(Model(id=model_id, workspace_id=workspace_id, source_id=source_id,
                                   profile=_profile_for(adapter, candidate),
                                   model_kind=candidate.detect.model_kind,
                                   namespace_iri=_namespace_of(document),
                                   label=src.filename, elements_count=len(document.objects),
                                   relations_count=len(document.edges)))
        self.session.flush()
        self.provenance.record_batch([{
            "id": obj.provenance_ref, "revision_id": revision_id, "subject_uid": obj.internal_uid,
            "subject_kind": obj.canonical_type, "source_id": source_id,
            "native_locator": builder.locators.get(obj.internal_uid) or obj.native_id,
            "operation_id": row.id, "agent": adapter.id, "actor": options.actor,
        } for obj in document.objects])
        self.revisions.create(model_id=model_id, objects=document.objects, edges=document.edges,
                              native_ref=parse.native_model_ref, operation_id=row.id,
                              actor=options.actor, revision_id=revision_id,
                              content_hash=document.content_hash)
        state.update({"model_id": model_id, "revision_id": revision_id, "source_id": source_id,
                      "dangling": result.dangling, "duplicates": result.duplicates,
                      "document": document})
        changes = [{"change_type": "add", "target_uid": obj.internal_uid, "before": None,
                    "after": {"canonical_type": obj.canonical_type, "native_id": obj.native_id},
                    "ordinal": index} for index, obj in enumerate(document.objects[:500], start=1)]
        return ApplyOutcome(result={"revision_id": revision_id, "model_id": model_id,
                                    "elements": len(document.objects), "edges": len(document.edges)},
                            revision_id=revision_id, changes=changes,
                            diagnostics=[d.model_dump() for d in adapter.diagnostics()])

    def _orphan_model_id(self, existing: Source) -> str | None:
        """Модель источника без актуальной ревизии: переиспользуем её идентификатор."""
        model = self.session.execute(
            select(Model).where(Model.source_id == existing.id).order_by(Model.created_at)
        ).scalars().first()
        return model.id if model is not None else None

    def _reuse_existing(self, existing: Source, src: SourceRef, counters: dict[str, Any],
                        state: dict[str, Any]) -> ApplyOutcome | None:
        """Переиспользует корневую ревизию импорта; None — если ревизия удалена или её нет.

        Голова ветки может быть результатом правки или отката; повторный импорт того же
        файла обязан возвращать исходную версию разбора, а не чужую правку.
        """
        model = self.session.execute(
            select(Model).where(Model.source_id == existing.id).order_by(Model.created_at)
        ).scalars().first()
        revision = self.session.execute(
            select(Revision).where(Revision.model_id == model.id, Revision.branch == "main")
            .order_by(Revision.rev_no)
        ).scalars().first() if model else None
        if model is None or revision is None:
            counters["reused"] = False
            return None
        counters["reused"] = True
        state.update({"model_id": model.id, "revision_id": revision.id, "source_id": existing.id,
                      "reused": True})
        return ApplyOutcome(result={"revision_id": revision.id, "model_id": model.id, "reused": True},
                            revision_id=revision.id, changes=[])


def _default_archive() -> Any:
    from backend.archive.store import ObjectStore

    return ObjectStore()


def _default_native() -> Any:
    from backend.native.store import NativeStore

    return NativeStore()


def _native_ref(candidate: Any, sha256: str) -> str:
    return f"{candidate.adapter.id}-{sha256[:16]}"


def _profile_for(adapter: Any, candidate: Any) -> str:
    mapping = {
        "rdf": "owl2.dl", "owl-functional": "owl2.dl", "dtdl": "dtdl.v3",
        "jsonschema": "jsonschema.2020-12", "custom": "uoee.custom", "csv": "csv.tabular",
        "xlsx": "xlsx.tabular", "zip": "uoee.custom", "cim": "cim.iec61970",
        "integract": "integract.v9",
    }
    return mapping.get(adapter.id, "uoee.custom")


def _namespace_of(document: IRDocument) -> str | None:
    for obj in document.objects:
        if obj.canonical_type in ("Model", "Namespace"):
            return obj.native_id
    return None

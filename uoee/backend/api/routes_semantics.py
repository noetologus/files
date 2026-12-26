"""Извлечение, валидация, сопоставление, композиция, diff, ИИ, экспорт."""
from __future__ import annotations

import base64

from typing import Any

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from backend.api import deps
from backend.core.errors import err
from backend.core.identity import uuid7
from backend.db.models import MappingRow, Model, Revision
from backend.services.composition import MODES, CompositionService
from backend.services.diff import DiffService
from backend.services.extraction import BOUNDARY_POLICIES, CLOSURE_PRESETS, SEED_PREDICATES, ExtractionRequest
from backend.services.matching import MatchingService

router = APIRouter(prefix="/api/v1", tags=["semantics"])


class SeedModel(BaseModel):
    """Предикат выделения."""

    predicate: str = Field(description=f"Один из: {', '.join(SEED_PREDICATES)}")
    params: dict[str, Any] = Field(default_factory=dict)


class ExtractionModel(BaseModel):
    """Запрос извлечения."""

    revision_id: str
    seeds: list[SeedModel]
    closure_ops: list[str] = Field(default_factory=list)
    closure_preset: str | None = None
    guarantee: str = "G1"
    boundary_policy: str = "reference"
    depth: int = 1
    relation_kinds: list[str] = Field(default_factory=list)
    custom: dict[str, Any] = Field(default_factory=dict)
    control_queries: list[dict[str, Any]] = Field(default_factory=list)


class ValidationModel(BaseModel):
    """Запрос валидации."""

    revision_id: str
    level: str = "L3"
    mechanisms: list[str] = Field(default_factory=list)
    queries: list[dict[str, Any]] = Field(default_factory=list)


class MatchingModel(BaseModel):
    """Запрос сопоставления."""

    source_revision_id: str
    target_revision_id: str
    threshold: float = 0.8
    ai_suggestions: list[dict[str, Any]] = Field(default_factory=list)


class CompositionModel(BaseModel):
    """Запрос композиции."""

    revision_ids: list[str]
    mode: str = "union"
    priority: list[int] = Field(default_factory=list)
    sandbox: bool = False


class DiffModel(BaseModel):
    """Запрос diff."""

    source_revision_id: str
    target_revision_id: str


class AiModel(BaseModel):
    """Запрос ИИ-функции."""

    function: str
    revision_id: str
    payload: dict[str, Any] = Field(default_factory=dict)


class AiPipelineModel(BaseModel):
    """Конвейер ИИ-функций."""

    revision_id: str
    steps: list[dict[str, Any]]


@router.get("/extraction/options")
def extraction_options() -> Any:
    """Справочник: предикаты, замыкания, пресеты, политики, гарантии."""
    return {"seeds": list(SEED_PREDICATES), "closures": list(CLOSURE_PRESETS), "presets": CLOSURE_PRESETS,
            "boundary_policies": list(BOUNDARY_POLICIES), "guarantees": ["G0", "G1", "G2", "G3"]}


@router.post("/extraction/preview")
def extraction_preview(body: ExtractionModel) -> Any:
    """Фаза 1: модуль, гарантия, потери, impact — без мутации."""
    with deps.session() as db:
        svc = deps.services(db)["extraction"]
        request = ExtractionRequest(seeds=[seed.model_dump() for seed in body.seeds],
                                    closure_ops=body.closure_ops, closure_preset=body.closure_preset,
                                    guarantee=body.guarantee, boundary_policy=body.boundary_policy,
                                    depth=body.depth, relation_kinds=body.relation_kinds,
                                    custom=body.custom)
        preview = svc.preview(body.revision_id, request, control_queries=body.control_queries)
        payload = preview.to_dict()
        payload["extraction_rules"] = preview.extraction_rules
        return payload


@router.post("/extraction/apply")
def extraction_apply(body: ExtractionModel) -> Any:
    """Фаза 2: создаёт ревизию модуля и Module Artifact."""
    with deps.session() as db:
        svc = deps.services(db)
        request = ExtractionRequest(seeds=[seed.model_dump() for seed in body.seeds],
                                    closure_ops=body.closure_ops, closure_preset=body.closure_preset,
                                    guarantee=body.guarantee, boundary_policy=body.boundary_policy,
                                    depth=body.depth, relation_kinds=body.relation_kinds,
                                    custom=body.custom)
        preview = svc["extraction"].preview(body.revision_id, request,
                                           control_queries=body.control_queries)
        if preview.blocking:
            return JSONResponse(status_code=409, content={
                "code": "UOEE-E3006", "message_ru": "Извлечение заблокировано неразрешёнными зависимостями.",
                "diagnostics": preview.diagnostics})
        revision = svc["revisions"].get(body.revision_id)
        result = svc["extraction"].apply(preview, source_revision_id=body.revision_id,
                                        model_id=revision.model_id if revision else "")
        result["preview"] = preview.to_dict()
        return result


@router.post("/operations/hide")
def operation_hide(body: dict[str, Any]) -> Any:
    """Скрытие: только представление, ревизия не создаётся."""
    with deps.session() as db:
        return deps.services(db)["extraction"].hide(str(body.get("revision_id")), list(body.get("uids") or []))


@router.post("/operations/filter")
def operation_filter(body: dict[str, Any]) -> Any:
    """Фильтр представления."""
    with deps.session() as db:
        return deps.services(db)["extraction"].filter_view(str(body.get("revision_id")),
                                                           types=body.get("types"), kinds=body.get("kinds"))


@router.post("/operations/remove")
def operation_remove(body: dict[str, Any]) -> Any:
    """Удаление: отменяемая операция ревизии с отчётом о потерях."""
    with deps.session() as db:
        return deps.services(db)["editing"].remove(
            str(body.get("revision_id")), uids=list(body.get("uids") or []),
            branch=str(body.get("branch") or "main"), actor=str(body.get("actor") or "agent"))


@router.post("/operations/deprecate")
def operation_deprecate(body: dict[str, Any]) -> Any:
    """Пометка deprecated."""
    with deps.session() as db:
        svc = deps.services(db)
        outcome = svc["extraction"].deprecate(str(body.get("revision_id")), list(body.get("uids") or []))
        source = svc["revisions"].get(str(body.get("revision_id")))
        revision = svc["revisions"].create(model_id=source.model_id if source else "",
                                           objects=outcome["objects"], edges=outcome["edges"],
                                           parent_revision_id=source.id if source else None)
        return {"revision_id": revision.id, "changes": outcome["changes"]}


@router.post("/operations/replace")
def operation_replace(body: dict[str, Any]) -> Any:
    """Замена элемента с таблицей соответствия."""
    with deps.session() as db:
        svc = deps.services(db)
        outcome = svc["extraction"].replace(str(body.get("revision_id")), str(body.get("old_uid")),
                                            str(body.get("new_uid")))
        source = svc["revisions"].get(str(body.get("revision_id")))
        revision = svc["revisions"].create(model_id=source.model_id if source else "",
                                           objects=outcome["objects"], edges=outcome["edges"],
                                           parent_revision_id=source.id if source else None)
        return {"revision_id": revision.id, "mapping_table": outcome["mapping_table"],
                "changes": outcome["changes"]}


@router.post("/validation/run")
def validation_run(body: ValidationModel) -> Any:
    """Валидация ревизии: 4 механизма и уровни L0–L11."""
    with deps.session() as db:
        svc = deps.services(db)
        revision = svc["revisions"].get(body.revision_id)
        report = svc["validation"].run(body.revision_id, level=body.level,
                                       mechanisms=body.mechanisms or None, queries=body.queries or None,
                                       native_ref=revision.native_ref if revision else None)
        return report.to_dict()


@router.get("/revisions/{revision_id}/profile")
def revision_profile(revision_id: str) -> Any:
    """Профиль онтологии §8.7: структура, семантика, выразительность, качество."""
    with deps.session() as db:
        svc = deps.services(db)
        document = svc["revisions"].require(revision_id)
        payload = svc["profile"].build(revision_id).to_dict()
        payload["semantic_profile"] = document.semantic_profile
        return payload


@router.post("/matching/run")
def matching_run(body: MatchingModel) -> Any:
    """Каскад сопоставления S1–S8: карточки кандидатов сохраняются как Mapping с типом."""
    with deps.session() as db:
        svc = deps.services(db)
        source = svc["revisions"].require(body.source_revision_id)
        target = svc["revisions"].require(body.target_revision_id)
        report = MatchingService().run(source, target, threshold=body.threshold,
                                       ai_suggestions=body.ai_suggestions)
        for candidate, table_row in zip(report["candidates"], report["mapping_table"]):
            row = MappingRow(id=uuid7(), src_uid=candidate["source_uid"], dst_uid=candidate["target_uid"],
                             mapping_type=candidate["mapping_type"], confidence=candidate["score"],
                             evidence=list(candidate["evidence"]),
                             counter_evidence=[conflict.get("details", conflict)
                                               for conflict in candidate["conflicts"]],
                             algorithm=f"каскад {candidate['tier']} ({table_row['tier']})",
                             status="candidate")
            db.add(row)
            candidate["mapping_id"] = row.id
        db.flush()
        return report


@router.post("/matching/decide")
def matching_decide(body: dict[str, Any]) -> Any:
    """Решение по конфликту сопоставления: пишется в Mapping, если это сохранённый кандидат."""
    result = MatchingService().decide(str(body.get("conflict_id")), str(body.get("resolution")),
                                      note=str(body.get("note", "")))
    with deps.session() as db:
        row = db.get(MappingRow, str(body.get("conflict_id")))
        if row is not None:
            row.human_decision = result["resolution"]
            row.status = "resolved"
            result["mapping_id"] = row.id
            db.flush()
    return result


@router.post("/composition/preview")
def composition_preview(body: CompositionModel) -> Any:
    """Композиция: режимы union/intersection/overlay/priority."""
    with deps.session() as db:
        svc = deps.services(db)
        documents = [svc["revisions"].require(revision_id) for revision_id in body.revision_ids]
        if body.sandbox or body.mode == "sandbox":
            return CompositionService().sandbox(documents, "sandbox")
        result = CompositionService().compose(documents, body.mode, priority=body.priority or None)
        return {"mode": result["mode"], "stats": result["stats"], "conflicts": result["conflicts"],
                "mapping_table": result["mapping_table"][:500],
                "sample": [{"native_id": obj.native_id, "type": obj.canonical_type}
                           for obj in result["objects"][:50]]}


@router.post("/composition/apply")
def composition_apply(body: CompositionModel) -> Any:
    """Композиция создаёт отдельную интегрированную версию (§13): исходные модели не меняются."""
    with deps.session() as db:
        svc = deps.services(db)
        documents = [svc["revisions"].require(revision_id) for revision_id in body.revision_ids]
        if not documents:
            raise err("UOEE-E2002", detail="нет ревизий для композиции")
        result = CompositionService().compose(documents, body.mode, priority=body.priority or None)
        operation = svc["operations"].create(
            kind="compose",
            params={"mode": body.mode, "priority": body.priority or []},
            input_revisions=list(body.revision_ids))
        head_revision = db.get(Revision, body.revision_ids[0])
        head_model = db.get(Model, head_revision.model_id) if head_revision else None
        model_id = uuid7()
        db.add(Model(id=model_id, workspace_id=None, source_id=None,
                     profile=(head_model.profile if head_model else None) or "mixed",
                     model_kind="integrated",
                     namespace_iri=None,
                     label=f"Интеграция {len(documents)} моделей",
                     elements_count=len(result["objects"]),
                     relations_count=len(result["edges"])))
        db.flush()
        revision = svc["revisions"].create(
            model_id=model_id, objects=result["objects"], edges=result["edges"],
            parent_revision_id=None, operation_id=operation.id, remap_uids=True,
            content_hash=None)
        operation.state = "APPLIED"
        db.flush()
        return {"revision_id": revision.id, "model_id": model_id, "operation_id": operation.id,
                "mode": result["mode"], "stats": result["stats"],
                "conflicts": result["conflicts"][:200],
                "mapping_table": result["mapping_table"][:500]}


@router.post("/composition/sandbox")
def composition_sandbox(body: CompositionModel) -> Any:
    """Песочница: 10 артефактов и 8 оценок без изменения продакшна."""
    with deps.session() as db:
        svc = deps.services(db)
        documents = [svc["revisions"].require(revision_id) for revision_id in body.revision_ids]
        return CompositionService().sandbox(documents, body.mode if body.mode in MODES else "sandbox")


@router.post("/diff")
def diff(body: DiffModel) -> Any:
    """Семантический diff двух ревизий."""
    with deps.session() as db:
        svc = deps.services(db)
        source = svc["revisions"].require(body.source_revision_id)
        if body.source_revision_id == body.target_revision_id:
            return DiffService().compute(source, source)
        return DiffService().compute(source, svc["revisions"].require(body.target_revision_id))


@router.get("/ai/functions")
def ai_functions() -> Any:
    """Справочник ИИ-функций."""
    from backend.services.ai import FUNCTIONS, MUTATING

    return {"functions": list(FUNCTIONS), "mutating": sorted(MUTATING),
            "model": "uoee-heuristic-v1", "llm_configured": False}


@router.post("/ai/run")
def ai_run(body: AiModel) -> Any:
    """Одна ИИ-функция (журнал + подтверждение для мутирующих)."""
    with deps.session() as db:
        svc = deps.services(db)
        document = svc["revisions"].require(body.revision_id)
        return svc["ai"].run(body.function, body.payload, document).to_dict()


@router.post("/ai/pipeline")
def ai_pipeline(body: AiPipelineModel) -> Any:
    """Конвейер ИИ-функций."""
    with deps.session() as db:
        svc = deps.services(db)
        document = svc["revisions"].require(body.revision_id)
        return svc["ai"].pipeline(body.steps, document)


@router.post("/ai/approve")
def ai_approve(body: dict[str, Any]) -> Any:
    """Подтверждение предложения ИИ."""
    with deps.session() as db:
        return deps.services(db)["ai"].approve(str(body.get("ledger_id")), approved=bool(body.get("approved", True)),
                                               actor=str(body.get("actor", "agent")))


@router.get("/export/formats")
def export_formats() -> Any:
    """Доступные форматы экспорта."""
    from backend.adapters.base import EXPORT_FORMATS

    return {"formats": list(EXPORT_FORMATS)}


@router.get("/export/{revision_id}")
def export(revision_id: str, format_id: str = Query(default="rdf.turtle"),
           download: bool = False) -> Any:
    """Экспорт ревизии с проверкой round-trip."""
    with deps.session() as db:
        result = deps.services(db)["export"].export(revision_id, format_id)
        if download:
            body = (base64.b64decode(result["content_b64"]) if result.get("content_b64")
                    else result["content"])
            return Response(content=body, media_type=result["media_type"],
                            headers={"Content-Disposition": f'attachment; filename="{result["filename"]}"',
                                     "X-Lossless": "true" if result["loss_report"]["lossless"] else "false",
                                     "X-Checksum-Sha256": result["sha256"]})
        return result

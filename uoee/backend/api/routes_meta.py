"""Операции, задания (SSE), каталог, настройки, аудит, здоровье."""
from __future__ import annotations

import json
import time
from typing import Any, Iterator

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from backend.api import deps
from backend.core.config import SETTINGS, product_version
from backend.core.errors import err
from backend.db.models import AuditLogRow, ControlQueryRow, ModuleArtifactRow
from backend.ports import deferred

router = APIRouter(prefix="/api/v1", tags=["meta"])


@router.get("/capabilities")
def deferred_capabilities() -> Any:
    """Реестр возможностей вне P0 §1.4: порт, секция ТЗ и причина отложения."""
    return deferred.catalog()


@router.get("/capabilities/{capability_id}")
def deferred_capability(capability_id: str) -> Any:
    """Паспорт отложенной возможности; вызов самой возможности даёт UOEE-E9010."""
    return deferred.by_id(capability_id).describe()


@router.get("/operations")
def list_operations(workspace_id: str | None = None, limit: int = Query(default=50, le=200)) -> Any:
    """Журнал операций."""
    with deps.session() as db:
        return {"operations": deps.services(db)["operations"].list(workspace_id, limit)}


@router.get("/operations/{operation_id}")
def get_operation(operation_id: str) -> Any:
    """Операция с изменениями."""
    with deps.session() as db:
        svc = deps.services(db)["operations"]
        row = svc.get(operation_id)
        changes = [{"change_type": c.change_type, "target_uid": c.target_uid, "ordinal": c.ordinal,
                    "before": c.before, "after": c.after} for c in svc.changes(operation_id)]
        return {"operation": svc.to_dict(row), "changes": changes}


@router.post("/operations/{operation_id}/undo")
def undo_operation(operation_id: str, actor: str = Query(default="agent")) -> Any:
    """Откат операции: создаёт ревизию с состоянием до правки, историю не удаляет."""
    with deps.session() as db:
        return deps.services(db)["editing"].undo(operation_id, actor=actor)


@router.post("/operations/{operation_id}/cancel")
def cancel_operation(operation_id: str) -> Any:
    """Отмена операции до применения."""
    with deps.session() as db:
        return deps.services(db)["operations"].cancel(operation_id)


@router.get("/jobs")
def list_jobs(workspace_id: str | None = None, limit: int = Query(default=50, le=200)) -> Any:
    """Список заданий."""
    with deps.session() as db:
        return {"jobs": deps.services(db)["jobs"].list(workspace_id, limit)}


@router.get("/jobs/{job_id}")
def get_job(job_id: str) -> Any:
    """Состояние задания."""
    with deps.session() as db:
        job = deps.services(db)["jobs"].get(job_id)
        if not job:
            raise err("UOEE-E2007", op_id=job_id)
        return job


@router.get("/jobs/{job_id}/events")
def job_events(job_id: str, limit: int = Query(default=200, le=1000)) -> StreamingResponse:
    """SSE-поток прогресса задания (poll из БД, без сна в тестах)."""

    def stream() -> Iterator[str]:
        sent = 0
        for _ in range(limit):
            with deps.session() as db:
                job = deps.services(db)["jobs"].get(job_id)
            if not job:
                yield "event: error\ndata: {\"message_ru\": \"задание не найдено\"}\n\n"
                return
            steps = job.get("steps") or []
            while sent < len(steps):
                yield f"event: step\ndata: {json.dumps(steps[sent], ensure_ascii=False)}\n\n"
                sent += 1
            progress = json.dumps({'state': job['state'], 'progress': job['progress']}, ensure_ascii=False)
            yield f"event: progress\ndata: {progress}\n\n"
            if job["state"] in ("DONE", "FAILED", "CANCELLED"):
                yield f"event: done\ndata: {json.dumps(job, ensure_ascii=False)}\n\n"
                return
            time.sleep(0.2)

    return StreamingResponse(stream(), media_type="text/event-stream")


def catalog_dictionaries() -> dict[str, Any]:
    """Справочники ТЗ: типы IR, адаптеры, оси извлечения, валидации, композиции, ИИ, экспорта."""
    from backend.adapters.base import EXPORT_FORMATS
    from backend.ir.models import CANONICAL_TYPES
    from backend.services.ai import FUNCTIONS, MUTATING
    from backend.services.composition import MODES, SANDBOX_ARTIFACTS
    from backend.services.diff import CHANGE_TYPES, SCORE_NAMES
    from backend.services.extraction import BOUNDARY_POLICIES, CLOSURE_OPS, CLOSURE_PRESETS, SEED_PREDICATES
    from backend.services.matching import CONFLICT_KINDS, RESOLUTIONS, TIERS
    from backend.services.validation import LABS, LEVELS, MECHANISMS

    return {
        "ir_schema": "uoee.ir/1.0",
        "canonical_types": list(CANONICAL_TYPES),
        "adapters": [{"id": item.id, "version": item.version, "formats": list(item.spec.formats),
                      "standard_versions": list(item.spec.standard_versions),
                      "completeness": item.spec.completeness,
                      "reverse_export": item.spec.reverse_export}
                     for item in deps.registry().adapters()],
        "seed_predicates": list(SEED_PREDICATES),
        "closures": list(CLOSURE_OPS),
        "closure_presets": CLOSURE_PRESETS,
        "boundary_policies": list(BOUNDARY_POLICIES),
        "guarantees": ["G0", "G1", "G2", "G3"],
        "validation_mechanisms": list(MECHANISMS),
        "validation_levels": LEVELS,
        "validation_labs": list(LABS),
        "matching_tiers": TIERS,
        "matching_conflicts": list(CONFLICT_KINDS),
        "matching_resolutions": list(RESOLUTIONS),
        "composition_modes": list(MODES),
        "sandbox_artifacts": list(SANDBOX_ARTIFACTS),
        "change_types": list(CHANGE_TYPES),
        "score_names": list(SCORE_NAMES),
        "ai_functions": list(FUNCTIONS),
        "ai_mutating": sorted(MUTATING),
        "export_formats": list(EXPORT_FORMATS),
    }


@router.get("/catalog")
def catalog(workspace_id: str | None = None) -> Any:
    """Каталог: модели, источники, ревизии, артефакты модулей."""
    from backend.db.models import Model, Revision, Source

    with deps.session() as db:
        models = db.execute(select(Model).order_by(Model.created_at.desc()).limit(100)).scalars().all()
        sources = db.execute(select(Source).order_by(Source.imported_at.desc()).limit(100)).scalars().all()
        revisions = db.execute(select(Revision).order_by(Revision.created_at.desc()).limit(100)).scalars().all()
        artifacts = db.execute(select(ModuleArtifactRow).order_by(
            ModuleArtifactRow.created_at.desc()).limit(100)).scalars().all()
        return {
            "models": [{"id": row.id, "label": row.label, "profile": row.profile,
                        "elements": row.elements_count} for row in models],
            "sources": [{"id": row.id, "filename": row.filename, "adapter_id": row.adapter_id} for row in sources],
            "revisions": [{"id": row.id, "model_id": row.model_id, "rev_no": row.rev_no,
                           "branch": row.branch} for row in revisions],
            "artifacts": [{"id": row.id, "revision_id": row.revision_id,
                           "guarantee_level": row.guarantee_level, "content_hash": row.content_hash}
                          for row in artifacts],
            "dictionaries": catalog_dictionaries(),
        }


@router.get("/artifacts/{artifact_id}")
def get_artifact(artifact_id: str) -> Any:
    """Module Artifact целиком."""
    with deps.session() as db:
        row = db.get(ModuleArtifactRow, artifact_id)
        if row is None:
            raise err("UOEE-E2007", op_id=artifact_id)
        return {"id": row.id, "revision_id": row.revision_id, "source_revision_id": row.source_revision_id,
                "manifest": row.manifest, "deps": row.deps, "extraction_rules": row.extraction_rules,
                "guarantee_level": row.guarantee_level, "content_hash": row.content_hash,
                "checks": row.checks}


@router.get("/settings")
def settings() -> Any:
    """Настройки: лимиты, профили, флаги ИИ."""
    return {
        "data_dir": str(SETTINGS.data_dir),
        "limits": {"parser_timeout_s": SETTINGS.parser_timeout_s, "worker_mem_mb": SETTINGS.worker_mem_mb,
                   "max_file_bytes": SETTINGS.max_file_bytes, "max_zip_unpacked": SETTINGS.max_zip_unpacked,
                   "max_zip_ratio": SETTINGS.max_zip_ratio, "max_zip_files": SETTINGS.max_zip_files},
        "ai": {"model": "uoee-heuristic-v1", "llm_configured": False},
        "profiles": ["owl2.dl", "owl2.rl", "dtdl.v3", "jsonschema.2020-12", "cim.iec61970",
                     "integract.v9", "csv.tabular", "xlsx.tabular", "uoee.custom"],
    }


@router.get("/audit")
def audit(limit: int = Query(default=100, le=1000)) -> Any:
    """Журнал аудита."""
    with deps.session() as db:
        rows = db.execute(select(AuditLogRow).order_by(AuditLogRow.ts.desc()).limit(limit)).scalars().all()
        return {"entries": [{"id": row.id, "actor": row.actor, "action": row.action, "target": row.target,
                             "ts": row.ts.isoformat() if row.ts else None, "payload": row.payload}
                            for row in rows]}


@router.get("/control-queries")
def control_queries(limit: int = Query(default=100, le=500)) -> Any:
    """Контрольные запросы."""
    with deps.session() as db:
        rows = db.execute(select(ControlQueryRow).limit(limit)).scalars().all()
        return {"queries": [{"id": row.id, "label": row.label, "language": row.language,
                             "body": row.body} for row in rows]}


@router.get("/health")
def health() -> Any:
    """Здоровье сервиса и версия."""
    return {"status": "ok", "version": product_version(), "spec": "ТЗ-115",
            "adapters": len(deps.registry().adapters())}

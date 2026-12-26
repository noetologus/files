"""Поддержка интерфейса §13: рабочие области, настройки, кандидаты сопоставления,
отчёты, кластерные операции, справка и контрольные запросы."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from backend.api import deps
from backend.core.config import DEFAULT_WORKSPACE, DEMO_WORKSPACE
from backend.core.errors import err
from backend.core.identity import uuid7
from backend.db.models import (AuditLogRow, JobRow, MappingRow, Model, ModuleArtifactRow,
                             Revision, Workspace)
from backend.services import recovery

router = APIRouter(prefix="/api/v1", tags=["ui"])

SETTING_KEYS = {
    "theme", "ui_mode", "effects", "telemetry", "hints", "language",
    "llm_configured", "allowlist", "default_profile", "auto_layout",
}
MAPPING_DECISIONS = {"accept", "reject", "defer", "split", "merge", "create_new",
                     "keep_a", "keep_b", "preserve_both"}
CLUSTER_OPS = {"extract", "hide", "duplicate_to_branch", "merge", "keep", "package",
               "submodel", "export_fragment", "analyze_deps", "ai_review"}


class SettingsModel(BaseModel):
    """Настройки интерфейса (хранятся в рабочей области)."""

    workspace_id: str = DEFAULT_WORKSPACE
    values: dict[str, Any] = Field(default_factory=dict)


class WorkspaceModel(BaseModel):
    """Создание рабочей области."""

    name: str = Field(min_length=1)
    settings: dict[str, Any] = Field(default_factory=dict)


class DecisionModel(BaseModel):
    """Решение по кандидату сопоставления."""

    decision: str
    note: str = ""


class ClusterModel(BaseModel):
    """Кластерная операция над выделением."""

    revision_id: str
    op: str
    uids: list[str] = Field(default_factory=list)
    branch: str = "main"


class FeedbackModel(BaseModel):
    """Отзыв по справке."""

    topic: str = ""
    message: str = ""
    page: str = ""


class QueryModel(BaseModel):
    """Контрольный запрос SPARQL."""

    revision_id: str
    body: str = Field(min_length=1)


def _workspace(db: Any, workspace_id: str | None) -> Workspace:
    """Рабочая область по умолчанию создаётся лениво."""
    ident = workspace_id or DEFAULT_WORKSPACE
    row = db.get(Workspace, ident)
    if row is None:
        if ident != DEFAULT_WORKSPACE:
            raise err("UOEE-E2002", detail=f"нет рабочей области {ident}")
        row = Workspace(id=ident, name="Основная", settings={})
        db.add(row)
        db.flush()
    return row


@router.get("/workspaces")
def workspaces() -> Any:
    """Список рабочих областей."""
    with deps.session() as db:
        _workspace(db, None)
        rows = db.execute(select(Workspace).order_by(Workspace.created_at)).scalars().all()
        return {"workspaces": [{"id": row.id, "name": row.name, "settings": row.settings} for row in rows],
                "count": len(rows)}


@router.post("/workspaces")
def create_workspace(body: WorkspaceModel) -> Any:
    """Создаёт рабочую область."""
    with deps.session() as db:
        row = Workspace(id=uuid7(), name=body.name, settings=dict(body.settings))
        db.add(row)
        db.flush()
        return {"id": row.id, "name": row.name, "settings": row.settings}


@router.get("/settings/ui")
def get_ui_settings(workspace_id: str = DEFAULT_WORKSPACE) -> Any:
    """Настройки интерфейса рабочей области."""
    with deps.session() as db:
        row = _workspace(db, workspace_id)
        return {"workspace_id": row.id, "values": row.settings or {}}


@router.put("/settings/ui")
def put_ui_settings(body: SettingsModel) -> Any:
    """Сохраняет настройки интерфейса; ключи вне закрытого набора отвергаются."""
    unknown = sorted(set(body.values) - SETTING_KEYS)
    if unknown:
        raise err("UOEE-E2002", detail=f"неизвестные настройки: {', '.join(unknown)}")
    with deps.session() as db:
        row = _workspace(db, body.workspace_id)
        row.settings = {**(row.settings or {}), **body.values}
        db.flush()
        return {"workspace_id": row.id, "values": row.settings}


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: str) -> Any:
    """Запрашивает отмену фоновой задачи."""
    with deps.session() as db:
        row = db.get(JobRow, job_id)
        if row is None:
            raise err("UOEE-E5004", job_id=job_id)
        if row.state in {"DONE", "FAILED", "CANCELLED"}:
            return {"id": row.id, "state": row.state, "cancel_requested": row.cancel_requested}
        row.cancel_requested = True
        if row.state in {"CREATED", "QUEUED"}:
            row.state = "CANCELLED"
        db.flush()
        return {"id": row.id, "state": row.state, "cancel_requested": row.cancel_requested}


@router.get("/revisions/{revision_id}/candidates")
def candidates(revision_id: str, target_revision_id: str, threshold: float = 0.5,
               limit: int = Query(default=200, le=1000)) -> Any:
    """Кандидаты сопоставления между двумя ревизиями."""
    from backend.services.matching import MatchingService

    with deps.session() as db:
        revisions = deps.services(db)["revisions"]
        source = revisions.require(revision_id)
        target = revisions.require(target_revision_id)
        report = MatchingService().run(source, target, threshold=threshold)
        rows = [{"src_uid": item["source_uid"], "dst_uid": item["target_uid"],
                 "mapping_type": item["tier"], "confidence": item["score"],
                 "tier": item.get("tier"), "evidence": item.get("evidence", [])}
                for item in report["candidates"]]
        rows.extend({"src_uid": conflict["source"], "dst_uid": conflict["target"],
                     "mapping_type": "conflict", "confidence": 0.0,
                     "tier": "conflict", "evidence": conflict.get("details", [])}
                    for conflict in report["conflicts"])
        return {"revision_id": revision_id, "target_revision_id": target_revision_id,
                "scores": report["scores"], "candidates": rows[:limit], "total": len(rows)}


@router.post("/mappings/{mapping_id}/decision")
def mapping_decision(mapping_id: str, body: DecisionModel) -> Any:
    """Фиксирует решение по кандидату сопоставления."""
    if body.decision not in MAPPING_DECISIONS:
        raise err("UOEE-E2002", detail=f"недопустимое решение {body.decision}")
    with deps.session() as db:
        row = db.get(MappingRow, mapping_id)
        if row is None:
            raise err("UOEE-E2002", detail=f"нет кандидата {mapping_id}")
        row.human_decision = body.decision
        row.status = "accepted" if body.decision in {"accept", "keep_a", "keep_b", "preserve_both",
                                                     "merge", "create_new"} else "rejected"
        db.add(AuditLogRow(actor="agent", action="mapping.decision", target=mapping_id,
                           payload={"decision": body.decision, "note": body.note}))
        db.flush()
        return {"id": row.id, "decision": body.decision, "status": row.status, "note": body.note}


@router.get("/mappings")
def list_mappings(revision_id: str | None = None, limit: int = Query(default=200, le=1000)) -> Any:
    """Список кандидатов сопоставления."""
    with deps.session() as db:
        rows = db.execute(select(MappingRow).limit(limit)).scalars().all()
        return {"mappings": [{"id": row.id, "src_uid": row.src_uid, "dst_uid": row.dst_uid,
                              "mapping_type": row.mapping_type,
                              "confidence": float(row.confidence) if row.confidence is not None else None,
                              "status": row.status, "human_decision": row.human_decision}
                             for row in rows], "revision_id": revision_id}


@router.post("/extraction/cluster")
def extraction_cluster(body: ClusterModel) -> Any:
    """Кластерные операции над выделением: извлечение, скрытие, ветка, подмодель, разбор зависимостей."""
    if body.op not in CLUSTER_OPS:
        raise err("UOEE-E2002", detail=f"неизвестная кластерная операция {body.op}")
    with deps.session() as db:
        services = deps.services(db)
        revisions = services["revisions"]
        document = revisions.require(body.revision_id)
        if body.op in {"extract", "submodel"}:
            from backend.services.extraction import ExtractionRequest, ExtractionService

            service = ExtractionService(revisions, db)
            seeds = [{"predicate": "multi", "params": {"uids": body.uids}}] if body.uids else \
                [{"predicate": "single", "params": {"uid": document.objects[0].internal_uid}}]
            ops = ["C_descendant"] if body.op == "extract" else ["C_dependency"]
            request = ExtractionRequest(seeds=seeds, closure_ops=ops,
                                        guarantee="G1" if body.op == "extract" else "G2",
                                        boundary_policy="reference", depth=1)
            preview = service.preview(body.revision_id, request)
            if preview.blocking:
                raise err("UOEE-E3006")
            result = service.apply(preview, source_revision_id=body.revision_id,
                                   model_id=revisions.get(body.revision_id).model_id,
                                   branch="module")
            return {"op": body.op, "artifact_id": result["artifact_id"],
                    "revision_id": result.get("revision_id"), "counters": result.get("counters", {})}
        if body.op == "hide":
            from backend.services.extraction import ExtractionService

            result = ExtractionService(revisions, db).hide(body.revision_id, body.uids)
            return {"op": body.op, "revision_id": result.get("revision_id"),
                    "hidden": len(result.get("hidden", []))}
        if body.op == "duplicate_to_branch":
            branch = body.branch if body.branch not in {"main", "module", "snapshot"} else "experiment"
            return {"op": body.op, **services["editing"].branch(body.revision_id, branch=branch)}
        if body.op == "analyze_deps":
            uids = set(body.uids)
            edges = [edge.to_dict() for edge in document.edges
                     if not uids or edge.src_uid in uids or edge.dst_uid in uids]
            targets = {edge["dst_uid"] for edge in edges}
            known = {obj.internal_uid for obj in document.objects}
            return {"op": body.op, "edges": len(edges),
                    "unresolved": sorted(targets - known)[:50],
                    "objects": len(document.objects)}
        if body.op == "ai_review":
            from backend.services.ai import AiService

            response = AiService(db, revisions).run("summarize", {"uids": body.uids}, document)
            return {"op": body.op, **response.to_dict()}
        if body.op == "export_fragment":
            from backend.services.export_ import ExportService

            exported = ExportService(revisions, deps.registry()).export(body.revision_id, "rdf.turtle")
            return {"op": body.op, "format_id": exported["format_id"], "sha256": exported["sha256"],
                    "content": exported["content"]}
        return {"op": body.op, "revision_id": body.revision_id, "uids": body.uids,
                "note": "операция не меняет модель", "status": "acknowledged"}


@router.get("/validation/{revision_id}/report", response_class=PlainTextResponse)
def validation_report(revision_id: str, level: str = "L11") -> Any:
    """Markdown-отчёт валидации."""
    with deps.session() as db:
        services = deps.services(db)
        report = services["validation"].run(revision_id, level=level).to_dict()
        lines = [f"# Отчёт валидации {revision_id}", "", f"- Уровень: {level}",
                 f"- Статус: {report['status']}", f"- Находок: {len(report['findings'])}", ""]
        for finding in report["findings"]:
            lines.append(f"- **{finding['code']}** ({finding['severity']}): {finding['message_ru']}"
                         f" — {finding.get('element') or '—'}")
        return PlainTextResponse("\n".join(lines), media_type="text/markdown")


@router.get("/diff/report", response_class=PlainTextResponse)
def diff_report(source_revision_id: str, target_revision_id: str) -> Any:
    """Markdown-отчёт сравнения ревизий."""
    from backend.services.diff import DiffService

    with deps.session() as db:
        revisions = deps.services(db)["revisions"]
        report = DiffService().compute(revisions.require(source_revision_id),
                                       revisions.require(target_revision_id))
        lines = [f"# Сравнение {source_revision_id} → {target_revision_id}", "", "## Оценки", ""]
        lines += [f"- {name}: {value}" for name, value in report["scores"].items()]
        lines += ["", f"## Изменения ({len(report['changes'])})", ""]
        lines += [f"- {change['change_type']}: {change.get('target') or change.get('element') or ''}"
                  for change in report["changes"][:200]]
        return PlainTextResponse("\n".join(lines), media_type="text/markdown")


@router.get("/artifacts/{artifact_id}/export")
def artifact_export(artifact_id: str) -> Any:
    """Экспорт Module Artifact вместе с payload."""
    with deps.session() as db:
        row = db.get(ModuleArtifactRow, artifact_id)
        if row is None:
            raise err("UOEE-E2002", detail=f"нет артефакта {artifact_id}")
        return {"id": row.id, "revision_id": row.revision_id,
                "guarantee_level": row.guarantee_level, "content_hash": row.content_hash,
                "payload": row.payload}


@router.post("/help/feedback")
def help_feedback(body: FeedbackModel) -> Any:
    """Отзыв по статье справки пишется в аудит."""
    with deps.session() as db:
        row = AuditLogRow(actor="agent", action="help.feedback", target=body.topic or body.page,
                          payload={"message": body.message, "page": body.page})
        db.add(row)
        db.flush()
        return {"id": row.id, "status": "recorded"}


@router.get("/help/glossary")
def glossary() -> Any:
    """Глоссарий ТЗ из контракта."""
    import json

    from backend.core.config import SETTINGS

    path = SETTINGS.contracts_dir / "glossary.json"
    return json.loads(path.read_text(encoding="utf-8"))


@router.get("/help/errors")
def help_errors(code: str = "") -> Any:
    """Объяснитель ошибок §26.6: статьи по кодам UOEE-Exxxx."""
    import json

    from backend.core.config import SETTINGS
    from backend.core.errors import UoeeError

    articles = json.loads(
        (SETTINGS.contracts_dir / "error-articles.json").read_text(encoding="utf-8"))["articles"]
    if not code:
        return {"articles": articles, "count": len(articles)}
    for article in articles:
        if article["code"] == code:
            return article
    raise UoeeError("UOEE-E8005", details={"key": code})  # статья = локализация


@router.get("/help/center")
def help_center(q: str = "") -> Any:
    """Help Center §26.3: девять разделов; глоссарий и клавиши подставляются из контрактов."""
    import json

    from backend.core.config import SETTINGS

    center = json.loads((SETTINGS.contracts_dir / "help-center.json").read_text(encoding="utf-8"))
    glossary = json.loads((SETTINGS.contracts_dir / "glossary.json").read_text(encoding="utf-8"))
    keymap = json.loads((SETTINGS.contracts_dir / "keymap.json").read_text(encoding="utf-8"))
    needle = q.strip().casefold()
    sections = []
    for section in center["sections"]:
        items = list(section["items"])
        if section["id"] == "glossary":
            items = [{"title_ru": term["ru"], "title_en": term["en"],
                      "body_ru": term.get("definition_ru", ""), "body_en": term.get("definition_en", "")}
                     for term in glossary["terms"]]
        if section["id"] == "shortcuts":
            items = [{"title_ru": item["combo"], "title_en": item["combo"],
                      "body_ru": item["action"], "body_en": item["action"]} for item in keymap["shortcuts"]]
        if needle:
            items = [item for item in items
                     if needle in json.dumps(item, ensure_ascii=False).casefold()]
        sections.append({**section, "items": items, "count": len(items)})
    return {"version": center["version"], "query": q, "sections": sections,
            "counts": {section["id"]: section["count"] for section in sections}}


@router.get("/help/examples")
def help_examples() -> Any:
    """Каталог исполняемых примеров справки (§26.5)."""
    from backend.services.examples import load_contract

    contract = load_contract()
    return {"examples": [{"id": example["id"], "topic": example.get("topic", ""),
                          "title_ru": example.get("title_ru", ""),
                          "title_en": example.get("title_en", ""),
                          "steps": [step["action"] for step in example.get("steps", [])]}
                         for example in contract["examples"]]}


@router.post("/help/examples/{example_id}/run")
def help_example_run(example_id: str) -> Any:
    """Прогоняет пример справки в изолированной песочнице и возвращает вердикт."""
    from backend.services.examples import run_by_id

    result = run_by_id(example_id)
    return result.to_dict()


DEMO_MODEL_NAME = "Демо-тур (песочница)"
DEMO_TURTLE = """@prefix ex: <http://example.org/demo#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .

ex:Vehicle a owl:Class ; rdfs:label "Транспорт"@ru .
ex:Car a owl:Class ; rdfs:subClassOf ex:Vehicle ; rdfs:label "Автомобиль"@ru .
ex:Truck a owl:Class ; rdfs:subClassOf ex:Vehicle ; rdfs:label "Грузовик"@ru .
ex:Electric a owl:Class ; rdfs:subClassOf ex:Car ; rdfs:label "Электромобиль"@ru .
ex:hasWheel a owl:ObjectProperty ; rdfs:domain ex:Vehicle ; rdfs:range ex:Wheel .
ex:Wheel a owl:Class ; rdfs:label "Колесо"@ru .
ex:VIN a owl:DatatypeProperty ; rdfs:domain ex:Vehicle .
ex:car_001 a ex:Car ; rdfs:label "Автомобиль №1"@ru .
ex:car_002 a ex:Electric ; rdfs:label "Электромобиль №2"@ru .
"""


@router.post("/help/demo")
def help_demo_sandbox() -> Any:
    """Демо-песочница для тура §26.4: отдельная рабочая область, не трогает модели.

    Повторный вызов возвращает уже созданную ревизию, чтобы тур не плодил копии.
    """
    from backend.services.import_ import ImportOptions

    with deps.session() as db:
        services = deps.services(db)
        workspace = db.get(Workspace, DEMO_WORKSPACE)
        if workspace is None:
            workspace = Workspace(id=DEMO_WORKSPACE, name=DEMO_MODEL_NAME, settings={"demo": True})
            db.add(workspace)
            db.flush()
        existing = db.execute(
            select(Model).where(Model.workspace_id == DEMO_WORKSPACE,
                                Model.label == DEMO_MODEL_NAME)).scalars().first()
        if existing is not None:
            revision = db.execute(
                select(Revision).where(Revision.model_id == existing.id)
                .order_by(Revision.created_at.desc())).scalars().first()
            if revision is not None:
                document = services["revisions"].load(revision.id)
                return {"workspace_id": DEMO_WORKSPACE, "model_id": existing.id,
                        "revision_id": revision.id, "created": False,
                        "model_name": existing.label or DEMO_MODEL_NAME,
                        "objects": len(document.objects)}
        result = services["imports"].import_bytes(
            DEMO_TURTLE.encode("utf-8"), "demo-tour.ttl", workspace_id=DEMO_WORKSPACE,
            options=ImportOptions(actor="tour"))
        model = db.get(Model, result.model_id)
        if model is not None:
            model.label = DEMO_MODEL_NAME
        return {"workspace_id": DEMO_WORKSPACE, "model_id": result.model_id,
                "revision_id": result.revision_id, "created": True, "model_name": DEMO_MODEL_NAME,
                "objects": result.counters.get("elements", 0),
                "counters": result.counters}


@router.get("/recovery")
def recovery_survey() -> Any:
    """Восстановление проекта: головы ветвей, незавершённые операции, упавшие задания."""
    with deps.session() as db:
        return recovery.survey(db)


@router.get("/recovery/{workspace_id}")
def recovery_resume(workspace_id: str) -> Any:
    """План восстановления конкретного рабочего пространства."""
    with deps.session() as db:
        return recovery.resume(db, workspace_id)


@router.post("/query/run")
def run_query_endpoint(body: QueryModel) -> Any:
    """Контрольный SPARQL-запрос по ревизии."""
    from backend.services.query import document_to_graph, run_query

    with deps.session() as db:
        document = deps.services(db)["revisions"].require(body.revision_id)
        return run_query(document_to_graph(document), body.body)

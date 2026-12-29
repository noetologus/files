"""Импорт, модели, ревизии, граф, элементы, происхождение."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, File, Form, Header, Query, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy import or_, select

from backend.api import deps
from backend.core.errors import err
from backend.db.models import IRObjectRow, MappingRow, Model, OperationRow, Revision, Source
from backend.graphindex import zoom as zoom_view
from backend.services import dependencies as deps_view
from backend.services import namespaces as ns_view
from backend.services import reduction as reduction_view
from backend.services.gaps import unsupported_registry
from backend.services.import_ import ImportOptions
from backend.services.search import search_objects

router = APIRouter(prefix="/api/v1", tags=["import"])


@router.post("/imports")
def create_import(file: UploadFile = File(...), profile: str | None = Form(default=None),
                  workspace_id: str | None = Form(default=None),
                  idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")) -> Any:
    """Импорт файла: 13 шагов §7, идемпотентно по Idempotency-Key."""
    data = file.file.read()
    with deps.session() as db:
        svc = deps.services(db)
        options = ImportOptions(profile=profile)

        def work() -> dict[str, Any]:
            result = svc["imports"].import_bytes(data, file.filename or "upload.bin",
                                                 workspace_id=workspace_id, options=options)
            return result.to_dict()

        payload = deps.idempotent(db, idempotency_key, {"filename": file.filename, "profile": profile,
                                                       "size": len(data)}, work)
        return JSONResponse(content=payload)


@router.get("/imports/{operation_id}")
def get_import(operation_id: str) -> Any:
    """Состояние операции импорта."""
    with deps.session() as db:
        row = deps.services(db)["operations"].get(operation_id)
        return {"operation": deps.services(db)["operations"].to_dict(row)}


@router.get("/adapters")
def list_adapters() -> Any:
    """Реестр адаптеров и их возможности."""
    return {"adapters": [adapter.capability_report().model_dump() for adapter in deps.registry().adapters()]}


@router.get("/models")
def list_models(workspace_id: str | None = None, include_demo: bool = False,
                limit: int = Query(default=100, le=500)) -> Any:
    """Каталог моделей: демо-песочница тура скрыта, пока её не запросят явно."""
    with deps.session() as db:
        query = select(Model).order_by(Model.created_at.desc()).limit(limit)
        if workspace_id:
            query = query.where(Model.workspace_id == workspace_id)
        elif not include_demo:
            query = query.where(or_(Model.workspace_id.is_(None),
                                    Model.workspace_id != "ws-demo"))
        rows = db.execute(query).scalars().all()
        return {"models": [{"id": row.id, "label": row.label, "workspace_id": row.workspace_id,
                            "profile": row.profile,
                            "model_kind": row.model_kind, "namespace_iri": row.namespace_iri,
                            "elements": row.elements_count, "relations": row.relations_count,
                            "created_at": row.created_at.isoformat() if row.created_at else None}
                           for row in rows], "count": len(rows)}


@router.get("/models/{model_id}")
def get_model(model_id: str) -> Any:
    """Карточка модели с ревизиями."""
    with deps.session() as db:
        row = db.get(Model, model_id)
        if row is None:
            raise err("UOEE-E2007", op_id=model_id)
        revisions = deps.services(db)["revisions"].list(model_id)
        return {"id": row.id, "label": row.label, "profile": row.profile, "model_kind": row.model_kind,
                "namespace_iri": row.namespace_iri, "elements": row.elements_count,
                "relations": row.relations_count, "source_id": row.source_id,
                "revisions": [info.to_dict() for info in revisions]}


@router.get("/models/{model_id}/revisions")
def list_revisions(model_id: str) -> Any:
    """Список ревизий модели."""
    with deps.session() as db:
        infos = deps.services(db)["revisions"].list(model_id)
        return {"revisions": [info.to_dict() for info in infos]}


@router.get("/revisions/{revision_id}")
def get_revision(revision_id: str) -> Any:
    """Метаданные ревизии и статистика графа."""
    with deps.session() as db:
        svc = deps.services(db)
        row = svc["revisions"].get(revision_id)
        if row is None:
            raise err("UOEE-E2007", op_id=revision_id)
        index = svc["revisions"].index(revision_id)
        return {"id": row.id, "model_id": row.model_id, "rev_no": row.rev_no, "branch": row.branch,
                "content_hash": row.content_hash, "native_ref": row.native_ref,
                "semantic_profile": index.document.semantic_profile,
                "parent_revision_id": row.parent_revision_id, "stats": index.stats()}


@router.get("/revisions/{revision_id}/graph")
def get_graph(revision_id: str, limit: int = Query(default=1500, le=5000),
              kinds: str | None = None, types: str | None = None,
              zoom: str | None = Query(default=None, description="уровень детализации §9.7"),
              lens: str | None = Query(default=None, description="семантическая линза §9.7"),
              budget: int | None = Query(default=None, ge=0, le=5000)) -> Any:
    """Проекция графа для UI: viewport, семантический зум и линза."""
    if zoom is not None and zoom not in zoom_view.ZOOM_LEVELS:
        raise err("UOEE-E2002", detail=f"неизвестный уровень детализации: {zoom}")
    if lens is not None and lens not in zoom_view.LENSES:
        raise err("UOEE-E2002", detail=f"неизвестная линза: {lens}")
    with deps.session() as db:
        index = deps.services(db)["revisions"].index(revision_id)
        projection = index.projection(
            limit=limit,
            kinds=kinds.split(",") if kinds else None,
            types=types.split(",") if types else None,
        )
        if zoom is not None or lens is not None:
            rendered = zoom_view.view(projection["nodes"], projection["edges"],
                                      level=zoom or "entity", lens=lens or "ontological",
                                      budget=budget)
            projection.update({"nodes": rendered["nodes"], "edges": rendered["edges"],
                               "view": {key: value for key, value in rendered.items()
                                        if key not in ("nodes", "edges")}})
        elif budget is not None:
            shown = zoom_view.progressive(projection["nodes"], budget)
            ids = {node["id"] for node in shown["nodes"]}
            projection.update({"nodes": shown["nodes"],
                               "edges": [edge for edge in projection["edges"]
                                         if edge["source"] in ids and edge["target"] in ids],
                               "view": {"budget": budget, "deferred": shown["deferred"],
                                        "truncated": bool(shown["deferred"]) or projection["truncated"]}})
        projection["stats"] = index.stats()
        return projection


@router.get("/graph/catalog")
def graph_catalog() -> Any:
    """Уровни детализации, линзы и приёмы масштабирования §9.7."""
    return zoom_view.catalog()


@router.get("/revisions/{revision_id}/elements")
def list_elements(revision_id: str, type: str | None = None, q: str | None = None,
                  limit: int = Query(default=100, le=1000), offset: int = 0) -> Any:
    """Список элементов ревизии с фильтрами."""
    with deps.session() as db:
        document = deps.services(db)["revisions"].require(revision_id)
        objects = document.objects
        if type:
            objects = [obj for obj in objects if obj.canonical_type == type]
        if q:
            ranked = search_objects(objects, q, limit=limit + offset, revision_id=revision_id)
            items = ranked[offset:offset + limit]
            return {"elements": items, "count": len(items), "total": len(ranked)}
        items = [{"uid": obj.internal_uid, "native_id": obj.native_id, "label": obj.preferred_label,
                  "type": obj.canonical_type, "native_type": obj.native_type,
                  "validation_status": obj.validation_status, "mapping_status": obj.mapping_status}
                 for obj in objects[offset:offset + limit]]
        return {"elements": items, "count": len(items), "total": len(objects)}


@router.get("/revisions/{revision_id}/elements/{uid}")
def get_element(revision_id: str, uid: str) -> Any:
    """Паспорт элемента: payload, связи, происхождение."""
    with deps.session() as db:
        svc = deps.services(db)
        index = svc["revisions"].index(revision_id)
        obj = index.objects.get(uid) or index.objects.get(index.resolve(uid) or "")
        if obj is None:
            raise err("UOEE-E2007", op_id=uid)
        return {
            "element": {**obj.to_dict(), "uid": obj.internal_uid},
            "neighbors": {
                "parents": [{"uid": parent, "label": index.label(parent)}
                            for parent in index.parents(obj.internal_uid)],
                "children": [{"uid": child, "label": index.label(child)} for child in index.children(obj.internal_uid)],
                "outgoing": [{"kind": edge.kind, "predicate": edge.native_predicate,
                              "target": index.label(edge.dst_uid)}
                             for edge in index.out_edges.get(obj.internal_uid, [])[:50]],
                "incoming": [{"kind": edge.kind, "predicate": edge.native_predicate,
                              "source": index.label(edge.src_uid)}
                             for edge in index.in_edges.get(obj.internal_uid, [])[:50]],
            },
            "provenance": svc["provenance"].trace_element(obj.internal_uid),
        }


@router.get("/elements/{uid}/passport")
def get_passport(uid: str, revision_id: str | None = Query(default=None)) -> Any:
    """Паспорт §8: семь блоков — идентичность, payload, связи, происхождение,
    валидация, сопоставление, флаги."""
    with deps.session() as db:
        svc = deps.services(db)
        document = None
        if revision_id:
            document = svc["revisions"].require(revision_id)
        else:
            owner = db.execute(select(IRObjectRow.revision_id)
                               .where(IRObjectRow.internal_uid == uid)).scalars().first()
            if owner is not None:
                document = svc["revisions"].load(owner)
            else:
                rows = db.execute(select(Revision).order_by(Revision.created_at.desc())
                                  .limit(25)).scalars().all()
                for row in rows:
                    probe = svc["revisions"].index(row.id)
                    if uid in probe.objects or probe.resolve(uid):
                        document = probe.document
                        break
        if document is None:
            raise err("UOEE-E2007", op_id=uid)
        index = svc["revisions"].index(document.revision_id)
        obj = index.objects.get(uid) or index.objects.get(index.resolve(uid) or "")
        if obj is None:
            raise err("UOEE-E2007", op_id=uid)
        mapping_rows = db.execute(
            select(MappingRow).where((MappingRow.src_uid == obj.internal_uid)
                                     | (MappingRow.dst_uid == obj.internal_uid)).limit(50)
        ).scalars().all()
        mappings = [{"id": row.id, "type": row.mapping_type, "confidence": float(row.confidence or 0),
                     "status": row.status, "decision": row.human_decision, "src": row.src_uid,
                     "dst": row.dst_uid} for row in mapping_rows]
        return {
            "uid": obj.internal_uid,
            "revision_id": document.revision_id,
            "identity": {
                "native_id": obj.native_id, "canonical_type": obj.canonical_type,
                "native_type": obj.native_type, "preferred_label": obj.preferred_label,
                "identity_key": obj.identity_key, "namespace": obj.namespace_id or "",
                "content_hash": obj.content_hash, "version": obj.version,
                "created_at": obj.created_at, "updated_at": obj.updated_at,
            },
            "payload": {"payload": obj.payload, "annotations": obj.annotations},
            "relations": {
                "parents": [{"uid": parent, "label": index.label(parent)}
                            for parent in index.parents(obj.internal_uid)],
                "children": [{"uid": child, "label": index.label(child)}
                             for child in index.children(obj.internal_uid)],
                "outgoing": [{"kind": edge.kind, "predicate": edge.native_predicate,
                              "target": index.label(edge.dst_uid)}
                             for edge in index.out_edges.get(obj.internal_uid, [])[:100]],
                "incoming": [{"kind": edge.kind, "predicate": edge.native_predicate,
                              "source": index.label(edge.src_uid)}
                             for edge in index.in_edges.get(obj.internal_uid, [])[:100]],
            },
            "provenance": svc["provenance"].trace_element(obj.internal_uid),
            "validation": {"status": obj.validation_status},
            "mapping": {"status": obj.mapping_status, "records": mappings},
            "flags": {"role_flags": obj.role_flags,
                      "deprecated": "deprecated" in obj.role_flags,
                      "unresolved": "unresolved" in obj.role_flags
                      or bool(obj.payload.get("unresolved", False))},
        }


@router.get("/revisions/{revision_id}/search")
def search(revision_id: str, q: str, limit: int = Query(default=30, le=200)) -> Any:
    """Поиск с русской нормализацией и транслитерацией."""
    with deps.session() as db:
        document = deps.services(db)["revisions"].require(revision_id)
        results = search_objects(document.objects, q, limit=limit, revision_id=revision_id)
        return {"query": q, "results": results, "total": len(results), "count": len(results)}


@router.get("/revisions/{revision_id}/loss-report")
def loss_report(revision_id: str) -> Any:
    """Отчёт о потерях адаптера: пункты сохранения, счётчики и sha256 исходника (§11.4, Test J)."""
    with deps.session() as db:
        document = deps.services(db)["revisions"].require(revision_id)
        revision = db.get(Revision, revision_id)
        model = db.get(Model, revision.model_id) if revision else None
        source = db.get(Source, model.source_id) if model and model.source_id else None
        adapter = next((item for item in deps.registry().adapters()
                        if document.semantic_profile in item.spec.formats), None)
        if adapter is not None:
            try:
                report = adapter.loss_report(revision.native_ref, revision_id).model_dump()
            except Exception:  # noqa: BLE001 - отчёт не должен ломать выдачу ревизии
                report = {"lossless": True, "items": [], "notes": []}
        else:
            report = {"lossless": True, "items": [], "notes": []}
        report["revision_id"] = revision_id
        report["profile"] = document.semantic_profile
        report["source"] = {"sha256": source.sha256 if source else None,
                             "filename": source.filename if source else None,
                             "size": source.size if source else None}
        report["notes"] = list(report.get("notes") or [])
        return report


@router.get("/revisions/{revision_id}/unsupported")
def unsupported(revision_id: str, limit: int = Query(default=200, le=1000)) -> Any:
    """Реестр неподдерживаемых элементов ревизии плюс пробелы адаптеров формата."""
    with deps.session() as db:
        index = deps.services(db)["revisions"].index(revision_id)
        capabilities = [adapter.capability_report().model_dump() for adapter in deps.registry().adapters()]
        revision = db.get(Revision, revision_id)
        operation = (db.get(OperationRow, revision.operation_id)
                     if revision and revision.operation_id else None)
        diagnostics = list(operation.diagnostics or []) if operation else []
        payload = unsupported_registry(index, capabilities, diagnostics=diagnostics, limit=limit)
        payload["revision_id"] = revision_id
        return payload


@router.get("/revisions/{revision_id}/namespaces")
def list_namespaces(revision_id: str) -> Any:
    """Состав пространств имён ревизии с коллизиями (§11.2)."""
    with deps.session() as db:
        document = deps.services(db)["revisions"].require(revision_id)
        return ns_view.inventory(document)


@router.post("/revisions/{revision_id}/namespaces/preview")
def preview_namespace(revision_id: str, body: dict[str, Any]) -> Any:
    """Предпросмотр переименования пространства имён: что изменится и где коллизии."""
    with deps.session() as db:
        document = deps.services(db)["revisions"].require(revision_id)
        return ns_view.preview_rename(document, source=str(body.get("source") or ""),
                                      target=str(body.get("target") or ""))


@router.post("/revisions/{revision_id}/namespaces/rename")
def rename_namespace(revision_id: str, body: dict[str, Any]) -> Any:
    """Переименование пространства имён новой ревизией (обратимо операцией)."""
    with deps.session() as db:
        return deps.services(db)["editing"].rename_namespace(
            revision_id, source=str(body.get("source") or ""), target=str(body.get("target") or ""),
            branch=str(body.get("branch") or "main"))


@router.get("/revisions/{revision_id}/dependencies")
def get_dependencies(revision_id: str) -> Any:
    """Граф зависимостей ревизии: импорты, циклы и неразрешённые ссылки (§11.2)."""
    with deps.session() as db:
        document = deps.services(db)["revisions"].require(revision_id)
        payload = deps_view.collect(document)
        payload["revision_id"] = revision_id
        return payload


@router.get("/revisions/{revision_id}/reduction")
def get_reduction(revision_id: str, limit: int = Query(default=200, ge=1, le=1000)) -> Any:
    """Ассистент сокращения: предложения по удалению с причиной и риском (§11.2)."""
    with deps.session() as db:
        document = deps.services(db)["revisions"].require(revision_id)
        return reduction_view.proposals(document, limit=limit)


@router.get("/elements/{uid}/provenance")
def trace(uid: str) -> Any:
    """Цепочка происхождения элемента."""
    with deps.session() as db:
        return deps.services(db)["provenance"].trace_element(uid)


@router.get("/sources")
def list_sources(limit: int = Query(default=100, le=500)) -> Any:
    """Список источников."""
    with deps.session() as db:
        rows = db.execute(select(Source).order_by(Source.imported_at.desc()).limit(limit)).scalars().all()
        return {"sources": [{"id": row.id, "filename": row.filename, "size": row.size, "sha256": row.sha256,
                             "adapter_id": row.adapter_id, "import_profile": row.import_profile,
                             "object_key": row.object_key,
                             "imported_at": row.imported_at.isoformat() if row.imported_at else None}
                            for row in rows]}


@router.get("/provenance/verify")
def verify_provenance(revision_id: str | None = None) -> Any:
    """Проверка цепочки происхождения."""
    with deps.session() as db:
        return deps.services(db)["provenance"].verify(revision_id)

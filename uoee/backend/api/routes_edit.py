"""Правка графа, паспорта, веток и снимков (§7, §13)."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from backend.api import deps

router = APIRouter(prefix="/api/v1", tags=["edit"])


class RelationModel(BaseModel):
    """Создание связи между элементами."""

    src: str
    dst: str
    predicate: str = Field(min_length=1)
    kind: str = "rel"
    properties: dict[str, Any] = Field(default_factory=dict)
    branch: str = "main"
    actor: str = "agent"


class RelationPatchModel(BaseModel):
    """Правка связи."""

    predicate: str | None = None
    kind: str | None = None
    properties: dict[str, Any] = Field(default_factory=dict)
    branch: str = "main"
    actor: str = "agent"


class ElementPatchModel(BaseModel):
    """Правка паспорта элемента."""

    preferred_label: str | None = None
    definition: str | None = None
    status: str | None = None
    aliases: list[str] | None = None
    comment: str | None = None
    branch: str = "main"
    actor: str = "agent"


class BulkModel(BaseModel):
    """Массовая правка или метка."""

    uids: list[str] = Field(min_length=1)
    fields: dict[str, Any] = Field(default_factory=dict)
    tag: str | None = None
    untag: bool = False
    branch: str = "main"
    actor: str = "agent"


class BranchModel(BaseModel):
    """Создание ветки."""

    branch: str = Field(min_length=1)
    label: str | None = None
    actor: str = "agent"


class SnapshotModel(BaseModel):
    """Снимок модели."""

    label: str | None = None
    actor: str = "agent"


@router.post("/revisions/{revision_id}/relations")
def create_relation(revision_id: str, body: RelationModel) -> Any:
    """Создаёт связь и возвращает новую ревизию."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        return service.create_relation(revision_id, src=body.src, dst=body.dst, predicate=body.predicate,
                                       kind=body.kind, properties=body.properties, branch=body.branch,
                                       actor=body.actor)


@router.patch("/revisions/{revision_id}/relations/{edge_id}")
def edit_relation(revision_id: str, edge_id: str, body: RelationPatchModel) -> Any:
    """Меняет связь."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        return service.edit_relation(revision_id, edge_id, predicate=body.predicate, kind=body.kind,
                                     properties=body.properties, branch=body.branch, actor=body.actor)


@router.delete("/revisions/{revision_id}/relations/{edge_id}")
def delete_relation(revision_id: str, edge_id: str, branch: str = "main",
                    actor: str = "agent") -> Any:
    """Удаляет связь."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        return service.delete_relation(revision_id, edge_id, branch=branch, actor=actor)


@router.patch("/revisions/{revision_id}/elements/{uid}")
def patch_element(revision_id: str, uid: str, body: ElementPatchModel) -> Any:
    """Правит паспорт элемента (подпись, определение, статус, синонимы)."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        fields = {key: value for key, value in body.model_dump(exclude_none=True).items()
                  if key not in {"branch", "actor"}}
        return service.patch_element(revision_id, uid, fields=fields, branch=body.branch, actor=body.actor)


@router.post("/revisions/{revision_id}/bulk")
def bulk(revision_id: str, body: BulkModel) -> Any:
    """Массовая правка или метка выделения."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        return service.bulk(revision_id, uids=body.uids, fields=body.fields, tag=body.tag,
                            untag=body.untag, branch=body.branch, actor=body.actor)


@router.post("/revisions/{revision_id}/branch")
def create_branch(revision_id: str, body: BranchModel) -> Any:
    """Создаёт ветку от ревизии."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        return service.branch(revision_id, branch=body.branch, label=body.label, actor=body.actor)


@router.post("/revisions/{revision_id}/snapshot")
def create_snapshot(revision_id: str, body: SnapshotModel) -> Any:
    """Снимок ревизии."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        return service.snapshot(revision_id, label=body.label, actor=body.actor)


@router.post("/revisions/{revision_id}/restore")
def restore(revision_id: str, branch: str = Query(default="main"), actor: str = "agent") -> Any:
    """Восстанавливает ревизию как новую голову ветки."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        return service.restore(revision_id, branch=branch, actor=actor)


@router.post("/operations/{operation_id}/redo")
def redo_operation(operation_id: str, revision_id: str = Query(...), actor: str = "agent") -> Any:
    """Повторяет отменённую операцию правки на текущей ревизии."""
    with deps.session() as db:
        return deps.services(db)["editing"].redo(operation_id, revision_id=revision_id, actor=actor)


@router.get("/models/{model_id}/branches")
def branches(model_id: str) -> Any:
    """Ветки модели и их головы."""
    with deps.session() as db:
        service = deps.services(db)["editing"]
        items = service.branches(model_id)
        return {"branches": items, "count": len(items)}

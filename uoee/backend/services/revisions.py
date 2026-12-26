"""Ревизии IR: создание, загрузка, список, удаление (для undo)."""
from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any, Iterable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.core.identity import uuid7
from backend.db.models import IREdgeRow, IRObjectRow, Model, Revision
from backend.ir.models import IRDocument, IREdge, IRObject
from backend.services import document_cache, search


# Ревизии неизменяемы, поэтому документ кэшируется на время сессии: паспорт и
# повторные чтения иначе перезагружают всю ревизию на каждый запрос.
_CACHE_KEY = "uoee.revisions.cache"


@dataclass
class RevisionInfo:
    """Краткая информация о ревизии."""

    id: str
    model_id: str
    rev_no: int
    content_hash: str
    parent_revision_id: str | None
    branch: str
    native_ref: str
    created_at: str
    elements: int
    relations: int

    def to_dict(self) -> dict[str, Any]:
        """Сериализация для API."""
        return {
            "id": self.id,
            "model_id": self.model_id,
            "rev_no": self.rev_no,
            "content_hash": self.content_hash,
            "parent_revision_id": self.parent_revision_id,
            "branch": self.branch,
            "native_ref": self.native_ref,
            "created_at": self.created_at,
            "elements": self.elements,
            "relations": self.relations,
        }


def row_to_object(row: IRObjectRow, model_id: str = "") -> IRObject:
    """Восстанавливает объект IR из строки БД."""
    return IRObject(
        internal_uid=row.internal_uid,
        content_hash=row.content_hash,
        source_model_id=model_id or row.revision_id,
        source_revision_id=row.revision_id,
        native_id=row.native_id,
        native_type=row.native_type,
        canonical_type=row.canonical_type,
        semantic_profile=row.identity_key.split("|", 1)[0] or "rdf.rdfs",
        provenance_ref=row.provenance_ref,
        validation_status=row.validation_status,
        mapping_status=row.mapping_status,
        version=row.version,
        created_at=row.created_at.isoformat() if row.created_at else "",
        updated_at=row.updated_at.isoformat() if row.updated_at else "",
        signature=list(row.signature or []),
        deps_hard=list(row.deps_hard or []),
        deps_soft=list(row.deps_soft or []),
        role_flags=list(row.role_flags or []),
        payload=dict(row.payload or {}),
        namespace_id=row.namespace_id,
        identity_key=row.identity_key,
        preferred_label=row.preferred_label,
        alternative_labels=[],
        description=None,
        annotations=dict(row.annotations or {}),
        native_payload_ref=row.native_payload_ref,
    )


def row_to_edge(row: IREdgeRow) -> IREdge:
    """Восстанавливает ребро IR из строки БД."""
    return IREdge(
        edge_id=row.edge_id,
        kind=row.kind,
        src_uid=row.src_uid,
        dst_uid=row.dst_uid,
        native_predicate=row.native_predicate,
        interpretation=row.interpretation,
        provenance_ref=row.provenance_ref,
        properties=dict(row.properties or {}),
        weight=row.weight,
        participants=[],
    )


_OBJECT_COLUMNS = (
    IRObjectRow.internal_uid, IRObjectRow.revision_id, IRObjectRow.canonical_type,
    IRObjectRow.native_type, IRObjectRow.native_id, IRObjectRow.namespace_id,
    IRObjectRow.identity_key, IRObjectRow.preferred_label, IRObjectRow.payload,
    IRObjectRow.content_hash,
    IRObjectRow.annotations, IRObjectRow.deps_hard, IRObjectRow.deps_soft,
    IRObjectRow.signature, IRObjectRow.validation_status,
    IRObjectRow.mapping_status, IRObjectRow.role_flags, IRObjectRow.native_payload_ref,
    IRObjectRow.provenance_ref, IRObjectRow.version, IRObjectRow.created_at,
    IRObjectRow.updated_at,
)
_EDGE_COLUMNS = (
    IREdgeRow.edge_id, IREdgeRow.kind, IREdgeRow.src_uid, IREdgeRow.dst_uid,
    IREdgeRow.native_predicate, IREdgeRow.interpretation, IREdgeRow.properties,
    IREdgeRow.provenance_ref, IREdgeRow.weight, IREdgeRow.revision_id,
)


def _dedupe(values: Iterable[str]) -> list[str]:
    """Убирает повторы, сохраняя порядок (порядок должен быть устойчив к перенумерации)."""
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        if value not in seen:
            seen.add(value)
            result.append(value)
    return result


class RevisionStore:
    """Хранилище ревизий: одна ревизия = набор объектов и рёбер."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def create(self, *, model_id: str, objects: Iterable[IRObject], edges: Iterable[IREdge],
               native_ref: str = "", parent_revision_id: str | None = None,
               operation_id: str | None = None, actor: str = "agent", branch: str = "main",
               content_hash: str | None = None, revision_id: str | None = None,
               remap_uids: bool = False) -> RevisionInfo:
        """Создаёт ревизию и вставляет объекты/рёбра пакетно."""
        objects = list(objects)
        edges = list(edges)
        if remap_uids:
            # Сначала копии для БД и кэша, затем перенумерация на месте: вызывающий
            # код строит uid_map по своим объектам, а кэш документов не должен
            # меняться под ним.
            mapping = {obj.internal_uid: uuid7() for obj in objects}
            for obj in objects:
                obj.internal_uid = mapping[obj.internal_uid]
                obj.deps_hard = _dedupe(mapping.get(dep, dep) for dep in obj.deps_hard)
                obj.deps_soft = _dedupe(mapping.get(dep, dep) for dep in obj.deps_soft)
            for edge in edges:
                edge.edge_id = uuid7()
                edge.src_uid = mapping.get(edge.src_uid, edge.src_uid)
                edge.dst_uid = mapping.get(edge.dst_uid, edge.dst_uid)
                edge.participants = [mapping.get(uid, uid) for uid in edge.participants]
            objects = [replace(obj, deps_hard=list(obj.deps_hard), deps_soft=list(obj.deps_soft))
                       for obj in objects]
            edges = [replace(edge, participants=list(edge.participants)) for edge in edges]
        doc = IRDocument(revision_id=revision_id or uuid7(), objects=objects, edges=edges,
                         content_hash=content_hash or "")
        last_no = self.session.execute(
            select(Revision.rev_no).where(Revision.model_id == model_id).order_by(Revision.rev_no.desc()).limit(1)
        ).scalar_one_or_none()
        rev_no = (last_no or 0) + 1
        revision = Revision(
            id=doc.revision_id,
            model_id=model_id,
            parent_revision_id=parent_revision_id,
            rev_no=rev_no,
            content_hash=content_hash or doc.content_hash,
            native_ref=native_ref or doc.revision_id,
            created_by=actor,
            operation_id=operation_id,
            branch=branch,
        )
        self.session.add(revision)
        self.session.flush()
        self._inherit_source(model_id, parent_revision_id)
        if objects:
            self.session.execute(
                IRObjectRow.__table__.insert(),
                [
                    {
                        "internal_uid": obj.internal_uid,
                        "revision_id": doc.revision_id,
                        "canonical_type": obj.canonical_type,
                        "native_type": obj.native_type,
                        "native_id": obj.native_id,
                        "namespace_id": obj.namespace_id,
                        "identity_key": obj.identity_key,
                        "preferred_label": obj.preferred_label,
                        "payload": obj.payload,
                        "annotations": obj.annotations,
                        "deps_hard": obj.deps_hard,
                        "deps_soft": obj.deps_soft,
                        "signature": obj.signature,
                        "content_hash": obj.content_hash,
                        "validation_status": obj.validation_status,
                        "mapping_status": obj.mapping_status,
                        "role_flags": obj.role_flags,
                        "native_payload_ref": obj.native_payload_ref,
                        "provenance_ref": obj.provenance_ref,
                        "version": obj.version,
                    }
                    for obj in objects
                ],
            )
        cached = IRDocument(revision_id=doc.revision_id, objects=objects, edges=edges,
                            content_hash=content_hash or doc.content_hash)
        document_cache.put(doc.revision_id, cached)
        search.index_for(cached.objects, doc.revision_id)
        if edges:
            self.session.execute(
                IREdgeRow.__table__.insert(),
                [
                    {
                        "edge_id": edge.edge_id,
                        "revision_id": doc.revision_id,
                        "kind": edge.kind,
                        "src_uid": edge.src_uid,
                        "dst_uid": edge.dst_uid,
                        "native_predicate": edge.native_predicate,
                        "interpretation": edge.interpretation,
                        "properties": edge.properties,
                        "provenance_ref": edge.provenance_ref,
                        "weight": edge.weight,
                    }
                    for edge in edges
                ],
            )
        return RevisionInfo(id=doc.revision_id, model_id=model_id, rev_no=rev_no,
                            content_hash=doc.content_hash, parent_revision_id=parent_revision_id,
                            branch=branch, native_ref=revision.native_ref,
                            created_at=revision.created_at.isoformat() if revision.created_at else "",
                            elements=len(objects), relations=len(edges))

    def _inherit_source(self, model_id: str, parent_revision_id: str | None) -> None:
        """Производная модель наследует файл-источник предка (цепочка §12)."""
        model = self.session.get(Model, model_id)
        if model is None or model.source_id or not parent_revision_id:
            return
        parent = self.session.get(Revision, parent_revision_id)
        parent_model = self.session.get(Model, parent.model_id) if parent is not None else None
        if parent_model is not None and parent_model.source_id:
            model.source_id = parent_model.source_id
            self.session.flush()

    def load(self, revision_id: str) -> IRDocument:
        """Загружает ревизию как IR-документ."""
        return document_cache.document(revision_id, self._load)

    def _load(self, revision_id: str) -> IRDocument:
        # Строки читаются колонками, а не ORM-сущностями: на Large (100 000 узлов)
        # identity map сессии держал сотни мегабайт до самого закрытия.
        objects = self.session.execute(
            select(*_OBJECT_COLUMNS).where(IRObjectRow.revision_id == revision_id)
        ).all()
        edges = self.session.execute(
            select(*_EDGE_COLUMNS).where(IREdgeRow.revision_id == revision_id)
        ).all()
        revision = self.get(revision_id)
        model_id = revision.model_id if revision else ""
        return IRDocument(revision_id=revision_id,
                          objects=[row_to_object(r, model_id) for r in objects],
                          edges=[row_to_edge(r) for r in edges],
                          content_hash=revision.content_hash if revision else "")

    def require(self, revision_id: str) -> IRDocument:
        """Загружает ревизию или даёт UOEE-E2011 (404) для неизвестного идентификатора."""
        from backend.core.errors import err

        if self.get(revision_id) is None:
            raise err("UOEE-E2011", revision_id=revision_id)
        return self.load(revision_id)

    def get(self, revision_id: str) -> Revision | None:
        """Строка ревизии."""
        return self.session.get(Revision, revision_id)

    def latest(self, model_id: str, branch: str = "main") -> Revision | None:
        """Последняя ревизия модели в ветке."""
        return self.session.execute(
            select(Revision).where(Revision.model_id == model_id, Revision.branch == branch)
            .order_by(Revision.rev_no.desc()).limit(1)
        ).scalar_one_or_none()

    def list(self, model_id: str | None = None) -> list[RevisionInfo]:
        """Список ревизий (по модели или все)."""
        query = select(Revision).order_by(Revision.created_at.desc())
        if model_id:
            query = query.where(Revision.model_id == model_id)
        rows = self.session.execute(query).scalars().all()
        infos: list[RevisionInfo] = []
        for row in rows:
            elements = self.session.execute(
                select(IRObjectRow.internal_uid).where(IRObjectRow.revision_id == row.id).limit(1)
            ).scalar_one_or_none()
            infos.append(RevisionInfo(
                id=row.id, model_id=row.model_id, rev_no=row.rev_no, content_hash=row.content_hash,
                parent_revision_id=row.parent_revision_id, branch=row.branch, native_ref=row.native_ref,
                created_at=row.created_at.isoformat() if row.created_at else "", elements=1 if elements else 0,
                relations=0,
            ))
        return infos

    def index(self, revision_id: str):
        """Графовый индекс ревизии через общий кэш; неизвестная ревизия — UOEE-E2011."""
        from backend.core.errors import err

        cached = document_cache.peek_index(revision_id)
        if cached is not None:
            return cached
        if self.get(revision_id) is None:
            raise err("UOEE-E2011", revision_id=revision_id)
        return document_cache.index(revision_id, self._load)

    def delete(self, revision_id: str) -> None:
        """Удаляет ревизию вместе с объектами и рёбрами (для undo)."""
        self.session.execute(delete(IREdgeRow).where(IREdgeRow.revision_id == revision_id))
        self.session.execute(delete(IRObjectRow).where(IRObjectRow.revision_id == revision_id))
        self.session.execute(delete(Revision).where(Revision.id == revision_id))
        document_cache.evict(revision_id)

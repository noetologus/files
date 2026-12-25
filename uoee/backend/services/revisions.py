"""Ревизии IR: создание, загрузка, список, удаление (для undo)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.core.identity import uuid7
from backend.db.models import IREdgeRow, IRObjectRow, Revision
from backend.ir.models import IRDocument, IREdge, IRObject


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
        deps_hard=[],
        deps_soft=[],
        role_flags=list(row.role_flags or []),
        payload=dict(row.payload or {}),
        namespace_id=row.namespace_id,
        identity_key=row.identity_key,
        preferred_label=row.preferred_label,
        alternative_labels=[],
        description=None,
        annotations={},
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
            mapping = {obj.internal_uid: uuid7() for obj in objects}
            for obj in objects:
                obj.internal_uid = mapping[obj.internal_uid]
            for edge in edges:
                edge.src_uid = mapping.get(edge.src_uid, edge.src_uid)
                edge.dst_uid = mapping.get(edge.dst_uid, edge.dst_uid)
                edge.edge_id = uuid7()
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

    def load(self, revision_id: str) -> IRDocument:
        """Загружает ревизию как IR-документ."""
        objects = self.session.execute(
            select(IRObjectRow).where(IRObjectRow.revision_id == revision_id)
        ).scalars().all()
        edges = self.session.execute(
            select(IREdgeRow).where(IREdgeRow.revision_id == revision_id)
        ).scalars().all()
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

    def delete(self, revision_id: str) -> None:
        """Удаляет ревизию вместе с объектами и рёбрами (для undo)."""
        self.session.execute(delete(IREdgeRow).where(IREdgeRow.revision_id == revision_id))
        self.session.execute(delete(IRObjectRow).where(IRObjectRow.revision_id == revision_id))
        self.session.execute(delete(Revision).where(Revision.id == revision_id))

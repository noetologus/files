"""Правка графа и паспорта (§7): операции с changeset, новые ревизии, ветки, снимки."""
from __future__ import annotations

from dataclasses import replace
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.core.errors import err
from backend.services import namespaces
from backend.core.identity import uuid7
from backend.core.operations import invert_changeset
from backend.db.models import Revision
from backend.ir.models import IRDocument, IREdge, IRObject
from backend.services.operations import ApplyOutcome, OperationService, PreviewOutcome
from backend.services.revisions import RevisionStore

EDITABLE_OBJECT_FIELDS = ("preferred_label", "definition", "status", "aliases", "comment")


def _object_from_snapshot(data: dict[str, Any]) -> IRObject:
    """Восстанавливает объект IR из снимка изменения («до» в журнале)."""
    known = set(IRObject.__dataclass_fields__)
    return IRObject(**{key: value for key, value in data.items() if key in known})


class GraphEditService:
    """Мутации IR через двухфазные операции: preview → apply → undo."""

    def __init__(self, session: Session, revisions: RevisionStore,
                 operations: OperationService | None = None) -> None:
        self.session = session
        self.revisions = revisions
        self.operations = operations or OperationService(session)

    def create_relation(self, revision_id: str, *, src: str, dst: str, predicate: str,
                        kind: str = "rel", properties: dict[str, Any] | None = None,
                        branch: str = "main", actor: str = "agent") -> dict[str, Any]:
        """Создаёт ребро между элементами ревизии."""
        document = self.revisions.require(revision_id)
        if src not in {obj.internal_uid for obj in document.objects}:
            raise err("UOEE-E2002", detail=f"нет элемента {src}")
        if dst not in {obj.internal_uid for obj in document.objects}:
            raise err("UOEE-E2002", detail=f"нет элемента {dst}")
        natives = {obj.internal_uid: obj.native_id for obj in document.objects}
        edge = IREdge(edge_id=uuid7(), kind=kind, src_uid=src, dst_uid=dst,
                      native_predicate=predicate, interpretation="",
                      provenance_ref=uuid7(),
                      properties={**dict(properties or {}), "src_native": natives.get(src, ""),
                                  "dst_native": natives.get(dst, "")})
        result = self._commit(revision_id, document, changes=[self._change("edge_added", edge.edge_id,
                                                                           None, edge.to_dict())],
                              mutate=lambda doc: doc.edges.append(edge),
                              kind="graph.create_rel", branch=branch, actor=actor)
        result["edge_id"] = edge.edge_id
        return result

    def edit_relation(self, revision_id: str, edge_id: str, *, predicate: str | None = None,
                      kind: str | None = None, properties: dict[str, Any] | None = None,
                      branch: str = "main", actor: str = "agent") -> dict[str, Any]:
        """Меняет предикат, класс или свойства ребра."""
        document = self.revisions.require(revision_id)
        edge = self._edge(document, edge_id)
        before = edge.to_dict()
        updated = replace(edge, native_predicate=predicate or edge.native_predicate,
                          kind=kind or edge.kind,
                          properties={**edge.properties, **(properties or {})})

        def mutate(doc: IRDocument) -> None:
            doc.edges = [updated if item.edge_id == edge_id else item for item in doc.edges]

        result = self._commit(revision_id, document,
                              changes=[self._change("edge_edited", edge_id, before, updated.to_dict())],
                              mutate=mutate, kind="graph.edit_rel", branch=branch, actor=actor)
        result["edge_id"] = edge_id
        return result

    def delete_relation(self, revision_id: str, edge_id: str, *, branch: str = "main",
                        actor: str = "agent") -> dict[str, Any]:
        """Удаляет ребро."""
        document = self.revisions.require(revision_id)
        edge = self._edge(document, edge_id)
        result = self._commit(revision_id, document,
                              changes=[self._change("edge_removed", edge_id, edge.to_dict(), None)],
                              mutate=lambda doc: doc.__setattr__(
                                  "edges", [item for item in doc.edges if item.edge_id != edge_id]),
                              kind="graph.delete_rel", branch=branch, actor=actor)
        result["edge_id"] = edge_id
        return result

    def patch_element(self, revision_id: str, uid: str, *, fields: dict[str, Any],
                      branch: str = "main", actor: str = "agent") -> dict[str, Any]:
        """Правит паспорт элемента: подпись, определение, статус, синонимы, комментарий."""
        unknown = [key for key in fields if key not in EDITABLE_OBJECT_FIELDS]
        if unknown:
            raise err("UOEE-E2002", detail=f"поля не редактируются: {', '.join(unknown)}")
        document = self.revisions.require(revision_id)
        obj = self._object(document, uid)
        before = obj.to_dict()
        payload = dict(obj.payload)
        aliases = fields.get("aliases")
        if aliases is not None:
            payload["aliases"] = list(aliases)
        if "definition" in fields:
            payload["definition"] = fields["definition"]
        if "status" in fields:
            payload["status"] = fields["status"]
        if "comment" in fields:
            payload["comment"] = fields["comment"]
        updated = replace(obj, preferred_label=fields.get("preferred_label", obj.preferred_label),
                          payload=payload)

        def mutate(doc: IRDocument) -> None:
            doc.objects = [updated if item.internal_uid == uid else item for item in doc.objects]

        return self._commit(revision_id, document,
                            changes=[self._change("element_edited", uid, before, updated.to_dict())],
                            mutate=mutate, kind="passport.save", branch=branch, actor=actor)

    def bulk(self, revision_id: str, *, uids: list[str], fields: dict[str, Any] | None = None,
             tag: str | None = None, untag: bool = False, branch: str = "main",
             actor: str = "agent") -> dict[str, Any]:
        """Массовая правка или метка выбранных элементов."""
        if not uids:
            raise err("UOEE-E2002", detail="пустое выделение")
        document = self.revisions.require(revision_id)
        known = {obj.internal_uid for obj in document.objects}
        missing = [uid for uid in uids if uid not in known]
        if missing:
            raise err("UOEE-E2002", detail=f"нет элементов: {', '.join(missing[:5])}")
        if fields:
            unknown = [key for key in fields if key not in EDITABLE_OBJECT_FIELDS]
            if unknown:
                raise err("UOEE-E2002", detail=f"поля не редактируются: {', '.join(unknown)}")
        changes: list[dict[str, Any]] = []
        updated: list[IRObject] = []
        for obj in document.objects:
            if obj.internal_uid not in set(uids):
                updated.append(obj)
                continue
            payload = dict(obj.payload)
            if tag:
                tags = [item for item in payload.get("tags", []) if item != tag]
                if not untag:
                    tags.append(tag)
                payload["tags"] = tags
            for key, value in (fields or {}).items():
                if key == "aliases":
                    payload["aliases"] = list(value)
                elif key == "preferred_label":
                    pass
                else:
                    payload[key] = value
            new_obj = replace(obj, payload=payload,
                              preferred_label=(fields or {}).get("preferred_label", obj.preferred_label))
            changes.append(self._change("element_edited", obj.internal_uid, obj.to_dict(), new_obj.to_dict()))
            updated.append(new_obj)

        def mutate(doc: IRDocument) -> None:
            doc.objects = updated

        kind = "graph.bulk_tag" if tag else "graph.bulk_edit"
        return self._commit(revision_id, document, changes=changes, mutate=mutate, kind=kind,
                            branch=branch, actor=actor)

    def remove(self, revision_id: str, *, uids: list[str], branch: str = "main",
               actor: str = "agent") -> dict[str, Any]:
        """Удаление элементов операцией ревизии: снимок «до» полный, поэтому откат точен."""
        if not uids:
            raise err("UOEE-E2002", detail="пустой список на удаление")
        document = self.revisions.require(revision_id)
        by_uid = {obj.internal_uid: obj for obj in document.objects}
        missing = [uid for uid in uids if uid not in by_uid]
        if missing:
            raise err("UOEE-E2002", detail=f"нет элементов: {', '.join(missing[:5])}")
        targets = set(uids)
        dropped_edges = [edge for edge in document.edges
                         if edge.src_uid in targets or edge.dst_uid in targets]
        changes = [self._change("element_removed", uid, by_uid[uid].to_dict(), None) for uid in uids]
        changes.extend(self._change("edge_removed", edge.edge_id, edge.to_dict(), None)
                       for edge in dropped_edges)

        def mutate(doc: IRDocument) -> None:
            doc.objects = [obj for obj in doc.objects if obj.internal_uid not in targets]
            doc.edges = [edge for edge in doc.edges
                         if edge.src_uid not in targets and edge.dst_uid not in targets]

        result = self._commit(revision_id, document, changes=changes, mutate=mutate,
                              kind="graph.remove", branch=branch, actor=actor)
        result["removed"] = len(targets)
        result["dropped_edges"] = len(dropped_edges)
        result["loss_report"] = {"lossless": not dropped_edges,
                                 "summary": {"removed": len(targets), "edges": len(dropped_edges)},
                                 "items": [{"kind": "removed", "uid": uid} for uid in uids]}
        return result

    def rename_namespace(self, revision_id: str, *, source: str, target: str,
                         branch: str = "main", actor: str = "agent") -> dict[str, Any]:
        """Переименование пространства имён одной операцией ревизии (§11.2)."""
        document = self.revisions.require(revision_id)
        preview = namespaces.preview_rename(document, source=source, target=target)
        if preview["collisions"]:
            raise err("UOEE-E3002", namespace=preview["collisions"][0]["native_id"])
        updated, changed = namespaces.rename_objects(document.objects, source=source, target=target)

        def mutate(doc: IRDocument) -> None:
            doc.objects = updated

        return self._commit(revision_id, document,
                            changes=[{"change_type": "namespace_renamed", "target_uid": source,
                                      "before": source, "after": target, "count": changed}],
                            mutate=mutate, kind="namespace.rename", branch=branch, actor=actor,
                            extra={"source": source, "target": target, "renamed": changed})

    def branch(self, revision_id: str, *, branch: str, label: str | None = None,
               actor: str = "agent") -> dict[str, Any]:
        """Создаёт ветку от ревизии (копия содержимого в новой ветке)."""
        if not branch or branch in {"main", "module", "snapshot"}:
            raise err("UOEE-E2002", detail=f"недопустимое имя ветки {branch}")
        document = self.revisions.require(revision_id)
        return self._commit(revision_id, document, changes=[], mutate=lambda doc: None,
                            kind="operation.branch", branch=branch, actor=actor,
                            extra={"branch": branch, "label": label})

    def snapshot(self, revision_id: str, *, label: str | None = None,
                 actor: str = "agent") -> dict[str, Any]:
        """Снимок модели: неизменяемая копия ревизии в ветке snapshot."""
        document = self.revisions.require(revision_id)
        return self._commit(revision_id, document, changes=[], mutate=lambda doc: None,
                            kind="snapshot.create", branch="snapshot", actor=actor,
                            extra={"snapshot_label": label or ""})

    def restore(self, revision_id: str, *, branch: str = "main",
                actor: str = "agent") -> dict[str, Any]:
        """Восстанавливает содержимое ревизии как новую голову ветки."""
        document = self.revisions.require(revision_id)
        return self._commit(revision_id, document, changes=[], mutate=lambda doc: None,
                            kind="operation.restore", branch=branch, actor=actor)

    def _commit(self, revision_id: str, document: IRDocument, *, changes: list[dict[str, Any]],
                mutate: Any, kind: str, branch: str, actor: str,
                extra: dict[str, Any] | None = None) -> dict[str, Any]:
        row = self.revisions.get(revision_id)
        if row is None:
            raise err("UOEE-E2011", revision_id=revision_id)
        model_id = row.model_id
        operation = self.operations.create(kind=kind, params={"revision_id": revision_id, **(extra or {})},
                                           input_revisions=[revision_id], actor=actor)
        self.operations.preview(operation.id, lambda _row: PreviewOutcome(
            result={"revision_id": revision_id, "changes": len(changes), **(extra or {})},
            loss_report={"lossless": True, "items": [], "summary": {"stage": "preview"}},
            changes=changes,
        ))
        preview_hash = operation.preview_hash
        state: dict[str, Any] = {}

        def apply_fn(_row: Any, _preview: PreviewOutcome) -> ApplyOutcome:
            objects = [replace(obj) for obj in document.objects]
            edges = [replace(edge) for edge in document.edges]
            working = IRDocument(revision_id=document.revision_id, objects=objects, edges=edges)
            mutate(working)
            info = self.revisions.create(model_id=model_id, objects=working.objects, edges=working.edges,
                                         parent_revision_id=revision_id, operation_id=operation.id,
                                         actor=actor, branch=branch, remap_uids=True)
            uid_map = {old.internal_uid: new.internal_uid
                       for old, new in zip(document.objects, working.objects, strict=False)}
            state["revision"] = info.to_dict()
            state["uid_map"] = uid_map
            return ApplyOutcome(result={"revision_id": info.id, "uid_map": uid_map,
                                        "revision": info.to_dict()},
                                revision_id=info.id, changes=changes)

        applied = self.operations.apply(operation.id, preview_hash, apply_fn)
        payload = applied["result"]["applied"]
        return {
            "operation_id": operation.id,
            "revision_id": payload["revision_id"],
            "parent_revision_id": revision_id,
            "branch": branch,
            "changes": len(changes),
            "uid_map": payload["uid_map"],
            "preview_hash": preview_hash,
            "lossless": True,
            **(extra or {}),
        }

    @staticmethod
    def _change(change_type: str, element: str, before: Any, after: Any) -> dict[str, Any]:
        return {"change_type": change_type, "target_uid": element, "before": before, "after": after}

    @staticmethod
    def _object(document: IRDocument, uid: str) -> IRObject:
        for obj in document.objects:
            if obj.internal_uid == uid:
                return obj
        raise err("UOEE-E2002", detail=f"нет элемента {uid}")

    @staticmethod
    def _edge(document: IRDocument, edge_id: str) -> IREdge:
        for edge in document.edges:
            if edge.edge_id == edge_id:
                return edge
        raise err("UOEE-E2002", detail=f"нет связи {edge_id}")

    def undo(self, operation_id: str, *, actor: str = "agent") -> dict[str, Any]:
        """Откат операции: новая ревизия с содержимым родителя, история неизменяема."""
        operation = self.operations.get(operation_id)
        changes = self.operations.changes(operation_id)
        applied_revision = (operation.result or {}).get("revision_id")
        row = self.revisions.get(applied_revision or "")
        if row is None:
            raise err("UOEE-E2011", revision_id=applied_revision or "")
        parent_id = row.parent_revision_id or (operation.params or {}).get("revision_id")
        if not parent_id:
            raise err("UOEE-E2004", kind=operation.kind)
        parent = self.revisions.require(parent_id)
        inverse = invert_changeset([
            {"change_type": item.change_type, "target_uid": item.target_uid, "before": item.before,
             "after": item.after, "ordinal": item.ordinal}
            for item in changes
        ])
        result = self._commit(parent_id, parent, changes=inverse, mutate=lambda _doc: None,
                              kind="operation.undo", branch=row.branch, actor=actor,
                              extra={"undone_operation": operation_id})
        self.operations.undo(operation_id, lambda _row, _changes: None)
        result["undone_operation"] = operation_id
        return result

    def redo(self, operation_id: str, *, revision_id: str, actor: str = "agent") -> dict[str, Any]:
        """Повторяет отменённую операцию правки: применяет «после» к текущей ревизии."""
        operation = self.operations.get(operation_id)
        changes = self.operations.changes(operation_id)
        if not changes:
            raise err("UOEE-E2004", kind=operation.kind)
        document = self.revisions.require(revision_id)
        by_identity = {obj.identity_key: obj.internal_uid for obj in document.objects}
        by_native = {obj.native_id: obj.internal_uid for obj in document.objects}
        edges: list[IREdge] = [replace(edge) for edge in document.edges]
        objects = [replace(obj) for obj in document.objects]
        applied = 0
        for row in changes:
            after = row.after or {}
            if row.change_type == "edge_added":
                src = by_native.get(after.get("properties", {}).get("src_native", ""), after.get("src_uid"))
                dst = by_native.get(after.get("properties", {}).get("dst_native", ""), after.get("dst_uid"))
                if src not in by_identity.values() and src not in {obj.internal_uid for obj in objects}:
                    raise err("UOEE-E2004", kind="edge_added")
                edges.append(IREdge(edge_id=uuid7(), kind=after.get("kind", "rel"), src_uid=src, dst_uid=dst,
                                    native_predicate=after.get("native_predicate", ""),
                                    interpretation=after.get("interpretation", ""),
                                    provenance_ref=uuid7(), properties=dict(after.get("properties") or {})))
                applied += 1
            elif row.change_type == "edge_removed":
                snapshot = row.before or {}
                properties = dict(snapshot.get("properties") or {})
                src = by_native.get(properties.get("src_native", ""), snapshot.get("src_uid", ""))
                dst = by_native.get(properties.get("dst_native", ""), snapshot.get("dst_uid", ""))
                predicate = snapshot.get("native_predicate", "")
                edges = [edge for edge in edges
                         if not (edge.src_uid == src and edge.dst_uid == dst
                                 and edge.native_predicate == predicate)]
                applied += 1
            elif row.change_type == "element_removed":
                gone = (row.before or {}).get("identity_key", "")
                kept = [obj for obj in objects if obj.identity_key != gone]
                if len(kept) == len(objects):
                    raise err("UOEE-E2004", kind="element_removed")
                objects = kept
                applied += 1
            elif row.change_type == "element_added":
                snapshot = _object_from_snapshot(after)
                if snapshot.identity_key not in {obj.identity_key for obj in objects}:
                    objects.append(replace(snapshot, internal_uid=uuid7()))
                applied += 1
            elif row.change_type == "element_edited":
                uid = by_identity.get((after or {}).get("identity_key", ""))
                if uid is None:
                    raise err("UOEE-E2004", kind="element_edited")
                objects = [replace(obj, preferred_label=after.get("preferred_label", obj.preferred_label),
                                   payload=dict(after.get("payload") or obj.payload))
                           if obj.internal_uid == uid else obj for obj in objects]
                applied += 1
            else:
                raise err("UOEE-E2004", kind=row.change_type)
        if not applied:
            raise err("UOEE-E2004", kind=operation.kind)
        row = self.revisions.get(revision_id)
        info = self.revisions.create(model_id=row.model_id, objects=objects, edges=edges,
                                     parent_revision_id=revision_id, operation_id=operation_id,
                                     actor=actor, branch=row.branch, remap_uids=True)
        uid_map = {old.internal_uid: new.internal_uid
                   for old, new in zip(document.objects, objects, strict=False)}
        return {"operation_id": operation_id, "revision_id": info.id, "changes": applied,
                "uid_map": uid_map, "redo": True}

    def branches(self, model_id: str) -> list[dict[str, Any]]:
        """Ветки модели с головами."""
        rows = self.session.execute(
            select(Revision).where(Revision.model_id == model_id).order_by(Revision.rev_no.desc())
        ).scalars().all()
        heads: dict[str, dict[str, Any]] = {}
        for row in rows:
            heads.setdefault(row.branch, {"branch": row.branch, "head_revision_id": row.id,
                                          "rev_no": row.rev_no, "created_at": row.created_at.isoformat()
                                          if row.created_at else ""})
        return sorted(heads.values(), key=lambda item: item["branch"])

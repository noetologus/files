"""Правка графа, паспорта, веток и снимков (§7, §13) — Test N."""
from __future__ import annotations

import pytest

from backend.core.errors import UoeeError
from backend.db.models import Revision
from backend.services.editing import GraphEditService
from backend.services.operations import OperationService
from backend.services.revisions import RevisionStore


@pytest.fixture()
def editing(session):
    """Сервис правки поверх тестовой сессии."""
    return GraphEditService(session, RevisionStore(session), OperationService(session))


@pytest.fixture()
def two_classes(ttl_revision, session):
    """Ревизия с двумя классами: (revision_id, [uid1, uid2], model_id)."""
    document = RevisionStore(session).load(ttl_revision.revision_id)
    uids = [obj.internal_uid for obj in document.objects if obj.canonical_type == "Class"]
    return ttl_revision.revision_id, uids, ttl_revision.model_id


def test_create_relation_makes_new_revision(editing, two_classes, session) -> None:
    """Test N: связь создаётся в новой ревизии, uid перенумерованы."""
    revision_id, uids, model_id = two_classes
    result = editing.create_relation(revision_id, src=uids[0], dst=uids[1], predicate="ex:rel")
    assert result["parent_revision_id"] == revision_id
    assert result["changes"] == 1
    document = RevisionStore(session).require(result["revision_id"])
    added = [edge for edge in document.edges if edge.native_predicate == "ex:rel"]
    assert len(added) == 1
    assert added[0].src_uid in set(result["uid_map"].values())
    parent = RevisionStore(session).require(revision_id)
    assert len(result["uid_map"]) == len(parent.objects)
    assert len(set(result["uid_map"].values())) == len(result["uid_map"])
    assert set(result["uid_map"].values()) == {obj.internal_uid for obj in document.objects}


def test_edit_and_delete_relation(editing, two_classes, session) -> None:
    """Test N: связь правится и удаляется следующими ревизиями."""
    revision_id, uids, _ = two_classes
    created = editing.create_relation(revision_id, src=uids[0], dst=uids[1], predicate="ex:rel")
    document = RevisionStore(session).require(created["revision_id"])
    edge_id = next(edge.edge_id for edge in document.edges if edge.native_predicate == "ex:rel")
    edited = editing.edit_relation(created["revision_id"], edge_id, predicate="ex:other")
    assert edited["changes"] == 1
    after_edit = RevisionStore(session).require(edited["revision_id"])
    assert any(edge.native_predicate == "ex:other" for edge in after_edit.edges)
    target = next(edge.edge_id for edge in after_edit.edges if edge.native_predicate == "ex:other")
    deleted = editing.delete_relation(edited["revision_id"], target)
    assert deleted["changes"] == 1
    remaining = RevisionStore(session).require(deleted["revision_id"]).edges
    assert not any(edge.native_predicate == "ex:other" for edge in remaining)
    assert len(remaining) == len(after_edit.edges) - 1


def test_patch_element_keeps_payload(editing, two_classes, session) -> None:
    """Test N: правка паспорта меняет подпись и определение, payload сохраняется."""
    revision_id, uids, _ = two_classes
    result = editing.patch_element(revision_id, uids[0],
                                   fields={"preferred_label": "Новый класс", "definition": "Определение"})
    document = RevisionStore(session).require(result["revision_id"])
    new_uid = result["uid_map"][uids[0]]
    obj = next(item for item in document.objects if item.internal_uid == new_uid)
    assert obj.preferred_label == "Новый класс"
    assert obj.payload["definition"] == "Определение"


def test_patch_element_rejects_unknown_field(editing, two_classes) -> None:
    """Test N: неизвестное поле отвергается кодом UOEE-E2002."""
    revision_id, uids, _ = two_classes
    with pytest.raises(UoeeError) as error:
        editing.patch_element(revision_id, uids[0], fields={"canonical_type": "Class"})
    assert error.value.code == "UOEE-E2002"


def test_bulk_tag_and_untag(editing, two_classes, session) -> None:
    """Test N: массовая метка ставится и снимается."""
    revision_id, uids, _ = two_classes
    tagged = editing.bulk(revision_id, uids=uids[:1], tag="review")
    document = RevisionStore(session).require(tagged["revision_id"])
    obj = next(item for item in document.objects if item.internal_uid == tagged["uid_map"][uids[0]])
    assert obj.payload["tags"] == ["review"]
    untagged = editing.bulk(tagged["revision_id"], uids=[tagged["uid_map"][uids[0]]], tag="review", untag=True)
    document = RevisionStore(session).require(untagged["revision_id"])
    obj = next(item for item in document.objects
               if item.internal_uid == untagged["uid_map"][tagged["uid_map"][uids[0]]])
    assert obj.payload["tags"] == []


def test_branch_snapshot_restore(editing, two_classes, session) -> None:
    """Test N: ветка, снимок и восстановление дают ревизии в нужных ветках."""
    revision_id, _, model_id = two_classes
    branch = editing.branch(revision_id, branch="experiment")
    assert branch["branch"] == "experiment"
    snapshot = editing.snapshot(revision_id, label="до правок")
    assert snapshot["branch"] == "snapshot"
    restored = editing.restore(branch["revision_id"], branch="main")
    assert restored["branch"] == "main"
    rows = session.query(Revision).filter(Revision.model_id == model_id).all()
    assert {"main", "experiment", "snapshot"} <= {row.branch for row in rows}
    branches = editing.branches(model_id)
    assert {"main", "experiment", "snapshot"} <= {item["branch"] for item in branches}


def test_branch_rejects_reserved_name(editing, two_classes) -> None:
    """Test N: имена main/module/snapshot зарезервированы."""
    revision_id, _, _ = two_classes
    with pytest.raises(UoeeError) as error:
        editing.branch(revision_id, branch="main")
    assert error.value.code == "UOEE-E2002"


def test_edit_operation_is_undoable(client, imported) -> None:
    """Test N: откат создаёт новую ревизию, история правки сохраняется."""
    graph = client.get(f"/api/v1/revisions/{imported['revision_id']}/graph").json()
    classes = [node["id"] for node in graph["nodes"] if node["type"] == "Class"]
    created = client.post(f"/api/v1/revisions/{imported['revision_id']}/relations",
                          json={"src": classes[0], "dst": classes[1], "predicate": "ex:rel"})
    assert created.status_code == 200, created.text
    new_revision = created.json()["revision_id"]
    undo = client.post(f"/api/v1/operations/{created.json()['operation_id']}/undo")
    assert undo.status_code == 200, undo.text
    payload = undo.json()
    assert payload["revision_id"] != new_revision
    assert payload["changes"] == 1
    assert client.get(f"/api/v1/revisions/{new_revision}/graph").status_code == 200
    before = client.get(f"/api/v1/revisions/{imported['revision_id']}/graph").json()
    after = client.get(f"/api/v1/revisions/{payload['revision_id']}/graph").json()
    assert len(after["edges"]) == len(before["edges"])


def test_requires_loss_report_matches_spec_list() -> None:
    """I-7: отчёт о потерях требуется ровно для операций с потерей семантики."""
    from backend.core.operations import requires_loss_report

    for kind in ("extract", "compose", "export", "edit.delete", "branch.merge", "replace", "remove"):
        assert requires_loss_report(kind) is True, kind
    for kind in ("import", "validate", "edit.create", "snapshot", "branch.create"):
        assert requires_loss_report(kind) is False, kind

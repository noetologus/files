"""Импорт §7 и происхождение: 13 шагов, идемпотентность, ревизии, откат (Tests D, E, F)."""
from __future__ import annotations

import json

from sqlalchemy import select

from backend.db.models import Model, Source
from backend.services.extraction import ExtractionService
from backend.services.import_ import ImportOptions, ImportService
from backend.services.operations import OperationService
from backend.services.provenance import ProvenanceService
from backend.services.revisions import RevisionStore
from tests.conftest import OFN, TTL


def test_import_steps_and_counters(importer: ImportService) -> None:
    """Test D: импорт проходит шаги §7 и возвращает счётчики."""
    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    counters = result.counters
    for key in ("received", "bytes", "format_id", "adapter_id", "namespaces", "elements", "edges",
                "statements"):
        assert key in counters, key
    assert counters["elements"] >= 20
    assert result.loss_report["lossless"] is True
    assert result.revision_id and result.model_id and result.operation_id


def test_import_idempotent_by_content(importer: ImportService) -> None:
    """Test D: повторный импорт того же файла переиспользует ревизию."""
    first = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    second = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    assert second.revision_id == first.revision_id
    assert second.reused is True


def test_import_writes_source_and_provenance(importer: ImportService, session) -> None:
    """Test E: источник и цепочка происхождения записаны."""
    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    source = session.execute(select(Source).where(Source.id == result.source_id)).scalars().first()
    assert source.adapter_id == "rdf"
    chain = ProvenanceService(session).chain(result.revision_id)
    assert chain
    assert all(entry["entry_hash"] for entry in chain)
    verify = ProvenanceService(session).verify(result.revision_id)
    assert verify["valid"] is True
    assert verify["entries"] == len(chain)


def test_provenance_tamper_detected(importer: ImportService, session) -> None:
    """Test E: подмена записи ломает проверку цепочки."""
    from backend.db.models import ProvRecord

    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    record = session.query(ProvRecord).filter(ProvRecord.revision_id == result.revision_id).first()
    record.entry_hash = "0" * 64
    session.flush()
    assert ProvenanceService(session).verify(result.revision_id)["valid"] is False


def test_revision_chain_and_undo(importer: ImportService, session) -> None:
    """Test F: ревизия загружается, откат удаляет её и помечает операцию."""
    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    store = RevisionStore(session)
    document = store.load(result.revision_id)
    assert document.objects
    operations = OperationService(session)
    operations.undo(result.operation_id, lambda row, changes: store.delete(result.revision_id))
    assert store.get(result.revision_id) is None
    assert operations.get(result.operation_id).state == "ROLLED_BACK"


def test_model_cardinalities(importer: ImportService, session) -> None:
    """Test F: карточка модели содержит счётчики элементов и связей."""
    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    model = session.execute(select(Model).where(Model.id == result.model_id)).scalars().first()
    assert model is not None
    assert model.elements_count and model.elements_count >= 20
    assert model.profile in ("owl2.dl", "owl2.rl")


def test_two_formats_two_models(importer: ImportService) -> None:
    """Test D: разные форматы дают разные модели с общим профилем."""
    ttl = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    ofn = importer.import_bytes(OFN.encode("utf-8"), "eq.ofn")
    assert ttl.model_id != ofn.model_id
    assert ttl.adapter_id == "rdf"
    assert ofn.adapter_id == "owl-functional"


def test_export_service_roundtrip(importer: ImportService, session) -> None:
    """Test B: сервис экспорта подтверждает изоморфизм."""
    from backend.adapters.base import AdapterContext
    from backend.adapters.registry import AdapterRegistry
    from backend.archive.store import ObjectStore
    from backend.native.store import NativeStore
    from backend.services.export_ import ExportService

    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    store = RevisionStore(session)
    registry = AdapterRegistry(AdapterContext(archive=ObjectStore(), native=NativeStore(),
                                             ir_loader=store.load))
    exported = ExportService(store, registry).export(result.revision_id, "rdf.turtle")
    assert exported["roundtrip_checked"] is True
    assert exported["roundtrip_isomorphic"] is True
    assert exported["bytes"] > 0


def test_hidden_and_filter_views(importer: ImportService, session) -> None:
    """Test G: скрытие и фильтр не создают ревизий."""
    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    store = RevisionStore(session)
    extraction = ExtractionService(store, session)
    document = store.load(result.revision_id)
    hidden = extraction.hide(result.revision_id, [document.objects[0].internal_uid])
    assert len(hidden["hidden"]) == 1
    assert hidden["revision_created"] is False
    filtered = extraction.filter_view(result.revision_id, types=["Class"])
    assert 0 < filtered["nodes"] < len(document.objects)
    assert filtered["revision_created"] is False
    assert len(store.list(result.model_id)) == 1


def test_remove_operation_reports_losses(importer: ImportService, session) -> None:
    """Test G: удаление возвращает отчёт о потерях и меняет ревизию."""
    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl")
    store = RevisionStore(session)
    document = store.load(result.revision_id)
    classes = [obj.internal_uid for obj in document.objects if obj.canonical_type == "Class"]
    outcome = ExtractionService(store, session).remove(result.revision_id, classes[:1])
    assert outcome["loss_report"]["summary"]["removed"] == 1
    assert outcome["loss_report"]["lossless"] is False
    assert len(outcome["objects"]) == len(document.objects) - 1


def test_capability_reports_are_json(importer: ImportService) -> None:
    """Test C: отчёт о возможностях сериализуется в JSON."""
    from backend.api import deps

    for adapter in deps.registry().adapters():
        payload = json.dumps(adapter.capability_report().model_dump(), ensure_ascii=False)
        assert "formats" in payload


def test_source_sha256_recorded(importer: ImportService, session) -> None:
    """DoD 5: оригинал сохранён, sha256 совпадает с байтами файла."""
    import hashlib

    payload = TTL.encode("utf-8")
    result = importer.import_bytes(payload, "eq.ttl")
    source = session.execute(select(Source).where(Source.id == result.source_id)).scalars().first()
    assert source.sha256 == hashlib.sha256(payload).hexdigest()
    assert source.size == len(payload)
    assert source.object_key

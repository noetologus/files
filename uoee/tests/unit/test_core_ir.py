"""Юнит-тесты ядра: IR-сборка, идентичность, реестр ошибок, пороги."""
from __future__ import annotations

from backend.core.errors import UoeeError, err, error_registry
from backend.core.identity import uuid7
from backend.core.thresholds import BUDGETS, COVERAGE, LIMITS, QUALITY
from backend.ir.builder import IRBuilder, RawEdge, RawObject


def _object(native: str, kind: str = "Class", **payload) -> RawObject:
    return RawObject(canonical_type=kind, native_id=native, native_type="owl:Class",
                     payload=payload, preferred_label=native.split(":")[-1])


def test_builder_is_deterministic() -> None:
    """Одинаковый вход даёт одинаковый документ и одинаковый хеш."""
    def build() -> dict:
        builder = IRBuilder(source_model_id="m", source_revision_id="r", profile="owl2-dl",
                            prov_ref_factory=lambda _loc: "prov")
        builder.add(_object("ex:B"))
        builder.add(_object("ex:A"))
        builder.add_edge(RawEdge(kind="hierarchy", src="ex:A", dst="ex:B",
                                 native_predicate="rdfs:subClassOf"))
        return builder.build("r").document.to_dict()

    first, second = build(), build()
    assert first["content_hash"] == second["content_hash"]
    assert [item["native_id"] for item in first["objects"]] == \
        [item["native_id"] for item in second["objects"]]
    assert [item["native_id"] for item in first["objects"]] == ["ex:B", "ex:A"]
    assert len(first["edges"]) == len(second["edges"]) == 1
    assert first["edges"][0]["kind"] == "hierarchy"


def test_builder_links_dependencies() -> None:
    """Рёбра попадают в зависимости объекта-источника."""
    builder = IRBuilder(source_model_id="m", source_revision_id="r", profile="owl2-dl",
                        prov_ref_factory=lambda _loc: "prov")
    dependent = _object("ex:A")
    dependent.deps_hard = ["ex:B"]
    builder.add(dependent)
    builder.add(_object("ex:B"))
    builder.add_edge(RawEdge(kind="hierarchy", src="ex:A", dst="ex:B",
                             native_predicate="rdfs:subClassOf"))
    result = builder.build("r")
    document = result.document
    assert result.dangling == []
    assert len(document.edges) == 1
    source = next(item for item in document.objects if item.native_id == "ex:A")
    target = next(item for item in document.objects if item.native_id == "ex:B")
    assert target.internal_uid in source.deps_hard


def test_content_hash_changes_with_payload() -> None:
    """Изменение полезной нагрузки меняет хеш ревизии."""
    def build(definition: str) -> str:
        builder = IRBuilder(source_model_id="m", source_revision_id="r", profile="owl2-dl",
                            prov_ref_factory=lambda _loc: "prov")
        builder.add(_object("ex:A", definition=definition))
        return builder.build("r").document.content_hash

    assert build("первое") != build("второе")


def test_uuid7_is_time_ordered_and_unique() -> None:
    """uuid7 кодирует время: более поздняя метка даёт большую строку, дублей нет."""
    early = uuid7(timestamp_ms=1_700_000_000_000)
    late = uuid7(timestamp_ms=1_700_000_001_000)
    assert early < late
    values = [uuid7() for _ in range(200)]
    assert len(set(values)) == 200
    assert all(value[14] == "7" for value in values)


def test_error_registry_is_complete() -> None:
    """Каждый код реестра имеет http-статус, сообщение и справку."""
    registry = error_registry()
    assert len(registry) >= 60
    for code, spec in registry.items():
        assert code.startswith("UOEE-E"), code
        assert 400 <= spec.http <= 599, code
        assert spec.message_ru
        assert spec.help.startswith("help."), code


def test_error_formats_details() -> None:
    """Подстановка деталей в сообщение и неизвестный код."""
    error = err("UOEE-E1005", size=10, limit=5)
    assert isinstance(error, UoeeError)
    assert "10" in error.message and "5" in error.message
    assert error.http_status == 413
    try:
        err("UOEE-E9999")
    except KeyError:
        pass
    else:  # pragma: no cover
        raise AssertionError("неизвестный код должен падать")


def test_thresholds_have_documented_values() -> None:
    """Пороги §15.2, §15.3 и §17.3 заданы числами и в допустимых границах."""
    assert 0 < QUALITY.f1_min <= 1 and 0 < QUALITY.locality_min <= 1
    assert QUALITY.coverage_min == 1.0
    assert BUDGETS.import_10k_s == 3.0 and BUDGETS.search_p95_ms == 300
    assert BUDGETS.import_1m_s > BUDGETS.import_10k_s
    assert LIMITS.max_file_bytes == 512 * 1024 * 1024
    assert LIMITS.max_zip_ratio == 100 and LIMITS.max_zip_files == 20_000
    assert LIMITS.parser_timeout_s == 300 and LIMITS.worker_mem_mb == 2048
    assert LIMITS.allow_worker_network is False and LIMITS.allow_remote_contexts is False
    assert COVERAGE.core_lines >= COVERAGE.backend_lines
    assert COVERAGE.core_mutation >= COVERAGE.backend_mutation

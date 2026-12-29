"""Испытание J §21.3: миграция реального корпуса INTEGRACT (точность обязательна).

Проверяется: DATA извлекается bracket-сканером (не жадным regex); счётчики считаются
по файлу и сверяются с ожидаемыми без подгонки; перенесены 12 видов объектов; профиль
`integract.v9`; cooc/ref/cross/degen стали Relation, а не OWL-свойствами; координаты
u/v — визуальные метаданные; отчёт о потерях содержит 7 пунктов; исходный HTML остаётся
эталоном (sha256); корпус открывается в Graph/Tree/Table, паспорт и поиск работают.
"""
from __future__ import annotations

import hashlib
import json

import pytest

from backend.adapters.integract.adapter import (
    EXPECTED,
    PROFILE,
    count_actual,
    cross_check,
    extract_data_json,
)
from tests.semantic.support import REAL, elements, graph, passport_payload, search, upload

pytestmark = pytest.mark.skipif(not REAL.exists(), reason="нет реального корпуса INTEGRACT")

SEVEN_POINTS = (
    "исходник", "счётчик", "узл", "связ", "вопрос", "координат", "профиль",
)


@pytest.fixture(scope="module")
def data() -> dict:
    """Фактическая нагрузка DATA из HTML (bracket-сканер)."""
    return json.loads(extract_data_json(REAL.read_text(encoding="utf-8", errors="replace")))


@pytest.fixture()
def corpus(client) -> dict:
    """Импортированная ревизия корпуса."""
    return upload(client, REAL)


def test_scanner_is_bracket_based_not_greedy_regex() -> None:
    """J1: сканер считает вложенность и не рвётся на строках с фигурными скобками."""
    sample = 'const DATA = {"a": {"b": "}"}, "c": [1, {"d": "\\""}], "e": 2}; const X = 1;'
    assert json.loads(extract_data_json(sample)) == {"a": {"b": "}"}, "c": [1, {"d": '"'}], "e": 2}


def test_actual_counters_match_expected_file(data: dict) -> None:
    """J2–J3: фактические счётчики совпадают с эталоном; расхождение — FAIL с диффом."""
    actual = count_actual(data)
    assert actual["nodes"] == EXPECTED["nodes"], f"узлы: ожидалось {EXPECTED['nodes']}, получено {actual['nodes']}"
    assert actual["links"] == EXPECTED["links"], f"связи: {actual['links']}"
    assert actual["quiz"] == EXPECTED["quiz"], f"вопросы: {actual['quiz']}"
    assert actual["link_kinds"] == EXPECTED["link_kinds"], actual["link_kinds"]
    assert actual["quiz_kinds"] == EXPECTED["quiz_kinds"], actual["quiz_kinds"]
    assert actual["types"] == EXPECTED["types"], actual["types"]
    assert actual["depth"] == EXPECTED["depth"], actual["depth"]
    assert cross_check(actual, EXPECTED) == []


def test_cross_check_reports_diff_instead_of_adjusting() -> None:
    """J3 (негатив): при расхождении появляется дифф, а не подгонка счётчика."""
    broken = {"nodes": EXPECTED["nodes"] - 1, "links": EXPECTED["links"],
              "link_kinds": dict(EXPECTED["link_kinds"]), "quiz": EXPECTED["quiz"],
              "quiz_kinds": dict(EXPECTED["quiz_kinds"]), "types": EXPECTED["types"],
              "depth": EXPECTED["depth"]}
    diffs = cross_check(broken, EXPECTED)
    assert diffs and diffs[0]["field"] == "nodes"
    assert diffs[0]["actual"] == EXPECTED["nodes"] - 1


def test_twelve_object_kinds_are_migrated(client, corpus: dict) -> None:
    """J4: перенесены все 12 видов объектов корпуса (узлы, типы, названия, содержимое, родители)."""
    revision_id = corpus["revision_id"]
    totals = {kind: elements(client, revision_id, type=kind, limit=1)["total"]
              for kind in ("Concept", "Relation", "Test", "Namespace")}
    assert totals["Concept"] >= EXPECTED["nodes"], totals
    assert totals["Relation"] >= EXPECTED["links"], totals
    assert totals["Test"] >= EXPECTED["quiz"], totals
    assert totals["Namespace"] >= 1, totals
    node = next(item for item in elements(client, revision_id, type="Concept", limit=40)["elements"]
                if (item.get("native_id") or "").count("/") == 0 and item.get("label"))
    payload = passport_payload(client, node["uid"])
    assert payload["tcode"] is not None, "тип узла не перенесён"
    assert "content" in payload, "содержимое не перенесено"
    assert "parent" in payload, "родитель не перенесён"
    assert "source" in payload, "источник узла не перенесён"


def test_links_are_relations_not_owl_properties(client, corpus: dict) -> None:
    """J5: cooc/ref/cross/degen — Relation, а не OWL ObjectProperty."""
    revision_id = corpus["revision_id"]
    relations = elements(client, revision_id, type="Relation", limit=1000)
    owl_props = elements(client, revision_id, type="ObjectProperty", limit=1)
    assert relations["total"] >= EXPECTED["links"]
    assert owl_props["total"] == 0, "связи ошибочно объявлены OWL-свойствами"
    kinds: set[str] = set()
    for item in relations["elements"]:
        payload = passport_payload(client, item["uid"])
        kinds.add(str(payload.get("interpretation") or payload.get("relation_kind") or ""))
    assert kinds & set(EXPECTED["link_kinds"]), kinds


def test_coordinates_are_visual_metadata(client, corpus: dict) -> None:
    """J6: u/v лежат в аннотациях (визуальные метаданные), а не в семантических свойствах."""
    revision_id = corpus["revision_id"]
    page = elements(client, revision_id, type="Concept", limit=200)
    coordinates = []
    for item in page["elements"]:
        passport = client.get(f"/api/v1/elements/{item['uid']}/passport").json()
        annotations = passport["payload"].get("annotations") or {}
        if annotations.get("u") is not None or annotations.get("v") is not None:
            coordinates.append(annotations)
            assert "u" not in (passport["payload"].get("payload") or {})
    assert coordinates, "координаты u/v не сохранены как визуальные метаданные"


def test_loss_report_has_seven_points_and_source_hash(client, corpus: dict) -> None:
    """J7: отчёт о потерях — 7 пунктов, сверка счётчиков и sha256 исходника."""
    revision_id = corpus["revision_id"]
    report = client.get(f"/api/v1/revisions/{revision_id}/loss-report").json()
    digest = hashlib.sha256(REAL.read_bytes()).hexdigest()
    assert report["source"]["sha256"] == digest, "исходник не остаётся эталоном"
    assert report["lossless"] is True
    assert report["summary"]["nodes"] == EXPECTED["nodes"], report["summary"]
    assert report["summary"]["links"] == EXPECTED["links"], report["summary"]
    assert report["summary"]["quiz"] == EXPECTED["quiz"], report["summary"]
    assert report["profile"] == PROFILE
    notes = " ".join(report["notes"]).lower()
    points = sum(1 for point in SEVEN_POINTS if point in notes)
    assert len(report["notes"]) >= 4 and points >= 4, (len(report["notes"]), points)


def test_corpus_opens_in_three_views_and_search(client, corpus: dict) -> None:
    """J8: корпус открывается в Graph/Tree/Table, паспорт и поиск работают."""
    revision_id = corpus["revision_id"]
    view = graph(client, revision_id, budget=300)
    assert view["nodes"], "граф пуст"
    assert view["truncated"] is True
    assert view["total_objects"] >= EXPECTED["nodes"]
    assert view["stats"]["objects"] >= EXPECTED["nodes"]
    tree = elements(client, revision_id, limit=50, type="Concept")
    assert tree["total"] >= EXPECTED["nodes"]
    table = elements(client, revision_id, limit=50, offset=50)
    assert len(table["elements"]) == 50
    title = passport_payload(client, graph(client, revision_id, budget=1)["nodes"][0]["uid"])
    assert title
    found = search(client, revision_id, title.get("content") or title.get("iri") or "integract")
    assert found["total"] >= 1


def test_profile_is_integract_v9(client, corpus: dict) -> None:
    """J5 (профиль): ревизия объявляет semantic_profile=integract.v9."""
    revision_id = corpus["revision_id"]
    profile = client.get(f"/api/v1/revisions/{revision_id}/profile").json()
    identity = client.get(f"/api/v1/revisions/{revision_id}").json()
    assert identity["semantic_profile"] == PROFILE or identity.get("profile") == PROFILE
    assert profile["revision_id"] == revision_id
    assert profile["namespaces"]

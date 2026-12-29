"""Испытание F §21.2: валидация — 12 битых фикстур, классы ошибок, 4 независимых бейджа."""
from __future__ import annotations

import io
import time
from pathlib import Path

import pytest

from tests.semantic.support import FORMATS, NEGATIVE, media_type

# Фикстура → (HTTP-статус импорта, код ошибки) либо (200, код находки валидации).
EXPECTED = {
    "broken_01_syntax.ttl": (422, "UOEE-E1002"),
    "broken_02_syntax.owl": (422, "UOEE-E1002"),
    "broken_03_json.json": (422, "UOEE-E1002"),
    "broken_04_xxe.rdf": (422, "UOEE-E4004"),
    "broken_05_remote_context.jsonld": (422, "UOEE-E4006"),
    "broken_06_dangling.ttl": (200, "UOEE-E3001"),
    "broken_07_cycle_import.ttl": (200, "UOEE-E3005"),
    "broken_08_cardinality.ttl": (200, "UOEE-E3004"),
    "broken_09_empty.ttl": (400, "UOEE-E1004"),
    "broken_10_wrong_encoding.ttl": (422, "UOEE-E1002"),
    "broken_11_huge_depth.ttl": (200, "UOEE-E3012"),
    "broken_12_unknown_construct.ttl": (200, "UOEE-E1006"),
    "broken_13_zip_bomb.zip": (422, "UOEE-E4002"),
    "broken_14_zip_traversal.zip": (422, "UOEE-E4003"),
}


def import_negative(client, name: str):
    path = NEGATIVE / name
    response = client.post("/api/v1/imports", files={
        "file": (name, io.BytesIO(path.read_bytes()), media_type(path))})
    return response


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_broken_fixture_reports_expected_class(client, name):
    status, code = EXPECTED[name]
    started = time.perf_counter()
    response = import_negative(client, name)
    elapsed = time.perf_counter() - started
    assert elapsed < 10, f"{name}: импорт не уложился в бюджет времени ({elapsed:.1f}с)"
    assert response.status_code == status, (name, response.status_code, response.text[:300])
    payload = response.json()
    if status == 200:
        report = client.post("/api/v1/validation/run",
                             json={"revision_id": payload["revision_id"], "level": "all"}).json()
        codes = {item["code"] for item in report["findings"]}
        assert code in codes, (name, sorted(codes), [f["message_ru"] for f in report["findings"]])
        assert any(item["message_ru"] for item in report["findings"]), "сообщение обязано быть на русском"
    else:
        assert payload["code"] == code, (name, payload)
        assert payload["message"], f"{name}: пустое сообщение об ошибке"
        assert payload["trace_id"] and payload["element_refs"] is not None


@pytest.mark.parametrize("name", ["broken_06_dangling.ttl", "broken_08_cardinality.ttl",
                                  "broken_11_huge_depth.ttl", "broken_12_unknown_construct.ttl"])
def test_severity_matches_mechanism(client, name):
    imported = import_negative(client, name).json()
    report = client.post("/api/v1/validation/run",
                         json={"revision_id": imported["revision_id"], "level": "all"}).json()
    finding = next(item for item in report["findings"] if item["code"] == EXPECTED[name][1])
    assert finding["level"] in {f"L{index}" for index in range(12)}
    if finding["severity"] == "error":
        assert report["status"] == "invalid"
    else:
        assert report["status"] in ("warning", "invalid")


def test_four_badges_are_independent(client):
    imported = import_negative(client, "broken_06_dangling.ttl").json()
    report = client.post("/api/v1/validation/run",
                         json={"revision_id": imported["revision_id"], "level": "all"}).json()
    badges = report["badges"]
    assert set(badges) == {"structural", "logical_open_world", "constraint_closed_world", "data"}
    for mechanism, badge in badges.items():
        assert badge["mechanism"] == mechanism
        assert badge["levels"] and badge["engine"]
        assert isinstance(badge["findings"], int) and isinstance(badge["errors"], int)
    structural = badges["structural"]
    assert structural["findings"] >= 1, "висячая ссылка обязана попасть в бейдж структуры"
    assert badges["data"]["findings"] == 0 or badges["data"]["status"] != "valid"


def test_budget_badge_is_explicit_not_green(client):
    imported = import_negative(client, "broken_11_huge_depth.ttl").json()
    started = time.perf_counter()
    report = client.post("/api/v1/validation/run",
                         json={"revision_id": imported["revision_id"], "level": "all"}).json()
    assert time.perf_counter() - started < 15, "валидация глубокой иерархии обязана укладываться в бюджет"
    logical = report["badges"]["logical_open_world"]
    assert logical["engine"] == "бюджет L10"
    assert logical["status"] == "warning"
    assert any(item["code"] == "UOEE-E3012" for item in report["findings"])


def test_clean_model_is_valid_with_four_green_badges(client):
    path = FORMATS / "owl_full.owl"
    imported = client.post("/api/v1/imports", files={
        "file": ("owl_full.owl", io.BytesIO(path.read_bytes()), media_type(path))}).json()
    report = client.post("/api/v1/validation/run",
                         json={"revision_id": imported["revision_id"], "level": "all"}).json()
    assert report["status"] == "valid", [f["message_ru"] for f in report["findings"]]
    badges = report["badges"]
    assert badges["structural"]["status"] == "valid"
    assert badges["logical_open_world"]["status"] == "valid"
    assert badges["constraint_closed_world"]["status"] in ("valid", "not_run")
    if badges["constraint_closed_world"]["status"] == "valid":
        assert badges["constraint_closed_world"]["engine"] in ("pySHACL", "встроенные ограничения",
                                                               "встроенные ограничения, SHACL")
    assert badges["data"]["status"] == "warning", "L7 без контрольных запросов не может быть зелёным"
    assert {"L0", "L11"} <= set(report["covered"])
    assert len(report["covered"]) >= 12


def test_validation_is_repeatable(client):
    imported = import_negative(client, "broken_08_cardinality.ttl").json()
    body = {"revision_id": imported["revision_id"], "level": "all"}
    first = client.post("/api/v1/validation/run", json=body).json()
    second = client.post("/api/v1/validation/run", json=body).json()
    assert [(f["code"], f["level"]) for f in first["findings"]] == \
           [(f["code"], f["level"]) for f in second["findings"]]


def test_unknown_level_is_rejected(client):
    response = client.post("/api/v1/validation/run",
                           json={"revision_id": "нет-такой", "level": "L99"})
    assert response.status_code in (404, 422)
    assert response.json()["code"].startswith("UOEE-")

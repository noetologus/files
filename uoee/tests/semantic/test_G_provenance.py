"""Испытание G §21.2: происхождение элемент → файл → native_id → ревизия → утверждение.

Проверяется, что для каждого элемента восстановимы источник и хеш файла, native_id,
ревизия и операция, утверждение уровня statement и цепочка преобразований, а цепочка
хешей журнала проходит независимую проверку.
"""
from __future__ import annotations

import hashlib
import io

from tests.semantic.support import FIXTURES, passport_payload, upload

OWL = """@prefix ex: <http://example.org/prov#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Asset a owl:Class ; rdfs:label "Актив"@ru .
ex:Unit a owl:Class ; rdfs:subClassOf ex:Asset ; rdfs:label "Агрегат"@ru .
ex:owns a owl:ObjectProperty ; rdfs:domain ex:Asset ; rdfs:range ex:Unit .
"""


def _import(client, name: str, text: str) -> dict:
    """Импорт текстовой онтологии через API."""
    return client.post("/api/v1/imports", files={
        "file": (name, io.BytesIO(text.encode("utf-8")), "text/turtle")}).json()


def test_chain_element_to_statement(client) -> None:
    """G: у элемента есть файл, native_id, ревизия, операция и утверждение."""
    imported = _import(client, "prov.ttl", OWL)
    elements = client.get(f"/api/v1/revisions/{imported['revision_id']}/elements",
                          params={"type": "Class", "limit": 5}).json()["elements"]
    assert elements
    for item in elements:
        trace = client.get(f"/api/v1/elements/{item['uid']}/provenance").json()
        assert trace["found"] is True
        assert trace["source_id"] == imported["source_id"]
        assert trace["revision_id"] == imported["revision_id"]
        assert trace["operation_id"] == imported["operation_id"]
        assert trace["native_id"] == item["native_id"]
        assert trace["prov_id"] and len(trace["entry_hash"]) == 64
        assert trace["statements"], "утверждение уровня statement обязано восстановиться"
        for statement in trace["statements"]:
            assert statement["subject"] and statement["predicate"]
            assert statement["native_locator"]


def test_statement_element_points_to_itself(client) -> None:
    """G: для элемента-утверждения происхождение возвращает само утверждение."""
    imported = _import(client, "prov.ttl", OWL)
    statements = client.get(f"/api/v1/revisions/{imported['revision_id']}/elements",
                            params={"type": "Statement", "limit": 10}).json()["elements"]
    assert statements
    trace = client.get(f"/api/v1/elements/{statements[0]['uid']}/provenance").json()
    assert len(trace["statements"]) == 1
    payload = passport_payload(client, statements[0]["uid"])
    assert trace["statements"][0]["subject"] == payload["s"]
    assert trace["statements"][0]["predicate"] == payload["p"]


def test_source_sha256_and_native_locator(client) -> None:
    """G: хеш исходного файла совпадает с байтами оригинала, локатор — с native_id."""
    imported = _import(client, "prov.ttl", OWL)
    sources = client.get("/api/v1/sources").json()["sources"]
    source = next(item for item in sources if item["id"] == imported["source_id"])
    assert source["sha256"] == hashlib.sha256(OWL.encode("utf-8")).hexdigest()
    assert len(source["sha256"]) == 64
    elements = client.get(f"/api/v1/revisions/{imported['revision_id']}/elements",
                          params={"type": "Class", "limit": 3}).json()["elements"]
    for item in elements:
        trace = client.get(f"/api/v1/elements/{item['uid']}/provenance").json()
        assert item["native_id"] in trace["native_locator"] or trace["native_locator"].startswith("iri:")


def test_transformations_trail_grows_with_edits(client) -> None:
    """G: после правки цепочка показывает вторую ревизию и вторую операцию."""
    imported = _import(client, "prov.ttl", OWL)
    elements = client.get(f"/api/v1/revisions/{imported['revision_id']}/elements",
                          params={"type": "Class", "limit": 1}).json()["elements"]
    uid, native_id = elements[0]["uid"], elements[0]["native_id"]
    patched = client.patch(f"/api/v1/revisions/{imported['revision_id']}/elements/{uid}",
                           json={"preferred_label": "Актив (уточнён)"}).json()
    assert patched["revision_id"] != imported["revision_id"]
    new_uid = patched.get("uid") or uid
    trace = client.get(f"/api/v1/elements/{new_uid}/provenance").json()
    assert trace["found"] is True
    assert trace["statements"], "утверждения переносятся в новую ревизию"
    assert trace["native_id"] == native_id


def test_hash_chain_verification_is_independent(client) -> None:
    """G: проверка цепочки хешей не зависит от записи и проходит после двух импортов."""
    first = _import(client, "prov.ttl", OWL)
    _import(client, "prov2.ttl", OWL.replace("prov#", "prov2#"))
    verified = client.get("/api/v1/provenance/verify").json()
    assert verified["valid"] is True, verified
    assert verified["entries"] >= 2
    verified_one = client.get("/api/v1/provenance/verify",
                              params={"revision_id": first["revision_id"]}).json()
    assert verified_one["valid"] is True


def test_negative_fixture_keeps_origin(client) -> None:
    """G: у элемента из битого файла тоже есть происхождение — источник не теряется."""
    broken = FIXTURES / "negative" / "broken_06_dangling.ttl"
    imported = upload(client, broken)
    elements = client.get(f"/api/v1/revisions/{imported['revision_id']}/elements",
                          params={"limit": 5}).json()["elements"]
    assert elements
    trace = client.get(f"/api/v1/elements/{elements[0]['uid']}/provenance").json()
    assert trace["found"] is True
    assert trace["source_id"] == imported["source_id"]

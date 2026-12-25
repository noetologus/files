"""Реестр неподдерживаемых элементов §11.2: аксиомы вне профиля и пробелы адаптеров."""
from __future__ import annotations

import io

TTL = """@prefix ex: <http://example.org/gaps#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Asset a owl:Class ; rdfs:label "Актив"@ru .
ex:Unit a owl:Class ; rdfs:label "Агрегат"@ru .
ex:hasUnit a owl:ObjectProperty ; rdfs:domain ex:Asset ; rdfs:range ex:Unit .
ex:partOf a owl:ObjectProperty .
ex:chain a owl:ObjectProperty ;
  owl:propertyChainAxiom ( ex:partOf ex:hasUnit ) .
ex:Asset owl:disjointWith ex:Unit .
"""


def _import(client) -> dict:
    files = {"file": ("gaps.ttl", io.BytesIO(TTL.encode("utf-8")), "text/turtle")}
    response = client.post("/api/v1/imports", files=files)
    assert response.status_code == 200, response.text
    return response.json()


def test_unsupported_registry_lists_axioms_and_adapters(client) -> None:
    """Реестр показывает аксиому вне профиля и пробелы адаптеров с причиной и действием."""
    imported = _import(client)
    payload = client.get(f"/api/v1/revisions/{imported['revision_id']}/unsupported").json()
    assert payload["revision_id"] == imported["revision_id"]
    kinds = payload["by_kind"]
    assert kinds.get("adapter", 0) > 0, payload
    assert kinds.get("source", 0) == 1, payload
    constructs = payload["by_construct"]
    assert "owl:propertyChainAxiom" in constructs, constructs
    loss = next(item for item in payload["items"] if item["kind"] == "source")
    assert loss["construct"] == "owl:propertyChainAxiom"
    assert "не перенесена" in loss["reason_ru"]
    item = payload["items"][0]
    for field in ("kind", "construct", "reason_ru", "reason_en", "action_ru", "action_en", "severity"):
        assert item[field], field
    assert payload["count"] == len(payload["items"])


def test_unsupported_registry_is_stable(client) -> None:
    """Повторный запрос даёт тот же состав: реестр детерминирован."""
    imported = _import(client)
    first = client.get(f"/api/v1/revisions/{imported['revision_id']}/unsupported").json()
    second = client.get(f"/api/v1/revisions/{imported['revision_id']}/unsupported").json()
    assert first["by_construct"] == second["by_construct"]
    assert [item["uid"] for item in first["items"]] == [item["uid"] for item in second["items"]]


def test_unsupported_registry_respects_limit(client) -> None:
    """Лимит усечения соблюдается, флаг truncated отражает усечение."""
    imported = _import(client)
    payload = client.get(f"/api/v1/revisions/{imported['revision_id']}/unsupported",
                         params={"limit": 1}).json()
    assert len(payload["items"]) <= 1
    assert payload["truncated"] is (payload["count"] > 1)

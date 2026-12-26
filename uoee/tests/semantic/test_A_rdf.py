"""§21.2 A: импорт RDF 1.1 — исходник, утверждения, IR, граф, поиск, экспорт без потерь."""
from __future__ import annotations

import hashlib

import pytest
from rdflib import Graph
from rdflib.compare import isomorphic

from tests.semantic.support import FORMATS, elements, export, graph, search, upload


@pytest.fixture()
def imported(client):
    return upload(client, FORMATS / "rdf_mixed.ttl")


def test_original_source_is_stored_with_sha256(client, imported):
    digest = hashlib.sha256((FORMATS / "rdf_mixed.ttl").read_bytes()).hexdigest()
    sources = client.get("/api/v1/sources").json()["sources"]
    stored = next(item for item in sources if item["filename"] == "rdf_mixed.ttl")
    assert stored["sha256"] == digest
    assert stored["size"] == (FORMATS / "rdf_mixed.ttl").stat().st_size
    assert stored["id"] == imported["source_id"]
    revisions = client.get(f"/api/v1/models/{imported['model_id']}/revisions").json()["revisions"]
    assert imported["revision_id"] in {rev["id"] for rev in revisions}


def test_every_triple_becomes_statement(client, imported):
    source = Graph().parse(FORMATS / "rdf_mixed.ttl", format="turtle")
    counters = imported["counters"]
    assert counters["statements"] == len(source)
    assert counters["format_id"] == "rdf.turtle"
    assert counters["adapter_id"] == "rdf"
    assert imported["loss_report"]["summary"]["lost"] == 0
    assert imported["loss_report"]["lossless"] is True


def test_namespaces_are_real_iris(client, imported):
    namespaces = client.get(f"/api/v1/revisions/{imported['revision_id']}/namespaces").json()["namespaces"]
    iris = {item["iri"] for item in namespaces}
    assert "http://example.org/mixed#" in iris
    assert all(iri.startswith(("http://", "https://", "urn:")) for iri in iris)
    assert not any(iri.startswith(("stmt:", "ann:", "node:")) for iri in iris)


def test_ir_types_match_fixture(client, imported):
    page = elements(client, imported["revision_id"], limit=200)
    types = {item["type"] for item in page["elements"]}
    assert {"Class", "ObjectProperty", "Individual", "Statement"} <= types
    assert page["total"] >= imported["counters"]["elements"]


def test_graph_view_has_nodes_and_edges(client, imported):
    payload = graph(client, imported["revision_id"], limit=100)
    assert payload["nodes"], "граф пуст"
    assert payload["edges"], "рёбра не построены"
    node_ids = {node["id"] for node in payload["nodes"]}
    assert payload["edges"], "рёбра не построены"
    assert all(edge["source"] in node_ids and edge["target"] in node_ids
               for edge in payload["edges"][:20])


def test_search_finds_labelled_element(client, imported):
    hits = search(client, imported["revision_id"], "Актив")
    assert hits["results"], "поиск ничего не нашёл"
    assert any("Актив" in str(hit["label"]) for hit in hits["results"])


def test_export_turtle_is_isomorphic_to_source(client, imported):
    result = export(client, imported["revision_id"], "rdf.turtle")
    assert result["loss_report"]["lossless"] is True
    exported = Graph().parse(data=result["content"], format="turtle")
    source = Graph().parse(FORMATS / "rdf_mixed.ttl", format="turtle")
    assert isomorphic(exported, source)


def test_export_metadata_reports_checksum(client, imported):
    result = export(client, imported["revision_id"], "rdf.nquads")
    assert len(result["sha256"]) == 64
    assert result["format_id"] == "rdf.nquads"
    assert result["media_type"]

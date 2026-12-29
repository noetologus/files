"""§21.2 B: OWL 2 DL — аксиомы, ограничения, импорт, RL-профиль, отчёт о потерях."""
from __future__ import annotations

import pytest
from rdflib import Graph, OWL, RDF, RDFS

from tests.semantic.support import (FORMATS, elements, passport_payload, statement_triples,
                                    upload, validate)


@pytest.fixture()
def imported(client):
    return upload(client, FORMATS / "owl_full.owl")


@pytest.fixture()
def source() -> Graph:
    return Graph().parse(FORMATS / "owl_full.owl", format="xml")


def _types(client, revision_id: str) -> dict[str, int]:
    page = elements(client, revision_id, limit=400)
    counts: dict[str, int] = {}
    for item in page["elements"]:
        counts[item["type"]] = counts.get(item["type"], 0) + 1
    return counts


def test_declarations_survive(client, imported, source):
    counts = _types(client, imported["revision_id"])
    assert counts["Class"] == len(set(source.subjects(RDF.type, OWL.Class)))
    assert counts["ObjectProperty"] == len(set(source.subjects(RDF.type, OWL.ObjectProperty)))
    assert counts["DataProperty"] == len(set(source.subjects(RDF.type, OWL.DatatypeProperty)))
    assert counts["AnnotationProperty"] == len(set(source.subjects(RDF.type, OWL.AnnotationProperty)))
    named = {str(item) for item in source.subjects(RDF.type, OWL.NamedIndividual)}
    page = elements(client, imported["revision_id"], limit=400, type="Individual")
    natives = {item["native_id"] for item in page["elements"]}
    assert named <= natives, named - natives
    assert counts["Individual"] == len(natives)


def test_every_subclass_statement_is_kept(client, imported, source):
    triples = statement_triples(client, imported["revision_id"])
    kept = {(subject, obj) for subject, predicate, obj in triples if predicate.endswith("subClassOf")}
    named_declarations = {
        (str(subject), str(obj))
        for subject, obj in source.subject_objects(RDFS.subClassOf)
        if str(obj).startswith(("http://", "https://", "urn:"))
    }
    assert named_declarations, "в фикстуре нет явных subClassOf"
    assert named_declarations <= kept, named_declarations - kept


def test_restriction_is_structural_constraint(client, imported):
    page = elements(client, imported["revision_id"], limit=100, type="Constraint")
    assert page["total"] == 1, "ограничение Transformer someValuesFrom hasRating не спроецировано"
    item = page["elements"][0]
    payload = passport_payload(client, item["uid"])
    assert payload.get("kind") == "owl_restriction"
    assert payload.get("on_property", "").endswith("#hasRating")
    assert payload.get("quantifier") == "some_values_from"
    assert payload.get("filler", "").endswith("decimal")
    assert item["label"]


def test_all_disjoint_classes_make_members_pairwise_disjoint(client, imported):
    page = elements(client, imported["revision_id"], limit=100, type="Class")
    by_name = {item["native_id"]: item for item in page["elements"]}
    transformer = by_name["http://example.org/energy#Transformer"]
    payload = passport_payload(client, transformer["uid"])
    assert "http://example.org/energy#Substation" in payload.get("disjoint_with", [])


def test_import_declaration_is_dependency(client, imported):
    deps = client.get(f"/api/v1/revisions/{imported['revision_id']}/dependencies").json()
    assert "http://example.org/units" in deps["external"]
    assert "http://example.org/units" in {item["to"] for item in deps["unresolved"]}


def test_loss_report_is_complete_and_honest(client, imported, source):
    report = imported["loss_report"]
    assert report["summary"]["statements"] == len(source)
    assert report["summary"]["lost"] == 0
    assert report["lossless"] is True
    assert report["unknown_constructs"] == []
    assert report["native_ref"].startswith("rdf-")
    assert imported["counters"].get("unknown_constructs", 0) == len(report["unknown_constructs"])
    assert imported["counters"]["statements"] == len(source)


def test_rl_profile_is_covered_and_model_valid(client, imported):
    report = validate(client, imported["revision_id"], level="all")
    assert report["status"] == "valid", report["findings"][:3]
    assert "OWL 2 RL" in " ".join(report["covered"])
    assert {"L5", "L6", "L8"} <= set(report["covered"])


def test_negative_property_assertion_kept(client, imported):
    predicates = {predicate for _s, predicate, _o in statement_triples(client, imported["revision_id"])}
    assert any(predicate.endswith("#sourceIndividual") for predicate in predicates)
    assert any(predicate.endswith("#assertionProperty") for predicate in predicates)
    assert any(predicate.endswith("#targetIndividual") for predicate in predicates)

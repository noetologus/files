"""Экспорт RDF: реконструкция триплетов из IR и сериализация в целевой синтаксис."""
from __future__ import annotations

import hashlib
from typing import Any

from rdflib import Dataset, Graph, Literal, URIRef
from rdflib.namespace import OWL, RDF, RDFS, SKOS
from rdflib.util import from_n3

from backend.core.hashing import canonical_rdf_digest
from backend.ports.adapter import ExportArtifact

CHARACTERISTICS = {
    OWL.FunctionalProperty: "FunctionalObjectProperty",
    OWL.InverseFunctionalProperty: "InverseFunctionalObjectProperty",
    OWL.TransitiveProperty: "TransitiveObjectProperty",
    OWL.SymmetricProperty: "SymmetricObjectProperty",
    OWL.AsymmetricProperty: "AsymmetricObjectProperty",
    OWL.ReflexiveProperty: "ReflexiveObjectProperty",
    OWL.IrreflexiveProperty: "IrreflexiveObjectProperty",
}
AXIOM_PREDICATES = {
    RDFS.subClassOf: "SubClassOf",
    OWL.equivalentClass: "EquivalentClasses",
    OWL.disjointWith: "DisjointClasses",
    RDFS.subPropertyOf: "SubObjectPropertyOf",
    OWL.equivalentProperty: "EquivalentObjectProperties",
    OWL.inverseOf: "InverseObjectProperties",
    RDFS.domain: "ObjectPropertyDomain",
    RDFS.range: "ObjectPropertyRange",
}
QUAD_FORMATS = frozenset({"rdf.nquads", "rdf.trig"})
RDFLIB_FORMATS = {"rdf.turtle": "turtle", "rdf.ntriples": "nt", "rdf.nquads": "nquads",
                  "rdf.trig": "trig", "rdf.jsonld": "json-ld", "rdf.xml": "xml", "owl.rdfxml": "xml"}


def typed_triples(doc: Any) -> list[tuple[Any, Any, Any]]:
    from rdflib.util import from_n3

    triples: list[tuple[Any, Any, Any]] = []
    type_map = {"ObjectProperty": OWL.ObjectProperty, "DataProperty": OWL.DatatypeProperty,
                "AnnotationProperty": OWL.AnnotationProperty}
    axiom_pred = {value: key for key, value in AXIOM_PREDICATES.items()}
    for obj in doc.objects:
        payload = obj.payload
        if obj.canonical_type == "Class":
            iri = URIRef(payload.get("iri", obj.native_id))
            triples.append((iri, RDF.type, OWL.Class))
            if payload.get("deprecated"):
                triples.append((iri, OWL.deprecated, Literal(True)))
            for other in payload.get("equivalent_to", []):
                triples.append((iri, OWL.equivalentClass, URIRef(other)))
            for other in payload.get("disjoint_with", []):
                triples.append((iri, OWL.disjointWith, URIRef(other)))
        elif obj.canonical_type in type_map:
            iri = URIRef(payload.get("iri", obj.native_id))
            triples.append((iri, RDF.type, type_map[obj.canonical_type]))
            for dom in payload.get("domain", []):
                triples.append((iri, RDFS.domain, URIRef(dom)))
            for rng in payload.get("range", []):
                triples.append((iri, RDFS.range, URIRef(rng)))
            for characteristic in payload.get("characteristics", []):
                if characteristic in CHARACTERISTICS.values():
                    rdf_type = next(k for k, v in CHARACTERISTICS.items() if v == characteristic)
                    triples.append((iri, RDF.type, rdf_type))
        elif obj.canonical_type == "Individual":
            iri = URIRef(payload.get("iri", obj.native_id))
            for klass in payload.get("types", []):
                triples.append((iri, RDF.type, URIRef(klass)))
        elif obj.canonical_type == "Concept":
            iri = URIRef(payload.get("iri", obj.native_id))
            triples.append((iri, RDF.type, SKOS.Concept))
            if obj.preferred_label:
                triples.append((iri, SKOS.prefLabel, Literal(obj.preferred_label, lang="ru")))
        elif obj.canonical_type == "Axiom":
            axiom_type = payload.get("axiom_type")
            terms = payload.get("terms", [])
            if axiom_type in ("SubClassOf", "EquivalentClasses", "DisjointClasses", "SubObjectPropertyOf",
                              "EquivalentObjectProperties", "DisjointObjectProperties",
                              "InverseObjectProperties") and len(terms) >= 2:
                predicate = axiom_pred.get(axiom_type)
                if predicate is not None:
                    triples.append((from_n3(terms[0]), predicate, from_n3(terms[1])))
            elif axiom_type in ("ObjectPropertyDomain", "ObjectPropertyRange") and len(terms) >= 2:
                predicate = axiom_pred.get(axiom_type)
                if predicate is not None:
                    triples.append((from_n3(terms[0]), predicate, from_n3(terms[1])))
            elif axiom_type in CHARACTERISTICS.values() and terms:
                rdf_type = next(k for k, v in CHARACTERISTICS.items() if v == axiom_type)
                triples.append((from_n3(terms[0]), RDF.type, rdf_type))
        elif obj.canonical_type == "AnnotationAssertion":
            target = from_n3(payload["target"]) if payload["target"].startswith("<") else URIRef(payload["target"])
            predicate = URIRef(payload["property_iri"])
            value = payload["value"]
            literal = Literal(value, lang=payload.get("lang")) if isinstance(value, str) else Literal(value)
            triples.append((target, predicate, literal))
    for obj in doc.objects:
        if obj.preferred_label and obj.canonical_type in ("Class", "Individual"):
            triples.append((URIRef(obj.native_id), RDFS.label, Literal(obj.preferred_label, lang="ru")))
    return list(dict.fromkeys(triples))



def export_document(doc: Any, target_format: str) -> ExportArtifact:
    """Экспорт: приоритет — сохранённые утверждения, иначе реконструкция из IR."""
    statements = [o for o in doc.objects if o.canonical_type == "Statement"]
    graph: Graph = Graph()
    if statements:
        text = "\n".join(
            f"{o.payload['s']} {o.payload['p']} {o.payload['o']} ." for o in statements
        )
        graph.parse(data=text, format="nt")
    else:
        for s, p, o in typed_triples(doc):
            graph.add((s, p, o))
    rdf_format = RDFLIB_FORMATS.get(target_format, "turtle")
    if target_format in QUAD_FORMATS:
        dataset = Dataset()
        for s, p, o in graph:
            dataset.add((s, p, o))
        content = dataset.serialize(format="nquads" if target_format == "rdf.nquads" else "trig")
    else:
        content = graph.serialize(format=rdf_format)
    if isinstance(content, bytes):
        content = content.decode("utf-8")
    sha = hashlib.sha256(content.encode("utf-8")).hexdigest()
    return ExportArtifact(format_id=target_format, filename=f"export.{target_format.split('.')[-1]}",
                          content=content, sha256=sha, media_type="text/plain",
                          digest=canonical_rdf_digest(graph) if len(graph) else None)

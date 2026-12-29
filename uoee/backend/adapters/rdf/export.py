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
MEDIA_TYPES = {"rdf.turtle": "text/turtle", "rdf.ntriples": "application/n-triples",
               "rdf.nquads": "application/n-quads", "rdf.trig": "application/trig",
               "rdf.jsonld": "application/ld+json", "rdf.xml": "application/rdf+xml",
               "owl.rdfxml": "application/rdf+xml"}
EXTENSIONS = {"rdf.turtle": "ttl", "rdf.ntriples": "nt", "rdf.nquads": "nq", "rdf.trig": "trig",
              "rdf.jsonld": "jsonld", "rdf.xml": "rdf", "owl.rdfxml": "owl"}


def media_type_for(format_id: str) -> str:
    """MIME-тип артефакта: клиент не должен угадывать формат по расширению."""
    return MEDIA_TYPES.get(format_id, "text/plain")


def _term(value: str) -> Any:
    """Терм из payload: n3-строка (`<iri>`, литерал, bnode) или голый IRI функционального синтаксиса."""
    text = str(value)
    if text.startswith(("<", '"', "'", "_:")):
        return from_n3(text)
    return URIRef(text)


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
            terms = [_term(value) for value in payload.get("terms", [])]
            if axiom_type in ("SubClassOf", "EquivalentClasses", "DisjointClasses", "SubObjectPropertyOf",
                              "EquivalentObjectProperties", "DisjointObjectProperties",
                              "InverseObjectProperties") and len(terms) >= 2:
                predicate = axiom_pred.get(axiom_type)
                if predicate is not None:
                    triples.append((terms[0], predicate, terms[1]))
            elif axiom_type in ("ObjectPropertyDomain", "ObjectPropertyRange") and len(terms) >= 2:
                predicate = axiom_pred.get(axiom_type)
                if predicate is not None:
                    triples.append((terms[0], predicate, terms[1]))
            elif axiom_type in CHARACTERISTICS.values() and terms:
                rdf_type = next(k for k, v in CHARACTERISTICS.items() if v == axiom_type)
                triples.append((terms[0], RDF.type, rdf_type))
        elif obj.canonical_type == "AnnotationAssertion":
            target = _term(payload["target"])
            predicate = URIRef(payload["property_iri"])
            value = payload["value"]
            literal = Literal(value, lang=payload.get("lang")) if isinstance(value, str) else Literal(value)
            triples.append((target, predicate, literal))
    for obj in doc.objects:
        if obj.preferred_label and obj.canonical_type in ("Class", "Individual"):
            triples.append((URIRef(obj.native_id), RDFS.label, Literal(obj.preferred_label, lang="ru")))
    triples.extend(edge_triples(doc, triples))
    return list(dict.fromkeys(triples))


PREFIXES = {"rdf": RDF, "rdfs": RDFS, "owl": OWL, "skos": SKOS}


def predicate_iri(name: str) -> URIRef | None:
    """Разворачивает `rdfs:subClassOf` в IRI; неизвестный префикс — None."""
    if name.startswith("http://") or name.startswith("https://") or name.startswith("urn:"):
        return URIRef(name)
    prefix, _, local = name.partition(":")
    namespace = PREFIXES.get(prefix)
    return URIRef(f"{namespace}{local}") if namespace and local else None


def document_prefixes(doc: Any) -> dict[str, str]:
    """Префиксы из объектов Namespace ревизии — для разворачивания `ex:partOf`."""
    prefixes = {name: str(ns) for name, ns in PREFIXES.items()}
    for obj in doc.objects:
        if obj.canonical_type != "Namespace":
            continue
        iri = str(obj.payload.get("iri") or "")
        prefix = str(obj.payload.get("prefix") or "")
        if iri and prefix and prefix not in prefixes:
            prefixes[prefix] = iri
    return prefixes


def edge_triples(doc: Any, existing: list[tuple[Any, Any, Any]]) -> list[tuple[Any, Any, Any]]:
    """Триплеты для рёбер, не покрытых аксиомами и утверждениями.

    Модуль извлечения может содержать ребро иерархии без объекта-аксиомы
    (например, при замыкании только по потомкам). Без этой реконструкции
    экспорт молча терял `rdfs:subClassOf`, хотя ребро в модуле есть.
    """
    by_uid = {obj.internal_uid: obj for obj in doc.objects}
    present = {(str(s), str(p), str(o)) for s, p, o in existing}
    prefixes = document_prefixes(doc)
    result: list[tuple[Any, Any, Any]] = []
    for edge in doc.edges:
        src = by_uid.get(edge.src_uid)
        dst = by_uid.get(edge.dst_uid)
        if src is None or dst is None:
            continue
        raw = str(edge.native_predicate)
        prefix, _, local = raw.partition(":")
        predicate = URIRef(prefixes[prefix] + local) if prefix in prefixes and local else predicate_iri(raw)
        if predicate is None:
            continue
        triple = (str(src.native_id), str(predicate), str(dst.native_id))
        if triple in present:
            continue
        present.add(triple)
        result.append((URIRef(triple[0]), predicate, URIRef(triple[2])))
    return result



def document_graph(doc: Any) -> Graph:
    """Граф ревизии: утверждения приоритетны, рёбра без утверждений добавляются."""
    statements = [obj for obj in doc.objects if obj.canonical_type == "Statement"]
    graph: Graph = Graph()
    if statements:
        text = "\n".join(
            f"{obj.payload['s']} {obj.payload['p']} {obj.payload['o']} ." for obj in statements
        )
        graph.parse(data=text, format="nt")
    else:
        for triple in typed_triples(doc):
            graph.add(triple)
    for triple in edge_triples(doc, list(graph)):
        graph.add(triple)
    return graph


def export_document(doc: Any, target_format: str) -> ExportArtifact:
    """Экспорт: приоритет — сохранённые утверждения, иначе реконструкция из IR."""
    graph = document_graph(doc)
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
    return ExportArtifact(format_id=target_format,
                          filename=f"export.{EXTENSIONS.get(target_format, target_format.split('.')[-1])}",
                          content=content, sha256=sha, media_type=media_type_for(target_format),
                          digest=canonical_rdf_digest(graph) if len(graph) else None)

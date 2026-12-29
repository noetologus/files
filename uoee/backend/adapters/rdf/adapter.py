"""RDF-адаптер: Turtle, N-Triples, N-Quads, TriG, JSON-LD, RDF/XML (lossless)."""
from __future__ import annotations

import hashlib
from functools import lru_cache
import json
from typing import Any, Iterator

from rdflib import BNode, Dataset, Graph, Literal, URIRef
from rdflib.graph import DATASET_DEFAULT_GRAPH_ID
from rdflib.namespace import OWL, RDF, RDFS, SKOS, XSD

from backend.adapters.base import AdapterSpec, BaseAdapter, local_name, namespace_of
from backend.core.errors import err
from backend.core.hashing import canonical_rdf_digest
from backend.ir.builder import RawEdge, RawObject
from backend.ir.models import (
    payload_annotation_assertion,
    payload_axiom,
    payload_class,
    payload_property,
    payload_statement,
)
from backend.ports.adapter import (
    DependencyDecl,
    DetectResult,
    Diagnostic,
    ExportArtifact,
    InspectResult,
    LossItem,
    LossReport,
    ParseOptions,
    ParseResult,
    SourceRef,
    Statement,
    UnknownConstruct,
    ValidationRunModel,
)

FORMATS = {
    ".ttl": "rdf.turtle",
    ".turtle": "rdf.turtle",
    ".nt": "rdf.ntriples",
    ".nq": "rdf.nquads",
    ".trig": "rdf.trig",
    ".jsonld": "rdf.jsonld",
    ".json-ld": "rdf.jsonld",
    ".rdf": "rdf.xml",
    ".xml": "rdf.xml",
    ".owl": "owl.rdfxml",
}
RDFLIB_FORMATS = {
    "rdf.turtle": "turtle",
    "rdf.ntriples": "nt",
    "rdf.nquads": "nquads",
    "rdf.trig": "trig",
    "rdf.jsonld": "json-ld",
    "rdf.xml": "xml",
    "owl.rdfxml": "xml",
}
QUAD_FORMATS = frozenset({"rdf.nquads", "rdf.trig"})
BUILTIN_NS = (
    str(RDF),
    str(RDFS),
    str(OWL),
    str(XSD),
    str(SKOS),
    "http://www.w3.org/2000/01/rdf-schema#",
    "http://www.w3.org/2002/07/owl#",
)
AXIOM_PREDICATES = {
    RDFS.subClassOf: "SubClassOf",
    OWL.equivalentClass: "EquivalentClasses",
    OWL.disjointWith: "DisjointClasses",
    OWL.disjointUnionOf: "DisjointUnion",
    RDFS.subPropertyOf: "SubObjectPropertyOf",
    OWL.equivalentProperty: "EquivalentObjectProperties",
    OWL.inverseOf: "InverseObjectProperties",
    OWL.propertyDisjointWith: "DisjointObjectProperties",
    RDFS.domain: "ObjectPropertyDomain",
    RDFS.range: "ObjectPropertyRange",
}
LOSSY_PREDICATES = {
    OWL.propertyChainAxiom: "owl:propertyChainAxiom",
    OWL.hasKey: "owl:hasKey",
    OWL.unionOf: "owl:unionOf",
    OWL.intersectionOf: "owl:intersectionOf",
    OWL.complementOf: "owl:complementOf",
    OWL.oneOf: "owl:oneOf",
    OWL.members: "owl:members",
    OWL.onProperty: "owl:onProperty",
    OWL.withRestrictions: "owl:withRestrictions",
    OWL.qualifiedCardinality: "owl:qualifiedCardinality",
    OWL.minQualifiedCardinality: "owl:minQualifiedCardinality",
    OWL.maxQualifiedCardinality: "owl:maxQualifiedCardinality",
}
RESTRICTION_QUANTIFIERS = {
    OWL.someValuesFrom: ("some_values_from", False),
    OWL.allValuesFrom: ("all_values_from", False),
    OWL.hasValue: ("has_value", False),
    OWL.minCardinality: ("min_cardinality", True),
    OWL.maxCardinality: ("max_cardinality", True),
    OWL.cardinality: ("exact_cardinality", True),
    OWL.minQualifiedCardinality: ("min_cardinality", True),
    OWL.maxQualifiedCardinality: ("max_cardinality", True),
    OWL.qualifiedCardinality: ("exact_cardinality", True),
}
CHARACTERISTICS = {
    OWL.FunctionalProperty: "FunctionalObjectProperty",
    OWL.InverseFunctionalProperty: "InverseFunctionalObjectProperty",
    OWL.TransitiveProperty: "TransitiveObjectProperty",
    OWL.SymmetricProperty: "SymmetricObjectProperty",
    OWL.AsymmetricProperty: "AsymmetricObjectProperty",
    OWL.ReflexiveProperty: "ReflexiveObjectProperty",
    OWL.IrreflexiveProperty: "IrreflexiveObjectProperty",
}


@lru_cache(maxsize=262144)
def n3(term: Any) -> str:
    """N3-представление терма; кэш снимает повторную сериализацию термов."""
    return term.n3()


def o_kind(term: Any) -> str:
    """Вид объекта утверждения."""
    if isinstance(term, BNode):
        return "bnode"
    if isinstance(term, Literal):
        return "literal"
    return "iri"


def graph_names(graph: Graph) -> dict[tuple[Any, Any, Any], tuple[str, ...]]:
    """Имена графов для троек; пусто, если источник не квадовый."""
    return getattr(graph, "uoee_graph_names", {})


def flatten_dataset(dataset: Dataset) -> Graph:
    """Объединяет именованные графы в один, запоминая имена на каждую тройку."""
    graph = Graph()
    names: dict[tuple[Any, Any, Any], set[str]] = {}
    for s, p, o, context in dataset.quads((None, None, None, None)):
        triple = (s, p, o)
        graph.add(triple)
        identifier = getattr(context, "identifier", None)
        names.setdefault(triple, set()).add(
            str(identifier) if identifier is not None else DATASET_DEFAULT_GRAPH_ID)
    graph.uoee_graph_names = {key: tuple(sorted(value)) for key, value in names.items()}
    return graph


def triple_graph(graph: Graph, triple: tuple[Any, Any, Any]) -> str | None:
    """Первый (по алфавиту) именованный граф тройки."""
    names = graph_names(graph).get(triple)
    return sorted(names)[0] if names else None


class RdfAdapter(BaseAdapter):
    """Адаптер RDF-семейства: 6 синтаксисов + OWL/RDF/XML."""

    spec = AdapterSpec(
        id="rdf",
        version="1.0.0",
        formats=list(FORMATS.values()),
        standard_versions=["RDF 1.1", "RDF/XML", "Turtle 1.1", "N-Quads", "TriG", "JSON-LD 1.1", "OWL 2 (RDF)"],
        supported=["Class", "Individual", "ObjectProperty", "DataProperty", "AnnotationProperty",
                   "Statement", "Axiom", "AnnotationAssertion", "Concept", "Restriction"],
        partial=["DisjointUnion", "HasKey", "DatatypeDefinition"],
        unsupported=[],
        completeness=1.0,
        reverse_export="full",
        reasoning_profile="owl2.rl",
    )

    def __init__(self, ctx: Any) -> None:
        super().__init__(ctx)
        # native_ref → ключ кэша исходного графа: один разбор файла вместо трёх.
        self._native_alias: dict[str, str] = {}

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет синтаксис по расширению и содержимому."""
        suffix = "." + src.filename.rsplit(".", 1)[-1].lower() if "." in src.filename else ""
        by_ext = FORMATS.get(suffix)
        sample = self.text(src)[:4096].lstrip()
        if "dtmi:dtdl:context" in sample.lower():
            return DetectResult(
                format_id=by_ext or "rdf.jsonld",
                format_version=None,
                confidence=0.3,
                model_kind=self._model_kind(by_ext or "rdf.jsonld", sample),
                evidence=["контекст DTDL — документ относится к адаптеру dtdl"],
            )
        sniff = self._sniff(sample)
        if by_ext and sniff and by_ext != sniff:
            return DetectResult(
                format_id=by_ext,
                format_version=None,
                confidence=0.75,
                model_kind=self._model_kind(by_ext, sample),
                evidence=[f"расширение {suffix}", f"содержимое похоже на {sniff}"],
            )
        if by_ext:
            return DetectResult(format_id=by_ext, format_version=None, confidence=0.95,
                                model_kind=self._model_kind(by_ext, sample),
                                evidence=[f"расширение {suffix}", f"содержимое: {sniff or 'не определено'}"])
        if sniff:
            return DetectResult(format_id=sniff, format_version=None, confidence=0.7,
                                model_kind=self._model_kind(sniff, sample),
                                evidence=["определено по содержимому"])
        raise err("UOEE-E1001", format_id=src.filename)

    def _sniff(self, sample: str) -> str | None:
        if not sample:
            return None
        low = sample.lower()
        if low.startswith("<?xml") or "<rdf:rdf" in low:
            return "rdf.xml"
        if low.startswith("{") or low.startswith("["):
            return "rdf.jsonld"
        if "@prefix" in low or "@base" in low or low.startswith("prefix "):
            return "rdf.trig" if "{" in low.split("\n", 1)[-1] else "rdf.turtle"
        lines = [ln for ln in sample.splitlines() if ln.strip() and not ln.strip().startswith("#")]
        if lines and all(ln.strip().startswith(("<", "_:")) and ln.strip().endswith(".") for ln in lines[:5]):
            parts = lines[0].split()
            return "rdf.nquads" if len(parts) == 4 else "rdf.ntriples"
        if " a " in low or low.strip().endswith("."):
            return "rdf.turtle"
        return None

    def _model_kind(self, format_id: str, sample: str) -> str:
        low = sample.lower()
        if "owl:ontology" in low or "owl#ontology" in low or "disjointwith" in low:
            return "ontology"
        if "skos" in low:
            return "vocabulary"
        return "information_model"

    def native_ref_for(self, src: SourceRef) -> str:
        """Имя native-модели для источника: одно и то же при разборе и кэшировании."""
        return f"rdf-{src.sha256[:16]}"

    def _load_graph(self, src: SourceRef, format_id: str) -> Graph | Dataset:
        """Разбирает источник один раз: повторные вызовы берут граф из кэша.

        Без кэша один импорт разбирал файл трижды (осмотр, изолированный разбор,
        чтение native), что стоило около половины бюджета §15.2 на 10k триплетов.
        """
        key = f"source-{src.sha256}"
        cached = self.ctx.native.cached_graph(key)
        if cached is not None:
            return cached
        data = self.read_source(src)
        rdf_format = RDFLIB_FORMATS.get(format_id)
        if rdf_format is None:
            raise err("UOEE-E1001", format_id=format_id)
        graph: Graph | Dataset = Dataset() if format_id in QUAD_FORMATS else Graph()
        try:
            graph.parse(data=data, format=rdf_format, publicID=src.uri)
        except Exception as exc:  # noqa: BLE001 - конвертируем в доменную ошибку
            raise err("UOEE-E1002", line=1, detail=str(exc)[:300]) from exc
        self.ctx.native.cache_graph(key, graph)
        return graph

    def inspect_source(self, src: SourceRef) -> InspectResult:
        """Осмотр: пространства имён, оценка числа элементов, зависимости."""
        fmt = self.detect_format(src)
        graph = self._load_graph(src, fmt.format_id)
        self._native_alias[self.native_ref_for(src)] = f"source-{src.sha256}"
        while len(self._native_alias) > 32:
            self._native_alias.pop(next(iter(self._native_alias)))
        namespaces = sorted({str(ns) for ns in graph.namespaces() if ns})
        deps = sorted({str(o) for s, p, o in graph.triples((None, OWL.imports, None)) if isinstance(o, URIRef)})
        warnings: list[Diagnostic] = []
        if not len(graph):
            warnings.append(Diagnostic(code="UOEE-E1004", severity="warning",
                                       message_ru="Источник не содержит утверждений."))
        return InspectResult(files=1, namespaces=namespaces, estimated_elements=len(graph),
                             dependencies=deps, warnings=warnings)

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные источника: синтаксис, размер, дайджест."""
        fmt = self.detect_format(src)
        return {"format_id": fmt.format_id, "model_kind": fmt.model_kind, "size": src.size,
                "sha256": src.sha256, "declared_profile": src.declared_profile}

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult:
        """Разбор в native-модель (N-Quads) с сохранением без потерь."""
        fmt = self.detect_format(src)
        graph = self._load_graph(src, fmt.format_id)
        native_ref = self.native_ref_for(src)
        payload = graph.serialize(format="nquads" if isinstance(graph, Dataset) else "nt").encode("utf-8")
        self.ctx.native.save(native_ref, adapter_id=self.id, format_id=fmt.format_id,
                             media="application/n-quads", meta={"sha256": src.sha256, "triples": len(graph)},
                             payload=payload)
        triple_graph_view = flatten_dataset(graph) if isinstance(graph, Dataset) else graph
        self.ctx.native.cache_graph(native_ref, triple_graph_view)
        lossy = self._lossy_constructs(triple_graph_view)
        for item in lossy:
            self.add_diagnostic("UOEE-E1007", "warning",
                                f"Конструкция {item.construct_name} не перенесена в IR.",
                                element_refs=[item.construct_name], help_id="help.formats.unknown")
        unknown = self._unknown_constructs(triple_graph_view)
        for item in unknown:
            self.add_diagnostic("UOEE-E1006", "warning",
                                f"Неизвестная конструкция {item.construct_name} сохранена без потерь.",
                                help_id="help.formats.unknown")
        return ParseResult(native_model_ref=native_ref, elements_count=len(triple_graph_view),
                           statements_count=len(triple_graph_view), unknown_constructs=unknown,
                           lossy_constructs=lossy)

    def _lossy_constructs(self, graph: Graph) -> list[UnknownConstruct]:
        """Конструкции OWL, которые IR не представляет (основание §11.2)."""
        nodes = self._restriction_nodes(graph)
        counts: dict[str, int] = {}
        for s, p, _o in graph:
            if s in nodes:
                continue
            label = LOSSY_PREDICATES.get(p) if isinstance(p, URIRef) else None
            if label:
                counts[label] = counts.get(label, 0) + 1
        return [UnknownConstruct(construct=label, native_id=label,
                                 payload_ref=str(count), severity="warning")
                for label, count in sorted(counts.items())]

    def _unknown_constructs(self, graph: Graph) -> list[UnknownConstruct]:
        """Предикаты вне стандартных пространств имён, не объявленные в модели."""
        declared = {
            str(subject)
            for subject, _p, kind in graph.triples((None, RDF.type, None))
            if kind in (OWL.ObjectProperty, OWL.DatatypeProperty, OWL.AnnotationProperty, RDF.Property)
        }
        unknown: list[UnknownConstruct] = []
        seen: set[str] = set()
        for _s, p, o in graph:
            if not isinstance(p, URIRef):
                continue
            if str(p).startswith(BUILTIN_NS) or str(p) in (str(SKOS),) or str(p) in declared:
                continue
            key = str(p)
            if key not in seen:
                seen.add(key)
                unknown.append(UnknownConstruct(construct=key, native_id=key, severity="info"))
        return unknown[:200]

    def _graph(self, native_ref: str) -> Graph:
        """Возвращает граф троек; для квадовых форматов — объединение с именами графов."""
        cached = self.ctx.native.cached_graph(native_ref)
        if cached is not None:
            return cached
        alias = self._native_alias.get(native_ref)
        if alias:
            source = self.ctx.native.cached_graph(alias)
            if source is not None:
                view = flatten_dataset(source) if isinstance(source, Dataset) else source
                self.ctx.native.cache_graph(native_ref, view)
                return view
        record = self.ctx.native.load(native_ref)
        text = record.payload.decode("utf-8")
        if record.format_id in QUAD_FORMATS:
            dataset = Dataset()
            dataset.parse(data=text, format="nquads")
            graph = flatten_dataset(dataset)
        else:
            graph = Graph()
            graph.parse(data=text, format="nt")
        self.ctx.native.cache_graph(native_ref, graph)
        return graph

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Проверка native-модели: разбор и целостность."""
        try:
            graph = self._graph(native_ref)
        except Exception as exc:  # noqa: BLE001
            return ValidationRunModel(engine="rdflib", profile="rdf.rdfs", status="invalid",
                                      findings=[Diagnostic(code="UOEE-E1002", severity="error",
                                                           message_ru=f"Разбор не удался: {exc}")])
        findings: list[Diagnostic] = []
        if len(graph) == 0:
            findings.append(Diagnostic(code="UOEE-E1004", severity="warning",
                                       message_ru="Модель не содержит утверждений."))
        return ValidationRunModel(engine="rdflib", profile="rdf.rdfs",
                                  status="warning" if findings else "valid", findings=findings,
                                  covered_constructs=["RDF 1.1", "RDFS"], not_covered=["OWL DL"])

    def extract_dependencies(self, native_ref: str) -> list[DependencyDecl]:
        """Внешние зависимости: owl:imports и внешние IRI."""
        graph = self._graph(native_ref)
        deps: list[DependencyDecl] = []
        for _s, _p, o in graph.triples((None, OWL.imports, None)):
            if isinstance(o, URIRef):
                deps.append(DependencyDecl(target_iri=str(o), resolution="unresolved"))
        return sorted(deps, key=lambda d: d.target_iri)

    def iter_statements(self, native_ref: str) -> Iterator[Statement]:
        """Потоковый итератор утверждений (lossless)."""
        graph = self._graph(native_ref)
        for s, p, o in graph:
            graph_name = triple_graph(graph, (s, p, o))
            yield Statement(
                s=n3(s),
                p=n3(p),
                o=n3(o),
                o_kind=o_kind(o),
                datatype=str(o.datatype) if isinstance(o, Literal) and o.datatype else None,
                lang=str(o.language) if isinstance(o, Literal) and o.language else None,
                graph=graph_name,
            )

    def _annotation_maps(self, graph: Graph) -> dict[str, dict[str, list[str]]]:
        """Однопроходная выборка подписей/альтернатив/описаний вместо запроса на субъект."""
        maps: dict[str, dict[str, list[str]]] = {"label": {}, "alt": {}, "comment": {}}
        for key, predicate in (("label", RDFS.label), ("alt", SKOS.altLabel),
                               ("comment", RDFS.comment)):
            bucket = maps[key]
            for subject, value in graph.subject_objects(predicate):
                bucket.setdefault(str(subject), []).append(str(value))
        return maps

    def _annotations(self, graph: Graph, subject: Any,
                     maps: dict[str, dict[str, list[str]]] | None = None) -> dict[str, Any]:
        if maps is None:
            maps = self._annotation_maps(graph)
        key = str(subject)
        labels = maps["label"].get(key, ())
        alt = maps["alt"].get(key, ())
        comments = maps["comment"].get(key, ())
        return {
            "preferred_label": labels[0] if labels else None,
            "alternative_labels": sorted(set(alt)),
            "description": comments[0] if comments else None,
        }

    def _class_maps(self, graph: Graph) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
        equivalent: dict[str, list[str]] = {}
        disjoint: dict[str, list[str]] = {}
        for s, _p, o in graph.triples((None, OWL.equivalentClass, None)):
            equivalent.setdefault(str(s), []).append(str(o))
        for s, _p, o in graph.triples((None, OWL.disjointWith, None)):
            disjoint.setdefault(str(s), []).append(str(o))
            disjoint.setdefault(str(o), []).append(str(s))
        for node in self._all_disjoint_nodes(graph):
            members = [str(item) for item in graph.items(next(iter(graph.objects(node, OWL.members)), None))]
            for first in members:
                for second in members:
                    if first != second and second not in disjoint.setdefault(first, []):
                        disjoint[first].append(second)
        return equivalent, disjoint

    def _all_disjoint_nodes(self, graph: Graph) -> list[Any]:
        """Узлы AllDisjointClasses/AllDifferent: члены заданы списком owl:members."""
        kinds = (OWL.AllDisjointClasses, OWL.AllDifferent, OWL.AllDisjointProperties)
        return [node for kind in kinds for node in graph.subjects(RDF.type, kind)]

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проецирует RDF в IR: типизированные объекты + аксиомы + все утверждения."""
        graph = self._graph(native_ref)
        typed: dict[Any, set[Any]] = {}
        for s, _p, o in graph.triples((None, RDF.type, None)):
            typed.setdefault(s, set()).add(o)
        classes = {s for s, types in typed.items() if types & {OWL.Class, RDFS.Class}}
        properties = {
            s
            for s, types in typed.items()
            if types & {OWL.ObjectProperty, OWL.DatatypeProperty, OWL.AnnotationProperty, RDF.Property}
        }
        for s, p, o in graph:
            if p == RDFS.subClassOf:
                classes.add(s)
                if isinstance(o, URIRef):
                    classes.add(o)
            elif p in (RDFS.domain, RDFS.range) and isinstance(o, URIRef):
                classes.add(o)
        equivalent, disjoint = self._class_maps(graph)
        annotations = self._annotation_maps(graph)
        emitted: set[Any] = set()
        for subject, types in sorted(typed.items(), key=lambda item: str(item[0])):
            iri = str(subject)
            ann = self._annotations(graph, subject, annotations)
            if OWL.Ontology in types:
                yield RawObject(
                    canonical_type="Model",
                    native_id=iri,
                    native_type="owl:Ontology",
                    payload={"iri": iri, "label": ann["preferred_label"]},
                    namespace_iri=namespace_of(iri),
                    preferred_label=ann["preferred_label"] or local_name(iri),
                    description=ann["description"],
                    signature=[iri],
                    native_locator=f"iri:{iri}",
                )
                emitted.add(subject)
            elif subject in properties:
                kind = "object"
                if OWL.DatatypeProperty in types:
                    kind = "data"
                elif OWL.AnnotationProperty in types:
                    kind = "annotation"
                mapping = {"object": "ObjectProperty", "data": "DataProperty",
                           "annotation": "AnnotationProperty"}
                canonical = mapping[kind]
                chars = sorted(
                    name
                    for characteristic, name in CHARACTERISTICS.items()
                    if (subject, RDF.type, characteristic) in graph
                )
                yield RawObject(
                    canonical_type=canonical,
                    native_id=iri,
                    native_type=f"owl:{canonical}",
                    payload=payload_property(
                        iri,
                        kind,
                        domain=[str(o) for o in graph.objects(subject, RDFS.domain)],
                        range_=[str(o) for o in graph.objects(subject, RDFS.range)],
                        characteristics=chars,
                    ),
                    namespace_iri=namespace_of(iri),
                    preferred_label=ann["preferred_label"] or local_name(iri),
                    alternative_labels=ann["alternative_labels"],
                    description=ann["description"],
                    signature=[iri],
                    native_locator=f"iri:{iri}",
                )
                emitted.add(subject)
            elif subject in classes:
                yield RawObject(
                    canonical_type="Class",
                    native_id=iri,
                    native_type="owl:Class" if OWL.Class in types else "rdfs:Class",
                    payload=payload_class(iri, deprecated=(subject, OWL.deprecated, None) in graph,
                                          equivalent_to=equivalent.get(iri, []),
                                          disjoint_with=disjoint.get(iri, [])),
                    namespace_iri=namespace_of(iri),
                    preferred_label=ann["preferred_label"] or local_name(iri),
                    alternative_labels=ann["alternative_labels"],
                    description=ann["description"],
                    signature=[iri],
                    deps_hard=[str(o) for o in graph.objects(subject, RDFS.subClassOf) if isinstance(o, URIRef)],
                    native_locator=f"iri:{iri}",
                )
                emitted.add(subject)
            elif SKOS.Concept in types:
                yield RawObject(
                    canonical_type="Concept",
                    native_id=iri,
                    native_type="skos:Concept",
                    payload={"iri": iri, "scheme": [str(o) for o in graph.objects(subject, SKOS.inScheme)]},
                    namespace_iri=namespace_of(iri),
                    preferred_label=ann["preferred_label"] or local_name(iri),
                    alternative_labels=ann["alternative_labels"],
                    description=ann["description"],
                    signature=[iri],
                    native_locator=f"iri:{iri}",
                )
                emitted.add(subject)
            else:
                class_types = [str(t) for t in types if t not in (OWL.NamedIndividual,)]
                yield RawObject(
                    canonical_type="Individual",
                    native_id=iri,
                    native_type="owl:NamedIndividual",
                    payload={"iri": iri, "types": sorted(class_types)},
                    namespace_iri=namespace_of(iri),
                    preferred_label=ann["preferred_label"] or local_name(iri),
                    alternative_labels=ann["alternative_labels"],
                    description=ann["description"],
                    signature=[iri, *class_types],
                    deps_hard=class_types,
                    native_locator=f"iri:{iri}",
                )
                emitted.add(subject)
        yield from self._namespaces(graph)
        yield from self._axioms(graph)
        yield from self._restrictions(graph)
        yield from self._imports(graph)
        yield from self._annotation_assertions(graph, emitted)
        yield from self._statements(graph)
        yield from self._edges(graph, classes, properties)

    def _namespaces(self, graph: Graph) -> Iterator[RawObject]:
        seen: set[str] = set()
        for s in graph.subjects():
            ns = namespace_of(str(s))
            if not ns or ns in seen or ns.startswith(BUILTIN_NS):
                continue
            seen.add(ns)
            yield RawObject(
                canonical_type="Namespace",
                native_id=ns,
                native_type="rdfs:Namespace",
                payload={"iri": ns, "prefix": local_name(ns.rstrip("#/"))},
                namespace_iri=ns,
                preferred_label=ns,
                signature=[ns],
                native_locator=f"ns:{ns}",
            )

    def _axiom_id(self, axiom_type: str, terms: list[str]) -> str:
        digest = hashlib.sha256(f"{axiom_type}|{'|'.join(terms)}".encode()).hexdigest()[:24]
        return f"urn:uoee:axiom:{digest}"

    def _axioms(self, graph: Graph) -> Iterator[RawObject]:
        for s, p, o in graph:
            axiom_type = AXIOM_PREDICATES.get(p)
            if axiom_type is None:
                continue
            if isinstance(o, BNode):
                continue  # ограничения на bnode разбирает _restrictions(), дубль не нужен
            serialization = f"{axiom_type}({n3(s)} {n3(o)})"
            terms = [n3(s), n3(o)]
            yield RawObject(
                canonical_type="Axiom",
                native_id=self._axiom_id(axiom_type, terms),
                native_type=f"owl:{axiom_type}",
                payload=payload_axiom(axiom_type, terms, serialization),
                signature=[str(s), str(o)],
                deps_hard=[str(s), str(o)],
                namespace_iri=namespace_of(str(s)),
                native_locator=f"triple:{s.n3()} {p.n3()} {o.n3()}",
            )
        for characteristic, name in CHARACTERISTICS.items():
            for s, _p, _o in graph.triples((None, RDF.type, characteristic)):
                terms = [n3(s)]
                yield RawObject(
                    canonical_type="Axiom",
                    native_id=self._axiom_id(name, terms),
                    native_type=f"owl:{name}",
                    payload=payload_axiom(name, terms, f"{name}({n3(s)})"),
                    signature=[str(s)],
                    deps_hard=[str(s)],
                    namespace_iri=namespace_of(str(s)),
                    native_locator=f"triple:{s.n3()} a {name}",
                )

    def _restriction_nodes(self, graph: Graph) -> set[Any]:
        """bnode-узлы, разобранные структурно: ограничения, списки членов, пересечения."""
        nodes = {o for _s, _p, o in graph.triples((None, RDFS.subClassOf, None)) if isinstance(o, BNode)}
        nodes |= {o for _s, _p, o in graph.triples((None, RDF.type, None)) if isinstance(o, BNode)}
        nodes |= {o for _s, _p, o in graph.triples((None, OWL.intersectionOf, None)) if isinstance(o, BNode)}
        for node in self._all_disjoint_nodes(graph):
            nodes.add(node)
        return nodes

    def _restriction_view(self, graph: Graph, node: Any) -> dict[str, Any] | None:
        """Структурное описание ограничения: свойство, квантор, наполнитель, мощность."""
        prop = next(iter(graph.objects(node, OWL.onProperty)), None)
        if prop is None:
            return None
        view: dict[str, Any] = {"on_property": str(prop), "quantifier": None, "filler": None,
                                "cardinality": None, "qualified": False}
        for predicate, (name, numeric) in RESTRICTION_QUANTIFIERS.items():
            value = next(iter(graph.objects(node, predicate)), None)
            if value is None:
                continue
            view["quantifier"] = name
            if numeric:
                try:
                    view["cardinality"] = int(str(value))
                except ValueError:
                    return None
            else:
                view["filler"] = str(value)
            break
        qualified_class = next(iter(graph.objects(node, OWL.onClass)), None)
        qualified_data = next(iter(graph.objects(node, OWL.onDataRange)), None)
        if qualified_class is not None or qualified_data is not None:
            view["qualified"] = True
            view["filler"] = str(qualified_class or qualified_data)
        if view["quantifier"] is None:
            return None
        return view

    def _restrictions(self, graph: Graph) -> Iterator[RawObject]:
        """Ограничения OWL → `Constraint`: L8 получает структурные посылки, а не текст."""
        for subject, _p, node in graph.triples((None, RDFS.subClassOf, None)):
            if not isinstance(node, BNode):
                continue
            view = self._restriction_view(graph, node)
            if view is None:
                continue
            source = str(subject)
            payload = {
                "kind": "owl_restriction",
                "source_class": source,
                **view,
                "serialization": f"SubClassOf({n3(subject)} {view['quantifier']}({view['on_property']}"
                                 f"{' ' + view['filler'] if view['filler'] else ''}))",
            }
            terms = [source, view["on_property"], view["quantifier"],
                     str(view["cardinality"]) if view["cardinality"] is not None else str(view["filler"])]
            yield RawObject(
                canonical_type="Constraint",
                native_id=f"urn:uoee:restriction:{hashlib.sha256('|'.join(terms).encode()).hexdigest()[:24]}",
                native_type="owl:Restriction",
                payload=payload,
                preferred_label=f"{local_name(source)}: {local_name(view['on_property'])} {view['quantifier']}",
                signature=[source, view["on_property"]],
                deps_hard=[source, view["on_property"]] +
                          ([view["filler"]] if view["filler"] and view["filler"].startswith("http") else []),
                namespace_iri=namespace_of(source),
                native_locator=f"triple:{n3(subject)} rdfs:subClassOf {n3(node)}",
            )


    def _imports(self, graph: Graph) -> Iterator[RawObject]:
        from backend.ir.models import payload_import_dependency

        for _s, _p, o in graph.triples((None, OWL.imports, None)):
            if not isinstance(o, URIRef):
                continue
            yield RawObject(
                canonical_type="ImportDependency",
                native_id=f"import:{o}",
                native_type="owl:imports",
                payload=payload_import_dependency(str(o), "unresolved"),
                signature=[str(o)],
                native_locator=f"imports:{o}",
            )

    def _annotation_assertions(self, graph: Graph, emitted: set[Any]) -> Iterator[RawObject]:
        annotation_predicates = {RDFS.label, RDFS.comment, SKOS.altLabel, SKOS.prefLabel, OWL.versionInfo,
                                 OWL.deprecated}
        for s, p, o in graph:
            if p not in annotation_predicates:
                continue
            value = o.toPython() if isinstance(o, Literal) else str(o)
            labelled = p in (RDFS.label, SKOS.prefLabel)
            yield RawObject(
                canonical_type="AnnotationAssertion",
                native_id=f"ann:{s.n3()}|{p.n3()}|{o.n3()}",
                native_type="owl:AnnotationAssertion",
                payload=payload_annotation_assertion(
                    str(p), str(s), value, lang=str(o.language) if isinstance(o, Literal) and o.language else None
                ),
                preferred_label=str(value) if labelled else None,
                signature=[str(s), str(p)],
                deps_hard=[str(s)],
                namespace_iri=namespace_of(str(s)),
                native_locator=f"triple:{s.n3()} {p.n3()} {o.n3()}",
            )

    def _statements(self, graph: Graph) -> Iterator[RawObject]:
        for s, p, o in graph:
            yield RawObject(
                canonical_type="Statement",
                native_id=f"stmt:{s.n3()}|{p.n3()}|{o.n3()}",
                native_type="rdf:Statement",
                payload=payload_statement(
                    s.n3(), p.n3(), o.n3(), o_kind=o_kind(o),
                    datatype=str(o.datatype) if isinstance(o, Literal) and o.datatype else None,
                    lang=str(o.language) if isinstance(o, Literal) and o.language else None,
                    graph=triple_graph(graph, (s, p, o)),
                ),
                signature=[str(s), str(p)] if isinstance(p, URIRef) else [str(s)],
                deps_hard=[str(s)],
                role_flags=["imported"],
                namespace_iri=namespace_of(str(s)),
                native_locator=f"triple:{s.n3()} {p.n3()} {o.n3()}",
            )

    def _edges(self, graph: Graph, classes: set[Any], properties: set[Any]) -> Iterator[RawEdge]:
        for s, p, o in graph:
            if p == RDFS.subClassOf and isinstance(o, URIRef):
                yield RawEdge(kind="hierarchy", src=str(s), dst=str(o), native_predicate="rdfs:subClassOf",
                              interpretation="подкласс")
            elif p == RDFS.subPropertyOf and isinstance(o, URIRef):
                yield RawEdge(kind="hierarchy", src=str(s), dst=str(o), native_predicate="rdfs:subPropertyOf",
                              interpretation="подсвойство")
            elif p == RDF.type and o in classes:
                yield RawEdge(kind="inheritance", src=str(s), dst=str(o), native_predicate="rdf:type",
                              interpretation="экземпляр класса")
            elif p in (RDFS.domain, RDFS.range) and isinstance(o, URIRef):
                yield RawEdge(kind="logical_assertion", src=str(s), dst=str(o),
                              native_predicate="rdfs:domain" if p == RDFS.domain else "rdfs:range",
                              interpretation="домен/диапазон")
            elif p == OWL.imports and isinstance(o, URIRef):
                yield RawEdge(kind="dependency", src=str(s), dst=str(o), native_predicate="owl:imports",
                              interpretation="внешний импорт")
            elif p in (RDFS.seeAlso, OWL.sameAs) and isinstance(o, URIRef):
                yield RawEdge(kind="external_ref", src=str(s), dst=str(o), native_predicate=local_name(str(p)),
                              interpretation="внешняя ссылка")
            elif p in (SKOS.broader, SKOS.narrower) and isinstance(o, URIRef):
                yield RawEdge(kind="hierarchy", src=str(s), dst=str(o), native_predicate=f"skos:{local_name(str(p))}",
                              interpretation="иерархия понятий")
            elif p == SKOS.related and isinstance(o, URIRef):
                yield RawEdge(kind="semantic_relation", src=str(s), dst=str(o), native_predicate="skos:related",
                              interpretation="ассоциация")

    def _typed_triples(self, doc: Any) -> list[tuple[Any, Any, Any]]:
        from backend.adapters.rdf.export import typed_triples

        return typed_triples(doc)

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт: приоритет — сохранённые утверждения, иначе реконструкция из IR."""
        from backend.adapters.rdf.export import export_document

        return export_document(self.ir_document(ir_revision), target_format)

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport:
        """Отчёт о потерях: RDF-слой утверждений сохраняет всё, потери — только явные."""
        record = self.ctx.native.load(native_ref)
        triples = int(record.meta.get("triples", 0))
        items: list[LossItem] = []
        notes = ["Все утверждения сохранены объектами Statement (lossless-слой).",
                 "Профиль вывода — OWL 2 RL; аксиомы вне RL помечаются not_covered при валидации."]
        if triples == 0:
            items.append(LossItem(category="empty_source", detail="Источник не содержит утверждений.",
                                  criticality="high"))
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=not items, items=items,
                          summary={"statements": triples, "preserved": triples, "lost": 0}, notes=notes)

    def diagnostics_after_parse(self) -> list[Diagnostic]:
        """Диагностики после разбора (для API импорта)."""
        return self.diagnostics()

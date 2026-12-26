"""Canonical IR v1: 32 типа, 24 поля, 10 классов рёбер (§3)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Iterable, Iterator

from backend.core.errors import err
from backend.core.hashing import hash_canonical
from backend.core.identity import content_hash as object_content_hash
from backend.core.identity import semantic_material
from backend.core.identity import identity_key as make_identity_key
from backend.core.identity import revision_hash, uuid7

IR_VERSION = "1.0"

STRUCTURE_TYPES = ("Model", "Namespace", "Module", "ImportDependency")
SEMANTIC_TYPES = ("Class", "Individual", "Concept", "ObjectProperty", "DataProperty",
                  "AnnotationProperty", "Relation", "Statement")
LOGIC_TYPES = ("Axiom", "Constraint", "Rule", "Shape")
ANNOTATION_TYPES = ("AnnotationAssertion",)
BEHAVIORAL_TYPES = ("Event", "Process", "State", "Function", "Action", "DataBinding")
ENGINEERING_TYPES = ("Mapping", "Evidence", "ProvenanceRecord", "Diagnostic", "ValidationRun",
                     "ChangeSet", "Operation", "Test", "ControlQuery")
CANONICAL_TYPES: tuple[str, ...] = (
    STRUCTURE_TYPES + SEMANTIC_TYPES + LOGIC_TYPES + ANNOTATION_TYPES + BEHAVIORAL_TYPES + ENGINEERING_TYPES
)
EDGE_KINDS: tuple[str, ...] = ("hierarchy", "inheritance", "semantic_relation", "logical_assertion",
                               "external_ref", "dependency", "constraint", "mapping", "provenance", "temporal")
SEMANTIC_PROFILES: tuple[str, ...] = ("owl2.dl", "owl2.rl", "rdf.rdfs", "shacl", "dtdl.v3",
                                      "jsonschema.2020-12", "csv.tabular", "xlsx.tabular",
                                      "cim.iec61970", "integract.v9", "uoee.custom")
ROLE_FLAGS: tuple[str, ...] = ("boundary", "stub", "deprecated", "excluded", "imported", "inferred")
VALIDATION_STATUSES: tuple[str, ...] = ("unknown", "valid", "warning", "invalid")
MAPPING_STATUSES: tuple[str, ...] = ("unmapped", "candidate", "mapped", "conflicted")
MAPPING_TYPES: tuple[str, ...] = ("Equivalent", "SubClassOf", "SuperClassOf", "Related", "Disjoint",
                                  "ExactMapping", "TransformationMapping", "ManualMapping", "Unresolved")
AXIOM_TYPES: tuple[str, ...] = (
    "SubClassOf", "EquivalentClasses", "DisjointClasses", "DisjointUnion", "SubObjectPropertyOf",
    "EquivalentObjectProperties", "DisjointObjectProperties", "InverseObjectProperties",
    "ObjectPropertyDomain", "ObjectPropertyRange", "SubDataPropertyOf", "DataPropertyDomain",
    "DataPropertyRange", "FunctionalObjectProperty", "InverseFunctionalObjectProperty",
    "TransitiveObjectProperty", "SymmetricObjectProperty", "AsymmetricObjectProperty",
    "ReflexiveObjectProperty", "IrreflexiveObjectProperty", "ClassAssertion", "ObjectPropertyAssertion",
    "DataPropertyAssertion", "NegativeObjectPropertyAssertion", "NegativeDataPropertyAssertion",
    "DatatypeDefinition", "HasKey", "Declaration", "Restriction")


def now_iso() -> str:
    """Текущая метка времени ISO-8601 в UTC."""
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


@dataclass
class IRObject:
    """Объект IR: 24 поля контракта."""

    internal_uid: str
    content_hash: str
    source_model_id: str
    source_revision_id: str
    native_id: str
    native_type: str
    canonical_type: str
    semantic_profile: str
    provenance_ref: str
    validation_status: str
    mapping_status: str
    version: int
    created_at: str
    updated_at: str
    signature: list[str] = field(default_factory=list)
    deps_hard: list[str] = field(default_factory=list)
    deps_soft: list[str] = field(default_factory=list)
    role_flags: list[str] = field(default_factory=list)
    payload: dict[str, Any] = field(default_factory=dict)
    namespace_id: str | None = None
    identity_key: str = ""
    preferred_label: str | None = None
    alternative_labels: list[str] = field(default_factory=list)
    description: str | None = None
    annotations: dict[str, Any] = field(default_factory=dict)
    native_payload_ref: str | None = None

    def to_dict(self) -> dict[str, Any]:
        """Сериализация в JSON по контракту."""
        return {
            "internal_uid": self.internal_uid,
            "content_hash": self.content_hash,
            "source_model_id": self.source_model_id,
            "source_revision_id": self.source_revision_id,
            "native_id": self.native_id,
            "native_type": self.native_type,
            "canonical_type": self.canonical_type,
            "namespace_id": self.namespace_id,
            "identity_key": self.identity_key,
            "preferred_label": self.preferred_label,
            "alternative_labels": list(self.alternative_labels),
            "description": self.description,
            "annotations": dict(self.annotations),
            "native_payload_ref": self.native_payload_ref,
            "semantic_profile": self.semantic_profile,
            "provenance_ref": self.provenance_ref,
            "validation_status": self.validation_status,
            "mapping_status": self.mapping_status,
            "version": self.version,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "signature": list(self.signature),
            "deps_hard": list(self.deps_hard),
            "deps_soft": list(self.deps_soft),
            "role_flags": list(self.role_flags),
            "payload": self.payload,
        }


@dataclass
class IREdge:
    """Ребро IR: 10 классов, n-арность через participants."""

    edge_id: str
    kind: str
    src_uid: str
    dst_uid: str
    native_predicate: str
    interpretation: str
    provenance_ref: str
    properties: dict[str, Any] = field(default_factory=dict)
    weight: float | None = None
    participants: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Сериализация ребра."""
        data: dict[str, Any] = {
            "edge_id": self.edge_id,
            "kind": self.kind,
            "src_uid": self.src_uid,
            "dst_uid": self.dst_uid,
            "native_predicate": self.native_predicate,
            "interpretation": self.interpretation,
            "provenance_ref": self.provenance_ref,
            "properties": self.properties,
        }
        if self.weight is not None:
            data["weight"] = self.weight
        if self.participants:
            data["participants"] = self.participants
        return data


@dataclass
class IRDocument:
    """Документ IR: ревизия целиком."""

    revision_id: str
    objects: list[IRObject]
    edges: list[IREdge]
    ir_version: str = IR_VERSION
    content_hash: str = ""

    def __post_init__(self) -> None:
        if not self.content_hash:
            self.content_hash = revision_hash([o.to_dict() for o in self.objects],
                                              [e.to_dict() for e in self.edges])

    @property
    def semantic_profile(self) -> str:
        """Профиль ревизии: семантический профиль первого объекта."""
        return self.objects[0].semantic_profile if self.objects else ""

    def to_dict(self) -> dict[str, Any]:
        """Полная сериализация документа."""
        return {
            "ir_version": self.ir_version,
            "revision_id": self.revision_id,
            "semantic_profile": self.semantic_profile,
            "content_hash": self.content_hash,
            "objects": [o.to_dict() for o in self.objects],
            "edges": [e.to_dict() for e in self.edges],
        }

    def by_uid(self) -> dict[str, IRObject]:
        """Индекс объектов по uid."""
        return {o.internal_uid: o for o in self.objects}

    def by_native_id(self) -> dict[str, IRObject]:
        """Индекс объектов по native_id."""
        return {o.native_id: o for o in self.objects}

    def of_type(self, *types: str) -> Iterator[IRObject]:
        """Итератор объектов указанных типов."""
        wanted = set(types)
        return (o for o in self.objects if o.canonical_type in wanted)

    def count_by_type(self) -> dict[str, int]:
        """Счётчики по типам."""
        counts: dict[str, int] = {}
        for obj in self.objects:
            counts[obj.canonical_type] = counts.get(obj.canonical_type, 0) + 1
        return counts


def make_object(
    *,
    canonical_type: str,
    native_id: str,
    native_type: str,
    semantic_profile: str,
    payload: dict[str, Any],
    source_model_id: str,
    source_revision_id: str,
    provenance_ref: str,
    namespace_id: str | None = None,
    namespace_iri: str | None = None,
    preferred_label: str | None = None,
    alternative_labels: Iterable[str] = (),
    description: str | None = None,
    annotations: dict[str, Any] | None = None,
    signature: Iterable[str] = (),
    deps_hard: Iterable[str] = (),
    deps_soft: Iterable[str] = (),
    role_flags: Iterable[str] = (),
    validation_status: str = "unknown",
    mapping_status: str = "unmapped",
    native_payload_ref: str | None = None,
    version: int = 1,
    internal_uid: str | None = None,
    created_at: str | None = None,
) -> IRObject:
    """Создаёт объект IR с вычисленными identity_key и content_hash."""
    stamp = created_at or now_iso()
    obj = IRObject(
        internal_uid=internal_uid or uuid7(),
        content_hash="",
        source_model_id=source_model_id,
        source_revision_id=source_revision_id,
        native_id=native_id,
        native_type=native_type,
        canonical_type=canonical_type,
        semantic_profile=semantic_profile,
        provenance_ref=provenance_ref,
        validation_status=validation_status,
        mapping_status=mapping_status,
        version=version,
        created_at=stamp,
        updated_at=stamp,
        signature=sorted(set(signature)),
        deps_hard=sorted(set(deps_hard)),
        deps_soft=sorted(set(deps_soft)),
        role_flags=sorted(set(role_flags)),
        payload=payload,
        namespace_id=namespace_id,
        identity_key=make_identity_key(semantic_profile, namespace_iri, native_id),
        preferred_label=preferred_label,
        alternative_labels=sorted(set(alternative_labels)),
        description=description,
        annotations=dict(annotations or {}),
        native_payload_ref=native_payload_ref,
    )
    obj.content_hash = object_content_hash(semantic_material(obj.__dict__))
    return obj


def make_edge(
    *,
    kind: str,
    src_uid: str,
    dst_uid: str,
    native_predicate: str,
    interpretation: str,
    provenance_ref: str,
    properties: dict[str, Any] | None = None,
    weight: float | None = None,
    participants: Iterable[str] = (),
    edge_id: str | None = None,
) -> IREdge:
    """Создаёт типизированное ребро."""
    return IREdge(
        edge_id=edge_id or uuid7(),
        kind=kind,
        src_uid=src_uid,
        dst_uid=dst_uid,
        native_predicate=native_predicate,
        interpretation=interpretation,
        provenance_ref=provenance_ref,
        properties=dict(properties or {}),
        weight=weight,
        participants=sorted(set(participants)),
    )


def document_digest(doc: IRDocument) -> str:
    """Канонический дайджест документа (для повторных операций)."""
    return hash_canonical(doc.to_dict())


def payload_class(iri: str, *, deprecated: bool = False, equivalent_to: Iterable[str] = (),
                  disjoint_with: Iterable[str] = ()) -> dict[str, Any]:
    """Payload класса."""
    return {
        "iri": iri,
        "deprecated": deprecated,
        "equivalent_to": sorted(set(equivalent_to)),
        "disjoint_with": sorted(set(disjoint_with)),
    }


def payload_property(iri: str, kind: str, *, domain: Iterable[str] = (), range_: Iterable[str] = (),
                     characteristics: Iterable[str] = (), cardinality_min: int | None = None,
                     cardinality_max: int | None = None) -> dict[str, Any]:
    """Payload свойства (object/data/annotation)."""
    payload: dict[str, Any] = {
        "iri": iri,
        "kind": kind,
        "domain": sorted(set(domain)),
        "range": sorted(set(range_)),
        "characteristics": sorted(set(characteristics)),
    }
    if cardinality_min is not None:
        payload["cardinality_min"] = cardinality_min
    if cardinality_max is not None:
        payload["cardinality_max"] = cardinality_max
    return payload


def payload_axiom(axiom_type: str, terms: Iterable[str], serialization: str, *,
                  profile_supported: bool = True, locality_checked: bool = False) -> dict[str, Any]:
    """Payload аксиомы: тип, термы, каноническая сериализация."""
    if axiom_type not in AXIOM_TYPES:
        raise err("UOEE-E7004", type="Axiom", detail=f"неизвестный axiom_type {axiom_type}")
    return {
        "axiom_type": axiom_type,
        "terms": list(terms),
        "serialization": serialization,
        "profile_supported": profile_supported,
        "locality_checked": locality_checked,
    }


def payload_relation(relation_kind: str, *, is_formal: bool = False, directed: bool = True,
                     native_weight: float | None = None) -> dict[str, Any]:
    """Payload отношения (в т.ч. INTEGRACT cooc/ref/cross/degen)."""
    payload: dict[str, Any] = {
        "relation_kind": relation_kind,
        "is_formal": is_formal,
        "directed": directed,
    }
    if native_weight is not None:
        payload["native_weight"] = float(native_weight)
    return payload


def payload_statement(s: str, p: str, o: str, *, o_kind: str = "iri", datatype: str | None = None,
                      lang: str | None = None, graph: str | None = None) -> dict[str, Any]:
    """Payload RDF-утверждения (lossless)."""
    payload: dict[str, Any] = {"s": s, "p": p, "o": o, "o_kind": o_kind}
    if datatype:
        payload["datatype"] = datatype
    if lang:
        payload["lang"] = lang
    if graph:
        payload["graph"] = graph
    return payload


def payload_mapping(mapping_type: str, src_uid: str, dst_uid: str, status: str,
                    evidence: Iterable[dict[str, Any]], *, confidence: float | None = None,
                    counter_evidence: Iterable[dict[str, Any]] = (), algorithm: str | None = None,
                    human_decision: str | None = None) -> dict[str, Any]:
    """Payload соответствия: доказательства обязательны."""
    ev = list(evidence)
    if not ev:
        raise err("UOEE-E7004", type="Mapping", detail="evidence обязателен и не может быть пустым")
    payload: dict[str, Any] = {
        "mapping_type": mapping_type,
        "src_uid": src_uid,
        "dst_uid": dst_uid,
        "status": status,
        "evidence": ev,
        "counter_evidence": list(counter_evidence),
    }
    if confidence is not None:
        payload["confidence"] = float(confidence)
    if algorithm:
        payload["algorithm"] = algorithm
    if human_decision:
        payload["human_decision"] = human_decision
    return payload


def payload_module(manifest: Iterable[str], guarantee_level: str, extraction_rules: dict[str, Any], *,
                   boundary_policies: dict[str, str] | None = None,
                   downgraded_from: str | None = None) -> dict[str, Any]:
    """Payload модуля извлечения."""
    payload: dict[str, Any] = {
        "manifest": sorted(set(manifest)),
        "guarantee_level": guarantee_level,
        "extraction_rules": extraction_rules,
        "boundary_policies": boundary_policies or {},
    }
    if downgraded_from:
        payload["downgraded_from"] = downgraded_from
    return payload


def payload_import_dependency(target_iri: str, resolution: str, *, version: str | None = None,
                              sha256: str | None = None, license_: str | None = None) -> dict[str, Any]:
    """Payload внешней зависимости."""
    payload: dict[str, Any] = {"target_iri": target_iri, "resolution": resolution}
    if version:
        payload["version"] = version
    if sha256:
        payload["sha256"] = sha256
    if license_:
        payload["license"] = license_
    return payload


def payload_diagnostic(code: str, severity: str, message_ru: str, *, element_refs: Iterable[str] = (),
                       help_id: str | None = None) -> dict[str, Any]:
    """Payload диагностики: код из реестра и русское сообщение."""
    payload: dict[str, Any] = {
        "code": code,
        "severity": severity,
        "message_ru": message_ru,
        "element_refs": list(element_refs),
    }
    if help_id:
        payload["help_id"] = help_id
    return payload


def payload_behavioral(behavior_kind: str, *, inputs: Iterable[str] = (), outputs: Iterable[str] = (),
                       trigger: str | None = None, binding: dict[str, Any] | None = None,
                       stub_of: str | None = None) -> dict[str, Any]:
    """Payload поведенческого типа (только профиль uoee.custom)."""
    payload: dict[str, Any] = {
        "behavior_kind": behavior_kind,
        "inputs": list(inputs),
        "outputs": list(outputs),
    }
    if trigger:
        payload["trigger"] = trigger
    if binding:
        payload["binding"] = binding
    if stub_of:
        payload["stub_of"] = stub_of
    return payload


def payload_annotation_assertion(property_iri: str, target: str, value: Any, *,
                                 lang: str | None = None) -> dict[str, Any]:
    """Payload аннотационного утверждения (≠ AnnotationProperty)."""
    payload: dict[str, Any] = {"property_iri": property_iri, "target": target, "value": value}
    if lang:
        payload["lang"] = lang
    return payload


def payload_test(kind: str, input_: dict[str, Any], expected: dict[str, Any], *,
                 actual: dict[str, Any] | None = None, status: str | None = None) -> dict[str, Any]:
    """Payload теста (8 видов)."""
    payload: dict[str, Any] = {"kind": kind, "input": input_, "expected": expected}
    if actual is not None:
        payload["actual"] = actual
    if status:
        payload["status"] = status
    return payload


def payload_control_query(language: str, body: str, *, expected_bindings: dict[str, Any] | None = None,
                          signature: Iterable[str] = ()) -> dict[str, Any]:
    """Payload контрольного запроса."""
    payload: dict[str, Any] = {"language": language, "body": body, "signature": sorted(set(signature))}
    if expected_bindings is not None:
        payload["expected_bindings"] = expected_bindings
    return payload

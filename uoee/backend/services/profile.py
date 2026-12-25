"""Профиль онтологии §8.7: структурный и семантический срез ревизии.

Профиль отвечает на вопрос «что это за модель и с чем её можно сравнивать»:
сколько в ней классов и свойств, насколько глубока иерархия, какие логические
конструкции использованы, какой профиль OWL она затрагивает, насколько полно
заполнены подписи и описания. Это не reasoner: вывод профиля — эвристика по
использованным конструкциям, поэтому рядом с вердиктом всегда идут `reasons`
и флаг `approximation` (ADR-0004 «честность профилей»).
"""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any, Iterable

from backend.ir.models import IRDocument, IREdge, IRObject

CLASS_TYPES = ("Class", "Concept")
PROPERTY_TYPES = ("ObjectProperty", "DataProperty", "AnnotationProperty")
LABEL_TYPES = CLASS_TYPES + PROPERTY_TYPES + ("Individual",)

# Конструкции, которые выводят модель за пределы EL/RDFS. Значения — пояснения
# для `reasons`, чтобы инженер видел, почему профиль повышен.
DL_ONLY_AXIOMS = {
    "InverseObjectProperties": "обратные свойства",
    "DisjointUnion": "дизъюнктное объединение",
    "HasKey": "ключи классов",
    "DatatypeDefinition": "определения типов данных",
    "NegativeObjectPropertyAssertion": "отрицательные утверждения",
    "NegativeDataPropertyAssertion": "отрицательные утверждения",
}
EL_FORBIDDEN_AXIOMS = {
    "DisjointClasses": "дизъюнктность классов",
    "EquivalentObjectProperties": "эквивалентность свойств",
    "InverseFunctionalObjectProperty": "обратная функциональность",
    "AsymmetricObjectProperty": "асимметричность",
    "IrreflexiveObjectProperty": "иррефлексивность",
    "FunctionalObjectProperty": "функциональность",
}
CARDINALITY_MARKERS = ("mincardinality", "maxcardinality", "cardinality", "qualifiedcardinality",
                       "minqualifiedcardinality", "maxqualifiedcardinality", "exactcardinality")


@dataclass
class OntologyProfile:
    """Структурный и семантический профиль ревизии."""

    revision_id: str
    model_id: str
    counts: dict[str, Any] = field(default_factory=dict)
    namespaces: list[dict[str, Any]] = field(default_factory=list)
    hierarchy: dict[str, Any] = field(default_factory=dict)
    semantics: dict[str, Any] = field(default_factory=dict)
    expressivity: dict[str, Any] = field(default_factory=dict)
    quality: dict[str, Any] = field(default_factory=dict)
    score: dict[str, Any] = field(default_factory=dict)
    warnings: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Сериализация профиля в JSON."""
        return {
            "revision_id": self.revision_id,
            "model_id": self.model_id,
            "counts": self.counts,
            "namespaces": self.namespaces,
            "hierarchy": self.hierarchy,
            "semantics": self.semantics,
            "expressivity": self.expressivity,
            "quality": self.quality,
            "score": self.score,
            "warnings": self.warnings,
        }


def _local_name(iri: str) -> str:
    """Локальное имя IRI: то, что адаптер подставляет как подпись по умолчанию."""
    for separator in ("#", "/"):
        if separator in iri:
            return iri.rsplit(separator, 1)[1]
    return iri


def _annotation_targets(objects: Iterable[IRObject], predicate_suffix: str) -> set[str]:
    """Цели аннотаций с заданным предикатом (например, rdfs:label)."""
    targets: set[str] = set()
    for obj in objects:
        if obj.canonical_type != "AnnotationAssertion":
            continue
        iri = str(obj.payload.get("property_iri") or "").lower()
        if iri.endswith(predicate_suffix):
            targets.add(str(obj.payload.get("target") or ""))
    return targets


def _element_iri(obj: IRObject) -> str:
    """IRI элемента: из payload, иначе native_id."""
    return str(obj.payload.get("iri") or obj.native_id or "")


def _namespace_of(obj: IRObject) -> str:
    """Пространство имён элемента: по namespace_id, иначе по IRI."""
    if obj.namespace_id:
        return obj.namespace_id
    iri = str(obj.payload.get("iri") or obj.native_id or "")
    if "#" in iri:
        return iri.rsplit("#", 1)[0] + "#"
    if "/" in iri:
        return iri.rsplit("/", 1)[0] + "/"
    return "(без пространства имён)"


def _hierarchy_edges(edges: Iterable[IREdge]) -> list[IREdge]:
    """Рёбра иерархии классов: kind=hierarchy или предикат rdfs:subClassOf.

    `inheritance` (rdf:type) — это принадлежность индивида классу, а не иерархия
    классов, поэтому в глубину дерева она не попадает.
    """
    return [edge for edge in edges
            if edge.kind == "hierarchy" or (edge.native_predicate or "").lower().endswith("subclassof")]


def _depth(parents: dict[str, set[str]], roots: set[str]) -> tuple[int, list[str]]:
    """Максимальная глубина и узлы, участвующие в циклах наследования."""
    depth_cache: dict[str, int] = {}
    cyclic: list[str] = []

    def walk(node: str, trail: frozenset[str]) -> int:
        if node in depth_cache:
            return depth_cache[node]
        if node in trail:
            cyclic.append(node)
            return 0
        parents_of = parents.get(node, set())
        value = 0 if not parents_of else 1 + max(walk(parent, trail | {node}) for parent in parents_of)
        depth_cache[node] = value
        return value

    maximum = 0
    for node in set(parents) | roots:
        maximum = max(maximum, walk(node, frozenset()))
    return maximum, sorted(set(cyclic))


def _axiom_types(objects: Iterable[IRObject]) -> Counter[str]:
    """Счётчик типов аксиом по payload объектов-аксиом."""
    counter: Counter[str] = Counter()
    for obj in objects:
        if obj.canonical_type != "Axiom":
            continue
        axiom_type = str(obj.payload.get("axiom_type") or "Unknown")
        counter[axiom_type] += 1
    return counter


def _restriction_counts(objects: Iterable[IRObject]) -> tuple[int, int]:
    """Число ограничений и из них — с кардинальностью (по сериализации аксиом)."""
    total = 0
    cardinality = 0
    for obj in objects:
        if obj.canonical_type != "Axiom":
            continue
        axiom_type = str(obj.payload.get("axiom_type") or "")
        serialization = str(obj.payload.get("serialization") or "").lower()
        is_cardinality = any(marker in serialization for marker in CARDINALITY_MARKERS)
        if axiom_type == "Restriction" or "onproperty" in serialization or is_cardinality:
            total += 1
            cardinality += int(is_cardinality)
    return total, cardinality


def _expressivity(axioms: Counter[str], restrictions: int, cardinality: int,
                  characteristics: set[str]) -> dict[str, Any]:
    """Эвристический профиль OWL 2 по использованным конструкциям."""
    reasons: list[str] = []
    dl_markers = [DL_ONLY_AXIOMS[key] for key in DL_ONLY_AXIOMS if axioms.get(key)]
    if cardinality:
        dl_markers.append("ограничения кардинальности")
    if restrictions and not dl_markers:
        reasons.append(f"ограничения без кардинальности: {restrictions}")
    el_blockers = [EL_FORBIDDEN_AXIOMS[key] for key in EL_FORBIDDEN_AXIOMS if axioms.get(key)]
    el_blockers.extend(sorted(characteristics & {"Functional", "InverseFunctional", "Asymmetric",
                                                 "Irreflexive", "Transitive", "Symmetric"}))
    if dl_markers:
        profile, reason = "owl2.dl", "конструкции полного OWL 2 DL: " + ", ".join(dl_markers)
    elif el_blockers:
        profile, reason = "owl2.rl", "конструкции вне EL: " + ", ".join(el_blockers)
    elif restrictions or axioms.get("EquivalentClasses") or axioms.get("SubClassOf"):
        profile, reason = "owl2.el", "только иерархия, экзистенциальные ограничения и пересечения"
    else:
        profile, reason = "rdf.rdfs", "иерархия и утверждения без логических конструкций"
    reasons.append(reason)
    return {"profile": profile, "reasons": reasons, "approximation": True,
            "restrictions": restrictions, "axioms": dict(sorted(axioms.items()))}


def _score(quality: dict[str, Any], hierarchy: dict[str, Any], semantics: dict[str, Any],
           counts: dict[str, Any]) -> dict[str, Any]:
    """Композитная оценка «проработанности» профиля (0..1) с компонентами.

    Формула: 0.30·подписи + 0.10·описания + 0.30·связность иерархии
    + 0.30·насыщенность семантики (аксиомы на класс, насыщение до 2.0).
    """
    label_part = float(quality.get("label_coverage", 0.0))
    comment_part = float(quality.get("description_coverage", 0.0))
    classes = int(counts.get("classes", 0)) or 0
    connectivity = 1.0
    if classes:
        orphans = int(hierarchy.get("orphans", 0))
        cyclic = int(hierarchy.get("cycles", 0))
        connectivity = max(0.0, 1.0 - (orphans + 2 * cyclic) / max(classes, 1))
    axioms = int(semantics.get("axioms_total", 0))
    richness = min(1.0, (axioms / classes) / 2.0) if classes else 0.0
    total = round(0.30 * label_part + 0.10 * comment_part + 0.30 * connectivity + 0.30 * richness, 4)
    return {"value": total, "components": {"labels": round(label_part, 4),
                                            "descriptions": round(comment_part, 4),
                                            "connectivity": round(connectivity, 4),
                                            "richness": round(richness, 4)}}


def profile_document(document: IRDocument) -> OntologyProfile:
    """Считает профиль по IR-документу."""
    objects = list(document.objects)
    edges = list(document.edges)
    by_type = Counter(obj.canonical_type for obj in objects)
    classes = [obj for obj in objects if obj.canonical_type in CLASS_TYPES]
    properties = [obj for obj in objects if obj.canonical_type in PROPERTY_TYPES]
    uids = {obj.internal_uid for obj in objects}
    hierarchy_edges = [edge for edge in _hierarchy_edges(edges) if edge.src_uid in uids and edge.dst_uid in uids]

    parents: dict[str, set[str]] = defaultdict(set)
    children: dict[str, set[str]] = defaultdict(set)
    for edge in hierarchy_edges:
        parents[edge.src_uid].add(edge.dst_uid)
        children[edge.dst_uid].add(edge.src_uid)
    class_uids = {obj.internal_uid for obj in classes}
    roots = {uid for uid in class_uids if not parents.get(uid)}
    leaves = {uid for uid in class_uids if not children.get(uid)}
    depth, cyclic = _depth({uid: parents.get(uid, set()) for uid in class_uids}, roots or class_uids)
    isolated = [uid for uid in class_uids if not parents.get(uid) and not children.get(uid)]
    orphans = len(isolated) if len(class_uids) > 1 else 0
    multi_parent = sum(1 for uid in class_uids if len(parents.get(uid, set())) > 1)
    avg_children = (round(sum(len(children.get(uid, set())) for uid in class_uids) / len(class_uids), 3)
                    if class_uids else 0.0)

    axioms = _axiom_types(objects)
    restrictions, cardinality = _restriction_counts(objects)
    characteristics: set[str] = set()
    for obj in properties:
        for item in obj.payload.get("characteristics", []) or []:
            short = str(item).split("#")[-1].replace("ObjectProperty", "").replace("DataProperty", "")
            characteristics.add(short)
    semantics = {
        "object_properties": by_type.get("ObjectProperty", 0),
        "data_properties": by_type.get("DataProperty", 0),
        "annotation_properties": by_type.get("AnnotationProperty", 0),
        "individuals": by_type.get("Individual", 0),
        "relations": by_type.get("Relation", 0),
        "statements": by_type.get("Statement", 0),
        "axioms_total": by_type.get("Axiom", 0),
        "restrictions": restrictions,
        "property_characteristics": sorted(characteristics),
        "disjoint_classes": axioms.get("DisjointClasses", 0),
        "equivalent_classes": axioms.get("EquivalentClasses", 0),
        "subclass_axioms": axioms.get("SubClassOf", 0),
    }

    labelled = [obj for obj in objects if obj.canonical_type in LABEL_TYPES]
    labelled_iris = _annotation_targets(objects, "#label") | _annotation_targets(objects, "#comment")
    described_iris = _annotation_targets(objects, "#comment")
    human_labels = sum(1 for obj in labelled if _element_iri(obj) in labelled_iris)
    described = sum(1 for obj in labelled if _element_iri(obj) in described_iris)
    local_only = sum(1 for obj in labelled
                     if obj.preferred_label and obj.preferred_label == _local_name(_element_iri(obj)))
    quality = {
        "label_coverage": round(human_labels / len(labelled), 4) if labelled else 0.0,
        "description_coverage": round(described / len(labelled), 4) if labelled else 0.0,
        "label_fallback_only": local_only,
        "deprecated": sum(1 for obj in objects if "deprecated" in obj.role_flags or obj.payload.get("deprecated")),
        "stubs": sum(1 for obj in objects if "stub" in obj.role_flags),
        "unresolved_refs": sum(1 for edge in edges if edge.kind == "external_ref"),
    }

    counts = {
        "objects": len(objects),
        "edges": len(edges),
        "classes": by_type.get("Class", 0),
        "concepts": by_type.get("Concept", 0),
        "properties": len(properties),
        "by_type": dict(sorted(by_type.items())),
        "by_edge_kind": dict(sorted(Counter(edge.kind for edge in edges).items())),
    }

    namespace_counts: Counter[str] = Counter()
    for obj in objects:
        namespace_counts[_namespace_of(obj)] += 1
    namespaces = [{"namespace": key, "objects": value}
                  for key, value in sorted(namespace_counts.items(), key=lambda item: (-item[1], item[0]))][:20]

    hierarchy = {"roots": len(roots), "leaves": len(leaves), "max_depth": depth,
                 "avg_children": avg_children, "multi_parent": multi_parent,
                 "cycles": len(cyclic), "cycle_nodes": cyclic[:10], "orphans": orphans,
                 "edges": len(hierarchy_edges)}

    expressivity = _expressivity(axioms, restrictions, cardinality, characteristics)
    score = _score(quality, hierarchy, semantics, counts)

    warnings: list[dict[str, Any]] = []
    if cyclic:
        warnings.append({"code": "UOEE-E1001", "severity": "warning",
                         "message_ru": f"Цикл наследования классов: {', '.join(cyclic[:3])}"})
    if orphans:
        warnings.append({"code": "UOEE-E1001", "severity": "warning",
                         "message_ru": f"Классов без родителя и потомков: {orphans}"})
    if labelled and quality["label_coverage"] < 0.5:
        warnings.append({"code": "UOEE-E1001", "severity": "info",
                         "message_ru": "Менее половины элементов имеют подпись"})

    model_id = objects[0].source_model_id if objects else ""
    return OntologyProfile(revision_id=document.revision_id, model_id=model_id,
                           counts=counts, namespaces=namespaces, hierarchy=hierarchy,
                           semantics=semantics, expressivity=expressivity, quality=quality,
                           score=score, warnings=warnings)


class ProfileService:
    """Профиль ревизии: загрузка IR и расчёт среза."""

    def __init__(self, revisions: Any) -> None:
        self.revisions = revisions

    def build(self, revision_id: str) -> OntologyProfile:
        """Строит профиль по сохранённой ревизии."""
        loader = getattr(self.revisions, "require", self.revisions.load)
        return profile_document(loader(revision_id))

"""Граф зависимостей онтологии (§11.2, S2-0142).

Чистый модуль: строит граф импортов по IR и данным адаптера (зависимости
импорта), находит циклы и неразрешённые ссылки. Хранилище не трогает.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Any, Iterable

from backend.ir.models import IRDocument

DEPENDENCY_PREDICATES = (
    "owl:imports", "dcterms:requires", "dcterms:references", "skos:inScheme",
    "rdfs:isDefinedBy", "prov:wasDerivedFrom",
    "http://www.w3.org/2002/07/owl#imports",
    "http://purl.org/dc/terms/requires",
    "http://purl.org/dc/terms/references",
    "http://www.w3.org/2004/02/skos/core#inScheme",
    "http://www.w3.org/2000/01/rdf-schema#isDefinedBy",
    "http://www.w3.org/ns/prov#wasDerivedFrom",
)
DEPENDENCY_EDGE_KINDS = ("dependency", "import", "reference", "external_ref")


def _declared(document: IRDocument) -> set[str]:
    """Пространства имён и native_id, объявленные в ревизии."""
    declared = {obj.native_id for obj in document.objects if not (obj.payload or {}).get("external")}
    prefixes = set()
    for obj in document.objects:
        prefix, _sep, _tail = obj.native_id.rpartition("#")
        if prefix:
            prefixes.add(prefix + "#")
    return declared | prefixes


def _triple(native_id: str) -> tuple[str, str, str] | None:
    """Разбирает native_id вида `stmt:<s>|<p>|<o>` в тройку IRI."""
    if not native_id.startswith("stmt:"):
        return None
    parts = native_id[len("stmt:"):].split("|")
    if len(parts) != 3:
        return None
    subject, predicate, obj = (part.strip().strip("<>") for part in parts)
    if not subject or not predicate or not obj or obj.startswith('"'):
        return None
    return subject, predicate, obj


def collect(document: IRDocument, *, external: Iterable[str] = ()) -> dict[str, Any]:
    """Строит граф зависимостей: узлы, рёбра, циклы и неразрешённые ссылки."""
    declared = _declared(document)
    native = {obj.internal_uid: obj.native_id for obj in document.objects}
    edges: list[dict[str, Any]] = []
    unresolved: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()

    def add(source: str, target: str, kind: str, predicate: str) -> None:
        key = (source, target, kind)
        if key in seen:
            return
        seen.add(key)
        edges.append({"id": "dep:" + "|".join(key), "source": source, "target": target,
                      "kind": kind, "predicate": predicate})

    for obj in document.objects:
        for dep in obj.deps_hard:
            # deps_hard хранят internal_uid; в отчёте нужны устойчивые native_id.
            dep = native.get(dep, dep)
            add(obj.native_id, dep, "dependency", "deps_hard")
            if dep not in declared:
                unresolved.append({"from": obj.native_id, "to": dep, "hard": True,
                                   "code": "UOEE-E3006",
                                   "reason_ru": "жёсткая зависимость не объявлена в ревизии"})
        for dep in obj.deps_soft:
            add(obj.native_id, native.get(dep, dep), "reference", "deps_soft")
        payload = obj.payload or {}
        for key in ("imports", "requires", "references", "is_defined_by"):
            values = payload.get(key)
            if isinstance(values, str):
                values = [values]
            for value in values or []:
                if not isinstance(value, str) or not value:
                    continue
                add(obj.native_id, value, "import", predicate=key)
                if value not in declared and not any(value.startswith(prefix) for prefix in declared
                                                     if prefix.endswith("#")):
                    unresolved.append({"from": obj.native_id, "to": value, "hard": False,
                                       "code": "UOEE-E3006",
                                       "reason_ru": "импортируемый ресурс не найден в ревизии"})
    for obj in document.objects:
        triple = _triple(obj.native_id)
        if triple is None:
            continue
        subject, predicate, target = triple
        if predicate not in DEPENDENCY_PREDICATES:
            continue
        kind = "import" if predicate.endswith(("imports", "requires")) else "reference"
        add(subject, target, kind, predicate)
        if target not in declared and not any(target.startswith(prefix) for prefix in declared
                                              if prefix.endswith("#")):
            unresolved.append({"from": subject, "to": target,
                               "hard": predicate.endswith("imports"),
                               "code": "UOEE-E3006",
                               "reason_ru": "импортируемый ресурс не найден в ревизии"})
    for edge in document.edges:
        if edge.kind in DEPENDENCY_EDGE_KINDS:
            source = document.by_uid().get(edge.src_uid)
            target = document.by_uid().get(edge.dst_uid)
            if source and target:
                add(source.native_id, target.native_id, edge.kind, edge.native_predicate)
    for item in external:
        add("ontology:self", item, "import", "declared_external")

    nodes = sorted({edge["source"] for edge in edges} | {edge["target"] for edge in edges})
    cycles = find_cycles(edges)
    return {
        "nodes": [{"id": node, "declared": node in declared or node == "ontology:self"}
                  for node in nodes],
        "edges": edges,
        "cycles": cycles,
        "cycle_count": len(cycles),
        "unresolved": unresolved,
        "unresolved_count": len(unresolved),
        "external": sorted({edge["target"] for edge in edges
                            if edge["target"] not in declared and not any(
                                edge["target"].startswith(prefix) for prefix in declared
                                if prefix.endswith("#"))}),
    }


def find_cycles(edges: list[dict[str, Any]]) -> list[list[str]]:
    """Ищет циклы импорта (DFS), возвращая каждый цикл один раз."""
    graph: dict[str, list[str]] = defaultdict(list)
    for edge in edges:
        graph[edge["source"]].append(edge["target"])
    colour: dict[str, int] = {}
    stack: list[str] = []
    cycles: list[list[str]] = []
    seen_cycles: set[tuple[str, ...]] = set()

    def visit(node: str) -> None:
        colour[node] = 1
        stack.append(node)
        for neighbour in sorted(set(graph.get(node, []))):
            state = colour.get(neighbour, 0)
            if state == 0:
                visit(neighbour)
            elif state == 1:
                index = stack.index(neighbour)
                cycle = stack[index:] + [neighbour]
                key = tuple(sorted(set(cycle)))
                if key not in seen_cycles:
                    seen_cycles.add(key)
                    cycles.append(cycle)
        stack.pop()
        colour[node] = 2

    for node in sorted(graph):
        if colour.get(node, 0) == 0:
            visit(node)
    return cycles

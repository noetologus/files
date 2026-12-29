"""Семантический зум, линзы и приёмы масштабирования (§9.7, S1-0118…S1-0123).

Модуль чистый: работает только с проекцией графа (`GraphIndex.projection`) и не
обращается к хранилищу, часам или DOM. Линза меняет способ отображения и
анализа, но не создаёт копию модели: идентификаторы узлов сохраняются.
"""
from __future__ import annotations

from typing import Any, Iterable

ZOOM_LEVELS = ("global", "domain", "cluster", "entity", "property", "axiom")

ZOOM_TITLES = {
    "global": "Global Overview",
    "domain": "Domain Overview",
    "cluster": "Cluster Overview",
    "entity": "Entity Overview",
    "property": "Property Level",
    "axiom": "Axiom / Relation Level",
}

LENSES = (
    "ontological",
    "logical",
    "data",
    "dependency",
    "provenance",
    "temporal",
    "integration",
    "operational",
    "mathematical",
)

LENS_TITLES = {
    "ontological": "Ontological Lens",
    "logical": "Logical Lens",
    "data": "Data Lens",
    "dependency": "Dependency Lens",
    "provenance": "Provenance Lens",
    "temporal": "Temporal Lens",
    "integration": "Integration Lens",
    "operational": "Operational Lens",
    "mathematical": "Mathematical Lens",
}

LENS_PURPOSE = {
    "ontological": ("классы", "экземпляры", "свойства"),
    "logical": ("аксиомы", "ограничения", "утверждения"),
    "data": ("структуры данных", "поля", "типы"),
    "dependency": ("импорты", "наследование", "зависимости"),
    "provenance": ("происхождение утверждений",),
    "temporal": ("версии", "временные изменения"),
    "integration": ("сопоставления между моделями",),
    "operational": ("действия", "интерфейсы", "функции"),
    "mathematical": ("математические структуры", "инварианты", "формализованные зависимости"),
}

# Типы, которые линза считает главными (emphasis), остальные остаются видимыми,
# но приглушёнными: линза не удаляет элементы из модели.
LENS_FOCUS: dict[str, tuple[str, ...]] = {
    "ontological": ("Class", "Individual", "Concept", "ObjectProperty", "DataProperty",
                    "AnnotationProperty", "Relation", "Instance"),
    "logical": ("Axiom", "Constraint", "Rule", "Shape", "Statement"),
    "data": ("DataStructure", "DataType", "Field", "DataBinding", "Attribute", "Property",
             "DataProperty", "Table", "Column", "Schema"),
    "dependency": ("Model", "Module", "Artifact", "Import", "Package", "Class", "Concept"),
    "provenance": ("Source", "ProvenanceRecord", "Evidence", "Revision", "Operation", "Document",
                   "Annotation"),
    "temporal": ("Event", "Process", "State", "Action", "Revision", "ChangeSet", "Observation"),
    "integration": ("Mapping", "Alignment", "Correspondence", "Transform", "Model"),
    "operational": ("Action", "Function", "Process", "Interface", "Operation", "Service", "Event"),
    "mathematical": ("Function", "Constraint", "Invariant", "Equation", "Formula", "Quantity",
                     "Metric", "Parameter"),
}

LENS_EDGE_KINDS: dict[str, tuple[str, ...]] = {
    "ontological": ("hierarchy", "inheritance", "semantic_relation", "instantiation"),
    "logical": ("logical_assertion", "constraint", "rule", "shape"),
    "data": ("datatype", "field", "binding", "type_of"),
    "dependency": ("dependency", "import", "reference", "hierarchy", "inheritance"),
    "provenance": ("provenance", "derivation", "evidence"),
    "temporal": ("temporal", "sequence", "lifecycle", "version"),
    "integration": ("mapping", "correspondence", "alignment"),
    "operational": ("invocation", "flow", "control", "interface"),
    "mathematical": ("equation", "invariant", "formal", "quantity"),
}

AXIOM_TYPES = ("Axiom", "Constraint", "Rule", "Shape", "Statement")
MAX_MEMBERS = 40


def _namespace(native_id: str) -> str:
    """Пространство имён по native_id: до последнего разделителя."""
    for sep in ("#", "/", ":"):
        head, found, _tail = native_id.rpartition(sep)
        if found and head:
            return head + sep
    return ""


def _group_node(key: str, title: str, members: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": "group:" + key,
        "native_id": key,
        "label": title,
        "type": "Group",
        "native_type": "group",
        "group": True,
        "count": len(members),
        "members": [member["id"] for member in members[:MAX_MEMBERS]],
        "members_truncated": len(members) > MAX_MEMBERS,
        "degree": sum(int(member.get("degree") or 0) for member in members),
    }


def _collapse(nodes: list[dict[str, Any]], key_of, title_of) -> tuple[list[dict[str, Any]], dict[str, str]]:
    buckets: dict[str, list[dict[str, Any]]] = {}
    for node in nodes:
        buckets.setdefault(key_of(node), []).append(node)
    groups = [_group_node(key, title_of(key, bucket), bucket) for key, bucket in sorted(buckets.items())]
    membership = {node["id"]: "group:" + key for key, bucket in buckets.items() for node in bucket}
    return groups, membership


def _rewire(edges: list[dict[str, Any]], membership: dict[str, str],
            group_ids: set[str]) -> list[dict[str, Any]]:
    """Перевешивает рёбра на группы, схлопывая внутренние и дубликаты."""
    merged: dict[tuple[str, str, str], dict[str, Any]] = {}
    for edge in edges:
        source = membership.get(edge["source"], edge["source"])
        target = membership.get(edge["target"], edge["target"])
        if source == target:
            continue
        key = (source, target, edge["kind"])
        if key in merged:
            merged[key]["count"] += 1
            continue
        item = dict(edge)
        item["source"] = source
        item["target"] = target
        item["id"] = "bundled:" + "|".join(key)
        item["count"] = 1
        item["grouped"] = source in group_ids or target in group_ids
        merged[key] = item
    return sorted(merged.values(), key=lambda item: item["id"])


def aggregate(nodes: list[dict[str, Any]], edges: list[dict[str, Any]],
              level: str = "entity") -> dict[str, Any]:
    """Сворачивает проекцию до уровня детализации; узлы сохраняют состав."""
    if level not in ZOOM_LEVELS:
        raise ValueError(f"неизвестный уровень детализации: {level}")
    if level == "global":
        if not nodes:
            return {"nodes": [], "edges": [], "level": level, "collapsed": True}
        groups, membership = _collapse(nodes, lambda _node: "all",
                                      lambda key, bucket: f"Все объекты · {len(bucket)}")
        group_ids = {group["id"] for group in groups}
        return {"nodes": groups, "edges": _rewire(edges, membership, group_ids),
                "level": level, "collapsed": True}
    if level == "domain":
        groups, membership = _collapse(nodes, lambda node: _namespace(node["native_id"]) or "—",
                                      lambda key, bucket: f"{key} · {len(bucket)}")
        group_ids = {group["id"] for group in groups}
        return {"nodes": groups, "edges": _rewire(edges, membership, group_ids),
                "level": level, "collapsed": True}
    if level == "cluster":
        groups, membership = _collapse(nodes, lambda node: node["type"],
                                      lambda key, bucket: f"{key} · {len(bucket)}")
        group_ids = {group["id"] for group in groups}
        return {"nodes": groups, "edges": _rewire(edges, membership, group_ids),
                "level": level, "collapsed": True}
    if level == "axiom":
        kept = [node for node in nodes if node["type"] in AXIOM_TYPES]
        ids = {node["id"] for node in kept}
        return {"nodes": kept,
                "edges": [edge for edge in edges if edge["source"] in ids and edge["target"] in ids],
                "level": level, "collapsed": False}
    # entity / property: та же модель, на уровне property добавляются предикаты.
    return {"nodes": [dict(node) for node in nodes],
            "edges": [dict(edge) for edge in edges], "level": level, "collapsed": False}


def apply_lens(nodes: list[dict[str, Any]], edges: list[dict[str, Any]],
               lens: str = "ontological") -> dict[str, Any]:
    """Помечает главные элементы линзы, не удаляя остальные."""
    if lens not in LENSES:
        raise ValueError(f"неизвестная линза: {lens}")
    focus_types = set(LENS_FOCUS[lens])
    focus_kinds = set(LENS_EDGE_KINDS[lens])
    out_nodes = []
    for node in nodes:
        item = dict(node)
        item["emphasis"] = (not node.get("group")) and node["type"] in focus_types
        out_nodes.append(item)
    out_edges = []
    for edge in edges:
        item = dict(edge)
        item["emphasis"] = edge["kind"] in focus_kinds
        out_edges.append(item)
    focused = sum(1 for node in out_nodes if node["emphasis"])
    return {"nodes": out_nodes, "edges": out_edges, "lens": lens,
            "focus_types": sorted(focus_types), "focus_edge_kinds": sorted(focus_kinds),
            "focused_nodes": focused,
            "note_ru": "Линза меняет отображение и анализ, модель не копируется."}


def cull(nodes: list[dict[str, Any]], edges: list[dict[str, Any]],
         width: float, height: float) -> dict[str, Any]:
    """Viewport culling: оставляет узлы внутри окна и рёбра между ними."""
    inside = [node for node in nodes
              if 0 <= float(node.get("x") or 0) <= width and 0 <= float(node.get("y") or 0) <= height]
    ids = {node["id"] for node in inside}
    return {"nodes": inside,
            "edges": [edge for edge in edges if edge["source"] in ids and edge["target"] in ids],
            "culled": len(nodes) - len(inside)}


def bundle(edges: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Edge bundling: одно ребро на пару узлов, вес = число исходных рёбер."""
    merged: dict[tuple[str, str], dict[str, Any]] = {}
    for edge in edges:
        key = tuple(sorted((edge["source"], edge["target"])))
        if key in merged:
            merged[key]["count"] += 1
            merged[key]["kinds"] = sorted(set(merged[key]["kinds"]) | {edge["kind"]})
            continue
        item = dict(edge)
        item["source"], item["target"] = key
        item["id"] = "bundle:" + "|".join(key)
        item["count"] = 1
        item["kinds"] = [edge["kind"]]
        merged[key] = item
    return sorted(merged.values(), key=lambda item: item["id"])


def progressive(nodes: list[dict[str, Any]], budget: int = 2000) -> dict[str, Any]:
    """Progressive rendering: бюджет отрисовки по убыванию степени узла."""
    ordered = sorted(nodes, key=lambda node: (-int(node.get("degree") or 0), node["id"]))
    shown = ordered[:max(0, budget)]
    return {"nodes": shown, "total": len(nodes), "deferred": max(0, len(ordered) - len(shown)),
            "budget": budget}


def view(nodes: list[dict[str, Any]], edges: list[dict[str, Any]], *, level: str = "entity",
         lens: str = "ontological", budget: int | None = None,
         viewport: tuple[float, float] | None = None) -> dict[str, Any]:
    """Полный конвейер отображения: зум → линза → масштаб."""
    zoomed = aggregate(nodes, edges, level)
    lensed = apply_lens(zoomed["nodes"], zoomed["edges"], lens)
    shown_nodes, shown_edges = lensed["nodes"], lensed["edges"]
    culled = 0
    if viewport is not None:
        cull_result = cull(shown_nodes, shown_edges, viewport[0], viewport[1])
        shown_nodes, shown_edges, culled = cull_result["nodes"], cull_result["edges"], cull_result["culled"]
    deferred = 0
    if budget is not None:
        progressive_result = progressive(shown_nodes, budget)
        ids = {node["id"] for node in progressive_result["nodes"]}
        shown_nodes = progressive_result["nodes"]
        shown_edges = [edge for edge in shown_edges if edge["source"] in ids and edge["target"] in ids]
        deferred = progressive_result["deferred"]
    return {
        "nodes": shown_nodes,
        "edges": shown_edges,
        "level": level,
        "lens": lens,
        "collapsed": zoomed["collapsed"],
        "focused_nodes": lensed["focused_nodes"],
        "culled": culled,
        "deferred": deferred,
        "renderer_port": "GraphRenderer",
        "levels": list(ZOOM_LEVELS),
        "lenses": list(LENSES),
        "note_ru": "Линза меняет отображение и анализ, модель не копируется.",
    }


def catalog() -> dict[str, Any]:
    """Перечень уровней, линз и приёмов масштабирования для UI и справки."""
    return {
        "levels": [{"id": level, "title": ZOOM_TITLES[level]} for level in ZOOM_LEVELS],
        "lenses": [{"id": lens, "title": LENS_TITLES[lens],
                    "purpose_ru": list(LENS_PURPOSE[lens]),
                    "focus_types": list(LENS_FOCUS[lens]),
                    "focus_edge_kinds": list(LENS_EDGE_KINDS[lens])} for lens in LENSES],
        "scale_techniques": [
            {"id": "progressive", "ru": "Прогрессивная отрисовка по бюджету узлов"},
            {"id": "culling", "ru": "Отсечение вне видимого окна"},
            {"id": "aggregation", "ru": "Агрегация узлов в группы"},
            {"id": "bundling", "ru": "Объединение параллельных рёбер"},
            {"id": "incremental", "ru": "Дорисовка порциями без пересчёта модели"},
            {"id": "virtualization", "ru": "Виртуализация узлов: подпись только у видимых"},
            {"id": "minimap", "ru": "Мини-карта окна просмотра"},
            {"id": "coordinates", "ru": "Сохранение пользовательских координат узлов"},
        ],
        "renderer_port": "GraphRenderer",
        "modes": ["compact", "spatial"],
    }


def lens_for_kinds(kinds: Iterable[str] | None) -> str | None:
    """Линза, главные рёбра которой совпадают с выбранными классами рёбер."""
    if not kinds:
        return None
    wanted = set(kinds)
    for lens, lens_kinds in LENS_EDGE_KINDS.items():
        if wanted & set(lens_kinds):
            return lens
    return None

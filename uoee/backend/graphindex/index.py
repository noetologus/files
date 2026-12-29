"""L3: типизированный графовый индекс поверх IR-ревизии."""
from __future__ import annotations

from collections import defaultdict, deque
from typing import Any, Iterable

from backend.ir.models import IRDocument, IREdge, IRObject

HIERARCHY_KINDS = ("hierarchy", "inheritance")


class GraphIndex:
    """Индекс: рёбра по src/dst, типы, замыкания, компоненты."""

    def __init__(self, document: IRDocument) -> None:
        self.document = document
        self.objects: dict[str, IRObject] = {o.internal_uid: o for o in document.objects}
        self.by_native: dict[str, str] = {}
        for obj in document.objects:
            self.by_native.setdefault(obj.native_id, obj.internal_uid)
        self.out_edges: dict[str, list[IREdge]] = defaultdict(list)
        self.in_edges: dict[str, list[IREdge]] = defaultdict(list)
        self.by_type: dict[str, list[str]] = defaultdict(list)
        for edge in document.edges:
            self.out_edges[edge.src_uid].append(edge)
            self.in_edges[edge.dst_uid].append(edge)
        for obj in document.objects:
            self.by_type[obj.canonical_type].append(obj.internal_uid)

    def resolve(self, native_id: str) -> str | None:
        """uid по native_id."""
        return self.by_native.get(native_id)

    def label(self, uid: str) -> str:
        """Подпись объекта."""
        obj = self.objects.get(uid)
        if obj is None:
            return uid
        return obj.preferred_label or obj.native_id

    def children(self, uid: str, kinds: Iterable[str] = HIERARCHY_KINDS) -> list[str]:
        """Непосредственные потомки (по классам рёбер).

        Адаптеры направляют иерархическое ребро от узкого понятия к широкому
        (`SubClassOf(:Child :Parent)`), поэтому потомок — это `src` входящего ребра.
        """
        wanted = set(kinds)
        return sorted({e.src_uid for e in self.in_edges.get(uid, []) if e.kind in wanted})

    def parents(self, uid: str, kinds: Iterable[str] = HIERARCHY_KINDS) -> list[str]:
        """Непосредственные родители (широкие понятия)."""
        wanted = set(kinds)
        return sorted({e.dst_uid for e in self.out_edges.get(uid, []) if e.kind in wanted})

    def ancestors(self, uid: str, depth: int | None = None, kinds: Iterable[str] = HIERARCHY_KINDS) -> set[str]:
        """Транзитивные родители до указанной глубины."""
        return self._traverse(uid, depth, kinds, direction="in")

    def descendants(self, uid: str, depth: int | None = None, kinds: Iterable[str] = HIERARCHY_KINDS) -> set[str]:
        """Транзитивные потомки до указанной глубины."""
        return self._traverse(uid, depth, kinds, direction="out")

    def _traverse(self, start: str, depth: int | None, kinds: Iterable[str], *, direction: str) -> set[str]:
        step = self.parents if direction == "in" else self.children
        seen: set[str] = set()
        queue: deque[tuple[str, int]] = deque([(start, 0)])
        while queue:
            current, level = queue.popleft()
            if depth is not None and level >= depth:
                continue
            for neighbour in step(current, kinds):
                if neighbour not in seen:
                    seen.add(neighbour)
                    queue.append((neighbour, level + 1))
        seen.discard(start)
        return seen

    def neighbors(self, uid: str, kinds: Iterable[str] | None = None, depth: int = 1) -> set[str]:
        """Соседи по любым (или указанным) классам рёбер."""
        wanted = set(kinds) if kinds else None
        seen: set[str] = set()
        frontier = {uid}
        for _ in range(depth):
            next_frontier: set[str] = set()
            for current in frontier:
                for edge in self.out_edges.get(current, []) + self.in_edges.get(current, []):
                    if wanted is not None and edge.kind not in wanted:
                        continue
                    other = edge.dst_uid if edge.src_uid == current else edge.src_uid
                    if other not in seen and other != uid:
                        next_frontier.add(other)
            seen |= next_frontier
            frontier = next_frontier
        return seen

    def component(self, uid: str) -> set[str]:
        """Компонента связности по любым рёбрам."""
        seen = {uid}
        queue = deque([uid])
        while queue:
            current = queue.popleft()
            for edge in self.out_edges.get(current, []) + self.in_edges.get(current, []):
                other = edge.dst_uid if edge.src_uid == current else edge.src_uid
                if other not in seen:
                    seen.add(other)
                    queue.append(other)
        return seen

    def dependency_closure(self, uids: Iterable[str]) -> set[str]:
        """Транзитивное замыкание deps_hard."""
        seen: set[str] = set(uids)
        queue = deque(seen)
        while queue:
            current = queue.popleft()
            obj = self.objects.get(current)
            if obj is None:
                continue
            for dep in obj.deps_hard:
                if dep in self.objects and dep not in seen:
                    seen.add(dep)
                    queue.append(dep)
        return seen

    def signature_of(self, uids: Iterable[str]) -> set[str]:
        """Сигнатура набора объектов (символы)."""
        symbols: set[str] = set()
        for uid in uids:
            obj = self.objects.get(uid)
            if obj is not None:
                symbols.update(obj.signature)
        return symbols

    def projection(self, *, limit: int = 2000, kinds: Iterable[str] | None = None,
                   types: Iterable[str] | None = None) -> dict[str, Any]:
        """Проекция для UI: узлы и рёбра с ограничением (viewport)."""
        wanted_kinds = set(kinds) if kinds else None
        wanted_types = set(types) if types else None
        nodes: list[dict[str, Any]] = []
        kept: set[str] = set()
        for obj in self.document.objects:
            if wanted_types is not None and obj.canonical_type not in wanted_types:
                continue
            if len(nodes) >= limit:
                break
            kept.add(obj.internal_uid)
            nodes.append({
                "id": obj.internal_uid,
                "uid": obj.internal_uid,
                "native_id": obj.native_id,
                "label": obj.preferred_label or obj.native_id,
                "type": obj.canonical_type,
                "native_type": obj.native_type,
                "degree": len(self.out_edges.get(obj.internal_uid, [])) + len(self.in_edges.get(obj.internal_uid, [])),
            })
        edges = [
            {"id": e.edge_id, "source": e.src_uid, "target": e.dst_uid, "kind": e.kind,
             "predicate": e.native_predicate, "weight": e.weight}
            for e in self.document.edges
            if e.src_uid in kept and e.dst_uid in kept and (wanted_kinds is None or e.kind in wanted_kinds)
        ]
        return {"nodes": nodes, "edges": edges, "truncated": len(self.document.objects) > len(nodes),
                "total_objects": len(self.document.objects), "total_edges": len(self.document.edges)}

    def stats(self) -> dict[str, Any]:
        """Счётчики графа по типам и классам рёбер."""
        edge_kinds: dict[str, int] = defaultdict(int)
        for edge in self.document.edges:
            edge_kinds[edge.kind] += 1
        return {
            "objects": len(self.document.objects),
            "edges": len(self.document.edges),
            "by_type": {key: len(value) for key, value in sorted(self.by_type.items())},
            "by_edge_kind": dict(sorted(edge_kinds.items())),
            "dangling_edges": sum(1 for e in self.document.edges
                                  if e.src_uid not in self.objects or e.dst_uid not in self.objects),
        }

"""Семантический diff §9: 12 видов изменений, переименования, 8 оценок."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument
from backend.services.search import similarity

CHANGE_TYPES = (
    "add_object", "remove_object", "add_edge", "remove_edge", "update_payload", "rename", "move",
    "change_type", "merge", "split", "change_relation_kind", "change_provenance",
)
SCORE_NAMES = ("completeness", "precision", "recall", "structural_agreement", "semantic_agreement",
               "provenance_completeness", "conflict_rate", "evidence_sufficiency")


@dataclass
class Change:
    """Одно изменение между ревизиями."""

    change_type: str
    target: str
    before: Any = None
    after: Any = None
    evidence: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Сериализация изменения."""
        return {"change_type": self.change_type, "target": self.target, "before": self.before,
                "after": self.after, "evidence": self.evidence}


class _Matcher:
    """Сопоставление объектов по индексам: identity → native_id → похожесть.

    Индексы строятся один раз: без них сопоставление 52k объектов упирается в
    квадратичный перебор и diff ревизии с самой собой идёт минутами.
    """

    def __init__(self, target_index: GraphIndex) -> None:
        self.by_identity: dict[str, list[str]] = {}
        self.by_native: dict[str, str] = {}
        self.by_type: dict[str, list[str]] = {}
        for uid, obj in target_index.objects.items():
            self.by_identity.setdefault(obj.identity_key, []).append(uid)
            self.by_native.setdefault(obj.native_id, uid)
            self.by_type.setdefault(obj.canonical_type, []).append(uid)
        self.objects = target_index.objects

    def match(self, obj: Any, taken: set[str]) -> str | None:
        """Возвращает uid цели или None."""
        for uid in self.by_identity.get(obj.identity_key, ()):
            if uid not in taken:
                return uid
        native = self.by_native.get(obj.native_id)
        if native is not None and native not in taken:
            return native
        best: tuple[float, str] | None = None
        label = obj.preferred_label or obj.native_id
        for uid in self.by_type.get(obj.canonical_type, ()):
            if uid in taken:
                continue
            candidate = self.objects[uid]
            score = similarity(label, candidate.preferred_label or candidate.native_id)
            if score >= 0.85 and (best is None or score > best[0]):
                best = (score, uid)
        return best[1] if best else None


class DiffService:
    """Сравнение двух ревизий с обнаружением переименований."""

    def compute(self, source: IRDocument, target: IRDocument) -> dict[str, Any]:
        """Возвращает изменения, сводку и 8 оценок."""
        if source is target:
            return {"changes": [], "summary": {}, "scores": self._identical_scores(source),
                    "matched": len(source.objects), "identical": True}
        source_index = GraphIndex(source)
        target_index = GraphIndex(target)
        matcher = _Matcher(target_index)
        changes: list[Change] = []
        matched_target: set[str] = set()
        pairs: list[tuple[str, str, str]] = []
        for uid, obj in source_index.objects.items():
            candidate = matcher.match(obj, matched_target)
            if candidate is None:
                changes.append(Change("remove_object", obj.native_id, before=obj.to_dict()))
                continue
            matched_target.add(candidate)
            pairs.append((uid, candidate, "identity"))
            changes.extend(self._compare(obj, target_index.objects[candidate], source_index, target_index))
        for uid, obj in target_index.objects.items():
            if uid not in matched_target and not any(p[1] == uid for p in pairs):
                changes.append(Change("add_object", obj.native_id, after=obj.to_dict()))
        changes.extend(self._edge_changes(source, target, source_index, target_index))
        changes.extend(self._structural_changes(source_index, target_index, pairs))
        scores = self._scores(source, target, changes, pairs)
        summary: dict[str, int] = {}
        for change in changes:
            summary[change.change_type] = summary.get(change.change_type, 0) + 1
        return {"changes": [change.to_dict() for change in changes], "summary": summary,
                "scores": scores, "matched": len(pairs)}

    def _compare(self, before: Any, after: Any, source_index: GraphIndex,
                 target_index: GraphIndex) -> list[Change]:
        changes: list[Change] = []
        if before.preferred_label != after.preferred_label:
            changes.append(Change("rename", before.native_id, before.preferred_label, after.preferred_label))
        if before.canonical_type != after.canonical_type:
            changes.append(Change("change_type", before.native_id, before.canonical_type, after.canonical_type))
        if before.payload != after.payload:
            changed = sorted(set(before.payload) | set(after.payload))
            diff = {key: {"before": before.payload.get(key), "after": after.payload.get(key)}
                    for key in changed if before.payload.get(key) != after.payload.get(key)}
            changes.append(Change("update_payload", before.native_id, None, diff))
        if before.provenance_ref != after.provenance_ref:
            changes.append(Change("change_provenance", before.native_id, before.provenance_ref,
                                  after.provenance_ref))
        before_parents = set(source_index.parents(before.internal_uid))
        after_parents = set(target_index.parents(after.internal_uid))
        if before_parents != after_parents:
            changes.append(Change("move", before.native_id, sorted(before_parents), sorted(after_parents)))
        return changes

    def _edge_changes(self, source: IRDocument, target: IRDocument, source_index: GraphIndex,
                      target_index: GraphIndex) -> list[Change]:
        changes: list[Change] = []
        def key(edge: Any, index: GraphIndex) -> tuple[str, str, str, str]:
            src = index.objects.get(edge.src_uid)
            dst = index.objects.get(edge.dst_uid)
            return (src.native_id if src else edge.src_uid, edge.native_predicate or "",
                    dst.native_id if dst else edge.dst_uid, edge.kind)

        source_edges = {key(edge, source_index): edge for edge in source.edges}
        target_edges = {key(edge, target_index): edge for edge in target.edges}
        for edge_key, edge in source_edges.items():
            if edge_key not in target_edges:
                changes.append(Change("remove_edge", f"{edge_key[0]} -{edge_key[1]}-> {edge_key[2]}",
                                      before=edge_key[3]))
        for edge_key, edge in target_edges.items():
            if edge_key not in source_edges:
                changes.append(Change("add_edge", f"{edge_key[0]} -{edge_key[1]}-> {edge_key[2]}",
                                      after=edge_key[3]))
            elif source_edges[edge_key].kind != edge.kind:
                changes.append(Change("change_relation_kind", f"{edge_key[0]} -{edge_key[1]}-> {edge_key[2]}",
                                      source_edges[edge_key].kind, edge.kind))
        return changes

    def _structural_changes(self, source_index: GraphIndex, target_index: GraphIndex,
                            pairs: list[tuple[str, str, str]]) -> list[Change]:
        changes: list[Change] = []
        targets_per_source: dict[str, set[str]] = {}
        for uid, target_uid, _tier in pairs:
            targets_per_source.setdefault(uid, set()).add(target_uid)
        for uid, targets in targets_per_source.items():
            if len(targets) > 1:
                changes.append(Change("split", source_index.objects[uid].native_id, 1, len(targets)))
        merged: dict[str, list[str]] = {}
        for uid, target_uid, _tier in pairs:
            merged.setdefault(target_uid, []).append(source_index.objects[uid].native_id)
        for target_uid, sources in merged.items():
            if len(sources) > 1:
                changes.append(Change("merge", target_index.objects[target_uid].native_id, sources, 1))
        return changes

    def _identical_scores(self, document: IRDocument) -> dict[str, float]:
        """Оценки сравнения документа с самим собой: совпадение полное."""
        with_provenance = sum(1 for obj in document.objects if obj.provenance_ref)
        return {"completeness": 1.0, "precision": 1.0, "recall": 1.0, "structural_agreement": 1.0,
                "semantic_agreement": 1.0,
                "provenance_completeness": round(with_provenance / max(1, len(document.objects)), 3),
                "conflict_rate": 0.0, "evidence_sufficiency": 0.0}

    def _scores(self, source: IRDocument, target: IRDocument, changes: list[Change],
                pairs: list[tuple[str, str, str]]) -> dict[str, float]:
        total = max(1, len(source.objects))
        removed = sum(1 for c in changes if c.change_type == "remove_object")
        added = sum(1 for c in changes if c.change_type == "add_object")
        conflicts = sum(1 for c in changes if c.change_type in ("change_type", "merge", "split"))
        with_provenance = sum(1 for obj in target.objects if obj.provenance_ref)
        return {
            "completeness": round(len(pairs) / total, 3),
            "precision": round(len(pairs) / max(1, len(pairs) + added), 3),
            "recall": round(len(pairs) / max(1, len(pairs) + removed), 3),
            "structural_agreement": round(1 - abs(len(source.edges) - len(target.edges)) /
                                          max(1, len(source.edges) + len(target.edges)), 3),
            "semantic_agreement": round(len(pairs) / max(1, len(target.objects)), 3),
            "provenance_completeness": round(with_provenance / max(1, len(target.objects)), 3),
            "conflict_rate": round(conflicts / max(1, len(changes)), 3),
            "evidence_sufficiency": round(sum(1 for c in changes if c.evidence) / max(1, len(changes)), 3),
        }

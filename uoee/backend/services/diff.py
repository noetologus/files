"""Семантический diff §9: 12 видов изменений, переименования, 8 оценок."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument
from backend.services.search import normalize_query, similarity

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


class DiffService:
    """Сравнение двух ревизий с обнаружением переименований."""

    def compute(self, source: IRDocument, target: IRDocument) -> dict[str, Any]:
        """Возвращает изменения, сводку и 8 оценок."""
        source_index = GraphIndex(source)
        target_index = GraphIndex(target)
        changes: list[Change] = []
        matched_target: set[str] = set()
        pairs: list[tuple[str, str, str]] = []
        for uid, obj in source_index.objects.items():
            candidate = self._match(obj, source_index, target_index, matched_target)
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

    def _match(self, obj: Any, source_index: GraphIndex, target_index: GraphIndex,
               taken: set[str]) -> str | None:
        for uid, candidate in target_index.objects.items():
            if uid in taken:
                continue
            if candidate.identity_key == obj.identity_key:
                return uid
        for uid, candidate in target_index.objects.items():
            if uid in taken:
                continue
            if candidate.native_id == obj.native_id:
                return uid
        best: tuple[float, str] | None = None
        for uid, candidate in target_index.objects.items():
            if uid in taken or candidate.canonical_type != obj.canonical_type:
                continue
            score = similarity(obj.preferred_label or obj.native_id, candidate.preferred_label or candidate.native_id)
            if score >= 0.85 and (best is None or score > best[0]):
                best = (score, uid)
        return best[1] if best else None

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
        target_by_label: dict[str, list[str]] = {}
        for obj in target_index.objects.values():
            target_by_label.setdefault(normalize_query(obj.preferred_label or obj.native_id), []).append(obj.native_id)
        for uid, target_uid, _tier in pairs:
            obj = source_index.objects[uid]
            label = normalize_query(obj.preferred_label or obj.native_id)
            matches = target_by_label.get(label, [])
            if len(matches) > 1:
                changes.append(Change("split", obj.native_id, 1, len(matches)))
        merged: dict[str, list[str]] = {}
        for uid, target_uid, _tier in pairs:
            merged.setdefault(target_uid, []).append(source_index.objects[uid].native_id)
        for target_uid, sources in merged.items():
            if len(sources) > 1:
                changes.append(Change("merge", target_index.objects[target_uid].native_id, sources, 1))
        return changes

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

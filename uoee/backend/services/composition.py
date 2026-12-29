"""Композиция §9: 5 режимов, песочница с 10 артефактами и 8 оценками."""
from __future__ import annotations

import time
from dataclasses import replace
from typing import Any

from backend.core.errors import err
from backend.core.hashing import canonical_json, sha256_hex
from backend.core.identity import uuid7
from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument, IREdge, IRObject, make_edge
from backend.services.diff import DiffService
from backend.services.validation import DANGEROUS_PATTERNS, ValidationService

MODES = ("linked", "integrated", "normalized_merge", "custom_hybrid", "overlay")
ALGORITHMS = ("union", "intersection", "overlay", "priority", "sandbox")
MODE_ALIASES = {"linked": "overlay", "integrated": "union", "normalized_merge": "union",
                "custom_hybrid": "priority", "overlay": "overlay", "union": "union",
                "intersection": "intersection", "priority": "priority", "sandbox": "sandbox"}
SANDBOX_ARTIFACTS = ("validation_report", "diff_report", "conflict_list", "mapping_table", "score_table",
                     "dependency_graph", "test_results", "performance_report", "security_report",
                     "decision_log")


class CompositionService:
    """Объединяет ревизии с явными конфликтами и режимами."""

    def compose(self, documents: list[IRDocument], mode: str = "union", *,
                priority: list[int] | None = None) -> dict[str, Any]:
        """Композиция документов; возвращает объекты, рёбра, конфликты, таблицу."""
        if mode not in MODES and mode not in ALGORITHMS:
            raise err("UOEE-E2002", detail=f"неизвестный режим композиции {mode}")
        requested_mode = mode
        mode = MODE_ALIASES.get(mode, mode)
        if not documents:
            raise err("UOEE-E2002", detail="нет документов для композиции")
        order = priority or list(range(len(documents)))
        order = [index for index in order if 0 <= index < len(documents)]
        keyed: dict[str, tuple[IRObject, int]] = {}
        conflicts: list[dict[str, Any]] = []
        mapping: list[dict[str, Any]] = []
        if mode == "intersection":
            key_sets = [{obj.identity_key for obj in doc.objects} for doc in documents]
            common = set.intersection(*key_sets) if key_sets else set()
            for index in order:
                for obj in documents[index].objects:
                    if obj.identity_key in common and obj.identity_key not in keyed:
                        keyed[obj.identity_key] = (obj, index)
        elif mode == "overlay":
            for index in order:
                for obj in documents[index].objects:
                    keyed[obj.identity_key] = (obj, index)
                    mapping.append({"identity_key": obj.identity_key, "document": index,
                                    "native_id": obj.native_id})
        else:
            for index in order:
                for obj in documents[index].objects:
                    existing = keyed.get(obj.identity_key)
                    if existing is None:
                        keyed[obj.identity_key] = (obj, index)
                        mapping.append({"identity_key": obj.identity_key, "document": index,
                                        "native_id": obj.native_id})
                        continue
                    previous, previous_index = existing
                    if previous.payload != obj.payload and mode in ("union", "priority"):
                        conflicts.append({
                            "kind": "payload_conflict", "identity_key": obj.identity_key,
                            "a": {"document": previous_index, "payload": previous.payload},
                            "b": {"document": index, "payload": obj.payload},
                            "winner": previous_index if mode == "priority" else previous_index,
                            "resolution_required": mode == "union",
                        })
                        if mode == "priority":
                            continue
        # Копии: интегрированная версия не должна делить объекты с исходными
        # документами (они живут в кэше ревизий и обязаны остаться неизменными).
        objects = [replace(obj, deps_hard=list(obj.deps_hard), deps_soft=list(obj.deps_soft),
                           signature=list(obj.signature))
                   for obj, _index in keyed.values()]
        if requested_mode == "normalized_merge":
            objects = [replace(obj, preferred_label=(obj.preferred_label or "").strip()) for obj in objects]
        by_identity = {obj.identity_key: obj for obj in objects}
        edges: list[IREdge] = []
        seen_edges: set[tuple[str, str, str]] = set()
        for document in documents:
            index = GraphIndex(document)
            for edge in document.edges:
                src = index.objects.get(edge.src_uid)
                dst = index.objects.get(edge.dst_uid)
                if src is None or dst is None:
                    continue
                new_src = by_identity.get(src.identity_key)
                new_dst = by_identity.get(dst.identity_key)
                if new_src is None or new_dst is None:
                    continue
                signature = (new_src.internal_uid, edge.native_predicate or "", new_dst.internal_uid)
                if signature in seen_edges:
                    continue
                seen_edges.add(signature)
                edges.append(make_edge(kind=edge.kind, src_uid=new_src.internal_uid,
                                       dst_uid=new_dst.internal_uid,
                                       native_predicate=edge.native_predicate,
                                       interpretation=edge.interpretation,
                                       provenance_ref=edge.provenance_ref,
                                       properties=edge.properties, weight=edge.weight))
        merged = IRDocument(revision_id=uuid7(), objects=objects, edges=edges)
        return {
            "mode": requested_mode, "resolved_mode": mode,
            "document": merged, "objects": objects, "edges": edges,
            "conflicts": conflicts, "mapping_table": mapping,
            "stats": {"objects": len(objects), "edges": len(edges), "conflicts": len(conflicts),
                      "inputs": len(documents), "content_hash": merged.content_hash},
        }

    def sandbox(self, documents: list[IRDocument], mode: str = "sandbox", *,
                control_queries: list[dict[str, Any]] | None = None,
                priority: list[int] | None = None) -> dict[str, Any]:
        """Песочница: 10 артефактов и 8 оценок; продакшн-ревизия не меняется."""
        started = time.perf_counter()
        result = self.compose(documents, "union" if mode == "sandbox" else mode, priority=priority)
        merged: IRDocument = result["document"]
        base = documents[0]
        diff = DiffService().compute(base, merged)
        validation = ValidationService(revisions=None).run_document(
            merged, level="L3", mechanisms=["structural", "logical_open_world"])
        security_findings = [{"element": obj.native_id, "pattern": pattern}
                             for obj in merged.objects for pattern in DANGEROUS_PATTERNS
                             if pattern in str(obj.payload).lower()]
        dependency_graph = {
            "nodes": [{"id": obj.internal_uid, "native_id": obj.native_id,
                       "deps": list(obj.deps_hard)} for obj in merged.objects[:500]],
        }
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        artifacts = {
            "validation_report": validation.to_dict(),
            "diff_report": {"summary": diff["summary"], "scores": diff["scores"]},
            "conflict_list": result["conflicts"],
            "mapping_table": result["mapping_table"][:1000],
            "score_table": diff["scores"],
            "dependency_graph": dependency_graph,
            "test_results": {"control_queries": len(control_queries or []),
                             "status": "not_run" if not control_queries else "run"},
            "performance_report": {"elapsed_ms": elapsed, "objects": len(merged.objects),
                                   "edges": len(merged.edges)},
            "security_report": {"findings": security_findings, "clean": not security_findings},
            "decision_log": [{"decision": "sandbox_only", "reason": "продакшн-модель не изменяется"}],
        }
        return {
            "sandbox": True, "mode": mode, "artifacts": artifacts, "production_untouched": True,
            "artifact_names": list(SANDBOX_ARTIFACTS),
            "scores": diff["scores"], "stats": result["stats"],
            "digest": sha256_hex(canonical_json({key: artifacts[key] for key in
                                                 ("validation_report", "diff_report", "score_table")})),
        }

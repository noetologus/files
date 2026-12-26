"""Сопоставление §9: каскад S1–S8, карточки кандидатов, конфликты, решения."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from backend.core.errors import err
from backend.core.identity import uuid7
from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument
from backend.services.search import normalize_query, similarity

TIERS = {
    "S1": "identity_key", "S2": "native_id", "S3": "label_exact", "S4": "label_fuzzy",
    "S5": "synonyms", "S6": "structural", "S7": "lexical", "S8": "ai",
}
CONFLICT_KINDS = ("type_mismatch", "cardinality", "datatype", "unit", "direction", "provenance")
# Ступень каскада → тип соответствия §9. Совпадение подписи или лексики — не эквивалентность:
# эквивалентность подтверждает только совпавший identity_key, точный native_id даёт ExactMapping.
MAPPING_TYPE_BY_TIER = {
    "S1": "Equivalent", "S2": "ExactMapping", "S3": "Related", "S4": "Related",
    "S5": "Related", "S6": "Related", "S7": "Related", "S8": "Unresolved",
}
LEXICAL_TIERS = ("S3", "S4", "S5", "S7")
RESOLUTIONS = ("A", "B", "both", "manual", "split", "new")


@dataclass
class Candidate:
    """Карточка кандидата сопоставления."""

    source_uid: str
    target_uid: str
    score: float
    tier: str
    evidence: list[str] = field(default_factory=list)
    conflicts: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Сериализация кандидата."""
        return {"source_uid": self.source_uid, "target_uid": self.target_uid, "score": round(self.score, 3),
                "tier": self.tier, "tier_ru": TIERS[self.tier],
                "mapping_type": MAPPING_TYPE_BY_TIER.get(self.tier, "Unresolved"),
                "evidence": self.evidence, "conflicts": self.conflicts,
                "conflict_count": len(self.conflicts)}


class MatchingService:
    """Каскад сопоставления с порогом, конфликтами и решением агента."""

    def __init__(self) -> None:
        self.decisions: dict[str, dict[str, Any]] = {}

    def run(self, source: IRDocument, target: IRDocument, *, threshold: float = 0.8,
            ai_suggestions: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        """Выполняет каскад и возвращает карточки, таблицу и оценки."""
        source_index = GraphIndex(source)
        target_index = GraphIndex(target)
        candidates: list[Candidate] = []
        used: set[str] = set()
        for uid, obj in sorted(source_index.objects.items(), key=lambda item: item[1].native_id):
            candidate = self._match(obj, uid, source_index, target_index, used, ai_suggestions or [])
            if candidate is not None and candidate.score >= threshold:
                used.add(candidate.target_uid)
                candidates.append(candidate)
        unmatched_source = [uid for uid in source_index.objects if uid not in {c.source_uid for c in candidates}]
        unmatched_target = [uid for uid in target_index.objects if uid not in used]
        table = [{"source": source_index.objects[c.source_uid].native_id,
                  "target": target_index.objects[c.target_uid].native_id, "tier": c.tier,
                  "mapping_type": c.to_dict()["mapping_type"],
                  "score": round(c.score, 3), "conflicts": len(c.conflicts)} for c in candidates]
        conflicts = [{"id": uuid7(), "source": source_index.objects[c.source_uid].native_id,
                      "target": target_index.objects[c.target_uid].native_id, **conflict}
                     for c in candidates for conflict in c.conflicts]
        return {
            "candidates": [c.to_dict() for c in candidates],
            "mapping_table": table,
            "conflicts": conflicts,
            "unmatched_source": [source_index.objects[uid].native_id for uid in unmatched_source],
            "unmatched_target": [target_index.objects[uid].native_id for uid in unmatched_target],
            "scores": {
                "matched": len(candidates),
                "auto_rate": round(len(candidates) / max(1, len(source.objects)), 3),
                "conflict_rate": round(len(conflicts) / max(1, len(candidates)), 3),
                "mean_score": round(sum(c.score for c in candidates) / max(1, len(candidates)), 3),
                "tier_distribution": {tier: sum(1 for c in candidates if c.tier == tier) for tier in TIERS},
            },
        }

    def _match(self, obj: Any, uid: str, source_index: GraphIndex, target_index: GraphIndex,
               used: set[str], ai_suggestions: list[dict[str, Any]]) -> Candidate | None:
        for tier, predicate in (
            ("S1", lambda other: other.identity_key == obj.identity_key),
            ("S2", lambda other: other.native_id == obj.native_id),
        ):
            for target_uid, other in target_index.objects.items():
                if target_uid in used:
                    continue
                if predicate(other):
                    return self._candidate(uid, target_uid, 1.0, tier, source_index, target_index,
                                           [f"{TIERS[tier]}: совпадение"])
        label = normalize_query(obj.preferred_label or obj.native_id)
        for target_uid, other in target_index.objects.items():
            if target_uid in used or other.canonical_type != obj.canonical_type:
                continue
            other_label = normalize_query(other.preferred_label or other.native_id)
            if label and label == other_label:
                return self._candidate(uid, target_uid, 0.95, "S3", source_index, target_index,
                                       ["точное совпадение подписи"])
        best: Candidate | None = None
        for target_uid, other in target_index.objects.items():
            if target_uid in used or other.canonical_type != obj.canonical_type:
                continue
            other_label = other.preferred_label or other.native_id
            score = similarity(obj.preferred_label or obj.native_id, other_label)
            synonyms = set(obj.payload.get("synonyms") or []) | set(other.payload.get("synonyms") or [])
            if normalize_query(other_label) in {normalize_query(s) for s in synonyms if s}:
                candidate = self._candidate(uid, target_uid, 0.9, "S5", source_index, target_index,
                                            ["совпадение по синониму"])
            elif score >= 0.85:
                candidate = self._candidate(uid, target_uid, score, "S4", source_index, target_index,
                                            [f"нечёткое совпадение {score:.2f}"])
            elif self._structural_similar(uid, target_uid, source_index, target_index) >= 0.6:
                candidate = self._candidate(uid, target_uid, 0.7, "S6", source_index, target_index,
                                            ["совпадение окружения"])
            elif score >= 0.6:
                candidate = self._candidate(uid, target_uid, score, "S7", source_index, target_index,
                                            [f"лексическая близость {score:.2f}"])
            else:
                continue
            if best is None or candidate.score > best.score:
                best = candidate
        for suggestion in ai_suggestions:
            if suggestion.get("source") == obj.native_id and best is None:
                target_uid = target_index.resolve(str(suggestion.get("target")))
                if target_uid and target_uid not in used:
                    return self._candidate(uid, target_uid, float(suggestion.get("score", 0.75)), "S8",
                                           source_index, target_index, ["подсказка ИИ"])
        return best

    def _structural_similar(self, uid: str, target_uid: str, source_index: GraphIndex,
                            target_index: GraphIndex) -> float:
        left = {source_index.label(child) for child in source_index.children(uid)}
        right = {target_index.label(child) for child in target_index.children(target_uid)}
        if not left and not right:
            return 0.0
        return len(left & right) / max(1, len(left | right))

    def _candidate(self, uid: str, target_uid: str, score: float, tier: str, source_index: GraphIndex,
                   target_index: GraphIndex, evidence: list[str]) -> Candidate:
        left = source_index.objects[uid]
        right = target_index.objects[target_uid]
        conflicts: list[dict[str, Any]] = []
        if left.canonical_type != right.canonical_type:
            conflicts.append({"kind": "type_mismatch", "a": left.canonical_type, "b": right.canonical_type})
        left_card = left.payload.get("cardinality")
        right_card = right.payload.get("cardinality")
        if left_card is not None and right_card is not None and left_card != right_card:
            conflicts.append({"kind": "cardinality", "a": left_card, "b": right_card})
        left_range = (left.payload.get("range") or [None])[0]
        right_range = (right.payload.get("range") or [None])[0]
        if left_range and right_range and left_range != right_range:
            conflicts.append({"kind": "datatype", "a": left_range, "b": right_range})
        left_unit = left.payload.get("unit")
        right_unit = right.payload.get("unit")
        if left_unit and right_unit and left_unit != right_unit:
            conflicts.append({"kind": "unit", "a": left_unit, "b": right_unit})
        if left.payload.get("inverse_of") and right.payload.get("inverse_of") and \
                left.payload["inverse_of"] != right.payload["inverse_of"]:
            conflicts.append({"kind": "direction", "a": left.payload["inverse_of"],
                              "b": right.payload["inverse_of"]})
        if left.provenance_ref and right.provenance_ref and left.provenance_ref != right.provenance_ref:
            conflicts.append({"kind": "provenance", "a": left.provenance_ref, "b": right.provenance_ref})
        return Candidate(source_uid=uid, target_uid=target_uid, score=score, tier=tier, evidence=evidence,
                         conflicts=conflicts)

    def decide(self, conflict_id: str, resolution: str, *, note: str = "") -> dict[str, Any]:
        """Фиксирует решение по конфликту (A/B/both/manual/split/new)."""
        if resolution not in RESOLUTIONS:
            raise err("UOEE-E2002", detail=f"недопустимое решение {resolution}")
        self.decisions[conflict_id] = {"conflict_id": conflict_id, "resolution": resolution, "note": note,
                                       "status": "decided"}
        return self.decisions[conflict_id]

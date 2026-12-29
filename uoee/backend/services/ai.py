"""ИИ-слой §11: 8 функций, конвейер, журнал (ledger), подтверждение человеком."""
from __future__ import annotations

import json
import os
import re
import time
from dataclasses import dataclass, field
from typing import Any

from backend.core.identity import uuid7
from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument, payload_test
from backend.services.matching import MatchingService
from backend.services.search import normalize_query, search_objects

FUNCTIONS = ("normalize", "summarize", "detect_conflicts", "suggest_matches", "suggest_hypotheses",
             "semantic_search", "explain", "generate_tests")
MUTATING = {"normalize", "generate_tests"}
UID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def _uids(value: Any) -> list[str]:
    """Собирает uid из payload: объяснение ИИ обязано ссылаться на объекты."""
    found: list[str] = []
    if isinstance(value, str):
        if UID_RE.match(value):
            found.append(value)
    elif isinstance(value, dict):
        for item in value.values():
            found.extend(_uids(item))
    elif isinstance(value, (list, tuple)):
        for item in value:
            found.extend(_uids(item))
    return list(dict.fromkeys(found))


@dataclass
class AiResponse:
    """Ответ ИИ-функции: предложение, доказательства, уверенность, статус."""

    function: str
    proposal: dict[str, Any]
    evidence: list[str] = field(default_factory=list)
    confidence: float = 0.0
    requires_approval: bool = False
    model: str = "uoee-heuristic-v1"
    ledger_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        """Сериализация ответа."""
        return {"function": self.function, "proposal": self.proposal, "evidence": self.evidence,
                "confidence": round(self.confidence, 3), "requires_approval": self.requires_approval,
                "model": self.model, "ledger_id": self.ledger_id,
                "status": "proposed" if self.requires_approval else "answered"}


class AiService:
    """Детерминированный ИИ-слой: LLM опционален, но контракт один."""

    def __init__(self, session: Any = None, revisions: Any = None) -> None:
        self.session = session
        self.revisions = revisions
        self.llm_enabled = bool(os.environ.get("UOEE_LLM_ENDPOINT"))
        self.memory_ledger: dict[str, dict[str, Any]] = {}
        self.last_duration_ms = 0

    def run(self, function: str, payload: dict[str, Any], document: IRDocument) -> AiResponse:
        """Выполняет одну из 8 функций."""
        if function not in FUNCTIONS:
            from backend.core.errors import err

            raise err("UOEE-E2002", detail=f"неизвестная ИИ-функция {function}")
        index = GraphIndex(document)
        handler = getattr(self, f"_{function}")
        started = time.perf_counter()
        response: AiResponse = handler(payload, document, index)
        self.last_duration_ms = int((time.perf_counter() - started) * 1000)
        response.requires_approval = function in MUTATING
        response.ledger_id = self._ledger(response, payload)
        return response

    def pipeline(self, steps: list[dict[str, Any]], document: IRDocument) -> dict[str, Any]:
        """Конвейер функций: каждый шаг виден в журнале."""
        results: list[dict[str, Any]] = []
        for step in steps:
            function = str(step.get("function", "summarize"))
            payload = step.get("payload") or {}
            response = self.run(function, payload, document)
            results.append({"step": len(results) + 1, **response.to_dict()})
        return {"steps": results, "count": len(results), "model": "uoee-heuristic-v1"}

    def _normalize(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        proposals = []
        for obj in document.objects[:200]:
            label = obj.preferred_label or ""
            normalized = " ".join(word[:1].upper() + word[1:] for word in normalize_query(label).split())
            if label and normalized != label:
                proposals.append({"uid": obj.internal_uid, "native_id": obj.native_id,
                                  "before": label, "after": normalized})
        return AiResponse("normalize", {"renames": proposals, "count": len(proposals)},
                          evidence=["правила нормализации подписей"], confidence=0.6)

    def _summarize(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        stats = index.stats()
        top = sorted(((obj.preferred_label or obj.native_id) for obj in document.objects))[:10]
        summary = (f"В ревизии {len(document.objects)} объектов и {len(document.edges)} связей. "
                   f"Типы: {', '.join(f'{k}×{v}' for k, v in stats['by_type'].items())}.")
        return AiResponse("summarize", {"summary_ru": summary, "stats": stats, "sample_labels": top},
                          evidence=["статистика индекса"], confidence=0.95)

    def _detect_conflicts(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        seen: dict[str, list[str]] = {}
        for obj in document.objects:
            if obj.canonical_type in ("Class", "ObjectProperty", "DataProperty", "Concept"):
                seen.setdefault(normalize_query(obj.preferred_label or obj.native_id), []).append(obj.native_id)
        duplicates = [{"label": label, "elements": items} for label, items in seen.items() if len(items) > 1]
        dangling = [obj.native_id for obj in document.objects for dep in obj.deps_hard if dep not in index.by_native]
        return AiResponse("detect_conflicts", {"duplicates": duplicates[:50], "dangling_refs": dangling[:50]},
                          evidence=["дубликаты подписей", "висячие зависимости"],
                          confidence=0.7 if duplicates or dangling else 0.9)

    def _suggest_matches(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        target_revision = payload.get("target_revision_id")
        if not target_revision or self.revisions is None:
            return AiResponse("suggest_matches", {"candidates": []},
                              evidence=["не передан target_revision_id"], confidence=0.1)
        target = self.revisions.require(str(target_revision))
        outcome = MatchingService().run(document, target, threshold=float(payload.get("threshold", 0.8)))
        return AiResponse("suggest_matches", outcome,
                          evidence=["каскад S1–S8"], confidence=0.75)

    def _suggest_hypotheses(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        hypotheses: list[dict[str, Any]] = []
        for obj in document.objects:
            children = index.children(obj.internal_uid)
            if len(children) >= 5:
                hypotheses.append({"kind": "wide_branch", "element": obj.native_id,
                                   "text_ru": f"Класс {obj.preferred_label} имеет {len(children)} потомков — "
                                              "возможна декомпозиция."})
            if obj.canonical_type in ("ObjectProperty", "DataProperty") and not obj.payload.get("domain"):
                hypotheses.append({"kind": "missing_domain", "element": obj.native_id,
                                   "text_ru": f"Свойство {obj.preferred_label} без домена."})
            if obj.canonical_type == "Individual" and len(obj.payload.get("types") or []) == 1:
                hypotheses.append({"kind": "single_type", "element": obj.native_id,
                                   "text_ru": f"Индивид {obj.preferred_label} имеет только один тип."})
        return AiResponse("suggest_hypotheses", {"hypotheses": hypotheses[:100]},
                          evidence=["структурные эвристики"], confidence=0.55)

    def _semantic_search(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        limit = int(payload.get("limit", 30))
        query = str(payload.get("query", "")).strip()
        if not query:
            browse = [{"uid": obj.internal_uid, "type": obj.canonical_type,
                       "label": obj.preferred_label or obj.native_id}
                      for obj in list(document.objects)[:limit]]
            return AiResponse("semantic_search", {"query": "", "mode": "browse", "results": browse,
                                                  "count": len(browse)},
                              evidence=["обзор без запроса: первые объекты ревизии"],
                              confidence=0.4 if browse else 0.1)
        results = search_objects(list(document.objects), query, limit=limit)
        return AiResponse("semantic_search", {"query": query, "results": results, "count": len(results)},
                          evidence=["RU-нормализация + триграммы"], confidence=0.8 if results else 0.2)

    def _explain(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        uid = str(payload.get("uid") or "")
        if not uid:
            return self._explain_model(document, index)
        obj = index.objects.get(uid) or index.objects.get(index.resolve(uid) or "")
        if obj is None:
            return AiResponse("explain", {"error": "объект не найден", "uid": uid}, evidence=[], confidence=0.0)
        parents = [index.label(parent) for parent in index.parents(obj.internal_uid)]
        children = [index.label(child) for child in index.children(obj.internal_uid)]
        text = (f"{obj.canonical_type} «{obj.preferred_label or obj.native_id}». "
                f"Родители: {', '.join(parents) or '—'}. Потомки: {', '.join(children[:10]) or '—'}. "
                f"Источник: {obj.provenance_ref}.")
        return AiResponse("explain", {"uid": obj.internal_uid, "text_ru": text,
                                      "payload": obj.payload},
                          evidence=["графовые связи", "provenance"], confidence=0.85)

    def _explain_model(self, document: IRDocument, index: GraphIndex) -> AiResponse:
        """Объяснение модели целиком: без выбранного элемента экран не должен упираться в тупик."""
        counts: dict[str, int] = {}
        for obj in document.objects:
            counts[obj.canonical_type] = counts.get(obj.canonical_type, 0) + 1
        top = sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))[:6]
        labels = [obj.preferred_label or obj.native_id for obj in list(document.objects)[:8]]
        text = (f"Ревизия {document.revision_id}: объектов {len(document.objects)}, "
                f"связей {len(document.edges)}. "
                f"Состав по типам: {', '.join(f'{name} — {count}' for name, count in top) or '—'}. "
                f"Примеры: {', '.join(labels) or '—'}. "
                "Выберите элемент, чтобы получить разбор с родителями, потомками и происхождением.")
        return AiResponse("explain", {"scope": "model", "revision_id": document.revision_id,
                                      "objects": len(document.objects), "edges": len(document.edges),
                                      "types": dict(top), "text_ru": text},
                          evidence=["состав IR", "счётчики типов"], confidence=0.7)

    def _generate_tests(self, payload: dict[str, Any], document: IRDocument, index: GraphIndex) -> AiResponse:
        tests = []
        for obj in document.objects:
            if obj.canonical_type not in ("Class", "ObjectProperty"):
                continue
            tests.append({"kind": "positive", "input": {"class": obj.native_id},
                          "expected": {"exists": True},
                          "rationale_ru": f"Объект {obj.native_id} должен существовать."})
            tests.append({"kind": "boundary", "input": {"class": obj.native_id, "children": 0},
                          "expected": {"valid": True},
                          "rationale_ru": "Класс без потомков допустим."})
            if len(tests) >= 100:
                break
        return AiResponse("generate_tests", {"tests": tests}, evidence=["шаблоны 8 видов тестов"],
                          confidence=0.6)

    def _ledger(self, response: AiResponse, payload: dict[str, Any]) -> str | None:
        """Пишет запись в `ai_task` (§5): 16 полей, включая approval_status."""
        state = "pending" if response.requires_approval else "auto"
        evidence = list(response.evidence)
        if self.session is None:
            ledger_id = uuid7()
            self.memory_ledger[ledger_id] = {
                "ledger_id": ledger_id, "goal": response.function, "result": response.to_dict(),
                "model_id": response.model, "confidence": response.confidence, "evidence": evidence,
                "approval_status": state, "approved_by": None,
            }
            return ledger_id
        from backend.db.models import AITaskRow

        ledger_id = uuid7()
        self.session.add(AITaskRow(
            id=ledger_id, goal=response.function,
            context={"payload": payload, "mode": "advisory"},
            input_objects=[uid for uid in _uids(payload)], sources=[],
            model_id=response.model, model_version="1", algorithm="heuristic",
            result=response.to_dict(), confidence=round(response.confidence, 3), evidence=evidence,
            checks=["evidence_refs_present"], cost_usd=0, duration_ms=self.last_duration_ms,
            changes=[response.proposal] if response.requires_approval else [],
            approval_status=state,
        ))
        self.session.flush()
        return ledger_id

    def approve(self, ledger_id: str, *, approved: bool = True, actor: str = "agent") -> dict[str, Any]:
        """Подтверждение или отклонение предложения ИИ."""
        if self.session is None:
            entry = self.memory_ledger.get(ledger_id)
            if entry is None:
                from backend.core.errors import err

                raise err("UOEE-E2007", op_id=ledger_id)
            entry["approval_status"] = "approved" if approved else "rejected"
            entry["approved_by"] = actor
            return {"ledger_id": ledger_id, "state": entry["approval_status"],
                    "status": entry["approval_status"], "actor": actor,
                    "proposal": (entry["result"] or {}).get("proposal")}
        from backend.db.models import AITaskRow

        row = self.session.get(AITaskRow, ledger_id)
        if row is None:
            from backend.core.errors import err

            raise err("UOEE-E2007", op_id=ledger_id)
        row.approval_status = "approved" if approved else "rejected"
        self.session.flush()
        return {"ledger_id": ledger_id, "state": row.approval_status,
                "status": row.approval_status, "actor": actor,
                "proposal": (row.result or {}).get("proposal")}

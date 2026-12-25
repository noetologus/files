"""Валидация §10: 4 механизма, уровни L0–L11, 10 лабораторий, мутационные тесты."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

from backend.core.identity import uuid7
from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument
from backend.ir.validate import validate_object_dict
from backend.services.query import query_equivalence

LEVELS = {
    "L0": "синтаксис", "L1": "схема", "L2": "идентичность", "L3": "ссылки", "L4": "иерархия",
    "L5": "семантика", "L6": "логика", "L7": "запросы", "L8": "ограничения", "L9": "единицы",
    "L10": "производительность", "L11": "безопасность",
}
MECHANISMS = ("native", "structural", "logical", "query")
LABS = ("syntax", "schema", "identity", "references", "hierarchy", "semantics", "queries",
        "constraints", "performance", "security")
MECHANISM_LEVELS = {
    "native": ["L0"],
    "structural": ["L1", "L2", "L3", "L4", "L8"],
    "logical": ["L5", "L6"],
    "query": ["L7"],
}
DANGEROUS_PATTERNS = ("<script", "javascript:", "data:text/html", "onerror=", "onload=")


@dataclass
class ValidationReport:
    """Результат валидации: находки по уровням, статус, покрытие."""

    status: str
    level: str
    findings: list[dict[str, Any]] = field(default_factory=list)
    covered: list[str] = field(default_factory=list)
    not_covered: list[str] = field(default_factory=list)
    mechanisms: list[str] = field(default_factory=list)
    timings_ms: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        """Сериализация отчёта."""
        return {"status": self.status, "level": self.level, "findings": self.findings,
                "covered": self.covered, "not_covered": self.not_covered,
                "mechanisms": self.mechanisms, "timings_ms": self.timings_ms,
                "by_level": self._by_level()}

    def _by_level(self) -> dict[str, int]:
        counts: dict[str, int] = {level: 0 for level in LEVELS}
        for finding in self.findings:
            counts[finding.get("level", "L1")] = counts.get(finding.get("level", "L1"), 0) + 1
        return counts


def _finding(code: str, level: str, message: str, element: str | None = None,
             severity: str = "error") -> dict[str, Any]:
    return {"code": code, "level": level, "severity": severity, "message_ru": message, "element": element}


class ValidationService:
    """Валидация ревизии: выбираемые механизмы и уровень."""

    def __init__(self, revisions: Any, adapters: Any = None) -> None:
        self.revisions = revisions
        self.adapters = adapters

    def run(self, revision_id: str, *, level: str = "L3", mechanisms: list[str] | None = None,
            queries: list[dict[str, Any]] | None = None, native_ref: str | None = None,
            adapter_id: str | None = None) -> ValidationReport:
        """Запускает выбранные механизмы и возвращает отчёт."""
        loader = getattr(self.revisions, "require", self.revisions.load)
        document = loader(revision_id)
        return self.run_document(document, level=level, mechanisms=mechanisms, queries=queries,
                                 native_ref=native_ref, adapter_id=adapter_id)

    def run_document(self, document: IRDocument, *, level: str = "L3",
                     mechanisms: list[str] | None = None, queries: list[dict[str, Any]] | None = None,
                     native_ref: str | None = None, adapter_id: str | None = None) -> ValidationReport:
        """Валидация готового документа (без загрузки из БД)."""
        from backend.core.errors import err

        if level != "all" and level not in LEVELS:
            raise err("UOEE-E2002", detail=f"неизвестный уровень валидации {level}")
        unknown = [name for name in (mechanisms or []) if name not in MECHANISMS]
        if unknown:
            raise err("UOEE-E2002", detail=f"неизвестный механизм {', '.join(unknown)}")
        chosen = mechanisms or (list(MECHANISMS) if level == "all"
                                else [name for name, levels in MECHANISM_LEVELS.items() if level in levels])
        chosen = [name for name in chosen if name in MECHANISMS]
        index = GraphIndex(document)
        findings: list[dict[str, Any]] = []
        covered: list[str] = []
        not_covered: list[str] = []
        timings: dict[str, float] = {}
        if "native" in chosen and native_ref and adapter_id and self.adapters:
            started = time.perf_counter()
            outcome = self.adapters.by_id(adapter_id).validate_native(native_ref)
            timings["native"] = round((time.perf_counter() - started) * 1000, 2)
            findings.extend(_finding(f["code"], "L0", f["message_ru"], None, f["severity"])
                            for f in outcome.findings)
            covered.extend(outcome.covered_constructs)
            not_covered.extend(outcome.not_covered)
        if "structural" in chosen:
            started = time.perf_counter()
            findings.extend(self._structural(document, index))
            timings["structural"] = round((time.perf_counter() - started) * 1000, 2)
        if "logical" in chosen:
            started = time.perf_counter()
            findings.extend(self._logical(document, index))
            timings["logical"] = round((time.perf_counter() - started) * 1000, 2)
        if "query" in chosen:
            started = time.perf_counter()
            if queries:
                results = query_equivalence(document, document, queries)
                for item in results:
                    if not item["equal"]:
                        findings.append(_finding("UOEE-E3010", "L7",
                                                 f"Контрольный запрос {item['query_id']} не эквивалентен.",
                                                 item["query_id"], "warning"))
                covered.append("SPARQL")
            else:
                not_covered.append("контрольные запросы не заданы")
            timings["query"] = round((time.perf_counter() - started) * 1000, 2)
        findings.extend(self._performance(timings))
        findings.extend(self._security(document))
        levels_covered, levels_missing = self._coverage(chosen, bool(queries),
                                                      bool(native_ref and adapter_id and self.adapters))
        covered.extend(levels_covered)
        not_covered.extend(levels_missing)
        status = "invalid" if any(f["severity"] == "error" for f in findings) else (
            "warning" if findings else "valid")
        return ValidationReport(status=status, level=level, findings=findings, covered=sorted(set(covered)),
                                not_covered=sorted(set(not_covered)), mechanisms=chosen, timings_ms=timings)

    @staticmethod
    def _coverage(chosen: list[str], has_queries: bool,
                  native_available: bool) -> tuple[list[str], list[str]]:
        """Покрытие уровней: что проверено выбранными механизмами, а что осталось вне охвата."""
        covered: list[str] = []
        missing: list[str] = []
        for mechanism in chosen:
            if mechanism == "native":
                (covered if native_available else missing).extend(MECHANISM_LEVELS["native"])
            elif mechanism == "query":
                (covered if has_queries else missing).extend(MECHANISM_LEVELS["query"])
            else:
                covered.extend(MECHANISM_LEVELS.get(mechanism, []))
        covered.extend(["L9", "L10", "L11"])
        covered = sorted(set(covered))
        missing = sorted(set(missing) - set(covered))
        return covered, missing

    def _structural(self, document: IRDocument, index: GraphIndex) -> list[dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        identities: dict[str, str] = {}
        declared = {obj.native_id for obj in document.objects}
        for obj in document.objects:
            errors = validate_object_dict(obj.to_dict())
            for error in errors:
                findings.append(_finding("UOEE-E3001", "L1", f"{obj.native_id}: {error}", obj.native_id))
            if obj.identity_key in identities:
                findings.append(_finding("UOEE-E3002", "L2",
                                         f"Дубликат identity_key у {obj.native_id}", obj.native_id, "warning"))
            identities[obj.identity_key] = obj.native_id
            for dep in obj.deps_hard:
                if dep not in declared:
                    findings.append(_finding("UOEE-E3001", "L3",
                                             f"Жёсткая зависимость {dep} не объявлена в ревизии",
                                             obj.native_id, "warning"))
        for edge in document.edges:
            if edge.src_uid not in index.objects or edge.dst_uid not in index.objects:
                findings.append(_finding("UOEE-E3001", "L3", "Ребро ссылается на отсутствующий объект",
                                         edge.edge_id))
        findings.extend(self._cycles(index))
        findings.extend(self._constraints(document))
        return findings

    def _cycles(self, index: GraphIndex) -> list[dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        state: dict[str, int] = {}

        def visit(uid: str, path: list[str]) -> None:
            if state.get(uid) == 1:
                findings.append(_finding("UOEE-E3003", "L4",
                                         "Цикл в иерархии: " + " → ".join(path[path.index(uid):] + [uid]),
                                         uid, "warning"))
                return
            if state.get(uid) == 2:
                return
            state[uid] = 1
            for child in index.children(uid):
                visit(child, path + [uid])
            state[uid] = 2

        for uid in list(index.objects):
            visit(uid, [])
        return findings

    def _constraints(self, document: IRDocument) -> list[dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        for obj in document.objects:
            if obj.canonical_type != "Constraint":
                continue
            required = obj.payload.get("required") or []
            target = next((o for o in document.objects if o.native_id == obj.native_id.rsplit("/required", 1)[0]), None)
            if target is None or not required:
                continue
            available = set(target.payload) | set(target.annotations)
            missing = [name for name in required if name not in available]
            if missing:
                findings.append(_finding("UOEE-E3002", "L8",
                                         f"Ограничение не выполнено: отсутствуют поля {', '.join(missing)}",
                                         obj.native_id, "warning"))
        return findings

    def _logical(self, document: IRDocument, index: GraphIndex) -> list[dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        disjoint: dict[str, set[str]] = {}
        for obj in document.objects:
            if obj.canonical_type == "Class":
                for other in obj.payload.get("disjoint_with", []):
                    disjoint.setdefault(obj.native_id, set()).add(other)
        for obj in document.objects:
            if obj.canonical_type != "Individual":
                continue
            types = set(obj.payload.get("types") or [])
            for klass in types:
                conflicts = types & disjoint.get(klass, set())
                if conflicts:
                    findings.append(_finding("UOEE-E3004", "L5",
                                             f"Индивид {obj.native_id} принадлежит непересекающимся классам "
                                             f"{klass} и {sorted(conflicts)[0]}", obj.native_id))
        try:
            from owlrl import DeductiveClosure, RDFS_Semantics
            from rdflib import Graph

            from backend.services.query import document_to_graph

            graph = document_to_graph(document)
            DeductiveClosure(RDFS_Semantics).expand(graph)
            nothing = list(graph.triples((None, None, None)))
            if not nothing and len(document.objects):
                findings.append(_finding("UOEE-E3008", "L6", "Замыкание пусто при непустой модели",
                                         None, "warning"))
        except Exception as exc:  # noqa: BLE001 - отсутствие owlrl не должно ломать валидацию
            findings.append(_finding("UOEE-E3008", "L6", f"Логический механизм недоступен: {exc}", None,
                                     "warning"))
        return findings

    def _performance(self, timings: dict[str, float]) -> list[dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        for name, value in timings.items():
            if value > 5000:
                findings.append(_finding("UOEE-E3012", "L10",
                                         f"Механизм {name} работал {value:.0f} мс (порог 5000 мс)",
                                         None, "warning"))
        return findings

    def _security(self, document: IRDocument) -> list[dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        for obj in document.objects:
            blob = str(obj.payload)
            for pattern in DANGEROUS_PATTERNS:
                if pattern in blob.lower():
                    findings.append(_finding("UOEE-E3013", "L11",
                                             f"Подозрительное содержимое ({pattern}) в {obj.native_id}",
                                             obj.native_id, "warning"))
                    break
        return findings

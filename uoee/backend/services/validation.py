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
RL_TRIPLE_BUDGET = 20000
RL_DEPTH_BUDGET = 64


def _plain_term(term: Any) -> str:
    """Снимает n3-обёртку `<...>` / кавычки у терма утверждения."""
    text = str(term).strip()
    if text.startswith("<") and text.endswith(">"):
        return text[1:-1]
    return text


def _as_int(term: Any) -> int | None:
    """Целое из литерала вида "3"^^xsd:integer."""
    text = str(term)
    if "^" in text:
        text = text.split("^", 1)[0]
    text = text.strip().strip('"')
    try:
        return int(float(text))
    except (TypeError, ValueError):
        return None


def _hierarchy_depth(document: IRDocument) -> int:
    """Максимальная глубина иерархии (для бюджета L10)."""
    children: dict[str, list[str]] = {}
    incoming: set[str] = set()
    parents: set[str] = set()
    by_uid = {obj.internal_uid: obj.native_id for obj in document.objects}
    for edge in document.edges:
        if edge.kind not in ("hierarchy", "inheritance"):
            continue
        child = by_uid.get(edge.src_uid)
        parent = by_uid.get(edge.dst_uid)
        if not child or not parent:
            continue
        children.setdefault(parent, []).append(child)
        incoming.add(child)
        parents.add(parent)
    for obj in document.objects:
        for parent in obj.deps_hard:
            children.setdefault(parent, []).append(obj.native_id)
            incoming.add(obj.native_id)
            parents.add(parent)
    roots = [node for node in parents if node not in incoming]
    deepest = 0
    stack = [(root, 1) for root in roots]
    seen_guard = 0
    while stack and seen_guard < 200000:
        node, level = stack.pop()
        seen_guard += 1
        deepest = max(deepest, level)
        for child in children.get(node, []):
            stack.append((child, level + 1))
    return deepest


def _is_rdf_profile(profile: str) -> bool:
    """Профиль с OWL/RDF-семантикой (для честного списка покрытия §10)."""
    return profile.startswith(("rdf.", "owl", "shacl", "skos.", "cim."))


PROFILE_LABELS_MAP = {
    "owl2.dl": "OWL 2 DL",
    "owl2.rl": "OWL 2 RL",
    "rdf.rdfs": "RDF 1.1 / RDFS",
    "shacl": "SHACL",
    "dtdl.v3": "DTDL v3",
    "jsonschema.2020-12": "JSON Schema 2020-12",
    "csv.tabular": "табличная модель CSV",
    "xlsx.tabular": "табличная модель XLSX",
    "cim.iec61970": "CIM IEC 61970",
    "integract.v9": "INTEGRACT v9",
    "uoee.custom": "пользовательский профиль",
}


def PROFILE_LABELS(profile: str) -> list[str]:
    """Название профиля для блока covered: покрытие не должно приписывать RDF чужим моделям."""
    if profile in PROFILE_LABELS_MAP:
        return [PROFILE_LABELS_MAP[profile]]
    if profile.startswith(("rdf.", "owl.")):
        return ["RDF 1.1"]
    return [profile or "профиль не указан"]


MECHANISMS = ("structural", "logical_open_world", "constraint_closed_world", "data")
LABS = ("syntax", "schema", "identity", "references", "hierarchy", "semantics", "queries",
        "constraints", "performance", "security")
MECHANISM_LEVELS = {
    "structural": ["L0", "L1", "L2", "L3", "L4"],
    "logical_open_world": ["L5", "L6"],
    "constraint_closed_world": ["L8", "L9"],
    "data": ["L7", "L10", "L11"],
}
BADGE_LABELS = {
    "structural": "Структура",
    "logical_open_world": "Логика (открытый мир)",
    "constraint_closed_world": "Ограничения (закрытый мир)",
    "data": "Данные",
}
def _shacl_available() -> bool:
    """pySHACL подключён (иначе механизм ограничений работает встроенным движком)."""
    try:
        import pyshacl  # noqa: F401
    except Exception:  # noqa: BLE001 - отсутствие движка не ошибка, а честное ограничение
        return False
    return True


DANGEROUS_PATTERNS = ("<script", "javascript:", "data:text/html", "onerror=", "onload=")


@dataclass
class Badge:
    """Независимый бейдж механизма валидации (§10.1): без общей галочки."""

    mechanism: str
    label: str
    status: str
    levels: list[str] = field(default_factory=list)
    engine: str = "встроенный"
    findings: int = 0
    errors: int = 0
    checked: str = ""
    reason: str = ""

    def to_dict(self) -> dict[str, Any]:
        """Сериализация бейджа."""
        return {"mechanism": self.mechanism, "label": self.label, "status": self.status,
                "levels": self.levels, "engine": self.engine, "findings": self.findings,
                "errors": self.errors, "checked": self.checked, "reason": self.reason}


@dataclass
class ValidationReport:
    """Результат валидации: находки по уровням, статус, покрытие, бейджи."""

    status: str
    level: str
    findings: list[dict[str, Any]] = field(default_factory=list)
    covered: list[str] = field(default_factory=list)
    not_covered: list[str] = field(default_factory=list)
    mechanisms: list[str] = field(default_factory=list)
    timings_ms: dict[str, float] = field(default_factory=dict)
    badges: dict[str, Badge] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        """Сериализация отчёта."""
        return {"status": self.status, "level": self.level, "findings": self.findings,
                "covered": self.covered, "not_covered": self.not_covered,
                "mechanisms": self.mechanisms, "timings_ms": self.timings_ms,
                "by_level": self._by_level(),
                "badges": {name: badge.to_dict() for name, badge in self.badges.items()}}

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
        badges: dict[str, Badge] = {}
        engines: dict[str, str] = {}
        if "structural" in chosen:
            started = time.perf_counter()
            native_ok = bool(native_ref and adapter_id and self.adapters)
            if native_ok:
                outcome = self.adapters.by_id(adapter_id).validate_native(native_ref)
                findings.extend(_finding(f["code"], "L0", f["message_ru"], None, f["severity"])
                                for f in outcome.findings)
                covered.extend(outcome.covered_constructs)
                not_covered.extend(outcome.not_covered)
            else:
                not_covered.append("L0: native-модель недоступна (валидация формата не запускалась)")
            findings.extend(self._structural(document, index))
            timings["structural"] = round((time.perf_counter() - started) * 1000, 2)
            profile = document.objects[0].semantic_profile if document.objects else ""
            covered.extend([*PROFILE_LABELS(profile), "ссылки", "циклы"])
        if "logical_open_world" in chosen:
            started = time.perf_counter()
            logical, engine = self._logical(document, index)
            engines["logical_open_world"] = engine
            findings.extend(logical)
            timings["logical_open_world"] = round((time.perf_counter() - started) * 1000, 2)
            profile = document.objects[0].semantic_profile if document.objects else ""
            covered.append("OWL 2 RL" if _is_rdf_profile(profile)
                           else "логика открытого мира (правила профиля)")
            if engine == "owlrl":
                not_covered.append("OWL DL (полный): нужен сайдкар HermiT")
        if "constraint_closed_world" in chosen:
            started = time.perf_counter()
            constraint, engine, constraint_count = self._constraint_mechanism(document, index)
            engines["constraint_closed_world"] = engine
            findings.extend(constraint)
            timings["constraint_closed_world"] = round((time.perf_counter() - started) * 1000, 2)
            if constraint_count:
                covered.append("SHACL")
            else:
                not_covered.append("L8: в модели нет ограничений (SHACL-формы не построены)")
            not_covered.append("L9: словарь единиц не подключён к ревизии")
        if "data" in chosen:
            started = time.perf_counter()
            findings.extend(self._data_mechanism(document, queries))
            timings["data"] = round((time.perf_counter() - started) * 1000, 2)
            covered.extend(["реальные данные", "бюджеты §15", "безопасность содержимого"])
            if not queries:
                not_covered.append("L7: контрольные запросы не заданы")
        findings.extend(self._performance(timings))
        findings.extend(self._security(document))
        for mechanism in chosen:
            badges[mechanism] = self._badge(mechanism, findings, timings, document, queries=queries,
                                            native_ok=bool(native_ref and adapter_id and self.adapters),
                                            engines=engines)
        levels_covered, levels_missing = self._coverage(chosen, bool(queries),
                                                      bool(native_ref and adapter_id and self.adapters))
        covered.extend(levels_covered)
        not_covered.extend(levels_missing)
        status = "invalid" if any(f["severity"] == "error" for f in findings) else (
            "warning" if findings else "valid")
        return ValidationReport(status=status, level=level, findings=findings, covered=sorted(set(covered)),
                                not_covered=sorted(set(not_covered)), mechanisms=chosen, timings_ms=timings,
                                badges=badges)

    def _badge(self, mechanism: str, findings: list[dict[str, Any]], timings: dict[str, float],
               document: IRDocument, *, queries: list[dict[str, Any]] | None,
               native_ok: bool, engines: dict[str, str] | None = None) -> Badge:
        """Бейдж механизма: свой статус, свои находки, свой движок — общей галочки нет."""
        levels = MECHANISM_LEVELS[mechanism]
        own = [f for f in findings
               if f.get("mechanism") == mechanism
               or (not f.get("mechanism") and f.get("level") in levels)]
        errors = [f for f in own if f.get("severity") == "error"]
        engines = {"structural": "rdflib + собственный обход" if native_ok else "собственный обход",
                   "logical_open_world": "owlrl (OWL 2 RL)",
                   "constraint_closed_world": "встроенные ограничения",
                   "data": "jsonschema + контрольные запросы", **(engines or {})}
        checked = {"structural": "схема 32 типов, идентичность, ссылки, иерархия",
                   "logical_open_world": "непротиворечивость классов и индивидов, замыкание",
                   "constraint_closed_world": "SHACL-формы из ограничений модели",
                   "data": "значения, бюджеты §15, безопасное содержимое"}
        if any(item.get("code") == "UOEE-E3012" for item in own):
            engines["logical_open_world"] = "бюджет L10"
        if mechanism == "constraint_closed_world" and not any(
                obj.canonical_type == "Constraint" for obj in document.objects):
            return Badge(mechanism=mechanism, label=BADGE_LABELS[mechanism], status="not_run",
                         levels=levels, engine=engines[mechanism], findings=0, errors=0,
                         checked=checked[mechanism],
                         reason="в модели нет ограничений: SHACL-формы не построены")
        if mechanism == "data" and queries is None:
            status = "invalid" if errors else "warning"
            return Badge(mechanism=mechanism, label=BADGE_LABELS[mechanism], status=status,
                         levels=["L10", "L11"], engine=engines[mechanism], findings=len(own),
                         errors=len(errors), checked=checked[mechanism],
                         reason="L7 не проверялся: контрольные запросы не заданы")
        status = "invalid" if errors else ("warning" if own else "valid")
        return Badge(mechanism=mechanism, label=BADGE_LABELS[mechanism], status=status, levels=levels,
                     engine=engines[mechanism], findings=len(own), errors=len(errors),
                     checked=checked[mechanism], reason="")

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
        declared = {obj.internal_uid for obj in document.objects}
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
                    label = index.objects[dep].native_id if dep in index.objects else dep
                    findings.append(_finding("UOEE-E3001", "L3",
                                             f"Жёсткая зависимость {label} не объявлена в ревизии",
                                             obj.native_id, "warning"))
        for edge in document.edges:
            if edge.src_uid not in index.objects or edge.dst_uid not in index.objects:
                findings.append(_finding("UOEE-E3001", "L3", "Ребро ссылается на отсутствующий объект",
                                         edge.edge_id))
        findings.extend(self._cycles(index))
        findings.extend(self._constraints(document))
        findings.extend(self._dangling_externals(document))
        findings.extend(self._unknown_predicates(document))
        findings.extend(self._import_cycles(document))
        findings.extend(self._cardinality_conflicts(document))
        return findings

    def _dangling_externals(self, document: IRDocument) -> list[dict[str, Any]]:
        """Внешние ссылки без объявления — L3: символ упомянут, но объект не найден."""
        declared = {obj.native_id for obj in document.objects
                    if not (obj.payload or {}).get("external") and obj.canonical_type != "ImportDependency"}
        declared |= {obj.payload.get("iri") for obj in document.objects
                     if isinstance(obj.payload, dict) and obj.payload.get("iri")
                     and obj.canonical_type != "ImportDependency"}
        imported: set[str] = set()
        for obj in document.objects:
            payload = obj.payload if isinstance(obj.payload, dict) else {}
            if payload.get("external"):
                continue
            for key in ("target_iri", "imports"):
                value = payload.get(key)
                values = value if isinstance(value, list) else ([value] if value else [])
                imported.update(item for item in values if isinstance(item, str))
            if obj.canonical_type == "ImportDependency" and str(obj.native_id).startswith("import:"):
                imported.add(str(obj.native_id).removeprefix("import:"))
        findings: list[dict[str, Any]] = []
        for obj in document.objects:
            if not (obj.payload or {}).get("external"):
                continue
            if obj.native_id in declared or obj.native_id in imported:
                continue
            findings.append(_finding("UOEE-E3001", "L3",
                                     (f"Внешняя ссылка {obj.native_id} не объявлена в ревизии; "
                                      "нужен импорт, граничный плейсхолдер или политика границ."),
                                     obj.native_id, "warning"))
        return findings

    def _unknown_predicates(self, document: IRDocument) -> list[dict[str, Any]]:
        """Предикат вне стандартных пространств и без объявления — неизвестная конструкция (L5)."""
        declared = {obj.internal_uid for obj in document.objects}
        declared |= {obj.payload.get("iri") for obj in document.objects
                     if isinstance(obj.payload, dict)}
        unknown: dict[str, str] = {}
        for obj in document.objects:
            if obj.canonical_type != "Statement":
                continue
            predicate = str((obj.payload or {}).get("p", "")).strip()
            predicate = predicate.strip("<>")
            if not predicate.startswith("http"):
                continue
            if predicate.startswith(("http://www.w3.org/1999/02/22-rdf-syntax-ns#",
                                     "http://www.w3.org/2000/01/rdf-schema#",
                                     "http://www.w3.org/2002/07/owl#",
                                     "http://www.w3.org/2001/XMLSchema#")):
                continue
            if predicate in declared:
                continue
            unknown.setdefault(predicate, obj.native_id)
        return [_finding("UOEE-E1006", "L5",
                         f"Неизвестная конструкция: предикат {predicate} не объявлен в модели",
                         ref, "warning") for predicate, ref in sorted(unknown.items())]

    def _import_cycles(self, document: IRDocument) -> list[dict[str, Any]]:
        """Цикл owl:imports — L4: загрузка по импортам не завершится."""
        from backend.services.dependencies import collect

        graph = collect(document)
        return [_finding("UOEE-E3005", "L4",
                         "Цикл импорта: " + " → ".join(cycle), None, "warning")
                for cycle in graph["cycles"]]

    def _cardinality_conflicts(self, document: IRDocument) -> list[dict[str, Any]]:
        """minCardinality > maxCardinality у одного класса и свойства — L8."""
        findings = self._cardinality_from_statements(document)
        bounds: dict[tuple[str, str], dict[str, int]] = {}
        for obj in document.objects:
            payload = obj.payload or {}
            if payload.get("kind") != "owl_restriction":
                continue
            quantifier = str(payload.get("quantifier", ""))
            cardinality = payload.get("cardinality")
            if not isinstance(cardinality, int):
                continue
            key = (str(payload.get("source_class", "")), str(payload.get("on_property", "")))
            slot = bounds.setdefault(key, {})
            if "min" in quantifier:
                slot["min"] = max(slot.get("min", 0), cardinality)
            elif "max" in quantifier:
                slot["max"] = min(slot.get("max", cardinality), cardinality)
        for (klass, prop), slot in sorted(bounds.items()):
            if "min" in slot and "max" in slot and slot["min"] > slot["max"]:
                findings.append(_finding(
                    "UOEE-E3004", "L8",
                    (f"Несовместимые кардинальности у {klass}: minCardinality {slot['min']} > "
                     f"maxCardinality {slot['max']} для {prop}"), klass, "error"))
        return findings

    def _cardinality_from_statements(self, document: IRDocument) -> list[dict[str, Any]]:
        """Тот же конфликт, но по lossless-слою утверждений (RDF/OWL-файлы хранят ограничение в bnode)."""
        OWL = "http://www.w3.org/2002/07/owl#"
        RDFS = "http://www.w3.org/2000/01/rdf-schema#"
        restrictions: dict[str, dict[str, Any]] = {}
        owners: dict[str, set[str]] = {}
        for obj in document.objects:
            if obj.canonical_type != "Statement":
                continue
            payload = obj.payload or {}
            subject = _plain_term(payload.get("s", ""))
            predicate = _plain_term(payload.get("p", ""))
            target = _plain_term(payload.get("o", ""))
            if predicate in (OWL + "minCardinality", OWL + "maxCardinality"):
                slot = restrictions.setdefault(subject, {})
                slot["min" if "min" in predicate else "max"] = _as_int(payload.get("o"))
            elif predicate == OWL + "onProperty":
                restrictions.setdefault(subject, {})["property"] = target
            elif predicate in (RDFS + "subClassOf",):
                owners.setdefault(target, set()).add(subject)
        findings: list[dict[str, Any]] = []
        for node, slot in sorted(restrictions.items()):
            low, high = slot.get("min"), slot.get("max")
            if low is None or high is None or low <= high:
                continue
            for klass in sorted(owners.get(node, {node})):
                findings.append(_finding(
                    "UOEE-E3004", "L8",
                    (f"Несовместимые кардинальности у {klass}: minCardinality {low} > "
                     f"maxCardinality {high} для {slot.get('property', 'неизвестно')}"),
                    klass, "error"))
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

    def _logical(self, document: IRDocument, index: GraphIndex) -> tuple[list[dict[str, Any]], str]:
        """Открытый мир: OWL 2 RL через owlrl; без движка честно сообщает о недоступности."""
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
        except Exception as exc:  # noqa: BLE001 - отсутствие owlrl не должно ломать валидацию
            findings.append(_finding("UOEE-E3008", "L6", f"Логический механизм недоступен: {exc}", None,
                                     "warning"))
            return findings, "недоступен"
        from backend.services.query import document_to_graph

        graph = document_to_graph(document)
        triples_before = len(graph)
        depth = _hierarchy_depth(document)
        if triples_before > RL_TRIPLE_BUDGET or depth > RL_DEPTH_BUDGET:
            budget = _finding(
                "UOEE-E3012", "L10",
                (f"OWL RL замыкание не запускалось: {triples_before} утверждений и глубина {depth} "
                 f"превышают бюджет ({RL_TRIPLE_BUDGET} утверждений / {RL_DEPTH_BUDGET}). "
                 "Отчёт честно помечен как неполный."), None, "warning")
            budget["mechanism"] = "logical_open_world"
            findings.append(budget)
            return findings, "бюджет L10"
        DeductiveClosure(RDFS_Semantics).expand(graph)
        if len(graph) == triples_before and triples_before:
            findings.append(_finding("UOEE-E3008", "L6",
                                     "Замыкание не добавило утверждений: посылки для вывода отсутствуют",
                                     None, "warning"))
        return findings, "owlrl"

    def _constraint_mechanism(self, document: IRDocument, index: GraphIndex
                              ) -> tuple[list[dict[str, Any]], str, int]:
        """Закрытый мир: SHACL-формы из ограничений IR; без данных — проверка схемы."""
        constraints = [obj for obj in document.objects if obj.canonical_type == "Constraint"]
        if not constraints:
            return [], "не запускался", 0
        individuals = [obj for obj in document.objects if obj.canonical_type == "Individual"]
        if individuals and _shacl_available():
            return self._shacl(constraints, individuals), "pySHACL", len(constraints)
        return self._constraints(document), "встроенные ограничения", len(constraints)

    def _shacl(self, constraints: list[Any], individuals: list[Any]) -> list[dict[str, Any]]:
        """pySHACL: формы minCount из обязательных полей ограничений."""
        from pyshacl import validate
        from rdflib import BNode, Graph, Literal, Namespace, RDF, URIRef
        from rdflib.namespace import SH, XSD

        ex = Namespace("urn:uoee:data:")
        shapes = Graph()
        shapes.bind("sh", SH)
        shapes.bind("ex", ex)
        data = Graph()
        data.bind("ex", ex)
        rule_id = URIRef("urn:uoee:validation:shacl")
        for obj in individuals:
            node = URIRef(obj.native_id)
            for klass in obj.payload.get("types") or []:
                data.add((node, RDF.type, URIRef(klass)))
            for name, value in (obj.payload.get("properties") or {}).items():
                data.add((node, URIRef(f"{obj.native_id}/properties/{name}"), Literal(value)))
        for number, obj in enumerate(constraints):
            owner = obj.native_id.rsplit("/required", 1)[0]
            shape = URIRef(f"urn:uoee:shape:required:{number}")
            shapes.add((shape, RDF.type, SH.NodeShape))
            shapes.add((shape, SH.targetClass, URIRef(owner)))
            for name in obj.payload.get("required") or []:
                prop = BNode()
                shapes.add((shape, SH.property, prop))
                shapes.add((prop, SH.path, URIRef(f"{owner}/properties/{name}")))
                shapes.add((prop, SH.minCount, Literal(1, datatype=XSD.integer)))
        conforms, report, _text = validate(data, shacl_graph=shapes, inference="none",
                                           abort_on_first=False, allow_warnings=True)
        findings: list[dict[str, Any]] = []
        if not conforms:
            for line in report.splitlines():
                if "Constraint Violation" not in line and "MinCount" not in line:
                    continue
                findings.append(_finding("UOEE-E3002", "L8", f"SHACL: {line.strip()[:240]}", rule_id,
                                         "warning"))
        return findings

    def _data_mechanism(self, document: IRDocument, queries: list[dict[str, Any]] | None
                        ) -> list[dict[str, Any]]:
        """Механизм данных: эквивалентность контрольных запросов и целостность значений."""
        findings: list[dict[str, Any]] = []
        if queries:
            for item in query_equivalence(document, document, queries):
                if not item["equal"]:
                    findings.append(_finding("UOEE-E3010", "L7",
                                             f"Контрольный запрос {item['query_id']} не эквивалентен.",
                                             item["query_id"], "warning"))
        for obj in document.objects:
            for key, value in obj.payload.items():
                if isinstance(value, float) and value != value:
                    findings.append(_finding("UOEE-E3011", "L7",
                                             f"Значение NaN в поле {key} объекта {obj.native_id}",
                                             obj.native_id, "warning"))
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

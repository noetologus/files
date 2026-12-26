"""Извлечение §8: 24 seed-предиката, 8 замыканий, гарантии G0–G3, границы, артефакт."""
from __future__ import annotations

import hashlib
from dataclasses import dataclass, field, replace
from typing import Any, Iterable

from backend.core.errors import err
from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument, IRObject, make_object, payload_module
from backend.services.locality import AxiomView, locality_module, unsupported_axioms
from backend.services.query import query_equivalence

CLOSURE_PRESETS: dict[str, list[str]] = {
    "exact": ["C_exact"],
    "parent": ["C_parent"],
    "descendant": ["C_descendant"],
    "relation": ["C_relation"],
    "dependency": ["C_dependency"],
    "logical": ["C_logical"],
    "import": ["C_import"],
    "extended": ["C_parent", "C_dependency", "C_logical"],
    "minimal": ["C_exact"],
    "custom": ["C_custom"],
}
PRESET_ALIASES: dict[str, str] = {
    "exactselection": "exact", "exact": "exact", "minimal": "minimal",
    "parentclosure": "parent", "hierarchyclosure": "parent", "parent": "parent",
    "descendantclosure": "descendant", "descendant": "descendant",
    "relationclosure": "relation", "relation": "relation",
    "dependencyclosure": "dependency", "dependency": "dependency",
    "logicalclosure": "logical", "semanticclosure": "logical", "logical": "logical",
    "importclosure": "import", "import": "import",
    "extendedmodule": "extended", "extended": "extended",
    "customclosure": "custom", "custom": "custom",
}
CLOSURE_OPS = ("C_exact", "C_parent", "C_descendant", "C_relation", "C_dependency", "C_logical",
               "C_import", "C_custom")
SEED_PREDICATES = (
    "single", "multi", "rect", "lasso", "connected_component", "community", "hierarchy_branch",
    "by_type", "by_namespace", "by_source", "by_depth", "semantic_query", "sparql", "ai_suggestion",
    "depends_on", "path", "descendants", "ancestors", "impacted_by_change", "by_metadata", "by_date",
    "by_confidence", "by_relation", "by_property",
)
BOUNDARY_POLICIES = ("include", "reference", "stub", "exclude", "require_resolution")
MODULE_ARTIFACT_VERSION = "1.0"
BUILTIN_NAMESPACES = ("http://www.w3.org/1999/02/22-rdf-syntax-ns#", "http://www.w3.org/2000/01/rdf-schema#",
                      "http://www.w3.org/2002/07/owl#", "http://www.w3.org/2001/XMLSchema#")


def _resolve_real(index: GraphIndex, symbol: str) -> str | None:
    """Разрешает символ только в реальный объект: плейсхолдер внешней ссылки не является копией."""
    uid = index.resolve(symbol)
    if uid is None:
        return None
    obj = index.objects.get(uid)
    if obj is None:
        return None
    if obj.canonical_type == "ImportDependency" or (obj.payload or {}).get("external"):
        return None
    return uid


def _dangling_in(index: GraphIndex, objects: list[Any]) -> int:
    """Символы сигнатуры модуля, которые не объявлены внутри него (G1-проверка)."""
    declared = {obj.native_id for obj in objects}
    declared |= {obj.payload.get("iri") for obj in objects if isinstance(obj.payload, dict)}
    signatures: set[str] = set()
    for obj in objects:
        signatures.update(obj.signature)
    return len({symbol for symbol in signatures
                if symbol not in declared and not symbol.startswith(BUILTIN_NAMESPACES)})


@dataclass
class Selection:
    """Выделение: uids + воспроизводимая спецификация."""

    uids: set[str]
    seed_spec: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        """Сериализация выделения."""
        return {"count": len(self.uids), "seed_spec": self.seed_spec}


@dataclass
class ExtractionRequest:
    """Запрос извлечения: seeds + замыкания + гарантия + границы."""

    seeds: list[dict[str, Any]] = field(default_factory=list)
    closure_ops: list[str] = field(default_factory=list)
    closure_preset: str | None = None
    guarantee: str = "G1"
    boundary_policy: str = "reference"
    depth: int = 1
    relation_kinds: list[str] = field(default_factory=list)
    custom: dict[str, Any] = field(default_factory=dict)

    def ops(self) -> list[str]:
        """Итоговый список операторов замыкания (пресеты ТЗ §8.1, без молчаливого отката)."""
        if self.closure_ops:
            unknown = [op for op in self.closure_ops if op not in CLOSURE_OPS]
            if unknown:
                raise err("UOEE-E2010", seed=f"closure:{','.join(unknown)}")
            return list(self.closure_ops)
        if self.closure_preset:
            key = PRESET_ALIASES.get(str(self.closure_preset).strip().lower())
            if key is None:
                raise err("UOEE-E2010", seed=f"preset:{self.closure_preset}")
            return list(CLOSURE_PRESETS.get(key, ["C_exact"]))
        return ["C_exact"]


class Selector:
    """Ось 1: 24 способа выделения (все возвращают Selection с seed_spec)."""

    def __init__(self, index: GraphIndex) -> None:
        self.index = index

    def seed(self, predicate: str, params: dict[str, Any]) -> Selection:
        """Выполняет предикат выделения."""
        if predicate not in SEED_PREDICATES:
            raise err("UOEE-E2010", seed=predicate)
        handler = getattr(self, f"_seed_{predicate}", None)
        if handler is None:
            raise err("UOEE-E2010", seed=predicate)
        uids = handler(params)
        spec = {"predicate": predicate, "params": params}
        return Selection(uids=set(uids), seed_spec=spec)

    def _resolve(self, values: Iterable[str]) -> set[str]:
        resolved: set[str] = set()
        for value in values:
            uid = value if value in self.index.objects else self.index.resolve(value)
            if uid:
                resolved.add(uid)
        return resolved

    def _seed_single(self, params: dict[str, Any]) -> set[str]:
        return self._resolve([params.get("uid") or params.get("native_id") or ""])

    def _seed_multi(self, params: dict[str, Any]) -> set[str]:
        return self._resolve(params.get("uids") or params.get("native_ids") or [])

    def _seed_rect(self, params: dict[str, Any]) -> set[str]:
        return self._resolve(params.get("uids") or [])

    def _seed_lasso(self, params: dict[str, Any]) -> set[str]:
        return self._resolve(params.get("uids") or [])

    def _seed_connected_component(self, params: dict[str, Any]) -> set[str]:
        seeds = self._resolve([params.get("uid") or ""])
        result: set[str] = set()
        for uid in seeds:
            result |= self.index.component(uid)
        return result

    def _seed_community(self, params: dict[str, Any]) -> set[str]:
        seeds = self._resolve([params.get("uid") or ""])
        result: set[str] = set()
        for uid in seeds:
            result.add(uid)
            depth = int(params.get("depth", 1))
            result |= self.index.neighbors(uid, kinds=["semantic_relation", "hierarchy"], depth=depth)
        return result

    def _seed_hierarchy_branch(self, params: dict[str, Any]) -> set[str]:
        seeds = self._resolve([params.get("uid") or ""])
        result: set[str] = set(seeds)
        for uid in seeds:
            result |= self.index.descendants(uid, depth=params.get("depth"))
        return result

    def _seed_by_type(self, params: dict[str, Any]) -> set[str]:
        types = params.get("types") or ([params["type"]] if params.get("type") else [])
        result: set[str] = set()
        for canonical_type in types:
            result.update(self.index.by_type.get(canonical_type, []))
        return result

    def _seed_by_namespace(self, params: dict[str, Any]) -> set[str]:
        namespace = str(params.get("namespace", ""))
        return {uid for uid, obj in self.index.objects.items()
                if obj.native_id.startswith(namespace) or (obj.namespace_id or "") == namespace}

    def _seed_by_source(self, params: dict[str, Any]) -> set[str]:
        source = str(params.get("source_id", ""))
        return {uid for uid, obj in self.index.objects.items() if obj.provenance_ref == source}

    def _seed_by_depth(self, params: dict[str, Any]) -> set[str]:
        depth = int(params.get("depth", 0))
        roots = [uid for uid in self.index.objects if not self.index.parents(uid)]
        levels = {uid: 0 for uid in roots}
        frontier = list(roots)
        for level in range(1, depth + 1):
            next_frontier: list[str] = []
            for uid in frontier:
                for child in self.index.children(uid):
                    if child not in levels:
                        levels[child] = level
                        next_frontier.append(child)
            frontier = next_frontier
        return {uid for uid, level in levels.items() if level == depth}

    def _seed_semantic_query(self, params: dict[str, Any]) -> set[str]:
        from backend.services.search import normalize_query

        query = normalize_query(str(params.get("query", "")))
        if not query:
            return set()
        tokens = [token for token in query.split() if token]
        result: set[str] = set()
        for uid, obj in self.index.objects.items():
            haystack = normalize_query(" ".join(filter(None, [obj.preferred_label or "", obj.native_id,
                                                              str(obj.description or "")])))
            if all(token in haystack for token in tokens):
                result.add(uid)
        return result

    def _seed_sparql(self, params: dict[str, Any]) -> set[str]:
        from backend.services.query import document_to_graph, run_query

        body = str(params.get("query") or params.get("body") or "")
        graph = document_to_graph(self.index.document)
        outcome = run_query(graph, body)
        result: set[str] = set()
        for row in outcome.get("rows", []):
            for value in row.values():
                uid = self.index.resolve(str(value)) if value else None
                if uid:
                    result.add(uid)
        return result

    def _seed_ai_suggestion(self, params: dict[str, Any]) -> set[str]:
        return self._resolve(params.get("uids") or [])

    def _seed_depends_on(self, params: dict[str, Any]) -> set[str]:
        seeds = self._resolve([params.get("uid") or ""])
        return self.index.dependency_closure(seeds)

    def _seed_path(self, params: dict[str, Any]) -> set[str]:
        from collections import deque

        start = self._resolve([params.get("from") or ""])
        goal = self._resolve([params.get("to") or ""])
        if not start or not goal:
            return set()
        source, target = next(iter(start)), next(iter(goal))
        previous: dict[str, str] = {source: source}
        queue = deque([source])
        while queue:
            current = queue.popleft()
            if current == target:
                break
            for neighbour in self.index.neighbors(current, depth=1):
                if neighbour not in previous:
                    previous[neighbour] = current
                    queue.append(neighbour)
        if target not in previous:
            return set()
        path = {target}
        node = target
        while node != source:
            node = previous[node]
            path.add(node)
        return path

    def _seed_descendants(self, params: dict[str, Any]) -> set[str]:
        seeds = self._resolve([params.get("uid") or ""])
        result = set(seeds)
        for uid in seeds:
            result |= self.index.descendants(uid, depth=params.get("depth"))
        return result

    def _seed_ancestors(self, params: dict[str, Any]) -> set[str]:
        seeds = self._resolve([params.get("uid") or ""])
        result = set(seeds)
        for uid in seeds:
            result |= self.index.ancestors(uid, depth=params.get("depth"))
        return result

    def _seed_impacted_by_change(self, params: dict[str, Any]) -> set[str]:
        changed = self._resolve(params.get("uids") or [])
        result: set[str] = set(changed)
        for uid, obj in self.index.objects.items():
            if set(obj.deps_hard) & changed:
                result.add(uid)
        return result

    def _seed_by_metadata(self, params: dict[str, Any]) -> set[str]:
        key = str(params.get("key", ""))
        value = params.get("value")
        return {uid for uid, obj in self.index.objects.items()
                if key in obj.payload and (value is None or obj.payload.get(key) == value)}

    def _seed_by_date(self, params: dict[str, Any]) -> set[str]:
        start = str(params.get("from", ""))
        end = str(params.get("to", "9999"))
        return {uid for uid, obj in self.index.objects.items() if start <= obj.created_at <= end}

    def _seed_by_confidence(self, params: dict[str, Any]) -> set[str]:
        threshold = float(params.get("min", 0.0))
        return {uid for uid, obj in self.index.objects.items()
                if float(obj.payload.get("confidence", 1.0)) >= threshold}

    def _seed_by_relation(self, params: dict[str, Any]) -> set[str]:
        kinds = params.get("kinds") or ["semantic_relation"]
        result: set[str] = set()
        for uid in self.index.objects:
            for edge in self.index.out_edges.get(uid, []):
                if edge.kind in kinds:
                    result.add(uid)
                    result.add(edge.dst_uid)
        return result

    def _seed_by_property(self, params: dict[str, Any]) -> set[str]:
        return self._seed_by_metadata(params)


class Closures:
    """Ось 2: 8 комбинируемых операторов замыкания."""

    def __init__(self, index: GraphIndex) -> None:
        self.index = index

    def apply(self, uids: set[str], ops: list[str], *, depth: int = 1,
              relation_kinds: list[str] | None = None, custom: dict[str, Any] | None = None) -> set[str]:
        """Применяет операторы к выделению до фиксированной точки."""
        result = set(uids)
        for op in ops:
            if op == "C_exact":
                continue
            if op == "C_parent":
                for uid in list(result):
                    result |= self.index.ancestors(uid, depth=depth or None)
            elif op == "C_descendant":
                for uid in list(result):
                    result |= self.index.descendants(uid, depth=depth or None)
            elif op == "C_relation":
                for uid in list(result):
                    result |= self.index.neighbors(uid, kinds=relation_kinds or None, depth=depth)
            elif op == "C_dependency":
                result = self.index.dependency_closure(result)
            elif op == "C_logical":
                result = self._logical(result)
            elif op == "C_import":
                result = self._imports(result)
            elif op == "C_custom":
                result = self._custom(result, custom or {}, depth)
        return result

    def _logical(self, uids: set[str]) -> set[str]:
        """Аксиомы, чья сигнатура ⊆ сигнатуры модуля (до фиксированной точки)."""
        axioms = [uid for uid in self.index.by_type.get("Axiom", [])]
        result = set(uids)
        changed = True
        while changed:
            changed = False
            sigma = self.index.signature_of(result)
            for uid in axioms:
                if uid in result:
                    continue
                obj = self.index.objects.get(uid)
                if obj is None:
                    continue
                if set(obj.signature) <= sigma:
                    result.add(uid)
                    changed = True
        return result

    def _imports(self, uids: set[str]) -> set[str]:
        """Транзитивное замыкание owl:imports по рёбрам dependency."""
        result = set(uids)
        changed = True
        while changed:
            changed = False
            for uid in list(result):
                for edge in self.index.out_edges.get(uid, []):
                    if edge.kind == "dependency" and edge.native_predicate == "owl:imports":
                        if edge.dst_uid in self.index.objects and edge.dst_uid not in result:
                            result.add(edge.dst_uid)
                            changed = True
        return result

    def _custom(self, uids: set[str], custom: dict[str, Any], depth: int) -> set[str]:
        """Пользовательское правило: whitelist типов/предикатов + глубина."""
        types = set(custom.get("types") or [])
        predicates = set(custom.get("predicates") or [])
        max_depth = int(custom.get("depth", depth))
        result = {uid for uid in uids
                  if not types or self.index.objects[uid].canonical_type in types}
        frontier = set(result)
        for _ in range(max_depth):
            next_frontier: set[str] = set()
            for uid in frontier:
                for edge in self.index.out_edges.get(uid, []) + self.index.in_edges.get(uid, []):
                    if predicates and edge.native_predicate not in predicates:
                        continue
                    other = edge.dst_uid if edge.src_uid == uid else edge.src_uid
                    obj = self.index.objects.get(other)
                    if obj is None or other in result:
                        continue
                    if types and obj.canonical_type not in types:
                        continue
                    next_frontier.add(other)
            result |= next_frontier
            frontier = next_frontier
        return result


@dataclass
class ExtractionPreview:
    """Предпросмотр извлечения: 7 счётчиков, impact 8 пунктов, потери, гарантия."""

    module_uids: set[str]
    stub_objects: list[IRObject]
    counters: dict[str, Any]
    impact: dict[str, Any]
    guarantee_level: str
    downgraded_from: str | None
    diagnostics: list[dict[str, Any]]
    loss_report: dict[str, Any]
    extraction_rules: dict[str, Any]
    deps: dict[str, Any]
    blocking: bool = False
    elements: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Сериализация предпросмотра."""
        return {
            "counters": self.counters,
            "impact": self.impact,
            "guarantee_level": self.guarantee_level,
            "downgraded_from": self.downgraded_from,
            "diagnostics": self.diagnostics,
            "loss_report": self.loss_report,
            "extraction_rules": self.extraction_rules,
            "deps": self.deps,
            "blocking": self.blocking,
            "stub_count": len(self.stub_objects),
            "module_uids": sorted(self.module_uids),
            "elements": self.elements,
        }


class ExtractionService:
    """Сервис извлечения: preview → apply → module artifact."""

    def __init__(self, revisions: Any, session: Any = None) -> None:
        self.revisions = revisions
        self.session = session

    def preview(self, revision_id: str, request: ExtractionRequest,
                control_queries: list[dict[str, Any]] | None = None) -> ExtractionPreview:
        """Считает модуль, гарантию, границы, потери и impact (без мутации)."""
        document = self.revisions.require(revision_id)
        index = GraphIndex(document)
        selector = Selector(index)
        seeds: set[str] = set()
        specs: list[dict[str, Any]] = []
        for seed in request.seeds:
            selection = selector.seed(str(seed.get("predicate", "single")), seed.get("params") or {})
            seeds |= selection.uids
            specs.append(selection.seed_spec)
        if not seeds:
            raise err("UOEE-E2010", seed=", ".join(s.get("predicate", "?") for s in request.seeds) or "single")
        module = Closures(index).apply(seeds, request.ops(), depth=request.depth,
                                       relation_kinds=request.relation_kinds, custom=request.custom)
        module, axioms_added = self._logical_closure(index, module, request)
        declared_added = self._declare_signature(index, module)
        diagnostics: list[dict[str, Any]] = []
        loss_items: list[dict[str, Any]] = []
        stub_objects: list[IRObject] = []
        deps: dict[str, Any] = {"external": [], "included": [], "stubs": [], "excluded": []}
        module = self._boundaries(index, document, module, request, diagnostics, loss_items, stub_objects, deps)
        declared = {index.objects[uid].native_id for uid in module if uid in index.objects}
        signature = index.signature_of(module)
        dangling = {symbol for symbol in signature if symbol not in declared
                    and not symbol.startswith(("http://www.w3.org/1999/02/22-rdf-syntax-ns#",
                                               "http://www.w3.org/2000/01/rdf-schema#",
                                               "http://www.w3.org/2002/07/owl#",
                                               "http://www.w3.org/2001/XMLSchema#"))}
        guarantee, downgraded, extra = self._guarantee(index, module, request, dangling, control_queries)
        diagnostics.extend(extra)
        if downgraded:
            diagnostics.append({"code": "UOEE-E3007", "severity": "warning",
                                "message_ru": f"Уровень сохранности понижен с {request.guarantee} до {guarantee}."})
            loss_items.append({"category": "guarantee_downgrade", "criticality": "high",
                               "detail": f"Запрошено {request.guarantee}, достигнуто {guarantee}"})
        counters = self._counters(index, document, module, seeds, deps, loss_items, stub_objects,
                                  axioms_added + declared_added)
        impact = self._impact(index, document, module, deps, loss_items)
        rules = {"seeds": specs, "closure_ops": request.ops(), "depth": request.depth,
                 "guarantee": guarantee, "boundary_policy": request.boundary_policy,
                 "relation_kinds": request.relation_kinds, "custom": request.custom}
        loss_report = {"lossless": not loss_items, "items": loss_items,
                       "summary": {"excluded": len(deps["excluded"]), "downgraded": bool(downgraded)}}
        blocking = any(item.get("code") == "UOEE-E3006" for item in diagnostics)
        return ExtractionPreview(module_uids=module, stub_objects=stub_objects, counters=counters,
                                 impact=impact, guarantee_level=guarantee, downgraded_from=downgraded,
                                 diagnostics=diagnostics, loss_report=loss_report,
                                 extraction_rules=rules, deps=deps, blocking=blocking,
                                 elements=self._module_elements(index, module, seeds))

    def _module_elements(self, index: GraphIndex, module: set[str], seeds: set[str],
                         limit: int = 200) -> list[dict[str, Any]]:
        """Элементы модуля для подсветки: uid, native_id, тип, метка и признак seed."""
        rows: list[dict[str, Any]] = []
        for uid in sorted(module)[:limit]:
            obj = index.objects.get(uid)
            if obj is None:
                continue
            rows.append({"uid": uid, "native_id": obj.native_id, "type": obj.canonical_type,
                         "label": obj.preferred_label or "", "seed": uid in seeds})
        return rows

    def _declare_signature(self, index: GraphIndex, module: set[str]) -> list[str]:
        """Добавляет объявления всех символов сигнатуры модуля (объявления локальны, но нужны)."""
        declarative = {"Class", "ObjectProperty", "DataProperty", "AnnotationProperty", "Individual",
                       "Concept", "Model", "Namespace", "Shape", "Relation", "Function"}
        signature = index.signature_of(module)
        added: list[str] = []
        for uid, obj in index.objects.items():
            if uid in module or obj.canonical_type not in declarative:
                continue
            if obj.native_id in signature:
                module.add(uid)
                added.append(uid)
        return added

    def _logical_closure(self, index: GraphIndex, module: set[str],
                         request: ExtractionRequest) -> tuple[set[str], list[str]]:
        if "C_logical" not in request.ops():
            return module, []
        sigma = index.signature_of(module)
        axioms = [AxiomView(uid=uid, axiom_type=str(index.objects[uid].payload.get("axiom_type", "")),
                            terms=tuple(index.objects[uid].payload.get("terms", [])),
                            serialization=str(index.objects[uid].payload.get("serialization", "")))
                  for uid in index.by_type.get("Axiom", [])]
        required, _excluded = locality_module(axioms, sigma)
        added: list[str] = []
        for axiom in required:
            if axiom.uid not in module:
                module.add(axiom.uid)
                added.append(axiom.uid)
        return module, added

    def _boundaries(self, index: GraphIndex, document: IRDocument, module: set[str],
                    request: ExtractionRequest, diagnostics: list[dict[str, Any]],
                    loss_items: list[dict[str, Any]], stub_objects: list[IRObject],
                    deps: dict[str, Any]) -> set[str]:
        policy = request.boundary_policy
        if policy not in BOUNDARY_POLICIES:
            raise err("UOEE-E2002", detail=f"неизвестная политика границ {policy}")
        declared = {index.objects[uid].native_id for uid in module
                    if uid in index.objects and index.objects[uid].canonical_type != "ImportDependency"
                    and not (index.objects[uid].payload or {}).get("external")}
        signature = index.signature_of(module)
        candidates = set(signature)
        for uid in module:
            obj = index.objects.get(uid)
            if obj is None:
                continue
            for dep in list(obj.deps_hard) + list(obj.deps_soft):
                target = index.objects.get(dep)
                candidates.add(target.native_id if target is not None else dep)
            payload = obj.payload or {}
            for key in ("imports", "requires", "references", "is_defined_by", "target_iri"):
                value = payload.get(key)
                values = value if isinstance(value, list) else ([value] if value else [])
                candidates.update(item for item in values if isinstance(item, str))
        external = sorted(symbol for symbol in candidates if symbol not in declared
                          and not symbol.startswith(BUILTIN_NAMESPACES))
        for symbol in external:
            found = _resolve_real(index, symbol)
            if policy == "include" and found:
                module |= index.dependency_closure({found})
                deps["included"].append(symbol)
            elif policy == "stub":
                stub = make_object(
                    canonical_type="Class", native_id=symbol, native_type="uoee:Stub",
                    semantic_profile=index.objects[next(iter(module))].semantic_profile
                    if module else "owl2.dl",
                    payload={"iri": symbol, "stub_of": symbol, "unresolved": True},
                    source_model_id=next(iter(index.objects.values())).source_model_id if index.objects else "",
                    source_revision_id=document.revision_id, provenance_ref=document.revision_id,
                    role_flags=["stub", "boundary"], preferred_label=symbol.rsplit("#", 1)[-1],
                    signature=[symbol],
                )
                stub_objects.append(stub)
                deps["stubs"].append(symbol)
            elif policy == "exclude":
                affected = {uid for uid in module if symbol in index.objects[uid].signature
                            or (index.objects[uid].native_id == symbol
                                and index.objects[uid].canonical_type == "ImportDependency")}
                module -= affected
                deps["excluded"].append(symbol)
                loss_items.append({"category": "excluded_symbol", "detail": symbol, "criticality": "high",
                                   "element_refs": sorted(affected)[:10]})
            elif policy == "require_resolution":
                if not found:
                    diagnostics.append({"code": "UOEE-E3006", "severity": "error",
                                        "message_ru": f"Неразрешённая зависимость: {symbol}."})
                deps["external"].append({"symbol": symbol, "found": bool(found)})
            else:
                deps["external"].append({"symbol": symbol, "found": bool(found)})
        return module

    def _guarantee(self, index: GraphIndex, module: set[str], request: ExtractionRequest,
                   dangling: set[str],
                   control_queries: list[dict[str, Any]] | None
                   ) -> tuple[str, str | None, list[dict[str, Any]]]:
        requested = request.guarantee if request.guarantee in ("G0", "G1", "G2", "G3") else "G1"
        diagnostics: list[dict[str, Any]] = []
        if requested == "G0":
            return "G0", None, diagnostics
        if dangling:
            diagnostics.append({"code": "UOEE-E3001", "severity": "warning",
                                "message_ru": (f"Висячих символов: {len(dangling)}; "
                                               "структурная замкнутость не доказана.")})
            return "G0", requested, diagnostics
        if requested == "G1":
            return "G1", None, diagnostics
        profile = index.objects[next(iter(module))].semantic_profile if module else ""
        if not str(profile).startswith(("owl2", "rdf.rdfs")):
            diagnostics.append({"code": "UOEE-E3008", "severity": "warning",
                                "message_ru": ("G2 определён только для OWL-подмножества P0 §8.2; "
                                               f"профиль {profile or 'неизвестен'} — уровень понижен до G1.")})
            return "G1", requested, diagnostics
        axiom_uids = [uid for uid in module if index.objects[uid].canonical_type == "Axiom"]
        axioms = [AxiomView(uid=uid, axiom_type=str(index.objects[uid].payload.get("axiom_type", "")),
                            terms=tuple(index.objects[uid].payload.get("terms", [])),
                            serialization=str(index.objects[uid].payload.get("serialization", "")))
                  for uid in axiom_uids]
        unsupported = unsupported_axioms(axioms)
        if unsupported:
            diagnostics.append({"code": "UOEE-E3008", "severity": "warning",
                                "message_ru": f"Аксиом вне поддерживаемого профиля: {len(unsupported)}."})
            return "G1", requested, diagnostics
        sigma = index.signature_of(module)
        all_axioms = [AxiomView(uid=uid, axiom_type=str(index.objects[uid].payload.get("axiom_type", "")),
                                terms=tuple(index.objects[uid].payload.get("terms", [])),
                                serialization=str(index.objects[uid].payload.get("serialization", "")))
                      for uid in index.by_type.get("Axiom", [])]
        required, _excluded = locality_module(all_axioms, sigma)
        missing = [axiom.uid for axiom in required if axiom.uid not in module]
        if missing:
            diagnostics.append({"code": "UOEE-E3011", "severity": "warning",
                                "message_ru": f"Локальность не доказана: {len(missing)} аксиом вне модуля."})
            return "G1", requested, diagnostics
        if requested == "G2":
            return "G2", None, diagnostics
        if not control_queries:
            diagnostics.append({"code": "UOEE-E3010", "severity": "warning",
                                "message_ru": "Контрольные запросы не заданы: G3 не подтверждён, уровень G2."})
            return "G2", requested, diagnostics
        module_doc = IRDocument(revision_id=index.document.revision_id + "-module",
                                objects=[index.objects[uid] for uid in module],
                                edges=[e for e in index.document.edges if e.src_uid in module and e.dst_uid in module])
        results = query_equivalence(index.document, module_doc, control_queries)
        failed = [item for item in results if not item["equal"]]
        if failed:
            diagnostics.append({"code": "UOEE-E3010", "severity": "warning",
                                "message_ru": f"Контрольные запросы не эквивалентны: {len(failed)} из {len(results)}."})
            return "G2", requested, diagnostics
        return "G3", None, diagnostics

    def _counters(self, index: GraphIndex, document: IRDocument, module: set[str], seeds: set[str],
                  deps: dict[str, Any], loss_items: list[dict[str, Any]], stub_objects: list[IRObject],
                  axioms_added: list[str]) -> dict[str, Any]:
        from backend.core.hashing import canonical_json

        size = sum(len(canonical_json(index.objects[uid].to_dict())) for uid in module if uid in index.objects)
        broken = sum(1 for uid in index.by_type.get("Constraint", [])
                     if set(index.objects[uid].deps_hard) & (module ^ set(index.objects)))
        return {
            "selected": len(seeds),
            "auto_added": len(module - seeds) + len(axioms_added),
            "excluded": len(deps["excluded"]),
            "external_deps": len(deps["external"]),
            "potentially_broken_constraints": broken,
            "result_size_bytes": size,
            "semantic_loss_risks": len(loss_items),
            "module_size": len(module) + len(stub_objects),
        }

    def _impact(self, index: GraphIndex, document: IRDocument, module: set[str],
                deps: dict[str, Any], loss_items: list[dict[str, Any]]) -> dict[str, Any]:
        inside = module
        edges_lost = [e for e in document.edges
                      if (e.src_uid in inside) != (e.dst_uid in inside)]
        constraints = [uid for uid in index.by_type.get("Constraint", []) if uid not in inside]
        unresolved = [obj.native_id for obj in document.objects
                      if "stub" in obj.role_flags or obj.payload.get("unresolved")]
        statements = [index.objects[uid].native_id for uid in inside
                      if index.objects[uid].canonical_type == "Statement"]
        return {
            "elements_left": len(document.objects) - len(inside),
            "deps_auto_added": len(deps["included"]),
            "edges_lost": len(edges_lost),
            "axioms_excluded": sum(1 for item in loss_items
                                   if item["category"] in ("excluded_symbol", "guarantee_downgrade")),
            "unresolvable_classes": len(unresolved),
            "required_imports": [entry["symbol"] for entry in deps["external"]][:50],
            "no_longer_entailed": statements[:50],
            "autonomous_usable": len(deps["external"]) == 0 or not any(
                item["category"] == "excluded_symbol" for item in loss_items),
            "autonomous_reason_ru": "Модуль автономен: внешних неразрешённых зависимостей нет."
            if not deps["external"] else "Модуль содержит внешние зависимости — требуется политика границ.",
            "constraints_outside": len(constraints),
        }

    def apply(self, preview: ExtractionPreview, *, source_revision_id: str, model_id: str,
              operation_id: str | None = None, actor: str = "agent", branch: str = "module") -> dict[str, Any]:
        """Создаёт ревизию модуля и артефакт Module Artifact (8 атрибутов + хеш)."""
        from backend.core.hashing import canonical_json, sha256_hex
        from backend.db.models import ModuleArtifactRow
        from backend.ir.models import make_edge

        document = self.revisions.require(source_revision_id)
        index = GraphIndex(document)
        # Копии: create() перенумеровывает объекты на месте, а документ-источник
        # живёт в кэше ревизий и должен остаться неизменным.
        objects = [replace(index.objects[uid], deps_hard=list(index.objects[uid].deps_hard),
                           deps_soft=list(index.objects[uid].deps_soft),
                           signature=list(index.objects[uid].signature))
                   for uid in sorted(preview.module_uids) if uid in index.objects]
        objects.extend(replace(stub, deps_hard=list(stub.deps_hard), deps_soft=list(stub.deps_soft))
                       for stub in preview.stub_objects)
        kept = {obj.internal_uid for obj in objects}
        edges = [replace(edge, participants=list(edge.participants))
                 for edge in document.edges if edge.src_uid in kept and edge.dst_uid in kept]
        revision = self.revisions.create(
            model_id=model_id, objects=objects, edges=edges, native_ref="",
            parent_revision_id=source_revision_id, operation_id=operation_id, actor=actor, branch=branch,
            remap_uids=True,
        )
        checks = {
            "dangling": _dangling_in(index, objects),
            "axioms": sum(1 for obj in objects if obj.canonical_type == "Axiom"),
            "stubs": len(preview.stub_objects),
            "edges": len(edges),
            "query_equivalence": preview.guarantee_level == "G3",
        }
        semantic = [{"native_id": obj.native_id, "type": obj.canonical_type,
                     "content_hash": obj.content_hash, "signature": sorted(obj.signature)}
                    for obj in sorted(objects, key=lambda item: item.native_id)]
        content_hash = sha256_hex(canonical_json({"objects": semantic, "checks": checks,
                                                  "rules": preview.extraction_rules,
                                                  "deps": preview.deps,
                                                  "guarantee": preview.guarantee_level}))
        manifest = {
            "id": revision.id, "source": source_revision_id, "version": MODULE_ARTIFACT_VERSION,
            "manifest": [obj.native_id for obj in sorted(objects, key=lambda item: item.native_id)],
            "deps": preview.deps, "provenance": {"source_revision": source_revision_id,
                                                 "module_revision": revision.id, "branch": branch},
            "extraction_rules": preview.extraction_rules, "checks": checks,
            "guarantee_level": preview.guarantee_level,
        }
        artifact_id = None
        if self.session is not None:
            from backend.core.identity import uuid7

            artifact_id = uuid7()
            self.session.add(ModuleArtifactRow(
                id=artifact_id, workspace_id=None, revision_id=revision.id,
                source_revision_id=source_revision_id, manifest=manifest, deps=preview.deps,
                extraction_rules=preview.extraction_rules, guarantee_level=preview.guarantee_level,
                content_hash=content_hash, checks=checks,
            ))
        return {
            "revision_id": revision.id,
            "artifact_id": artifact_id,
            "content_hash": content_hash,
            "guarantee_level": preview.guarantee_level,
            "manifest": manifest,
            "deps": preview.deps,
            "checks": checks,
            "elements": len(objects),
            "edges": len(edges),
        }

    # --- Семь операций, которые нельзя путать (§8.5) ---------------------------

    def hide(self, revision_id: str, uids: list[str]) -> dict[str, Any]:
        """Скрытие — операция представления; ревизию НЕ создаёт."""
        document = self.revisions.require(revision_id)
        index = GraphIndex(document)
        hidden = [uid for uid in uids if uid in index.objects]
        return {"kind": "hide", "view_only": True, "revision_created": False, "hidden": hidden,
                "visible": len(index.objects) - len(hidden)}

    def filter_view(self, revision_id: str, *, types: list[str] | None = None,
                    kinds: list[str] | None = None) -> dict[str, Any]:
        """Фильтр — операция представления; ревизию НЕ создаёт."""
        document = self.revisions.require(revision_id)
        index = GraphIndex(document)
        projection = index.projection(limit=5000, types=types, kinds=kinds)
        return {"kind": "filter", "view_only": True, "revision_created": False,
                "nodes": len(projection["nodes"]), "edges": len(projection["edges"])}

    def remove(self, revision_id: str, uids: list[str]) -> dict[str, Any]:
        """Удаление — новая ревизия без указанных объектов (с отчётом о потерях)."""
        document = self.revisions.require(revision_id)
        index = GraphIndex(document)
        removed = {uid for uid in uids if uid in index.objects}
        objects = [obj for obj in document.objects if obj.internal_uid not in removed]
        edges = [e for e in document.edges if e.src_uid not in removed and e.dst_uid not in removed]
        lost_edges = len(document.edges) - len(edges)
        return {"kind": "remove", "revision_created": True, "objects": objects, "edges": edges,
                "loss_report": {"lossless": not removed, "items": [
                    {"category": "removed_element", "detail": index.label(uid), "criticality": "high"}
                    for uid in sorted(removed)], "summary": {"removed": len(removed), "edges_lost": lost_edges}},
                "changes": [{"change_type": "remove", "target_uid": uid,
                             "before": {"native_id": index.objects[uid].native_id},
                             "after": None, "ordinal": index_number}
                            for index_number, uid in enumerate(sorted(removed), 1)]}

    def exclude(self, revision_id: str, uids: list[str]) -> dict[str, Any]:
        """Исключение из композиции — флаг excluded, ревизия не создаётся."""
        document = self.revisions.require(revision_id)
        index = GraphIndex(document)
        excluded = [uid for uid in uids if uid in index.objects]
        return {"kind": "exclude", "revision_created": False, "excluded": excluded,
                "loss_report": {"lossless": False, "items": [
                    {"category": "excluded_from_composition", "detail": index.label(uid), "criticality": "medium"}
                    for uid in excluded]}}

    def deprecate(self, revision_id: str, uids: list[str]) -> dict[str, Any]:
        """Пометка deprecated + provenance (ревизия создаётся)."""
        document = self.revisions.require(revision_id)
        index = GraphIndex(document)
        deprecated = {uid for uid in uids if uid in index.objects}
        changes = []
        for uid in sorted(deprecated):
            obj = index.objects[uid]
            before = {"role_flags": list(obj.role_flags)}
            obj.role_flags = sorted(set(obj.role_flags) | {"deprecated"})
            changes.append({"change_type": "flag", "target_uid": uid, "before": before,
                            "after": {"role_flags": obj.role_flags}, "ordinal": len(changes) + 1})
        return {"kind": "deprecate", "revision_created": True, "objects": document.objects,
                "edges": document.edges, "changes": changes,
                "loss_report": {"lossless": True, "items": []}}

    def replace(self, revision_id: str, old_uid: str, new_uid: str) -> dict[str, Any]:
        """Замена — новая ревизия + таблица соответствия."""
        document = self.revisions.require(revision_id)
        index = GraphIndex(document)
        if old_uid not in index.objects or new_uid not in index.objects:
            raise err("UOEE-E2002", detail="замена требует двух существующих объектов")
        objects = []
        for obj in document.objects:
            if obj.internal_uid == old_uid:
                replacement = index.objects[new_uid]
                obj.payload = {**obj.payload, "replaced_by": replacement.native_id}
                obj.role_flags = sorted(set(obj.role_flags) | {"deprecated"})
            objects.append(obj)
        return {"kind": "replace", "revision_created": True, "objects": objects, "edges": document.edges,
                "mapping_table": [{"from": index.objects[old_uid].native_id, "to": index.objects[new_uid].native_id}],
                "changes": [{"change_type": "update", "target_uid": old_uid,
                             "before": {"replaced_by": None},
                             "after": {"replaced_by": index.objects[new_uid].native_id},
                             "ordinal": 1}],
                "loss_report": {"lossless": True, "items": []}}

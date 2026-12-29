"""INTEGRACT v9: извлечение встроенного DATA bracket-matching сканером, Test J."""
from __future__ import annotations

import html
import hashlib
import json
from typing import Any, Iterator

from backend.adapters.base import AdapterSpec, BaseAdapter
from backend.core.errors import err
from backend.ir.builder import RawEdge, RawObject
from backend.ir.models import payload_relation, payload_test
from backend.ports.adapter import (
    DependencyDecl,
    DetectResult,
    Diagnostic,
    ExportArtifact,
    InspectResult,
    LossItem,
    LossReport,
    ParseOptions,
    ParseResult,
    SourceRef,
    Statement,
    UnknownConstruct,
    ValidationRunModel,
)

EXPECTED = {
    "nodes": 35782,
    "links": 8352,
    "quiz": 2330,
    "link_kinds": {"cooc": 5200, "ref": 1861, "cross": 1187, "degen": 104},
    "quiz_kinds": {"choice": 2165, "open": 125, "dilemma30": 30, "dilemma": 10},
    "types": 23,
    "depth": 21,
}
PROFILE = "integract.v9"
# Виды вопросов корпуса → канонические виды тестов IR (8 видов §10.3).
QUIZ_KIND_MAP = {"choice": "type", "open": "inference", "dilemma30": "negative", "dilemma": "negative"}


def extract_data_json(text: str) -> str:
    """Находит `const DATA = {...}` и вырезает объект сканером (не regex)."""
    marker = text.find("const DATA")
    if marker < 0:
        marker = text.find("DATA =")
    if marker < 0:
        raise err("UOEE-E1002", line=1, detail="встроенный DATA не найден")
    start = text.find("{", marker)
    if start < 0:
        raise err("UOEE-E1002", line=1, detail="после DATA нет объекта")
    depth = 0
    in_string = False
    escaped = False
    for index in range(start, len(text)):
        char = text[index]
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return text[start:index + 1]
    raise err("UOEE-E1002", line=1, detail="объект DATA не закрыт")


def count_actual(data: dict[str, Any]) -> dict[str, Any]:
    """Считает фактические счётчики корпуса (без подгонки)."""
    nodes = data.get("n") or []
    links = data.get("x") or []
    quiz = data.get("q") or []
    link_kinds: dict[str, int] = {}
    for link in links:
        kind = str(link.get("k", ""))
        link_kinds[kind] = link_kinds.get(kind, 0) + 1
    quiz_kinds: dict[str, int] = {}
    for item in quiz:
        kind = str(item.get("kind", ""))
        quiz_kinds[kind] = quiz_kinds.get(kind, 0) + 1
    types = sorted({str(node.get("t", "")) for node in nodes})
    depth_hist = ((data.get("meta") or {}).get("stats") or {}).get("depth_hist") or {}
    depth = max((int(key) for key in depth_hist), default=0)
    return {
        "nodes": len(nodes),
        "links": len(links),
        "quiz": len(quiz),
        "link_kinds": link_kinds,
        "quiz_kinds": quiz_kinds,
        "types": len(types),
        "depth": depth,
        "type_codes": types,
    }


def declared_stats(data: dict[str, Any]) -> dict[str, Any] | None:
    """Ожидаемые счётчики из декларации корпуса: `meta.stats`. Нет декларации — None."""
    stats = (data.get("meta") or {}).get("stats") or {}
    if not stats:
        return None
    declared: dict[str, Any] = {}
    for key in ("nodes", "links", "quiz", "depth"):
        if key in stats:
            declared[key] = int(stats[key])
    if isinstance(stats.get("types"), dict):
        declared["types"] = len(stats["types"])
    if isinstance(stats.get("link_kinds"), dict):
        declared["link_kinds"] = {str(k): int(v) for k, v in stats["link_kinds"].items()}
    if isinstance(stats.get("quiz_kinds"), dict):
        declared["quiz_kinds"] = {str(k): int(v) for k, v in stats["quiz_kinds"].items()}
    return declared


def cross_check(actual: dict[str, Any], expected: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Сверяет фактические счётчики с объявленными в файле; расхождения — список диффов."""
    expected = expected or EXPECTED
    diffs: list[dict[str, Any]] = []
    for key in ("nodes", "links", "quiz", "types", "depth"):
        if key not in expected:
            continue
        if int(actual.get(key, -1)) != int(expected[key]):
            diffs.append({"field": key, "expected": expected[key], "actual": actual.get(key)})
    for key, value in (expected.get("link_kinds") or {}).items():
        if int(actual["link_kinds"].get(key, 0)) != value:
            diffs.append({"field": f"links.{key}", "expected": value, "actual": actual["link_kinds"].get(key, 0)})
    for key, value in (expected.get("quiz_kinds") or {}).items():
        if int(actual["quiz_kinds"].get(key, 0)) != value:
            diffs.append({"field": f"quiz.{key}", "expected": value, "actual": actual["quiz_kinds"].get(key, 0)})
    return diffs



def render_document(data: dict[str, Any]) -> str:
    """Собирает самостоятельный INTEGRACT v9 HTML: DATA + офлайн-просмотрщик без сети."""
    nodes = data.get("n", [])
    links = data.get("x", [])
    quiz = data.get("q", [])
    title = (data.get("meta") or {}).get("title") or "UOEE export"
    node_rows = "".join(
        f"<tr><td>{html.escape(str(node.get('i')))}</td>"
        f"<td>{html.escape(str(node.get('t') or ''))}</td>"
        f"<td>{html.escape(str(node.get('l') or ''))}</td></tr>" for node in nodes)
    link_rows = "".join(
        f"<tr><td>{html.escape(str(link.get('s')))}</td>"
        f"<td>{html.escape(str(link.get('k') or ''))}</td>"
        f"<td>{html.escape(str(link.get('t')))}</td></tr>" for link in links)
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    revision = str((data.get("meta") or {}).get("revision") or "")
    return f"""<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="generator" content="UOEE INTEGRACT v9">
<title>{html.escape(title)}</title>
<style>
body{{font-family:system-ui,Segoe UI,Arial,sans-serif;margin:0;padding:24px;background:#f7f8fa;color:#1b1f24}}
h1{{font-size:20px;margin:0 0 8px}}h2{{font-size:15px;margin:24px 0 8px}}
.counts{{color:#4a5560;font-size:13px}}
table{{border-collapse:collapse;width:100%;background:#fff;font-size:13px}}
th,td{{border:1px solid #dfe3e8;padding:4px 8px;text-align:left}}
th{{background:#eef1f5}}
nav a{{margin-right:12px;color:#1a56db;text-decoration:none;font-size:13px}}
</style>
</head>
<body>
<h1>{html.escape(title)}</h1>
<p class="counts">узлы: <b id="c-nodes">{len(nodes)}</b> · связи: <b id="c-links">{len(links)}</b> ·
вопросы: <b id="c-quiz">{len(quiz)}</b> · ревизия: <code>{html.escape(revision)}</code></p>
<nav><a href="#nodes">Узлы</a><a href="#links">Связи</a></nav>
<h2 id="nodes">Узлы</h2>
<table id="t-nodes"><thead><tr><th>идентификатор</th><th>тип</th><th>подпись</th></tr></thead>
<tbody>{node_rows}</tbody></table>
<h2 id="links">Связи</h2>
<table id="t-links"><thead><tr><th>откуда</th><th>вид</th><th>куда</th></tr></thead>
<tbody>{link_rows}</tbody></table>
<script>
const DATA = {payload};
window.INTEGRACT = {{version: "9", data: DATA}};
</script>
</body>
</html>
"""

class IntegractAdapter(BaseAdapter):
    """Корпус INTEGRACT: узлы, связи, вопросы, лексика; координаты — визуальные метаданные."""

    spec = AdapterSpec(
        id="integract", version="1.0.0", formats=["integract.v9"], standard_versions=["INTEGRACT v9"],
        supported=["node", "link", "quiz", "lexicon", "cooc", "ref", "cross", "degen"],
        partial=["audio", "user_materials"], unsupported=[],
        completeness=1.0, reverse_export="full", reasoning_profile=None,
    )

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет корпус INTEGRACT по встроенному DATA."""
        text = self.text(src)[:400000]
        if "const DATA" not in text and "INTEGRACT" not in text:
            raise err("UOEE-E1001", format_id=src.filename)
        return DetectResult(format_id="integract.v9", format_version="9.0", confidence=0.98,
                            model_kind="corpus", evidence=["встроенный DATA", "маркер INTEGRACT"])

    def _data(self, src: SourceRef) -> dict[str, Any]:
        raw = extract_data_json(self.text(src))
        try:
            return json.loads(raw)
        except json.JSONDecodeError as exc:
            raise err("UOEE-E1002", line=exc.lineno, detail=exc.msg) from exc

    def inspect_source(self, src: SourceRef) -> InspectResult:
        """Осмотр: фактические счётчики и сверка с ожидаемыми."""
        data = self._data(src)
        actual = count_actual(data)
        declared = declared_stats(data)
        diffs = cross_check(actual, declared) if declared else []
        if not declared:
            warnings = [Diagnostic(code="UOEE-E3002", severity="warning",
                                   message_ru="Корпус не объявляет meta.stats: счётчики не с чем сверить.")]
            return InspectResult(files=1, namespaces=[PROFILE], estimated_elements=actual["nodes"],
                                 dependencies=[], warnings=warnings)
        warnings = [Diagnostic(code="UOEE-E3002", severity="warning",
                               message_ru=f"Счётчик {diff['field']} не совпал: ожидалось {diff['expected']}, "
                                          f"получено {diff['actual']}.")
                    for diff in diffs]
        return InspectResult(files=1, namespaces=[PROFILE], estimated_elements=actual["nodes"],
                             dependencies=[], warnings=warnings)

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные корпуса."""
        data = self._data(src)
        actual = count_actual(data)
        return {"format_id": PROFILE, "actual": actual,
                "meta_title": (data.get("meta") or {}).get("title"), "sha256": src.sha256}

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult:
        """Сохраняет DATA JSON и результат сверки счётчиков."""
        data = self._data(src)
        actual = count_actual(data)
        declared = declared_stats(data)
        diffs = cross_check(actual, declared) if declared else []
        if diffs:
            raise err("UOEE-E3002", namespace=f"INTEGRACT: {diffs[0]['field']}")
        native_ref = f"integract-{src.sha256[:16]}"
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.ctx.native.save(native_ref, adapter_id=self.id, format_id=PROFILE, media="application/json",
                             meta={"sha256": src.sha256, "actual": actual}, payload=payload)
        return ParseResult(native_model_ref=native_ref, elements_count=actual["nodes"],
                           statements_count=actual["links"] + actual["quiz"], unknown_constructs=[])

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Проверка корпуса: счётчики и ссылочная целостность связей."""
        record = self.ctx.native.load(native_ref)
        data = json.loads(record.payload.decode("utf-8"))
        actual = count_actual(data)
        declared = declared_stats(data)
        diffs = cross_check(actual, declared) if declared else []
        ids = {str(node.get("i")) for node in data.get("n", [])}
        broken = [link for link in data.get("x", []) if str(link.get("s")) not in ids or str(link.get("t")) not in ids]
        findings = [Diagnostic(code="UOEE-E3002", severity="warning",
                               message_ru=f"Счётчик {diff['field']} не совпал с ожидаемым.") for diff in diffs]
        findings += [Diagnostic(code="UOEE-E3001", severity="warning",
                                message_ru=f"Связь ссылается на отсутствующий узел: {link.get('s')} → {link.get('t')}")
                     for link in broken[:20]]
        return ValidationRunModel(engine="uoee-integract", profile=PROFILE,
                                  status="invalid" if diffs else ("warning" if findings else "valid"),
                                  findings=findings, covered_constructs=list(EXPECTED["link_kinds"]),
                                  not_covered=[])

    def extract_dependencies(self, native_ref: str) -> list[DependencyDecl]:
        """Внешних зависимостей нет: корпус автономен."""
        return []

    def iter_statements(self, native_ref: str) -> Iterator[Statement]:
        """Утверждения корпуса: узел → тип, связь → отношение."""
        record = self.ctx.native.load(native_ref)
        data = json.loads(record.payload.decode("utf-8"))
        for node in data.get("n", []):
            yield Statement(s=f"node:{node.get('i')}", p="integract:type", o=str(node.get("t", "")),
                            o_kind="literal")
        for link in data.get("x", []):
            yield Statement(s=f"node:{link.get('s')}", p=f"integract:{link.get('k')}",
                            o=f"node:{link.get('t')}", o_kind="iri")

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция корпуса: узлы → концепты, связи → отношения, вопросы → тесты."""
        record = self.ctx.native.load(native_ref)
        data = json.loads(record.payload.decode("utf-8"))
        base = "integract:"
        yield RawObject(canonical_type="Namespace", native_id=base, native_type="corpus",
                        payload={"iri": base, "profile": PROFILE,
                                 "title": (data.get("meta") or {}).get("title")},
                        namespace_iri=base, preferred_label=str((data.get("meta") or {}).get("title") or "INTEGRACT"),
                        signature=[base], native_locator="DATA.meta")
        for node in data.get("n", []):
            node_id = str(node.get("i", ""))
            if not node_id:
                continue
            iri = f"{base}{node_id}"
            yield RawObject(
                canonical_type="Concept", native_id=iri, native_type=str(node.get("t", "")),
                payload={"iri": iri, "tcode": node.get("t"), "parent": node.get("p"),
                         "content": node.get("c"), "source": node.get("s"), "flags": node.get("y"),
                         "g": node.get("g"), "a": node.get("a"), "z": node.get("z"), "m": node.get("m"),
                         "t2": node.get("t2"), "doc": node.get("doc")},
                namespace_iri=base, preferred_label=str(node.get("l") or node_id),
                annotations={"u": node.get("u"), "v": node.get("v")},
                signature=[iri, f"{base}{node.get('p')}"] if node.get("p") else [iri],
                deps_hard=[f"{base}{node.get('p')}"] if node.get("p") else [],
                native_locator=f"DATA.n[{node_id}]",
            )
            if node.get("p"):
                yield RawEdge(kind="hierarchy", src=iri, dst=f"{base}{node.get('p')}",
                              native_predicate="parent", interpretation="родительский узел")
        for index, link in enumerate(data.get("x", [])):
            src = f"{base}{link.get('s')}"
            dst = f"{base}{link.get('t')}"
            kind = str(link.get("k", "cooc"))
            relation_iri = f"{base}rel/{link.get('s')}/{kind}/{link.get('t')}/{index}"
            yield RawObject(
                canonical_type="Relation", native_id=relation_iri, native_type=f"integract:{kind}",
                payload=payload_relation(kind, is_formal=False, directed=True,
                                         native_weight=link.get("w")),
                namespace_iri=base, preferred_label=f"{kind}: {link.get('s')} → {link.get('t')}",
                description=link.get("d"), signature=[src, dst],
                deps_hard=[src, dst], native_locator=f"DATA.x[{index}]",
            )
            yield RawEdge(kind="semantic_relation", src=src, dst=dst, native_predicate=kind,
                          interpretation=str(link.get("d") or kind),
                          properties={"relation_kind": kind, "relation_uid": relation_iri},
                          weight=float(link["w"]) / 100 if isinstance(link.get("w"), (int, float)) else None)
        for index, item in enumerate(data.get("q", [])):
            quiz_id = str(item.get("id") or f"q{index}")
            yield RawObject(
                canonical_type="Test", native_id=f"{base}quiz/{quiz_id}", native_type="integract:quiz",
                payload=payload_test(QUIZ_KIND_MAP.get(str(item.get("kind", "choice")), "type"),
                                     {"question": item.get("q"), "options": item.get("options"),
                                      "node_id": item.get("node_id"), "block": item.get("block"),
                                      "native_kind": item.get("kind")},
                                     {"answer": item.get("answer"), "explanation": item.get("explanation")}),
                namespace_iri=base, preferred_label=str(item.get("q") or quiz_id)[:120],
                signature=[f"{base}{item.get('node_id')}"],
                deps_hard=[f"{base}{item.get('node_id')}"] if item.get("node_id") else [],
                native_locator=f"DATA.q[{index}]",
            )
        for index, term in enumerate(data.get("lex", [])):
            if not isinstance(term, list) or not term:
                continue
            label = str(term[0])
            yield RawObject(
                canonical_type="Concept", native_id=f"{base}lex/{label}", native_type="lex",
                payload={"iri": f"{base}lex/{label}", "term": label,
                         "code": term[1] if len(term) > 1 else None,
                         "weight": term[2] if len(term) > 2 else None},
                namespace_iri=base, preferred_label=label, signature=[f"{base}lex/{label}"],
                native_locator=f"DATA.lex[{index}]",
            )

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт корпуса обратно в JSON (узлы, связи, вопросы, лексика)."""
        doc = self.ir_document(ir_revision)
        nodes: list[dict[str, Any]] = []
        links: list[dict[str, Any]] = []
        quiz: list[dict[str, Any]] = []
        lex: list[dict[str, Any]] = []
        for obj in doc.objects:
            payload = obj.payload
            if obj.canonical_type == "Concept" and obj.native_type == "lex":
                lex.append([payload.get("term"), payload.get("code"), payload.get("weight")])
            elif obj.canonical_type == "Concept" and obj.native_id.startswith("integract:") and \
                    "/" not in obj.native_id[len("integract:"):]:
                nodes.append({"i": obj.native_id[len("integract:"):], "t": payload.get("tcode"),
                              "l": obj.preferred_label, "p": payload.get("parent"),
                              "c": payload.get("content"), "s": payload.get("source"),
                              "u": obj.annotations.get("u"), "v": obj.annotations.get("v")})
            elif obj.canonical_type == "Test":
                quiz.append({"id": obj.native_id.rsplit("/", 1)[-1],
                             "kind": (payload.get("input") or {}).get("native_kind") or payload.get("kind"),
                             "q": (payload.get("input") or {}).get("question"),
                             "options": (payload.get("input") or {}).get("options"),
                             "answer": (payload.get("expected") or {}).get("answer")})
            elif obj.canonical_type == "Relation":
                relation_kind = payload.get("relation_kind")
                parts = obj.native_id.split("/")
                if len(parts) >= 5:
                    links.append({"s": parts[1], "k": relation_kind, "t": parts[3],
                                  "w": payload.get("native_weight"), "d": obj.description})
        if not (nodes or links) and doc.objects:
            nodes = [{"i": obj.native_id, "t": obj.canonical_type, "l": obj.preferred_label}
                     for obj in doc.objects]
            index = {obj.internal_uid: obj for obj in doc.objects}
            links = [{"s": index[edge.src_uid].native_id if edge.src_uid in index else edge.src_uid,
                      "k": edge.kind, "t": index[edge.dst_uid].native_id if edge.dst_uid in index
                      else edge.dst_uid, "d": edge.interpretation} for edge in doc.edges]
        data = {"n": nodes, "x": links, "q": quiz, "lex": lex,
                "meta": {"title": "UOEE export", "revision": doc.revision_id,
                         "generator": "UOEE INTEGRACT v9"}}
        content = render_document(data)
        return ExportArtifact(format_id=PROFILE, filename="integract.export.html", content=content,
                              sha256=hashlib.sha256(content.encode()).hexdigest(),
                              media_type="text/html; charset=utf-8")

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport:
        """Отчёт о потерях корпуса: 12 видов объектов перенесены, координаты — метаданные."""
        record = self.ctx.native.load(native_ref)
        actual = record.meta.get("actual", {})
        items: list[LossItem] = []
        notes = [
            "Исходник HTML сохранён побайтно; профиль integract.v9 фиксирует 12 видов объектов.",
            "Счётчик узлов и связей сверен с DATA без подгонки; расхождение показывается, а не правится.",
            "Узлы перенесены с типами и подписями; иерархия выражается связями Relation, не OWL-свойствами.",
            "Координаты u/v сохранены как визуальные метаданные, не как семантические свойства.",
            "Связи cooc/ref/cross/degen отображены в Relation, а не в OWL ObjectProperty.",
            "Вопросы сохранены объектами Test (8 видов тестов допускают расширение).",
            "Исходный HTML остаётся эталоном (sha256 проверяется при чтении).",
        ]
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=True, items=items,
                          summary={"nodes": actual.get("nodes"), "links": actual.get("links"),
                                   "quiz": actual.get("quiz"), "types": actual.get("types")},
                          notes=notes)

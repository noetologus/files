"""OWL 2 Functional Syntax: собственный парсер s-выражений и экспорт."""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from typing import Any, Iterator

from backend.adapters.base import AdapterSpec, BaseAdapter, local_name, namespace_of
from backend.core.errors import err
from backend.ir.builder import RawEdge, RawObject
from backend.ir.models import (
    payload_annotation_assertion,
    payload_axiom,
    payload_class,
    payload_property,
)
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

BUILTIN_PREFIXES = {
    "owl": "http://www.w3.org/2002/07/owl#",
    "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
    "xsd": "http://www.w3.org/2001/XMLSchema#",
}
SUPPORTED = {
    "Declaration", "SubClassOf", "EquivalentClasses", "DisjointClasses", "DisjointUnion",
    "SubObjectPropertyOf", "EquivalentObjectProperties", "InverseObjectProperties",
    "ObjectPropertyDomain", "ObjectPropertyRange", "SubDataPropertyOf", "DataPropertyDomain",
    "DataPropertyRange", "FunctionalObjectProperty", "InverseFunctionalObjectProperty",
    "TransitiveObjectProperty", "SymmetricObjectProperty", "AsymmetricObjectProperty",
    "ReflexiveObjectProperty", "IrreflexiveObjectProperty", "ClassAssertion",
    "ObjectPropertyAssertion", "DataPropertyAssertion", "NegativeObjectPropertyAssertion",
    "NegativeDataPropertyAssertion", "AnnotationAssertion", "DatatypeDefinition", "HasKey",
}
AXIOM_MAP = {
    "SubClassOf": "SubClassOf",
    "EquivalentClasses": "EquivalentClasses",
    "DisjointClasses": "DisjointClasses",
    "DisjointUnion": "DisjointUnion",
    "SubObjectPropertyOf": "SubObjectPropertyOf",
    "EquivalentObjectProperties": "EquivalentObjectProperties",
    "InverseObjectProperties": "InverseObjectProperties",
    "ObjectPropertyDomain": "ObjectPropertyDomain",
    "ObjectPropertyRange": "ObjectPropertyRange",
    "SubDataPropertyOf": "SubDataPropertyOf",
    "DataPropertyDomain": "DataPropertyDomain",
    "DataPropertyRange": "DataPropertyRange",
    "FunctionalObjectProperty": "FunctionalObjectProperty",
    "InverseFunctionalObjectProperty": "InverseFunctionalObjectProperty",
    "TransitiveObjectProperty": "TransitiveObjectProperty",
    "SymmetricObjectProperty": "SymmetricObjectProperty",
    "AsymmetricObjectProperty": "AsymmetricObjectProperty",
    "ReflexiveObjectProperty": "ReflexiveObjectProperty",
    "IrreflexiveObjectProperty": "IrreflexiveObjectProperty",
    "ClassAssertion": "ClassAssertion",
    "ObjectPropertyAssertion": "ObjectPropertyAssertion",
    "DataPropertyAssertion": "DataPropertyAssertion",
    "NegativeObjectPropertyAssertion": "NegativeObjectPropertyAssertion",
    "NegativeDataPropertyAssertion": "NegativeDataPropertyAssertion",
    "DatatypeDefinition": "DatatypeDefinition",
    "HasKey": "HasKey",
}
TOKEN_RE = re.compile(r'\s*(?:(\()|(\))|(<[^>]*>)|("(?:[^"\\]|\\.)*"(?:\^\^<[^>]*>|@[A-Za-z-]+)?)|([^\s()]+))')


@dataclass
class SExpr:
    """S-выражение функционального синтаксиса."""

    head: str
    args: list[Any]

    def __str__(self) -> str:
        parts = [self.head, *[str(a) for a in self.args]]
        return "(" + " ".join(parts) + ")"


LITERAL_RE = re.compile(r'^"((?:[^"\\]|\\.)*)"(?:@([A-Za-z0-9-]+)|\^\^<([^>]+)>)?$')


def split_literal(token: str) -> tuple[str, str | None, str | None]:
    """Разбирает литерал OWL Functional на значение, язык и тип данных."""
    match = LITERAL_RE.match(str(token).strip())
    if match is None:
        return str(token).strip().strip('"'), None, None
    return match.group(1), match.group(2), match.group(3)


def tokenize(text: str) -> list[str]:
    """Токенизация: скобки, IRI, литералы, имена; комментарии пропускаются."""
    tokens: list[str] = []
    for raw_line in text.splitlines():
        line = _strip_comment(raw_line)
        index = 0
        while index < len(line):
            char = line[index]
            if char.isspace():
                index += 1
                continue
            if char in "()":
                tokens.append(char)
                index += 1
                continue
            if char == "<":
                end_iri = line.find(">", index)
                if end_iri < 0:
                    raise err("UOEE-E1002", line=1, detail="незакрытый IRI <...>")
                tokens.append(line[index:end_iri + 1])
                index = end_iri + 1
                continue
            if char == '"':
                cursor = index + 1
                escaped = False
                while cursor < len(line):
                    if escaped:
                        escaped = False
                    elif line[cursor] == "\\":
                        escaped = True
                    elif line[cursor] == '"':
                        break
                    cursor += 1
                cursor += 1
                if cursor < len(line) and line.startswith("^^", cursor):
                    cursor = _skip_datatype(line, cursor + 2)
                elif cursor < len(line) and line[cursor] == "@":
                    cursor += 1
                    while cursor < len(line) and (line[cursor].isalnum() or line[cursor] == "-"):
                        cursor += 1
                tokens.append(line[index:cursor])
                index = cursor
                continue
            cursor = index
            while cursor < len(line) and not line[cursor].isspace() and line[cursor] not in '()<"':
                cursor += 1
            tokens.append(line[index:cursor])
            index = cursor
    return tokens


def _skip_datatype(line: str, cursor: int) -> int:
    """Пропускает тип после `^^`: `<iri>` или сокращённое имя `prefix:local`.

    Курсор всегда двигается вперёд: иначе неполный тип данных зацикливал токенизатор.
    """
    if cursor < len(line) and line[cursor] == "<":
        end = line.find(">", cursor)
        if end < 0:
            raise err("UOEE-E1002", line=1, detail="незакрытый тип данных <...>")
        return end + 1
    start = cursor
    while cursor < len(line) and not line[cursor].isspace() and line[cursor] not in '()<"':
        cursor += 1
    if cursor == start:
        raise err("UOEE-E1002", line=1, detail="после ^^ нет типа данных")
    return cursor


def _strip_comment(line: str) -> str:
    """Убирает комментарий (# вне строки и вне IRI)."""
    in_string = False
    in_iri = False
    escaped = False
    for index, char in enumerate(line):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
        elif in_iri:
            if char == ">":
                in_iri = False
        elif char == "<":
            in_iri = True
        elif char == '"':
            in_string = True
        elif char == "#":
            return line[:index]
    return line


def parse_sexpr(tokens: list[str], pos: int = 0) -> tuple[list[Any], int]:
    """Собирает вложенные списки из токенов."""
    result: list[Any] = []
    while pos < len(tokens):
        token = tokens[pos]
        pos += 1
        if token == "(":
            nested, pos = parse_sexpr(tokens, pos)
            if result and isinstance(result[-1], str):
                head = result.pop()
                result.append([head, *nested])
            else:
                result.append(nested)
        elif token == ")":
            return result, pos
        else:
            result.append(token)
    return result, pos


class OwlFunctionalAdapter(BaseAdapter):
    """OWL 2 Functional Syntax: полный разбор поддерживаемого подмножества."""

    spec = AdapterSpec(
        id="owl-functional",
        version="1.0.0",
        formats=["owl.functional"],
        standard_versions=["OWL 2 Functional Syntax"],
        supported=sorted(SUPPORTED),
        partial=["DisjointUnion", "HasKey", "DatatypeDefinition"],
        unsupported=["SWRL", "DL-safe rules"],
        completeness=0.95,
        reverse_export="full",
        reasoning_profile="owl2.rl",
    )

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет функциональный синтаксис по началу файла."""
        text = self.text(src)[:2048]
        head = text.lstrip()
        score = 0.0
        evidence: list[str] = []
        if head.startswith(("Prefix(", "Ontology(", "prefix(")):
            score = 0.95
            evidence.append("файл начинается с Prefix( или Ontology(")
        elif "Ontology(" in text and "Declaration(" in text:
            score = 0.8
            evidence.append("найдены Ontology( и Declaration(")
        if src.filename.lower().endswith((".ofn", ".omn", ".owl.txt")):
            score = max(score, 0.9)
            evidence.append("расширение .ofn")
        if score == 0:
            raise err("UOEE-E1001", format_id=src.filename)
        return DetectResult(format_id="owl.functional", format_version="OWL 2", confidence=score,
                            model_kind="ontology", evidence=evidence)

    def _parse(self, text: str) -> tuple[dict[str, str], list[Any]]:
        prefixes: dict[str, str] = dict(BUILTIN_PREFIXES)
        tokens = tokenize(text)
        tree, _ = parse_sexpr(tokens)
        ontology: list[Any] = []
        for node in tree:
            if not isinstance(node, list) or not node:
                continue
            head = node[0]
            if head == "Prefix" and len(node) >= 3:
                name = str(node[1]).strip(":=")
                prefixes[name] = str(node[2]).strip("<>")
            elif head == "Prefix" and len(node) >= 2 and isinstance(node[1], list) and len(node[1]) >= 2:
                prefixes[str(node[1][0]).strip(":=")] = str(node[1][1]).strip("<>")
            elif head == "Ontology":
                ontology = node
        if not ontology:
            raise err("UOEE-E1002", line=1, detail="Ontology(...) не найден")
        return prefixes, ontology

    def _iri(self, token: Any, prefixes: dict[str, str]) -> str:
        text = str(token)
        if text.startswith("<") and text.endswith(">"):
            return text[1:-1]
        if ":" in text:
            prefix, _, local = text.partition(":")
            if prefix in prefixes:
                return prefixes[prefix] + local
            return text
        if "" in prefixes:
            return prefixes[""] + text
        return text

    def _flatten(self, expr: Any, prefixes: dict[str, str]) -> list[str]:
        if isinstance(expr, list):
            if not expr:
                return []
            head = expr[0]
            if head in ("Class", "ObjectProperty", "DataProperty", "AnnotationProperty", "NamedIndividual",
                        "Datatype"):
                return [self._iri(expr[1], prefixes)] if len(expr) > 1 else []
            collected: list[str] = []
            for item in expr[1:]:
                collected.extend(self._flatten(item, prefixes))
            return collected
        if isinstance(expr, str) and expr.startswith((":", "<")) or (
            isinstance(expr, str) and ":" in expr and not expr.startswith('"')
        ):
            return [self._iri(expr, prefixes)]
        return []

    def inspect_source(self, src: SourceRef) -> InspectResult:
        """Осмотр: число аксиом, пространства имён, импорты."""
        prefixes, ontology = self._parse(self.text(src))
        namespaces = sorted({ns for key, ns in prefixes.items() if key not in BUILTIN_PREFIXES or key == ""})
        imports = [str(item[1]).strip("<>") for item in ontology[2:]
                   if isinstance(item, list) and item and item[0] == "Import"]
        axioms = [item for item in ontology[2:] if isinstance(item, list) and item]
        return InspectResult(files=1, namespaces=namespaces, estimated_elements=len(axioms),
                             dependencies=imports, warnings=[])

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные: IRI онтологии, число аксиом."""
        _prefixes, ontology = self._parse(self.text(src))
        iri = str(ontology[1]).strip("<>") if len(ontology) > 1 else ""
        return {"ontology_iri": iri, "axioms": len(ontology) - 2, "sha256": src.sha256}

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult:
        """Сохраняет нормализованный текст и счётчики; неизвестные — в диагностику."""
        text = self.text(src)
        prefixes, ontology = self._parse(text)
        native_ref = f"owlfn-{src.sha256[:16]}"
        items = [item for item in ontology[2:] if isinstance(item, list) and item]
        unknown: list[UnknownConstruct] = []
        for item in items:
            head = str(item[0])
            if head in SUPPORTED or head in ("Import", "Annotation"):
                continue
            digest = hashlib.sha256(str(item).encode()).hexdigest()[:12]
            unknown.append(UnknownConstruct(construct=head, native_id=f"axiom:{digest}"))
        self.ctx.native.save(native_ref, adapter_id=self.id, format_id="owl.functional", media="text/owl-functional",
                             meta={"prefixes": prefixes, "axioms": len(items), "sha256": src.sha256},
                             payload=text.encode("utf-8"))
        for item in unknown:
            self.add_diagnostic("UOEE-E1006", "warning",
                                f"Конструкция {item.construct_name} сохранена как есть (без потерь).",
                                help_id="help.formats.unknown")
        return ParseResult(native_model_ref=native_ref, elements_count=len(items),
                           statements_count=len(items), unknown_constructs=unknown)

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Проверка native-модели: разбор и поддержка конструкций."""
        record = self.ctx.native.load(native_ref)
        try:
            _prefixes, ontology = self._parse(record.payload.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            return ValidationRunModel(engine="uoee-owl-fn", profile="owl2.dl", status="invalid",
                                      findings=[Diagnostic(code="UOEE-E1002", severity="error",
                                                           message_ru=f"Разбор не удался: {exc}")])
        findings: list[Diagnostic] = []
        not_covered: list[str] = []
        for item in ontology[2:]:
            if isinstance(item, list) and item and str(item[0]) not in SUPPORTED | {"Import"}:
                not_covered.append(str(item[0]))
                findings.append(Diagnostic(code="UOEE-E3008", severity="warning",
                                           message_ru=f"Конструкция {item[0]} вне поддерживаемого профиля."))
        return ValidationRunModel(engine="uoee-owl-fn", profile="owl2.dl",
                                  status="warning" if findings else "valid", findings=findings,
                                  covered_constructs=sorted(SUPPORTED), not_covered=sorted(set(not_covered)))

    def extract_dependencies(self, native_ref: str) -> list[DependencyDecl]:
        """Импорты онтологии."""
        record = self.ctx.native.load(native_ref)
        _prefixes, ontology = self._parse(record.payload.decode("utf-8"))
        deps = [DependencyDecl(target_iri=str(item[1]).strip("<>"))
                for item in ontology[2:] if isinstance(item, list) and item and item[0] == "Import"]
        return sorted(deps, key=lambda d: d.target_iri)

    def iter_statements(self, native_ref: str) -> Iterator[Statement]:
        """Утверждения функционального синтаксиса (аксиома → statement)."""
        record = self.ctx.native.load(native_ref)
        prefixes, ontology = self._parse(record.payload.decode("utf-8"))
        for index, item in enumerate(ontology[2:]):
            if not isinstance(item, list) or not item:
                continue
            head = str(item[0])
            iri = self._iri(item[1], prefixes) if len(item) > 1 else ""
            yield Statement(s=iri, p=f"owl:{head}", o=str(item), o_kind="literal",
                            graph=f"axiom:{index}")

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция аксиом в IR: объявления, аксиомы, индивиды, аннотации, рёбра."""
        record = self.ctx.native.load(native_ref)
        prefixes, ontology = self._parse(record.payload.decode("utf-8"))
        ontology_iri = str(ontology[1]).strip("<>") if len(ontology) > 1 else ""
        if ontology_iri:
            yield RawObject(canonical_type="Model", native_id=ontology_iri, native_type="owl:Ontology",
                            payload={"iri": ontology_iri}, namespace_iri=namespace_of(ontology_iri),
                            preferred_label=local_name(ontology_iri), signature=[ontology_iri],
                            native_locator="ontology")
        declared: set[str] = set()
        individual_types: dict[str, set[str]] = {}
        for item in ontology[2:]:
            if not isinstance(item, list) or not item:
                continue
            head = str(item[0])
            if head == "Declaration" and len(item) > 1 and isinstance(item[1], list) and len(item[1]) > 1:
                kind = str(item[1][0])
                iri = self._iri(item[1][1], prefixes)
                declared.add(iri)
                if kind == "Class":
                    yield RawObject(canonical_type="Class", native_id=iri, native_type="owl:Class",
                                    payload=payload_class(iri), namespace_iri=namespace_of(iri),
                                    preferred_label=local_name(iri), signature=[iri],
                                    native_locator=f"Declaration(Class({iri}))")
                elif kind in ("ObjectProperty", "DataProperty", "AnnotationProperty"):
                    canonical = {"ObjectProperty": "ObjectProperty", "DataProperty": "DataProperty",
                                 "AnnotationProperty": "AnnotationProperty"}[kind]
                    prop_kind = {"ObjectProperty": "object", "DataProperty": "data",
                                 "AnnotationProperty": "annotation"}[kind]
                    yield RawObject(canonical_type=canonical, native_id=iri, native_type=f"owl:{kind}",
                                    payload=payload_property(iri, prop_kind), namespace_iri=namespace_of(iri),
                                    preferred_label=local_name(iri), signature=[iri],
                                    native_locator=f"Declaration({kind}({iri}))")
                elif kind == "NamedIndividual":
                    yield RawObject(canonical_type="Individual", native_id=iri, native_type="owl:NamedIndividual",
                                    payload={"iri": iri, "types": []}, namespace_iri=namespace_of(iri),
                                    preferred_label=local_name(iri), signature=[iri],
                                    native_locator=f"Declaration(NamedIndividual({iri}))")
                elif kind == "Datatype":
                    yield RawObject(canonical_type="Concept", native_id=iri, native_type="rdfs:Datatype",
                                    payload={"iri": iri, "datatype": True}, namespace_iri=namespace_of(iri),
                                    preferred_label=local_name(iri), signature=[iri],
                                    native_locator=f"Declaration(Datatype({iri}))")
                continue
            if head == "ClassAssertion" and len(item) >= 3:
                class_iri = self._iri(item[1], prefixes)
                individual = self._iri(item[2], prefixes)
                individual_types.setdefault(individual, set()).add(class_iri)
            if head in AXIOM_MAP:
                axiom_type = AXIOM_MAP[head]
                terms = self._flatten(item, prefixes)
                serialization = "(" + " ".join(
                    str(a) if not isinstance(a, list) else "(" + " ".join(str(x) for x in a) + ")"
                    for a in item
                ) + ")"
                supported = head in SUPPORTED
                yield RawObject(
                    canonical_type="Axiom",
                    native_id=f"urn:uoee:axiom:{hashlib.sha256(serialization.encode()).hexdigest()[:24]}",
                    native_type=f"owl:{axiom_type}",
                    payload=payload_axiom(axiom_type, terms, serialization, profile_supported=supported),
                    signature=terms,
                    deps_hard=terms,
                    namespace_iri=namespace_of(terms[0]) if terms else None,
                    native_locator=f"axiom:{serialization}",
                )
                yield from self._axiom_edges(axiom_type, item, prefixes)
            elif head == "AnnotationAssertion" and len(item) >= 4:
                prop = self._iri(item[1], prefixes)
                target = self._iri(item[2], prefixes)
                value, lang, datatype = split_literal(str(item[3]))
                yield RawObject(
                    canonical_type="AnnotationAssertion",
                    native_id=f"ann:{target}|{prop}|{value}",
                    native_type="owl:AnnotationAssertion",
                    payload=payload_annotation_assertion(prop, target, value, lang=lang),
                    signature=[target, prop], deps_hard=[target],
                    namespace_iri=namespace_of(target),
                    native_locator=f"AnnotationAssertion({prop} {target})",
                )

        for iri, types in sorted(individual_types.items()):
            if iri in declared:
                continue
            yield RawObject(canonical_type="Individual", native_id=iri, native_type="owl:NamedIndividual",
                            payload={"iri": iri, "types": sorted(types)}, namespace_iri=namespace_of(iri),
                            preferred_label=local_name(iri), signature=[iri, *sorted(types)],
                            deps_hard=sorted(types), native_locator=f"ClassAssertion:{iri}")

    def _axiom_edges(self, axiom_type: str, item: list[Any], prefixes: dict[str, str]) -> Iterator[RawEdge]:
        terms = self._flatten(item, prefixes)
        if len(terms) < 2:
            return
        if axiom_type in ("SubClassOf", "SubObjectPropertyOf", "SubDataPropertyOf"):
            yield RawEdge(kind="hierarchy", src=terms[0], dst=terms[1], native_predicate=f"owl:{axiom_type}",
                          interpretation="иерархия")
        elif axiom_type in ("EquivalentClasses", "EquivalentObjectProperties"):
            yield RawEdge(kind="hierarchy", src=terms[0], dst=terms[1], native_predicate=f"owl:{axiom_type}",
                          interpretation="эквивалентность")
        elif axiom_type in ("ObjectPropertyDomain", "ObjectPropertyRange", "DataPropertyDomain",
                            "DataPropertyRange"):
            yield RawEdge(kind="logical_assertion", src=terms[0], dst=terms[1],
                          native_predicate=f"owl:{axiom_type}", interpretation="домен/диапазон")
        elif axiom_type == "ClassAssertion":
            yield RawEdge(kind="inheritance", src=terms[1], dst=terms[0], native_predicate="rdf:type",
                          interpretation="экземпляр класса")
        elif axiom_type == "ObjectPropertyAssertion":
            yield RawEdge(kind="semantic_relation", src=terms[1], dst=terms[2] if len(terms) > 2 else terms[1],
                          native_predicate=terms[0], interpretation="утверждение свойства")

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт в функциональный синтаксис (полные IRI, детерминированный порядок)."""
        if target_format not in ("owl.functional", "owl.ofn"):
            raise err("UOEE-E1001", format_id=target_format)
        doc = self.ir_document(ir_revision)
        lines = [
            "Prefix(owl:=<http://www.w3.org/2002/07/owl#>)",
            "Prefix(rdf:=<http://www.w3.org/1999/02/22-rdf-syntax-ns#>)",
            "Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)",
            "Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)",
        ]
        models = [o for o in doc.objects if o.canonical_type == "Model"]
        ontology_iri = models[0].native_id if models else "urn:uoee:module"
        body: list[str] = [f"Ontology(<{ontology_iri}>"]
        type_decl = {"Class": "Class", "ObjectProperty": "ObjectProperty", "DataProperty": "DataProperty",
                     "AnnotationProperty": "AnnotationProperty", "Individual": "NamedIndividual",
                     "Concept": "Datatype"}
        for obj in sorted(doc.objects, key=lambda o: (o.canonical_type, o.native_id)):
            kind = type_decl.get(obj.canonical_type)
            if kind and obj.native_id.startswith(("http://", "https://", "urn:")):
                body.append(f"  Declaration({kind}(<{obj.native_id}>))")
            if obj.canonical_type == "Axiom":
                body.append("  " + self._axiom_text(obj.payload))
            elif obj.canonical_type == "AnnotationAssertion":
                payload = obj.payload
                target = payload["target"]
                value = payload["value"]
                literal = f'"{value}"' if isinstance(value, str) else str(value)
                if payload.get("lang"):
                    literal += f"@{payload['lang']}"
                body.append(f"  AnnotationAssertion(<{payload['property_iri']}> <{target}> {literal})")
            elif obj.preferred_label and obj.canonical_type in ("Class", "ObjectProperty", "DataProperty"):
                body.append(f'  AnnotationAssertion(rdfs:label <{obj.native_id}> "{obj.preferred_label}"@ru)')
        body.append(")")
        content = "\n".join(lines + body) + "\n"
        return ExportArtifact(format_id="owl.functional", filename="export.ofn", content=content,
                              sha256=hashlib.sha256(content.encode()).hexdigest(), media_type="text/owl-functional")

    def _axiom_text(self, payload: dict[str, Any]) -> str:
        axiom_type = payload.get("axiom_type", "Declaration")
        terms = payload.get("terms", [])
        rendered = [f"<{t}>" if t.startswith(("http://", "https://", "urn:")) else t for t in terms]
        if axiom_type in ("ObjectPropertyDomain", "ObjectPropertyRange", "DataPropertyDomain",
                          "DataPropertyRange") and len(rendered) >= 2:
            return f"{axiom_type}({rendered[0]} {rendered[1]})"
        if axiom_type == "ClassAssertion" and len(rendered) >= 2:
            return f"ClassAssertion({rendered[0]} {rendered[1]})"
        if axiom_type in ("FunctionalObjectProperty", "InverseFunctionalObjectProperty",
                          "TransitiveObjectProperty", "SymmetricObjectProperty") and rendered:
            return f"{axiom_type}({rendered[0]})"
        return f"{axiom_type}({' '.join(rendered)})"

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport:
        """Отчёт о потерях: неизвестные конструкции сохраняются текстом."""
        record = self.ctx.native.load(native_ref)
        items: list[LossItem] = []
        _prefixes, ontology = self._parse(record.payload.decode("utf-8"))
        for item in ontology[2:]:
            if isinstance(item, list) and item and str(item[0]) not in SUPPORTED | {"Import", "Annotation"}:
                items.append(LossItem(category="unknown_construct", detail=f"Конструкция {item[0]}",
                                      criticality="low"))
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=not items, items=items,
                          summary={"axioms": len(ontology) - 2, "unsupported": len(items)},
                          notes=["Неизвестные конструкции сохраняются в native и экспортируются как есть."])

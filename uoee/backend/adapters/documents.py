"""Адаптеры документных моделей: DTDL v3, JSON Schema 2020-12, профиль uoee.custom."""
from __future__ import annotations

import hashlib
import json
from typing import Any, Iterator

from backend.adapters.base import AdapterSpec, BaseAdapter, local_name, namespace_of, native_payload_ref_for
from backend.core.errors import err
from backend.ir.builder import RawEdge, RawObject
from backend.ir.models import (
    payload_behavioral,
    payload_class,
    payload_property,
    payload_statement,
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


class JsonDocumentAdapter(BaseAdapter):
    """База для JSON-документов: загрузка, сохранение, экспорт, утверждения."""

    format_id = "json.document"
    profile = "uoee.custom"
    kind = "information_model"
    entity_keys: tuple[str, ...] = ()

    def load(self, src: SourceRef) -> dict[str, Any]:
        """Разбирает JSON с понятной ошибкой синтаксиса."""
        text = self.text(src)
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise err("UOEE-E1002", line=exc.lineno, detail=exc.msg) from exc
        if not isinstance(data, dict):
            raise err("UOEE-E1002", line=1, detail="корневой элемент должен быть объектом")
        return data

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет формат по содержимому (переопределяется наследником)."""
        data = self.load(src)
        if self.matches(data, src.filename):
            return DetectResult(format_id=self.format_id, format_version=None, confidence=0.9,
                                model_kind=self.kind, evidence=[f"структура {self.format_id}"])
        raise err("UOEE-E1001", format_id=src.filename)

    def matches(self, data: dict[str, Any], filename: str) -> bool:
        """Проверяет сигнатуру формата (переопределяется)."""
        return False

    def inspect_source(self, src: SourceRef) -> InspectResult:
        """Осмотр JSON-документа."""
        data = self.load(src)
        entities = list(self.entity_keys_present(data))
        return InspectResult(files=1, namespaces=[self.profile], estimated_elements=len(entities),
                             dependencies=self._dependencies(data), warnings=[])

    def entity_keys_present(self, data: dict[str, Any]) -> Iterator[str]:
        """Ключи сущностей документа (для осмотра)."""
        for key, value in data.items():
            if isinstance(value, (dict, list)):
                yield key

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные JSON-документа."""
        data = self.load(src)
        return {"format_id": self.format_id, "keys": sorted(data)[:50], "sha256": src.sha256}

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult:
        """Сохраняет канонический JSON без потерь."""
        data = self.load(src)
        native_ref = f"{self.spec.id}-{src.sha256[:16]}"
        payload = json.dumps(data, ensure_ascii=False, sort_keys=True, indent=1).encode("utf-8")
        unknown = self.unknown_constructs(data)
        self.ctx.native.save(native_ref, adapter_id=self.id, format_id=self.format_id, media="application/json",
                             meta={"sha256": src.sha256, "profile": self.profile}, payload=payload)
        for item in unknown:
            self.add_diagnostic("UOEE-E1006", "warning",
                                f"Конструкция {item.construct_name} сохранена в native_payload.",
                                help_id="help.formats.unknown")
        entities = list(self.entity_keys_present(data))
        return ParseResult(native_model_ref=native_ref, elements_count=len(entities),
                           statements_count=len(entities), unknown_constructs=unknown)

    def unknown_constructs(self, data: dict[str, Any]) -> list[UnknownConstruct]:
        """Неизвестные конструкции (переопределяется наследником)."""
        return []

    def _document(self, native_ref: str) -> dict[str, Any]:
        record = self.ctx.native.load(native_ref)
        return json.loads(record.payload.decode("utf-8"))

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Проверка JSON-модели: разбор и обязательные поля."""
        try:
            data = self._document(native_ref)
        except Exception as exc:  # noqa: BLE001
            return ValidationRunModel(engine="json", profile=self.profile, status="invalid",
                                      findings=[Diagnostic(code="UOEE-E1002", severity="error",
                                                           message_ru=f"Разбор не удался: {exc}")])
        findings: list[Diagnostic] = []
        if not data:
            findings.append(Diagnostic(code="UOEE-E1004", severity="warning",
                                       message_ru="Документ пуст."))
        return ValidationRunModel(engine="json", profile=self.profile,
                                  status="warning" if findings else "valid", findings=findings,
                                  covered_constructs=[self.format_id], not_covered=[])

    def _dependencies(self, data: dict[str, Any]) -> list[str]:
        return []

    def extract_dependencies(self, native_ref: str) -> list[DependencyDecl]:
        """Внешние зависимости документа."""
        data = self._document(native_ref)
        return sorted((DependencyDecl(target_iri=d) for d in self._dependencies(data)),
                      key=lambda d: d.target_iri)

    def iter_statements(self, native_ref: str) -> Iterator[Statement]:
        """Утверждения как JSON-pointer пары."""
        data = self._document(native_ref)
        for pointer, value in self._walk(data):
            yield Statement(s=pointer, p=f"{self.format_id}:value", o=json.dumps(value, ensure_ascii=False),
                            o_kind="literal", graph=self.format_id)

    def _walk(self, node: Any, prefix: str = "") -> Iterator[tuple[str, Any]]:
        if isinstance(node, dict):
            for key, value in sorted(node.items()):
                yield from self._walk(value, f"{prefix}/{key}")
        elif isinstance(node, list):
            for index, value in enumerate(node):
                yield from self._walk(value, f"{prefix}/{index}")
        else:
            yield prefix, node

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция документа (переопределяется наследником)."""
        raise err("UOEE-E1001", format_id=self.format_id)

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт JSON из IR: объекты и их payload."""
        doc = self.ir_document(ir_revision)
        payload: dict[str, Any] = {"$uoee_export": {"format": self.format_id, "revision": doc.revision_id},
                                   "elements": []}
        for obj in sorted(doc.objects, key=lambda o: (o.canonical_type, o.native_id)):
            if obj.canonical_type in ("Statement", "Namespace"):
                continue
            payload["elements"].append({
                "id": obj.native_id,
                "type": obj.canonical_type,
                "native_type": obj.native_type,
                "label": obj.preferred_label,
                "payload": obj.payload,
            })
        content = json.dumps(payload, ensure_ascii=False, indent=1, sort_keys=True)
        return ExportArtifact(format_id=self.format_id, filename=f"export.{self.format_id}.json",
                              content=content, sha256=hashlib.sha256(content.encode()).hexdigest(),
                              media_type="application/json")

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport:
        """Отчёт о потерях: native_payload сохраняется целиком."""
        record = self.ctx.native.load(native_ref)
        data = json.loads(record.payload.decode("utf-8"))
        unknown = self.unknown_constructs(data)
        items = [LossItem(category="unknown_construct", detail=u.construct_name, criticality="low") for u in unknown]
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=not items, items=items,
                          summary={"keys": len(data), "unknown": len(items)},
                          notes=["native_payload сохранён без потерь (канонический JSON)."])


class DtdlAdapter(JsonDocumentAdapter):
    """DTDL v3: Interface, Property, Telemetry, Command, Component, Relationship, Enum, Object, Map."""

    format_id = "dtdl.v3"
    profile = "dtdl.v3"
    kind = "information_model"
    spec = AdapterSpec(
        id="dtdl", version="1.0.0", formats=["dtdl.v3"], standard_versions=["DTDL v3"],
        supported=["Interface", "Property", "Telemetry", "Command", "Component", "Relationship", "Enum",
                   "Object", "Map", "extends", "schemas"],
        partial=["SemanticType", "Unit"], unsupported=["DTDL v2 differences"],
        completeness=0.95, reverse_export="partial", reasoning_profile=None,
    )

    def matches(self, data: dict[str, Any], filename: str) -> bool:
        if "@context" in data and "dtdl" in str(data.get("@context", "")):
            return True
        if isinstance(data.get("interfaces"), list):
            return True
        return filename.lower().endswith(".json") and data.get("@type") == "Interface"

    def _interfaces(self, data: dict[str, Any]) -> list[dict[str, Any]]:
        if isinstance(data.get("interfaces"), list):
            return [item for item in data["interfaces"] if isinstance(item, dict)]
        if data.get("@type") == "Interface" or "@id" in data:
            return [data]
        return []

    def entity_keys_present(self, data: dict[str, Any]) -> Iterator[str]:
        for interface in self._interfaces(data):
            yield str(interface.get("@id", ""))
            for content in interface.get("contents", []) or []:
                if isinstance(content, dict):
                    yield f"{interface.get('@id', '')}#{content.get('name', '')}"

    def _dependencies(self, data: dict[str, Any]) -> list[str]:
        deps: set[str] = set()
        for interface in self._interfaces(data):
            for parent in interface.get("extends", []) or []:
                deps.add(str(parent))
            for content in interface.get("contents", []) or []:
                if isinstance(content, dict) and content.get("@type") in ("Component", "Relationship"):
                    target = content.get("schema") or content.get("target")
                    if isinstance(target, str) and target.startswith("dtmi:"):
                        deps.add(target)
        return sorted(deps)

    def unknown_constructs(self, data: dict[str, Any]) -> list[UnknownConstruct]:
        known = {"Property", "Telemetry", "Command", "Component", "Relationship"}
        unknown: list[UnknownConstruct] = []
        for interface in self._interfaces(data):
            for content in interface.get("contents", []) or []:
                if isinstance(content, dict) and content.get("@type") not in known:
                    unknown.append(UnknownConstruct(construct=str(content.get("@type")),
                                                    native_id=str(content.get("name", ""))))
        return unknown

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Проверка структуры DTDL: @id, @type, contents."""
        data = self._document(native_ref)
        findings: list[Diagnostic] = []
        interfaces = self._interfaces(data)
        if not interfaces:
            findings.append(Diagnostic(code="UOEE-E1002", severity="error",
                                       message_ru="Не найден ни один Interface."))
        for interface in interfaces:
            if not str(interface.get("@id", "")).startswith("dtmi:"):
                findings.append(Diagnostic(code="UOEE-E3001", severity="warning",
                                           message_ru="Идентификатор интерфейса должен начинаться с dtmi:."))
        return ValidationRunModel(engine="uoee-dtdl", profile="dtdl.v3",
                                  status="invalid" if any(f.severity == "error" for f in findings) else
                                  ("warning" if findings else "valid"),
                                  findings=findings, covered_constructs=["Interface", "Property", "Telemetry",
                                                                          "Command", "Component", "Relationship"],
                                  not_covered=["DTDL v2"])

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция DTDL: интерфейсы → классы, contents → свойства/функции/концепты."""
        data = self._document(native_ref)
        for interface in self._interfaces(data):
            iri = str(interface.get("@id", ""))
            if not iri:
                continue
            yield RawObject(
                canonical_type="Class", native_id=iri, native_type="Interface",
                payload={"iri": iri, "displayName": interface.get("displayName"),
                         "comment": interface.get("comment"),
                         "contents_count": len(interface.get("contents", []) or []),
                         "native": {key: value for key, value in interface.items()
                                    if key != "contents"}},
                namespace_iri=namespace_of(iri), preferred_label=str(interface.get("displayName") or local_name(iri)),
                description=interface.get("comment"), signature=[iri],
                deps_hard=[str(p) for p in interface.get("extends", []) or []],
                native_payload_ref=native_payload_ref_for(iri),
                native_locator=f"interface:{iri}",
            )
            for parent in interface.get("extends", []) or []:
                yield RawEdge(kind="hierarchy", src=iri, dst=str(parent), native_predicate="extends",
                              interpretation="расширение интерфейса")
            for content in interface.get("contents", []) or []:
                if not isinstance(content, dict):
                    continue
                yield from self._content(iri, content)

    def _content(self, interface_iri: str, content: dict[str, Any]) -> Iterator[RawObject | RawEdge]:
        name = str(content.get("name", ""))
        iri = f"{interface_iri}#{name}"
        kind = str(content.get("@type", ""))
        schema = content.get("schema")
        if kind in ("Property", "Telemetry"):
            range_type = schema if isinstance(schema, str) else str((schema or {}).get("@type", ""))
            yield RawObject(
                canonical_type="DataProperty", native_id=iri, native_type=kind,
                payload={"iri": iri, "kind": "data", "range": [range_type] if range_type else [],
                         "telemetry": kind == "Telemetry", "schema": schema,
                         "writable": content.get("writable"), "unit": content.get("unit"),
                         "native": content},
                namespace_iri=namespace_of(iri),
                preferred_label=str(content.get("displayName") or name),
                description=content.get("comment"), signature=[iri],
                deps_hard=[range_type] if range_type.startswith("dtmi:") else [],
                native_payload_ref=native_payload_ref_for(iri),
                native_locator=f"{kind.lower()}:{iri}",
            )
            if isinstance(schema, dict) and schema.get("@type") == "Enum":
                enum_iri = f"{iri}::enum"
                yield RawObject(
                    canonical_type="Class", native_id=enum_iri, native_type="Enum",
                    payload={"iri": enum_iri, "enum_values": schema.get("enumValues", []),
                             "valueSchema": schema.get("valueSchema")},
                    namespace_iri=namespace_of(enum_iri), preferred_label=f"{name} (Enum)",
                    signature=[enum_iri], native_locator=f"enum:{enum_iri}",
                )
                yield RawEdge(kind="logical_assertion", src=iri, dst=enum_iri, native_predicate="schema",
                              interpretation="тип перечисления")
            elif isinstance(schema, dict) and schema.get("@type") in ("Object", "Map"):
                yield RawObject(
                    canonical_type="Concept", native_id=f"{iri}::schema", native_type=str(schema.get("@type")),
                    payload={"iri": f"{iri}::schema", "fields": schema.get("fields"),
                             "mapKey": schema.get("mapKey"), "mapValue": schema.get("mapValue")},
                    namespace_iri=namespace_of(iri), preferred_label=f"{name} (схема)",
                    signature=[iri], native_locator=f"schema:{iri}",
                )
        elif kind == "Command":
            yield RawObject(
                canonical_type="Function", native_id=iri, native_type="Command",
                payload=payload_behavioral("function",
                                           inputs=[str(content.get("request"))] if content.get("request") else [],
                                           outputs=[str(content.get("response"))] if content.get("response") else [],
                                           binding={"request": content.get("request"),
                                                    "response": content.get("response")}) | {"native": content},
                namespace_iri=namespace_of(iri),
                preferred_label=str(content.get("displayName") or name),
                description=content.get("comment"), signature=[iri],
                native_payload_ref=native_payload_ref_for(iri),
                native_locator=f"command:{iri}",
            )
        elif kind == "Component":
            target = schema if isinstance(schema, str) else ""
            yield RawObject(
                canonical_type="Concept", native_id=iri, native_type="Component",
                payload={"iri": iri, "component_schema": target, "schema": schema, "native": content},
                namespace_iri=namespace_of(iri),
                preferred_label=str(content.get("displayName") or name),
                signature=[iri], deps_hard=[target] if target.startswith("dtmi:") else [],
                native_payload_ref=native_payload_ref_for(iri),
                native_locator=f"component:{iri}",
            )
            if target.startswith("dtmi:"):
                yield RawEdge(kind="dependency", src=iri, dst=target, native_predicate="schema",
                              interpretation="схема компонента")
        elif kind == "Relationship":
            target = str(content.get("target", ""))
            yield RawObject(
                canonical_type="ObjectProperty", native_id=iri, native_type="Relationship",
                payload={"iri": iri, "kind": "object", "range": [target] if target else [],
                         "minMultiplicity": content.get("minMultiplicity"),
                         "maxMultiplicity": content.get("maxMultiplicity"), "native": content},
                namespace_iri=namespace_of(iri),
                preferred_label=str(content.get("displayName") or name),
                signature=[iri], deps_hard=[target] if target else [],
                native_payload_ref=native_payload_ref_for(iri),
                native_locator=f"relationship:{iri}",
            )
            if target:
                yield RawEdge(kind="semantic_relation", src=iri, dst=target, native_predicate="target",
                              interpretation="цель отношения")

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Обратный экспорт в DTDL v3: интерфейсы, contents, extends, схемы Enum/Object/Map."""
        doc = self.ir_document(ir_revision)
        by_native = {obj.native_id: obj for obj in doc.objects}
        edges = {(edge.src_uid, edge.dst_uid): edge for edge in doc.edges}
        uid_of = {obj.native_id: obj.internal_uid for obj in doc.objects}
        interfaces: list[dict[str, Any]] = []
        for obj in sorted(doc.objects, key=lambda item: item.native_id):
            if obj.canonical_type != "Class" or obj.native_type != "Interface":
                continue
            iri = obj.native_id
            interface: dict[str, Any] = {"@context": "dtmi:dtdl:context;3", "@id": iri, "@type": "Interface"}
            if obj.preferred_label:
                interface["displayName"] = obj.preferred_label
            if obj.description:
                interface["comment"] = obj.description
            parents = [parent for parent in obj.deps_hard
                       if (uid_of.get(iri), uid_of.get(parent)) in edges]
            if parents:
                interface["extends"] = parents
            contents: list[dict[str, Any]] = []
            for child in sorted(doc.objects, key=lambda item: item.native_id):
                if not child.native_id.startswith(iri + "#") or "::" in child.native_id:
                    continue
                name = child.native_id.split("#", 1)[1]
                content = self._content_json(child, name, by_native)
                if content:
                    contents.append(content)
            interface["contents"] = contents
            interfaces.append(interface)
        if not interfaces:
            document: Any = {"@context": "dtmi:dtdl:context;3", "interfaces": []}
        elif len(interfaces) == 1:
            document = interfaces[0]
        else:
            document = {"@context": "dtmi:dtdl:context;3", "interfaces": interfaces}
        content = json.dumps(document, ensure_ascii=False, indent=1, sort_keys=False)
        return ExportArtifact(format_id="dtdl.v3", filename="export.dtdl.json", content=content,
                              sha256=hashlib.sha256(content.encode()).hexdigest(),
                              media_type="application/json")

    def _content_json(self, child: Any, name: str, by_native: dict[str, Any]) -> dict[str, Any] | None:
        """Один элемент contents: Property/Telemetry/Command/Component/Relationship."""
        kind = child.native_type
        payload = child.payload or {}
        if kind in ("Property", "Telemetry"):
            item: dict[str, Any] = {"@type": kind, "name": name}
            schema = payload.get("schema")
            enum = by_native.get(child.native_id + "::enum")
            struct = by_native.get(child.native_id + "::schema")
            if isinstance(schema, dict):
                item["schema"] = schema
            elif enum is not None:
                enum_payload = enum.payload or {}
                item["schema"] = {"@type": "Enum", "valueSchema": enum_payload.get("valueSchema", "string"),
                                  "enumValues": enum_payload.get("enum_values", [])}
            elif struct is not None:
                struct_payload = struct.payload or {}
                if struct.native_type == "Map":
                    item["schema"] = {"@type": "Map", "mapKey": struct_payload.get("mapKey"),
                                      "mapValue": struct_payload.get("mapValue")}
                else:
                    item["schema"] = {"@type": "Object", "fields": struct_payload.get("fields", [])}
            else:
                item["schema"] = (payload.get("range") or ["string"])[0] or "string"
            if child.preferred_label and child.preferred_label != name:
                item["displayName"] = child.preferred_label
            if child.description:
                item["comment"] = child.description
            if payload.get("unit"):
                item["unit"] = payload["unit"]
            if kind == "Property" and payload.get("writable") is not None:
                item["writable"] = payload["writable"]
            return item
        if kind == "Command":
            item = {"@type": "Command", "name": name}
            binding = payload.get("binding") or {}
            if binding.get("request"):
                item["request"] = binding["request"]
            if binding.get("response"):
                item["response"] = binding["response"]
            if child.preferred_label and child.preferred_label != name:
                item["displayName"] = child.preferred_label
            if child.description:
                item["comment"] = child.description
            return item
        if kind == "Component":
            target = payload.get("component_schema") or ""
            item = {"@type": "Component", "name": name}
            if target:
                item["schema"] = target
            if child.preferred_label and child.preferred_label != name:
                item["displayName"] = child.preferred_label
            return item
        if kind == "Relationship":
            item = {"@type": "Relationship", "name": name}
            targets = payload.get("range") or []
            if targets:
                item["target"] = targets[0]
            for key in ("minMultiplicity", "maxMultiplicity"):
                if payload.get(key) is not None:
                    item[key] = payload[key]
            if child.preferred_label and child.preferred_label != name:
                item["displayName"] = child.preferred_label
            return item
        return None


class JsonSchemaAdapter(JsonDocumentAdapter):
    """JSON Schema 2020-12: $defs, $ref, allOf/oneOf/anyOf, patternProperties, dependentSchemas."""

    format_id = "jsonschema.2020-12"
    profile = "jsonschema.2020-12"
    kind = "schema"
    spec = AdapterSpec(
        id="jsonschema", version="1.0.0", formats=["jsonschema.2020-12"],
        standard_versions=["JSON Schema 2020-12"],
        supported=["type", "properties", "required", "$defs", "$ref", "allOf", "oneOf", "anyOf",
                   "patternProperties", "dependentSchemas", "enum", "items"],
        partial=["unevaluatedProperties", "if/then/else"], unsupported=["custom vocabularies"],
        completeness=0.95, reverse_export="partial", reasoning_profile=None,
    )

    def matches(self, data: dict[str, Any], filename: str) -> bool:
        schema_uri = str(data.get("$schema", ""))
        if "json-schema" in schema_uri:
            return True
        structural = any(key in data for key in ("$defs", "properties", "definitions"))
        return structural and "dtdl" not in str(data.get("@context", ""))

    def _defs(self, data: dict[str, Any]) -> dict[str, Any]:
        return {**(data.get("$defs") or {}), **(data.get("definitions") or {})}

    def entity_keys_present(self, data: dict[str, Any]) -> Iterator[str]:
        yield str(data.get("$id", "urn:uoee:jsonschema"))
        for name in sorted(self._defs(data)):
            yield f"#/$defs/{name}"
        for name in sorted((data.get("properties") or {})):
            yield f"#/properties/{name}"

    def _dependencies(self, data: dict[str, Any]) -> list[str]:
        refs: set[str] = set()

        def walk(node: Any) -> None:
            if isinstance(node, dict):
                for key, value in node.items():
                    if key == "$ref" and isinstance(value, str):
                        refs.add(value)
                    else:
                        walk(value)
            elif isinstance(node, list):
                for item in node:
                    walk(item)

        walk(data)
        return sorted(refs)

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Реальная проверка схемы через jsonschema.check_schema."""
        from jsonschema import Draft202012Validator
        from jsonschema.exceptions import SchemaError

        data = self._document(native_ref)
        try:
            Draft202012Validator.check_schema(data)
        except SchemaError as exc:
            return ValidationRunModel(engine="jsonschema", profile="jsonschema.2020-12", status="invalid",
                                      findings=[Diagnostic(code="UOEE-E1002", severity="error",
                                                           message_ru=f"Схема невалидна: {exc.message}")])
        return ValidationRunModel(engine="jsonschema", profile="jsonschema.2020-12", status="valid",
                                  findings=[], covered_constructs=["JSON Schema 2020-12"], not_covered=[])

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция схемы: $defs → классы, свойства → свойства, required → ограничения."""
        data = self._document(native_ref)
        root = str(data.get("$id", "urn:uoee:jsonschema"))
        yield RawObject(
            canonical_type="Class", native_id=root, native_type="jsonschema:root",
            payload={"iri": root, "title": data.get("title"), "type": data.get("type"),
                     "allOf": data.get("allOf"), "oneOf": data.get("oneOf"), "anyOf": data.get("anyOf"),
                     "patternProperties": data.get("patternProperties"),
                     "dependentSchemas": data.get("dependentSchemas")},
            namespace_iri=namespace_of(root), preferred_label=str(data.get("title") or "Корневая схема"),
            description=data.get("description"), signature=[root], native_locator="#",
        )
        defs = self._defs(data)
        for name in sorted(defs):
            node = defs[name]
            iri = f"{root}#/$defs/{name}"
            yield RawObject(
                canonical_type="Class", native_id=iri, native_type="jsonschema:definition",
                payload={"iri": iri, "title": node.get("title") if isinstance(node, dict) else None,
                         "type": node.get("type") if isinstance(node, dict) else None,
                         "schema": node},
                namespace_iri=namespace_of(root), preferred_label=name,
                description=node.get("description") if isinstance(node, dict) else None,
                signature=[iri], native_locator=f"#/$defs/{name}",
            )
        for owner_iri, node in [(root, data), *[(f"{root}#/$defs/{n}", defs[n]) for n in sorted(defs)]]:
            if not isinstance(node, dict):
                continue
            for prop_name, prop in sorted((node.get("properties") or {}).items()):
                if not isinstance(prop, dict):
                    continue
                prop_iri = f"{owner_iri}/properties/{prop_name}"
                yield RawObject(
                    canonical_type="DataProperty", native_id=prop_iri, native_type="jsonschema:property",
                    payload={"iri": prop_iri, "kind": "data", "range": [str(prop.get("type", ""))],
                             "ref": prop.get("$ref"), "format": prop.get("format")},
                    namespace_iri=namespace_of(owner_iri), preferred_label=prop_name,
                    description=prop.get("description"), signature=[owner_iri, prop_iri],
                    deps_hard=[prop["$ref"]] if isinstance(prop.get("$ref"), str) else [],
                    native_locator=f"{owner_iri}#/properties/{prop_name}",
                )
                yield RawEdge(kind="logical_assertion", src=owner_iri, dst=prop_iri,
                              native_predicate="properties", interpretation="свойство схемы")
            required = node.get("required") or []
            if required:
                constraint_iri = f"{owner_iri}/required"
                yield RawObject(
                    canonical_type="Constraint", native_id=constraint_iri, native_type="jsonschema:required",
                    payload={"iri": constraint_iri, "required": list(required), "closed_world": True},
                    namespace_iri=namespace_of(owner_iri), preferred_label=f"Обязательные поля ({len(required)})",
                    signature=[owner_iri], deps_hard=[owner_iri],
                    native_locator=f"{owner_iri}#/required",
                )
                yield RawEdge(kind="constraint", src=owner_iri, dst=constraint_iri,
                              native_predicate="required", interpretation="ограничение схемы")

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт обратно в JSON Schema (defs + properties)."""
        doc = self.ir_document(ir_revision)
        schema: dict[str, Any] = {"$schema": "https://json-schema.org/draft/2020-12/schema",
                                  "$id": "urn:uoee:export", "type": "object", "$defs": {}, "properties": {}}
        for obj in doc.objects:
            if obj.canonical_type == "Class" and obj.native_type == "jsonschema:definition":
                schema["$defs"][obj.preferred_label or local_name(obj.native_id)] = obj.payload.get("schema", {})
            elif obj.canonical_type == "DataProperty":
                target = schema["properties"] if "/$defs/" not in obj.native_id else None
                if target is not None:
                    target[obj.preferred_label or local_name(obj.native_id)] = {
                        "type": (obj.payload.get("range") or ["string"])[0] or "string"}
        if not schema["$defs"] and doc.objects:
            classes = [obj for obj in doc.objects if obj.canonical_type == "Class"]
            properties = [obj for obj in doc.objects if obj.canonical_type == "DataProperty"]
            for obj in classes:
                name = obj.preferred_label or local_name(obj.native_id)
                schema["$defs"][name] = {
                    "type": "object",
                    "title": name,
                    "description": obj.description or "",
                    "properties": {item.preferred_label or local_name(item.native_id): {
                        "type": (item.payload.get("range") or ["string"])[0] or "string"}
                        for item in properties},
                }
        content = json.dumps(schema, ensure_ascii=False, indent=1, sort_keys=True)
        return ExportArtifact(format_id=self.format_id, filename="export.schema.json", content=content,
                              sha256=hashlib.sha256(content.encode()).hexdigest(), media_type="application/schema+json")


class CustomProfileAdapter(JsonDocumentAdapter):
    """Профиль uoee.custom: порождает все 6 поведенческих типов IR."""

    format_id = "uoee.custom"
    profile = "uoee.custom"
    kind = "information_model"
    spec = AdapterSpec(
        id="custom", version="1.0.0", formats=["uoee.custom"], standard_versions=["uoee.custom/1"],
        supported=["Class", "Concept", "Event", "Process", "State", "Function", "Action", "DataBinding",
                   "Relation"],
        partial=[], unsupported=[], completeness=1.0, reverse_export="full", reasoning_profile=None,
    )

    BEHAVIORAL = {"Event": "event", "Process": "process", "State": "state", "Function": "function",
                  "Action": "action", "DataBinding": "data_binding"}

    def matches(self, data: dict[str, Any], filename: str) -> bool:
        return data.get("profile") == "uoee.custom" or (
            isinstance(data.get("elements"), list)
            and any(isinstance(e, dict) and e.get("type") in self.BEHAVIORAL for e in data["elements"])
        )

    def entity_keys_present(self, data: dict[str, Any]) -> Iterator[str]:
        for element in data.get("elements", []) or []:
            if isinstance(element, dict) and element.get("id"):
                yield str(element["id"])

    def _dependencies(self, data: dict[str, Any]) -> list[str]:
        deps: set[str] = set()
        for element in data.get("elements", []) or []:
            if isinstance(element, dict):
                deps.update(str(x) for x in element.get("depends_on", []) or [])
        return sorted(deps)

    def unknown_constructs(self, data: dict[str, Any]) -> list[UnknownConstruct]:
        allowed = {"Class", "Concept", *self.BEHAVIORAL}
        return [
            UnknownConstruct(construct=str(element.get("type")), native_id=str(element.get("id", "")))
            for element in data.get("elements", []) or []
            if isinstance(element, dict) and element.get("type") not in allowed
        ]

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция пользовательского профиля: элементы и отношения."""
        data = self._document(native_ref)
        namespace = str(data.get("namespace", "urn:uoee:custom"))
        for element in data.get("elements", []) or []:
            if not isinstance(element, dict) or not element.get("id"):
                continue
            iri = str(element["id"])
            kind = str(element.get("type", "Concept"))
            common = {
                "namespace_iri": namespace,
                "preferred_label": str(element.get("label") or local_name(iri)),
                "description": element.get("description"),
                "signature": [iri, *(str(x) for x in element.get("depends_on", []) or [])],
                "deps_hard": [str(x) for x in element.get("depends_on", []) or []],
                "native_payload_ref": native_payload_ref_for(iri),
                "native_locator": f"element:{iri}",
            }
            if kind in self.BEHAVIORAL:
                yield RawObject(canonical_type=kind, native_id=iri, native_type=f"uoee.custom:{kind}",
                                payload=payload_behavioral(
                                    self.BEHAVIORAL[kind],
                                    inputs=[str(x) for x in element.get("inputs", []) or []],
                                    outputs=[str(x) for x in element.get("outputs", []) or []],
                                    trigger=element.get("trigger"),
                                    binding=element.get("binding"),
                                ), **common)
            elif kind == "Class":
                yield RawObject(canonical_type="Class", native_id=iri, native_type="uoee.custom:Class",
                                payload=payload_class(iri), **common)
            else:
                yield RawObject(canonical_type="Concept", native_id=iri, native_type=f"uoee.custom:{kind}",
                                payload={"iri": iri, "attributes": element.get("attributes", {})}, **common)
        for relation in data.get("relations", []) or []:
            if isinstance(relation, dict) and relation.get("src") and relation.get("dst"):
                yield RawEdge(kind=str(relation.get("kind", "semantic_relation")), src=str(relation["src"]),
                              dst=str(relation["dst"]), native_predicate=str(relation.get("predicate", "rel")),
                              interpretation=str(relation.get("label", "отношение")))

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт обратно в профиль uoee.custom."""
        doc = self.ir_document(ir_revision)
        reverse = {value: key for key, value in self.BEHAVIORAL.items()}
        elements: list[dict[str, Any]] = []
        for obj in sorted(doc.objects, key=lambda o: o.native_id):
            if obj.canonical_type in ("Statement", "Namespace", "AnnotationAssertion"):
                continue
            element: dict[str, Any] = {"id": obj.native_id,
                                       "type": reverse.get(obj.payload.get("behavior_kind"), obj.canonical_type),
                                       "label": obj.preferred_label}
            if obj.canonical_type in self.BEHAVIORAL:
                element["inputs"] = obj.payload.get("inputs", [])
                element["outputs"] = obj.payload.get("outputs", [])
                if obj.payload.get("trigger"):
                    element["trigger"] = obj.payload["trigger"]
            elements.append(element)
        content = json.dumps({"profile": "uoee.custom", "elements": elements}, ensure_ascii=False, indent=1)
        return ExportArtifact(format_id=self.format_id, filename="export.custom.json", content=content,
                              sha256=hashlib.sha256(content.encode()).hexdigest(), media_type="application/json")

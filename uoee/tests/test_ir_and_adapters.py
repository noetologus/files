"""IR и адаптеры: 32 типа, 10 адаптеров, round-trip (Tests A, B, C)."""
from __future__ import annotations

import json

import pytest
from rdflib import Graph
from rdflib.compare import isomorphic

from backend.adapters.base import AdapterContext
from backend.ports.adapter import ParseOptions, SourceRef
from backend.adapters.registry import AdapterRegistry
from backend.archive.store import ObjectStore
from backend.db.session import session_scope
from backend.ir.models import CANONICAL_TYPES, IRDocument, make_object, payload_class
from backend.native.store import NativeStore
from tests.conftest import OFN, TTL

ADAPTER_IDS = {"rdf", "owl-functional", "dtdl", "jsonschema", "csv", "xlsx", "zip", "integract",
               "cim", "custom"}


@pytest.fixture()
def context(session) -> AdapterContext:
    """Контекст с временными хранилищами L0/L1 и загрузчиком IR (та же сессия)."""
    from backend.services.revisions import RevisionStore

    store = RevisionStore(session)
    return AdapterContext(archive=ObjectStore(), native=NativeStore(), ir_loader=store.load)


@pytest.fixture()
def parse_options() -> ParseOptions:
    """Опции парсинга по умолчанию."""
    return ParseOptions()


@pytest.fixture()
def registry(context: AdapterContext) -> AdapterRegistry:
    """Реестр адаптеров поверх контекста."""
    return AdapterRegistry(context)


def source_of(context: AdapterContext, data: bytes, filename: str) -> SourceRef:
    """Кладёт байты в архив L0 и возвращает SourceRef."""
    import hashlib

    sha256, size = context.archive.put_bytes(data)
    return SourceRef(uri=f"mem://{filename}", filename=filename, size=size, sha256=sha256)


def test_ir_has_32_types() -> None:
    """Test A: ровно 32 канонических типа."""
    assert len(CANONICAL_TYPES) == 32
    assert len(set(CANONICAL_TYPES)) == 32
    assert {"Class", "Individual", "Concept", "Relation", "Axiom", "Statement", "Constraint",
            "Rule", "Function", "Event", "Process", "State", "Action", "DataBinding"} <= set(CANONICAL_TYPES)


def test_registry_has_ten_adapters(registry: AdapterRegistry) -> None:
    """Test C: реестр содержит 10 адаптеров с capability-отчётами."""
    assert {adapter.id for adapter in registry.adapters()} == ADAPTER_IDS
    for adapter in registry.adapters():
        report = adapter.capability_report()
        assert report.formats, adapter.id
        assert report.supported_constructs, adapter.id


def test_rdf_roundtrip_isomorphic(registry: AdapterRegistry, ttl_revision) -> None:
    """Test B: экспорт Turtle изоморфен исходнику."""
    adapter = registry.by_id("rdf")
    artifact = adapter.export_native(ttl_revision.revision_id, "rdf.turtle")
    exported = Graph()
    exported.parse(data=artifact.content, format="turtle")
    original = Graph()
    original.parse(data=TTL, format="turtle")
    assert isomorphic(original, exported)
    assert artifact.sha256 == adapter.export_native(ttl_revision.revision_id, "rdf.turtle").sha256


def test_rdf_all_syntaxes(registry: AdapterRegistry, ttl_revision) -> None:
    """Test B: все шесть RDF-синтаксисов выгружаются и парсятся."""
    adapter = registry.by_id("rdf")
    for format_id in ("rdf.turtle", "rdf.ntriples", "rdf.nquads", "rdf.trig", "rdf.jsonld", "rdf.xml"):
        artifact = adapter.export_native(ttl_revision.revision_id, format_id)
        graph = Graph()
        graph.parse(data=artifact.content, format=artifact.content and {
            "rdf.turtle": "turtle", "rdf.ntriples": "nt", "rdf.nquads": "nquads", "rdf.trig": "trig",
            "rdf.jsonld": "json-ld", "rdf.xml": "xml"}[format_id])
        assert len(graph) > 0, format_id


def test_owl_functional_parse(registry: AdapterRegistry, context: AdapterContext,
                              parse_options: ParseOptions) -> None:
    """Test C: OWL Functional разбирается в классы, свойства и индивиды."""
    adapter = registry.by_id("owl-functional")
    source = source_of(context, OFN.encode("utf-8"), "eq.ofn")
    detection = adapter.detect_format(source)
    assert detection.format_id == "owl.functional"
    parsed = adapter.parse_native(source, parse_options)
    assert parsed.elements_count >= 8
    assert parsed.statements_count >= 5
    native_text = context.native.load(parsed.native_model_ref).payload.decode("utf-8")
    assert "Transformer" in native_text and "T1" in native_text


def test_owl_functional_export_roundtrip(registry: AdapterRegistry, context: AdapterContext,
                                         parse_options: ParseOptions, ofn_revision) -> None:
    """Test B: экспорт OWL Functional повторно парсится без потери классов."""
    adapter = registry.by_id("owl-functional")
    artifact = adapter.export_native(ofn_revision.revision_id, "owl.functional")
    assert "Declaration(Class(" in artifact.content
    source = source_of(context, artifact.content.encode("utf-8"), "out.ofn")
    parsed = adapter.parse_native(source, parse_options)
    assert parsed.elements_count >= 5


def test_dtdl_parse(registry: AdapterRegistry, context: AdapterContext,
                    parse_options: ParseOptions) -> None:
    """Test C: DTDL v3 — интерфейс, свойства, телеметрия, команда, перечисление."""
    data = json.dumps({
        "@context": "dtmi:dtdl:context;3", "@id": "dtmi:com:example:T;1", "@type": "Interface",
        "contents": [
            {"@type": "Property", "name": "temperature", "schema": "double"},
            {"@type": "Telemetry", "name": "humidity", "schema": "double"},
            {"@type": "Command", "name": "reset", "request": {"name": "mode", "schema": "string"}},
            {"@type": "Property", "name": "mode", "schema": {"@type": "Enum", "valueSchema": "string",
             "enumValues": [{"name": "auto", "enumValue": "auto"}]}},
        ],
    }).encode("utf-8")
    adapter = registry.by_id("dtdl")
    parsed = adapter.parse_native(source_of(context, data, "t.json"), parse_options)
    assert parsed.elements_count >= 5
    assert not parsed.unknown_constructs


def test_json_schema_parse(registry: AdapterRegistry, context: AdapterContext,
                           parse_options: ParseOptions) -> None:
    """Test C: JSON Schema 2020-12 — $defs, required, $ref, patternProperties."""
    schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema", "$id": "https://x/s.json",
        "type": "object", "required": ["id"],
        "$defs": {"A": {"type": "object", "title": "A", "properties": {"id": {"type": "string"}}}},
        "properties": {"id": {"type": "string"}, "child": {"$ref": "#/$defs/A"}},
        "patternProperties": {"^x-": {"type": "string"}},
    }
    adapter = registry.by_id("jsonschema")
    parsed = adapter.parse_native(source_of(context, json.dumps(schema).encode(), "s.json"),
                                  parse_options)
    assert parsed.elements_count >= 4
    native_text = context.native.load(parsed.native_model_ref).payload.decode("utf-8")
    assert "A" in native_text


def test_csv_and_xlsx(registry: AdapterRegistry, context: AdapterContext,
                      parse_options: ParseOptions) -> None:
    """Test C: CSV и XLSX (мультилист, кириллица, пустые ячейки)."""
    from openpyxl import Workbook

    csv_data = "код,название,родитель\nA,Оборудование,\nB,Трансформатор,A\n".encode("utf-8")
    csv_adapter = registry.by_id("csv")
    parsed_csv = csv_adapter.parse_native(source_of(context, csv_data, "t.csv"), parse_options)
    assert parsed_csv.elements_count >= 2

    workbook = Workbook()
    workbook.remove(workbook.active)
    for index in range(2):
        sheet = workbook.create_sheet(f"Лист{index}")
        sheet.append(["код", "название"])
        sheet.append([f"X{index}", f"Элемент {index}"])
    import io

    buffer = io.BytesIO()
    workbook.save(buffer)
    xlsx_adapter = registry.by_id("xlsx")
    parsed_xlsx = xlsx_adapter.parse_native(source_of(context, buffer.getvalue(), "t.xlsx"),
                                            parse_options)
    assert parsed_xlsx.elements_count >= 2
    assert parsed_xlsx.statements_count >= 4


def test_zip_limits(registry: AdapterRegistry, context: AdapterContext,
                    parse_options: ParseOptions) -> None:
    """Test J: ZIP с обходом каталогов отклоняется, лимиты соблюдаются."""
    import io
    import zipfile

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("../evil.ttl", TTL)
    adapter = registry.by_id("zip")
    with pytest.raises(Exception):
        adapter.parse_native(source_of(context, buffer.getvalue(), "p.zip"), parse_options)


def test_custom_profile_loss_report(registry: AdapterRegistry, context: AdapterContext,
                                    parse_options: ParseOptions) -> None:
    """Test C/J: неизвестный тип в uoee.custom попадает в отчёт о потерях."""
    payload = {
        "profile": "uoee.custom", "namespace": "urn:demo",
        "elements": [
            {"id": "urn:demo:A", "type": "Class", "label": "A"},
            {"id": "urn:demo:B", "type": "Weird", "label": "B"},
        ],
    }
    adapter = registry.by_id("custom")
    parsed = adapter.parse_native(source_of(context, json.dumps(payload).encode(), "c.json"),
                                  parse_options)
    assert parsed.unknown_constructs
    assert parsed.unknown_constructs[0].construct_name == "Weird"


def test_integract_bracket_matching() -> None:
    """Test C: INTEGRACT находит DATA-объект при вложенных скобках и кавычках."""
    from backend.adapters.integract.adapter import extract_data_json

    html = ('<script>const DATA = {"nodes": [{"id": "a]b", "n": 1}], '
            '"meta": {"x": [1, 2]}}; const OTHER = 1;</script>')
    extracted = json.loads(extract_data_json(html))
    assert extracted["nodes"][0]["id"] == "a]b"
    assert extracted["meta"]["x"] == [1, 2]


def test_ir_document_hash_is_stable() -> None:
    """Test A: хеш документа не зависит от порядка создания объектов."""
    first = make_object(canonical_type="Class", native_id="http://x#A", native_type="owl:Class",
                        semantic_profile="owl2.dl", payload=payload_class("http://x#A"),
                        source_model_id="m", source_revision_id="r", provenance_ref="p")
    second = make_object(canonical_type="Class", native_id="http://x#B", native_type="owl:Class",
                         semantic_profile="owl2.dl", payload=payload_class("http://x#B"),
                         source_model_id="m", source_revision_id="r", provenance_ref="p")
    left = IRDocument(revision_id="11111111-1111-1111-1111-111111111111", objects=[first, second], edges=[])
    right = IRDocument(revision_id="22222222-2222-2222-2222-222222222222", objects=[second, first], edges=[])
    assert left.content_hash == right.content_hash


def test_native_payload_preserved(registry: AdapterRegistry, ttl_revision) -> None:
    """DoD 7: native-конструкции остаются в payload и не теряются при разборе."""
    document = registry.ctx.ir_loader(ttl_revision.revision_id)
    classes = [obj for obj in document.objects if obj.canonical_type == "Class"]
    assert classes
    resources = {obj.native_id for obj in document.objects}
    assert any(iri.startswith("http://example.org/eq#") or iri.endswith("Transformer")
               for iri in resources)
    payloads = [obj.payload for obj in document.objects]
    assert any("disjoint_with" in payload or payload.get("iri") for payload in payloads)
    assert all(obj.to_dict()["native_type"] for obj in document.objects)


def test_roundtrip(registry: AdapterRegistry, ttl_revision) -> None:
    """DoD 17: экспорт в Turtle и повторный разбор дают изоморфный граф."""
    from rdflib.compare import isomorphic
    from rdflib import Graph

    artifact = registry.by_id("rdf").export_native(ttl_revision.revision_id, "rdf.turtle")
    second_graph = Graph().parse(data=artifact.content, format="turtle")
    assert len(second_graph) > 0
    assert artifact.sha256
    original = Graph().parse(data=TTL, format="turtle")
    assert isomorphic(original, second_graph)

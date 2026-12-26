#!/usr/bin/env python3
"""Канонический набор фикстур §21.1 (F-01…F-14) с детерминированными данными.

Отличие от `gen_fixtures.py`: имена файлов и состав ровно такие, как требует
§21.1, включая 5 синтаксисов одного датасета (F-03), 12 повреждённых файлов
(F-11), масштабы 1k/10k/100k (F-12) и ≥40 контрольных запросов (F-14).

Запуск: `python3 tools/gen_acceptance_fixtures.py [--scale 1m]`.
"""
from __future__ import annotations

import argparse
import io
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / "tests" / "fixtures"
EX = "http://example.org/energy#"

# F-01: RDF/XML со всеми конструкциями §8.2, imports, disjoint, restrictions, assertions.
OWL_RDFXML = """<?xml version="1.0" encoding="UTF-8"?>
<!--- UOEE F-01: полный OWL-фрагмент в RDF/XML (импорт, ограничения, утверждения) -->
<rdf:RDF xml:base="http://example.org/energy"
    xmlns="http://example.org/energy#"
    xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
    xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#"
    xmlns:owl="http://www.w3.org/2002/07/owl#"
    xmlns:xsd="http://www.w3.org/2001/XMLSchema#">
  <owl:Ontology rdf:about="http://example.org/energy">
    <rdfs:label xml:lang="ru">Энергетика</rdfs:label>
    <owl:imports rdf:resource="http://example.org/units"/>
    <owl:versionInfo>1.0</owl:versionInfo>
  </owl:Ontology>

  <owl:Class rdf:about="#Equipment">
    <rdfs:label xml:lang="ru">Оборудование</rdfs:label>
  </owl:Class>
  <owl:Class rdf:about="#Transformer">
    <rdfs:subClassOf rdf:resource="#Equipment"/>
    <rdfs:label xml:lang="ru">Трансформатор</rdfs:label>
    <rdfs:subClassOf>
      <owl:Restriction>
        <owl:onProperty rdf:resource="#hasRating"/>
        <owl:someValuesFrom rdf:resource="http://www.w3.org/2001/XMLSchema#decimal"/>
      </owl:Restriction>
    </rdfs:subClassOf>
  </owl:Class>
  <owl:Class rdf:about="#Substation">
    <rdfs:subClassOf rdf:resource="#Equipment"/>
    <rdfs:label xml:lang="ru">Подстанция</rdfs:label>
  </owl:Class>
  <owl:Class rdf:about="#Winding">
    <rdfs:subClassOf rdf:resource="#Transformer"/>
    <rdfs:label xml:lang="ru">Обмотка</rdfs:label>
  </owl:Class>
  <owl:Class rdf:about="#Line">
    <rdfs:subClassOf rdf:resource="#Equipment"/>
    <rdfs:label xml:lang="ru">Линия</rdfs:label>
  </owl:Class>

  <rdf:Description>
    <rdf:type rdf:resource="http://www.w3.org/2002/07/owl#AllDisjointClasses"/>
    <owl:members rdf:parseType="Collection">
      <rdf:Description rdf:about="#Transformer"/>
      <rdf:Description rdf:about="#Substation"/>
    </owl:members>
  </rdf:Description>

  <owl:ObjectProperty rdf:about="#partOf">
    <rdfs:domain rdf:resource="#Equipment"/>
    <rdfs:range rdf:resource="#Substation"/>
    <rdfs:label xml:lang="ru">входит в</rdfs:label>
  </owl:ObjectProperty>
  <owl:ObjectProperty rdf:about="#feeds">
    <rdfs:domain rdf:resource="#Line"/>
    <rdfs:range rdf:resource="#Substation"/>
    <owl:inverseOf rdf:resource="#fedBy"/>
    <rdf:type rdf:resource="http://www.w3.org/2002/07/owl#TransitiveProperty"/>
  </owl:ObjectProperty>
  <owl:ObjectProperty rdf:about="#fedBy"/>
  <owl:DatatypeProperty rdf:about="#hasRating">
    <rdfs:domain rdf:resource="#Transformer"/>
    <rdfs:range rdf:resource="http://www.w3.org/2001/XMLSchema#decimal"/>
  </owl:DatatypeProperty>
  <owl:AnnotationProperty rdf:about="#note"/>

  <owl:NamedIndividual rdf:about="#T1">
    <rdf:type rdf:resource="#Transformer"/>
    <hasRating rdf:datatype="http://www.w3.org/2001/XMLSchema#decimal">25.5</hasRating>
    <rdfs:label xml:lang="ru">Т-1</rdfs:label>
    <note xml:lang="ru">введён в 2019</note>
  </owl:NamedIndividual>
  <owl:NamedIndividual rdf:about="#S1">
    <rdf:type rdf:resource="#Substation"/>
    <rdfs:label xml:lang="ru">ПС-1</rdfs:label>
  </owl:NamedIndividual>
  <owl:NamedIndividual rdf:about="#T1_partOf_S1">
    <rdf:type rdf:resource="http://www.w3.org/2002/07/owl#NegativePropertyAssertion"/>
    <owl:sourceIndividual rdf:resource="#T1"/>
    <owl:assertionProperty rdf:resource="#partOf"/>
    <owl:targetIndividual rdf:resource="#S1"/>
  </owl:NamedIndividual>
</rdf:RDF>
"""

# F-02: эквивалент в Functional Syntax.
OWL_FUNCTIONAL = """Prefix(:=<http://example.org/energy#>)
Prefix(owl:=<http://www.w3.org/2002/07/owl#>)
Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)
Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
Ontology(<http://example.org/energy>
 Import(<http://example.org/units>)
 Annotation(rdfs:label "Энергетика"@ru)
 Declaration(Class(:Equipment))
 Declaration(Class(:Transformer))
 Declaration(Class(:Substation))
 Declaration(Class(:Winding))
 Declaration(Class(:Line))
 Declaration(ObjectProperty(:partOf))
 Declaration(ObjectProperty(:feeds))
 Declaration(ObjectProperty(:fedBy))
 Declaration(DataProperty(:hasRating))
 Declaration(AnnotationProperty(:note))
 Declaration(NamedIndividual(:T1))
 Declaration(NamedIndividual(:S1))
 SubClassOf(:Transformer :Equipment)
 SubClassOf(:Substation :Equipment)
 SubClassOf(:Winding :Transformer)
 SubClassOf(:Line :Equipment)
 SubClassOf(:Transformer DataSomeValuesFrom(:hasRating xsd:decimal))
 DisjointClasses(:Transformer :Substation)
 ObjectPropertyDomain(:partOf :Equipment)
 ObjectPropertyRange(:partOf :Substation)
 ObjectPropertyDomain(:feeds :Line)
 ObjectPropertyRange(:feeds :Substation)
 InverseObjectProperties(:feeds :fedBy)
 TransitiveObjectProperty(:feeds)
 DataPropertyDomain(:hasRating :Transformer)
 DataPropertyRange(:hasRating xsd:decimal)
 ClassAssertion(:Transformer :T1)
 ClassAssertion(:Substation :S1)
 DataPropertyAssertion(:hasRating :T1 "25.5"^^xsd:decimal)
 AnnotationAssertion(rdfs:label :T1 "Т-1"@ru)
 AnnotationAssertion(rdfs:label :Transformer "Трансформатор"@ru)
 NegativeObjectPropertyAssertion(:partOf :T1 :S1)
)
"""

# F-03: один датасет в 5 синтаксисах.
RDF_TTL = """@prefix : <http://example.org/mixed#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
:Asset a owl:Class ; rdfs:label "Актив"@ru .
:Unit a owl:Class ; rdfs:subClassOf :Asset ; rdfs:label "Агрегат"@ru .
:ownedBy a owl:ObjectProperty ; rdfs:domain :Asset ; rdfs:range :Unit .
:U1 a :Unit ; rdfs:label "Агрегат-1"@ru ; :capacity 12.5 .
:capacity a owl:DatatypeProperty ; rdfs:range xsd:decimal .
"""
RDF_NT = """<http://example.org/mixed#Asset> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .
<http://example.org/mixed#Asset> <http://www.w3.org/2000/01/rdf-schema#label> "Актив"@ru .
<http://example.org/mixed#Unit> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .
<http://example.org/mixed#Unit> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <http://example.org/mixed#Asset> .
<http://example.org/mixed#Unit> <http://www.w3.org/2000/01/rdf-schema#label> "Агрегат"@ru .
<http://example.org/mixed#ownedBy> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#ObjectProperty> .
<http://example.org/mixed#ownedBy> <http://www.w3.org/2000/01/rdf-schema#domain> <http://example.org/mixed#Asset> .
<http://example.org/mixed#ownedBy> <http://www.w3.org/2000/01/rdf-schema#range> <http://example.org/mixed#Unit> .
<http://example.org/mixed#U1> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://example.org/mixed#Unit> .
<http://example.org/mixed#U1> <http://www.w3.org/2000/01/rdf-schema#label> "Агрегат-1"@ru .
<http://example.org/mixed#U1> <http://example.org/mixed#capacity> "12.5"^^<http://www.w3.org/2001/XMLSchema#decimal> .
<http://example.org/mixed#capacity> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#DatatypeProperty> .
<http://example.org/mixed#capacity> <http://www.w3.org/2000/01/rdf-schema#range> <http://www.w3.org/2001/XMLSchema#decimal> .
"""
RDF_NQ = "".join(
    line[:-1].rstrip() + " <http://example.org/mixed-graph> .\n" if line else ""
    for line in RDF_NT.splitlines())
RDF_TRIG = """@prefix : <http://example.org/mixed#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
:g1 {
  :Asset a owl:Class ; rdfs:label "Актив"@ru .
  :Unit a owl:Class ; rdfs:subClassOf :Asset ; rdfs:label "Агрегат"@ru .
  :ownedBy a owl:ObjectProperty ; rdfs:domain :Asset ; rdfs:range :Unit .
}
:g2 {
  :U1 a :Unit ; rdfs:label "Агрегат-1"@ru ; :capacity 12.5 .
  :capacity a owl:DatatypeProperty ; rdfs:range xsd:decimal .
}
"""
RDF_JSONLD = {
    "@context": {
        "owl": "http://www.w3.org/2002/07/owl#",
        "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
        "xsd": "http://www.w3.org/2001/XMLSchema#",
        "label": {"@id": "rdfs:label", "@language": "ru"},
        "subClassOf": {"@id": "rdfs:subClassOf", "@type": "@id"},
        "domain": {"@id": "rdfs:domain", "@type": "@id"},
        "range": {"@id": "rdfs:range", "@type": "@id"},
        "type": "@type",
        "id": "@id",
    },
    "@graph": [
        {"id": "http://example.org/mixed#Asset", "type": "owl:Class", "label": "Актив"},
        {"id": "http://example.org/mixed#Unit", "type": "owl:Class", "label": "Агрегат",
         "subClassOf": "http://example.org/mixed#Asset"},
        {"id": "http://example.org/mixed#ownedBy", "type": "owl:ObjectProperty",
         "domain": "http://example.org/mixed#Asset", "range": "http://example.org/mixed#Unit"},
        {"id": "http://example.org/mixed#U1", "type": "http://example.org/mixed#Unit",
         "label": "Агрегат-1", "http://example.org/mixed#capacity": 12.5},
        {"id": "http://example.org/mixed#capacity", "type": "owl:DatatypeProperty",
         "range": "xsd:decimal"},
    ],
}

# F-04: DTDL v3 со всеми конструкциями.
DTDL = {
    "@context": "dtmi:dtdl:context;3",
    "@id": "dtmi:com:example:Boiler;1",
    "@type": "Interface",
    "displayName": "Котёл",
    "extends": ["dtmi:com:example:Device;1"],
    "contents": [
        {"@type": "Property", "name": "temperature", "schema": "double", "displayName": "Температура"},
        {"@type": "Telemetry", "name": "pressure", "schema": "double"},
        {"@type": "Command", "name": "reset", "request": {"name": "mode", "schema": "string"},
         "response": {"name": "ok", "schema": "boolean"}},
        {"@type": "Component", "name": "burner", "schema": "dtmi:com:example:Burner;1"},
        {"@type": "Relationship", "name": "room", "target": "dtmi:com:example:Room;1"},
        {"@type": "Property", "name": "mode", "schema": {
            "@type": "Enum", "valueSchema": "string",
            "enumValues": [{"name": "auto", "enumValue": "auto"},
                           {"name": "manual", "enumValue": "manual"}]}},
        {"@type": "Property", "name": "settings", "schema": {
            "@type": "Object", "fields": [
                {"name": "target", "schema": "double"},
                {"name": "hysteresis", "schema": "double"}]}},
        {"@type": "Property", "name": "labels", "schema": {
            "@type": "Map", "mapKey": {"name": "locale", "schema": "string"},
            "mapValue": {"name": "text", "schema": "string"}}},
    ],
}

# F-05: JSON Schema 2020-12.
JSON_SCHEMA = {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://example.org/equipment.schema.json",
    "title": "Оборудование",
    "type": "object",
    "required": ["id", "kind"],
    "$defs": {
        "Identifier": {"type": "string", "pattern": "^[A-Z]{2}-[0-9]+$"},
        "Transformer": {"type": "object", "title": "Трансформатор",
                        "properties": {"id": {"$ref": "#/$defs/Identifier"},
                                       "rating": {"type": "number"}},
                        "required": ["rating"]},
        "Substation": {"type": "object", "title": "Подстанция",
                       "properties": {"id": {"$ref": "#/$defs/Identifier"}}},
    },
    "properties": {
        "id": {"$ref": "#/$defs/Identifier"},
        "kind": {"enum": ["transformer", "substation", "line"]},
        "child": {"oneOf": [{"$ref": "#/$defs/Transformer"}, {"$ref": "#/$defs/Substation"}]},
        "tags": {"anyOf": [{"type": "array", "items": {"type": "string"}}, {"type": "string"}]},
        "meta": {"allOf": [{"type": "object"}, {"required": ["source"]}]},
    },
    "patternProperties": {"^x-": {"type": "string"}},
    "dependentSchemas": {"rating": {"required": ["id"]}},
    "unevaluatedProperties": False,
}

# F-06: табличный словарь.
EQUIPMENT_CSV = """код;название;родитель;класс;мощность
EQ-1;Оборудование;;Equipment;
EQ-2;Трансформатор;EQ-1;Transformer;25.5
EQ-3;Подстанция;EQ-1;Substation;
EQ-4;Линия;EQ-1;Line;110
EQ-5;Обмотка;EQ-2;Winding;
"""

# F-08: CIM (IEC 61970) подмножество.
CIM_TTL = """@prefix cim: <http://iec.ch/TC57/CIM100#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix mrid: <http://iec.ch/TC57/1999/rdf-schema-extensions-19990926#> .
cim:IdentifiedObject a owl:Class .
cim:Equipment a owl:Class ; rdfs:subClassOf cim:IdentifiedObject .
cim:ConductingEquipment a owl:Class ; rdfs:subClassOf cim:Equipment .
cim:PowerTransformer a owl:Class ; rdfs:subClassOf cim:ConductingEquipment .
cim:Substation a owl:Class ; rdfs:subClassOf cim:Equipment .
cim:PS1 a cim:Substation ; mrid:mRID "11111111-1111-1111-1111-111111111111" ;
    rdfs:label "Подстанция ПС-1"@ru .
cim:TR1 a cim:PowerTransformer ; mrid:mRID "22222222-2222-2222-2222-222222222222" ;
    rdfs:label "Трансформатор Т-1"@ru .
"""

# F-09: QUDT подмножество.
QUDT_TTL = """@prefix qudt: <http://qudt.org/schema/qudt/> .
@prefix unit: <http://qudt.org/vocab/unit/> .
@prefix quantitykind: <http://qudt.org/vocab/quantitykind/> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
unit:M a owl:Class .
unit:FT a owl:Class ; rdfs:subClassOf unit:M .
unit:KiloM a owl:Class ; rdfs:subClassOf unit:M .
quantitykind:Length a owl:Class ; rdfs:label "Длина"@ru .
unit:M rdfs:label "метр"@ru ; qudt:hasQuantityKind quantitykind:Length .
unit:FT rdfs:label "фут"@ru ; qudt:conversionMultiplier 0.3048 .
unit:KiloM rdfs:label "километр"@ru ; qudt:conversionMultiplier 1000 .
"""

# F-10: пользовательский профиль со всеми шестью поведенческими типами.
CUSTOM_PROFILE = {
    "profile": "uoee.custom",
    "namespace": "urn:uoee:acceptance",
    "elements": [
        {"id": "urn:uoee:acceptance:Equipment", "type": "Class", "label": "Оборудование"},
        {"id": "urn:uoee:acceptance:Alarm", "type": "Event", "label": "Тревога",
         "trigger": "temperature > 80", "outputs": ["urn:uoee:acceptance:AlarmLog"]},
        {"id": "urn:uoee:acceptance:Cooling", "type": "Process", "label": "Охлаждение",
         "inputs": ["urn:uoee:acceptance:Temperature"],
         "outputs": ["urn:uoee:acceptance:Status"]},
        {"id": "urn:uoee:acceptance:Idle", "type": "State", "label": "Простой"},
        {"id": "urn:uoee:acceptance:Reset", "type": "Action", "label": "Сброс"},
        {"id": "urn:uoee:acceptance:Reading", "type": "Function", "label": "Показание"},
        {"id": "urn:uoee:acceptance:Binding", "type": "DataBinding", "label": "Привязка",
         "binding": {"field": "temperature", "unit": "C"}},
    ],
    "relations": [
        {"src": "urn:uoee:acceptance:Alarm", "dst": "urn:uoee:acceptance:Equipment",
         "kind": "semantic_relation", "predicate": "triggered_by", "label": "срабатывает по"},
        {"src": "urn:uoee:acceptance:Cooling", "dst": "urn:uoee:acceptance:Equipment",
         "kind": "hierarchy", "predicate": "part_of", "label": "часть"},
    ],
}

# F-11: 12 намеренно повреждённых файлов.
BROKEN = {
    "broken_01_syntax.ttl": "@prefix : <http://example.org/b#> .\n:A a :Class ; :p \"unterminated .\n",
    "broken_02_syntax.owl": "<?xml version=\"1.0\"?>\n<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">\n<owl:Class rdf:about=\"#A\">\n",
    "broken_03_json.json": "{\"@context\": \"dtmi:dtdl:context;3\", \"@type\": \"Interface\", \"contents\": [}",
    "broken_04_xxe.rdf": ("<?xml version=\"1.0\"?>\n<!DOCTYPE rdf:RDF [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>\n"
                          "<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                          "xmlns:owl=\"http://www.w3.org/2002/07/owl#\">\n"
                          "<owl:Class rdf:about=\"http://example.org/b#X\">&xxe;</owl:Class>\n</rdf:RDF>\n"),
    "broken_05_remote_context.jsonld": "{\"@context\": \"https://schema.org/\", \"@type\": \"Thing\"}\n",
    "broken_06_dangling.ttl": ("@prefix : <http://example.org/b#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
                               "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n"
                               ":A a owl:Class ; rdfs:subClassOf :Missing .\n"),
    "broken_07_cycle_import.ttl": ("@prefix : <http://example.org/b#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
                                   "<http://example.org/b1> a owl:Ontology ; owl:imports <http://example.org/b2> .\n"
                                   "<http://example.org/b2> a owl:Ontology ; owl:imports <http://example.org/b1> .\n"),
    "broken_08_cardinality.ttl": ("@prefix : <http://example.org/b#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
                                  "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n"
                                  "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .\n"
                                  ":P a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; "
                                  "owl:minCardinality 3 ; owl:maxCardinality 1 ] .\n"),
    "broken_09_empty.ttl": "",
    "broken_10_wrong_encoding.ttl": None,  # заполняется байтами cp1251
    "broken_11_huge_depth.ttl": None,  # заполняется генератором
    "broken_12_unknown_construct.ttl": ("@prefix : <http://example.org/b#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
                                        "@prefix ex: <http://example.org/unknown#> .\n"
                                        ":A a owl:Class ; ex:mysteryFeature \"x\" .\n"),
}


def write(path: str, text: str) -> Path:
    """Пишет текстовую фикстуру в UTF-8."""
    target = FIX / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")
    return target


def write_bytes(path: str, data: bytes) -> Path:
    """Пишет бинарную фикстуру."""
    target = FIX / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return target


def make_xlsx() -> Path:
    """F-06: 12 листов, кириллица, пустые ячейки."""
    from openpyxl import Workbook

    workbook = Workbook()
    workbook.remove(workbook.active)
    for sheet_index in range(1, 13):
        sheet = workbook.create_sheet(f"Лист{sheet_index:02d}")
        sheet.append(["код", "название", "родитель", "класс", "мощность"])
        for row_index in range(1, 6):
            parent = "" if row_index == 1 else f"X-{sheet_index}-{row_index - 1}"
            sheet.append([f"X-{sheet_index}-{row_index}", f"Элемент {sheet_index}-{row_index}",
                          parent, "" if row_index % 3 == 0 else "Equipment",
                          None if row_index % 2 else 10.5 * row_index])
    target = FIX / "formats" / "equipment.xlsx"
    workbook.save(target)
    return target


def make_zip() -> Path:
    """F-07: пакет с вложенными папками и разными форматами."""
    target = FIX / "formats" / "package.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("ontology/energy.ttl", RDF_TTL)
        archive.writestr("ontology/energy.ofn", OWL_FUNCTIONAL)
        archive.writestr("data/schema.json", json.dumps(JSON_SCHEMA, ensure_ascii=False, indent=1))
        archive.writestr("data/table.csv", EQUIPMENT_CSV)
        archive.writestr("data/nested/deeper/qudt.ttl", QUDT_TTL)
        archive.writestr("README.txt", "Пакет фикстур UOEE §21.1 F-07")
    return target


def make_broken() -> list[Path]:
    """F-11: 12 повреждённых файлов, включая XXE, zip-bomb и traversal."""
    created: list[Path] = []
    for name, text in BROKEN.items():
        if text is None:
            continue
        created.append(write(f"negative/{name}", text))
    created.append(write_bytes("negative/broken_10_wrong_encoding.ttl",
                               "@prefix : <http://example.org/b#> .\n:Имя a :Класс .\n".encode("cp1251")))
    depth_lines = ["@prefix : <http://example.org/deep#> .", "@prefix owl: <http://www.w3.org/2002/07/owl#> .",
                   "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> ."]
    for level in range(600):
        depth_lines.append(f":D{level} a owl:Class .")
        if level:
            depth_lines.append(f":D{level} rdfs:subClassOf :D{level - 1} .")
    created.append(write("negative/broken_11_huge_depth.ttl", "\n".join(depth_lines) + "\n"))

    bomb = io.BytesIO()
    with zipfile.ZipFile(bomb, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("payload.ttl", b"x" * 5_000_000)
    created.append(write_bytes("negative/broken_13_zip_bomb.zip", bomb.getvalue()))

    traversal = io.BytesIO()
    with zipfile.ZipFile(traversal, "w") as archive:
        archive.writestr("../../escape.ttl", RDF_TTL)
    created.append(write_bytes("negative/broken_14_zip_traversal.zip", traversal.getvalue()))
    return created


def make_scales(scales: list[str]) -> list[Path]:
    """F-12: детерминированные генераторы 1k/10k/100k (+1m по запросу)."""
    sizes = {"1k": 1_000, "10k": 10_000, "100k": 100_000, "1m": 1_000_000}
    created: list[Path] = []
    for name in scales:
        count = sizes[name]
        lines = ["@prefix : <http://example.org/gen#> .", "@prefix owl: <http://www.w3.org/2002/07/owl#> .",
                 "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> ."]
        for index in range(count):
            lines.append(f":C{index} a owl:Class .")
            if index:
                lines.append(f":C{index} rdfs:subClassOf :C{index // 2} .")
        created.append(write(f"large/gen_{name}.ttl", "\n".join(lines) + "\n"))
    return created


def control_queries() -> list[dict[str, object]]:
    """F-14: ≥40 контрольных запросов (SPARQL ASK/SELECT) для A–J и эквивалентности."""
    queries: list[dict[str, object]] = []
    owl = "http://www.w3.org/2002/07/owl#"
    rdfs = "http://www.w3.org/2000/01/rdf-schema#"
    templates = [
        ("классы", f"SELECT ?s WHERE {{ ?s a <{owl}Class> }} ORDER BY ?s"),
        ("подклассы", f"SELECT ?s ?o WHERE {{ ?s <{rdfs}subClassOf> ?o }} ORDER BY ?s"),
        ("объектные свойства", f"SELECT ?s WHERE {{ ?s a <{owl}ObjectProperty> }} ORDER BY ?s"),
        ("свойства данных", f"SELECT ?s WHERE {{ ?s a <{owl}DatatypeProperty> }} ORDER BY ?s"),
        ("аннотационные свойства", f"SELECT ?s WHERE {{ ?s a <{owl}AnnotationProperty> }} ORDER BY ?s"),
        ("индивиды", f"SELECT ?s WHERE {{ ?s a <{owl}NamedIndividual> }} ORDER BY ?s"),
        ("домены", f"SELECT ?s ?o WHERE {{ ?s <{rdfs}domain> ?o }} ORDER BY ?s"),
        ("диапазоны", f"SELECT ?s ?o WHERE {{ ?s <{rdfs}range> ?o }} ORDER BY ?s"),
        ("метки", f"SELECT ?s ?l WHERE {{ ?s <{rdfs}label> ?l }} ORDER BY ?s"),
        ("онтологии", f"SELECT ?s WHERE {{ ?s a <{owl}Ontology> }} ORDER BY ?s"),
        ("импорты", f"SELECT ?s ?o WHERE {{ ?s <{owl}imports> ?o }} ORDER BY ?s"),
        ("дизъюнктность", f"SELECT ?s ?o WHERE {{ ?s <{owl}disjointWith> ?o }} ORDER BY ?s"),
        ("обратные свойства", f"SELECT ?s ?o WHERE {{ ?s <{owl}inverseOf> ?o }} ORDER BY ?s"),
        ("транзитивные свойства", f"SELECT ?s WHERE {{ ?s a <{owl}TransitiveProperty> }} ORDER BY ?s"),
        ("ограничения", f"SELECT ?s WHERE {{ ?s a <{owl}Restriction> }} ORDER BY ?s"),
        ("комментарии", f"SELECT ?s ?c WHERE {{ ?s <{rdfs}comment> ?c }} ORDER BY ?s"),
        ("классы с подклассами", f"SELECT ?o WHERE {{ ?s <{rdfs}subClassOf> ?o }} ORDER BY ?o"),
        ("корневые классы", f"SELECT ?s WHERE {{ ?s a <{owl}Class> FILTER NOT EXISTS {{ ?s <{rdfs}subClassOf> ?p }} }} ORDER BY ?s"),
        ("счёт классов", f"SELECT (COUNT(?s) AS ?n) WHERE {{ ?s a <{owl}Class> }}"),
        ("счёт свойств", f"SELECT (COUNT(?s) AS ?n) WHERE {{ ?s a <{owl}ObjectProperty> }}"),
        ("счёт индивидов", f"SELECT (COUNT(?s) AS ?n) WHERE {{ ?s a <{owl}NamedIndividual> }}"),
        ("есть ли класс Оборудование", "ASK { <http://example.org/energy#Equipment> a <" + owl + "Class> }"),
        ("есть ли импорт units", "ASK { ?o <" + owl + "imports> <http://example.org/units> }"),
        ("есть ли Т-1", "ASK { <http://example.org/energy#T1> a <http://example.org/energy#Transformer> }"),
        ("пустой результат", "SELECT ?s WHERE { ?s a <http://example.org/nothing#Missing> }"),
    ]
    for index, (label, body) in enumerate(templates, start=1):
        queries.append({"id": f"q{index:02d}", "label": label, "language": "sparql", "body": body})
    numeric = [
        ("мощности", "SELECT ?s ?v WHERE { ?s <http://example.org/energy#hasRating> ?v } ORDER BY ?s"),
        ("линии", "SELECT ?s WHERE { ?s a <http://example.org/energy#Line> } ORDER BY ?s"),
        ("обмотки", "SELECT ?s WHERE { ?s a <http://example.org/energy#Winding> } ORDER BY ?s"),
        ("подстанции", "SELECT ?s WHERE { ?s a <http://example.org/energy#Substation> } ORDER BY ?s"),
        ("трансформаторы", "SELECT ?s WHERE { ?s a <http://example.org/energy#Transformer> } ORDER BY ?s"),
        ("отношение partOf", "SELECT ?s ?o WHERE { ?s <http://example.org/energy#partOf> ?o } ORDER BY ?s"),
        ("отношение feeds", "SELECT ?s ?o WHERE { ?s <http://example.org/energy#feeds> ?o } ORDER BY ?s"),
        ("все предикаты", "SELECT DISTINCT ?p WHERE { ?s ?p ?o } ORDER BY ?p"),
        ("все классы-объекты", "SELECT DISTINCT ?o WHERE { ?s a ?o } ORDER BY ?o"),
        ("метки на русском", f"SELECT ?s ?l WHERE {{ ?s <{rdfs}label> ?l FILTER(LANG(?l) = \"ru\") }} ORDER BY ?s"),
        ("счёт троек", "SELECT (COUNT(*) AS ?n) WHERE { ?s ?p ?o }"),
        ("счёт меток", f"SELECT (COUNT(?l) AS ?n) WHERE {{ ?s <{rdfs}label> ?l }}"),
        ("есть ли подстанция", "ASK { <http://example.org/energy#S1> a <http://example.org/energy#Substation> }"),
        ("есть ли мощность у Т-1", "ASK { <http://example.org/energy#T1> <http://example.org/energy#hasRating> ?v }"),
        ("есть ли обратное свойство", f"ASK {{ <http://example.org/energy#feeds> <{owl}inverseOf> ?o }}"),
        ("глубина иерархии", f"SELECT ?s ?p WHERE {{ ?s <{rdfs}subClassOf> ?p FILTER(?s != ?p) }} ORDER BY ?s"),
    ]
    for index, (label, body) in enumerate(numeric, start=len(templates) + 1):
        queries.append({"id": f"q{index:02d}", "label": label, "language": "sparql", "body": body})
    return queries


def main(argv: list[str] | None = None) -> int:
    """Создаёт канонический набор §21.1."""
    parser = argparse.ArgumentParser(description="Канонические фикстуры §21.1")
    parser.add_argument("--scale", action="append", default=None,
                        help="масштаб F-12: 1k, 10k, 100k, 1m (по умолчанию 1k, 10k, 100k)")
    args = parser.parse_args(argv)
    scales = args.scale or ["1k", "10k", "100k"]

    created = [
        write("formats/owl_full.owl", OWL_RDFXML),
        write("formats/owl_full.ofn", OWL_FUNCTIONAL),
        write("formats/rdf_mixed.ttl", RDF_TTL),
        write("formats/rdf_mixed.nt", RDF_NT),
        write("formats/rdf_mixed.nq", RDF_NQ),
        write("formats/rdf_mixed.trig", RDF_TRIG),
        write("formats/rdf_mixed.jsonld", json.dumps(RDF_JSONLD, ensure_ascii=False, indent=1)),
        write("formats/dtdl_v3.json", json.dumps(DTDL, ensure_ascii=False, indent=1)),
        write("formats/schema_2020.json", json.dumps(JSON_SCHEMA, ensure_ascii=False, indent=1)),
        write("formats/equipment.csv", EQUIPMENT_CSV),
        write("formats/cim_subset.ttl", CIM_TTL),
        write("formats/qudt_subset.ttl", QUDT_TTL),
        write("formats/custom_profile.json", json.dumps(CUSTOM_PROFILE, ensure_ascii=False, indent=1)),
        write("real/control_queries.yaml", _queries_yaml(control_queries())),
        make_xlsx(),
        make_zip(),
    ]
    created.extend(make_broken())
    created.extend(make_scales(scales))

    import sys

    sys.path.insert(0, str(ROOT / "tools"))
    import gen_fixtures

    rows = gen_fixtures.write_sha_manifest()
    print(json.dumps({"created": len(created), "manifest": len(rows), "scales": scales},
                     ensure_ascii=False))
    return 0


def _queries_yaml(queries: list[dict[str, object]]) -> str:
    """Пишет YAML вручную: без зависимостей от стиля yaml-сериализатора."""
    lines = ["# F-14 §21.1: контрольные запросы для A–J и QueryEquivalence", "version: 1", "queries:"]
    for query in queries:
        lines.append(f"  - id: {query['id']}")
        lines.append(f"    label: \"{query['label']}\"")
        lines.append(f"    language: {query['language']}")
        lines.append(f"    body: \"{str(query['body']).replace(chr(34), chr(92) + chr(34))}\"")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    raise SystemExit(main())

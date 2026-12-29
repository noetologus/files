"""Генерация фикстур F-01…F-14 (детерминированно, без сети)."""
from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / "tests" / "fixtures"

OWL_TTL = """@prefix : <http://example.org/energy#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

<http://example.org/energy> a owl:Ontology ; rdfs:label "Энергетика"@ru .

:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
:Transformer a owl:Class ; rdfs:subClassOf :Equipment ; rdfs:label "Трансформатор"@ru .
:Substation a owl:Class ; rdfs:subClassOf :Equipment ; rdfs:label "Подстанция"@ru .
:Line a owl:Class ; rdfs:subClassOf :Equipment ; rdfs:label "Линия"@ru .
:Transformer owl:disjointWith :Substation .
:partOf a owl:ObjectProperty ; rdfs:domain :Equipment ; rdfs:range :Substation ;
    rdfs:label "входит в"@ru .
:hasRating a owl:DatatypeProperty ; rdfs:domain :Transformer ; rdfs:range xsd:decimal .
:T1 a :Transformer ; :hasRating 25.5 ; rdfs:label "Т-1"@ru .
:S1 a :Substation ; rdfs:label "ПС-1"@ru .
"""

OWL_OFN = """Prefix(:=<http://example.org/energy#>)
Prefix(owl:=<http://www.w3.org/2002/07/owl#>)
Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)
Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)
Ontology(<http://example.org/energy>
 Declaration(Class(:Equipment))
 Declaration(Class(:Transformer))
 Declaration(Class(:Substation))
 Declaration(ObjectProperty(:partOf))
 Declaration(DataProperty(:hasRating))
 SubClassOf(:Transformer :Equipment)
 SubClassOf(:Substation :Equipment)
 DisjointClasses(:Transformer :Substation)
 ObjectPropertyDomain(:partOf :Equipment)
 ObjectPropertyRange(:partOf :Substation)
 ClassAssertion(:Transformer :T1)
 AnnotationAssertion(rdfs:label :Transformer "Трансформатор"@ru)
)
"""

DTDL = {
    "@context": "dtmi:dtdl:context;3",
    "@id": "dtmi:com:example:Thermostat;1",
    "@type": "Interface",
    "displayName": "Термостат",
    "contents": [
        {"@type": "Property", "name": "temperature", "schema": "double", "displayName": "Температура"},
        {"@type": "Telemetry", "name": "humidity", "schema": "double"},
        {"@type": "Command", "name": "reset", "request": {"name": "mode", "schema": "string"}},
        {"@type": "Property", "name": "mode", "schema": {"@type": "Enum", "valueSchema": "string",
         "enumValues": [{"name": "auto", "enumValue": "auto"}, {"name": "manual", "enumValue": "manual"}]}},
        {"@type": "Relationship", "name": "room", "target": "dtmi:com:example:Room;1"},
    ],
    "extends": ["dtmi:com:example:Device;1"],
}

JSON_SCHEMA = {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://example.org/energy.schema.json",
    "title": "Оборудование",
    "type": "object",
    "required": ["id", "kind"],
    "$defs": {
        "Transformer": {"type": "object", "title": "Трансформатор",
                        "properties": {"rating": {"type": "number"}, "id": {"type": "string"}},
                        "required": ["rating"]},
        "Substation": {"type": "object", "title": "Подстанция",
                       "properties": {"id": {"type": "string"}}},
    },
    "properties": {"id": {"type": "string"}, "kind": {"type": "string"},
                   "child": {"$ref": "#/$defs/Transformer"}},
    "patternProperties": {"^x-": {"type": "string"}},
    "dependentSchemas": {"rating": {"required": ["id"]}},
}

CSV = """код,название,родитель,класс
EQ-1,Оборудование,,Equipment
EQ-2,Трансформатор,EQ-1,Transformer
EQ-3,Подстанция,EQ-1,Substation
EQ-4,Линия,EQ-1,Line
"""

CUSTOM = {
    "profile": "uoee.custom",
    "namespace": "urn:uoee:demo",
    "elements": [
        {"id": "urn:uoee:demo:Equipment", "type": "Class", "label": "Оборудование"},
        {"id": "urn:uoee:demo:Alarm", "type": "Event", "label": "Тревога",
         "trigger": "temperature > 80", "outputs": ["urn:uoee:demo:AlarmLog"]},
        {"id": "urn:uoee:demo:Cooling", "type": "Process", "label": "Охлаждение",
         "inputs": ["urn:uoee:demo:Temperature"], "outputs": ["urn:uoee:demo:Status"]},
        {"id": "urn:uoee:demo:Idle", "type": "State", "label": "Простой"},
        {"id": "urn:uoee:demo:Reset", "type": "Action", "label": "Сброс"},
        {"id": "urn:uoee:demo:Reading", "type": "Function", "label": "Показание"},
        {"id": "urn:uoee:demo:Binding", "type": "DataBinding", "label": "Привязка",
         "binding": {"field": "temperature", "unit": "C"}},
        {"id": "urn:uoee:demo:Unknown", "type": "Something", "label": "Неизвестное"},
    ],
    "relations": [
        {"src": "urn:uoee:demo:Alarm", "dst": "urn:uoee:demo:Equipment", "kind": "semantic_relation",
         "predicate": "triggered_by", "label": "срабатывает по"},
        {"src": "urn:uoee:demo:Cooling", "dst": "urn:uoee:demo:Equipment", "kind": "hierarchy",
         "predicate": "part_of", "label": "часть"},
    ],
}

CIM_TTL = """@prefix cim: <http://iec.ch/TC57/CIM100#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix mrid: <http://iec.ch/TC57/1999/rdf-schema-extensions-19990926#> .
cim:Substation a <http://www.w3.org/2002/07/owl#Class> ; rdfs:label "Substation" .
cim:PowerTransformer a <http://www.w3.org/2002/07/owl#Class> ; rdfs:label "PowerTransformer" .
cim:Substation1 a cim:Substation ; mrid:mRID "11111111-1111-1111-1111-111111111111" .
cim:Transformer1 a cim:PowerTransformer ; mrid:mRID "22222222-2222-2222-2222-222222222222" .
"""

BROKEN_TTL = """@prefix : <http://example.org/broken#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
:A a owl:Class .
:B a owl:Class ; <http://www.w3.org/2000/01/rdf-schema#subClassOf> :A .
:C a owl:Class ; <http://www.w3.org/2000/01/rdf-schema#subClassOf> :Missing .
"""

CONTROL_QUERIES = {
    "queries": [
        {"id": "q01", "label": "классы", "language": "sparql",
         "body": "SELECT ?s WHERE { ?s a <http://www.w3.org/2002/07/owl#Class> } ORDER BY ?s"},
        {"id": "q02", "label": "подклассы", "language": "sparql",
         "body": "SELECT ?s ?o WHERE { ?s <http://www.w3.org/2000/01/rdf-schema#subClassOf> ?o } ORDER BY ?s"},
        {"id": "q03", "label": "свойства", "language": "sparql",
         "body": "SELECT ?s WHERE { ?s a <http://www.w3.org/2002/07/owl#ObjectProperty> } ORDER BY ?s"},
        {"id": "q04", "label": "индивиды", "language": "sparql",
         "body": "SELECT ?s WHERE { ?s a ?c FILTER(?c = <http://example.org/energy#Transformer>) } ORDER BY ?s"},
        {"id": "q05", "label": "есть ли Т1", "language": "sparql",
         "body": "ASK { <http://example.org/energy#T1> a <http://example.org/energy#Transformer> }"},
    ]
}


def write(name: str, text: str) -> Path:
    """Пишет текстовую фикстуру."""
    path = FIX / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def make_xlsx() -> Path:
    """F-06: XLSX с 12 листами и пустыми ячейками."""
    from openpyxl import Workbook

    workbook = Workbook()
    workbook.remove(workbook.active)
    for sheet_index in range(1, 13):
        sheet = workbook.create_sheet(f"Лист{sheet_index:02d}")
        sheet.append(["код", "название", "родитель", "класс"])
        for row_index in range(1, 6):
            parent = "" if row_index == 1 else f"X-{sheet_index}-{row_index - 1}"
            sheet.append([f"X-{sheet_index}-{row_index}", f"Элемент {sheet_index}-{row_index}",
                          parent, "" if row_index % 3 == 0 else "Equipment"])
    path = FIX / "formats" / "F-06_multi_sheet.xlsx"
    workbook.save(path)
    return path


def make_zip() -> Path:
    """F-07: ZIP-пакет с несколькими форматами."""
    path = FIX / "formats" / "F-07_package.zip"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("energy.ttl", OWL_TTL)
        archive.writestr("energy.ofn", OWL_OFN)
        archive.writestr("schema.json", json.dumps(JSON_SCHEMA, ensure_ascii=False, indent=1))
        archive.writestr("table.csv", CSV)
        archive.writestr("README.txt", "Пакет фикстур UOEE")
    return path


def make_deep() -> Path:
    """F-13: глубокая иерархия на 20 уровней."""
    lines = ["@prefix : <http://example.org/deep#> .",
             "@prefix owl: <http://www.w3.org/2002/07/owl#> .",
             "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> ."]
    for level in range(20):
        lines.append(f":C{level} a owl:Class ; rdfs:label \"Уровень {level}\"@ru .")
        if level:
            lines.append(f":C{level} rdfs:subClassOf :C{level - 1} .")
    return write("large/F-13_deep_hierarchy.ttl", "\n".join(lines) + "\n")


def make_wide() -> Path:
    """F-12: широкий граф (2000 классов) для проверки производительности."""
    lines = ["@prefix : <http://example.org/wide#> .", "@prefix owl: <http://www.w3.org/2002/07/owl#> ."]
    for index in range(2000):
        lines.append(f":W{index} a owl:Class .")
    return write("large/F-12_wide_graph.ttl", "\n".join(lines) + "\n")


def main() -> None:
    """Создаёт все фикстуры и печатает манифест."""
    created = [
        write("formats/F-01_owl.ttl", OWL_TTL),
        write("formats/F-02_owl.ofn", OWL_OFN),
        write("formats/F-03_dtdl.json", json.dumps(DTDL, ensure_ascii=False, indent=1)),
        write("formats/F-04_schema.json", json.dumps(JSON_SCHEMA, ensure_ascii=False, indent=1)),
        write("formats/F-05_table.csv", CSV),
        write("formats/F-08_cim.ttl", CIM_TTL),
        write("formats/F-10_custom.json", json.dumps(CUSTOM, ensure_ascii=False, indent=1)),
        write("negative/F-11_broken.ttl", BROKEN_TTL),
        write("negative/F-11_broken.ofn", "Prefix(:=<http://x#>)\nOntology(<http://x> Declaration(Class(:A))"),
        write("real/F-14_control_queries.json", json.dumps(CONTROL_QUERIES, ensure_ascii=False, indent=1)),
        make_xlsx(),
        make_zip(),
        make_deep(),
        make_wide(),
    ]
    manifest = {str(path.relative_to(FIX)): path.stat().st_size for path in created}
    (FIX / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    write_sha_manifest()
    print(json.dumps(manifest, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()


SHA_MANIFEST = FIX / "fixtures-manifest.yaml"


def write_sha_manifest() -> dict[str, dict[str, object]]:
    """Пишет §21.1-манифест: файл → sha256 и размер."""
    rows: dict[str, dict[str, object]] = {}
    for path in sorted(FIX.rglob("*")):
        if not path.is_file() or path.name in {"manifest.json", "fixtures-manifest.yaml"}:
            continue
        data = path.read_bytes()
        rows[path.relative_to(FIX).as_posix()] = {
            "sha256": hashlib.sha256(data).hexdigest(), "size": len(data)}
    lines = ["# Fixtures §21.1: sha256 и размер каждого файла (генерируется gen_fixtures.py)",
             "version: 1", "fixtures:"]
    for name, row in rows.items():
        lines.append(f"  - path: {name}")
        lines.append(f"    sha256: {row['sha256']}")
        lines.append(f"    size: {row['size']}")
    SHA_MANIFEST.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return rows


def verify_sha_manifest() -> list[str]:
    """Сверяет манифест с файлами; возвращает расхождения."""
    if not SHA_MANIFEST.exists():
        return ["нет tests/fixtures/fixtures-manifest.yaml"]
    import yaml

    declared = {row["path"]: row for row in
                yaml.safe_load(SHA_MANIFEST.read_text(encoding="utf-8"))["fixtures"]}
    problems: list[str] = []
    actual = {path.relative_to(FIX).as_posix() for path in FIX.rglob("*")
              if path.is_file() and path.name not in {"manifest.json", "fixtures-manifest.yaml"}}
    for name in sorted(actual - set(declared)):
        problems.append(f"{name}: файл не описан в манифесте")
    for name in sorted(set(declared) - actual):
        problems.append(f"{name}: манифест ссылается на отсутствующий файл")
    for name in sorted(actual & set(declared)):
        digest = hashlib.sha256((FIX / name).read_bytes()).hexdigest()
        if digest != declared[name]["sha256"]:
            problems.append(f"{name}: sha256 не совпадает")
    return problems

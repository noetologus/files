"""§12: каждый формат экспорта обязан открываться своим инструментом и читаться обратно."""
from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import zipfile
from xml.etree import ElementTree

import pytest
from rdflib import Graph

RDF_FORMATS = {
    "rdf.turtle": "turtle", "rdf.ntriples": "nt", "rdf.nquads": "nquads", "rdf.trig": "trig",
    "rdf.jsonld": "json-ld", "rdf.xml": "xml", "owl.rdfxml": "xml",
}


@pytest.fixture()
def exported(client, imported):
    """Экспорт ревизии в произвольный формат через API."""
    revision_id = imported["revision_id"]

    def run(format_id: str) -> dict:
        response = client.get(f"/api/v1/export/{revision_id}", params={"format_id": format_id})
        assert response.status_code == 200, (format_id, response.text[:300])
        return response.json()

    return run


@pytest.fixture()
def reimported(client):
    """Повторный импорт артефакта: доказательство, что формат читается продуктом."""
    def run(content: bytes, filename: str, media_type: str) -> dict:
        response = client.post("/api/v1/imports",
                               files={"file": (filename, io.BytesIO(content), media_type)})
        assert response.status_code == 200, response.text[:300]
        return response.json()

    return run


@pytest.mark.parametrize("format_id", sorted(RDF_FORMATS))
def test_rdf_formats_parse_and_are_isomorphic(exported, format_id) -> None:
    """Синтаксисы RDF читаются rdflib, граф изоморфен исходному, MIME точный."""
    result = exported(format_id)
    graph = Graph()
    graph.parse(data=result["content"], format=RDF_FORMATS[format_id])
    assert len(graph) > 0, format_id
    assert result["roundtrip_checked"] is True
    assert result["roundtrip_isomorphic"] is True, format_id
    assert result["media_type"] in ("text/turtle", "application/n-triples", "application/n-quads",
                                    "application/trig", "application/ld+json", "application/rdf+xml")


def test_owl_functional_roundtrip_through_importer(exported, reimported) -> None:
    """Functional syntax читается собственным импортёром: элементы на месте."""
    result = exported("owl.functional")
    again = reimported(result["content"].encode("utf-8"), result["filename"], result["media_type"])
    assert again["counters"]["elements"] > 0


def test_dtdl_and_custom_are_json(exported) -> None:
    """DTDL и собственный формат — валидный JSON с содержимым модели."""
    for format_id in ("dtdl.v3", "uoee.custom"):
        payload = json.loads(exported(format_id)["content"])
        assert payload, format_id


def test_jsonschema_is_valid_schema(exported) -> None:
    """JSON Schema проходит проверку метасхемы 2020-12, а не просто парсится."""
    from jsonschema import Draft202012Validator

    Draft202012Validator.check_schema(json.loads(exported("jsonschema.2020-12")["content"]))


def test_csv_is_element_table_and_reimports(exported, reimported) -> None:
    """CSV — таблица смысловых элементов, которая читается обратно без потери строк."""
    result = exported("csv.tabular")
    rows = list(csv.DictReader(io.StringIO(result["content"])))
    assert set(rows[0]) == {"код", "название", "тип", "родитель"}
    assert {row["тип"] for row in rows} <= {"Class", "Individual", "ObjectProperty", "DataProperty",
                                            "AnnotationProperty", "Concept", "Relation"}
    again = reimported(result["content"].encode("utf-8"), result["filename"], result["media_type"])
    assert again["counters"]["parsed_elements"] == len(rows)
    for label in ("Актив", "Агрегат", "Второй"):
        assert label in result["content"], label


def test_xlsx_opens_and_reimports(exported, reimported) -> None:
    """XLSX открывается openpyxl, лист «Элементы» совпадает с CSV и импортируется обратно."""
    from openpyxl import load_workbook

    result = exported("xlsx.tabular")
    assert result["binary"] is True
    raw = base64.b64decode(result["content_b64"])
    book = load_workbook(io.BytesIO(raw), read_only=True)
    rows = list(book["Элементы"].iter_rows(values_only=True))
    csv_rows = list(csv.DictReader(io.StringIO(exported("csv.tabular")["content"])))
    assert rows[0][:2] == ("код", "название")
    assert len(rows) - 1 == len(csv_rows)
    again = reimported(raw, result["filename"], result["media_type"])
    assert again["counters"]["parsed_elements"] == len(rows) - 1


def test_zip_is_real_archive_with_manifest(exported) -> None:
    """ZIP — настоящий архив: целостность, манифест, совпадение контрольных сумм."""
    result = exported("zip")
    raw = base64.b64decode(result["content_b64"])
    assert result["media_type"] == "application/zip"
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        assert archive.testzip() is None
        names = set(archive.namelist())
        assert {"model.ttl", "model.jsonld", "elements.csv", "elements.json",
                "manifest.json", "README.txt"} <= names
        manifest = json.loads(archive.read("manifest.json"))
        for item in manifest["files"]:
            assert hashlib.sha256(archive.read(item["path"])).hexdigest() == item["sha256"]
        assert manifest["files"]


def test_zip_payload_checksum_matches(exported) -> None:
    """SHA-256 архива считается по байтам архива, а не по base64."""
    result = exported("zip")
    raw = base64.b64decode(result["content_b64"])
    assert result["sha256"] == hashlib.sha256(raw).hexdigest()
    assert result["bytes"] == len(raw)


def test_cim_is_cim_xml(exported, reimported) -> None:
    """CIM/XML: пространство CIM100, mRID, разбор XML и повторный импорт."""
    result = exported("cim.iec61970")
    assert result["filename"] == "export.cim.xml"
    assert result["media_type"] == "application/xml"
    root = ElementTree.fromstring(result["content"].encode("utf-8"))
    assert root.tag.endswith("RDF")
    assert "http://iec.ch/TC57/CIM100#" in result["content"]
    again = reimported(result["content"].encode("utf-8"), result["filename"], result["media_type"])
    assert again["capability"]["adapter_id"] == "cim"


def test_integract_is_standalone_html(exported, reimported) -> None:
    """INTEGRACT v9: самостоятельный HTML с DATA, без внешних ресурсов, читается обратно."""
    result = exported("integract.v9")
    content = result["content"]
    assert content.lstrip().startswith("<!DOCTYPE html>")
    assert "</html>" in content
    assert "const DATA" in content
    head = content.split("const DATA")[0]
    for marker in ("<script src", "<link", "<img", "@import", "url("):
        assert marker not in head, marker
    again = reimported(content.encode("utf-8"), result["filename"], result["media_type"])
    assert again["counters"]["elements"] > 0


def test_artifact_checksum_matches_content(exported) -> None:
    """SHA-256 текстового артефакта совпадает с содержимым, которое отдаёт API."""
    result = exported("csv.tabular")
    assert result["sha256"] == hashlib.sha256(result["content"].encode("utf-8")).hexdigest()


def test_download_returns_raw_binary(exported, client, imported) -> None:
    """`download=true` отдаёт байты архива, а не base64, и печатает контрольную сумму."""
    response = client.get(f"/api/v1/export/{imported['revision_id']}",
                          params={"format_id": "zip", "download": True})
    assert response.status_code == 200
    raw = response.content
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        assert archive.namelist()
    assert response.headers["x-checksum-sha256"] == hashlib.sha256(raw).hexdigest()

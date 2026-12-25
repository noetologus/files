"""Безопасность §15.3: размеры, ZIP-бомбы, имена файлов, XXE, утечки в ошибках."""
from __future__ import annotations

import io
import zipfile

import pytest

from backend.services.import_ import ImportOptions, ImportService
from backend.workers.limits import WorkerLimits

TURTLE = b"""@prefix ex: <http://example.org/sec#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
ex:A a owl:Class .
"""


def _limits(**overrides) -> WorkerLimits:
    base = WorkerLimits()
    return WorkerLimits(**{**base.__dict__, **overrides})


def test_oversized_file_is_rejected(session, monkeypatch) -> None:
    """Файл больше лимита отклоняется с UOEE-E1005 (413)."""
    monkeypatch.setattr("backend.services.import_.limits", lambda: _limits(max_file_bytes=32))
    with pytest.raises(Exception) as caught:
        ImportService(session).import_bytes(TURTLE, "big.ttl", options=ImportOptions())
    assert getattr(caught.value, "code", "") == "UOEE-E1005"


def test_zip_bomb_ratio_is_rejected(session, monkeypatch) -> None:
    """ZIP с коэффициентом сжатия выше 100:1 отклоняется."""
    policy = _limits(max_zip_ratio=2, max_zip_unpacked=10_000_000)
    monkeypatch.setattr("backend.services.import_.limits", lambda: policy)
    monkeypatch.setattr("backend.adapters.zip_.adapter.limits_policy", lambda: policy)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("payload.ttl", b"x" * 200_000)
    with pytest.raises(Exception) as caught:
        ImportService(session).import_bytes(buffer.getvalue(), "bomb.zip", options=ImportOptions())
    assert getattr(caught.value, "code", "").startswith("UOEE-E")


def test_zip_file_count_limit(session, monkeypatch) -> None:
    """ZIP с числом файлов сверх лимита отклоняется."""
    monkeypatch.setattr("backend.services.import_.limits", lambda: _limits(max_zip_files=2))
    monkeypatch.setattr("backend.adapters.zip_.adapter.limits_policy", lambda: _limits(max_zip_files=2))
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for index in range(5):
            archive.writestr(f"part{index}.ttl", TURTLE)
    with pytest.raises(Exception) as caught:
        ImportService(session).import_bytes(buffer.getvalue(), "many.zip", options=ImportOptions())
    assert getattr(caught.value, "code", "").startswith("UOEE-E")


def test_path_traversal_filename_is_neutralised(session) -> None:
    """Имя файла с ../ не выводит запись за пределы хранилища."""
    result = ImportService(session).import_bytes(TURTLE, "../../evil.ttl", options=ImportOptions())
    assert ".." not in result.source_id and "/" not in result.source_id


def test_xxe_payload_does_not_expand_entities(session) -> None:
    """XML с DTD и внешней сущностью не раскрывает файл и не падает 500."""
    payload = b"""<?xml version="1.0"?>
<!DOCTYPE rdf:RDF [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
         xmlns:owl="http://www.w3.org/2002/07/owl#">
  <owl:Class rdf:about="http://example.org/sec#X">
    <rdfs:label xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#">&xxe;</rdfs:label>
  </owl:Class>
</rdf:RDF>
"""
    try:
        result = ImportService(session).import_bytes(payload, "xxe.rdf", options=ImportOptions())
    except Exception as exc:  # noqa: BLE001 - отказ допустим, утечка нет
        assert getattr(exc, "code", "").startswith("UOEE-E")
        return
    document = ImportService(session).load_ir(result.revision_id)
    assert "root:" not in str(document.to_dict())


def test_unknown_format_is_rejected(client) -> None:
    """Неизвестный формат даёт UOEE-E1001, а не 500."""
    response = client.post("/api/v1/imports",
                           files={"file": ("data.bin", io.BytesIO(b"\x00\x01\x02"), "application/octet-stream")})
    assert response.status_code in (400, 415, 422), response.text
    assert response.json()["code"].startswith("UOEE-E")


def test_error_payload_has_no_internals(client) -> None:
    """Ошибки не содержат трассировок, путей и SQL."""
    response = client.get("/api/v1/revisions/00000000-0000-7000-8000-000000000000")
    body = response.text
    assert response.status_code == 404
    for leak in ("Traceback", "sqlalchemy", "/workspace/", "SELECT "):
        assert leak not in body
    assert response.json()["trace_id"]


def test_html_is_escaped_in_error_message(client) -> None:
    """HTML в пользовательском вводе не отражается как разметка."""
    response = client.get("/api/v1/revisions/<script>alert(1)</script>")
    assert response.status_code in (400, 404, 422)
    assert "<script>" not in response.text

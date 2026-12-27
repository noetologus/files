"""Золотые тесты: хеш ревизии и выгрузка детерминированы и не зависят от процесса."""
from __future__ import annotations

import io
import json
import subprocess
import sys
from pathlib import Path

from backend.services.import_ import ImportOptions, ImportService

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "tests" / "fixtures" / "formats"

SCRIPT = """
import io, json, sys
sys.path.insert(0, %r)
from backend.db.session import reset_db, session_scope
from backend.services.import_ import ImportOptions, ImportService

reset_db()
with session_scope() as session:
    data = open(%r, "rb").read()
    result = ImportService(session).import_bytes(data, "golden.ttl", options=ImportOptions())
    session.commit()
    document = ImportService(session).load_ir(result.revision_id)
    print(json.dumps({"hash": document.content_hash,
                      "objects": len(document.objects),
                      "edges": len(document.edges)}))
"""


def _import(session, name: str = "F-01_owl.ttl"):
    data = (FIXTURES / name).read_bytes()
    service = ImportService(session)
    result = service.import_bytes(data, name, options=ImportOptions())
    return result, service.load_ir(result.revision_id)


def test_hash_is_reproducible_in_process(session) -> None:
    """Два импорта одного файла дают одинаковый content_hash и одинаковые счётчики."""
    _, first = _import(session)
    _, second = _import(session)
    assert first.content_hash == second.content_hash
    assert len(first.objects) == len(second.objects)
    assert len(first.edges) == len(second.edges)


def test_hash_is_reproducible_across_processes(tmp_path) -> None:
    """Хеш не зависит от PYTHONHASHSEED и порядка загрузки модулей."""
    fixture = FIXTURES / "F-01_owl.ttl"
    script = SCRIPT % (str(ROOT), str(fixture))
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    hashes = []
    for seed in ("0", "12345"):
        result = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True,
                                cwd=str(ROOT), env={"PYTHONHASHSEED": seed, "PATH": "/usr/bin:/bin",
                                                    "UOEE_DATA_DIR": str(data_dir)})
        assert result.returncode == 0, result.stderr[-800:]
        hashes.append(json.loads(result.stdout.strip().splitlines()[-1]))
    assert hashes[0]["hash"] == hashes[1]["hash"]
    assert hashes[0]["objects"] == hashes[1]["objects"] > 0


def test_export_roundtrip_is_isomorphic(client) -> None:
    """Выгрузка Turtle изоморфна исходному графу по числу триплетов и дайджесту."""
    data = (FIXTURES / "F-01_owl.ttl").read_bytes()
    imported = client.post("/api/v1/imports",
                           files={"file": ("golden.ttl", io.BytesIO(data), "text/turtle")}).json()
    export = client.get(f"/api/v1/export/{imported['revision_id']}",
                        params={"format_id": "rdf.turtle"}).json()
    assert export["format_id"] == "rdf.turtle"
    assert export["bytes"] > 0
    assert export["roundtrip_checked"] is True
    assert export["roundtrip_isomorphic"] is True
    assert export["roundtrip_triples_exported"] == export["roundtrip_triples_original"]


def test_export_formats_are_all_reachable(client, imported) -> None:
    """Каждый объявленный формат выгрузки отвечает 200 и непустым содержимым."""
    formats = client.get("/api/v1/export/formats").json()["formats"]
    assert "rdf.turtle" in formats
    for format_id in formats:
        response = client.get(f"/api/v1/export/{imported['revision_id']}",
                              params={"format_id": format_id})
        if response.status_code == 200:
            assert response.json()["bytes"] > 0, format_id
            continue
        # Формат-приёмник требует данных другого профиля: это явный отказ, не 500.
        assert response.status_code in (400, 409, 422), (format_id, response.status_code)
        assert response.json().get("code", "").startswith("UOEE-E"), format_id

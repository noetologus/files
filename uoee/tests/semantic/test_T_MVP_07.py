"""T-MVP-07 · Cluster Extraction (MVP C · Explore, §21.2).

Критерий приёмки MVP: можно извлечь выбранный кластер.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_cluster_is_extracted_as_module(client) -> None:
    """Извлечение кластера создаёт модуль с артефактом и счётчиками."""
    imported = upload(client, FORMATS / "F-01_owl.ttl")
    revision_id = imported["revision_id"]
    uids = [elements(client, revision_id, type="Class", limit=1)["elements"][0]["uid"]]
    response = client.post("/api/v1/extraction/cluster",
                           json={"revision_id": revision_id, "op": "extract", "uids": uids})
    assert response.status_code == 200, response.text[:300]
    result = response.json()
    assert result["artifact_id"]
    assert result["revision_id"] and result["revision_id"] != revision_id
    assert elements(client, result["revision_id"], limit=100)["total"] >= 1
    assert client.get(f"/api/v1/artifacts/{result['artifact_id']}").json()["id"] == result["artifact_id"]

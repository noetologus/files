"""T-MVP-17 · Persistence (MVP C · Explore, §21.2).

Критерий приёмки MVP: проект корректно открывается после перезапуска.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend.api.app import create_app
from tests.semantic.support import FIXTURES, elements, upload

FORMATS = FIXTURES / "formats"


def test_project_survives_restart(client) -> None:
    """После перезапуска приложения проект, ревизия и паспорт доступны по тем же идентификаторам."""
    imported = upload(client, FORMATS / "F-01_owl.ttl", name="persist.ttl")
    revision_id = imported["revision_id"]
    uid = elements(client, revision_id, type="Class", limit=1)["elements"][0]["uid"]
    with TestClient(create_app()) as restarted:
        assert restarted.get(f"/api/v1/models/{imported['model_id']}").status_code == 200
        assert restarted.get(f"/api/v1/revisions/{revision_id}").status_code == 200
        passport = restarted.get(f"/api/v1/elements/{uid}/passport")
        assert passport.status_code == 200
        assert passport.json()["uid"] == uid
        assert restarted.get(f"/api/v1/revisions/{revision_id}/search",
                             params={"q": "Equipment"}).status_code == 200

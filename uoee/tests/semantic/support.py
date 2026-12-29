"""Общие помощники приёмочных испытаний A–J (§21.2): фикстуры, импорт, поиск."""
from __future__ import annotations

import io
from pathlib import Path

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
FORMATS = FIXTURES / "formats"
NEGATIVE = FIXTURES / "negative"
REAL = FIXTURES / "real" / "integract" / "index.2.html"

MEDIA = {
    ".ttl": "text/turtle", ".owl": "application/rdf+xml", ".ofn": "text/owl-functional",
    ".nt": "application/n-triples", ".nq": "application/n-quads", ".trig": "application/trig",
    ".jsonld": "application/ld+json", ".json": "application/json", ".csv": "text/csv",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".zip": "application/zip", ".rdf": "application/rdf+xml", ".html": "text/html",
    ".yaml": "text/yaml",
}


def media_type(path: Path) -> str:
    """MIME по расширению фикстуры."""
    return MEDIA.get(path.suffix.lower(), "application/octet-stream")


def upload(client, path: Path, *, name: str | None = None, expect: int = 200) -> dict:
    """Загружает файл фикстуры через API импорта."""
    body = path.read_bytes()
    response = client.post("/api/v1/imports",
                           files={"file": (name or path.name, io.BytesIO(body), media_type(path))})
    assert response.status_code == expect, (path.name, response.status_code, response.text[:400])
    return response.json()


def elements(client, revision_id: str, **params) -> dict:
    """Страница элементов ревизии."""
    response = client.get(f"/api/v1/revisions/{revision_id}/elements", params=params)
    assert response.status_code == 200, response.text[:300]
    return response.json()


def search(client, revision_id: str, query: str) -> dict:
    """Поиск по ревизии."""
    response = client.get(f"/api/v1/revisions/{revision_id}/search", params={"q": query})
    assert response.status_code == 200, response.text[:300]
    return response.json()


def graph(client, revision_id: str, **params) -> dict:
    """Подграф/граф ревизии."""
    response = client.get(f"/api/v1/revisions/{revision_id}/graph", params=params)
    assert response.status_code == 200, response.text[:300]
    return response.json()


def passport(client, uid: str) -> dict:
    """Паспорт элемента (10 блоков)."""
    response = client.get(f"/api/v1/elements/{uid}/passport")
    assert response.status_code == 200, response.text[:300]
    return response.json()


def export(client, revision_id: str, format_id: str, **params) -> dict:
    """Экспорт ревизии в формат."""
    response = client.get(f"/api/v1/export/{revision_id}", params={"format_id": format_id, **params})
    assert response.status_code == 200, (format_id, response.text[:300])
    return response.json()


def validate(client, revision_id: str, **body) -> dict:
    """Прогон валидации."""
    response = client.post("/api/v1/validation/run", json={"revision_id": revision_id, **body})
    assert response.status_code == 200, response.text[:400]
    return response.json()


def first_uid(client, revision_id: str) -> str:
    """Первый элемент ревизии."""
    page = elements(client, revision_id, limit=1)
    items = page.get("items") or page.get("elements") or []
    assert items, "в ревизии нет элементов"
    return items[0]["uid"] if "uid" in items[0] else items[0]["internal_uid"]


def passport_payload(client, uid: str) -> dict:
    """Полезная нагрузка элемента из паспорта (сам payload, без обёрток)."""
    return passport(client, uid)["payload"]["payload"]


def _plain(term: str) -> str:
    """Терм из payload Statement: снимает n3-обёртку, оставляя IRI или литерал."""
    text = str(term)
    if text.startswith("<") and text.endswith(">"):
        return text[1:-1]
    return text


def statement_triples(client, revision_id: str, *, limit: int = 500) -> set[tuple[str, str, str]]:
    """Тройки lossless-слоя ревизии в виде (subject, predicate, object)."""
    page = elements(client, revision_id, limit=limit, type="Statement")
    triples: set[tuple[str, str, str]] = set()
    for item in page["elements"]:
        payload = passport_payload(client, item["uid"])
        triples.add((_plain(payload.get("s", "")), _plain(payload.get("p", "")), _plain(payload.get("o", ""))))
    return triples

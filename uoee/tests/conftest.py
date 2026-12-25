"""Общие фикстуры pytest: изолированная БД, клиент API, образцы форматов."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest

TMP_ROOT = Path(tempfile.mkdtemp(prefix="uoee-tests-"))
os.environ["UOEE_DATA_DIR"] = str(TMP_ROOT)

from backend.db.session import get_engine, init_db  # noqa: E402
from backend.services.import_ import ImportOptions, ImportService  # noqa: E402

TTL = """@prefix ex: <http://example.org/eq#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
<http://example.org/eq> a owl:Ontology ; rdfs:label "Оборудование"@ru .
ex:Equipment a owl:Class ; rdfs:label "Оборудование"@ru .
ex:Transformer a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Трансформатор"@ru .
ex:Substation a owl:Class ; rdfs:subClassOf ex:Equipment ; rdfs:label "Подстанция"@ru .
ex:Transformer owl:disjointWith ex:Substation .
ex:partOf a owl:ObjectProperty ; rdfs:domain ex:Equipment ; rdfs:range ex:Substation .
ex:hasRating a owl:DatatypeProperty ; rdfs:domain ex:Transformer ; rdfs:range xsd:decimal .
ex:T1 a ex:Transformer ; ex:hasRating 25.5 ; rdfs:label "Т-1"@ru .
"""

OFN = """Prefix(:=<http://example.org/eq#>)
Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)
Ontology(<http://example.org/eq>
 Declaration(Class(:Equipment))
 Declaration(Class(:Transformer))
 Declaration(Class(:Substation))
 Declaration(ObjectProperty(:partOf))
 SubClassOf(:Transformer :Equipment)
 SubClassOf(:Substation :Equipment)
 DisjointClasses(:Transformer :Substation)
 ObjectPropertyDomain(:partOf :Equipment)
 ObjectPropertyRange(:partOf :Substation)
 ClassAssertion(:Transformer :T1)
 AnnotationAssertion(rdfs:label :Transformer "Трансформатор"@ru)
)
"""


@pytest.fixture(scope="session", autouse=True)
def database() -> None:
    """Инициализирует БД один раз на сессию."""
    init_db()


@pytest.fixture()
def session():
    """Сессия БД в транзакции с откатом: тесты изолированы друг от друга."""
    from sqlalchemy.orm import Session

    engine = get_engine()
    connection = engine.connect()
    transaction = connection.begin()
    db = Session(bind=connection, expire_on_commit=False, future=True)
    try:
        yield db
    finally:
        db.close()
        transaction.rollback()
        connection.close()


@pytest.fixture()
def importer(session):
    """Сервис импорта."""
    return ImportService(session)


@pytest.fixture()
def ttl_revision(importer):
    """Ревизия простой OWL-онтологии."""
    result = importer.import_bytes(TTL.encode("utf-8"), "eq.ttl", options=ImportOptions())
    return result


@pytest.fixture()
def ofn_revision(importer):
    """Ревизия OWL Functional."""
    return importer.import_bytes(OFN.encode("utf-8"), "eq.ofn", options=ImportOptions())


class ApiClient:
    """Синхронный клиент поверх ASGI-транспорта (без TestClient и httpx2)."""

    def __init__(self, app) -> None:
        self.app = app

    def request(self, method: str, url: str, **kwargs):
        import asyncio

        import httpx

        async def run():
            transport = httpx.ASGITransport(app=self.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://uoee.test") as client:
                return await client.request(method, url, **kwargs)

        return asyncio.run(run())

    def get(self, url: str, **kwargs):
        return self.request("GET", url, **kwargs)

    def post(self, url: str, **kwargs):
        return self.request("POST", url, **kwargs)

    def put(self, url: str, **kwargs):
        return self.request("PUT", url, **kwargs)

    def delete(self, url: str, **kwargs):
        return self.request("DELETE", url, **kwargs)


@pytest.fixture()
def client():
    """HTTP-клиент приложения поверх ASGI."""
    from backend.api.app import create_app

    return ApiClient(create_app(init_database=False))

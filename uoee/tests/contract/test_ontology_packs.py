"""Библиотека онтологий: каталог, целостность файлов, установка и API (модуль §25)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from backend.services.ontology_packs import (
    LIBRARY_WORKSPACE,
    OntologyLibrary,
    catalog_summary,
    load_catalog,
    sha256_file,
)

ROOT = Path(__file__).resolve().parents[2]
PACK = ROOT / "ontology-pack"


def test_catalog_is_consistent() -> None:
    """Идентификаторы уникальны, обязательные поля заполнены, уровни допустимы."""
    packs = load_catalog(PACK)
    assert len(packs) >= 20
    ids = [pack.id for pack in packs]
    assert len(ids) == len(set(ids))
    for pack in packs:
        assert pack.title and pack.domain and pack.licence and pack.licence_url
        assert pack.tier in {"seed", "extended"}
        assert pack.format in {"turtle", "rdfxml"}
        assert pack.filename.endswith((".ttl", ".rdf", ".owl"))
        if pack.tier == "seed":
            assert pack.sha256, f"{pack.id}: хеш не закреплён"


def test_seed_files_match_catalog_hashes() -> None:
    """Каждый seed-файл на месте и совпадает с закреплённым sha256."""
    library = OntologyLibrary(root=PACK)
    for pack in library.packs("seed"):
        path = library.path_for(pack)
        assert path.is_file(), f"нет файла {path}"
        assert sha256_file(path) == pack.sha256


def test_palantir_shape_has_enterprise_primitives() -> None:
    """Эталонный модуль содержит ObjectType, LinkType, ActionType и Interface."""
    from rdflib import Graph, Namespace, RDF

    graph = Graph().parse(PACK / "data" / "palantir-ontology-shape.ttl", format="turtle")
    po = Namespace("https://uoee.example/ontology/palantir-shape#")
    for kind in ("ObjectType", "LinkType", "ActionType", "Interface", "Property"):
        assert (po[kind], RDF.type, None) in graph
    object_types = set(graph.subjects(RDF.type, po.ObjectType))
    assert len(object_types) >= 3


def test_status_lists_packs_without_installation() -> None:
    """Каталог со состоянием: seed доступны, установок ещё нет."""
    library = OntologyLibrary(root=PACK)
    status = library.status()
    assert len(status) == len(load_catalog(PACK))
    seed = [item for item in status if item["tier"] == "seed"]
    assert all(item["available"] for item in seed)
    assert all(item["installed"] is None for item in seed)


def test_install_puts_ontology_into_library_workspace() -> None:
    """Установка создаёт модель в отдельной области и связывается по sha256."""
    from backend.db.session import init_db, session_scope

    init_db()
    with session_scope() as session:
        library = OntologyLibrary(session=session, root=PACK)
        result = library.install("prov-o")
        assert result["model_id"] and result["revision_id"]
        assert result["counters"]["elements"] > 100
        installed = library.installed()
        assert "prov-o" in installed
        assert installed["prov-o"]["label"].startswith("PROV-O")
        from backend.db.models import Model

        model = session.get(Model, result["model_id"])
        assert model is not None and model.workspace_id == LIBRARY_WORKSPACE


def test_install_is_idempotent_by_source_hash() -> None:
    """Повторная установка переиспользует источник и не плодит модели."""
    from backend.db.session import init_db, session_scope

    init_db()
    with session_scope() as session:
        library = OntologyLibrary(session=session, root=PACK)
        first = library.install("org")
        second = library.install("org")
        assert second["model_id"] == first["model_id"]
        assert second["reused"] is True


def test_install_many_skips_missing_extended_files() -> None:
    """Расширенный пакет без файла не ломает установку набора."""
    from backend.db.session import init_db, session_scope

    init_db()
    with session_scope() as session:
        library = OntologyLibrary(session=session, root=PACK, cache=Path("/nonexistent-cache"))
        results = library.install_many(["time", "go"], actor="test")
        states = {item["pack_id"]: item.get("state") for item in results}
        assert "model_id" in results[0]
        assert states["go"] == "not_downloaded"


def test_summary_reports_domains_and_licences() -> None:
    """Сводка каталога даёт домены, лицензии и счётчики уровней."""
    summary = catalog_summary(PACK)
    assert summary["packs"] == summary["seed"] + summary["extended"]
    assert "enterprise" in summary["domains"]
    assert any("CC BY 4.0" in licence for licence in summary["licences"])


def test_api_lists_packs(client) -> None:
    """GET /api/v1/ontology-packs отдаёт каталог с состоянием."""
    response = client.get("/api/v1/ontology-packs")
    assert response.status_code == 200
    payload = response.json()
    assert payload["count"] >= 20
    assert payload["summary"]["seed"] >= 20
    ids = {item["id"] for item in payload["packs"]}
    assert {"prov-o", "gist", "schema-org", "palantir-ontology-shape"} <= ids


def test_api_returns_single_pack_and_404(client) -> None:
    """Карточка пакета и честная ошибка для неизвестного идентификатора."""
    ok = client.get("/api/v1/ontology-packs/bfo")
    assert ok.status_code == 200
    assert ok.json()["licence"] == "BSD 3-Clause"
    missing = client.get("/api/v1/ontology-packs/no-such-pack")
    assert missing.status_code == 404


def test_api_installs_pack_and_reports_counters(client) -> None:
    """POST install возвращает счётчики и модель библиотеки."""
    response = client.post("/api/v1/ontology-packs/skos-xl/install")
    assert response.status_code == 200
    payload = response.json()
    assert payload["pack_id"] == "skos-xl"
    assert payload["counters"]["elements"] > 10
    listed = client.get("/api/v1/ontology-packs").json()
    item = next(entry for entry in listed["packs"] if entry["id"] == "skos-xl")
    assert item["installed"]["model_id"] == payload["model_id"]


def test_catalog_file_is_valid_json() -> None:
    """Каталог читается как JSON и ссылается на схему 1.0."""
    data = json.loads((PACK / "catalog.json").read_text(encoding="utf-8"))
    assert data["$meta"]["schema"] == "uoee.ontology-pack/1.0"
    assert len(data["packs"]) == len(load_catalog(PACK))


@pytest.mark.parametrize("pack_id", ["prov-o", "org", "time", "sosa"])
def test_seed_pack_parses_as_rdf(pack_id: str) -> None:
    """Seed-файлы разбираются библиотекой RDF без потери триплетов."""
    from rdflib import Graph

    library = OntologyLibrary(root=PACK)
    pack = library.entry(pack_id)
    graph = Graph().parse(library.path_for(pack), format="turtle" if pack.format == "turtle" else "xml")
    assert len(graph) > 20

"""Библиотека онтологий: каталог, загрузка, установка (отдельный подключаемый модуль).

Маршруты аддитивны: продукт работает без библиотеки, экран и API появляются,
как только в поставке есть `ontology-pack/catalog.json`.
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query

from backend.api import deps
from backend.services.ontology_packs import OntologyLibrary, catalog_summary

router = APIRouter(prefix="/api/v1", tags=["ontology-packs"])


@router.get("/ontology-packs")
def list_packs(tier: str | None = Query(default=None), with_state: bool = True) -> Any:
    """Каталог онтологий: лицензия, источник, файл, состояние установки."""
    with deps.session() as db:
        library = OntologyLibrary(session=db)
        packs = library.status() if with_state else [p.to_dict() for p in library.packs()]
    if tier:
        packs = [pack for pack in packs if pack["tier"] == tier]
    return {"packs": packs, "count": len(packs), "summary": catalog_summary()}


@router.get("/ontology-packs/{pack_id}")
def get_pack(pack_id: str) -> Any:
    """Один пакет с состоянием установки и закреплённым хешем."""
    with deps.session() as db:
        library = OntologyLibrary(session=db)
        for pack in library.status():
            if pack["id"] == pack_id:
                return pack
    from backend.core.errors import err

    raise err("UOEE-E2007", op_id=pack_id)


@router.post("/ontology-packs/{pack_id}/fetch")
def fetch_pack(pack_id: str) -> Any:
    """Скачивает онтологию в кэш и проверяет sha256 (сеть только здесь)."""
    library = OntologyLibrary()
    pack = library.entry(pack_id)
    if library.available(pack) and pack.tier == "seed":
        return {"id": pack.id, "state": "already_in_release", "sha256": pack.sha256,
                "bytes": pack.size, "path": str(library.path_for(pack))}
    return library.download(pack)


@router.post("/ontology-packs/{pack_id}/install")
def install_pack(pack_id: str) -> Any:
    """Импортирует онтологию в workspace библиотеки тем же конвейером §7."""
    with deps.session() as db:
        return OntologyLibrary(session=db).install(pack_id)


@router.post("/ontology-packs/install")
def install_batch(tier: str | None = Query(default=None), ids: str | None = Query(default=None)) -> Any:
    """Ставит набор: `tier=seed` — вся поставка, `ids=a,b` — выбранные пакеты."""
    chosen = [item.strip() for item in ids.split(",") if item.strip()] if ids else None
    with deps.session() as db:
        results = OntologyLibrary(session=db).install_many(chosen, tier=tier)
    return {"results": results, "installed": sum(1 for item in results if "model_id" in item),
            "requested": len(results)}

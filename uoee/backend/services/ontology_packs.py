"""Библиотека реальных онтологий: каталог, загрузка, проверка целостности, установка в хранилище.

Модуль отделён от ядра: продукт работает и без него, библиотека подключается
каталогом `ontology-pack/catalog.json` и папкой данных. Установка идёт тем же
конвейером §7, что и ручной импорт: отдельный workspace `ws-ontology-library`,
одна модель на онтологию, полный провенанс и ревизия.

Сеть используется только в `download()`; чтение, проверка и установка — офлайн.
"""
from __future__ import annotations

import hashlib
import json
import os
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.core.errors import err
from backend.db.models import Model, Source, Workspace
from backend.services.import_ import ImportOptions, ImportService

PACK_ROOT = Path(__file__).resolve().parents[2] / "ontology-pack"
CATALOG_NAME = "catalog.json"
DATA_DIR = "data"
CACHE_DIR = "cache"
LIBRARY_WORKSPACE = "ws-ontology-library"
LIBRARY_NAME = "Библиотека онтологий"
TIERS = ("seed", "extended")
MAX_DOWNLOAD = 1_200 * 1024 * 1024


def pack_root() -> Path:
    """Корень библиотеки: переменная `UOEE_ONTOLOGY_PACK` или `uoee/ontology-pack`."""
    override = os.environ.get("UOEE_ONTOLOGY_PACK")
    return Path(override).resolve() if override else PACK_ROOT


def cache_root() -> Path:
    """Каталог загруженных расширенных онтологий (вне поставки)."""
    override = os.environ.get("UOEE_ONTOLOGY_CACHE")
    return Path(override).resolve() if override else pack_root() / CACHE_DIR


@dataclass(frozen=True)
class PackEntry:
    """Запись каталога: что это, откуда, под какой лицензией, какой хеш."""

    id: str
    title: str
    domain: str
    summary: str
    licence: str
    licence_url: str
    homepage: str
    url: str | None
    format: str
    filename: str
    tier: str
    tags: tuple[str, ...]
    sha256: str | None
    size: int | None

    def to_dict(self) -> dict[str, Any]:
        """Сериализация записи каталога."""
        return {
            "id": self.id, "title": self.title, "domain": self.domain,
            "summary": self.summary, "licence": self.licence, "licence_url": self.licence_url,
            "homepage": self.homepage, "url": self.url, "format": self.format,
            "filename": self.filename, "tier": self.tier, "tags": list(self.tags),
            "sha256": self.sha256, "bytes": self.size,
        }


def _entry(raw: dict[str, Any]) -> PackEntry:
    return PackEntry(
        id=str(raw["id"]), title=str(raw["title"]), domain=str(raw.get("domain", "")),
        summary=str(raw.get("summary", "")), licence=str(raw.get("licence", "")),
        licence_url=str(raw.get("licence_url", "")), homepage=str(raw.get("homepage", "")),
        url=raw.get("url"), format=str(raw.get("format", "turtle")),
        filename=str(raw["filename"]), tier=str(raw.get("tier", "seed")),
        tags=tuple(raw.get("tags") or ()), sha256=raw.get("sha256"),
        size=raw.get("bytes"),
    )


def load_catalog(root: Path | None = None) -> list[PackEntry]:
    """Каталог онтологий из `catalog.json`."""
    path = (root or pack_root()) / CATALOG_NAME
    if not path.is_file():
        raise err("UOEE-E2007", op_id=f"catalog:{path.name}")
    data = json.loads(path.read_text(encoding="utf-8"))
    packs = [_entry(raw) for raw in data.get("packs", [])]
    seen: set[str] = set()
    for pack in packs:
        if pack.id in seen:
            raise err("UOEE-E2006", detail=f"дубликат пакета {pack.id}")
        seen.add(pack.id)
    return packs


def sha256_bytes(data: bytes) -> str:
    """SHA-256 буфера."""
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    """SHA-256 файла потоком (крупные онтологии не читаются целиком в память)."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


class OntologyLibrary:
    """Каталог + файлы + установка в хранилище."""

    def __init__(self, session: Session | None = None, root: Path | None = None,
                 cache: Path | None = None) -> None:
        self.session = session
        self.root = root or pack_root()
        self.cache = cache or cache_root()

    # ---------------------------------------------------------------- каталог
    def packs(self, tier: str | None = None) -> list[PackEntry]:
        """Все пакеты каталога, при необходимости — одного уровня поставки."""
        items = load_catalog(self.root)
        if tier:
            if tier not in TIERS:
                raise err("UOEE-E2006", detail=f"неизвестный уровень {tier}")
            items = [pack for pack in items if pack.tier == tier]
        return items

    def entry(self, pack_id: str) -> PackEntry:
        """Пакет по идентификатору."""
        for pack in self.packs():
            if pack.id == pack_id:
                return pack
        raise err("UOEE-E2007", op_id=pack_id)

    # ------------------------------------------------------------------ файлы
    def path_for(self, pack: PackEntry) -> Path:
        """Путь к файлу пакета: `data/` для seed, `cache/` для расширенных."""
        base = self.root / DATA_DIR if pack.tier == "seed" else self.cache
        return base / pack.filename

    def available(self, pack: PackEntry) -> bool:
        """Файл на месте."""
        return self.path_for(pack).is_file()

    def verify(self, pack: PackEntry) -> dict[str, Any]:
        """Сверка файла с закреплённым sha256."""
        path = self.path_for(pack)
        if not path.is_file():
            return {"id": pack.id, "state": "missing", "path": str(path)}
        actual = sha256_file(path)
        if pack.sha256 and actual != pack.sha256:
            raise err("UOEE-E4009", expected=pack.sha256, actual=actual)
        return {"id": pack.id, "state": "ok" if pack.sha256 else "unpinned",
                "sha256": actual, "bytes": path.stat().st_size, "path": str(path)}

    def read(self, pack: PackEntry) -> bytes:
        """Байты онтологии с проверкой целостности."""
        self.verify(pack)
        return self.path_for(pack).read_bytes()

    def download(self, pack: PackEntry, timeout: float = 120.0) -> dict[str, Any]:
        """Скачивает онтологию по URL каталога в `cache/` и проверяет хеш.

        Пишет только в кэш: seed-файлы кладёт в поставку `tools/ontology_pack.py fetch --write`.
        """
        if not pack.url:
            raise err("UOEE-E2006", detail=f"у пакета {pack.id} нет URL (локальный модуль)")
        self.cache.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(pack.url, headers={"User-Agent": "uoee-ontology-pack/1.0"})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                declared = response.headers.get("Content-Length")
                if declared and int(declared) > MAX_DOWNLOAD:
                    raise err("UOEE-E4001", what="download_bytes", value=declared)
                chunks = []
                total = 0
                while True:
                    block = response.read(1 << 20)
                    if not block:
                        break
                    total += len(block)
                    if total > MAX_DOWNLOAD:
                        raise err("UOEE-E4001", what="download_bytes", value=str(total))
                    chunks.append(block)
                body = b"".join(chunks)
        except urllib.error.HTTPError as error:
            raise err("UOEE-E4010", detail=f"HTTP {error.code} для {pack.url}") from error
        except (urllib.error.URLError, TimeoutError) as error:
            raise err("UOEE-E4010", detail=f"{pack.url}: {error}") from error
        actual = sha256_bytes(body)
        if pack.sha256 and actual != pack.sha256:
            raise err("UOEE-E4009", expected=pack.sha256, actual=actual)
        target = self.cache / pack.filename
        target.write_bytes(body)
        return {"id": pack.id, "state": "downloaded", "sha256": actual, "bytes": len(body),
                "path": str(target)}

    # -------------------------------------------------------------- хранилище
    def ensure_workspace(self) -> Workspace:
        """Workspace библиотеки: онтологии видны в каталоге и конструкторе."""
        if self.session is None:
            raise err("UOEE-E2006", detail="нет сессии БД")
        workspace = self.session.get(Workspace, LIBRARY_WORKSPACE)
        if workspace is None:
            workspace = Workspace(id=LIBRARY_WORKSPACE, name=LIBRARY_NAME,
                                  settings={"source": "ontology-pack"})
            self.session.add(workspace)
            self.session.commit()
        return workspace

    def installed(self) -> dict[str, dict[str, Any]]:
        """Что уже установлено: пакет → модель, ревизия, счётчики.

        Связь ищется по sha256 источника, поэтому переименование модели не ломает учёт.
        """
        if self.session is None:
            return {}
        rows = self.session.execute(
            select(Source, Model).join(Model, Model.source_id == Source.id)
            .where(Source.workspace_id == LIBRARY_WORKSPACE)).all()
        by_hash: dict[str, dict[str, Any]] = {}
        for source, model in rows:
            if not source.sha256:
                continue
            by_hash[source.sha256] = {
                "model_id": model.id, "label": model.label, "revision_id": None,
                "elements": model.elements_count, "relations": model.relations_count,
                "filename": source.filename,
            }
        if not by_hash:
            return {}
        from backend.services.revisions import RevisionStore

        store = RevisionStore(self.session)
        result: dict[str, dict[str, Any]] = {}
        for pack in self.packs():
            if pack.sha256 and pack.sha256 in by_hash:
                info = dict(by_hash[pack.sha256])
                revisions = store.list(info["model_id"])
                if revisions:
                    info["revision_id"] = revisions[0].id
                    info["rev_no"] = revisions[0].rev_no
                result[pack.id] = info
        return result

    def status(self) -> list[dict[str, Any]]:
        """Каталог с состоянием: файл, хеш, установка — для API и экрана библиотеки."""
        installed = self.installed()
        report: list[dict[str, Any]] = []
        for pack in self.packs():
            path = self.path_for(pack)
            item = pack.to_dict()
            item.update({
                "available": path.is_file(),
                "size_on_disk": path.stat().st_size if path.is_file() else None,
                "installed": installed.get(pack.id),
            })
            report.append(item)
        return report

    def install(self, pack_id: str, actor: str = "library") -> dict[str, Any]:
        """Импортирует онтологию в workspace библиотеки через конвейер §7."""
        if self.session is None:
            raise err("UOEE-E2006", detail="нет сессии БД")
        pack = self.entry(pack_id)
        data = self.read(pack)
        self.ensure_workspace()
        result = ImportService(self.session).import_bytes(
            data, pack.filename, workspace_id=LIBRARY_WORKSPACE,
            options=ImportOptions(actor=actor, resolve_deps=False))
        model = self.session.get(Model, result.model_id)
        if model is not None:
            model.label = pack.title
            model.profile = pack.format
            self.session.commit()
        payload = result.to_dict()
        payload.update({"pack_id": pack.id, "title": pack.title, "domain": pack.domain,
                        "licence": pack.licence, "homepage": pack.homepage})
        return payload

    def install_many(self, pack_ids: Iterable[str] | None = None, tier: str | None = None,
                     actor: str = "library") -> list[dict[str, Any]]:
        """Устанавливает набор пакетов: по списку, уровню или всё доступное."""
        chosen = [self.entry(pack_id) for pack_id in pack_ids] if pack_ids else self.packs(tier)
        results: list[dict[str, Any]] = []
        for pack in chosen:
            if not self.available(pack):
                results.append({"pack_id": pack.id, "state": "not_downloaded",
                                "hint": f"tools/ontology_pack.py fetch --id {pack.id}"})
                continue
            try:
                results.append(self.install(pack.id, actor=actor))
            except Exception as error:  # noqa: BLE001 - один пакет не должен валить набор
                results.append({"pack_id": pack.id, "state": "error", "error": type(error).__name__,
                                "detail": str(error)[:400]})
        return results


def catalog_summary(root: Path | None = None) -> dict[str, Any]:
    """Сводка каталога для дашборда и справки."""
    packs = load_catalog(root)
    library = OntologyLibrary(root=root)
    return {
        "packs": len(packs),
        "seed": sum(1 for pack in packs if pack.tier == "seed"),
        "extended": sum(1 for pack in packs if pack.tier == "extended"),
        "domains": sorted({pack.domain for pack in packs if pack.domain}),
        "available": sum(1 for pack in packs if library.available(pack)),
        "licences": sorted({pack.licence for pack in packs if pack.licence}),
    }

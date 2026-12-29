"""L1: хранилище native-моделей (JSON или N-Quads) с дисковым персистом."""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from backend.core.config import SETTINGS, Settings
from backend.core.errors import err


@dataclass
class NativeRecord:
    """Сохранённая native-модель."""

    native_ref: str
    adapter_id: str
    format_id: str
    media: str
    meta: dict[str, Any]
    payload: bytes


class NativeStore:
    """Файловое хранилище native-моделей + кэш разобранных графов."""

    def __init__(self, root: Path | None = None, settings: Settings | None = None) -> None:
        self.settings = settings or SETTINGS
        self.root = Path(root or (self.settings.data_dir / "native"))
        self.root.mkdir(parents=True, exist_ok=True)
        self._graph_cache: dict[str, Any] = {}

    def _paths(self, native_ref: str) -> tuple[Path, Path]:
        return self.root / f"{native_ref}.meta.json", self.root / f"{native_ref}.blob"

    def save(self, native_ref: str, *, adapter_id: str, format_id: str, media: str,
             meta: dict[str, Any], payload: bytes) -> None:
        """Сохраняет модель атомарно (meta + blob)."""
        meta_path, blob_path = self._paths(native_ref)
        meta = dict(meta)
        meta.update({"native_ref": native_ref, "adapter_id": adapter_id, "format_id": format_id, "media": media})
        blob_path.write_bytes(payload)
        meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")

    def load(self, native_ref: str) -> NativeRecord:
        """Загружает модель; E5001, если запись отсутствует."""
        meta_path, blob_path = self._paths(native_ref)
        if not meta_path.exists() or not blob_path.exists():
            raise err("UOEE-E5001", detail=f"native-модель {native_ref} не найдена")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        return NativeRecord(
            native_ref=native_ref,
            adapter_id=meta.get("adapter_id", ""),
            format_id=meta.get("format_id", ""),
            media=meta.get("media", ""),
            meta=meta,
            payload=blob_path.read_bytes(),
        )

    def exists(self, native_ref: str) -> bool:
        """Проверяет наличие модели."""
        return self._paths(native_ref)[0].exists()

    def cache_graph(self, native_ref: str, graph: Any) -> None:
        """Кэширует разобранный RDF-граф в памяти."""
        self._graph_cache[native_ref] = graph

    def cached_graph(self, native_ref: str) -> Any | None:
        """Возвращает кэшированный граф, если он есть."""
        return self._graph_cache.get(native_ref)

    def drop_cache(self, native_ref: str) -> None:
        """Сбрасывает кэш модели."""
        self._graph_cache.pop(native_ref, None)

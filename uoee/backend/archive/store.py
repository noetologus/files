"""L0: неизменяемое объектное хранилище с проверкой sha256 при каждом чтении."""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
from typing import BinaryIO, Iterator

from backend.core.config import SETTINGS, Settings
from backend.core.errors import err

CHUNK = 1024 * 1024


class ObjectStore:
    """Content-addressed хранилище: ключ = sha256, запись только добавлением."""

    def __init__(self, root: Path | None = None, settings: Settings | None = None) -> None:
        self.settings = settings or SETTINGS
        self.root = Path(root or self.settings.archive_dir)
        self.root.mkdir(parents=True, exist_ok=True)

    def key_for(self, sha256: str) -> str:
        """Ключ объекта по хешу."""
        return f"{sha256[:2]}/{sha256[2:4]}/{sha256}"

    def path_for(self, sha256: str) -> Path:
        """Путь объекта в хранилище."""
        return self.root / self.key_for(sha256)

    def put_stream(self, stream: BinaryIO, *, limit: int | None = None) -> tuple[str, int]:
        """Потоковая запись с подсчётом sha256 и размера."""
        limit = limit if limit is not None else self.settings.max_file_bytes
        digest = hashlib.sha256()
        size = 0
        tmp = self.root / f".incoming-{os.getpid()}-{id(stream)}"
        tmp.parent.mkdir(parents=True, exist_ok=True)
        with tmp.open("wb") as handle:
            while True:
                chunk = stream.read(CHUNK)
                if not chunk:
                    break
                size += len(chunk)
                if size > limit:
                    handle.close()
                    tmp.unlink(missing_ok=True)
                    raise err("UOEE-E1005", size=size, limit=limit)
                digest.update(chunk)
                handle.write(chunk)
        sha = digest.hexdigest()
        if size == 0:
            tmp.unlink(missing_ok=True)
            raise err("UOEE-E1004", filename=getattr(stream, "name", "поток"))
        target = self.path_for(sha)
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            tmp.unlink(missing_ok=True)
        else:
            tmp.replace(target)
        return sha, size

    def put_bytes(self, data: bytes) -> tuple[str, int]:
        """Запись байтов."""
        import io

        return self.put_stream(io.BytesIO(data))

    def open_verified(self, sha256: str) -> Iterator[bytes]:
        """Читает объект, проверяя целостность (E4009 при расхождении)."""
        path = self.path_for(sha256)
        if not path.exists():
            raise err("UOEE-E5001", detail=f"объект {sha256} отсутствует в хранилище")
        digest = hashlib.sha256()
        with path.open("rb") as handle:
            while True:
                chunk = handle.read(CHUNK)
                if not chunk:
                    break
                digest.update(chunk)
                yield chunk
        if digest.hexdigest() != sha256:
            raise err("UOEE-E4009", expected=sha256, actual=digest.hexdigest())

    def read_bytes(self, sha256: str) -> bytes:
        """Читает объект целиком с проверкой целостности."""
        return b"".join(self.open_verified(sha256))

    def exists(self, sha256: str) -> bool:
        """Проверяет наличие объекта."""
        return self.path_for(sha256).exists()

    def size(self, sha256: str) -> int:
        """Размер объекта в байтах."""
        return self.path_for(sha256).stat().st_size

    def list_objects(self) -> list[str]:
        """Список всех хешей объектов."""
        return sorted(p.name for p in self.root.rglob("*") if p.is_file() and len(p.name) == 64)

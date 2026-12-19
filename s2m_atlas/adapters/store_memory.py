"""In-memory adapter used by contract tests and replay harnesses."""
from __future__ import annotations


class MemoryStore:
    def __init__(self):
        self._sources: dict[str, dict[str, dict]] = {}
        self._packages: dict[str, dict] = {}

    def add_source(self, project: str, sha256: str, title: str, kind: str, text: str) -> bool:
        bucket = self._sources.setdefault(project, {})
        if sha256 in bucket:
            return False
        bucket[sha256] = {"title": title, "kind": kind, "text": text}
        return True

    def sources(self, project: str) -> list[dict]:
        return [{"sha256": k, **v} for k, v in sorted(self._sources.get(project, {}).items())]

    def save_package(self, project: str, payload: dict, version: int = 0) -> None:
        self._packages[project] = payload

    def load_package(self, project: str) -> dict | None:
        return self._packages.get(project)

"""SQLite adapter for the project store.  Domain code only sees this port."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

from ..core.canonical import canonical_json


class SQLiteStore:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS sources(
            project TEXT NOT NULL, sha256 TEXT NOT NULL, title TEXT, kind TEXT,
            text TEXT NOT NULL, PRIMARY KEY(project, sha256));
        CREATE TABLE IF NOT EXISTS packages(
            project TEXT PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL);
        """)

    def add_source(self, project: str, sha256: str, title: str, kind: str, text: str) -> bool:
        cur = self.db.execute(
            "INSERT OR IGNORE INTO sources(project,sha256,title,kind,text) VALUES(?,?,?,?,?)",
            (project, sha256, title, kind, text))
        self.db.commit()
        return cur.rowcount == 1

    def sources(self, project: str) -> list[dict]:
        rows = self.db.execute(
            "SELECT sha256,title,kind,text FROM sources WHERE project=? ORDER BY sha256", (project,)
        ).fetchall()
        return [{"sha256": r[0], "title": r[1], "kind": r[2], "text": r[3]} for r in rows]

    def save_package(self, project: str, payload: dict, version: int = 0) -> None:
        self.db.execute(
            "INSERT INTO packages(project,version,payload) VALUES(?,?,?) "
            "ON CONFLICT(project) DO UPDATE SET version=excluded.version,payload=excluded.payload",
            (project, version, canonical_json(payload)))
        self.db.commit()

    def load_package(self, project: str) -> dict | None:
        row = self.db.execute("SELECT payload FROM packages WHERE project=?", (project,)).fetchone()
        return json.loads(row[0]) if row else None

    def close(self) -> None:
        self.db.close()

"""Происхождение: цепочка хешей, tamper-evident (Test G)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

from backend.core.hashing import canonical_json, sha256_hex

GENESIS = "0" * 64


@dataclass(frozen=True)
class ProvEntry:
    """Запись происхождения с хешем цепочки."""

    id: str
    revision_id: str
    subject_uid: str | None
    subject_kind: str
    source_id: str | None
    native_locator: str | None
    operation_id: str | None
    agent: str
    actor: str
    ts: str
    prev_hash: str
    entry_hash: str

    def to_dict(self) -> dict[str, Any]:
        """Словарь для API и отчётов."""
        return {
            "id": self.id,
            "revision_id": self.revision_id,
            "subject_uid": self.subject_uid,
            "subject_kind": self.subject_kind,
            "source_id": self.source_id,
            "native_locator": self.native_locator,
            "operation_id": self.operation_id,
            "agent": self.agent,
            "actor": self.actor,
            "ts": self.ts,
            "prev_hash": self.prev_hash,
            "entry_hash": self.entry_hash,
        }


def entry_payload(entry: dict[str, Any]) -> dict[str, Any]:
    """Материал хеширования записи (без самих хешей)."""
    return {k: v for k, v in entry.items() if k not in {"entry_hash", "prev_hash"}}


def compute_entry_hash(prev_hash: str, entry: dict[str, Any]) -> str:
    """entry_hash = sha256(prev_hash + canonical(entry))."""
    return sha256_hex(prev_hash + canonical_json(entry_payload(entry)))


def build_chain(entries: Iterable[dict[str, Any]]) -> list[ProvEntry]:
    """Строит цепочку происхождения из записей без хешей."""
    chain: list[ProvEntry] = []
    prev = GENESIS
    for item in entries:
        digest = compute_entry_hash(prev, item)
        chain.append(ProvEntry(prev_hash=prev, entry_hash=digest, **item))
        prev = digest
    return chain


def verify_chain(entries: Iterable[dict[str, Any]]) -> tuple[bool, str | None]:
    """Проверяет целостность цепочки. Возвращает (валидна, первый сломанный id)."""
    prev = GENESIS
    for item in entries:
        expected = compute_entry_hash(prev, item)
        if item.get("entry_hash") != expected or item.get("prev_hash") != prev:
            return False, item.get("id")
        prev = expected
    return True, None

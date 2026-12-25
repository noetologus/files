"""Каноническая сериализация и хеширование (закон 3: детерминизм)."""
from __future__ import annotations

import hashlib
import json
from typing import Any, Iterable


def canonical_json(value: Any) -> str:
    """Каноническая JSON-форма: сортировка ключей, UTF-8, без whitespace-шума."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def sha256_hex(data: bytes | str) -> str:
    """SHA-256 в шестнадцатеричном виде."""
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def hash_canonical(value: Any) -> str:
    """SHA-256 от канонической JSON-формы."""
    return sha256_hex(canonical_json(value))


def hash_bytes(chunks: Iterable[bytes]) -> tuple[str, int]:
    """Потоковый SHA-256: возвращает (hex, размер)."""
    digest = hashlib.sha256()
    size = 0
    for chunk in chunks:
        digest.update(chunk)
        size += len(chunk)
    return digest.hexdigest(), size


def hash_lines(lines: Iterable[str]) -> str:
    """Хеш от отсортированных строк (LF-разделитель, UTF-8)."""
    return sha256_hex("\n".join(sorted(lines)).encode("utf-8"))


def canonical_rdf_digest(graph: Any) -> str:
    """Канонический дайджест RDF-датасета (изоморфизм blank nodes)."""
    from rdflib.compare import to_isomorphic

    return format(to_isomorphic(graph).graph_digest(), "x")


def short_hash(value: str, length: int = 12) -> str:
    """Короткий хеш для отображения в UI."""
    return value[:length]

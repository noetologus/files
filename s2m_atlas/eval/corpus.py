"""Golden corpus loader: 400 authored documents in 16 strata (TZ111 §10).

The registry is the single source of corpus text and ground truth.  Loading
validates the schema, the document count, every per-document hash and the corpus
hash, so a hand-edited JSON cannot silently drift from its expectations.
"""
from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from ..core.canonical import canonical_json

ROOT = Path(__file__).resolve().parents[2]
CORPUS_PATH = ROOT / "fixtures" / "golden_corpus.json"
SCHEMA = "u3ve.corpus/1.0"
EXPECTED_DOCUMENTS = 400
EXPECTED_STRATA = 16


class CorpusError(RuntimeError):
    pass


@lru_cache(maxsize=1)
def corpus() -> dict[str, Any]:
    data = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
    if data.get("schema") != SCHEMA:
        raise CorpusError(f"unsupported corpus schema: {data.get('schema')!r}")
    items = data.get("items")
    if not isinstance(items, dict) or len(items) != EXPECTED_DOCUMENTS:
        raise CorpusError(f"corpus must contain {EXPECTED_DOCUMENTS} documents")
    strata = data.get("strata") or []
    if len(strata) != EXPECTED_STRATA:
        raise CorpusError(f"corpus must contain {EXPECTED_STRATA} strata")
    for stratum in strata:
        got = sum(1 for rec in items.values() if rec["stratum"] == stratum["name"])
        if got != stratum["count"]:
            raise CorpusError(f"stratum {stratum['name']}: declared {stratum['count']}, found {got}")
    for gid, rec in items.items():
        digest = hashlib.sha256(rec["text"].encode("utf-8")).hexdigest()
        if digest != rec["sha256"]:
            raise CorpusError(f"{gid}: text does not match its sha256")
        if rec["id"] != gid:
            raise CorpusError(f"{gid}: id field {rec['id']!r} does not match the key")
    expected_hash = hashlib.sha256(
        canonical_json({gid: rec["text"] for gid, rec in items.items()}).encode("utf-8")
    ).hexdigest()
    if expected_hash != data.get("corpus_sha256"):
        raise CorpusError("corpus_sha256 does not match the documents")
    return data


def items() -> dict[str, Any]:
    return corpus()["items"]


def strata() -> list[dict[str, Any]]:
    return corpus()["strata"]


def corpus_sha256() -> str:
    return corpus()["corpus_sha256"]


def by_stratum(name: str) -> list[tuple[str, dict[str, Any]]]:
    return sorted((gid, rec) for gid, rec in items().items() if rec["stratum"] == name)

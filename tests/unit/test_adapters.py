"""The three storage/replay adapters behind the ports.

Each adapter is a small port implementation, so the tests cover the contract the
domain relies on: idempotent source add, package round-trip, and a replay miss
that refuses instead of calling a provider.
"""
from __future__ import annotations

import pytest

from s2m_atlas.adapters.llm_replay import ReplayLLM
from s2m_atlas.adapters.store_memory import MemoryStore
from s2m_atlas.adapters.store_sqlite import SQLiteStore
from s2m_atlas.core.errors import S2MError


@pytest.fixture(params=["memory", "sqlite"])
def store(request, tmp_path):
    if request.param == "memory":
        return MemoryStore()
    return SQLiteStore(tmp_path / "db" / "store.sqlite")


def test_add_source_is_idempotent_per_digest(store):
    assert store.add_source("p", "a" * 64, "doc", "txt", "text") is True
    assert store.add_source("p", "a" * 64, "doc", "txt", "text") is False
    assert store.add_source("p", "b" * 64, "doc2", "txt", "text2") is True
    rows = store.sources("p")
    assert [r["sha256"] for r in rows] == ["a" * 64, "b" * 64]
    assert rows[0]["title"] == "doc"


def test_sources_are_scoped_to_the_project(store):
    store.add_source("p", "a" * 64, "doc", "txt", "text")
    assert store.sources("other") == []


def test_package_round_trip_and_overwrite(store):
    assert store.load_package("p") is None
    store.save_package("p", {"value": 1}, version=1)
    assert store.load_package("p") == {"value": 1}
    store.save_package("p", {"value": 2}, version=2)
    assert store.load_package("p") == {"value": 2}


def test_sqlite_store_persists_across_instances(tmp_path):
    path = tmp_path / "store.sqlite"
    first = SQLiteStore(path)
    first.add_source("p", "a" * 64, "doc", "txt", "text")
    first.save_package("p", {"value": 1})
    first.close()
    second = SQLiteStore(path)
    assert second.sources("p")[0]["text"] == "text"
    assert second.load_package("p") == {"value": 1}
    second.close()


def test_replay_key_is_stable_and_ignores_extra_fields():
    request = {"role": "extract", "prompt_hash": "h", "model_id": "m",
               "model_version": "1", "params": {"t": 0}, "fragment_hashes": ["a"],
               "context": {"x": 1}, "unused": True}
    same = {k: v for k, v in request.items() if k != "unused"}
    assert ReplayLLM.key(request) == ReplayLLM.key(same)
    assert ReplayLLM.key(request) != ReplayLLM.key({**same, "role": "other"})


def test_replay_returns_a_cached_response_and_records_new_ones(tmp_path):
    cache = tmp_path / "cache" / "llm.json"
    adapter = ReplayLLM(cache)
    request = {"role": "extract", "prompt_hash": "h"}
    adapter.record(request, {"items": []})
    assert cache.is_file()
    assert adapter.complete(request) == {"items": []}
    reopened = ReplayLLM(cache)
    assert reopened.complete(request) == {"items": []}


def test_replay_refuses_a_miss_and_a_disabled_provider(tmp_path):
    adapter = ReplayLLM(tmp_path / "absent.json")
    with pytest.raises(S2MError) as exc:
        adapter.complete({"role": "extract"})
    assert exc.value.code == "E-REPLAY-MISS"
    live = ReplayLLM(tmp_path / "absent.json", replay=False)
    with pytest.raises(S2MError) as exc:
        live.complete({"role": "extract"})
    assert exc.value.code == "E-BUDGET"

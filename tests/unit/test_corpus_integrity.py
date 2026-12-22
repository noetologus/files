"""A hand-edited corpus cannot pass the loader: every check names its failure."""
from __future__ import annotations

import hashlib
import json

import pytest

from s2m_atlas.core.canonical import canonical_json
from s2m_atlas.eval import corpus as C


@pytest.fixture()
def corpus_copy(tmp_path, monkeypatch):
    data = json.loads(C.CORPUS_PATH.read_text(encoding="utf-8"))
    path = tmp_path / "corpus.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(C, "CORPUS_PATH", path)
    C.corpus.cache_clear()
    yield data, path
    C.corpus.cache_clear()


def _write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    C.corpus.cache_clear()


def test_the_shipped_corpus_loads_and_has_the_declared_shape():
    assert len(C.items()) == C.EXPECTED_DOCUMENTS
    assert len(C.strata()) == C.EXPECTED_STRATA
    assert len(C.corpus_sha256()) == 64
    assert len(C.by_stratum(C.strata()[0]["name"])) == C.strata()[0]["count"]


def test_a_wrong_schema_is_refused(corpus_copy):
    data, path = corpus_copy
    data["schema"] = "u3ve.corpus/0.9"
    _write(path, data)
    with pytest.raises(C.CorpusError, match="unsupported corpus schema"):
        C.corpus()


def test_a_short_corpus_is_refused(corpus_copy):
    data, path = corpus_copy
    data["items"].pop(next(iter(data["items"])))
    _write(path, data)
    with pytest.raises(C.CorpusError, match="450 documents"):
        C.corpus()


def test_a_missing_stratum_is_refused(corpus_copy):
    data, path = corpus_copy
    data["strata"].pop()
    _write(path, data)
    with pytest.raises(C.CorpusError, match="18 strata"):
        C.corpus()


def test_a_stratum_count_must_match_its_documents(corpus_copy):
    data, path = corpus_copy
    data["strata"][0]["count"] += 1
    _write(path, data)
    with pytest.raises(C.CorpusError, match="declared"):
        C.corpus()


def test_an_edited_text_breaks_its_own_hash(corpus_copy):
    data, path = corpus_copy
    gid = next(iter(data["items"]))
    data["items"][gid]["text"] += " дописано"
    _write(path, data)
    with pytest.raises(C.CorpusError, match="does not match its sha256"):
        C.corpus()


def test_a_renamed_key_is_refused(corpus_copy):
    data, path = corpus_copy
    gid = next(iter(data["items"]))
    data["items"][gid]["id"] = "G-999"
    _write(path, data)
    with pytest.raises(C.CorpusError, match="does not match the key"):
        C.corpus()


def test_a_consistent_edit_still_fails_the_corpus_hash(corpus_copy):
    data, path = corpus_copy
    gid = next(iter(data["items"]))
    rec = data["items"][gid]
    rec["text"] = rec["text"] + " дописано"
    rec["sha256"] = hashlib.sha256(rec["text"].encode("utf-8")).hexdigest()
    _write(path, data)
    with pytest.raises(C.CorpusError, match="corpus_sha256 does not match"):
        C.corpus()


def test_the_documented_hash_is_the_canonical_text_hash(corpus_copy):
    data, path = corpus_copy
    expected = hashlib.sha256(
        canonical_json({gid: rec["text"] for gid, rec in data["items"].items()}).encode("utf-8")
    ).hexdigest()
    assert expected == data["corpus_sha256"]

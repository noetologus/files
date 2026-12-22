"""Eval helpers and core utilities: mutations, ChangeSet, the LLM boundary.

These are the pieces that decide what a measurement and a rollback mean, so the
tests state the rule instead of the current output.
"""
from __future__ import annotations

import uuid

import pytest

from s2m_atlas.core import changeset as CS
from s2m_atlas.core import llm as L
from s2m_atlas.core.errors import S2MError
from s2m_atlas.core.models import ChangeSet, Locator, Source
from s2m_atlas.eval import mutate as M
from s2m_atlas.eval import measured as ME


def test_metamorphic_mutations_keep_the_semantic_numbers():
    text = "Насос даёт 5 бар. Расход 12 л/мин."
    assert M.reorder_sentences(text).split() != text.split()
    assert set(M.reorder_sentences(text).replace(".", "").split()) == set(text.replace(".", "").split())
    assert "Погода была ясной." in M.add_irrelevant(text)
    assert M.rename_symbols("x + x = y", {"x": "z"}) == "z + z = y"
    parts = M.split_documents(text)
    assert len(parts) == 2 and " ".join(parts).split() == text.split()
    assert M.split_documents("Одно предложение") == ["Одно предложение"]


def test_greedy_matching_pairs_one_to_one():
    expected = ["вода", "масса"]
    produced = ["вод", "масс", "лишнее"]
    same = lambda e, p: ME._stem(e) == ME._stem(p)
    tp, fp, fn, pairs = ME._greedy(expected, produced, same)
    assert tp == 2 and fp == 1 and fn == 0
    assert len(pairs) == 2


def test_precision_recall_treat_empty_classes_as_correct():
    # Nothing expected and nothing produced is a correct class, not a zero.
    assert ME._prf(0, 0, 0) == {"precision": 1.0, "recall": 1.0, "f1": 1.0}
    assert ME._prf(1, 1, 0)["precision"] == pytest.approx(0.5)
    assert ME._prf(1, 0, 1)["recall"] == pytest.approx(0.5)


def test_stem_compares_nouns_not_endings():
    assert ME._stem("вода") == ME._stem("воды")
    assert ME._stem("узел") == ME._stem("узлом")
    assert ME._stem("ВОДА") == ME._stem("вода")
    assert ME._stem("") == ""


def test_rank_orders_levels_and_ignores_garbage():
    assert ME._rank("L4") == 4 and ME._rank("L10") == 10
    assert ME._rank(None) == -1 and ME._rank("X4") == -1 and ME._rank("L") == -1


def test_validate_measurement_names_each_missing_field():
    errors = ME.validate_measurement({})
    assert any("run_id" in e for e in errors) and any("no measured trials" in e for e in errors)
    from s2m_atlas.math.wilson import interval
    lo, hi = interval(9, 10)
    good = {"run_id": "abc123", "corpus_sha256": "0" * 64, "trials": 10, "successes": 9,
            "counters": {"trials": 10, "frontier_successes": 9,
                         "entity_expected": 1, "entity_found": 1},
            "metrics": {"wilson_frontier": [lo, hi]}}
    assert ME.validate_measurement(good) == []
    drifted = {**good, "run_id": "test"}
    assert "run_id is not a measured run identifier" in ME.validate_measurement(drifted)


def _source(project: uuid.UUID) -> Source:
    return Source(id=uuid.uuid4(), project_id=project, uri="a", title="a",
                  sha256="0" * 64, acquired_at="2026-01-01T00:00:00Z")


def test_changeset_requires_the_current_base_version():
    state = CS.ProjectState(project_id="p")
    cs = ChangeSet(id=uuid.uuid4(), project_id=uuid.uuid4(), base_mir_version=3,
                   created_by="operator@1.0", reason="test")
    with pytest.raises(S2MError) as exc:
        CS.validate_changeset(state, cs)
    assert exc.value.code == "E-VERSION"


def test_changeset_applies_atomically_and_bumps_the_version():
    project = uuid.uuid4()
    state = CS.ProjectState(project_id=str(project))
    source = _source(project)
    cs = ChangeSet(id=uuid.uuid4(), project_id=project, base_mir_version=0,
                   created_by="operator@1.0", reason="add", additions=[source])
    out = CS.apply_changeset(state, cs)
    assert out.version == 1 and out.get(str(source.id)) is source
    assert state.version == 0 and state.objects == {}
    assert out.history[-1]["version"] == 1


def test_changeset_refuses_a_missing_update_target():
    project = uuid.uuid4()
    state = CS.ProjectState(project_id=str(project))
    cs = ChangeSet(id=uuid.uuid4(), project_id=project, base_mir_version=0,
                   created_by="operator@1.0", reason="upd",
                   updates=[{"id": str(uuid.uuid4()), "title": "x"}])
    with pytest.raises(S2MError) as exc:
        CS.apply_changeset(state, cs)
    assert exc.value.code == "E-REF"


def test_changeset_applies_an_update_and_a_supersession():
    project = uuid.uuid4()
    state = CS.ProjectState(project_id=str(project))
    old = _source(project)
    new = _source(project)
    cs = ChangeSet(id=uuid.uuid4(), project_id=project, base_mir_version=0,
                   created_by="operator@1.0", reason="edit",
                   additions=[old, new],
                   updates=[{"id": str(old.id), "title": "renamed"}],
                   supersessions=[{"old_id": str(old.id), "new_id": str(new.id)}])
    out = CS.apply_changeset(state, cs)
    assert out.get(str(old.id)).title == "renamed"
    assert out.get(str(old.id)).status == "superseded"


def test_changeset_refuses_a_missing_supersession_target():
    project = uuid.uuid4()
    state = CS.ProjectState(project_id=str(project))
    cs = ChangeSet(id=uuid.uuid4(), project_id=project, base_mir_version=0,
                   created_by="operator@1.0", reason="sup",
                   supersessions=[{"old_id": "a", "new_id": "b"}])
    with pytest.raises(S2MError) as exc:
        CS.apply_changeset(state, cs)
    assert exc.value.code == "E-REF"


def test_rollback_restores_the_snapshot_or_refuses():
    project = uuid.uuid4()
    state = CS.ProjectState(project_id=str(project))
    source = _source(project)
    cs = ChangeSet(id=uuid.uuid4(), project_id=project, base_mir_version=0,
                   created_by="operator@1.0", reason="add", additions=[source])
    after = CS.apply_changeset(state, cs)
    restored = CS.rollback(after, 0)
    assert restored.objects == {} and restored.version == 0
    with pytest.raises(S2MError) as exc:
        CS.rollback(after, 99)
    assert exc.value.code == "E-VERSION"


def test_llm_proposals_check_the_quote_against_the_raw_text():
    raw = "Насос даёт 5 бар."
    fragments = [{"id": "f1", "raw": raw}]
    good = {"fragment_id": "f1", "locator": {"start": 0, "end": 5, "quote": raw[0:5]}}
    no_span = {"fragment_id": "f1"}
    unknown = {"fragment_id": "f9", "locator": {"start": 0, "end": 5, "quote": raw[0:5]}}
    bad_quote = {"fragment_id": "f1", "locator": {"start": 0, "end": 5, "quote": "чужое"}}
    response = L.LLMResponse(items=[good, no_span, unknown, bad_quote],
                             unresolved=[{"question": "?"}])
    out = L.proposals(response, fragments=fragments)
    assert [i["fragment_id"] for i in out["accepted"]] == ["f1"]
    codes = [r["code"] for r in out["rejected"]]
    assert codes == ["E-LOC", "E-REF", "E-LOC"]
    assert out["status"] == "proposed" and out["direct_mir_write"] is False
    assert out["unresolved"] == [{"question": "?"}]

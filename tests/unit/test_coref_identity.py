"""S4 identity: ordinals, the merge decision and the ambiguity fallback."""
from __future__ import annotations

from datetime import datetime, timezone

from s2m_atlas.core.ids import project_id, uid
from s2m_atlas.core.models import Entity, IdentityCandidate
from s2m_atlas.s2m.context import Extraction
from s2m_atlas.s2m.s04_coref import identity_ambiguity, merge_decision, ordinal_key


def _extraction() -> Extraction:
    return Extraction(project_id=project_id("coref"),
                      acquired_at=datetime(2026, 1, 1, tzinfo=timezone.utc))


def _entity(name: str, kind: str = "object") -> Entity:
    return Entity.model_validate({
        "id": str(uid("p", "entity", name)),
        "project_id": str(project_id("coref")),
        "canonical_name": name,
        "kind": kind,
    })


def test_ordinal_key_reads_words_numbers_and_nothing():
    assert ordinal_key("первый насос") == "1"
    assert ordinal_key("второго насоса") == "2"
    assert ordinal_key("third pump") == "3"
    assert ordinal_key("№ 7") == "№7"
    assert ordinal_key("насос") is None


def test_merge_needs_two_signals_and_no_veto():
    pump, pump2 = _entity("насос"), _entity("Насос")
    strong = merge_decision(pump, pump2, exact_name=True, ordinal=True)
    assert strong["resolved"] is True and strong["score"] >= 0.75
    assert "canonical_name" in strong["positive"]

    single = merge_decision(pump, pump2, exact_name=True)
    assert single["resolved"] is False, "one signal is not enough"

    vetoed = merge_decision(pump, pump2, exact_name=True, ordinal=True, type_compatible=False)
    assert vetoed["resolved"] is False
    assert vetoed["negative"] == ["incompatible_type"]

    weak = merge_decision(pump, pump2, pronoun=True, context=True, period_mismatch=True)
    assert weak["resolved"] is False and "period_mismatch" in weak["negative"]


def test_identity_ambiguity_records_at_most_three_alternatives_once():
    ext = _extraction()
    entity = _entity("насос")
    candidates = [
        IdentityCandidate(entity_id=uid("p", "entity", f"c{i}"), canonical_name=f"c{i}",
                          score=0.5, positive=["head_lemma"])
        for i in range(5)
    ]
    identity_ambiguity(ext, entity, candidates)
    assert len(ext.ambiguities) == 1
    labels = [a.label for a in ext.ambiguities[0].alternatives]
    assert labels == ["c0", "c1", "c2", "unresolved"]
    assert ext.ambiguities[0].alternatives[-1].confidence == 0.0

    identity_ambiguity(ext, entity, candidates)
    assert len(ext.ambiguities) == 1, "the same entity is never recorded twice"

    identity_ambiguity(ext, _entity("клапан"), [])
    assert len(ext.ambiguities) == 1, "no candidates means no ambiguity"

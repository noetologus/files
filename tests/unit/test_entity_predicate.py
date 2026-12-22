"""An adjective predicate evaluates its subject; it does not add a participant."""
from __future__ import annotations

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.s2m.s07_quant import _predicate_adj_after


def _names(text: str) -> list[str]:
    pkg = analyze_texts("X", [("X", text)], tier="B")
    return [e.canonical_name for e in pkg.entities]


def test_an_evaluated_subject_is_dropped_when_another_participant_remains():
    assert _names("Напряжение в норме, отклонения незначительны.") == ["напряжение"]


def test_a_document_about_one_evaluated_property_still_names_it():
    assert _names("Отклонение незначительно.") == ["отклонение"]
    assert _names("Давление высокое.") == ["давление"]


def test_a_prepositional_state_is_not_an_evaluation():
    assert _names("Напряжение в норме.") == ["напряжение"]


def test_the_helper_matches_a_form_of_the_lemma():
    assert _predicate_adj_after("отклонение", "отклонения незначительны")
    assert not _predicate_adj_after("отклонение", "отклонения в норме")

"""Pipeline edges: tier downgrade, exact duplicates, near duplicates."""
from __future__ import annotations

from s2m_atlas.app.pipeline import analyze_texts

TEXT = ("Насос перекачивает 120 кг воды за 2 часа. "
        "Расход равен 60 кг/ч, масса равна расход умножить на время.")


def test_tier_a_without_a_provider_downgrades_and_says_so():
    pkg = analyze_texts("tier-a", [("A", TEXT)], tier="A")
    assert pkg.manifest.tier == "B"
    assert any(d.get("stage") == "TIER" and d.get("effective") == "B" for d in pkg.diagnostics)


def test_exact_duplicate_keeps_one_source_and_no_extra_fragments():
    once = analyze_texts("dup-1", [("A", TEXT)])
    twice = analyze_texts("dup-1", [("A", TEXT), ("B", TEXT)])
    assert len(twice.sources) == 2
    assert len(twice.fragments) == len(once.fragments)
    assert twice.sources[1].parent_source_ids == [twice.sources[0].id]
    assert twice.sources[1].independence_group_id == twice.sources[0].independence_group_id


def test_near_duplicate_is_linked_not_reanalysed():
    near = TEXT + " Погода была ясной."
    pkg = analyze_texts("near-1", [("A", TEXT), ("B", near)])
    assert len(pkg.sources) == 2
    assert pkg.sources[1].parent_source_ids == [pkg.sources[0].id]
    assert len(pkg.fragments) == len(analyze_texts("near-1", [("A", TEXT)]).fragments)


def test_distinct_texts_stay_independent():
    pkg = analyze_texts("indep-1", [("A", TEXT), ("B", "Склад хранит 30 ящиков.")])
    assert pkg.sources[1].parent_source_ids == []
    assert pkg.sources[0].independence_group_id != pkg.sources[1].independence_group_id

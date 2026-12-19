from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.core.guard import masked, scan


def test_dates_versions_urls_are_masked():
    text = "Версия v1.2.3 от 2024-01-01: https://example.test/2024/report"
    assert {f.kind for f in scan(text)} >= {"date", "version", "url"}
    assert "2024" not in masked(text)


def test_guarded_numbers_do_not_become_quantities():
    pkg = analyze_texts("guard", [("f", "Версия v1.2.3 выпущена 2024-01-01. Себестоимость 12 руб.")])
    assert [q.symbol for q in pkg.quantities] == ["unit_cost"]

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_sentence_order_does_not_change_frontier():
    from s2m_atlas.app.pipeline import analyze_texts
    from s2m_atlas.eval import fixtures as F
    base = analyze_texts("m1", [("a", F.F01)])
    reordered = analyze_texts("m2", [("b", ". ".join(reversed(F.F01.split(". "))))])
    assert base.models[0].ladder.frontier == reordered.models[0].ladder.frontier


def test_paraphrases_produce_nonzero_laws():
    from s2m_atlas.app.pipeline import analyze_texts
    from s2m_atlas.eval import fixtures as F
    for i, text in enumerate(F.F15[:4]):
        pkg = analyze_texts(f"m3-{i}", [("p", text)])
        assert pkg.formulas or pkg.models[0].ladder.frontier != "L0"


def test_fixture_registry_is_identical_for_both_contours():
    from s2m_atlas.eval import fixtures as F
    reg = json.loads((ROOT / "fixtures/registry.json").read_text())
    assert all(reg["fixtures"][fid]["text"] == text for fid, text in F.ALL.items())

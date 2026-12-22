"""M4 promotion rules: a formula is only accepted when its filters pass."""
from __future__ import annotations

from datetime import datetime, timezone

from s2m_atlas.core.ids import project_id, uid
from s2m_atlas.core.models import Formula, Quantity
from s2m_atlas.s2m.context import Extraction
from s2m_atlas.s2m.s11_formalize import _filter_report, formalize


def _extraction() -> Extraction:
    return Extraction(project_id=project_id("filters"),
                      acquired_at=datetime(2026, 1, 1, tzinfo=timezone.utc))


def _quantity(ext: Extraction, symbol: str, dim: dict, role: str = "quantity",
              grounded: bool = True) -> Quantity:
    q = Quantity(id=str(uid("p", "quantity", symbol)), project_id=ext.project_id,
                 attribute=symbol, symbol=symbol, role=role, dim=dim, grounded=grounded)
    ext.quantities.append(q)
    return q


def _var(name: str) -> dict:
    return {"op": "var", "name": name}


def _cand(lhs: str, ast: dict, symbols: list[Quantity], rhs: str = "expr") -> dict:
    return {"lhs": lhs, "rhs": rhs, "ast": ast, "law_type": "definition",
            "basis": "test", "symbols": symbols}


def test_equal_dimensions_pass_and_a_mismatch_is_named():
    ext = _extraction()
    length = {"L": 1}
    mass = {"M": 1}
    a = _quantity(ext, "a", length)
    b = _quantity(ext, "b", length)
    ok = _filter_report(_cand("a", _var("b"), [a, b]), ext)
    assert ok.passed is True and ok.reasons == []

    heavy = _quantity(ext, "c", mass)
    bad = _filter_report(_cand("a", _var("c"), [a, heavy]), ext)
    assert bad.passed is False
    assert "E-DIM" in bad.reasons


def test_an_ungrounded_symbol_blocks_m4():
    ext = _extraction()
    a = _quantity(ext, "a", {"L": 1})
    b = _quantity(ext, "b", {"L": 1}, grounded=False)
    report = _filter_report(_cand("a", _var("b"), [a, b]), ext)
    assert report.passed is False and "E-GROUND" in report.reasons


def test_numeric_constants_are_dimensionless_and_do_not_block_m4():
    ext = _extraction()
    a = _quantity(ext, "a", {"L": 1})
    report = _filter_report(
        _cand("a", {"op": "*", "args": [_var("2"), _var("a")]}, [a]), ext)
    assert report.passed is True, "a literal is a constant, not an unknown symbol"


def test_a_sum_of_incompatible_qualifiers_fails_f4():
    ext = _extraction()
    a = _quantity(ext, "a", {"L": 1})
    b = _quantity(ext, "b", {"L": 1})
    a.qualifiers.currency = "RUB"
    b.qualifiers.currency = "USD"
    report = _filter_report(
        _cand("a", {"op": "+", "args": [_var("a"), _var("b")]}, [a, b]), ext)
    assert report.f4 is False
    assert "E-DIM-Q" in report.reasons


def test_an_unknown_symbol_in_a_sum_fails_f4():
    ext = _extraction()
    a = _quantity(ext, "a", {"L": 1})
    report = _filter_report(
        _cand("a", {"op": "+", "args": [_var("a"), _var("ghost")]}, [a]), ext)
    assert report.f4 is False and report.passed is False


def test_a_self_reference_is_rejected_without_a_recurrence_cue():
    ext = _extraction()
    a = _quantity(ext, "a", {"L": 1})
    doubling = {"op": "*", "args": [_var("a"), _var("2")]}
    assert formalize_from(ext, _cand("a", doubling, [a], rhs="a * 2")) == []
    assert ext.rejected and ext.rejected[0]["reason"] == "E-SELF-REFERENCE"


def test_a_self_reference_with_a_recurrence_cue_is_accepted():
    ext = _extraction()
    a = _quantity(ext, "a", {"L": 1})
    a.sentence = "длина растёт рекуррентно: a = a * 2"
    doubling = {"op": "*", "args": [_var("a"), _var("2")]}
    accepted = formalize_from(ext, _cand("a", doubling, [a], rhs="a * 2"))
    assert len(accepted) == 1 and accepted[0].lhs == "a"
    assert ext.rejected == []


def formalize_from(ext: Extraction, cand: dict) -> list[Formula]:
    """Run `formalize` against one candidate without building a whole pipeline."""
    import s2m_atlas.s2m.s11_formalize as F
    original = F.law_candidates
    F.law_candidates = lambda _extraction: [cand]
    try:
        return F.formalize(ext)
    finally:
        F.law_candidates = original

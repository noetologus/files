"""Unit tests for the stage helpers that the pipeline sweep does not reach.

Each helper is a small decision function with a documented contract, so the
tests call it directly instead of hoping a text exercises the branch.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

import pytest

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.core.models import Quantity
from s2m_atlas.s2m import s03_syntax as SYN
from s2m_atlas.s2m import s04_coref as C
from s2m_atlas.s2m import s10_qualia as Q
from s2m_atlas.s2m import s11_formalize as F
from s2m_atlas.s2m.context import Extraction


def _extraction() -> Extraction:
    return Extraction(project_id=uuid.uuid4(), acquired_at=datetime(2026, 1, 1, tzinfo=timezone.utc))


def _ctx(ext: Extraction, text: str):
    from s2m_atlas.s2m.context import SentenceCtx
    from s2m_atlas.s2m.s00_ingest import ingest_text
    source, fragments, _ = ingest_text(ext.project_id, text, "doc", ext.acquired_at)
    ext.sources.append(source)
    ext.fragments.extend(fragments)
    ctx = SentenceCtx(fragment=fragments[0], text=text, start=0, end=len(text),
                      lang="ru", locale="ru")
    ext.sentences.append(ctx)
    return ctx


def _quantity(symbol: str, *, dim=None, role="quantity", value=None, bound=None,
              grounded=True) -> Quantity:
    return Quantity(id=uuid.uuid4(), project_id=uuid.uuid4(), attribute=symbol,
                    symbol=symbol, role=role,
                    dim=dim or {}, value=value, bound=bound, grounded=grounded,
                    sentence="s", provenance_ids=[uuid.uuid4()])


def test_chunks_skip_empty_pieces_and_keep_offsets():
    out = SYN.chunks("Давление в насосе, расход (масса) и путь")
    assert out and all(c.text.strip() for c in out)
    assert all(c.start <= c.end for c in out)
    assert len(out) >= 3


def test_chunks_read_an_ordinal_and_a_head():
    out = SYN.chunks("Второй насос подаёт воду")
    assert any(c.ordinal == "второй" for c in out)
    assert all(c.head for c in out)


def test_chunks_of_an_empty_sentence_are_empty():
    assert SYN.chunks("") == []
    assert SYN.chunks(" , ; : ") == []


def test_ordinal_key_maps_russian_and_number_forms():
    assert C.ordinal_key("первый насос") == "1"
    assert C.ordinal_key("второй насос") == "2"
    assert C.ordinal_key("насос №7") == "№7"
    assert C.ordinal_key("№7") == "№7"
    assert C.ordinal_key("пятый") is None
    assert C.ordinal_key("насос без номера") is None


def test_head_is_the_noun_after_or_before_the_ordinal():
    assert C._head("первый насос") == "насос"
    assert C._head("насос первый") == "насос"
    assert C._head("") is None


def test_candidate_scores_positive_and_negative_evidence():
    ext = _extraction()
    entity = ext.entity("насос:1", kind="насос")
    other = ext.entity("насос:1", kind="насос")
    strong = C.candidate(entity, other, exact_name=True, ordinal=True)
    assert strong.score >= 0.75 and "canonical_name" in strong.positive
    blocked = C.candidate(entity, other, exact_name=True, ordinal=True, type_compatible=False)
    assert blocked.score == 0.0 and "incompatible_type" in blocked.negative


def test_merge_decision_requires_two_positive_signals():
    ext = _extraction()
    entity = ext.entity("насос:1", kind="насос")
    other = ext.entity("насос:1", kind="насос")
    weak = C.merge_decision(entity, other, exact_name=True)
    assert weak["resolved"] is False and weak["status"] == "candidate"
    strong = C.merge_decision(entity, other, exact_name=True, stable_id=True)
    assert strong["resolved"] is True
    conflicted = C.merge_decision(entity, other, exact_name=True, stable_id=True,
                                  unit_compatible=False)
    assert conflicted["resolved"] is False and "incompatible_units" in conflicted["negative"]


def test_qualitative_patterns_become_grounded_constraints():
    text = ("Расход растёт с ростом давления. Давление пропорционально расходу. "
            "Мощность доминирует над расходом. Температура ограничивает расход. "
            "Температура падает с ростом расхода. Кроме расходов. "
            "Прибыль положительна.\n")
    pkg = analyze_texts("qualia", [("doc", text)], tier="B")
    kinds = {c.kind for c in pkg.constraints}
    assert {"monotone", "proportional", "dominant", "limit", "exclusive",
            "bounded"} <= kinds
    directions = {c.direction for c in pkg.constraints if c.kind == "monotone"}
    assert directions == {1, -1}
    assert any(c.unit for c in pkg.constraints if c.kind == "exclusive")
    for constraint in pkg.constraints:
        assert constraint.provenance_ids


def test_qualia_skips_a_phrase_that_is_only_a_quantity():
    ext = _extraction()
    ctx = _ctx(ext, "Стоимость положительна")
    assert Q._add(ext, ctx, "bounded", "стоимость", op=">", bound=0.0) is None
    assert Q._add(ext, ctx, "bounded", "   ", op=">", bound=0.0) is None
    assert Q._add(ext, ctx, "monotone", "давление", wrt="стоимость") is None


def test_filter_report_rejects_an_ungrounded_symbol():
    ext = _extraction()
    q = _quantity("x", grounded=False)
    ext.quantities.append(q)
    report = F._filter_report({"lhs": "y", "rhs": "x", "ast": {"op": "var", "name": "x"},
                               "symbols": [q]}, ext)
    assert report.passed is False and "E-GROUND" in report.reasons


def test_filter_report_rejects_a_dimension_mismatch():
    ext = _extraction()
    lhs = _quantity("y", dim={"L": 1})
    rhs = _quantity("x", dim={"T": 1})
    ext.quantities.extend([lhs, rhs])
    report = F._filter_report({"lhs": "y", "rhs": "x", "ast": {"op": "var", "name": "x"},
                               "symbols": [lhs, rhs]}, ext)
    assert report.passed is False and any(r.startswith("E-DIM") for r in report.reasons)


def test_filter_report_applies_the_economics_invariants():
    ext = _extraction()
    cost = _quantity("cost", role="cost", value=-5.0)
    revenue = _quantity("revenue", role="revenue", value=10.0)
    margin = _quantity("margin", role="margin", value=20.0)
    ext.quantities.extend([cost, revenue, margin])
    ast = {"op": "-", "args": [{"op": "var", "name": "revenue"},
                               {"op": "var", "name": "cost"}]}
    report = F._filter_report({"lhs": "margin", "rhs": "revenue-cost", "ast": ast,
                               "symbols": [cost, revenue, margin]}, ext)
    assert report.f2 is False
    assert any("cost<0" in r for r in report.reasons)
    assert any("margin>revenue" in r for r in report.reasons)


def test_filter_report_checks_a_ratio_bound_and_a_zero_price():
    ext = _extraction()
    ratio = _quantity("ratio", role="ratio", bound=1.5)
    ext.quantities.append(ratio)
    report = F._filter_report({"lhs": "ratio", "rhs": "x",
                               "ast": {"op": "var", "name": "ratio"},
                               "symbols": [ratio]}, ext)
    assert report.f2 is False and "E-INV:ratio" in report.reasons

    ext2 = _extraction()
    revenue = _quantity("revenue", role="revenue", value=100.0)
    price = _quantity("price", role="price", value=0.0)
    ext2.quantities.extend([revenue, price])
    report = F._filter_report({"lhs": "revenue", "rhs": "price",
                               "ast": {"op": "var", "name": "price"},
                               "symbols": [revenue, price]}, ext2)
    assert report.f3 is False and "E-LIM:revenue(price=0)" in report.reasons


def test_eval_ast_refuses_an_unknown_operator_and_an_ungrounded_arg():
    qmap = {"x": _quantity("x", dim={"L": 1})}
    assert F._eval_ast({"op": "sqrt", "args": [{"op": "var", "name": "x"}]}, qmap)[2] is False
    assert F._eval_ast({"op": "var", "name": "absent"}, qmap)[2] is False
    assert F._eval_ast({"op": "+"}, qmap)[2] is False


def test_eval_ast_multiplies_divides_and_powers_dimensions():
    qmap = {"x": _quantity("x", dim={"L": 1}), "t": _quantity("t", dim={"T": 1})}
    dim, _, ok = F._eval_ast({"op": "*", "args": [{"op": "var", "name": "x"},
                                                 {"op": "var", "name": "t"}]}, qmap)
    assert ok is True and dim == {"L": 1, "T": 1}
    dim, _, ok = F._eval_ast({"op": "/", "args": [{"op": "var", "name": "x"},
                                                 {"op": "var", "name": "t"}]}, qmap)
    assert ok is True and dim == {"L": 1, "T": -1}
    dim, _, ok = F._eval_ast({"op": "^", "args": [{"op": "var", "name": "x"},
                                                 {"op": "var", "name": "t"}]}, qmap)
    assert ok is True and dim == {"L": 1}


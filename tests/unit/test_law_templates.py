"""Law candidates: part-whole balance, role arithmetic and their deduplication."""
from __future__ import annotations

from datetime import datetime, timezone

from s2m_atlas.core.ids import project_id, uid
from s2m_atlas.core.models import Frame, Participant, Quantity
from s2m_atlas.s2m.context import Extraction
from s2m_atlas.s2m.law_templates import _role_q, _symbol_q, ensure_role_quantity, law_candidates


def _extraction() -> Extraction:
    return Extraction(project_id=project_id("laws"),
                      acquired_at=datetime(2026, 1, 1, tzinfo=timezone.utc))


def _quantity(ext: Extraction, symbol: str, role: str = "quantity") -> Quantity:
    q = Quantity(id=str(uid("p", "quantity", symbol)), project_id=ext.project_id,
                 attribute=symbol, symbol=symbol, role=role, grounded=True)
    ext.quantities.append(q)
    return q


def test_quantity_lookups_by_symbol_and_role():
    ext = _extraction()
    mass = _quantity(ext, "m", role="mass")
    assert _symbol_q(ext, "m") is mass
    assert _role_q(ext, "mass") is mass
    assert _symbol_q(ext, "absent") is None
    assert _role_q(ext, "absent") is None


def test_role_quantity_is_created_once_with_its_unit():
    ext = _extraction()
    speed = ensure_role_quantity(ext, "speed", "скорость 60 км/ч")
    assert speed.unit_raw == "km/h" and speed.unit_known is True
    assert ensure_role_quantity(ext, "speed") is speed
    assert len([q for q in ext.quantities if q.role == "speed"]) == 1


def test_part_whole_frame_becomes_one_balance_law():
    ext = _extraction()
    whole = _quantity(ext, "M")
    part_a = _quantity(ext, "m1")
    part_b = _quantity(ext, "m2")
    ext.frames.append(Frame(
        id=uid("p", "frame", "pw"), project_id=ext.project_id, predicate="part_whole",
        arity=3,
        participants=[Participant(role="whole", quantity_id=whole.id),
                      Participant(role="part1", quantity_id=part_a.id),
                      Participant(role="part2", quantity_id=part_b.id)],
    ))
    laws = law_candidates(ext)
    balance = [c for c in laws if c["basis"] == "part_whole"]
    assert len(balance) == 1
    assert balance[0]["lhs"] == "M" and balance[0]["rhs"] == "m1 + m2"
    assert balance[0]["ast"]["op"] == "+"
    assert [q.symbol for q in balance[0]["symbols"]] == ["M", "m1", "m2"]


def test_a_frame_without_a_whole_yields_no_law():
    ext = _extraction()
    part = _quantity(ext, "m1")
    ext.frames.append(Frame(
        id=uid("p", "frame", "partial"), project_id=ext.project_id, predicate="part_whole",
        arity=1, participants=[Participant(role="part1", quantity_id=part.id)],
    ))
    assert [c for c in law_candidates(ext) if c["basis"] == "part_whole"] == []


def test_the_same_law_is_not_offered_twice():
    ext = _extraction()
    whole = _quantity(ext, "M")
    part = _quantity(ext, "m1")
    frame = Frame(id=uid("p", "frame", "dup"), project_id=ext.project_id, predicate="part_whole",
                  arity=2,
                  participants=[Participant(role="whole", quantity_id=whole.id),
                                Participant(role="part1", quantity_id=part.id)])
    ext.frames.extend([frame, frame.model_copy(update={"id": uid("p", "frame", "dup2")})])
    laws = [c for c in law_candidates(ext) if c["basis"] == "part_whole"]
    assert len(laws) == 1

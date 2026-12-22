"""The latent queue keeps unresolved fragments and wakes them by trigger."""
from __future__ import annotations

from datetime import datetime, timezone

from s2m_atlas.core.ids import project_id, uid
from s2m_atlas.core.models import Trigger
from s2m_atlas.s2m.context import Extraction
from s2m_atlas.s2m.latent import activate, queue


def _extraction() -> Extraction:
    project = project_id("latent")
    return Extraction(project_id=project, acquired_at=datetime(2026, 1, 1, tzinfo=timezone.utc))


def _fragment(name: str):
    return uid("p", "fragment", name)


def test_queue_is_idempotent_per_fragment():
    ext = _extraction()
    first = queue(ext, _fragment("frag-1"))
    again = queue(ext, _fragment("frag-1"))
    assert first is again
    assert len(ext.latent) == 1
    assert first.signals == ["unresolved"]
    assert first.triggers[0].kind == "new_entity"


def test_queue_keeps_explicit_signals_and_triggers():
    ext = _extraction()
    item = queue(ext, _fragment("frag-2"), signals=["ambiguous-unit"],
                 triggers=[Trigger(kind="new_role", match={"source": "s-9"})])
    assert item.signals == ["ambiguous-unit"]
    assert item.triggers[0].match == {"source": "s-9"}


def test_activate_matches_only_the_event_that_fits():
    ext = _extraction()
    queue(ext, _fragment("frag-3"), triggers=[Trigger(kind="new_role", match={"source": "s-1"})])
    queue(ext, _fragment("frag-4"), triggers=[Trigger(kind="new_role", match={"source": "s-2"})])

    assert activate(ext, {"kind": "other"}, 1) == []
    assert activate(ext, {"kind": "new_role"}, 2) == [], "a partial match must not fire"

    fired = activate(ext, {"kind": "new_role", "source": "s-1", "reason": "document arrived"}, 3)
    assert len(fired) == 1
    assert fired[0].fragment_id == _fragment("frag-3")
    assert fired[0].activation_history[-1] == {
        "event": "activated", "kind": "new_role", "revision": "rev-3",
        "reason": "document arrived"}


def test_activate_is_idempotent_and_skips_foreign_kinds():
    ext = _extraction()
    item = queue(ext, _fragment("frag-5"), triggers=[Trigger(kind="new_entity", match={})])
    item.triggers.append(Trigger(kind="new_gap", match={}))

    assert activate(ext, {"kind": "new_entity"}, 4) == [item]
    assert len(item.activation_history) == 1
    assert activate(ext, {"kind": "new_gap"}, 5) == [item]
    assert [h["kind"] for h in item.activation_history] == ["new_entity", "new_gap"]

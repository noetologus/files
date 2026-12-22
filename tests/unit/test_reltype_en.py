"""R7.2: English qualitative constraints are typed, not guessed from Russian."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

import pytest

from s2m_atlas.s2m import s09_reltype as R
from s2m_atlas.s2m.context import Extraction, SentenceCtx
from s2m_atlas.s2m.s00_ingest import ingest_text


def _ctx(text: str) -> SentenceCtx:
    ext = Extraction(project_id=uuid.uuid4(),
                     acquired_at=datetime(2026, 1, 1, tzinfo=timezone.utc))
    source, fragments, _ = ingest_text(ext.project_id, text, "doc", ext.acquired_at)
    ext.sources.append(source)
    ext.fragments.extend(fragments)
    ctx = SentenceCtx(fragment=fragments[0], text=text, start=0, end=len(text),
                      lang="en", locale="en")
    ext.sentences.append(ctx)
    return ctx, ext


@pytest.mark.parametrize("text,sign", [
    ("Pressure grows with temperature", 1),
    ("Pressure increases with temperature", 1),
    ("Pressure falls with temperature", -1),
    ("Pressure decreases with temperature", -1),
    ("Pressure is proportional to temperature", 1),
    ("Pressure is inversely proportional to volume", -1),
])
def test_an_english_cue_sets_the_sign(text, sign):
    ctx, ext = _ctx(text)
    rels = R.extract_relations(ctx, ext)
    assert rels, text
    assert rels[0].sign == sign
    assert rels[0].causal_class.value == "associational"


def test_inverse_is_not_read_as_direct():
    ctx, ext = _ctx("Pressure is inversely proportional to volume")
    assert R.extract_relations(ctx, ext)[0].sign == -1


def test_an_english_causal_word_alone_stays_associational():
    ctx, ext = _ctx("Pressure increases temperature")
    rels = R.extract_relations(ctx, ext)
    assert rels[0].causal_class.value == "associational"
    assert rels[0].sign == 1

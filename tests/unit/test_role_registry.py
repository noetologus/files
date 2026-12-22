"""R7.1 / R7.3: the role registry is a table per language, and it refuses gaps."""
from __future__ import annotations

import pytest

from s2m_atlas.s2m.role_registry import (LANGS, ROLE_CUES, RoleUnavailable,
                                         classes_for, cue_role, normalize,
                                         parity_problems, require_role)


def test_thirty_language_class_pairs_resolve():
    pairs = 0
    for lang in LANGS:
        for cue, role in ROLE_CUES[lang].items():
            assert cue_role(cue, lang) == role
            pairs += 1
    assert pairs >= 30


def test_every_language_covers_the_same_classes():
    assert parity_problems() == []
    assert classes_for("ru") == classes_for("en") == classes_for("nl")
    assert len(classes_for("ru")) == 10


def test_a_foreign_word_does_not_fall_back_to_another_language():
    assert cue_role("pressure", "en") == "pressure"
    assert cue_role("pressure", "nl") is None
    assert cue_role("druk", "en") is None


def test_a_missing_cue_refuses_instead_of_guessing():
    with pytest.raises(RoleUnavailable):
        require_role("pression", "nl")
    with pytest.raises(RoleUnavailable):
        require_role("", "ru")
    assert require_role("давление", "ru") == "pressure"


def test_cues_are_normalized_and_the_soft_sign_is_folded():
    assert normalize("Давление") == "давление"
    assert normalize("объём") == normalize("объем")
    for lang in LANGS:
        for cue in ROLE_CUES[lang]:
            assert cue == normalize(cue)


def test_a_shared_cue_maps_to_one_class():
    for lang_a in LANGS:
        for lang_b in LANGS:
            if lang_a >= lang_b:
                continue
            for cue in set(ROLE_CUES[lang_a]) & set(ROLE_CUES[lang_b]):
                assert ROLE_CUES[lang_a][cue] == ROLE_CUES[lang_b][cue]

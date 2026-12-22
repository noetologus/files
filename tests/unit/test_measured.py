"""Measurement guards: a stored number must be derivable from its counters.

D28-04 forbids invented figures.  These tests prove the validators refuse a
result whose Wilson interval, counters or run id do not follow from the data.
"""
from __future__ import annotations

import json

from s2m_atlas.eval import measured
from s2m_atlas.eval.measured import (
    _greedy,
    _prf,
    _stem,
    main,
    run_corpus_measurement,
    validate_corpus_measurement,
    validate_measurement,
    wilson,
)


def test_wilson_brackets_the_point_estimate():
    lo, hi = wilson(8, 10)
    assert 0.0 <= lo < 0.8 < hi <= 1.0
    assert wilson(0, 0) == (0.0, 1.0)


def test_prf_of_an_absent_class_is_one_not_zero():
    assert _prf(0, 0, 0) == {"precision": 1.0, "recall": 1.0, "f1": 1.0}
    assert _prf(1, 1, 0)["precision"] == 0.5


def test_stem_ignores_case_and_vowels():
    assert _stem("Вода") == _stem("вод")
    assert _stem("узел") == _stem("узлом")


def test_greedy_matching_is_one_to_one():
    tp, fp, fn, pairs = _greedy(["a", "a"], ["a"], lambda x, y: x == y)
    assert (tp, fp, fn) == (1, 0, 1)
    assert pairs == [(0, 0)]


def _corpus_result() -> dict:
    return run_corpus_measurement(limit=2, strata=("simple_quant",))


def test_a_real_measurement_validates_and_records_its_strata():
    result = _corpus_result()
    assert result["documents"] == 2
    assert set(result["strata"]) == {"simple_quant"}
    assert validate_corpus_measurement(result) == []
    assert result["run_id"] not in ("", "test", "constant")


def test_tampered_wilson_interval_is_refused():
    result = _corpus_result()
    name = next(iter(result["strata"]))
    result["strata"][name]["entity_wilson"] = [0.0, 1.0]
    errors = validate_corpus_measurement(result)
    assert any("Wilson" in e for e in errors)


def test_missing_counters_and_bad_run_id_are_refused():
    result = _corpus_result()
    name = next(iter(result["strata"]))
    result["strata"][name]["trials"] = 0
    result["run_id"] = "test"
    result["strata"][name]["entity"].pop("f1")
    errors = validate_corpus_measurement(result)
    assert f"stratum {name} has no trials" in errors
    assert "run_id is not a measured run identifier" in errors
    assert any("no f1" in e for e in errors)


def test_an_empty_measurement_is_refused():
    errors = validate_corpus_measurement({})
    assert "missing run_id" in errors
    assert "missing total" in errors
    assert "no documents measured" in errors
    assert "no measured trials" in errors


def test_fixture_measurement_validator_checks_the_interval_and_counters():
    result = measured.run_measurement()
    assert validate_measurement(result) == []
    broken = json.loads(json.dumps(result))
    broken["successes"] = result["successes"] + 1
    broken["metrics"]["wilson_frontier"] = [0.0, 1.0]
    errors = validate_measurement(broken)
    assert "successes does not match counters.frontier_successes" in errors
    assert "Wilson interval is not derived from the reported counters" in errors


def test_cli_writes_the_artifact_and_refuses_an_empty_run(tmp_path, capsys):
    target = tmp_path / "corpus" / "measurement.json"
    code = main(["--limit", "1", "--strata", "simple_quant", "--write", str(target)])
    assert code == 0
    stored = json.loads(target.read_text(encoding="utf-8"))
    assert stored["documents"] == 1
    out = capsys.readouterr().out
    assert "wrote" in out
    assert stored["run_id"] in out and stored["corpus_sha256"] in out

    assert main(["--limit", "0"]) == 1
    assert "[INVALID] no documents measured" in capsys.readouterr().out


def test_the_stem_ignores_the_soft_sign():
    """The pipeline trims "сеть" to "сет"; the comparison must not punish that."""
    from s2m_atlas.eval.measured import _stem

    assert _stem("сеть") == _stem("сет") == "ст"
    assert _stem("путь") == _stem("пут") == "пт"
    assert _stem("моль") == _stem("мол")
    # The pipeline trims "клей" to "кле"; "й" is a semivowel, not a consonant.
    assert _stem("клей") == _stem("кле")
    assert _stem("труба") == _stem("труб")


def test_the_stem_still_separates_different_nouns():
    from s2m_atlas.eval.measured import _stem

    assert _stem("сеть") != _stem("семь")
    assert _stem("путь") != _stem("порт")
    assert _stem("труба") != _stem("труха")
    assert _stem("давление") != _stem("давность")


def test_the_artifact_ships_every_miss_not_only_the_sample(tmp_path):
    """R5.4: a reviewer can recheck any claim, so the full list ships with the count."""
    result = run_corpus_measurement(limit=40)
    assert len(result["misses_full"]) == result["miss_count"]
    assert len(result["misses"]) == min(40, result["miss_count"])
    assert result["misses_truncated"] == (result["miss_count"] > 40)
    assert validate_corpus_measurement(result) == []

    assert result["miss_count"] > 0, "the sample corpus must expose at least one miss"
    broken = dict(result, misses_full=result["misses_full"][:-1])
    assert "misses_full does not match miss_count" in validate_corpus_measurement(broken)

    path = tmp_path / "m.json"
    path.write_text(json.dumps(result), encoding="utf-8")
    assert json.loads(path.read_text(encoding="utf-8"))["miss_count"] == result["miss_count"]


def test_the_run_id_changes_with_the_limit_and_repeats_without_it():
    """R5.2: a run id names a run, so another corpus slice is another id."""
    from s2m_atlas.eval.measured import run_corpus_measurement

    two = run_corpus_measurement(limit=2)
    three = run_corpus_measurement(limit=3)
    again = run_corpus_measurement(limit=2)
    assert two["run_id"] != three["run_id"]
    assert two["run_id"] == again["run_id"]
    assert two["corpus_sha256"] == three["corpus_sha256"]

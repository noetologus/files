"""v28: golden corpus, honest metrics and the extraction rules they exposed.

The corpus is authored data, so these tests check the registry contract, the
measurement machinery and the specific defects the measurement found: identifier
numbers, head-noun attributes, cross-attribute contradictions and unit scaling.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.eval import corpus as C
from s2m_atlas.eval.measured import run_corpus_measurement, validate_corpus_measurement
from s2m_atlas.math.dim import dim_text, parse_unit

ROOT = Path(__file__).resolve().parents[2]


def run(text: str):
    return analyze_texts("test", [("doc", text)], tier="B")


def test_corpus_registry_contract():
    data = C.corpus()
    assert data["schema"] == "u3ve.corpus/1.0"
    assert data["kind"] == "authored"
    assert len(data["items"]) == 450
    assert len(data["strata"]) == 18
    assert all(row["count"] == 25 for row in data["strata"])
    assert "N/A" in data["provenance"]["human_verification"]


def test_corpus_hashes_and_freshness():
    proc = subprocess.run([sys.executable, "tools/build-golden-corpus.py", "--check"],
                          cwd=ROOT, capture_output=True, text=True)
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_corpus_measurement_is_derived_from_counters():
    result = run_corpus_measurement(limit=32)
    assert validate_corpus_measurement(result) == []
    assert len(result["run_id"]) == 24
    assert result["documents"] == 32
    total = result["total"]
    assert total["entity_tp"] + total["entity_fn"] > 0
    assert 0.0 <= total["entity"]["precision"] <= 1.0
    assert total["quantity_tp"] > 0


def test_g30_measures_the_bundled_corpus():
    from s2m_atlas.eval import gates
    result = gates.g30_golden()
    assert result["ok"], result["detail"]
    assert result["detail"]["documents"] == 450
    assert result["detail"]["strata"] == 18
    assert result["detail"]["corpus_kind"] == "authored"
    assert result["detail"]["entity_wilson"][0] <= result["detail"]["entity_wilson"][1]


def test_identifier_number_is_not_a_quantity():
    pkg = run("Насос 1 подаёт 40 м3/ч.")
    assert [(q.attribute, q.value) for q in pkg.quantities] == [("flow", 40.0)]
    assert [e.canonical_name for e in pkg.entities] == ["насос:1"]


def test_attribute_comes_from_the_unit_not_the_head_noun():
    pkg = run("Котёл выдаёт 250 кВт тепла.")
    quantity = pkg.quantities[0]
    assert quantity.attribute == "power"
    assert pkg.entities[0].canonical_name == "котел"


def test_lexical_cue_does_not_leak_to_the_next_value():
    pkg = run("Насос подаёт 40 м3/ч при напоре 32 м.")
    assert [(q.attribute, q.value) for q in pkg.quantities] == [("flow", 40.0), ("head", 32.0)]


def test_same_entity_same_attribute_contradicts():
    pkg = run("Насос 1 подаёт 40 м3/ч. Насос 1 подаёт 45 м3/ч.")
    conflicts = pkg.mir_snapshot.get("conflicts", [])
    assert len(conflicts) == 1
    left, right = (q for q in pkg.quantities)
    assert left.entity_id == right.entity_id
    assert left.attribute == right.attribute == "flow"


def test_different_attributes_do_not_contradict():
    pkg = run("Насос подаёт 40 м3/ч при напоре 32 м.")
    assert pkg.mir_snapshot.get("conflicts", []) == []


def test_units_of_the_same_dimension_agree():
    pkg = run("Котёл 1 выдаёт 250 кВт. Котёл 1 выдаёт 0.25 МВт.")
    assert pkg.mir_snapshot.get("conflicts", []) == []


@pytest.mark.parametrize("unit,expected", [
    ("m3/h", "flow"),
    ("bar", "pressure"),
    ("kWh", "energy"),
    ("Hz", "frequency"),
    ("rpm", "speed"),
    # t/ha is a rate in the closed taxonomy: the corpus class for "Урожай 42 т/га"
    # is rate, and "yield" was never one of the 45 classes.
    ("t/ha", "rate"),
    ("dB", "noise"),
])
def test_unit_table_resolves_dimensions(unit, expected):
    from s2m_atlas.s2m.roles import attribute_from_unit
    assert attribute_from_unit(unit) == expected
    assert parse_unit(unit).known is True


def test_corpus_units_are_all_known():
    for rec in C.items().values():
        for q in rec["expected"]["quantities"]:
            assert parse_unit(q["unit"]).known, (rec["id"], q["unit"])
            assert q["dim"] == dim_text(parse_unit(q["unit"]).dim)

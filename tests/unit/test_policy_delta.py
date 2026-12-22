"""R1.4: a policy delta is a per-document join, not a counter subtraction."""
from __future__ import annotations

import json

from s2m_atlas.eval.policy_delta import compare, manual_review


def _doc(gid, produced, tp, fp, fn, expected=("a",)):
    return {"id": gid, "stratum": "simple_quant", "expected": list(expected),
            "produced": list(produced), "entity_tp": tp, "entity_fp": fp, "entity_fn": fn}


def _dump(docs, rev="rev"):
    return {"schema": "u3ve.corpus.policy_delta/1.0", "rev": rev, "documents": docs}


def test_a_removed_false_positive_is_fixed():
    delta = compare(_dump([_doc("G-1", ["a", "b"], 1, 1, 0)]),
                    _dump([_doc("G-1", ["a"], 1, 0, 0)]))
    assert delta["totals"] == {"documents": 1, "fixed": 1, "broken": 0,
                               "changed": 0, "unchanged": 0}
    row = delta["documents"][0]
    assert row["removed"] == ["b"] and row["added"] == []
    assert row["verdict"] == "fixed"


def test_a_lost_true_positive_is_broken():
    delta = compare(_dump([_doc("G-2", ["a", "b"], 2, 0, 0)]),
                    _dump([_doc("G-2", ["a"], 1, 0, 1)]))
    assert delta["totals"]["broken"] == 1
    assert delta["documents"][0]["verdict"] == "broken"


def test_a_swap_with_equal_counters_is_changed_not_fixed():
    delta = compare(_dump([_doc("G-3", ["a", "b"], 1, 1, 0)]),
                    _dump([_doc("G-3", ["a", "c"], 1, 1, 0)]))
    assert delta["totals"]["changed"] == 1
    row = delta["documents"][0]
    assert row["added"] == ["c"] and row["removed"] == ["b"]


def test_an_identical_document_is_not_listed():
    delta = compare(_dump([_doc("G-4", ["a"], 1, 0, 0)]),
                    _dump([_doc("G-4", ["a"], 1, 0, 0)]))
    assert delta["documents"] == []
    assert delta["totals"]["unchanged"] == 1


def test_review_reads_broken_first_then_the_largest_fix():
    base = _dump([_doc("G-5", ["a"], 1, 0, 0), _doc("G-6", ["a", "b", "c"], 1, 2, 0),
                  _doc("G-7", ["a", "b"], 1, 1, 0)])
    cur = _dump([_doc("G-5", ["a", "x"], 1, 1, 0), _doc("G-6", ["a"], 1, 0, 0),
                 _doc("G-7", ["a"], 1, 0, 0)])
    review = manual_review(compare(base, cur), sample=2)
    assert [r["id"] for r in review] == ["G-5", "G-6"]


def test_documents_missing_from_one_side_are_skipped():
    delta = compare(_dump([_doc("G-8", ["a"], 1, 0, 0)]), _dump([]))
    assert delta["totals"]["documents"] == 0


def test_dump_corpus_keeps_per_document_evidence():
    from s2m_atlas.eval.policy_delta import dump_corpus

    dump = dump_corpus(limit=2)
    assert dump["schema"] == "u3ve.corpus.policy_delta/1.0"
    assert len(dump["documents"]) == 2
    row = dump["documents"][0]
    assert set(row) == {"id", "stratum", "expected", "produced",
                        "entity_tp", "entity_fp", "entity_fn"}


def test_cli_dump_and_diff_round_trip(tmp_path):
    from s2m_atlas.eval.policy_delta import main

    base = tmp_path / "base.json"
    cur = tmp_path / "cur.json"
    out = tmp_path / "delta.json"
    assert main(["dump", "--out", str(base), "--limit", "1", "--rev", "aaa"]) == 0
    assert main(["dump", "--out", str(cur), "--limit", "1", "--rev", "bbb"]) == 0
    assert main(["diff", str(base), str(cur), "--out", str(out), "--review", "3"]) == 0
    delta = json.loads(out.read_text(encoding="utf-8"))
    assert delta["baseline"] == "aaa" and delta["current"] == "bbb"
    assert delta["totals"]["documents"] == 1
    assert isinstance(delta["manual_review"], list)


def test_write_creates_parent_directories(tmp_path):
    from s2m_atlas.eval.policy_delta import write

    target = write(tmp_path / "a" / "b" / "delta.json", {"documents": []})
    assert target.is_file()
    assert json.loads(target.read_text(encoding="utf-8")) == {"documents": []}

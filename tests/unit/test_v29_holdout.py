"""v29.8: the holdout set and the defects it exposed."""
import json

from s2m_atlas.app.pipeline import analyze_texts
from s2m_atlas.eval.holdout import (EXPECTED_DOCUMENTS, MIN_CLASS, MIN_ENTITY,
                                    MIN_QUANTITY, fixture, run_holdout, validate_holdout)
from s2m_atlas.math.num import parse_number
from s2m_atlas.s2m.entity_policy import EntityClass, classify_with_reason
from s2m_atlas.s2m.s07_quant import _entity_noun as entity_noun, display_unit


def _pkg(text):
    return analyze_texts("t", [("f", text)])


def test_holdout_has_sixty_labelled_texts():
    doc = fixture()
    assert len(doc["items"]) == EXPECTED_DOCUMENTS
    ids = [item["id"] for item in doc["items"]]
    assert len(set(ids)) == EXPECTED_DOCUMENTS
    assert {item["lang"] for item in doc["items"]} == {"ru", "en", "nl"}
    for item in doc["items"]:
        assert item["entity"] and item["property"] and item["unit"] is not None
        assert item["class"] in {"object", "attribute", "process"}


def test_holdout_provenance_is_agent_and_says_so():
    doc = fixture()
    assert doc["annotator"].startswith("agent:")
    assert doc["independent_human_review"] is False
    assert "not a substitute for the human gate" in doc["note"]


def test_holdout_clears_its_own_thresholds():
    result = run_holdout()
    assert validate_holdout(result) == []
    assert result["total"]["entity"]["rate"] >= MIN_ENTITY
    assert result["total"]["class"]["rate"] >= MIN_CLASS
    assert result["total"]["quantity"]["rate"] >= MIN_QUANTITY


def test_holdout_reports_every_miss_with_its_reason():
    result = run_holdout()
    misses = {m["id"] for m in result["misses"]}
    assert misses <= {row["id"] for row in result["rows"]}
    for miss in result["misses"]:
        assert miss["reason"]
        assert not (miss["entity_ok"] and miss["class_ok"] and miss["quantity_ok"])


def test_holdout_refuses_an_edited_label_file(tmp_path, monkeypatch):
    import s2m_atlas.eval.holdout as H
    doc = json.loads(H.FIXTURE.read_text(encoding="utf-8"))
    doc["items"] = doc["items"][:3]
    path = tmp_path / "short.json"
    path.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(H, "FIXTURE", path)
    try:
        H.fixture()
    except ValueError as err:
        assert "60" in str(err)
    else:  # pragma: no cover
        raise AssertionError("a short holdout must be refused")


def test_composite_units_are_canonical_not_cyrillic():
    assert display_unit("т/ч") == "t/h"
    assert display_unit("об/мин") == "rpm"
    assert display_unit("л/ч") == "l/h"
    assert display_unit("кг/л") == "kg/l"
    assert display_unit("м3/ч") == "m3/h"
    pkg = _pkg("Конвейер перемещает 30 т/ч.")
    assert [q.unit_norm for q in pkg.quantities] == ["t/h"]


def test_dutch_dot_before_one_digit_is_decimal():
    assert parse_number("1.5", "nl")[0] == 1.5
    assert parse_number("1.200", "nl")[0] == 1200.0
    assert parse_number("1.200,50", "nl")[0] == 1200.5
    pkg = _pkg("De stroomsnelheid is 1.5 m/s.")
    assert [q.value for q in pkg.quantities] == [1.5]


def test_process_nouns_classify_in_all_three_languages():
    for word in ("поставка", "delivery", "installation", "levering", "installatie"):
        cls, reason = classify_with_reason(word)
        assert cls is EntityClass.PROCESS, word
        assert reason == "process_noun"


def test_a_latin_process_stays_an_entity():
    pkg = _pkg("Cost of delivery is 1200 rubles per pallet.")
    assert [e.canonical_name for e in pkg.entities] == ["delivery"]


def test_a_prepositional_carrier_is_the_entity():
    assert entity_noun("Давление в магистрали") == "магистраль"
    pkg = _pkg("Давление в магистрали 4 бар.")
    assert [e.canonical_name for e in pkg.entities] == ["магистраль"]


def test_a_measure_with_a_process_dependent_keeps_the_measure():
    # The corpus ground truth reads "Стоимость доставки" as the cost.
    assert entity_noun("Стоимость доставки") == "стоимость"
    assert entity_noun("Частота вращения") == "частота"

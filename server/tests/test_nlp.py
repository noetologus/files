import importlib.util

import pytest

from mathesis_api import nlp
from mathesis_api.language import MODEL_NAME


def model_present(lang: str) -> bool:
    return importlib.util.find_spec(MODEL_NAME[lang].replace("-", "_")) is not None


def test_russian_nouns_and_relations():
    if not model_present("ru"):
        pytest.skip("ru_core_news_sm is not installed")
    result = nlp.analyze("Газ увеличивает стоимость. Цена ограничивает спрос.", "ru")
    terms = {term["id"]: term for term in result["terms"]}
    assert "газ" in terms and "стоимость" in terms
    assert terms["газ"]["pos"] == "NOUN"
    relations = {(row["subject_lemma"], row["object_lemma"]): row for row in result["relations"]}
    assert relations[("газ", "стоимость")]["sign"] == 1
    assert relations[("цена", "спрос")]["sign"] == -1


def test_russian_adjective_does_not_become_the_term():
    if not model_present("ru"):
        pytest.skip("ru_core_news_sm is not installed")
    result = nlp.analyze("Новую систему обслуживает оператор.", "ru")
    terms = {term["id"] for term in result["terms"]}
    assert "система" in terms
    assert "новый" not in terms


def test_dutch_terms_and_relations():
    if not model_present("nl"):
        pytest.skip("nl_core_news_sm is not installed")
    result = nlp.analyze("De nieuwe installatie verhoogt de kosten. De vraag bepaalt de prijs.", "nl")
    terms = {term["id"] for term in result["terms"]}
    assert "installatie" in terms
    assert "kost" in terms
    relations = {(row["subject_lemma"], row["object_lemma"]) for row in result["relations"]}
    assert ("installatie", "kost") in relations


def test_units_and_directives_are_extracted():
    result = nlp.analyze("Мощность турбины 5 МВт.\n@param газ = 5 МВт", "ru")
    assert any(row["unit"] == "МВт" for row in result["units"])
    assert any(row["name"] == "газ" and row["unit"] == "МВт" for row in result["directives"])

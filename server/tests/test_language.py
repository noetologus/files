from mathesis_api.language import detect_language


def test_russian_is_detected_by_script():
    assert detect_language("Газ увеличивает стоимость. Цена ограничивает спрос.")[0] == "ru"


def test_dutch_is_detected_by_stopwords():
    lang, confidence = detect_language("De nieuwe installatie verhoogt de kosten. De vraag bepaalt de prijs.")
    assert lang == "nl"
    assert confidence > 0.5


def test_english_fallback():
    assert detect_language("The new system increases the cost. Demand determines the price.")[0] == "en"


def test_explicit_hint_wins():
    assert detect_language("Газ увеличивает стоимость.", "nl")[0] == "nl"

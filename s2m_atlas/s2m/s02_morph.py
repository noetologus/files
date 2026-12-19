"""S2: three-level morphology with explicit fallback confidence and C-value terms."""
from __future__ import annotations
import math
import re
from dataclasses import dataclass
from functools import lru_cache

from .text import words

NOUN_EXCEPTIONS = {
    "расстояние", "время", "число", "поле", "слово", "тело", "дело", "множество",
    "количество", "качество", "вещество", "хозяйство", "право", "зерно", "место",
    "окно", "общество", "значение", "уравнение", "условие", "сравнение",
    "скорость", "путь", "мощность", "стоимость", "возможность", "плотность",
    "вероятность", "часть", "поверхность", "область", "связь", "зависимость",
    "производительность", "пропускная", "напряжение", "давление", "энергия",
    "система", "системы", "системе", "систему", "системой", "систем",
    # Short nouns whose shape matches a verb or an adverb suffix: -ть infinitive,
    # -о adverb, -ал past tense, -ит verb.  Lexicon gap, not domain knowledge.
    "сеть", "сети", "сетью", "свет", "света", "свете", "сила", "силы", "силе",
    "силу", "силой", "дерево", "дерева", "дереве", "топливо", "топлива",
    "топливе", "изделие", "изделия", "изделии", "терминал", "терминала",
    "терминале", "персонал", "персонала", "дебит", "дебита", "поток", "потока",
}
ADVERB_EXCEPTIONS = {"навстречу", "всегда", "быстро", "сильно", "примерно", "почти", "только", "обычно"}
INTRO_STOP = {"итоге", "кстати", "целом", "общем", "частности", "примеру", "сожалению", "сути", "самом", "деле", "наконец", "во-первых", "во-вторых", "следовательно", "однако", "итак", "впрочем", "действительно", "безусловно", "конечно"}
PRONOUNS = {"мой", "моя", "мое", "мои", "твой", "твоя", "твое", "твои", "наш", "наша", "наше", "наши", "ваш", "ваша", "ваше", "ваши", "свой", "своя", "свое", "свои", "его", "ее", "их", "этот", "эта", "это", "эти", "тот", "та", "те"}


def is_stop_word(token: str) -> bool:
    return token.lower().replace("ё", "е") in INTRO_STOP | PRONOUNS
ADJ_SUFFIXES = ("ый", "ий", "ой", "ая", "яя", "ое", "ее", "ые", "ие", "ого", "ому", "ыми", "ими", "ую", "юю")
VERB_SUFFIXES = ("ться", "тся", "ть", "ет", "ют", "ит", "ат", "ят", "ал", "ил", "ла", "ло", "ли", "ет", "ует", "ает")
ADV_SUFFIXES = ("о", "е", "ски", "ому", "ему")
EN_FUNCTION = {"the", "a", "an", "and", "or", "of", "to", "in", "on", "at", "by", "from", "as", "that", "this", "it", "be", "is", "are", "was", "were", "for", "with", "between", "after", "before", "two", "most", "not", "no"}
EN_ADJ = {"first", "second", "third", "fourth", "at", "least", "most"}
EN_NOUNS = {"distance", "path", "speed", "body", "time", "goal", "meeting", "hour", "hours", "point", "points", "temperature", "power", "capacity", "volume", "price", "cost", "revenue", "margin", "demand", "unit", "value", "quantity", "constraint", "equation", "model", "data", "table", "line", "shift", "shifts", "night", "store", "glass", "supplier", "company", "equipment", "site"}
EN_VERBS = {"consists", "equals", "equal", "occurs", "minimize", "maximize", "supplies", "delivers", "produces", "consumes", "moves", "increases", "decreases", "grows", "falls", "contains", "depends", "measures", "transfers", "controls", "requires"}


@dataclass(frozen=True)
class TokenInfo:
    token: str
    lemma: str
    pos: str
    confidence: float
    fallback: bool
    level: int = 3

    @property
    def pos_conf(self) -> float:
        return self.confidence


@lru_cache(maxsize=16384)
def analyse(token: str) -> TokenInfo:
    low = token.lower().replace("ё", "е")
    if low in NOUN_EXCEPTIONS:
        return TokenInfo(token, low, "noun", 0.99, False, 1)
    if low in INTRO_STOP or low in PRONOUNS:
        return TokenInfo(token, low, "other", 0.99, False, 1)
    if low in ADVERB_EXCEPTIONS:
        return TokenInfo(token, low, "adverb", 0.99, False, 1)
    if low in EN_FUNCTION:
        return TokenInfo(token, low, "other", 0.95, False, 1)
    if low in EN_ADJ:
        return TokenInfo(token, low, "adj", 0.90, False, 1)
    if low in EN_VERBS or (len(low) > 3 and low.endswith(("ize", "ise", "ify"))):
        return TokenInfo(token, low, "verb", 0.85, False, 1)
    if low in EN_NOUNS or (len(low) > 4 and low.endswith(("ance", "ence", "tion", "ment", "ness", "ity", "ship"))):
        return TokenInfo(token, low, "noun", 0.85, False, 1)
    if len(low) > 5 and low.endswith(("ение", "ание", "яние")):
        # Verbal nouns: adjectives in this shape end in -енный, not -ение.
        return TokenInfo(token, low, "noun", 0.75, False)
    if low.endswith(ADJ_SUFFIXES):
        return TokenInfo(token, low, "adj", 0.50, True)
    if low.endswith(("ость", "есть", "ность")):
        return TokenInfo(token, low, "noun", 0.50, True)
    if low.endswith(VERB_SUFFIXES) and len(low) > 3:
        return TokenInfo(token, low, "verb", 0.50, True)
    if low.endswith(ADV_SUFFIXES) and len(low) > 4 and not low.endswith(("ние", "тие", "ье")):
        return TokenInfo(token, low, "adverb", 0.50, True)
    if low.endswith(("а", "я", "ы", "и", "ь", "й", "о", "е", "у", "ю")):
        return TokenInfo(token, low, "noun", 0.50, True)
    if re.fullmatch(r"[а-яё]+", low) and len(low) >= 3:
        return TokenInfo(token, low, "noun", 0.45, True)
    return TokenInfo(token, low, "other", 0.35, True)


def lemma_noun(token: str) -> str:
    low = token.lower().replace("ё", "е")
    if low.endswith(("ние", "тие", "ье", "ие")):
        return low
    for suffix in ("ами", "ями", "ов", "ев", "ей", "ам", "ям", "ах", "ях", "ой", "ей",
                   "ую", "юю", "а", "я", "ы", "и", "у", "ю", "е", "о"):
        if low.endswith(suffix) and len(low) - len(suffix) >= 3:
            return low[:-len(suffix)]
    return low


def head_noun(phrase: str) -> str | None:
    """Return the governing noun of an adjective/noun phrase; adjectives are never heads."""
    infos = [analyse(t) for t in words(phrase)]
    nouns = [i for i in infos if i.pos == "noun"]
    if not nouns:
        return None
    return lemma_noun(nouns[-1].lemma)


def lemmatize(token: str) -> str:
    return analyse(token).lemma


def extract_terms(sentences: list[str], min_count: int = 1) -> list[dict]:
    counts: dict[str, dict] = {}
    for sent in sentences:
        for tok in words(sent):
            if len(tok) < 3 or is_stop_word(tok):
                continue
            info = analyse(tok)
            if info.pos in ("adj", "adverb", "other"):
                continue
            key = lemma_noun(info.lemma) if info.pos == "noun" else info.lemma
            rec = counts.setdefault(key, {"term": key, "pos": info.pos, "count": 0,
                                          "fallback": info.fallback, "confidence": info.confidence})
            rec["count"] += 1
            if info.confidence > rec["confidence"]:
                rec["pos"], rec["confidence"], rec["fallback"] = info.pos, info.confidence, info.fallback
    terms = list(counts.values())
    # C-value: frequency minus nested occurrences, clipped at zero, normalised.
    for t in terms:
        nested = [u["count"] for u in terms if u is not t and len(u["term"]) > len(t["term"]) and t["term"] in u["term"]]
        cv = math.log2(max(2, len(t["term"]))) * (t["count"] - (sum(nested) / len(nested) if nested else 0))
        t["cvalue"] = max(0.0, cv)
    max_cv = max((t["cvalue"] for t in terms), default=0.0) or 1.0
    for t in terms:
        t["spec"] = min(1.0, max(0.0, t["cvalue"] / max_cv))
    # Model-bearing terms are never dropped by frequency; only the background is capped.
    model_bearing = [t for t in terms if t["pos"] in ("noun", "verb")]
    background = sorted([t for t in terms if t not in model_bearing], key=lambda x: -x["spec"])[:500]
    return sorted(model_bearing + background, key=lambda x: (-x["spec"], x["term"]))

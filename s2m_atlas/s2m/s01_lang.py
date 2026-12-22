"""S1: per-sentence language, locale and transliteration alternatives."""
from __future__ import annotations
import re
from dataclasses import dataclass

RU_STOP = {"и", "в", "во", "не", "что", "он", "на", "я", "с", "со", "как", "а", "то", "все", "она", "так", "его", "но", "да", "ты", "к", "у", "же", "вы", "за", "бы", "по", "только", "ее", "мне", "было", "вот", "от", "меня", "еще", "нет", "о", "из", "ему", "теперь", "когда", "даже", "ну", "вдруг", "ли", "если", "уже", "или", "ни", "быть", "был", "него", "до", "вас", "нибудь", "опять", "уж", "вам", "ведь", "там", "потом", "себя", "ничего", "ей", "может", "они", "тут", "где", "есть", "надо", "ней", "для", "мы", "тебя", "их", "чем", "была", "сам", "чтоб", "без", "будто", "чего", "раз", "тоже", "себе", "под", "будет", "ж", "тогда", "кто", "этот", "того", "потому", "этого", "какой", "совсем", "ним", "здесь", "этом", "один", "почти", "мой", "тем", "чтобы", "нее", "были", "куда", "зачем", "всех", "никогда", "можно", "при", "наконец", "два", "об", "другой", "хоть", "после", "над", "больше", "тот", "через", "эти", "нас", "про", "всего", "них", "какая", "много", "разве", "три", "эту", "моя", "впрочем", "хорошо", "свою", "этой", "перед", "иногда", "лучше", "чуть", "том", "нельзя", "такой", "им", "более", "всегда", "конечно", "всю", "между"}
EN_STOP = {"the", "a", "an", "and", "or", "of", "to", "in", "is", "are", "was", "were", "for", "with", "on", "at", "by", "from", "as", "that", "this", "it", "be", "not", "no", "after", "before", "between", "two", "first", "second", "equals", "goal", "minimize", "maximize"}
NL_STOP = {"de", "het", "een", "van", "en", "is", "zijn", "wordt", "worden", "met",
           "voor", "op", "bij", "per", "naar", "door", "om", "te", "dat", "dit",
           "niet", "als", "ook", "meer", "tot", "uit", "over", "onder", "tussen",
           "na", "tijdens", "jaarlijks", "maandelijks", "dagelijks", "bedraagt",
           "levert", "heeft", "kan", "moet", "deze", "die", "er", "geen", "was",
           "waren", "hebben", "gebruikt", "bedraagt"}
# Words that are Dutch and not English: a Dutch sentence carries several of
# them, while an English one carries none.
NL_STRONG = {"de", "het", "een", "van", "wordt", "worden", "zijn", "niet", "geen",
             "bij", "voor", "naar", "door", "om", "dat", "dit", "deze", "die",
             "tijdens", "jaarlijks", "maandelijks", "dagelijks", "wekelijks",
             "bedraagt", "levert", "heeft", "hebben", "gebruikt"}
from .nl_morph import NL_NOUNS

TRANSLIT = re.compile(r"(shch|zh|kh|ts|ya|yu|ost'|enie|nost'|skiy|skii)", re.I)


@dataclass(frozen=True)
class LangResult:
    lang: str
    locale: str
    cyrillic: int
    latin: int
    translit_suspect: bool
    mixed_script: bool


def detect(text: str) -> LangResult:
    cyr = len(re.findall(r"[А-Яа-яЁё]", text))
    lat = len(re.findall(r"[A-Za-z]", text))
    words = re.findall(r"[A-Za-zА-Яа-яЁё]+", text.lower())
    ru_score = sum(w in RU_STOP for w in words) + (1 if cyr else 0)
    en_score = sum(w in EN_STOP for w in words) + (1 if lat and not cyr else 0)
    nl_score = (sum(w in NL_STOP for w in words)
                + 2 * sum(w in NL_STRONG for w in words)
                + sum(w in NL_NOUNS for w in words))
    translit = bool(lat and cyr == 0 and TRANSLIT.search(text))
    if cyr and lat and min(cyr, lat) / max(cyr, lat) > 0.2:
        return LangResult("mixed", "ambiguous", cyr, lat, translit, True)
    if cyr >= lat and cyr > 0:
        return LangResult("ru", "ru", cyr, lat, translit, False)
    if lat > 0:
        if translit or ru_score > en_score:
            return LangResult("ru", "en", cyr, lat, True, False)
        if nl_score > en_score:
            return LangResult("nl", "nl", cyr, lat, False, False)
        return LangResult("en", "en", cyr, lat, False, False)
    return LangResult("unknown", "ambiguous", cyr, lat, False, False)

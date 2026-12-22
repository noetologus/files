"""One decision table for entity identity (K1).

A document names one thing; everything else it mentions is a qualifier of that
thing.  Before v29 that decision lived in three places: an archetype lookup, a
prefix list in `s07_quant` and an attribute class table in `taxonomy`.  The
answer is the same today; it is now given by one function so a change is a
change in one place and can be measured on the corpus.
"""
from __future__ import annotations

import json
from enum import Enum
from pathlib import Path

from .archetypes import role_for
from .s02_morph import analyse
from .lemmas import is_known
from .taxonomy import _class_of_word


class EntityClass(str, Enum):
    OBJECT = "object"
    ATTRIBUTE = "attribute"
    PLACE = "place"
    SOURCE = "source"
    MEDIUM = "medium"
    PROCESS = "process"
    CONTAINER = "container"
    GLOSS = "gloss"
    ORDINAL_INSTANCE = "ordinal_instance"
    STABLE_ID = "stable_id"


# A property stem that no archetype covers: "теплоёмкость", "влажность".
PROPERTY_PREFIXES = ("теплоемк", "влажн", "толщин", "частот", "срок", "ресурс",
                     "стоимост", "потер", "диаметр", "плотност", "нагрузк",
                     "производительност", "объем", "ток", "глубин",
                     "diameter", "thickness", "density", "tolerance", "depth",
                     "vochtig", "dikte", "snelheid", "spanning", "gewicht")

# A measure noun names the quantity, not the thing that carries it.
MEASURE_NOUNS = ("дол", "уровен", "показател", "брак", "норм", "задержк", "порядк",
                 "head", "efficiency",
                 "срабатывани", "выдач", "окупаемост", "дисконтировани", "сечени",
                 "диапазон", "затрат", "издержк", "численност", "количеств",
                 "продолжительн", "интенсивност", "надежност", "загрузк")

# Nouns that look like properties but name a thing.
THING_NOUNS = ("остат", "парти", "недостач", "профицит", "пут")

# A process noun is a qualifier: "вращение", "испытание", "поставка".
PROCESS_NOUNS = ("вращени", "испытани", "измерени", "эксплуатаци", "обслуживани",
                 "производств", "поставк", "доставк", "обработк", "монтаж", "наладк",
                 "работ", "ремонт", "хранени", "перевозк", "погрузк", "разгрузк",
                 "обучени", "внедрени", "контрол", "учет", "учёт", "расчет", "расчёт",
                 "потреблени", "проектировани", "строительств", "движени", "течени")
# Latin process nouns classify as processes but never filter a candidate out:
# the Russian list doubles as a candidate filter in s07, and "levering" is a
# legitimate entity there.
PROCESS_NOUNS_LATIN = ("deliver", "install", "inspect", "maintain", "repair",
                       "transportation", "storage", "commission", "procurement",
                       "shipment", "assembly", "production", "testing",
                       "levering", "installatie", "onderhoud", "montage", "vervoer",
                       "opslag", "inspectie", "reparatie", "productie", "assemblage")

# "долг" is a thing; the measure-noun prefix "дол" would otherwise swallow it.
_THING_EXCEPTIONS = ("долг",)


def classify_with_reason(name: str) -> tuple[EntityClass, str]:
    """Return the class of a name and the rule that produced it.

    The reason is part of the answer, not debug output: a reader who disagrees
    with a class needs the rule to argue with, and the UI shows both.
    """
    text = (name or "").strip().lower()
    if not text:
        return EntityClass.OBJECT, "empty"
    if text.startswith(_THING_EXCEPTIONS):
        return EntityClass.OBJECT, "thing_exception"
    if text.startswith(THING_NOUNS):
        return EntityClass.OBJECT, "thing_noun"
    if text.startswith(PROPERTY_PREFIXES):
        return EntityClass.ATTRIBUTE, "property_prefix"
    if text.startswith(MEASURE_NOUNS):
        return EntityClass.ATTRIBUTE, "measure_noun"
    if _class_of_word(text) is not None:
        return EntityClass.ATTRIBUTE, "taxonomy_class"
    if role_for(text) != "quantity":
        return EntityClass.ATTRIBUTE, "archetype_quantity"
    if text.startswith(PROCESS_NOUNS) or text.startswith(PROCESS_NOUNS_LATIN):
        return EntityClass.PROCESS, "process_noun"
    return EntityClass.OBJECT, "default_object"


def classify(name: str) -> EntityClass:
    """Return the class of a name.  Order matters: a thing beats a process."""
    return classify_with_reason(name)[0]


# Prepositions and particles that an ordinal pattern can pick up as a head:
# "во вторник 92" is a day, not the second object.
INSTANCE_BLOCKLIST = ("во", "в", "на", "за", "из", "от", "до", "по", "при", "для",
                      "под", "над", "без", "через", "с", "к", "у", "о", "об",
                      "per", "the", "and", "for", "from", "with", "over",
                      "under", "of", "to", "in", "at", "by", "on")

# A medium, an event and a metadata noun are qualifiers, not objects.  The
# lists are data (`fixtures/mediums.json`, `events.json`, `containers.json`),
# and the constants below are the fallback for a tree without those files.
MEDIUM_NOUNS = ("воздух", "пар", "газ", "дым", "пыль")
EVENT_NOUNS = ("обед", "перерыв", "совещание", "движени")

META_NOUNS = ("страниц", "документ", "файл", "строк", "таблиц", "рисунок",
              "приложени", "раздел", "пункт", "схем", "контекст", "указани",
              "пояснени", "комментари", "состояни", "услови")

_FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
_LEXICONS: dict[str, tuple[str, ...]] | None = None


def _lexicons() -> dict[str, tuple[str, ...]]:
    """Load the qualifier lexicons once, falling back to the constants."""
    global _LEXICONS
    if _LEXICONS is not None:
        return _LEXICONS
    loaded = {"medium": MEDIUM_NOUNS, "event": EVENT_NOUNS, "meta": META_NOUNS}
    for kind, name in (("medium", "mediums"), ("event", "events"), ("meta", "containers")):
        path = _FIXTURES / f"{name}.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            words = tuple(str(item["lemma"]).lower().replace("ё", "е")
                          for item in data[name])
            if words:
                loaded[kind] = words
        except (OSError, ValueError, KeyError, TypeError):
            continue
    _LEXICONS = loaded
    return loaded


def is_instance_head(name: str) -> bool:
    """Whether an ordinal may name an instance of this head.

    "Насос 1" is a second object; "во вторник 92 МВт·ч" is a day of the week and
    "per 0.02" is not a noun at all.  The decision needs the morphology, not a
    list of words: a head qualifies when it is a Cyrillic noun the table knows,
    or a lemma of the corpus dictionary.
    """
    text = (name or "").strip().lower().replace("ё", "е")
    if len(text) < 3 or text in INSTANCE_BLOCKLIST or text.startswith(META_NOUNS):
        return False
    if text.isascii():
        # The Cyrillic morphology says nothing about a Latin word; a Latin
        # content word after an ordinal is still the object it names.
        return True
    info = analyse(text)
    if info.pos != "noun":
        return False
    return info.confidence >= 0.5 or is_known(text)


def is_nonparticipant(name: str) -> bool:
    """A medium, an event or a metadata noun: named, but never the object."""
    stem = (name or "").strip().lower().replace("ё", "е")
    if not stem:
        return False
    lex = _lexicons()
    return stem.startswith(lex["medium"] + lex["event"] + lex["meta"])


def is_measure(name: str) -> bool:
    """A quantity that a sentence measures, as opposed to a thing it is about.

    Narrower than `is_property`: an economic class word is a thing the corpus
    names even when the attribute table tags it as a ratio or a time.  Only a
    physical or economic archetype, or an explicit property stem, makes a word
    a measure.
    """
    text = (name or "").strip().lower()
    if not text:
        return False
    if text.startswith(_THING_EXCEPTIONS) or text.startswith(THING_NOUNS):
        return False
    return (role_for(text) != "quantity" or text.startswith(PROPERTY_PREFIXES)
            or text.startswith(MEASURE_NOUNS))


def is_property(name: str) -> bool:
    """A qualifier that may become a participant only when nothing else is named."""
    return classify(name) is EntityClass.ATTRIBUTE


def is_participant(name: str) -> bool:
    return not is_property(name)


def is_process(name: str) -> bool:
    return classify(name) is EntityClass.PROCESS

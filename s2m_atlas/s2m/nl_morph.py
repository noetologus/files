"""Dutch morphology: a closed lexicon, a lemma index and a Snowball stemmer.

Dutch is a target language, so its words must not be read as English ones. The
lexicon is closed on purpose: a word resolves to a lemma only when the lexicon
lists it, and an unknown shape stays unknown. `stem` follows the Snowball Dutch
algorithm (BSD, <https://snowballstem.org/algorithms/dutch/stemmer.html>); the
Python port below follows the reference implementation in NLTK 3.10
(Apache-2.0) and is credited in `ENGINE_LICENSES.md`.

A stem is not a lemma: `temperaturen` stems to `temperatur` and `vermog` is not
a word. The index therefore maps every listed lemma to the stems and plural
shapes a Dutch form can take, and back.
"""
from __future__ import annotations

import re

VOWELS = "aeiouyè"

# Domain nouns of the Dutch stratum, in the singular. A plural, a `-heid` or a
# `-ing` form is derived from the lemma, not listed again.
NL_NOUNS = {
    "pomp", "leiding", "buis", "klep", "filter", "tank", "compressor", "sensor",
    "turbine", "generator", "motor", "ketel", "warmtewisselaar", "ventilator",
    "water", "lucht", "olie", "gas", "stoom", "koelvloeistof", "brandstof",
    "druk", "temperatuur", "debiet", "vermogen", "snelheid", "massa", "volume",
    "lengte", "diameter", "hoogte", "breedte", "oppervlak", "tijd", "duur",
    "afstand", "traject", "beweging", "kracht", "energie", "spanning", "stroom",
    "weerstand", "frequentie", "rendement", "verlies", "lek", "storing",
    "onderhoud", "inspectie", "reparatie", "montage", "installatie",
    "kosten", "prijs", "omzet", "winst", "marge", "tarief", "korting", "budget",
    "factuur", "betaling", "levering", "levertijd", "voorraad", "opslag",
    "magazijn", "pallet", "doos", "partij", "bestelling", "klant", "leverancier",
    "bedrijf", "afdeling", "team", "monteur", "ingenieur", "manager", "chauffeur",
    "contract", "rapport", "planning", "diensten", "ploeg", "week", "maand",
    "jaar", "dag", "uur", "minuut", "seconde", "aantal", "stuk", "stuks",
    "capaciteit", "productie", "kwaliteit", "veiligheid", "systeem", "netwerk",
    "lijn", "station", "gebouw", "ruimte", "vloeistof", "damp", "dichtheid",
    "gewicht", "percentage", "verhouding", "waarde", "grens", "norm", "tolerantie",
    "meting", "berekening", "goed", "apparatuur", "informatie", "document",
    "procedure", "situatie", "conditie", "resultaat", "voorbeeld", "vraag",
    "lager", "verzoek", "baan", "rapportage", "accountant",
    "opvoerhoogte", "pompstation", "ketelruimte", "afsluiter", "pakking",
    "lekkage", "trilling", "slijtage", "belasting", "aanvoer", "afvoer",
    "verbruik", "opbrengst", "investering", "schuld", "krediet", "risico",
    "cyclus", "fase", "stap", "waarde", "niveau", "hoeveelheid", "snelheid",
    # Modifiers that appear only inside a compound in this corpus.  A compound
    # is split into a listed modifier and a listed head, never guessed.
    "verwarming", "net", "stroomkring", "luchtstroom", "waterstroom",
}
NL_ADJ = {
    "pneumatisch", "hydraulisch", "elektrisch", "mechanisch", "automatisch",
    "handmatig", "jaarlijks", "maandelijks", "dagelijks", "wekelijks", "totaal",
    "gemiddeld", "maximaal", "minimaal", "nominaal", "vereist", "gemeten",
    "gegeven", "verwacht", "warm", "koud", "hoog", "laag", "groot", "klein",
    "snel", "langzaam", "nieuw", "oud", "volledig", "leeg",
}
NL_VERBS = {
    "levert", "pompt", "verwarmt", "koelt", "meet", "regelt", "bewaakt",
    "onderhoudt", "controleert", "reinigt", "filtert", "vervoert", "verwerkt",
    "bevat", "bedraagt", "groeit", "daalt", "stijgt", "is", "zijn", "wordt",
    "worden", "heeft", "hebben", "kan", "kunnen", "moet", "moeten", "geeft",
    "neemt", "maakt", "gebruikt", "verbruikt", "produceert", "verplaatst",
    "draait", "start", "stopt", "werkt", "loopt", "valt", "komt", "gaat",
    "bedragen", "verpompt", "vervoeren", "bewaren", "meten", "regelen",
    "ontvangt", "ontvangen", "brengt", "brengen", "vervoert", "verplaatst",
    "geeft", "geven", "stuurt", "sturen", "voert", "voeren", "berekent",
    "herhaalt", "stijgt", "daalt", "verwijdert", "bedraagt", "drijft",
    "pompen", "leveren", "verwarmen", "koelen", "meten", "regelen", "bewaken",
    "onderhouden", "controleren", "reinigen", "filteren", "vervoeren",
    "verwerken", "bevatten", "groeien", "dalen", "stijgen", "worden", "hebben",
    "kunnen", "moeten", "geven", "nemen", "maken", "gebruiken", "verbruiken",
    "produceren", "verplaatsen", "draaien", "starten", "stoppen", "werken",
    "lopen", "vallen", "komen", "gaan", "verwijderen", "berekenen", "herhalen",
    "drijven", "brengen", "ontvangen", "sturen", "voeren", "verpompen",
}
NL_FUNCTION = {
    "de", "het", "een", "en", "of", "van", "in", "op", "aan", "bij", "met",
    "voor", "naar", "door", "om", "te", "dat", "dit", "deze", "die", "er",
    "niet", "geen", "als", "ook", "maar", "per", "tot", "uit", "over",
    "onder", "tussen", "na", "tijdens", "binnen", "buiten", "zonder", "volgens",
    "vanaf", "richting", "twee", "drie", "vier", "vijf", " eerste", "tweede",
    "maal", "keer", "gelijk", "groter", "kleiner", "hoger",
}
NL_STOP = {
    "de", "het", "een", "en", "van", "is", "zijn", "wordt", "worden", "met",
    "voor", "op", "bij", "per", "naar", "door", "om", "te", "dat", "dit",
    "niet", "als", "ook", "meer", "min", "tot", "uit", "over", "onder",
    "tussen", "na", "tijdens", "jaarlijks", "maandelijks", "dagelijks",
    "wekelijks", "bedraagt", "levert", "heeft", "kan", "moet",
}
# Plural and derivational shapes the index derives; a form outside this set is
# looked up through the stem index instead.
_PLURAL = ("en", "s")
_DERIV = {"heid": "heden"}


def _r1r2(word: str) -> tuple[str, str]:
    r1 = r2 = ""
    for i in range(1, len(word)):
        if word[i] not in VOWELS and word[i - 1] in VOWELS:
            r1 = word[i + 1:]
            break
    for i in range(1, len(r1)):
        if r1[i] not in VOWELS and r1[i - 1] in VOWELS:
            r2 = r1[i + 1:]
            break
    return r1, r2


def split_compound(word: str) -> tuple[str, str] | None:
    """Modifier + head of a listed compound, or None.

    Dutch writes "verwarmingssysteem" and "netspanning" as one word, and the
    lexicon is closed, so only a split into two listed nouns is accepted.  A
    linking -s/-e/-en belongs to the modifier.
    """
    low = word.lower()
    if low in NL_NOUNS or not low.isalpha() or len(low) < 6:
        return None
    for i in range(3, len(low) - 2):
        head = low[i:]
        if head not in NL_NOUNS:
            continue
        mod = low[:i]
        candidates = [mod]
        for linking in ("s", "e", "en"):
            if mod.endswith(linking):
                candidates.append(mod[:-len(linking)])
        for cand in candidates:
            if cand in NL_NOUNS:
                return cand, head
    return None


def stem(word: str) -> str:
    """Snowball Dutch stemmer (NLTK 3.10 port, Apache-2.0)."""
    word = (word or "").lower()
    for a, b in (("ä", "a"), ("á", "a"), ("ë", "e"), ("é", "e"), ("í", "i"),
                 ("ï", "i"), ("ö", "o"), ("ó", "o"), ("ü", "u"), ("ú", "u")):
        word = word.replace(a, b)
    if not word:
        return word
    if word.startswith("y"):
        word = "Y" + word[1:]
    chars = list(word)
    for i in range(1, len(chars)):
        if chars[i - 1] in VOWELS and chars[i] == "y":
            chars[i] = "Y"
    for i in range(1, len(chars) - 1):
        if chars[i - 1] in VOWELS and chars[i] == "i" and chars[i + 1] in VOWELS:
            chars[i] = "I"
    word = "".join(chars)
    r1, r2 = _r1r2(word)
    for i in range(1, len(word)):
        if word[i] not in VOWELS and word[i - 1] in VOWELS:
            if 3 > len(word[:i + 1]) > 0:
                r1 = word[3:]
            elif len(word[:i + 1]) == 0:
                return word
            break

    step2_success = False
    for suffix in ("heden", "ene", "en", "se", "s"):
        if not r1.endswith(suffix):
            continue
        if suffix == "heden":
            word, r1 = word[:-5] + "heid", r1[:-5] + "heid"
            if r2.endswith("heden"):
                r2 = r2[:-5] + "heid"
        elif (suffix in ("ene", "en") and not word.endswith("heden")
              and word[-len(suffix) - 1] not in VOWELS
              and word[-len(suffix) - 3:-len(suffix)] != "gem"):
            word, r1, r2 = word[:-len(suffix)], r1[:-len(suffix)], r2[:-len(suffix)]
            if word.endswith(("kk", "dd", "tt")):
                word, r1, r2 = word[:-1], r1[:-1], r2[:-1]
        elif (suffix in ("se", "s") and word[-len(suffix) - 1] not in VOWELS
              and word[-len(suffix) - 1] != "j"):
            word, r1, r2 = word[:-len(suffix)], r1[:-len(suffix)], r2[:-len(suffix)]
        break

    if r1.endswith("e") and len(word) > 1 and word[-2] not in VOWELS:
        step2_success = True
        word, r1, r2 = word[:-1], r1[:-1], r2[:-1]
        if word.endswith(("kk", "dd", "tt")):
            word, r1, r2 = word[:-1], r1[:-1], r2[:-1]

    if r2.endswith("heid") and len(word) > 4 and word[-5] != "c":
        word, r1, r2 = word[:-4], r1[:-4], r2[:-4]
        if r1.endswith("en") and len(word) > 2 and word[-3] not in VOWELS and word[-5:-2] != "gem":
            word, r1, r2 = word[:-2], r1[:-2], r2[:-2]
            if word.endswith(("kk", "dd", "tt")):
                word, r1, r2 = word[:-1], r1[:-1], r2[:-1]

    for suffix in ("baar", "lijk", "bar", "end", "ing", "ig"):
        if not r2.endswith(suffix):
            continue
        if suffix in ("end", "ing"):
            word, r2 = word[:-3], r2[:-3]
            if r2.endswith("ig") and len(word) > 2 and word[-3] != "e":
                word = word[:-2]
            elif word.endswith(("kk", "dd", "tt")):
                word = word[:-1]
        elif suffix == "ig" and len(word) > 2 and word[-3] != "e":
            word = word[:-2]
        elif suffix == "lijk":
            word, r1 = word[:-4], r1[:-4]
            if r1.endswith("e") and len(word) > 1 and word[-2] not in VOWELS:
                word = word[:-1]
                if word.endswith(("kk", "dd", "tt")):
                    word = word[:-1]
        elif suffix == "baar":
            word = word[:-4]
        elif suffix == "bar" and step2_success:
            word = word[:-3]
        break

    if len(word) >= 4 and word[-1] not in VOWELS and word[-1] != "I":
        if word[-3:-1] in ("aa", "ee", "oo", "uu") and word[-4] not in VOWELS:
            word = word[:-3] + word[-3] + word[-1]
    return word.replace("I", "i").replace("Y", "y")


def _forms(lemma: str) -> set[str]:
    out = {lemma}
    for plural in _PLURAL:
        out.add(lemma + plural)
    if lemma.endswith("heid"):
        out.add(lemma[:-4] + "heden")
    if lemma.endswith("ing"):
        out.add(lemma + "en")
    if lemma == "goed":
        out.add("goederen")
    return out


_INDEX: dict[str, str] = {}
_STEMS: dict[str, str] = {}
for _lemma in NL_NOUNS | NL_ADJ:
    for _form in _forms(_lemma):
        _INDEX.setdefault(_form, _lemma)
    _STEMS.setdefault(stem(_lemma), _lemma)
for _verb in NL_VERBS:
    _INDEX.setdefault(_verb, _verb)


def is_known(word: str) -> bool:
    return (word or "").lower() in _INDEX


def _stem_candidates(stemmed: str) -> list[str]:
    """Undo the consonant changes the stemmer makes and the lexicon does not.

    `kleppen` stems to `klepp` and `bedrijven` to `bedrijv`; the lemma is `klep`
    and `bedrijf`. Only the shapes Dutch spelling actually alternates are tried.
    """
    out = [stemmed]
    if stemmed.endswith(("kk", "dd", "tt", "pp", "ff", "ss")):
        out.append(stemmed[:-1])
    if stemmed.endswith("v"):
        out.append(stemmed[:-1] + "f")
    if stemmed.endswith("z"):
        out.append(stemmed[:-1] + "s")
    return out


def lemma(word: str) -> str | None:
    """The lexicon lemma of a Dutch form, or None for an unknown word."""
    low = (word or "").lower()
    if low in _INDEX:
        return _INDEX[low]
    for cand in _stem_candidates(stem(low)):
        hit = _STEMS.get(cand)
        if hit:
            return hit
    return None


def is_noun(word: str) -> bool:
    lem = lemma(word)
    return lem is not None and lem in NL_NOUNS


def is_adj(word: str) -> bool:
    lem = lemma(word)
    return lem is not None and lem in NL_ADJ


def is_verb(word: str) -> bool:
    low = (word or "").lower()
    return low in NL_VERBS or (low.endswith("en") and len(low) > 4
                               and stem(low) in {stem(v) for v in NL_VERBS})


def is_function(word: str) -> bool:
    return (word or "").lower() in NL_FUNCTION


_NUM = re.compile(r"^\d")


def looks_dutch(text: str) -> int:
    """A score from closed-class Dutch cues; zero means no evidence."""
    words = re.findall(r"[A-Za-zÀ-ÿ]+", (text or "").lower())
    return sum(w in NL_STOP for w in words) + sum(w in NL_NOUNS for w in words)

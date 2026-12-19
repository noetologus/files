"""Lightweight multilingual parsing: spaCy sm syntax + pymorphy3 Russian morphology.

The service is intentionally optional. If a model is absent the endpoint still
returns a token stream and a warning, so the browser can keep its offline result.
"""
from __future__ import annotations

import re
from functools import lru_cache
from typing import Any

from .language import MODEL_NAME, detect_language
from .units import known_units, parse_unit

_NLP: dict[str, Any] = {}
_MORPH: Any = None
_WARNINGS: dict[str, str] = {}

_NOUN_POS = {"NOUN", "PROPN"}
_UNIT_WORDS = {item.lower() for item in known_units()} | {
    "mw", "mwh", "kw", "kwh", "w", "j", "mj", "kj", "kg", "g", "km", "m", "cm", "mm",
    "h", "min", "s", "t", "l", "ml", "pa", "kpa", "mpa", "bar", "rpm", "eur", "usd", "rub",
    "percent", "мвт", "мвтч", "квт", "квтч", "кг", "км", "м", "см", "мм", "т", "ч", "мин",
}
_SUBJECT_DEPS = {"nsubj", "nsubj:pass", "csubj", "csubj:pass"}
_OBJECT_DEPS = {"obj", "dobj", "iobj", "obl", "dative", "nmod"}
_NEGATIVE_VERBS = {
    "reduce", "reduces", "decrease", "decreases", "lower", "lowers", "limit", "limits",
    "restrict", "restricts", "drop", "drops", "cut", "cuts", "slow", "slows", "harm", "harms",
    "снижать", "снижает", "уменьшать", "уменьшает", "ограничивать", "ограничивает",
    "сокращать", "сокращает", "падать", "падает", "тормозить", "тормозит", "ухудшать", "ухудшает",
    "verlagen", "verlaagt", "verminderen", "vermindert", "beperken", "beperkt",
    "verkleinen", "verkleint", "dalen", "daalt", "vertragen", "vertraagt",
}
_STOP = {
    "ru": {"это", "этот", "эта", "эти", "тот", "та", "те", "весь", "вся", "все", "свой",
           "своя", "свои", "который", "которая", "которое", "которые", "итог", "целом",
           "кстати", "например", "однако", "поэтому", "также", "только", "более", "менее"},
    "en": {"this", "that", "these", "those", "it", "they", "we", "you", "he", "she",
           "which", "who", "what", "there", "here", "one", "ones", "overall", "however"},
    "nl": {"dit", "dat", "deze", "die", "het", "er", "wij", "we", "jij", "je", "hij", "zij",
           "ze", "welke", "wie", "wat", "daar", "hier", "totaal", "echter", "ook"},
}
_NUMBER_UNIT = re.compile(
    r"(?<![\w.])(?P<value>-?\d+(?:[.,]\d+)?)\s*(?P<unit>"
    r"[A-Za-zА-Яа-яЁё%°µμ]+(?:[·*^/][A-Za-zА-Яа-яЁё%°µμ0-9]+)*"
    r")(?![\w])"
)
_DIRECTIVE = re.compile(
    r"^\s*@(?P<kind>param|data)\s+(?P<name>[^\s=]+)\s*=\s*(?P<value>[^\n]+)$",
    re.MULTILINE,
)


def _warn(key: str, message: str) -> None:
    _WARNINGS[key] = message


@lru_cache(maxsize=4)
def get_nlp(lang: str) -> Any:
    if lang in _NLP:
        return _NLP[lang]
    try:
        import spacy
    except Exception as exc:
        _warn("spacy", f"spaCy is not installed: {exc}")
        return None
    name = MODEL_NAME.get(lang, "en_core_web_sm")
    try:
        nlp = spacy.load(name)
    except Exception as exc:
        _warn(f"model:{lang}", f"{name} is not installed; falling back to a blank tokenizer ({exc})")
        try:
            nlp = spacy.blank(lang)
            if "sentencizer" not in nlp.pipe_names:
                nlp.add_pipe("sentencizer")
        except Exception:
            return None
    _NLP[lang] = nlp
    return nlp


def get_morph() -> Any:
    global _MORPH
    if _MORPH is None:
        try:
            import pymorphy3
            _MORPH = pymorphy3.MorphAnalyzer()
        except Exception as exc:
            _warn("pymorphy3", f"pymorphy3 is not installed: {exc}")
            _MORPH = False
    return _MORPH or None


def _pymorph(token: str) -> dict:
    morph = get_morph()
    if morph is None:
        return {}
    try:
        parsed = morph.parse(token)[0]
        grammemes = parsed.tag.grammemes
        out = {"normal": parsed.normal_form, "pos": parsed.tag.POS}
        for key, name in (("case", "case"), ("gender", "gender"), ("number", "number"),
                          ("animacy", "animacy"), ("aspect", "aspect"), ("tense", "tense"),
                          ("person", "person")):
            value = next((g for g in grammemes if g.startswith(name)), None)
            if value:
                out[key] = value
        return out
    except Exception:
        return {}


def _token_row(token: Any, lang: str) -> dict:
    morph = {key: value for key, value in token.morph.to_dict().items()}
    pymorph = _pymorph(token.text) if lang == "ru" else {}
    return {
        "i": token.i,
        "text": token.text,
        "lemma": (pymorph.get("normal") or token.lemma_ or token.text).lower(),
        "pos": token.pos_ or "",
        "tag": token.tag_ or "",
        "dep": token.dep_ or "",
        "head": token.head.i if token.head is not None else token.i,
        "head_text": token.head.text if token.head is not None else token.text,
        "start": token.idx,
        "end": token.idx + len(token.text),
        "morph": morph,
        "pymorph": pymorph,
    }


def _custom_noun_chunks(doc: Any, lang: str) -> list[dict]:
    """Build noun phrases from dependencies; Russian spaCy has no noun_chunks."""
    chunks: list[dict] = []
    for token in doc:
        if token.pos_ not in _NOUN_POS:
            continue
        members = [token]
        for child in token.children:
            if child.dep_ in {"amod", "det", "compound", "flat", "poss"}:
                members.append(child)
            elif (child.dep_ == "nmod" and child.pos_ in _NOUN_POS
                  and (child.lemma_ or "").lower() not in _UNIT_WORDS and not child.like_num):
                members.append(child)
        members.sort(key=lambda item: item.i)
        start, end = members[0].i, members[-1].i + 1
        chunks.append({
            "text": doc[start:end].text,
            "root": token.text,
            "root_i": token.i,
            "lemma": (token.lemma_ or token.text).lower(),
            "start": doc[start].idx,
            "end": doc[end - 1].idx + len(doc[end - 1].text),
            "tokens": [item.i for item in members],
        })
    return chunks


def _noun_chunks(doc: Any, lang: str) -> list[dict]:
    if lang == "ru":
        return _custom_noun_chunks(doc, lang)
    try:
        return [{
            "text": chunk.text,
            "root": chunk.root.text,
            "root_i": chunk.root.i,
            "lemma": (chunk.root.lemma_ or chunk.root.text).lower(),
            "start": chunk.start_char,
            "end": chunk.end_char,
            "tokens": [token.i for token in chunk],
        } for chunk in doc.noun_chunks]
    except Exception:
        return _custom_noun_chunks(doc, lang)


def _terms(doc: Any, chunks: list[dict], lang: str) -> list[dict]:
    stop = _STOP.get(lang, set())
    best: dict[str, dict] = {}
    for chunk in chunks:
        root = doc[chunk["root_i"]]
        if root.pos_ not in _NOUN_POS:
            continue
        pymorph = _pymorph(root.text) if lang == "ru" else {}
        lemma = (pymorph.get("normal") or root.lemma_ or root.text).lower()
        if lemma in stop or lemma in _UNIT_WORDS or root.is_stop or root.like_num:
            continue
        row = {
            "id": lemma,
            "head": lemma,
            "surface": chunk["text"],
            "label": chunk["text"],
            "pos": root.pos_,
            "start": chunk["start"],
            "end": chunk["end"],
            "confidence": 0.92 if len(chunk["tokens"]) > 1 else 0.78,
            "gender": pymorph.get("gender") or (root.morph.get("Gender") or [""])[0],
            "number": pymorph.get("number") or (root.morph.get("Number") or [""])[0],
            "case": pymorph.get("case") or (root.morph.get("Case") or [""])[0],
        }
        previous = best.get(lemma)
        if previous is None or (row["end"] - row["start"]) > (previous["end"] - previous["start"]):
            best[lemma] = row
    covered = {token for chunk in chunks for token in chunk["tokens"]}
    for token in doc:
        if token.i in covered or token.pos_ not in _NOUN_POS or token.is_stop or token.like_num:
            continue
        pymorph = _pymorph(token.text) if lang == "ru" else {}
        lemma = (pymorph.get("normal") or token.lemma_ or token.text).lower()
        if lemma in stop or lemma in _UNIT_WORDS:
            continue
        best.setdefault(lemma, {
            "id": lemma, "head": lemma, "surface": token.text, "label": token.text,
            "pos": token.pos_, "start": token.idx, "end": token.idx + len(token.text),
            "confidence": 0.62,
            "gender": pymorph.get("gender", ""), "number": pymorph.get("number", ""),
            "case": pymorph.get("case", ""),
        })
    return sorted(best.values(), key=lambda row: (row["start"], row["id"]))


def _relations(doc: Any, lang: str) -> list[dict]:
    rows: list[dict] = []
    for verb in doc:
        if verb.pos_ not in {"VERB", "AUX"}:
            continue
        subjects = [child for child in verb.children if child.dep_ in _SUBJECT_DEPS]
        objects = [child for child in verb.children if child.dep_ in _OBJECT_DEPS]
        confidence = 0.86
        if not subjects:
            before = [token for token in verb.sent if token.i < verb.i and token.pos_ in _NOUN_POS]
            if before:
                subjects = [before[-1]]
                confidence = 0.55
        if not objects:
            after = [token for token in verb.sent if token.i > verb.i and token.pos_ in _NOUN_POS]
            if after:
                objects = [after[0]]
                confidence = min(confidence, 0.58)
        for subject in subjects[:2]:
            for obj in objects[:2]:
                if subject.i == obj.i:
                    continue
                negated = any(child.dep_ == "neg" for child in verb.children)
                sign = -1 if negated or (verb.lemma_ or verb.text).lower() in _NEGATIVE_VERBS else 1
                rows.append({
                    "subject": subject.text,
                    "subject_lemma": (subject.lemma_ or subject.text).lower(),
                    "verb": verb.text,
                    "verb_lemma": (verb.lemma_ or verb.text).lower(),
                    "object": obj.text,
                    "object_lemma": (obj.lemma_ or obj.text).lower(),
                    "sign": sign,
                    "start": min(subject.idx, verb.idx, obj.idx),
                    "end": max(subject.idx + len(subject.text), verb.idx + len(verb.text),
                               obj.idx + len(obj.text)),
                    "confidence": confidence,
                })
    return rows


def _units(text: str) -> list[dict]:
    rows: list[dict] = []
    for match in _NUMBER_UNIT.finditer(text):
        unit_text = match.group("unit")
        unit, error = parse_unit(unit_text)
        if unit is None:
            continue
        value = match.group("value").replace(",", ".")
        rows.append({
            "text": match.group(0),
            "value": float(value),
            "unit": unit_text,
            "dimension": str(unit.dimensionality) or "1",
            "start": match.start(),
            "end": match.end(),
            "ok": True,
        })
    return rows[:200]


def _directives(text: str) -> list[dict]:
    rows: list[dict] = []
    for match in _DIRECTIVE.finditer(text):
        raw = match.group("value").strip()
        unit = ""
        value = raw
        parts = raw.split()
        if len(parts) > 1:
            unit, error = parse_unit(parts[-1])
            if unit is not None:
                value = " ".join(parts[:-1])
                rows.append({
                    "kind": match.group("kind"),
                    "name": match.group("name"),
                    "value": value,
                    "unit": parts[-1],
                    "dimension": str(unit.dimensionality) or "1",
                    "ok": True,
                })
                continue
        rows.append({
            "kind": match.group("kind"), "name": match.group("name"),
            "value": value, "unit": unit, "dimension": "1", "ok": True,
        })
    return rows


def analyze(text: str, lang: str = "auto", max_tokens: int = 2500) -> dict:
    detected, confidence = detect_language(text, lang)
    nlp = get_nlp(detected)
    if nlp is None:
        return {
            "lang": detected, "lang_confidence": confidence, "model": None,
            "tokens": [], "sentences": [], "noun_chunks": [], "terms": [],
            "relations": [], "units": _units(text), "directives": _directives(text),
            "entities": [], "dependencies": [],
            "warnings": [{"code": "nlp.unavailable", "message": "no parser installed"}],
        }
    doc = nlp(text)
    tokens = [_token_row(token, detected) for token in doc]
    chunks = _noun_chunks(doc, detected)
    terms = _terms(doc, chunks, detected)
    relations = _relations(doc, detected)
    warnings = [{"code": f"nlp.{key}", "message": message} for key, message in _WARNINGS.items()]
    if len(tokens) > max_tokens:
        warnings.append({
            "code": "nlp.truncated",
            "message": f"returned {max_tokens} of {len(tokens)} tokens",
        })
    return {
        "lang": detected,
        "lang_confidence": round(confidence, 3),
        "model": MODEL_NAME.get(detected),
        "tokens_total": len(tokens),
        "tokens": tokens[:max_tokens],
        "sentences": [{"text": sent.text, "start": sent.start_char, "end": sent.end_char} for sent in doc.sents],
        "noun_chunks": chunks[:max_tokens],
        "terms": terms[:max_tokens],
        "relations": relations[:max_tokens],
        "units": _units(text),
        "directives": _directives(text),
        "entities": [{"text": ent.text, "label": ent.label_, "start": ent.start_char, "end": ent.end_char}
                     for ent in doc.ents][:200],
        "dependencies": [{"head": token.head.i, "child": token.i, "dep": token.dep_,
                          "head_text": token.head.text, "child_text": token.text}
                         for token in doc][:max_tokens],
        "warnings": warnings,
    }

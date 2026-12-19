"""Merge the deep NLP layer and the symbolic verifier into a Mathesis report/bank."""
from __future__ import annotations

import hashlib
import time
from typing import Any

from . import mathcheck, nlp


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _attach_symbol_evidence(bank: dict, deep: dict) -> int:
    terms = {term["id"]: term for term in deep.get("terms", [])}
    attached = 0
    for name, symbol in (bank.get("symbols") or {}).items():
        if not isinstance(symbol, dict):
            continue
        key = (symbol.get("label") or symbol.get("name") or name).lower()
        term = terms.get(key) or terms.get(name.lower())
        if not term:
            continue
        symbol["deep"] = {
            "lemma": term.get("head") or term.get("id"),
            "surface": term.get("surface"),
            "pos": term.get("pos"),
            "gender": term.get("gender"),
            "number": term.get("number"),
            "case": term.get("case"),
            "span": [term.get("start"), term.get("end")],
            "confidence": term.get("confidence"),
        }
        attached += 1
    return attached


def enrich(text: str, report: dict | None, bank: dict | None, lang: str = "auto",
           max_tokens: int = 2500) -> dict[str, Any]:
    started = time.perf_counter()
    deep = nlp.analyze(text, lang=lang, max_tokens=max_tokens)
    validation = mathcheck.validate_bank(bank)
    summary = {
        "lang": deep.get("lang"),
        "model": deep.get("model"),
        "tokens": deep.get("tokens_total", 0),
        "terms": len(deep.get("terms", [])),
        "relations": len(deep.get("relations", [])),
        "units": len(deep.get("units", [])),
        "directives": len(deep.get("directives", [])),
        "warnings": deep.get("warnings", []),
        "validation": {
            "ok": validation.get("ok"),
            "units_consistent": (validation.get("units") or {}).get("consistent"),
            "conflicts": len(validation.get("conflicts") or []),
        },
    }
    if isinstance(bank, dict):
        bank.setdefault("meta", {})
        bank["meta"]["deep"] = {
            **summary,
            "terms": deep.get("terms", []),
            "relations": deep.get("relations", []),
            "units": deep.get("units", []),
            "directives": deep.get("directives", []),
            "diagnostics": validation.get("diagnostics", []),
        }
        summary["symbols_evidenced"] = _attach_symbol_evidence(bank, deep)
    if isinstance(report, dict):
        report.setdefault("meta", {})
        report["meta"]["deep"] = summary
    elapsed = round((time.perf_counter() - started) * 1000, 1)
    return {
        "ok": validation.get("ok", True),
        "lang": deep.get("lang"),
        "model": deep.get("model"),
        "deep": deep,
        "validation": validation,
        "summary": summary,
        "latency_ms": elapsed,
    }

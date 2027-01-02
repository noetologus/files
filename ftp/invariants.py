"""Executable invariants I1–I11 for atlas.ftp/1.0."""
from __future__ import annotations

from typing import Any

from .engine import (ALLOWED_FUNCTIONS, OPERATORS, SCALES, TRUE, UNKNOWN, align,
                     all_questions, atom_index, ev3, expression_functions, load_registry,
                     parse_expr)


def _result(code: str, ok: bool, detail: str) -> dict[str, Any]:
    return {"id": code, "ok": ok, "detail": detail}


def check_invariants(registry: dict[str, Any] | None = None) -> dict[str, Any]:
    r = registry or load_registry()
    atoms = atom_index(r)
    patterns = r["patterns"]
    by_id = {p["id"]: p for p in patterns}
    results: list[dict[str, Any]] = []

    bad = [p["id"] for p in patterns if not p.get("requires") or not p.get("vetoes")]
    results.append(_result("I1", not bad, "каждый паттерн имеет core require и veto" if not bad else ", ".join(bad)))

    dangling = []
    for p in patterns:
        declared = set(p.get("bind", {}))
        for ref in p.get("requires", []) + p.get("optional", []):
            if ref.startswith("bind."):
                if ref.split(".", 1)[1] not in declared:
                    dangling.append(p["id"] + ":" + ref)
            elif ref not in atoms:
                dangling.append(p["id"] + ":" + ref)
    results.append(_result("I2", not dangling, "все ссылки атомов/слотов разрешаются" if not dangling else ", ".join(dangling)))

    broken_units = []
    for p in patterns:
        for port in p.get("ports", []):
            if "atom" not in port:
                continue
            a = atoms.get(port["atom"])
            if not a or a["unit"] != port["unit"] or a["scale"] != port["scale"]:
                broken_units.append(p["id"] + ":" + port["name"])
    results.append(_result("I3", not broken_units, "единицы/масштабы портов совпадают с атомами" if not broken_units else ", ".join(broken_units)))

    no_question = []
    for p in patterns:
        v = align({}, p)
        if not all_questions(v):
            no_question.append(p["id"])
    results.append(_result("I4", not no_question, "пустой экземпляр порождает вопрос" if not no_question else ", ".join(no_question)))

    sigs: dict[str, str] = {}
    dup = []
    for p in patterns:
        sig = "|".join(sorted(p.get("requires", []))) + "=>" + "|".join(sorted(p.get("provides", [])))
        if sig in sigs:
            dup.append(sigs[sig] + "=" + p["id"])
        sigs[sig] = p["id"]
    results.append(_result("I5", not dup, "сигнатуры паттернов различимы" if not dup else ", ".join(dup)))

    bad_ops = [p["id"] for p in patterns if any(x not in OPERATORS for x in p.get("operators", [])) or len(p.get("operators", [])) != len(set(p.get("operators", [])))]
    results.append(_result("I6", not bad_ops, "операторы только из 12 и без повторов" if not bad_ops else ", ".join(bad_ops)))

    bad_comp = []
    for p in patterns:
        for other in p.get("composable_with", []):
            if other not in by_id or p["id"] not in by_id.get(other, {}).get("composable_with", []):
                bad_comp.append(p["id"] + "->" + other)
    results.append(_result("I7", not bad_comp, "composable_with существует и симметричен" if not bad_comp else ", ".join(bad_comp)))

    bad_expr = []
    for p in patterns:
        for veto in p.get("vetoes", []):
            try:
                tree = parse_expr(veto["when"])
            except SyntaxError:
                bad_expr.append(veto["id"] + ":parse")
                continue
            unknown = expression_functions(tree) - ALLOWED_FUNCTIONS
            if unknown:
                bad_expr.append(veto["id"] + ":" + ",".join(sorted(unknown)))
    results.append(_result("I8", not bad_expr, "вето исполнимы в DSL has/claim/сравнения" if not bad_expr else ", ".join(bad_expr)))

    bad_scale = []
    for p in patterns:
        for port in p.get("ports", []):
            if port.get("scale") not in SCALES:
                bad_scale.append(p["id"] + ":" + port["name"])
    results.append(_result("I9", not bad_scale, "scale ∈ enum" if not bad_scale else ", ".join(bad_scale)))

    bad_status = []
    for p in patterns:
        if p.get("status") not in ("std", "hypo"):
            bad_status.append(p["id"])
        if p.get("status") == "hypo" and not p.get("witnesses"):
            bad_status.append(p["id"] + ":no-witness")
    results.append(_result("I10", not bad_status, "status std|hypo; hypo имеет witnesses" if not bad_status else ", ".join(bad_status)))

    bad_hint = [p["id"] for p in patterns if not p.get("atlas_hint")]
    results.append(_result("I11", not bad_hint, "atlas_hint задан" if not bad_hint else ", ".join(bad_hint)))

    return {"ok": all(x["ok"] for x in results), "checks": results,
            "counts": {"atoms": len(r["atoms"]), "patterns": len(patterns), "operators": len(r["operators"])}}

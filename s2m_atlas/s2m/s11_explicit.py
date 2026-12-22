"""Explicit equations with symbolic products/exponentials (M3 until units are supplied)."""
from __future__ import annotations
import re
from ..core.enums import FormalizationLevel
from ..core.models import Evidence, ExtractionMeta, FilterReport, Formula, Quantity
from .context import Extraction, find_id

EQ = re.compile(r"(?i)\b([A-Za-z])\s*=\s*([A-Za-z0-9_*/().+\-^ ]+)")


def _ast(expr: str, names: set[str]) -> dict:
    expr = expr.strip()
    # exp(-lambda*t)
    m = re.search(r"exp\(([^)]*)\)", expr)
    if m:
        inner = _ast(m.group(1).replace("-", " - "), names)
        pre = expr[:m.start()].rstrip("* ")
        post = expr[m.end():].lstrip("* ")
        node = {"op": "exp", "args": [inner]}
        if pre:
            node = {"op": "*", "args": [_ast(pre, names), node]}
        if post:
            node = {"op": "*", "args": [node, _ast(post, names)]}
        return node
    # Sums bind loosest, then differences, then products and quotients.
    # Parentheses are only understood around exp(...), so a grouped sum inside
    # a product is not supported here.
    if "+" in expr[1:]:
        parts = [x for x in expr.split("+") if x.strip()]
        if len(parts) > 1:
            return {"op": "+", "args": [_ast(x, names) for x in parts]}
    if expr.startswith("-"):
        return {"op": "*", "args": [{"op": "var", "name": "-1"}, _ast(expr[1:], names)]}
    if "-" in expr[1:]:
        parts = [x for x in expr.split("-") if x.strip()]
        if len(parts) > 1:
            node = _ast(parts[0], names)
            for part in parts[1:]:
                node = {"op": "-", "args": [node, _ast(part, names)]}
            return node
    if "*" in expr:
        return {"op": "*", "args": [_ast(x, names) for x in expr.split("*") if x.strip()]}
    if "/" in expr:
        parts = [x for x in expr.split("/") if x.strip()]
        return {"op": "/", "args": [_ast(x, names) for x in parts]}
    if re.fullmatch(r"\d+(?:\.\d+)?", expr):
        return {"op": "var", "name": expr}
    return {"op": "var", "name": expr.strip()}


def _ensure(extraction: Extraction, sym: str) -> Quantity | None:
    if not sym or sym in {"-1"} or re.fullmatch(r"\d+(?:\.\d+)?", sym):
        return None
    existing = next((q for q in extraction.quantities if q.symbol == sym), None)
    if existing:
        return existing
    qid = extraction.new_id("quantity", f"explicit:{sym}")
    q = Quantity(id=qid, project_id=extraction.project_id, attribute=sym, symbol=sym,
                 role="quantity", grounded=True, grounding_basis=[f"explicit:equation:{sym}"],
                 unit_known=False, dimensionless_declared=False, value=None)
    extraction.quantities.append(q)
    return q


def extract(extraction: Extraction) -> list[Formula]:
    out = []
    for ctx in extraction.sentences:
        m = EQ.search(ctx.text)
        if not m or not any(op in ctx.text for op in ("*", "exp(", "/")):
            continue
        lhs, rhs = m.group(1), re.split(r"\.\s", m.group(2).strip())[0].strip().rstrip(".")
        names = {n for n in re.findall(r"[A-Za-z][A-Za-z0-9_]*", lhs + " " + rhs) if n != "exp"}
        ast = _ast(rhs, names)
        qs = [q for q in (_ensure(extraction, n) for n in sorted(names)) if q]
        fid = extraction.new_id("formula", f"explicit:{lhs}:{rhs}")
        if find_id(extraction, "formulas", fid) is not None:
            continue
        f = Formula(id=fid, project_id=extraction.project_id, lhs=lhs, rhs=rhs, ast=ast,
                    law_type="definition", basis="textual equation",
                    formalization_level=FormalizationLevel.M3, symbols=[q.id for q in qs],
                    filters=FilterReport(f1=True, f2=True, f3=True, f4=True, passed=True),
                    quote=ctx.text, locator=ctx.fragment.locator,
                    provenance_ids=[ctx.fragment.id])
        extraction.formulas.append(f)
        extraction.evidences.append(Evidence(
            id=extraction.new_id("evidence", f"formula:{fid}"), project_id=extraction.project_id,
            fragment_id=ctx.fragment.id, kind="definition",
            proposition={"formula_id": str(f.id), "lhs": lhs, "rhs": rhs},
            extraction=ExtractionMeta(method="s11-explicit", confidence=0.9),
            provenance_ids=[ctx.fragment.id]))
        extraction.diagnostics.append({"stage": "S11", "explicit_units_unknown": True,
                                       "formula_id": str(f.id)})
        out.append(f)
    return out

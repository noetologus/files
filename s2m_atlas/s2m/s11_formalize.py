"""S11: formula assembly and mandatory filters F1-F4."""
from __future__ import annotations
import re
from ..core.enums import FormalizationLevel
from ..core.models import FilterReport, Formula
from ..core.numeric import as_constant
from ..math.dim import Qualifiers, dim_mul, dims_equal, parse_unit
from .context import Extraction
from .law_templates import law_candidates
from .s11_explicit import extract as extract_explicit


def _qmap(extraction: Extraction) -> dict[str, object]:
    return {q.symbol: q for q in extraction.quantities if q.symbol}


def _eval_ast(ast: dict, qmap: dict) -> tuple[dict, Qualifiers, bool]:
    op = ast.get("op")
    if op == "var":
        if as_constant(ast.get("name")) is not None:
            return {}, Qualifiers(), True
        q = qmap.get(ast.get("name"))
        if q is None:
            return {}, Qualifiers(), False
        return dict(q.dim), Qualifiers(q.qualifiers.currency, q.qualifiers.count, q.qualifiers.period), True
    args = ast.get("args", [])
    vals = [_eval_ast(a, qmap) for a in args]
    if not vals or not all(v[2] for v in vals):
        return {}, Qualifiers(), False
    if op in ("+", "-"):
        dim, qual, ok = vals[0]
        for d, qq, _ in vals[1:]:
            if not dims_equal(dim, d) or not qual.compatible(qq):
                return dim, qual, False
        return dim, qual, True
    if op == "*":
        dim, qual = vals[0][0], vals[0][1]
        for d, qq, _ in vals[1:]:
            dim = dim_mul(dim, d, 1)
            qual = _mul_qual(qual, qq)
        return dim, qual, True
    if op == "/":
        dim, qual = vals[0][0], vals[0][1]
        for d, qq, _ in vals[1:]:
            dim = dim_mul(dim, d, -1)
            qual = _mul_qual(qual, qq, invert=True)
        return dim, qual, True
    if op == "^":
        dim, qual = vals[0][0], vals[0][1]
        power = args[1].get("value", 1) if len(args) > 1 else 1
        return {k: v * power for k, v in dim.items()}, qual, True
    return {}, Qualifiers(), False


def _mul_qual(a: Qualifiers, b: Qualifiers, invert: bool = False) -> Qualifiers:
    count = a.count
    if b.count:
        count = None if count == b.count else (b.count if count is None else count)
    return Qualifiers(a.currency or b.currency, count, a.period or b.period)


def _filter_report(cand: dict, extraction: Extraction) -> FilterReport:
    qmap = _qmap(extraction)
    reasons: list[str] = []
    lhs_q = qmap.get(cand["lhs"])
    lhs_dim, lhs_qual, lhs_ok = _eval_ast({"op": "var", "name": cand["lhs"]}, qmap)
    rhs_dim, rhs_qual, rhs_ok = _eval_ast(cand["ast"], qmap)
    grounded = all(q.grounded for q in cand["symbols"])
    unresolved = [c for c in extraction.conditions
                  if not c.scope_resolved and any(
                      str(p) in {str(x) for q in cand["symbols"] for x in q.provenance_ids}
                      for p in c.provenance_ids)]
    f1 = (lhs_ok and rhs_ok and dims_equal(lhs_dim, rhs_dim)
          and lhs_qual.compatible(rhs_qual) and grounded and not unresolved)
    if not f1:
        if unresolved:
            reasons.append("E-SCOPE")
        elif not grounded:
            reasons.append("E-GROUND")
        else:
            reasons.append("E-DIM" if lhs_ok and rhs_ok and not dims_equal(lhs_dim, rhs_dim) else "E-DIM-Q")
    # F2: domain invariants, only where the roles make them applicable.
    f2 = True
    roles = {q.role for q in cand["symbols"]}
    if "margin" in roles and {"revenue", "cost"} <= roles:
        cost = next((q for q in cand["symbols"] if q.role == "cost"), None)
        revenue = next((q for q in cand["symbols"] if q.role == "revenue"), None)
        margin = next((q for q in cand["symbols"] if q.role == "margin"), None)
        if cost and cost.value is not None and cost.value < 0:
            f2 = False; reasons.append("E-INV:cost<0")
        if revenue and margin and revenue.value is not None and margin.value is not None and margin.value > revenue.value:
            f2 = False; reasons.append("E-INV:margin>revenue")
    if "ratio" in roles and lhs_q and lhs_q.bound is not None and not (0 <= lhs_q.bound <= 1):
        f2 = False; reasons.append("E-INV:ratio")
    # F3: limiting behaviour.
    f3 = True
    if lhs_q and lhs_q.role == "revenue":
        price = next((q for q in cand["symbols"] if q.role == "price"), None)
        rev = lhs_q
        if price and price.value == 0 and rev.value not in (None, 0):
            f3 = False; reasons.append("E-LIM:revenue(price=0)")
    # F4: additive qualifiers must agree; already checked by F1 for +/-, repeat explicitly.
    f4 = True
    if cand["ast"].get("op") in ("+", "-"):
        quals = []
        for arg in cand["ast"].get("args", []):
            _, qual, ok = _eval_ast(arg, qmap)
            if not ok:
                f4 = False; break
            quals.append(qual)
        if quals and any(not quals[0].compatible(q) for q in quals[1:]):
            f4 = False; reasons.append("E-DIM-Q")
    return FilterReport(f1=f1, f2=f2, f3=f3, f4=f4, passed=f1 and f2 and f3 and f4, reasons=reasons)


def formalize(extraction: Extraction) -> list[Formula]:
    out: list[Formula] = []
    extract_explicit(extraction)
    for cand in law_candidates(extraction):
        fid = extraction.new_id("formula", f"{cand['lhs']}={cand['rhs']}")
        if any(f.id == fid for f in extraction.formulas):
            continue
        report = _filter_report(cand, extraction)
        f = Formula(
            id=fid, project_id=extraction.project_id, lhs=cand["lhs"], rhs=cand["rhs"],
            ast=cand["ast"], law_type=cand["law_type"], basis=cand["basis"],
            formalization_level=FormalizationLevel.M4 if report.passed else FormalizationLevel.M3,
            symbols=[q.id for q in cand["symbols"]], filters=report,
            quote="; ".join(q.sentence for q in cand["symbols"] if q.sentence)[:512],
            rejected_reason="; ".join(report.reasons) if not report.passed else None,
            provenance_ids=[q.provenance_ids[0] for q in cand["symbols"] if q.provenance_ids][:1],
        )
        if re.search(r"\b" + re.escape(str(f.lhs)) + r"\b", str(f.rhs)) and not re.search(
                r"(?i)рекурр|автокатал|зависит от себя|self|recursive", f.quote):
            report = FilterReport(f1=report.f1, f2=False, f3=report.f3, f4=report.f4,
                                  passed=False, reasons=report.reasons + ["E-SELF-REFERENCE"])
            f.filters = report
            f.rejected_reason = "E-SELF-REFERENCE"
        if report.passed:
            extraction.formulas.append(f)
            out.append(f)
        else:
            extraction.rejected.append({"formula": f.model_dump(mode="json"), "reason": f.rejected_reason})
    return out

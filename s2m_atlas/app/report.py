"""Stable Markdown/HTML/JSON reports from a saved ResearchPackage."""
from __future__ import annotations

import html
import json


def _q(pkg, key):
    return pkg.get(key, []) or []


def markdown(pkg: dict) -> str:
    m = pkg.get("manifest", {})
    model = (pkg.get("models") or [{}])[0]
    lines = [
        "# S2M-ATLAS v25 report",
        "",
        f"- tier: `{pkg.get('tier')}`",
        f"- seed: `{m.get('seed')}`",
        f"- version: `{m.get('version')}`",
        f"- sources: {len(_q(pkg, 'sources'))}; fragments: {len(_q(pkg, 'fragments'))}; "
        f"evidences: {len(_q(pkg, 'evidences'))}",
        f"- quantities: {len(_q(pkg, 'quantities'))}; formulas: {len(_q(pkg, 'formulas'))}; "
        f"gaps: {len(_q(pkg, 'gaps'))}",
        f"- ladder frontier: `{model.get('ladder', {}).get('frontier')}`; "
        f"index: `{model.get('ladder', {}).get('index')}`",
        "",
        "## Model values",
        "",
    ]
    values = model.get("values", {})
    if values:
        lines += ["| symbol | value |", "|---|---:|"]
        lines += [f"| {k} | {v} |" for k, v in sorted(values.items())]
    else:
        lines.append("_No solved values._")
    lines += ["", "## Formulas", ""]
    if _q(pkg, "formulas"):
        for f in _q(pkg, "formulas"):
            mark = "pass" if f.get("filters", {}).get("passed") else "rejected"
            lines.append(f"- `{f.get('lhs')} = {f.get('rhs')}` — {f.get('law_type')} / {mark}")
    else:
        lines.append("_No formulas._")
    lines += ["", "## Constraints", ""]
    if _q(pkg, "constraints"):
        for c in _q(pkg, "constraints"):
            lines.append(f"- {c.get('kind')}: `{c.get('subject')}` "
                         f"{c.get('op') or ''} {c.get('bound') if c.get('bound') is not None else ''} "
                         f"{c.get('unit') or ''}".rstrip())
    else:
        lines.append("_No constraints._")
    lines += ["", "## Gaps", ""]
    if _q(pkg, "gaps"):
        for g in _q(pkg, "gaps"):
            lines.append(f"- **{g.get('gap_type')}** — {g.get('question')}")
            for a in g.get("actions", []):
                lines.append(f"  - query: {a.get('query')} (cost {a.get('cost')})")
    else:
        lines.append("_No gaps._")
    return "\n".join(lines) + "\n"


def html_report(pkg: dict) -> str:
    md = markdown(pkg)
    return ("<!doctype html><html lang='en'><meta charset='utf-8'>"
            "<title>S2M-ATLAS v25</title><style>body{font:16px/1.5 system-ui;max-width:960px;"
            "margin:2rem auto;padding:0 1rem}pre{white-space:pre-wrap}</style><pre>"
            + html.escape(md) + "</pre></html>")


def json_report(pkg: dict) -> str:
    return json.dumps(pkg, ensure_ascii=False, sort_keys=True, indent=2)

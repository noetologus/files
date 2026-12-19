#!/usr/bin/env python3
"""G-31 anti-fixture, Python half: ast-scoped scan of s2m_atlas/**/*.py."""
from __future__ import annotations

import ast
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CFG = json.loads((Path(__file__).with_name("forbidden.json")).read_text(encoding="utf-8"))
FIXTURE = re.compile(CFG["fixture_id"])
ACCEPT = [re.compile(x) for x in CFG.get("acceptance", [])]
READ = re.compile(CFG["reads"])
BY_SYMBOL = re.compile(r"\bby\.(?:x|y|t|v1|v2|distance|path)\b", re.I)


def allowed(rel: str, line: int) -> bool:
    for lo, hi in CFG.get("py_whitelist", {}).get(rel, []):
        if lo <= line <= hi:
            return True
    return False


def scan(path: Path) -> list[dict]:
    rel = path.relative_to(ROOT).as_posix()
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    out: list[dict] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            value = node.value
            line = getattr(node, "lineno", 0)
            if allowed(rel, line):
                continue
            if FIXTURE.search(value):
                out.append({"file": rel, "line": line, "code": "E-FIXTURE-ID", "detail": value[:80]})
            if any(rx.search(value) for rx in ACCEPT):
                out.append({"file": rel, "line": line, "code": "E-ACCEPTANCE-VALUE", "detail": value[:80]})
            if READ.search(value):
                out.append({"file": rel, "line": line, "code": "E-FIXTURE-READ", "detail": value[:80]})
            for lex in CFG.get("lexemes", []):
                if lex in value.lower():
                    out.append({"file": rel, "line": line, "code": "E-DOMAIN-LEXEME", "detail": f"{lex} in {value[:60]}"})
            if BY_SYMBOL.search(value):
                out.append({"file": rel, "line": line, "code": "E-FORBIDDEN-SYMBOL", "detail": value[:80]})
        elif isinstance(node, ast.Name) and FIXTURE.search(node.id):
            line = getattr(node, "lineno", 0)
            if not allowed(rel, line):
                out.append({"file": rel, "line": line, "code": "E-FIXTURE-ID", "detail": node.id})
    return out


def main() -> int:
    files = sorted((ROOT / "s2m_atlas").rglob("*.py"))
    violations: list[dict] = []
    for path in files:
        try:
            violations.extend(scan(path))
        except SyntaxError as exc:
            violations.append({"file": path.relative_to(ROOT).as_posix(), "line": exc.lineno or 0,
                               "code": "E-PARSE", "detail": str(exc)})
    print(json.dumps({"gate": "anti-fixture-py", "scope": "s2m_atlas", "files": len(files),
                      "violations": len(violations), "details": violations[:20]}, ensure_ascii=False, indent=2))
    return 1 if violations else 0


if __name__ == "__main__":
    sys.exit(main())

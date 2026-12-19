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


ALLOW_BEGIN = "# anti-fixture: allow-begin"
ALLOW_END = "# anti-fixture: allow-end"


def marker_regions(lines: list[str]) -> list[tuple[int, int]]:
    """Explicit regions are stable under edits; line numbers are not."""
    regions: list[tuple[int, int]] = []
    start = None
    for i, line in enumerate(lines, 1):
        if ALLOW_BEGIN in line:
            start = i
        elif ALLOW_END in line and start is not None:
            regions.append((start, i))
            start = None
    return regions


def allowed(rel: str, line: int, regions: list[tuple[int, int]] = ()) -> bool:
    for lo, hi in CFG.get("py_whitelist", {}).get(rel, []):
        if lo <= line <= hi:
            return True
    for lo, hi in regions:
        if lo <= line <= hi:
            return True
    return False


def scan(path: Path) -> list[dict]:
    rel = path.relative_to(ROOT).as_posix()
    text = path.read_text(encoding="utf-8")
    regions = marker_regions(text.splitlines())
    tree = ast.parse(text, filename=str(path))
    out: list[dict] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            value = node.value
            line = getattr(node, "lineno", 0)
            if allowed(rel, line, regions):
                continue
            if FIXTURE.search(value):
                out.append({"file": rel, "line": line, "code": "E-FIXTURE-ID", "detail": value[:80]})
            if any(rx.search(value) for rx in ACCEPT):
                out.append({"file": rel, "line": line, "code": "E-ACCEPTANCE-VALUE", "detail": value[:80]})
            for lex in CFG.get("lexemes", []):
                if lex in value.lower():
                    out.append({"file": rel, "line": line, "code": "E-DOMAIN-LEXEME", "detail": f"{lex} in {value[:60]}"})
            if BY_SYMBOL.search(value):
                out.append({"file": rel, "line": line, "code": "E-FORBIDDEN-SYMBOL", "detail": value[:80]})
        elif isinstance(node, ast.Call):
            func = node.func
            name = func.id if isinstance(func, ast.Name) else (func.attr if isinstance(func, ast.Attribute) else "")
            if name in {"open", "read_text", "read_bytes", "read_csv", "load", "loads"}:
                for arg in node.args:
                    if isinstance(arg, ast.Constant) and isinstance(arg.value, str) and READ.search(arg.value):
                        out.append({"file": rel, "line": getattr(node, "lineno", 0),
                                    "code": "E-FIXTURE-READ", "detail": arg.value[:80]})
        elif isinstance(node, ast.Name) and FIXTURE.search(node.id):
            line = getattr(node, "lineno", 0)
            if not allowed(rel, line, regions):
                out.append({"file": rel, "line": line, "code": "E-FIXTURE-ID", "detail": node.id})
    return out


def scope_files() -> list[Path]:
    manifest = ROOT / "scope-manifest.json"
    if not manifest.is_file():
        raise SystemExit("anti-fixture-py: missing scope-manifest.json (manifest-scoped scan is mandatory)")
    data = json.loads(manifest.read_text(encoding="utf-8"))
    files = []
    for rel in data.get("files", []):
        if rel.endswith(".py"):
            path = ROOT / rel
            if path.is_file():
                files.append(path)
    return sorted(files)


def main() -> int:
    files = scope_files()
    violations: list[dict] = []
    for path in files:
        try:
            violations.extend(scan(path))
        except SyntaxError as exc:
            violations.append({"file": path.relative_to(ROOT).as_posix(), "line": exc.lineno or 0,
                               "code": "E-PARSE", "detail": str(exc)})
    print(json.dumps({"gate": "anti-fixture-py", "scope": "scope-manifest", "files": len(files),
                      "violations": len(violations), "details": violations[:20]}, ensure_ascii=False, indent=2))
    return 1 if violations else 0


if __name__ == "__main__":
    sys.exit(main())

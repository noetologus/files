"""Diff-scoped mutation campaign with six operators.

The engine applies one AST-level mutant at a time, runs a named test, and
restores the source in a finally block.  A survivor is a real defect in the
test suite, not a reason to relax the gate.
"""
from __future__ import annotations

import ast
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PY_TARGETS = [ROOT / "s2m_atlas" / "math" / "ladder.py"]
JS_TARGETS = [ROOT / "assets" / "domain" / "ladder.js"]
PY_TEST = [sys.executable, "-m", "pytest", "-q", "tests/unit/test_requirements.py"]
JS_TEST = ["node", "tools/tz-acceptance.js"]


@dataclass
class Mutant:
    id: str
    file: str
    operator: str
    line: int
    original: str
    replacement: str


class _PyMutator(ast.NodeTransformer):
    """Mutate the first reachable node of one kind.

    Every visitor calls ``generic_visit`` first: returning a node without it
    prunes the traversal, and a comparison nested in an ``if`` body would never
    be mutated, so the campaign would report fewer mutants than it claims.
    """

    def __init__(self, operator: str):
        self.operator = operator
        self.hit = None

    def visit_Compare(self, node):
        node = self.generic_visit(node)
        if self.operator == "flip-compare" and self.hit is None:
            inverse = {ast.Lt: ast.LtE, ast.LtE: ast.Lt, ast.Gt: ast.GtE, ast.GtE: ast.Gt,
                       ast.Eq: ast.NotEq, ast.NotEq: ast.Eq, ast.In: ast.NotIn, ast.NotIn: ast.In}
            op = node.ops[0]
            if type(op) in inverse:
                node.ops[0] = inverse[type(op)]()
                self.hit = node.lineno
        return node

    def visit_BinOp(self, node):
        node = self.generic_visit(node)
        if self.operator == "arithmetic" and self.hit is None:
            if isinstance(node.op, ast.Add):
                node.op = ast.Sub(); self.hit = node.lineno
            elif isinstance(node.op, ast.Sub):
                node.op = ast.Add(); self.hit = node.lineno
            elif isinstance(node.op, ast.Mult):
                node.op = ast.Div(); self.hit = node.lineno
        return node

    def visit_Constant(self, node):
        node = self.generic_visit(node)
        if self.operator == "constant" and self.hit is None and isinstance(node.value, (int, float)):
            node.value = node.value + 1 if node.value else 1
            self.hit = node.lineno
        return node

    def visit_If(self, node):
        node = self.generic_visit(node)
        if self.operator == "negate-condition" and self.hit is None:
            node.test = ast.UnaryOp(op=ast.Not(), operand=node.test)
            self.hit = node.lineno
        return node

    def visit_Return(self, node):
        node = self.generic_visit(node)
        if self.operator == "return-none" and self.hit is None and node.value is not None:
            node.value = ast.Constant(value=None)
            self.hit = node.lineno
        return node

    def visit_BoolOp(self, node):
        node = self.generic_visit(node)
        if self.operator == "boolean" and self.hit is None:
            node.op = ast.Or() if isinstance(node.op, ast.And) else ast.And()
            self.hit = node.lineno
        return node


def py_mutants() -> list[Mutant]:
    out: list[Mutant] = []
    for path in PY_TARGETS:
        src = path.read_text(encoding="utf-8")
        tree = ast.parse(src)
        for op in ("flip-compare", "arithmetic", "constant", "negate-condition", "return-none", "boolean"):
            mut = _PyMutator(op)
            new = mut.visit(ast.parse(src))
            if mut.hit is None:
                continue
            ast.fix_missing_locations(new)
            try:
                text = ast.unparse(new)
            except Exception:
                continue
            out.append(Mutant(f"py-{path.stem}-{op}", path.relative_to(ROOT).as_posix(), op,
                              mut.hit, src, text))
    return out


def _in_comment(src: str, pos: int) -> bool:
    line_start = src.rfind("\n", 0, pos) + 1
    line = src[line_start:pos]
    if "//" in line:
        return True
    return src.rfind("/*", 0, pos) > src.rfind("*/", 0, pos)


def js_mutants() -> list[Mutant]:
    out: list[Mutant] = []
    rules = {
        "flip-compare": (r"===", "!=="),
        "arithmetic": (r"\+", "-"),
        "constant": (r"\b0\b", "1"),
        "negate-condition": (r"if \(([^)]*)\)", r"if (!(\1))"),
        "return-none": (r"return ([^;]+);", "return null;"),
        "boolean": (r"(pass:[^\n]*?)&&", r"\1||"),
    }
    for path in JS_TARGETS:
        src = path.read_text(encoding="utf-8")
        for op, (pat, rep) in rules.items():
            m = None
            for cand in re.finditer(pat, src):
                if not _in_comment(src, cand.start()):
                    m = cand
                    break
            if not m:
                continue
            text = src[:m.start()] + m.expand(rep) + src[m.end():]
            out.append(Mutant(f"js-{path.stem}-{op}", path.relative_to(ROOT).as_posix(), op,
                              src[:m.start()].count("\n") + 1, src, text))
    return out


def _run(test_cmd: list[str], timeout: float = 10.0) -> tuple[bool, str]:
    """Run one probe; a timeout kills the whole process group.

    The probe itself starts subprocesses (coverage, node).  Killing only the
    direct child leaves those alive and holding the pipe open, so ``communicate``
    would block past the timeout and the gate would hang instead of reporting.
    """
    env = dict(os.environ, U3VE_MUTATION_ACTIVE="1")
    proc = subprocess.Popen(test_cmd, cwd=ROOT, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, env=env,
                            start_new_session=True)
    try:
        out, _ = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            proc.kill()
        proc.communicate()
        return True, "test timeout: mutant did not terminate"
    return proc.returncode != 0, (out or "")[-400:]


def _pristine(file: str) -> str | None:
    """The committed source of a mutation target, or None outside a git tree."""
    try:
        proc = subprocess.run(["git", "show", f"HEAD:{file}"], cwd=ROOT,
                              capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return None
    return proc.stdout if proc.returncode == 0 else None


def _restore_orphans(files: list[str]) -> list[str]:
    """Put back any target left mutated by an interrupted campaign.

    A SIGKILL or a hard timeout skips the ``finally`` block, and the next campaign
    would then treat the mutant as the original, stacking mutations.  The committed
    source is the only trustworthy original, so it is restored before mutating.
    """
    repaired = []
    for file in files:
        pristine = _pristine(file)
        path = ROOT / file
        if pristine is not None and path.is_file() and path.read_text(encoding="utf-8") != pristine:
            path.write_text(pristine, encoding="utf-8")
            repaired.append(file)
    return repaired


def _install_restore_handlers() -> None:
    """Turn SIGTERM/SIGINT into SystemExit so the ``finally`` block still runs."""
    def stop(*_):
        raise SystemExit(1)

    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            signal.signal(sig, stop)
        except ValueError:
            pass


def campaign() -> dict:
    _install_restore_handlers()
    files = sorted({*[p.relative_to(ROOT).as_posix() for p in PY_TARGETS],
                    *[p.relative_to(ROOT).as_posix() for p in JS_TARGETS]})
    repaired = _restore_orphans(files)
    mutants = py_mutants() + js_mutants()
    originals = {m.file: (ROOT / m.file).read_text(encoding="utf-8") for m in mutants}
    results = []
    for m in mutants:
        path = ROOT / m.file
        try:
            path.write_text(m.replacement, encoding="utf-8")
            killed, detail = _run(PY_TEST if m.file.endswith(".py") else JS_TEST)
        finally:
            path.write_text(originals[m.file], encoding="utf-8")
        if os.environ.get("U3VE_MUTATION_DEBUG") == "1":
            print(m.id, path.read_text(encoding="utf-8") == originals[m.file], flush=True)
        results.append({"id": m.id, "file": m.file, "operator": m.operator, "line": m.line,
                        "status": "KILLED" if killed else "SURVIVED", "detail": detail if killed else ""})
    killed = sum(1 for r in results if r["status"] == "KILLED")
    total = len(results)
    survivors = total - killed
    pct = (survivors / total * 100.0) if total else 0.0
    return {"gate": "mutation", "mutants": total, "killed": killed, "survivors": survivors,
            "survivors_pct": round(pct, 2), "threshold_pct": 5.0, "repaired": repaired,
            "ok": total > 0 and pct <= 5.0, "results": results}


def main() -> int:
    report = campaign()
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())

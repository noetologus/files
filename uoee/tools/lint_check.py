"""Гейт стиля и синтаксиса: python (ruff, если есть) + node --check для JS.

Проверяет:
* каждый python-файл компилируется и проходит ruff, если он установлен;
* каждый JS-файл проходит `node --check`;
* нет длинных строк (>120) и табов в продуктовом коде;
* нет отладочных `print(`/`console.log(` в backend и frontend.

Запуск: python3 tools/lint_check.py
"""
from __future__ import annotations

import py_compile
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKIP = {"__pycache__", ".venv", "node_modules", "tests"}
DEBUG = ("print(", "console.log(", "breakpoint(", "pdb.set_trace(")


def python_files() -> list[Path]:
    """Продуктовые python-файлы."""
    return sorted(path for path in ROOT.rglob("*.py")
                  if not any(part in SKIP for part in path.relative_to(ROOT).parts)
                  and "tools" not in path.relative_to(ROOT).parts[:1])


def js_files() -> list[Path]:
    """JS-файлы интерфейса."""
    return sorted((ROOT / "frontend" / "static").glob("*.js"))


def main() -> int:
    """Точка входа."""
    problems: list[str] = []
    with tempfile.TemporaryDirectory() as tmp:
        for path in python_files():
            try:
                py_compile.compile(str(path), cfile=str(Path(tmp) / "out.pyc"), doraise=True)
            except py_compile.PyCompileError as error:
                problems.append(f"{path.relative_to(ROOT)}: {error.msg.splitlines()[-1]}")
            for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                if len(line) > 120:
                    problems.append(f"{path.relative_to(ROOT)}:{number} строка длиннее 120 символов")
                if "\t" in line:
                    problems.append(f"{path.relative_to(ROOT)}:{number} табуляция")
                allowed = "file=sys.stderr" in line or "tools" in path.relative_to(ROOT).parts
                if any(marker in line for marker in DEBUG) and not allowed:
                    problems.append(f"{path.relative_to(ROOT)}:{number} отладочный вывод: {line.strip()[:50]}")
    node = shutil.which("node")
    for path in js_files():
        text = path.read_text(encoding="utf-8")
        for number, line in enumerate(text.splitlines(), 1):
            if any(marker in line for marker in DEBUG) and not line.strip().startswith("//"):
                problems.append(f"frontend/static/{path.name}:{number} отладочный вывод")
        if node is None:
            continue
        result = subprocess.run([node, "--check", str(path)], capture_output=True, text=True)
        if result.returncode != 0:
            problems.append(f"frontend/static/{path.name}: {result.stderr.strip().splitlines()[-1]}")
    ruff = shutil.which("ruff")
    if ruff:
        result = subprocess.run([ruff, "check", str(ROOT / "backend")], capture_output=True, text=True)
        if result.returncode != 0:
            problems.append("ruff: " + result.stdout.strip().splitlines()[-1])
    else:
        print("ruff не установлен — пропущен (python компилируется)")
    print(f"python-файлов={len(python_files())}, js-файлов={len(js_files())}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: стиль и синтаксис в порядке")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

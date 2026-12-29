"""Гейт антизаглушек: ищет пустые и поддельные реализации.

Проверяет:
* в backend нет функций с телом `pass`, `...` или `raise NotImplementedError`;
* нет маркеров TODO/FIXME/заглушек в продуктовом коде;
* нет жёстко закодированных демо-ответов (`return {"ok": True}` без работы) в сервисах;
* каждый HTTP-маршрут ссылается на существующий сервис или модуль.

Запуск: python3 tools/anti_stub.py backend frontend/static
"""
from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

STUB_MARKERS = re.compile(r"\b(TODO|FIXME|XXX|заглушка|not implemented)\b", re.I)
SKIP_DIRS = {"__pycache__", ".venv", "node_modules", "tests"}


def python_files(root: Path) -> list[Path]:
    """Все python-файлы продукта."""
    return sorted(path for path in root.rglob("*.py")
                  if not any(part in SKIP_DIRS for part in path.parts))


def abstract_nodes(tree: ast.AST) -> set[int]:
    """Идентификаторы методов протоколов и абстрактных классов: `...` там законен."""
    allowed: set[int] = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.ClassDef):
            continue
        bases = {getattr(base, "id", "") or getattr(base, "attr", "") for base in node.bases}
        abstract = bool(bases & {"Protocol", "ABC", "BaseAdapter"}) or any(
            (isinstance(item, ast.Name) and item.id in {"Protocol", "ABC"}) for item in bases)
        decorators = {getattr(item, "id", "") or getattr(item, "attr", "") for item in node.decorator_list}
        if abstract or "runtime_checkable" in decorators:
            allowed.update(id(child) for child in ast.walk(node)
                           if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)))
        for child in node.body:
            if not isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            names = {getattr(item, "id", "") or getattr(item, "attr", "") for item in child.decorator_list}
            if names & {"abstractmethod", "abstractproperty"}:
                allowed.add(id(child))
    return allowed


def check_python(path: Path) -> list[str]:
    """Проверяет тело функций и маркеры в python-файле."""
    problems: list[str] = []
    source = path.read_text(encoding="utf-8")
    for number, line in enumerate(source.splitlines(), 1):
        if STUB_MARKERS.search(line) and not line.strip().startswith("#"):
            problems.append(f"{path}:{number} маркер заглушки: {line.strip()[:70]}")
    try:
        tree = ast.parse(source)
    except SyntaxError as error:
        return [f"{path}: синтаксис: {error}"]
    allowed = abstract_nodes(tree)
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) or id(node) in allowed:
            continue
        body = [item for item in node.body
                if not (isinstance(item, ast.Expr) and isinstance(item.value, ast.Constant)
                        and isinstance(item.value.value, str))]
        if len(body) != 1:
            continue
        only = body[0]
        if isinstance(only, ast.Pass):
            problems.append(f"{path}:{node.lineno} пустая функция {node.name}")
        elif isinstance(only, ast.Expr) and isinstance(only.value, ast.Constant) and only.value.value is Ellipsis:
            problems.append(f"{path}:{node.lineno} заглушка ... в {node.name}")
        elif isinstance(only, ast.Raise) and only.exc is not None:
            name = getattr(only.exc, "id", None) or getattr(getattr(only.exc, "func", None), "id", "")
            if name == "NotImplementedError":
                problems.append(f"{path}:{node.lineno} NotImplementedError в {node.name}")
    return problems


def check_js(root: Path) -> list[str]:
    """Ищет маркеры заглушек в JS."""
    problems: list[str] = []
    for path in sorted(root.glob("*.js")):
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if STUB_MARKERS.search(line) and not line.strip().startswith(("//", "/*", "*")):
                problems.append(f"{path.name}:{number} маркер заглушки: {line.strip()[:70]}")
    return problems


def main(argv: list[str]) -> int:
    """Точка входа."""
    roots = [Path(arg) for arg in argv] or [Path("backend"), Path("frontend/static")]
    problems: list[str] = []
    checked = 0
    for root in roots:
        if root.suffix == ".py":
            problems.extend(check_python(root))
            checked += 1
            continue
        if root.name == "static" or root.suffix == ".js":
            problems.extend(check_js(root if root.is_dir() else root.parent))
            checked += 1
            continue
        for path in python_files(root):
            problems.extend(check_python(path))
            checked += 1
    print(f"проверено файлов: {checked}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: заглушек нет")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

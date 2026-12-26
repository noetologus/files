"""Гейт архитектурных границ: домен не знает про I/O, порты отделены от адаптеров.

Правила:
* `backend/ir`, `backend/graphindex`, `backend/core` не импортируют fastapi, sqlalchemy,
  requests, httpx и модули `backend.api`, `backend.db`, `backend.services`, `backend.adapters`;
* `backend/ports` не импортирует `backend.adapters` и `backend.api`;
* `backend/adapters` не импортирует `backend.api` и `backend.services`;
* сервисы не импортируют `backend.api`;
* фронтенд не обращается к DOM-хранилищу напрямую из `api.js`.

Запуск: python3 tools/arch_check.py
"""
from __future__ import annotations

import ast
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PURE = {"backend/ir", "backend/graphindex", "backend/core"}
FORBIDDEN = {
    "backend/ir": {"fastapi", "sqlalchemy", "requests", "httpx", "backend.api", "backend.db",
                   "backend.services", "backend.adapters"},
    "backend/graphindex": {"fastapi", "sqlalchemy", "requests", "httpx", "backend.api",
                           "backend.db", "backend.services", "backend.adapters"},
    "backend/core": {"fastapi", "sqlalchemy", "requests", "httpx", "backend.api", "backend.db",
                     "backend.services", "backend.adapters"},
    "backend/ports": {"fastapi", "sqlalchemy", "backend.api", "backend.adapters"},
    "backend/adapters": {"fastapi", "backend.api", "backend.services"},
    "backend/services": {"backend.api"},
    "backend/graphindex/index.py": {"fastapi", "sqlalchemy"},
}


def imports_of(path: Path) -> set[str]:
    """Модули, импортированные файлом."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            names.add(node.module)
    return names


def matches(module: str, rule: str) -> bool:
    """Совпадает ли модуль с запрещённым префиксом."""
    return module == rule or module.startswith(rule + ".")


def main() -> int:
    """Точка входа."""
    problems: list[str] = []
    checked = 0
    for rule, forbidden in FORBIDDEN.items():
        target = ROOT / rule
        paths = [target] if target.is_file() else sorted(target.rglob("*.py"))
        for path in paths:
            if "__pycache__" in path.parts:
                continue
            checked += 1
            for module in imports_of(path):
                for banned in forbidden:
                    if matches(module, banned):
                        problems.append(f"{path.relative_to(ROOT)}: запрещённый импорт {module}")
    api_source = (ROOT / "frontend" / "static" / "api.js").read_text(encoding="utf-8")
    for marker in ("localStorage", "sessionStorage", "document."):
        if marker in api_source:
            problems.append(f"frontend/static/api.js: прямой доступ к {marker}")
    print(f"проверено файлов: {checked}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: границы слоёв соблюдены")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

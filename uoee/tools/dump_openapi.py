#!/usr/bin/env python3
"""Выгружает OpenAPI-схему приложения в `docs/openapi.json` (§21.4 п.21).

Схема — артефакт документации: её можно отдать внешнему потребителю без запуска
сервера. `--check` падает, если файл разошёлся с кодом.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "docs" / "openapi.json"
sys.path.insert(0, str(ROOT))


def build() -> dict:
    """Схема приложения без инициализации БД."""
    from backend.api.app import create_app

    app = create_app(init_database=False)
    return app.openapi()


def main(argv: list[str] | None = None) -> int:
    """Точка входа: запись или проверка свежести."""
    parser = argparse.ArgumentParser(description="OpenAPI в docs/openapi.json")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)

    schema = build()
    text = json.dumps(schema, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    if args.check:
        if not TARGET.exists():
            print("нет docs/openapi.json: запустите tools/dump_openapi.py")
            return 1
        if TARGET.read_text(encoding="utf-8") != text:
            print("docs/openapi.json устарел: запустите tools/dump_openapi.py")
            return 1
        print(f"docs/openapi.json актуален: маршрутов {len(schema['paths'])}")
        return 0
    TARGET.write_text(text, encoding="utf-8")
    print(f"docs/openapi.json: маршрутов {len(schema['paths'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

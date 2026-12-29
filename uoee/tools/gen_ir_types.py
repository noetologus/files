"""Генератор frontend/static/ir-types.js из contracts/ir-types.json (§26.8).

Справка по 32 каноническим типам IR должна работать оффлайн, поэтому контракт
встраивается в бандл. `--check` — freshness-гейт для CI.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "contracts" / "ir-types.json"
TARGET = ROOT / "frontend" / "static" / "ir-types.js"

HEADER = """/* Сгенерировано tools/gen_ir_types.py из contracts/ir-types.json.
   Справка §26.8: 32 канонических типа IR. Не редактировать вручную. */
"""


def render(contract: dict) -> str:
    """Текст модуля для браузера."""
    return HEADER + "window.IR_TYPES = " + json.dumps(contract, ensure_ascii=False, indent=1) + ";\n"


def main(argv: list[str] | None = None) -> int:
    """Пишет файл или сверяет его с контрактом."""
    parser = argparse.ArgumentParser(description="Типы IR для справки")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    contract = json.loads(SOURCE.read_text(encoding="utf-8"))
    text = render(contract)
    if args.check:
        current = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if current != text:
            print("ir-types.js устарел: запустите python3 tools/gen_ir_types.py")
            return 1
        print(f"ir-types.js актуален: {len(contract['types'])} типов")
        return 0
    TARGET.write_text(text, encoding="utf-8")
    print(f"ir-types.js: {len(contract['types'])} типов")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Генератор frontend/static/tour-contract.js из contracts/tour.json (§26.4).

Тур из восьми шагов должен работать оффлайн, поэтому контракт встраивается в
бандл. `--check` — freshness-гейт для CI.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "contracts" / "tour.json"
TARGET = ROOT / "frontend" / "static" / "tour-contract.js"

HEADER = """/* Сгенерировано tools/gen_tour.py из contracts/tour.json.
   Тур §26.4: восемь шагов на демо-данных. Не редактировать вручную. */
"""


def render(contract: dict) -> str:
    """Текст модуля для браузера."""
    return HEADER + "window.TOUR = " + json.dumps(contract, ensure_ascii=False, indent=1) + ";\n"


def main(argv: list[str] | None = None) -> int:
    """Пишет файл или сверяет его с контрактом."""
    parser = argparse.ArgumentParser(description="Тур §26.4")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    contract = json.loads(SOURCE.read_text(encoding="utf-8"))
    text = render(contract)
    if args.check:
        current = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if current != text:
            print("tour-contract.js устарел: запустите python3 tools/gen_tour.py")
            return 1
        print(f"tour-contract.js актуален: {len(contract['steps'])} шагов")
        return 0
    TARGET.write_text(text, encoding="utf-8")
    print(f"записано {TARGET.relative_to(ROOT)}: {len(contract['steps'])} шагов")
    return 0


if __name__ == "__main__":
    sys.exit(main())

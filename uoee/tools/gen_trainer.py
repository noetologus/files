"""Генератор frontend/static/trainer-contract.js из contracts/preview-trainer.json (§26.7).

Оффлайн-страница не может читать контракты из каталога, поэтому тренер
встраивается в бандл. `--check` сверяет файл с контрактом (freshness-гейт).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "contracts" / "preview-trainer.json"
TARGET = ROOT / "frontend" / "static" / "trainer-contract.js"

HEADER = """/* Сгенерировано tools/gen_trainer.py из contracts/preview-trainer.json.
   Тренер операций §26.7: три блока в каждом предпросмотре. Не редактировать вручную. */
"""


def render(contract: dict) -> str:
    """Текст модуля для браузера."""
    payload = json.dumps(contract, ensure_ascii=False, indent=1)
    return (HEADER + "window.TRAINER = " + payload + ";\n")


def main(argv: list[str] | None = None) -> int:
    """Пишет файл или сверяет его с контрактом."""
    parser = argparse.ArgumentParser(description="Тренер операций §26.7")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)

    contract = json.loads(SOURCE.read_text(encoding="utf-8"))
    text = render(contract)
    if args.check:
        current = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if current != text:
            print("trainer-contract.js устарел: запустите python3 tools/gen_trainer.py")
            return 1
        print(f"trainer-contract.js актуален: {len(contract['operations'])} операций")
        return 0
    TARGET.write_text(text, encoding="utf-8")
    print(f"записано {TARGET.relative_to(ROOT)}: {len(contract['operations'])} операций")
    return 0


if __name__ == "__main__":
    sys.exit(main())

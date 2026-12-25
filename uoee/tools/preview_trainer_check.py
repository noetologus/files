"""Гейт тренера операций §26.7: три русских блока в каждом предпросмотре.

Проверяет: 11 операций конвейера, непустые и содержательные блоки «что
произойдёт / что будет потеряно / как отменить», живые кнопки отмены и
применения, актуальность сгенерированного `trainer-contract.js` и наличие
вызовов `U.trainer(...)` для каждой операции в коде интерфейса.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"
STATIC = ROOT / "frontend" / "static"
MIN_TEXT = 40


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Тренер операций §26.7")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    contract = json.loads((CONTRACTS / "preview-trainer.json").read_text(encoding="utf-8"))
    actions = set(json.loads((CONTRACTS / "ui-actions.json").read_text(encoding="utf-8"))["actions"])
    registry = json.loads((CONTRACTS / "ui-registry.json").read_text(encoding="utf-8"))
    screens = set(registry["$meta"]["screen_aliases"].values()) | set(
        name.split(".")[0] for name in actions)
    code = "\n".join(path.read_text(encoding="utf-8") for path in STATIC.glob("*.js"))
    app = (STATIC / "app.js").read_text(encoding="utf-8")
    i18n = (STATIC / "i18n.js").read_text(encoding="utf-8")

    problems: list[str] = []
    keys: list[str] = []
    for operation in contract["operations"]:
        key = operation["key"]
        keys.append(key)
        for block in contract["blocks"]:
            text = str(operation.get(block + "_ru", "")).strip()
            if len(text) < MIN_TEXT:
                problems.append(f"{key}.{block}: текст короче {MIN_TEXT} символов")
        for field in ("undo_act", "apply_act"):
            name = operation.get(field)
            if not name:
                problems.append(f"{key}: нет {field}")
            elif name not in actions:
                problems.append(f"{key}: {field}={name} отсутствует в контракте действий")
        if f'U.trainer("{key}")' not in code:
            problems.append(f"{key}: нет вызова U.trainer в интерфейсе")
        if operation.get("screen") not in screens and f'"{operation.get("screen")}"' not in app:
            problems.append(f"{key}: экран {operation.get('screen')!r} не найден")

    if len(contract["operations"]) != 11:
        problems.append(f"операций {len(contract['operations'])} вместо 11")
    if len(set(keys)) != len(keys):
        problems.append("ключи операций повторяются")
    for label in ("trainer.happens", "trainer.lost", "trainer.undo"):
        if f'"{label}"' not in i18n:
            problems.append(f"нет ключа локализации {label}")

    sys.path.insert(0, str(ROOT / "tools"))
    from gen_trainer import TARGET, render  # noqa: PLC0415 - локальный импорт генератора

    if not TARGET.exists() or TARGET.read_text(encoding="utf-8") != render(contract):
        problems.append("trainer-contract.js устарел: запустите tools/gen_trainer.py")

    report = {"operations": len(keys), "blocks": len(contract["blocks"])}
    if args.json:
        print(json.dumps(report, ensure_ascii=False))
    else:
        print(f"тренер операций: {report['operations']} операций × {report['blocks']} блока")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: каждый предпросмотр показывает «что произойдёт / что потеряется / как отменить»")
    return 0


if __name__ == "__main__":
    sys.exit(main())

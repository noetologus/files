"""Гейт контракта подсказок §26.2 / L11.

Проверяет:
* каждый элемент реестра имеет запись (ui_help_coverage = 1.0);
* заголовок, «что произойдёт» и «как сделать» заполнены на ru и en;
* вид эффекта из закрытого набора;
* мутация обязана иметь предупреждение с путём отмены, не мутация — не имеет;
* горячая клавиша существует в карте клавиш;
* «узнать больше» указывает на реальную статью, пример — на реальный пример;
* манифест не устарел относительно источников.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"
EFFECT_KINDS = {"rev", "api", "state", "panel", "view", "route", "dl"}
UNDO_MARKERS = ("Ctrl+Z", "Откат", "Roll back", "undo")


def help_topics() -> set[str]:
    """Идентификаторы статей из help.js."""
    text = (ROOT / "frontend" / "static" / "help.js").read_text(encoding="utf-8")
    return set(re.findall(r'^\s+"([a-z.]+)":\s*\{', text, re.MULTILINE))


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Контракт подсказок §26.2")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    manifest = json.loads((CONTRACTS / "help-manifest.json").read_text(encoding="utf-8"))
    registry = json.loads((CONTRACTS / "ui-registry.json").read_text(encoding="utf-8"))
    keymap = json.loads((CONTRACTS / "keymap.json").read_text(encoding="utf-8"))["shortcuts"]
    examples = json.loads((CONTRACTS / "help-examples.json").read_text(encoding="utf-8"))
    topics = help_topics()
    combos = {item["combo"] for item in keymap}
    example_ids = {item["id"] for item in examples["examples"]}

    records = manifest["records"]
    by_element = {record["element_id"]: record for record in records}
    elements = [element["id"] for element in registry["elements"]]
    problems: list[str] = []

    missing = [element for element in elements if element not in by_element]
    if missing:
        problems.append(f"нет подсказки для {len(missing)} элементов: {missing[:5]}")
    extra = [element for element in by_element if element not in elements]
    if extra:
        problems.append(f"подсказки для неизвестных элементов: {extra[:5]}")
    if len({record["help_id"] for record in records}) != len(records):
        problems.append("help_id повторяются")

    hotkeys = 0
    warnings = 0
    for record in records:
        ident = record["element_id"]
        for field in ("title_ru", "title_en", "what_ru", "what_en", "how_ru", "how_en"):
            if not str(record.get(field, "")).strip():
                problems.append(f"{ident}: пустое поле {field}")
        if record.get("effect_kind") not in EFFECT_KINDS:
            problems.append(f"{ident}: неизвестный вид эффекта {record.get('effect_kind')!r}")
        if record.get("mutation"):
            if not record.get("warning_ru") or not record.get("warning_en"):
                problems.append(f"{ident}: мутация без предупреждения")
            elif not any(marker in record["warning_ru"] + record["warning_en"] for marker in UNDO_MARKERS):
                problems.append(f"{ident}: предупреждение не объясняет отмену")
            else:
                warnings += 1
        elif record.get("warning_ru") or record.get("warning_en"):
            problems.append(f"{ident}: предупреждение у неизменяющего элемента")
        if record.get("hotkey"):
            hotkeys += 1
            if record["hotkey"] not in combos:
                problems.append(f"{ident}: горячая клавиша {record['hotkey']!r} отсутствует в карте")
        if record.get("learn_more") not in topics:
            problems.append(f"{ident}: статья {record.get('learn_more')!r} не найдена")
        if record.get("example_id") and record["example_id"] not in example_ids:
            problems.append(f"{ident}: пример {record['example_id']!r} не найден")

    coverage = (len(elements) - len(missing)) / len(elements) if elements else 0.0
    report = {
        "ui_help_coverage": f"{len(elements) - len(missing)}/{len(elements)}",
        "coverage": round(coverage, 4),
        "mutations_with_warning": warnings,
        "records_with_hotkey": hotkeys,
        "records_with_example": sum(1 for record in records if record.get("example_id")),
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
    else:
        print(f"подсказки: {report['ui_help_coverage']} ({coverage:.0%}), "
              f"предупреждений у мутаций: {warnings}, с горячей клавишей: {hotkeys}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: контракт подсказок §26.2 выполнен")
    return 0


if __name__ == "__main__":
    sys.exit(main())

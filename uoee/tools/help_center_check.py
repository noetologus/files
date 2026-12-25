"""Гейт Help Center §26.3 / §26.8 (L11).

Проверяет девять разделов и их счётчики, полноту ru/en, отсутствие мёртвых
кнопок (каждый `act` существует в контракте действий) и то, что глоссарий и
горячие клавиши действительно подставляются из своих контрактов.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"

REQUIRED_SECTIONS = ["quickstart", "scenarios", "operations", "glossary", "formats",
                     "validation", "shortcuts", "faq", "limits"]
MIN_ITEMS = {"quickstart": 7, "scenarios": 12, "operations": 11, "glossary": 60,
             "formats": 10, "validation": 12, "shortcuts": 20, "faq": 30, "limits": 8}


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Help Center §26.3")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    center = json.loads((CONTRACTS / "help-center.json").read_text(encoding="utf-8"))
    glossary = json.loads((CONTRACTS / "glossary.json").read_text(encoding="utf-8"))
    keymap = json.loads((CONTRACTS / "keymap.json").read_text(encoding="utf-8"))
    actions = set(json.loads((CONTRACTS / "ui-actions.json").read_text(encoding="utf-8"))["actions"])
    problems: list[str] = []

    ids = [section["id"] for section in center["sections"]]
    if ids != REQUIRED_SECTIONS:
        problems.append(f"разделы не совпадают с §26.3: {ids}")
    counts = {"glossary": len(glossary["terms"]), "shortcuts": len(keymap["shortcuts"])}

    for section in center["sections"]:
        sid = section["id"]
        for field in ("title_ru", "title_en", "intro_ru", "intro_en"):
            if not str(section.get(field, "")).strip():
                problems.append(f"{sid}: пустое поле {field}")
        count = counts.get(sid, len(section["items"]))
        counts[sid] = count
        if count < MIN_ITEMS.get(sid, 0):
            problems.append(f"{sid}: {count} < {MIN_ITEMS[sid]}")
        for index, item in enumerate(section["items"]):
            for field in ("title_ru", "title_en", "body_ru", "body_en"):
                if not str(item.get(field, "")).strip():
                    problems.append(f"{sid}[{index}]: пустое поле {field}")
            act = item.get("act")
            if act and act not in actions:
                problems.append(f"{sid}[{index}]: мёртвая кнопка {act!r}")

    if args.json:
        print(json.dumps({"counts": counts, "sections": len(ids)}, ensure_ascii=False, indent=1))
    else:
        print("разделы: " + ", ".join(f"{sid}={counts.get(sid, 0)}" for sid in REQUIRED_SECTIONS))
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: Help Center §26.3 заполнен, мёртвых кнопок нет")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Вставляет в i18n.js сгенерированные подписи действий и справку по элементам UI (§13).

Блок между маркерами GENERATED-UI пересоздаётся целиком из contracts/ui-registry.json
и contracts/ui-actions.json, поэтому подписи и справка всегда совпадают с реестром.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BEGIN = "  /* BEGIN GENERATED UI */"
END = "  /* END GENERATED UI */"


def _pairs(entries: list[tuple[str, str]]) -> str:
    """Формирует строки словаря в стиле i18n.js."""
    return ",\n".join(f'    "{key}": {json.dumps(value, ensure_ascii=False)}' for key, value in entries)


def build_block() -> str:
    """Собирает блок сгенерированных ключей ru/en."""
    registry = json.loads((ROOT / "contracts" / "ui-registry.json").read_text(encoding="utf-8"))
    actions = json.loads((ROOT / "contracts" / "ui-actions.json").read_text(encoding="utf-8"))["actions"]
    ru: list[tuple[str, str]] = []
    en: list[tuple[str, str]] = []
    for act, texts in sorted(actions.items()):
        ru.append((f"act.{act}", texts["ru"]))
        en.append((f"act.{act}", texts["en"]))
    screens = registry["$meta"]["screen_aliases"]
    for element in registry["elements"]:
        ident = element["id"]
        parts = ident.split(".")
        screen = screens.get(parts[1], parts[1])
        name = parts[-1]
        texts = actions[element["act"]]
        key = f"help.{screen}.{name}"
        ru.append((key, texts["help_ru"]))
        en.append((key, texts["help_en"]))
    for element in registry["elements"]:
        parts = element["id"].split(".")
        screen = screens.get(parts[1], parts[1])
        key = f"ui.title.{element['id']}"
        ru.append((key, f"{actions[element['act']]['ru']} · {screen}"))
        en.append((key, f"{actions[element['act']]['en']} · {screen}"))
    body = ["  /* BEGIN GENERATED UI */", "  Object.assign(ru, {", _pairs(ru), "  });",
            "  Object.assign(en, {", _pairs(en), "  });", "  /* END GENERATED UI */"]
    return "\n".join(body)


def main() -> int:
    """Переписывает сгенерированный блок в i18n.js."""
    path = ROOT / "frontend" / "static" / "i18n.js"
    text = path.read_text(encoding="utf-8")
    block = build_block()
    if BEGIN in text and END in text:
        head, rest = text.split(BEGIN, 1)
        _, tail = rest.split(END, 1)
        text = head + block.lstrip() + tail
    else:
        marker = "  const state = { lang:"
        text = text.replace(marker, block + "\n" + marker, 1)
    path.write_text(text, encoding="utf-8")
    print("i18n.js: generated UI block updated")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Вставляет в i18n.js сгенерированные подписи действий и справку по элементам UI (§13).

Блок между маркерами GENERATED-UI пересоздаётся целиком из contracts/ui-registry.json
и contracts/ui-actions.json, поэтому подписи и справка всегда совпадают с реестром.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
BEGIN = "  /* BEGIN GENERATED UI */"
END = "  /* END GENERATED UI */"
ERROR_BEGIN = "  /* BEGIN GENERATED ERRORS */"
ERROR_END = "  /* END GENERATED ERRORS */"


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
    empty = json.loads((ROOT / "contracts" / "empty-states.json").read_text(encoding="utf-8"))
    for item in empty["screens"]:
        ru.append((f"empty.{item['screen']}.title", item["title_ru"]))
        ru.append((f"empty.{item['screen']}.hint", item["hint_ru"]))
        en.append((f"empty.{item['screen']}.title", item["title_en"]))
        en.append((f"empty.{item['screen']}.hint", item["hint_en"]))
    for element in registry["elements"]:
        parts = element["id"].split(".")
        screen = screens.get(parts[1], parts[1])
        key = f"ui.title.{element['id']}"
        ru.append((key, f"{actions[element['act']]['ru']} · {screen}"))
        en.append((key, f"{actions[element['act']]['en']} · {screen}"))
    body = ["  /* BEGIN GENERATED UI */", "  Object.assign(ru, {", _pairs(ru), "  });",
            "  Object.assign(en, {", _pairs(en), "  });", "  /* END GENERATED UI */"]
    return "\n".join(body)


def write_action_help() -> None:
    """Пишет help-actions.js: подпись и пояснение для каждого действия."""
    actions = json.loads((ROOT / "contracts" / "ui-actions.json").read_text(encoding="utf-8"))["actions"]
    payload = {name: {"ru": item["ru"], "en": item["en"],
                      "help_ru": item.get("help_ru", ""), "help_en": item.get("help_en", "")}
               for name, item in sorted(actions.items())}
    body = ["/* Справка по действиям: сгенерировано tools/gen_ui_i18n.py. */",
            "(function () {", "  \"use strict\";",
            "  window.ACT_HELP = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";",
            "})();", ""]
    (ROOT / "frontend" / "static" / "help-actions.js").write_text("\n".join(body), encoding="utf-8")


RELATED_RU = {"ai": "ИИ-помощник", "delivery": "выгрузка", "extraction": "извлечение",
              "help": "справка", "import": "импорт", "ir": "внутреннее представление",
              "mapping": "сопоставление", "operations": "операции", "platform": "платформа",
              "query": "запросы", "security": "безопасность", "validation": "валидация"}


def write_error_help() -> None:
    """Дописывает в i18n.js пояснения по кодам ошибок из contracts/errors.yaml."""
    errors = yaml.safe_load((ROOT / "contracts" / "errors.yaml").read_text(encoding="utf-8"))
    ru: list[tuple[str, str]] = []
    en: list[tuple[str, str]] = []
    for code in errors.get("codes", []):
        key = code.get("help") or f"help.{code['slug']}"
        related = code.get("related", "")
        ru.append((key, f"Что произошло: {code['message_ru']} Что делать: откройте раздел "
                        f"«{RELATED_RU.get(related, related)}» и повторите операцию; код {code['code']}."))
        en.append((key, f"Error {code['code']} ({code['slug']}). Open the {related} section, "
                        f"check the data and repeat the operation."))
    body = ["  /* BEGIN GENERATED ERRORS */", "  Object.assign(ru, {", _pairs(ru), "  });",
            "  Object.assign(en, {", _pairs(en), "  });", "  /* END GENERATED ERRORS */"]
    path = ROOT / "frontend" / "static" / "i18n.js"
    text = path.read_text(encoding="utf-8")
    block = "\n".join(body)
    if ERROR_BEGIN in text:
        head, rest = text.split(ERROR_BEGIN, 1)
        _, tail = rest.split(ERROR_END, 1)
        text = head + block + tail
    else:
        text = text.replace("  const state = { lang:", block + "\n  const state = { lang:", 1)
    path.write_text(text, encoding="utf-8")


def write_ui_map() -> None:
    """Пишет ui-map.js: id элемента -> действие и тип виджета."""
    registry = json.loads((ROOT / "contracts" / "ui-registry.json").read_text(encoding="utf-8"))
    payload = {element["id"]: {"act": element["act"], "kind": element.get("kind", "")}
               for element in registry["elements"]}
    body = ["/* Карта интерфейса: сгенерировано tools/gen_ui_i18n.py. */",
            "(function () {", "  \"use strict\";",
            "  window.UI_MAP = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";",
            "})();", ""]
    (ROOT / "frontend" / "static" / "ui-map.js").write_text("\n".join(body), encoding="utf-8")


def main() -> int:
    """Переписывает сгенерированный блок в i18n.js."""
    path = ROOT / "frontend" / "static" / "i18n.js"
    text = path.read_text(encoding="utf-8")
    block = build_block()
    # Удаляем все накопленные блоки (маркеры могут стоять с любым отступом),
    # поэтому повторный запуск не плодит копии.
    pattern = re.compile(r"[ \t]*/\* BEGIN GENERATED UI \*/.*?/\* END GENERATED UI \*/[ \t]*",
                         re.DOTALL)
    text = pattern.sub("", text)
    anchor = text.find("const state = { lang:")
    if anchor < 0:
        raise SystemExit("i18n.js: не найден якорь const state")
    if not text[:anchor].endswith("\n"):
        text = text[:anchor] + "\n" + text[anchor:]
        anchor += 1
    text = text[:anchor] + block.rstrip() + "\n  " + text[anchor:]
    path.write_text(text, encoding="utf-8")
    write_action_help()
    write_ui_map()
    write_error_help()
    print("i18n.js: generated UI block updated; help-actions.js и ui-map.js перезаписаны")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

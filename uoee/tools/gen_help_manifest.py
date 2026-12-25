"""Сборка контракта подсказок §26.2 (`contracts/help-manifest.json`).

Каждый элемент реестра получает запись: что это, что произойдёт, как сделать,
горячую клавишу, вид эффекта и — обязательно для мутаций — предупреждение с
путём отмены. Источники: `ui-registry.json` (эффект), `ui-actions.json`
(подпись и объяснение), `keymap.json` (горячие клавиши), `help-examples.json`
(исполняемый пример), `help.js` (статья для «узнать больше»).
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"
TARGET = CONTRACTS / "help-manifest.json"
BUNDLE = ROOT / "frontend" / "static" / "help-manifest.js"

MUTATING_METHODS = {"POST", "PATCH", "PUT", "DELETE"}

HOW_BY_KIND = {
    "button": {
        "ru": "Нажмите кнопку. Результат появится в панели результатов этого экрана; при мутации сначала смотрите предпросмотр.",
        "en": "Press the button. The result appears in this screen's result panel; for a mutation read the preview first.",
    },
    "select": {
        "ru": "Выберите значение в списке. Изменение применяется сразу и сохраняется в рабочем пространстве.",
        "en": "Pick a value from the list. The change applies immediately and is stored in the workspace.",
    },
    "input": {
        "ru": "Введите значение и подтвердите. Пустое значение снимает фильтр.",
        "en": "Type a value and confirm. An empty value clears the filter.",
    },
    "dropzone": {
        "ru": "Перетащите файл в область или нажмите на неё и выберите файл. Формат определится автоматически.",
        "en": "Drop a file onto the area or click it and choose a file. The format is detected automatically.",
    },
    "tablist": {
        "ru": "Переключите вкладку, чтобы сменить представление. Данные и выделение сохраняются.",
        "en": "Switch the tab to change the view. Data and selection are preserved.",
    },
    "canvas": {
        "ru": "Тяните узел, чтобы сдвинуть его, колесо — масштаб, клик — выбор. Двойной клик открывает паспорт.",
        "en": "Drag a node to move it, scroll to zoom, click to select. Double click opens the passport.",
    },
    "tree": {
        "ru": "Раскройте ветку и выберите узел. Выбор синхронизирован с графом.",
        "en": "Expand a branch and select a node. The selection is shared with the graph.",
    },
    "table": {
        "ru": "Клик по строке выбирает объект, клик по заголовку сортирует. Данные не меняются.",
        "en": "Click a row to select an object, click a header to sort. Data is not changed.",
    },
    "link": {
        "ru": "Перейдите по ссылке: откроется связанный экран или статья справки.",
        "en": "Follow the link: the related screen or help article opens.",
    },
}

EFFECT_WARNINGS = {
    "rev": {
        "ru": "Создаёт новую ревизию. Отменяется через Ctrl+Z или «Откат» в журнале операций.",
        "en": "Creates a new revision. Undo with Ctrl+Z or Roll back in the operations log.",
    },
    "api": {
        "ru": "Меняет данные на сервере. Отменяется через Ctrl+Z или «Откат» в журнале операций.",
        "en": "Changes server-side data. Undo with Ctrl+Z or Roll back in the operations log.",
    },
}

TOPIC_BY_ALIAS = {
    "shell": "hp", "catalog": "catalog", "import": "import", "wb": "wb", "pp": "pp",
    "ex": "ex", "val": "val", "map": "map", "cmp": "cmp", "diff": "diff", "ai": "ai",
    "tl": "tl", "set": "set", "hp": "hp",
}

EXAMPLE_BY_ACTION = {
    "import.start": "ex.import_turtle",
    "validation.run": "ex.validate_structural",
    "extraction.apply": "ex.extract_subclasses",
    "matching.run": "ex.matching_two_models",
    "composition.apply": "ex.compose_union",
    "diff.run": "ex.diff_versions",
    "export.run": "ex.export_turtle",
    "profile.run": "ex.profile_owl",
}


def effect_kind(eff: dict) -> str:
    """Вид эффекта элемента реестра."""
    return str(eff.get("type") or "state")


def is_mutation(eff: dict) -> bool:
    """Мутация: новая ревизия или изменяющий HTTP-метод."""
    kind = effect_kind(eff)
    if kind == "rev":
        return True
    return kind == "api" and str(eff.get("method", "GET")).upper() in MUTATING_METHODS


def how_for(kind: str, act: str, actions: dict) -> dict:
    """Инструкция «как сделать»: сначала подсказка действия, затем по типу виджета."""
    base = HOW_BY_KIND.get(kind) or HOW_BY_KIND["button"]
    info = actions.get(act, {})
    help_ru = (info.get("help_ru") or "").strip()
    help_en = (info.get("help_en") or "").strip()
    ru = (help_ru + " " + base["ru"]).strip() if help_ru else base["ru"]
    en = (help_en + " " + base["en"]).strip() if help_en else base["en"]
    return {"how_ru": ru, "how_en": en}


def build() -> dict:
    """Собирает манифест подсказок."""
    registry = json.loads((CONTRACTS / "ui-registry.json").read_text(encoding="utf-8"))
    actions = json.loads((CONTRACTS / "ui-actions.json").read_text(encoding="utf-8"))["actions"]
    keymap = json.loads((CONTRACTS / "keymap.json").read_text(encoding="utf-8"))["shortcuts"]
    examples = json.loads((CONTRACTS / "help-examples.json").read_text(encoding="utf-8"))
    example_ids = {item["id"] for item in examples["examples"]}
    hotkeys = {item["action"]: item["combo"] for item in keymap}
    aliases = registry["$meta"]["screen_aliases"]
    help_topics = set(re.findall(r'^\s{4}"([a-z.]+)":\s*\{',
                                 (ROOT / "frontend" / "static" / "help.js").read_text(encoding="utf-8"),
                                 re.MULTILINE))

    records = []
    for element in registry["elements"]:
        ident = element["id"]
        parts = ident.split(".")
        alias = parts[1]
        name = parts[-1]
        screen = aliases.get(alias, alias)
        act = element["act"]
        info = actions.get(act, {})
        eff = element.get("eff") or {}
        kind = effect_kind(eff)
        mutation = is_mutation(eff)
        candidates = [ident, f"{alias}.{name}", alias, TOPIC_BY_ALIAS.get(alias, "hp")]
        topic = next((item for item in candidates if item in help_topics), "hp")
        record = {
            # Полный путь элемента делает help_id уникальным (help.val.tbl.profile).
            "help_id": "help." + ".".join(parts[1:]),
            "element_id": ident,
            "action": act,
            "title_ru": info.get("ru", name),
            "title_en": info.get("en", name),
            "what_ru": info.get("help_ru", ""),
            "what_en": info.get("help_en", ""),
            "effect_kind": kind,
            "mutation": mutation,
            "hotkey": hotkeys.get(act, ""),
            "learn_more": topic if topic in help_topics else "hp",
            "example_id": EXAMPLE_BY_ACTION.get(act, "") if EXAMPLE_BY_ACTION.get(act) in example_ids else "",
        }
        record.update(how_for(element.get("kind", "button"), act, actions))
        warning = EFFECT_WARNINGS.get("rev" if kind == "rev" else "api", {"ru": "", "en": ""})
        record["warning_ru"] = warning["ru"] if mutation else ""
        record["warning_en"] = warning["en"] if mutation else ""
        records.append(record)

    return {
        "version": "1.0",
        "comment": "Контракт подсказок §26.2: тултип (что произойдёт + шорткат + предупреждение "
                   "о мутации), «как сделать», статья и исполняемый пример. Собирается "
                   "tools/gen_help_manifest.py; гейт tools/help_manifest_check.py.",
        "records": records,
    }


def main(argv: list[str] | None = None) -> int:
    """Пишет манифест; `--check` сверяет актуальность."""
    parser = argparse.ArgumentParser(description="Контракт подсказок §26.2")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    manifest = build()
    text = json.dumps(manifest, ensure_ascii=False, indent=1) + "\n"
    if args.check:
        current = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if current != text:
            print("help-manifest.json устарел — выполните python3 tools/gen_help_manifest.py")
            return 1
        if not BUNDLE.exists() or "window.HELP_MANIFEST" not in BUNDLE.read_text(encoding="utf-8"):
            print("help-manifest.js отсутствует — выполните python3 tools/gen_help_manifest.py")
            return 1
        print(f"help-manifest.json актуален, записей={len(manifest['records'])}")
        return 0
    TARGET.write_text(text, encoding="utf-8")
    bundle = (
        "/* Контракт подсказок: сгенерировано tools/gen_help_manifest.py. */\n"
        "(function () {\n  \"use strict\";\n  window.HELP_MANIFEST = "
        + json.dumps({record["element_id"]: record for record in manifest["records"]},
                     ensure_ascii=False, indent=1)
        + ";\n})();\n")
    BUNDLE.write_text(bundle, encoding="utf-8")
    print(f"help-manifest.json обновлён, записей={len(manifest['records'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

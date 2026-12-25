"""Гейт справки: у каждого элемента и кода ошибки есть объяснение.

Проверяет:
* каждый `id` реестра интерфейса разрешается в тему справки (прямо или через префикс);
* у каждой темы есть ru/en заголовок и текст;
* каждый код ошибки из `contracts/errors.yaml` имеет ключ `help` в словаре;
* примеры справки ссылаются на зарегистрированные действия.

Запуск: python3 tools/help_check.py [--ui-coverage 1.0]
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "frontend" / "static"


def load_i18n() -> dict[str, str]:
    """Плоский словарь ru из i18n.js (базовый блок + Object.assign)."""
    source = (STATIC / "i18n.js").read_text(encoding="utf-8")
    pairs = re.findall(r'"([^"]+)":\s*"((?:[^"\\]|\\.)*)"', source)
    return dict(pairs)


def load_help_topics() -> dict[str, dict]:
    """Темы справки из help.js (ключи верхнего уровня объекта topics)."""
    source = (STATIC / "help.js").read_text(encoding="utf-8")
    topics: dict[str, dict] = {}
    for match in re.finditer(r"^\s{4}\"?([a-z0-9_.]+)\"?:\s*\{", source, re.M):
        body_start = match.end()
        depth = 1
        position = body_start
        while position < len(source) and depth:
            if source[position] == "{":
                depth += 1
            elif source[position] == "}":
                depth -= 1
            position += 1
        topics[match.group(1)] = {"body": source[body_start:position]}
    return topics


ALIASES = {"dashboard": "wb", "graph": "wb", "element": "pp", "extraction": "ex",
           "validation": "val", "matching": "map", "composition": "cmp", "diff": "diff",
           "ai": "ai", "export": "set", "ops": "tl", "settings": "hp", "catalog": "catalog",
           "import": "import", "shell": "hp"}


def help_key_for(element_id: str, topics: dict[str, dict], i18n: dict[str, str]) -> str | None:
    """Ищет тему справки: точный id, затем экранный псевдоним."""
    parts = element_id.split(".")
    for size in range(len(parts), 0, -1):
        candidate = ".".join(parts[:size])
        if candidate in topics:
            return candidate
    screen = parts[1] if parts[0] == "ui" and len(parts) > 1 else parts[0]
    alias = ALIASES.get(screen, screen)
    return alias if alias in topics else None


def main(argv: list[str]) -> int:
    """Точка входа."""
    registry = json.loads((ROOT / "contracts" / "ui-registry.json").read_text(encoding="utf-8"))
    actions = json.loads((ROOT / "contracts" / "ui-actions.json").read_text(encoding="utf-8"))
    errors = yaml.safe_load((ROOT / "contracts" / "errors.yaml").read_text(encoding="utf-8"))
    i18n = load_i18n()
    topics = load_help_topics()
    action_help = actions["actions"] if isinstance(actions.get("actions"), dict) else {}
    action_ids = set(action_help)
    problems: list[str] = []
    covered = 0
    for element in registry["elements"]:
        key = help_key_for(element["id"], topics, i18n)
        if key is None:
            problems.append(f"нет темы справки: {element['id']}")
            continue
        covered += 1
        body = topics[key]["body"]
        if "title_ru" not in body or "title_en" not in body:
            problems.append(f"тема {key}: нет title_ru/title_en")
        if "body_ru" not in body and "items" not in body:
            problems.append(f"тема {key}: нет body_ru и items")
        detail = action_help.get(element["act"])
        if not detail or not detail.get("help_ru") or not detail.get("help_en"):
            problems.append(f"нет пояснения действия {element['act']} для {element['id']}")
    for code in errors.get("codes", []):
        help_key = code.get("help")
        if not help_key:
            problems.append(f"{code['code']}: нет ключа help")
        elif help_key not in i18n:
            problems.append(f"{code['code']}: ключ {help_key} отсутствует в словаре")
    examples = re.findall(r"example:\s*\{\s*act:\s*\"([a-zA-Z0-9_.]+)\"", (STATIC / "help.js").read_text(encoding="utf-8"))
    for act in examples:
        if action_ids and act not in action_ids:
            problems.append(f"пример справки ссылается на неизвестное действие: {act}")
    coverage = round(covered / max(1, len(registry["elements"])), 4)
    print(f"элементов={len(registry['elements'])}, тем={len(topics)}, покрытие справки={coverage}, "
          f"кодов ошибок={len(errors.get('codes', []))}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: справка полная")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

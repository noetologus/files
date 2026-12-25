"""Гейт L11 (§26.8): справка покрывает интерфейс, ошибки, операции, типы IR.

Метрики и пороги:
* `ui_help_coverage` — каждый элемент реестра разрешается в тему справки;
* `errors_coverage` — каждый код `contracts/errors.yaml` имеет статью;
* `operations_coverage` — все 11 операций конвейера есть в тренере;
* `ir_types_coverage` — все 32 типа IR описаны в `contracts/ir-types.json`;
* `examples_executed` — примеры справки исполнены и совпали с ожиданием;
* `tour_steps` — 8 шагов тура с живыми целями;
* `empty_states` — 14 экранов имеют пустое состояние;
* `glossary_terms` — не меньше 60 терминов.

Запуск: python3 tools/help_check.py [--ui-coverage 1.0] [--json]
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
           "ai": "ai", "export": "export", "ops": "tl", "settings": "set", "catalog": "catalog",
           "import": "import", "shell": "hp", "dash": "wb", "exp": "export"}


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


def load_json(name: str) -> dict:
    """Читает контракт из contracts/."""
    return json.loads((ROOT / "contracts" / name).read_text(encoding="utf-8"))


def operations_metric(problems: list[str]) -> tuple[int, int]:
    """Сколько операций конвейера описано в тренере §26.7."""
    trainer = load_json("preview-trainer.json")
    center = load_json("help-center.json")
    operations = [item for item in center["sections"] if item["id"] == "operations"][0]["items"]
    covered = {entry["key"] for entry in trainer["operations"]}
    total = len(operations)
    for index, item in enumerate(operations):
        if index >= len(trainer["operations"]):
            problems.append(f"операция без тренера: {item['title_ru']}")
    return len(covered), total


def ir_types_metric(problems: list[str]) -> tuple[int, int]:
    """Сколько канонических типов IR описано по-русски."""
    schema = load_json("ir.schema.json")
    types = schema["$defs"]["CanonicalType"]["enum"]
    contract = load_json("ir-types.json")
    described = {entry["type"]: entry for entry in contract["types"]}
    for name in types:
        entry = described.get(name)
        if not entry:
            problems.append(f"тип IR без описания: {name}")
        elif not entry.get("title_ru") or len(entry.get("what_ru", "")) < 20:
            problems.append(f"тип IR {name}: пустое или короткое описание")
    return len([name for name in types if name in described]), len(types)


def examples_metric(problems: list[str]) -> tuple[int, int]:
    """Примеры справки, исполненные в песочнице (§26.5)."""
    sys.path.insert(0, str(ROOT))
    from backend.services.examples import load_contract, run_all  # noqa: PLC0415

    contract = load_contract()
    results = run_all(contract)
    executed = [item for item in results if item.passed]
    for item in results:
        if not item.passed:
            problems.append(f"пример справки не прошёл: {item.id}: {item.error}")
    return len(executed), len(results)


def tour_metric(problems: list[str]) -> tuple[int, int]:
    """Шаги тура с целью, экраном и русским текстом."""
    tour = load_json("tour.json")
    elements = {element["id"] for element in load_json("ui-registry.json")["elements"]}
    steps = tour["steps"]
    for step in steps:
        if step["target"] not in elements:
            problems.append(f"шаг тура {step['id']}: цели {step['target']} нет в реестре")
        if len(step.get("body_ru", "")) < 40:
            problems.append(f"шаг тура {step['id']}: короткий текст")
    return len(steps), 8


def empty_states_metric(problems: list[str]) -> tuple[int, int]:
    """Экраны с пустым состоянием и целевой кнопкой."""
    contract = load_json("empty-states.json")
    screens = contract["screens"] if isinstance(contract, dict) else contract
    for screen in screens:
        if not screen.get("hint_ru") or not screen.get("action"):
            problems.append(f"пустое состояние {screen.get('screen')}: нет подсказки или кнопки")
    return len(screens), 14


def glossary_metric() -> tuple[int, int]:
    """Термины глоссария RU↔EN."""
    terms = load_json("glossary.json")["terms"]
    return len(terms), 60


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
    codes = errors.get("codes", [])
    articles = load_json("error-articles.json")
    article_codes = {entry["code"] for entry in articles["articles"]}
    for code in codes:
        if code["code"] not in article_codes:
            problems.append(f"{code['code']}: нет статьи объяснителя §26.6")
    metrics = {
        "ui_help_coverage": (covered, len(registry["elements"])),
        "errors_coverage": (len([c for c in codes if c["code"] in article_codes]), len(codes)),
        "operations_coverage": operations_metric(problems),
        "ir_types_coverage": ir_types_metric(problems),
        "examples_executed": examples_metric(problems),
        "tour_steps": tour_metric(problems),
        "empty_states": empty_states_metric(problems),
        "glossary_terms": glossary_metric(),
    }
    if "--json" in argv:
        print(json.dumps({name: {"got": got, "need": need}
                          for name, (got, need) in metrics.items()}, ensure_ascii=False, indent=1))
    for name, (got, need) in metrics.items():
        mark = "ok" if got >= need else "МАЛО"
        print(f"{name}: {got}/{need} {mark}")
    print(f"элементов={len(registry['elements'])}, тем={len(topics)}, "
          f"покрытие справки={round(covered / max(1, len(registry['elements'])), 4)}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    if any(got < need for got, need in metrics.values()):
        print("ИТОГ: метрики L11 ниже порога")
        return 1
    print("ИТОГ: справка полная (L11)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

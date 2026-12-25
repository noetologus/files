"""Проверка контракта интерфейса §13: элементы реестра, действия, справка, состояния.

Проверки:
1. каждый элемент ui-registry.json присутствует в коде как data-ui/`ui:`;
2. каждое действие реестра имеет обработчик в ui-core.js;
3. каждая help-запись help.<screen>.<name> есть в словарях ru/en;
4. каждое обязательное состояние (values) упомянуто в коде;
5. каждый экран реестра имеет экран SPA.

Коды выхода: 0 — покрытие достигнуто, 1 — есть разрывы.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "frontend" / "static"
FRONTEND = ROOT / "frontend"

GENERATED = {"help-manifest.js", "tour-contract.js", "ui-map.js", "ir-types.js",
             "help-actions.js", "error-help.js"}
CODE_FILES = sorted([path for path in STATIC.glob("*.js") if path.name not in GENERATED]
                    + [FRONTEND / "index.html"])
ID_PATTERN = re.compile(r'"(ui\.[a-z0-9._]+)"')
DYNAMIC_PATTERN = re.compile(r'"ui\.[a-z0-9._]*"\s*\+')
ACTION_PATTERN = re.compile(r'^\s{4}"([a-z][a-z0-9._]+)":\s', re.MULTILINE)
ALIAS_PATTERN = re.compile(r'^\s*actions\["([a-z][a-z0-9._]+)"\]\s*=\s*actions\[', re.MULTILINE)


def _dynamic_ids() -> set[str]:
    """Элементы с данными времени выполнения из contracts/ui-dynamic.json."""
    path = ROOT / "contracts" / "ui-dynamic.json"
    if not path.exists():
        return set()
    return set(json.loads(path.read_text(encoding="utf-8"))["elements"])


DYNAMIC_IDS = _dynamic_ids()


def load_json(path: Path) -> dict:
    """Читает JSON-контракт."""
    return json.loads(path.read_text(encoding="utf-8"))


def code_text() -> str:
    """Склеивает исходники фронтенда."""
    parts = []
    for path in CODE_FILES:
        if path.exists():
            parts.append(path.read_text(encoding="utf-8"))
    return "\n".join(parts)


def i18n_keys() -> tuple[set[str], set[str]]:
    """Извлекает ключи ru/en из сгенерированного блока i18n.js."""
    text = (STATIC / "i18n.js").read_text(encoding="utf-8")
    generated = text.split("/* BEGIN GENERATED UI */", 1)[-1].split("/* END GENERATED UI */", 1)[0]
    ru_block = generated.split("Object.assign(ru, {", 1)[-1].split("});", 1)[0]
    en_block = generated.split("Object.assign(en, {", 1)[-1].split("});", 1)[0]
    pattern = re.compile(r'"([^"]+)":')
    return set(pattern.findall(ru_block)), set(pattern.findall(en_block))


def extract_ids() -> set[str]:
    """Идентификаторы элементов, найденные в коде как литералы."""
    text = code_text()
    return set(ID_PATTERN.findall(text))


def dynamic_ids() -> list[str]:
    """Склейка идентификаторов в коде: контракт требует литералов."""
    return DYNAMIC_PATTERN.findall(code_text())


def extract_actions() -> set[str]:
    """Обработчики, зарегистрированные в диспетчере действий."""
    text = (STATIC / "ui-core.js").read_text(encoding="utf-8")
    return set(ACTION_PATTERN.findall(text)) | set(ALIAS_PATTERN.findall(text))


def screen_alias(registry: dict, element_id: str) -> str:
    """Экран элемента по конвенции id."""
    part = element_id.split(".")[1]
    return registry["$meta"]["screen_aliases"].get(part, part)


def check_values(registry: dict, text: str) -> list[str]:
    """Обязательные состояния, не упомянутые в коде (кроме динамических списков)."""
    dynamic = set()
    dynamic_path = ROOT / "contracts" / "ui-dynamic.json"
    if dynamic_path.exists():
        dynamic = set(load_json(dynamic_path)["elements"])
    missing: list[str] = []
    for element in registry["elements"]:
        if element["id"] in dynamic:
            continue
        for value in element.get("values", []):
            if f'"{value}"' not in text and f">{value}<" not in text:
                missing.append(f"{element['id']}={value}")
    return missing


def main(argv: list[str]) -> int:
    """Считает покрытие и печатает отчёт."""
    registry = load_json(ROOT / "contracts" / "ui-registry.json")
    actions_contract = load_json(ROOT / "contracts" / "ui-actions.json")
    text = code_text()
    ids = extract_ids()
    handlers = extract_actions()
    ru_keys, en_keys = i18n_keys()

    elements = [element["id"] for element in registry["elements"]]
    missing_ids = [element_id for element_id in elements if element_id not in ids]
    acts = sorted({element["act"] for element in registry["elements"]})
    missing_acts = [act for act in acts if act not in handlers]
    missing_help = []
    for element_id in elements:
        key = "help." + screen_alias(registry, element_id) + "." + element_id.split(".")[-1]
        if key not in ru_keys or key not in en_keys:
            missing_help.append(key)
    missing_values = check_values(registry, text)
    screens = sorted(set(registry["$meta"]["screen_aliases"].values()))
    app_text = (STATIC / "app.js").read_text(encoding="utf-8")
    missing_screens = [screen for screen in screens
                       if screen not in {"workbench", "passport", "timeline", "help"}
                       and f'"{screen}"' not in app_text and f'"{screen}"' not in text]
    contract_drift = [act for act in actions_contract["actions"] if act not in acts]
    dynamic = dynamic_ids()

    total = len(elements)
    covered = total - len(missing_ids)
    print(f"элементов: {covered}/{total} ({covered / total:.1%})")
    print(f"действий: {len(acts) - len(missing_acts)}/{len(acts)}")
    print(f"help-записей: {total - len(missing_help)}/{total}")
    total_states = sum(len(e.get("values", [])) for e in registry["elements"]
                       if e["id"] not in DYNAMIC_IDS)
    print(f"состояний: {total_states - len(missing_values)}/{total_states}")
    if missing_ids:
        print("нет в коде:", ", ".join(missing_ids[:20]), f"(всего {len(missing_ids)})")
    if missing_acts:
        print("нет обработчиков:", ", ".join(missing_acts[:20]), f"(всего {len(missing_acts)})")
    if missing_help:
        print("нет help-ключей:", ", ".join(missing_help[:10]), f"(всего {len(missing_help)})")
    if missing_values:
        print("нет состояний:", ", ".join(missing_values[:20]), f"(всего {len(missing_values)})")
    if missing_screens:
        print("нет экранов:", ", ".join(missing_screens))
    if contract_drift:
        print("дрейф контракта действий:", ", ".join(contract_drift[:10]))
    if dynamic:
        print("склейка идентификаторов:", ", ".join(dynamic[:10]))
    failed = bool(missing_ids or missing_acts or missing_help or missing_values
                  or missing_screens or contract_drift or dynamic)
    if "--extract" in argv:
        print(json.dumps(sorted(ids), ensure_ascii=False, indent=1))
    if "--diff" in argv:
        print(json.dumps(sorted(set(elements) - ids), ensure_ascii=False, indent=1))
    if failed:
        print("ИТОГ: контракт интерфейса не выполнен")
        return 1
    print("ИТОГ: контракт интерфейса выполнен")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

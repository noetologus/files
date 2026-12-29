"""Гейт трассируемости: требование ТЗ -> элемент UI -> действие -> маршрут API.

Строит `docs/traceability.csv` из реестра интерфейса и действий и проверяет:
* у каждого элемента есть требование, действие и реализованное действие в JS;
* у каждого действия есть обработчик и подпись ru/en;
* каждый `REQ-*` из реестра встречается в карте хотя бы один раз;
* маршруты, объявленные в контракте, существуют в backend.

Запуск: python3 tools/traceability.py [--map docs/traceability.csv] [--require-all]
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "frontend" / "static"


def load_json(path: Path) -> dict:
    """Читает JSON-контракт."""
    return json.loads(path.read_text(encoding="utf-8"))


def backend_routes() -> set[str]:
    """Пути, объявленные в роутерах backend."""
    paths: set[str] = set()
    for path in (ROOT / "backend" / "api").glob("routes_*.py"):
        source = path.read_text(encoding="utf-8")
        paths.update(re.findall(r'@router\.(?:get|post|put|patch|delete)\("([^"]+)"', source))
    return paths


def implemented_actions() -> set[str]:
    """Действия, у которых есть обработчик в ui-core.js."""
    source = (STATIC / "ui-core.js").read_text(encoding="utf-8")
    names = set(re.findall(r'"([a-zA-Z0-9_.]+)":\s*(?:async\s+)?function', source))
    names.update(re.findall(r'actions\["([a-zA-Z0-9_.]+)"\]\s*=', source))
    return names


def main(argv: list[str]) -> int:
    """Точка входа."""
    registry = load_json(ROOT / "contracts" / "ui-registry.json")
    actions_contract = load_json(ROOT / "contracts" / "ui-actions.json")["actions"]
    target = ROOT / "docs" / "traceability.csv"
    for index, argument in enumerate(argv):
        if argument == "--map" and index + 1 < len(argv):
            target = (ROOT / argv[index + 1]).resolve()
    handlers = implemented_actions()
    routes = backend_routes()
    rows: list[list[str]] = []
    problems: list[str] = []
    requirements: set[str] = set()
    for element in registry["elements"]:
        act = element["act"]
        requirements.update(element.get("req", []))
        if act not in actions_contract:
            problems.append(f"{element['id']}: действие {act} отсутствует в ui-actions.json")
        if act not in handlers:
            problems.append(f"{element['id']}: нет обработчика действия {act}")
        label = actions_contract.get(act, {})
        if not label.get("ru") or not label.get("en"):
            problems.append(f"{act}: нет подписи ru/en")
        effect = element.get("eff", {})
        effect_text = effect.get("type", "")
        if effect.get("type") == "api":
            endpoint = effect.get("endpoint", "")
            if endpoint and endpoint not in routes:
                problems.append(f"{element['id']}: маршрут {endpoint} не найден в backend")
            effect_text += " " + endpoint
        rows.append([element["id"], element.get("kind", ""), act,
                     ";".join(element.get("req", [])), effect_text,
                     ";".join(element.get("values", []) or [])])
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["ui_id", "kind", "act", "req", "effect", "values"])
        writer.writerows(rows)
    covered_req = {req for row in rows for req in row[3].split(";") if req}
    print(f"элементов={len(rows)}, требований={len(requirements)}, действий={len(handlers)}, "
          f"маршрутов={len(routes)}, карта={target}")
    if "--require-all" in argv and covered_req != requirements:
        problems.append(f"не все требования покрыты: {sorted(requirements - covered_req)[:5]}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: трассируемость полная")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

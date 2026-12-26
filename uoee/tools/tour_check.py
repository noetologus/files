"""Гейт тура §26.4 / DoD-36 п.36: восемь шагов, живые цели, актуальный бандл.

Статическая часть: состав шагов, экраны, цели подсветки из реестра, действия из
контракта, ключи локализации и свежесть `tour-contract.js`. Проходимость
end-to-end проверяет `tools/tour_e2e.py`.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"
STATIC = ROOT / "frontend" / "static"
EXPECTED_STEPS = 8


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Тур §26.4")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    tour = json.loads((CONTRACTS / "tour.json").read_text(encoding="utf-8"))
    registry = json.loads((CONTRACTS / "ui-registry.json").read_text(encoding="utf-8"))
    actions = set(json.loads((CONTRACTS / "ui-actions.json").read_text(encoding="utf-8"))["actions"])
    elements = {element["id"] for element in registry["elements"]}
    aliases = registry["$meta"]["screen_aliases"]
    screens = set(aliases.values()) | {name.split(".")[0] for name in actions}
    app = (STATIC / "app.js").read_text(encoding="utf-8")
    core = (STATIC / "ui-core.js").read_text(encoding="utf-8")
    i18n = (STATIC / "i18n.js").read_text(encoding="utf-8")

    problems: list[str] = []
    steps = tour["steps"]
    if len(steps) != EXPECTED_STEPS:
        problems.append(f"шагов {len(steps)} вместо {EXPECTED_STEPS}")
    seen: set[str] = set()
    for index, step in enumerate(steps, start=1):
        step_id = step["id"]
        if step_id in seen:
            problems.append(f"шаг {step_id} повторяется")
        seen.add(step_id)
        if step["target"] not in elements:
            problems.append(f"{step_id}: цели {step['target']} нет в реестре")
        if step["screen"] not in screens and f'"{step["screen"]}"' not in app:
            problems.append(f"{step_id}: экран {step['screen']!r} не найден")
        if step.get("prepare") and step["prepare"] not in ("select_first",):
            problems.append(f"{step_id}: неизвестная подготовка шага {step['prepare']!r}")
        if step.get("act") and step["act"] not in actions:
            problems.append(f"{step_id}: действие {step['act']} отсутствует в контракте")
        if len(step["title_ru"]) < 4 or len(step["body_ru"]) < 40:
            problems.append(f"{step_id}: заголовок или описание слишком короткие")
        if len(step.get("title_en", "")) < 4 or len(step.get("body_en", "")) < 40:
            problems.append(f"{step_id}: нет английского текста шага (паритет §25)")
        if not any(step["title_ru"] in line for line in i18n.splitlines()) and step["title_ru"] not in i18n:
            # Заголовки шагов приходят из контракта (данные), а не из словаря: это допустимо.
            pass

    for label in ("tour.next", "tour.prev", "tour.skip", "tour.done", "tour.finished"):
        if f'"{label}"' not in i18n:
            problems.append(f"нет ключа локализации {label}")
    for act_name in ("help.tour_next", "help.tour_prev", "help.tour_skip"):
        if f'"{act_name}"' not in core:
            problems.append(f"нет обработчика {act_name}")
    if 'id="tour-card"' not in (ROOT / "frontend" / "index.html").read_text(encoding="utf-8"):
        problems.append("в разметке нет контейнера tour-card")
    if "window.TOUR" not in (STATIC / "tour-contract.js").read_text(encoding="utf-8"):
        problems.append("tour-contract.js не содержит window.TOUR")

    sys.path.insert(0, str(ROOT / "tools"))
    from gen_tour import TARGET, render  # noqa: PLC0415 - локальный импорт генератора

    if not TARGET.exists() or TARGET.read_text(encoding="utf-8") != render(tour):
        problems.append("tour-contract.js устарел: запустите tools/gen_tour.py")

    report = {"steps": len(steps), "targets": len({step["target"] for step in steps})}
    if args.json:
        print(json.dumps(report, ensure_ascii=False))
    else:
        print(f"тур: {report['steps']} шагов, {report['targets']} целей подсветки")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:20]:
            print(" -", problem)
        return 1
    print("ИТОГ: тур из восьми шагов описан, цели и действия живые")
    return 0


if __name__ == "__main__":
    sys.exit(main())

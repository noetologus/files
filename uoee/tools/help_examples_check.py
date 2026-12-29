"""Гейт исполняемых примеров справки §26.5 / L11 (examples_executed = 100%).

Каждый пример из `contracts/help-examples.json` прогоняется в изолированной
песочнице; проверяются шаги, ожидания и обязательные поля отчёта. Ненулевой
код возврата означает, что справка разошлась с продуктом.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.services.examples import load_contract, run_all  # noqa: E402
MIN_EXAMPLES = 10


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Исполняемые примеры справки")
    parser.add_argument("--contract", default=str(ROOT / "contracts" / "help-examples.json"))
    parser.add_argument("--json", action="store_true", help="машинный отчёт")
    parser.add_argument("--id", action="append", default=[], help="ограничить прогон примерами")
    args = parser.parse_args(argv)
    contract = load_contract(Path(args.contract))
    examples = contract["examples"]
    if args.id:
        examples = [example for example in examples if example["id"] in set(args.id)]
    problems: list[str] = []
    if len(contract["examples"]) < MIN_EXAMPLES:
        problems.append(f"примеров {len(contract['examples'])} < {MIN_EXAMPLES}")
    results = run_all({**contract, "examples": examples})
    for result in results:
        if result.error:
            problems.append(f"{result.id}: {result.error}")
        for check in result.checks:
            if not check["ok"]:
                problems.append(f"{result.id}: {check['path']} {check['op']} "
                                f"{check['expected']!r} != {check['actual']!r}")
        if not result.checks:
            problems.append(f"{result.id}: нет ожиданий — пример ничего не проверяет")
        if not result.steps:
            problems.append(f"{result.id}: нет шагов")
    executed = sum(1 for result in results if result.passed)
    if args.json:
        print(json.dumps([result.to_dict() for result in results], ensure_ascii=False, indent=1))
    else:
        for result in results:
            mark = "OK" if result.passed else "FAIL"
            print(f"[{mark}] {result.id} — {result.title_ru} ({result.duration_ms:.0f} мс)")
    total = len(results)
    coverage = executed / total if total else 0.0
    print(f"примеров={total}, прошло={executed}, покрытие={coverage:.2f}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:20]:
            print(" -", problem)
        return 1
    print("ИТОГ: все примеры справки исполнены и совпали с ожиданием")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

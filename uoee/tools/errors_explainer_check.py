"""Гейт объяснителя ошибок §26.6: статья на каждый код, errors_coverage = 1.0.

Требования: что случилось, почему, что делать (1–3 шага), пример, связанные
операции; код статьи существует в `contracts/errors.yaml`, статьи не содержат
заглушек, связанные операции существуют в контракте действий.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"
STEPS_MAX = 3
STEPS_MIN = 1
PLACEHOLDER = ("todo", "tbd", "заглушка", "lorem", "xxx")


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Объяснитель ошибок §26.6")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    codes = {item["code"]: item for item in
             yaml.safe_load((CONTRACTS / "errors.yaml").read_text(encoding="utf-8"))["codes"]}
    articles = json.loads((CONTRACTS / "error-articles.json").read_text(encoding="utf-8"))["articles"]
    actions = set(json.loads((CONTRACTS / "ui-actions.json").read_text(encoding="utf-8"))["actions"])
    prefixes = {name.split(".")[0] for name in actions}

    problems: list[str] = []
    by_code: dict[str, dict] = {}
    for article in articles:
        code = article.get("code", "")
        if code in by_code:
            problems.append(f"{code}: статья повторяется")
        by_code[code] = article
        if code not in codes:
            problems.append(f"{code}: статьи нет в errors.yaml")
            continue
        for field in ("what_ru", "why_ru", "example_ru"):
            text = str(article.get(field, "")).strip()
            if len(text) < 20:
                problems.append(f"{code}: поле {field} слишком короткое")
            if any(marker in text.lower() for marker in PLACEHOLDER):
                problems.append(f"{code}: заглушка в поле {field}")
        steps = article.get("todo_ru") or []
        if not (STEPS_MIN <= len(steps) <= STEPS_MAX):
            problems.append(f"{code}: шагов {len(steps)} вне 1–3")
        for step in steps:
            if len(str(step).strip()) < 15:
                problems.append(f"{code}: шаг слишком короткий: {step!r}")
        related = article.get("related") or []
        if not related:
            problems.append(f"{code}: не указаны связанные операции")
        for name in related:
            if name not in prefixes and name not in actions:
                problems.append(f"{code}: неизвестная связанная операция {name!r}")

    missing = sorted(set(codes) - set(by_code))
    if missing:
        problems.append(f"нет статей для {len(missing)} кодов: {missing[:6]}")
    coverage = (len(codes) - len(missing)) / len(codes) if codes else 0.0
    report = {"errors_coverage": f"{len(codes) - len(missing)}/{len(codes)}",
              "coverage": round(coverage, 4), "articles": len(articles)}
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
    else:
        print(f"объяснитель ошибок: {report['errors_coverage']} ({coverage:.0%})")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: каждый код ошибки имеет статью «что случилось / почему / что делать»")
    return 0


if __name__ == "__main__":
    sys.exit(main())

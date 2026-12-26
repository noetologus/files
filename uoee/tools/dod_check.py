#!/usr/bin/env python3
"""DoD-36 (§21.4 + §28): таблица заполнена и каждое evidence существует.

Гейт разбирает `docs/dod.md` и проверяет, что для каждого из 36 пунктов есть
строка со статусом и что каждый упомянутый файл/тест/инструмент реально есть.
Так таблица DoD не может разойтись с деревом (§20 anti-fake).
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOD = ROOT / "docs" / "dod.md"
LIMITATIONS = ROOT / "docs" / "limitations.md"
REQUIRED_ITEMS = 36
FILE_RE = re.compile(r"`([A-Za-z0-9_./-]+\.(?:py|js|json|yaml|yml|md|csv|html))`")
TEST_RE = re.compile(r"`(tests/[A-Za-z0-9_./-]+\.py)::([A-Za-z0-9_]+)`")
TOOL_RE = re.compile(r"`(tools/[a-z_]+\.py)")
CLAIM_TESTS = re.compile(r"(\d+)\s+автотест")
CLAIM_ROUTES = re.compile(r"(\d+)\s+маршрут")
CLAIM_ELEMENTS = re.compile(r"(\d+)\s+элемент")
CLAIM_REGISTRY = re.compile(r"(\d+)/(\d+)\s+записей реестра")
CLAIM_TAG = re.compile(r"`(uoee-v[0-9A-Za-z.-]+)`")


def collected_tests() -> set[str]:
    """Собирает полные node id тестов без запуска."""
    result = subprocess.run([sys.executable, "-m", "pytest", "tests", "--collect-only",
                             "-o", "addopts=", "-q", "-p", "no:warnings"], cwd=ROOT,
                            capture_output=True, text=True, check=False)
    ids: set[str] = set()
    for line in result.stdout.splitlines():
        line = line.strip()
        if "::" in line:
            ids.add(line)
    return ids


def claim_checks(text: str, tests: set[str]) -> list[str]:
    """Сверяет числа, заявленные в сводке DoD, с фактическим состоянием дерева."""
    problems: list[str] = []
    registry = ROOT / "contracts" / "ui-registry.json"
    registry_entries = len(json.loads(registry.read_text(encoding="utf-8"))["elements"])
    openapi = ROOT / "docs" / "openapi.json"
    routes = len(json.loads(openapi.read_text(encoding="utf-8"))["paths"])
    for claimed in CLAIM_TESTS.findall(text):
        if int(claimed) != len(tests):
            problems.append(f"сводка DoD: тестов заявлено {claimed}, фактически {len(tests)}")
    for claimed in CLAIM_ROUTES.findall(text):
        if int(claimed) != routes:
            problems.append(f"сводка DoD: маршрутов заявлено {claimed}, фактически {routes}")
    for claimed in CLAIM_ELEMENTS.findall(text):
        if int(claimed) != registry_entries:
            problems.append(f"сводка DoD: элементов заявлено {claimed}, фактически {registry_entries}")
    for done, total in CLAIM_REGISTRY.findall(text):
        requirements = ROOT / "docs" / "UOEE_registry.json"
        actual = json.loads(requirements.read_text(encoding="utf-8"))
        records = actual.get("stats", {}).get("total_records") or len(actual.get("records") or actual)
        if int(total) != records:
            problems.append(f"сводка DoD: записей реестра заявлено {total}, фактически {records}")
        if int(done) != records:
            problems.append(f"сводка DoD: размечено {done} из {records}")
    return problems


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="DoD-36 с проверяемым evidence")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    problems: list[str] = []
    if not DOD.exists():
        problems.append("нет docs/dod.md")
        text = ""
    else:
        text = DOD.read_text(encoding="utf-8")
    if not LIMITATIONS.exists():
        problems.append("нет docs/limitations.md")

    rows = [line for line in text.splitlines() if re.match(r"^\|\s*\d+\s*\|", line)]
    if len(rows) != REQUIRED_ITEMS:
        problems.append(f"строк DoD: {len(rows)}, нужно {REQUIRED_ITEMS}")
    numbers = [int(re.match(r"^\|\s*(\d+)\s*\|", line).group(1)) for line in rows]
    if numbers != list(range(1, REQUIRED_ITEMS + 1)):
        problems.append("нумерация DoD не 1…36")

    tests = collected_tests()
    referenced_tests = 0
    for line in rows:
        number = re.match(r"^\|\s*(\d+)\s*\|", line).group(1)
        if "✅" not in line:
            problems.append(f"DoD {number}: нет статуса ✅")
        if line.count("|") < 4:
            problems.append(f"DoD {number}: нет колонки evidence")
        for path, node in TEST_RE.findall(line):
            referenced_tests += 1
            if not (ROOT / path).exists():
                problems.append(f"DoD {number}: нет файла теста {path}")
            elif f"{path}::{node}" not in tests:
                problems.append(f"DoD {number}: нет теста {path}::{node}")
        for path in FILE_RE.findall(line) + TOOL_RE.findall(line):
            if "*" in path:
                continue
            if not (ROOT / path).exists():
                problems.append(f"DoD {number}: нет файла {path}")

    problems.extend(claim_checks(text, tests))

    adr = sorted((ROOT / "docs" / "adr").glob("ADR-*.md"))
    ledger = ROOT / ".agent" / "ledger.jsonl"
    bundles = sorted((ROOT / ".agent" / "checkpoints").glob("*.bundle")) if (ROOT / ".agent" / "checkpoints").exists() else []
    if not adr:
        problems.append("нет ADR в docs/adr")
    if not ledger.exists():
        problems.append("нет .agent/ledger.jsonl")
    if "`.agent/checkpoints/" in text and not bundles:
        problems.append("DoD ссылается на bundle, но .agent/checkpoints пуст: make bundle")
    tags = subprocess.run(["git", "tag", "--list"], cwd=ROOT, capture_output=True,
                          text=True, check=False).stdout.split()
    for tag in CLAIM_TAG.findall(text):
        if tag not in tags:
            problems.append(f"DoD ссылается на тег {tag}, но тега нет: git tag {tag}")

    payload = {
        "items": len(rows),
        "referenced_tests": referenced_tests,
        "adr": len(adr),
        "ledger": ledger.exists(),
        "bundles": len(bundles),
        "limitations": LIMITATIONS.exists(),
        "problems": problems,
    }
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=1))
    else:
        print(f"DoD: {len(rows)}/{REQUIRED_ITEMS}, тестов в evidence: {referenced_tests}, "
              f"ADR: {len(adr)}, ledger: {ledger.exists()}, bundle: {len(bundles)}")
        for problem in problems:
            print(f" - {problem}")
        print("ИТОГ: DoD-36 подтверждён с evidence" if not problems else f"ИТОГ: проблем {len(problems)}")
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())

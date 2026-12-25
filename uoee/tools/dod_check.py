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

    adr = sorted((ROOT / "docs" / "adr").glob("ADR-*.md"))
    ledger = ROOT / ".agent" / "ledger.jsonl"
    bundles = sorted((ROOT / ".agent" / "checkpoints").glob("*.bundle")) if (ROOT / ".agent" / "checkpoints").exists() else []
    if not adr:
        problems.append("нет ADR в docs/adr")
    if not ledger.exists():
        problems.append("нет .agent/ledger.jsonl")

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

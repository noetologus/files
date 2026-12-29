"""Traceability Gate по реестру ТЗ: 697 записей -> статус implemented/deferred (§1.2, §16 L0).

Проверки:
* каждая запись `UOEE_registry.json` попадает под правило `contracts/registry-status.json`;
* статус только `implemented` или `deferred`;
* `implemented` требует доказательство: существующий модуль и объявленный тест
  (или гейт, зарегистрированный в `ci/gates.sh`);
* `deferred` требует веху и причину на русском;
* каждое `REQ-*` из правил объявлено в реестре интерфейса;
* `docs/registry-map.csv` совпадает с расчётом (`--check`), иначе дрейф.

Запуск: python3 tools/registry_gate.py [--registry PATH] [--emit PATH] [--check]
"""
from __future__ import annotations

import argparse
import csv
import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REGISTRY = ROOT / "docs" / "UOEE_registry.json"
DEFAULT_MAP = ROOT / "docs" / "registry-map.csv"
STATUSES = ("implemented", "deferred")
MILESTONES = ("M0", "M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "post-P0")
TEST_DEF = re.compile(r"^def (test_[A-Za-z0-9_]+)\(", re.MULTILINE)
# Записи P0, которые не являются функцией продукта (выводы и указания ТЗ).
P0_NOT_A_FEATURE = {"S2-0187"}


def load_json(path: Path) -> dict[str, Any]:
    """Читает JSON."""
    return json.loads(path.read_text(encoding="utf-8"))


def known_requirements() -> set[str]:
    """Все REQ-* из реестра интерфейса."""
    registry = load_json(ROOT / "contracts" / "ui-registry.json")
    return {req for element in registry["elements"] for req in element.get("req", [])}


def gate_names() -> set[str]:
    """Гейты, зарегистрированные в ci/gates.sh."""
    source = (ROOT / "ci" / "gates.sh").read_text(encoding="utf-8")
    return set(re.findall(r"tools/[A-Za-z0-9_.-]+\.(?:py|js)", source))


def test_exists(reference: str) -> bool:
    """Тест объявлен в файле: `tests/...py::test_name`."""
    path_part, _, name = reference.partition("::")
    path = ROOT / path_part
    if not path.exists():
        return False
    return bool(TEST_DEF.search(path.read_text(encoding="utf-8")).group(0)) and \
        f"def {name}(" in path.read_text(encoding="utf-8")


def check_evidence(evidence: dict[str, Any]) -> list[str]:
    """Проблемы одного доказательства."""
    problems: list[str] = []
    module = evidence.get("module")
    if not module:
        problems.append("доказательство без module")
    elif not (ROOT / module).exists():
        problems.append(f"нет модуля {module}")
    test = evidence.get("test")
    if test and not test_exists(test):
        problems.append(f"нет теста {test}")
    gate = evidence.get("gate")
    if gate and (not (ROOT / gate).exists() or gate not in gate_names()):
        problems.append(f"гейт {gate} не зарегистрирован в ci/gates.sh")
    if not test and not gate:
        problems.append("доказательство без теста и без гейта")
    return problems


def override_evidence(reference: str) -> dict[str, str]:
    """Строка доказательства оверрайда -> запись evidence для check_evidence."""
    reference = str(reference).strip()
    if "::" in reference:
        return {"module": reference.split("::", 1)[0], "test": reference}
    if reference.startswith("tools/"):
        return {"module": reference, "gate": reference}
    return {"module": reference} if reference else {}


def classify(records: list[dict[str, Any]], contract: dict[str, Any]) -> tuple[list[dict[str, str]], list[str]]:
    """Сопоставляет записи реестра с правилами и собирает проблемы."""
    problems: list[str] = []
    rules = {(rule["src"], rule["section"]): rule for rule in contract["rules"]}
    overrides = {item["id"]: item for item in contract.get("overrides", [])}
    reqs = known_requirements()
    rows: list[dict[str, str]] = []
    for rule in contract["rules"]:
        if rule["status"] not in STATUSES:
            problems.append(f"{rule['src']} §{rule['section']}: недопустимый статус {rule['status']}")
        if rule["status"] == "deferred":
            if not rule.get("reason_ru"):
                problems.append(f"{rule['src']} §{rule['section']}: deferred без причины")
            if rule.get("milestone") not in MILESTONES:
                problems.append(f"{rule['src']} §{rule['section']}: deferred без вехи")
        if rule["status"] == "implemented":
            if not rule.get("evidence"):
                problems.append(f"{rule['src']} §{rule['section']}: implemented без доказательств")
            for evidence in rule.get("evidence", []):
                problems.extend(f"{rule['src']} §{rule['section']}: {item}"
                                for item in check_evidence(evidence))
        for req in rule.get("req", []):
            if req not in reqs:
                problems.append(f"{rule['src']} §{rule['section']}: неизвестное требование {req}")
    for item in overrides.values():
        if item["status"] not in STATUSES:
            problems.append(f"{item['id']}: недопустимый статус {item['status']}")
        if item["status"] == "deferred":
            if not item.get("reason_ru"):
                problems.append(f"{item['id']}: deferred без причины")
            if item.get("milestone") not in MILESTONES:
                problems.append(f"{item['id']}: deferred без вехи")
        else:
            problems.extend(f"{item['id']}: {problem}"
                            for problem in check_evidence(override_evidence(item.get("evidence", ""))))
        for req in item.get("req", []):
            if req not in reqs:
                problems.append(f"{item['id']}: неизвестное требование {req}")

    for record in records:
        key = (record["src"], record["s"])
        override = overrides.get(record["id"])
        rule = rules.get(key)
        if override is not None:
            rows.append({"id": record["id"], "src": record["src"], "section": record["s"],
                         "mechanism": record.get("m", ""), "priority": record.get("p", ""),
                         "status": override["status"], "milestone": override.get("milestone", ""),
                         "req": ";".join(override.get("req", [])), "capability": override.get("capability", ""),
                         "evidence": override.get("evidence", ""), "reason_ru": override.get("reason_ru", "")})
            continue
        if rule is None:
            problems.append(f"{record['id']}: раздел {record['src']} §{record['s']} без правила")
            continue
        rows.append({"id": record["id"], "src": record["src"], "section": record["s"],
                     "mechanism": record.get("m", ""), "priority": record.get("p", ""),
                     "status": rule["status"], "milestone": rule["milestone"],
                     "req": ";".join(rule.get("req", [])),
                     "capability": ";".join(item["capability"] for item in rule.get("evidence", [])),
                     "evidence": ";".join(item.get("test") or item.get("gate") or ""
                                          for item in rule.get("evidence", [])),
                     "reason_ru": rule.get("reason_ru", "")})
    for row in rows:
        if row["priority"] == "P0" and row["status"] == "deferred" and row["id"] not in P0_NOT_A_FEATURE:
            problems.append(f"{row['id']}: запись P0 отложена — P0 входит в MVP §22")
    return rows, problems


def write_map(rows: list[dict[str, str]], target: Path) -> None:
    """Пишет карту реестра в CSV."""
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["id", "src", "section", "mechanism", "priority",
                                                    "status", "milestone", "req", "capability",
                                                    "evidence", "reason_ru"])
        writer.writeheader()
        writer.writerows(sorted(rows, key=lambda row: row["id"]))


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Traceability Gate 697/697")
    parser.add_argument("--registry", default=str(DEFAULT_REGISTRY))
    parser.add_argument("--emit", default=str(DEFAULT_MAP))
    parser.add_argument("--check", action="store_true", help="сверить карту без перезаписи")
    parser.add_argument("--contract", default=str(ROOT / "contracts" / "registry-status.json"))
    args = parser.parse_args(argv)
    registry_path = Path(args.registry).resolve()
    if not registry_path.exists():
        print(f"реестр не найден: {registry_path}")
        return 1
    records = load_json(registry_path)["records"]
    contract = load_json(Path(args.contract).resolve())
    rows, problems = classify(records, contract)
    target = Path(args.emit).resolve()
    if args.check:
        if not target.exists():
            problems.append(f"карта отсутствует: {target}")
        else:
            with target.open(encoding="utf-8", newline="") as handle:
                existing = list(csv.DictReader(handle))
            if existing != sorted(rows, key=lambda row: row["id"]):
                problems.append("карта docs/registry-map.csv устарела: перезапустите без --check")
    else:
        write_map(rows, target)
    implemented = sum(1 for row in rows if row["status"] == "implemented")
    deferred = sum(1 for row in rows if row["status"] == "deferred")
    print(f"записей реестра={len(records)}, размечено={len(rows)}, "
          f"implemented={implemented}, deferred={deferred}, правил={len(contract['rules'])}")
    if len(rows) != len(records):
        problems.append(f"размечено {len(rows)} из {len(records)} записей")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:30]:
            print(" -", problem)
        return 1
    print("ИТОГ: покрытие реестра 697/697 (implemented/deferred)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

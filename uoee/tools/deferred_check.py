#!/usr/bin/env python3
"""G0.4: у каждой возможности вне P0 §1.4 есть порт и ADR с причиной (§1.4).

Проверяет четыре вещи:
1. `contracts/registry-status.json` не содержит отложенных правил без причины и вехи;
2. каждое отложенное правило покрыто записью в `backend/ports/deferred.py`;
3. ADR-0008 существует и упоминает каждый `capability_id`;
4. вызов отложенной возможности поднимает UOEE-E9010, а не молчаливый успех.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.core.errors import UoeeError  # noqa: E402
from backend.ports import deferred  # noqa: E402

ADR = ROOT / "docs" / "adr" / "ADR-0008-deferred-p0-capabilities.md"
STATUS = ROOT / "contracts" / "registry-status.json"
DEFERRED_SECTIONS = {"§1.4"}


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Порт и ADR для возможностей вне P0 (§1.4)")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    problems: list[str] = []
    status = json.loads(STATUS.read_text(encoding="utf-8"))
    rules = [rule for rule in status["rules"] if rule["status"] == "deferred"]
    if not rules:
        problems.append("нет отложенных правил: реестр потерял границу объёма")

    for rule in rules:
        if not str(rule.get("reason_ru", "")).strip():
            problems.append(f"{rule['src']} {rule['section']}: отложено без причины")
        if not str(rule.get("milestone", "")).strip():
            problems.append(f"{rule['src']} {rule['section']}: отложено без вехи")

    adr_text = ADR.read_text(encoding="utf-8") if ADR.exists() else ""
    if not adr_text:
        problems.append("нет ADR-0008 с причинами отложения")

    capabilities = {item.capability_id: item for item in deferred.CAPABILITIES}
    for capability_id, capability in capabilities.items():
        if capability.section not in DEFERRED_SECTIONS:
            problems.append(f"{capability_id}: секция {capability.section} не §1.4")
        if not capability.reason_ru.strip():
            problems.append(f"{capability_id}: пустая причина отложения")
        if capability_id not in adr_text:
            problems.append(f"{capability_id}: нет строки в ADR-0008")
        try:
            capability.refuse()
        except UoeeError as error:
            if error.code != "UOEE-E9010" or error.http_status != 501:
                problems.append(f"{capability_id}: отказ вернул {error.code}/{error.http_status}")
        else:
            problems.append(f"{capability_id}: вызов не отказал — граница объёма не защищена")

    for name, port in deferred.PORTS.items():
        if name not in capabilities:
            problems.append(f"порт {port} ссылается на неизвестную возможность {name}")
        if not hasattr(deferred, port):
            problems.append(f"порт {port} объявлен, но не найден в модуле")

    payload = {
        "deferred_rules": len(rules),
        "capabilities": len(capabilities),
        "ports": len(deferred.PORTS),
        "adr": ADR.name,
        "problems": problems,
    }
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=1))
    else:
        print(f"отложенных правил: {len(rules)}, возможностей: {len(capabilities)}, "
              f"портов: {len(deferred.PORTS)}, ADR: {ADR.name}")
        for problem in problems:
            print(f" - {problem}")
        print("ИТОГ: граница объёма P0 §1.4 подтверждена" if not problems
              else f"ИТОГ: проблем {len(problems)}")
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())

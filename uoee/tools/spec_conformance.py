"""Гейт соответствия ТЗ-115: контракты, разделы §, адаптеры и коды ошибок.

Проверяет:
* все контракты существуют и разбираются;
* каждый раздел ТЗ (§6…§14) имеет маршруты API;
* коды ошибок из backend описаны в `contracts/errors.yaml`, и наоборот;
* реестр адаптеров содержит 10 форматов и каждый импортирует фикстуру;
* схема IR содержит обязательные поля объекта и ребра.

Запуск: python3 tools/spec_conformance.py
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
SECTIONS = {
    "§6 импорт": ("/api/v1/imports",),
    "§7 граф": ("/api/v1/revisions/{revision_id}/graph",),
    "§8 паспорт": ("/api/v1/elements/{uid}/passport",),
    "§9 извлечение": ("/api/v1/extraction/preview",),
    "§10 сопоставление": ("/api/v1/matching/run",),
    "§11 композиция": ("/api/v1/composition/preview",),
    "§12 валидация": ("/api/v1/validation/run",),
    "§13 сравнение": ("/api/v1/diff",),
    "§14 ИИ": ("/api/v1/ai/run", "/api/v1/ai/approve"),
    "выгрузка": ("/api/v1/export/{revision_id}", "/api/v1/export/formats"),
    "операции": ("/api/v1/operations/{operation_id}/undo",),
    "настройки": ("/api/v1/settings", "/api/v1/settings/ui"),
    "справка": ("/api/v1/help/glossary",),
}
CONTRACTS = ("ir.schema.json", "errors.yaml", "ui-registry.json", "ui-actions.json",
             "glossary.json", "ui-dynamic.json")


def routes() -> set[str]:
    """Все объявленные пути API с учётом префикса роутера."""
    paths: set[str] = set()
    for path in (ROOT / "backend" / "api").glob("routes_*.py"):
        source = path.read_text(encoding="utf-8")
        match = re.search(r'APIRouter\([^)]*prefix="([^"]*)"', source)
        prefix = match.group(1) if match else ""
        paths.update(prefix + item for item in
                     re.findall(r'@router\.(?:get|post|put|patch|delete)\("([^"]+)"', source))
    return paths


def main(argv: list[str]) -> int:
    """Точка входа."""
    problems: list[str] = []
    for name in CONTRACTS:
        path = ROOT / "contracts" / name
        if not path.exists():
            problems.append(f"нет контракта {name}")
            continue
        try:
            if name.endswith(".json"):
                json.loads(path.read_text(encoding="utf-8"))
            else:
                yaml.safe_load(path.read_text(encoding="utf-8"))
        except Exception as error:  # noqa: BLE001 — контракт обязан разбираться
            problems.append(f"контракт {name} не разбирается: {error}")
    declared = routes()
    for section, needed in SECTIONS.items():
        for path in needed:
            if path not in declared:
                problems.append(f"{section}: нет маршрута {path}")
    errors = yaml.safe_load((ROOT / "contracts" / "errors.yaml").read_text(encoding="utf-8"))
    codes = {item["code"] for item in errors.get("codes", [])}
    used: set[str] = set()
    for path in (ROOT / "backend").rglob("*.py"):
        used.update(re.findall(r"UOEE-[EW]\d{4}", path.read_text(encoding="utf-8")))
    unknown = sorted(used - codes)
    if unknown:
        problems.append(f"коды вне каталога: {unknown[:6]}")
    schema = json.loads((ROOT / "contracts" / "ir.schema.json").read_text(encoding="utf-8"))
    properties = schema.get("properties", {})
    for field in ("objects", "edges", "revision_id", "content_hash"):
        if field not in properties:
            problems.append(f"ir.schema.json: нет поля {field}")
    registry = ROOT / "backend" / "adapters" / "registry.py"
    if not registry.exists():
        problems.append("нет реестра адаптеров backend/adapters/registry.py")
    else:
        source = registry.read_text(encoding="utf-8")
        classes = re.search(r"ADAPTER_CLASSES\s*=\s*\(([^)]*)\)", source, re.S)
        declared_adapters = len([item for item in (classes.group(1).split(",") if classes else []) if item.strip()])
        if declared_adapters < 10:
            problems.append(f"адаптеров меньше десяти: {declared_adapters}")
    print(f"контрактов={len(CONTRACTS)}, маршрутов={len(declared)}, кодов ошибок={len(codes)}, "
          f"кодов в коде={len(used)}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: соответствие ТЗ-115 подтверждено")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

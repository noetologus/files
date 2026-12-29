"""Демо-наполнение: импорт всех фикстур через полный пайплайн."""
from __future__ import annotations

import json
import sys
from pathlib import Path

from backend.db.session import init_db, session_scope
from backend.services.import_ import ImportOptions, ImportService

FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "fixtures"
ORDER = [
    "formats/F-01_owl.ttl", "formats/F-02_owl.ofn", "formats/F-03_dtdl.json",
    "formats/F-04_schema.json", "formats/F-05_table.csv", "formats/F-06_multi_sheet.xlsx",
    "formats/F-07_package.zip", "formats/F-08_cim.ttl", "formats/F-10_custom.json",
    "large/F-13_deep_hierarchy.ttl", "large/F-12_wide_graph.ttl",
    "negative/F-11_broken.ttl", "real/integract/index.2.html",
]


def main() -> int:
    """Импортирует фикстуры и печатает отчёт."""
    init_db()
    report = []
    failures = 0
    with session_scope() as session:
        service = ImportService(session)
        for relative in ORDER:
            path = FIXTURES / relative
            if not path.exists():
                report.append({"fixture": relative, "status": "missing"})
                continue
            try:
                result = service.import_bytes(path.read_bytes(), path.name, options=ImportOptions())
                report.append({"fixture": relative, "status": "ok", "adapter": result.adapter_id,
                               "format": result.format_id, "elements": result.counters.get("elements"),
                               "edges": result.counters.get("edges"),
                               "lossless": (result.loss_report or {}).get("lossless"),
                               "revision_id": result.revision_id, "model_id": result.model_id})
            except Exception as exc:  # noqa: BLE001 - отчёт должен пережить любую ошибку фикстуры
                failures += 1
                report.append({"fixture": relative, "status": "error",
                               "error": f"{type(exc).__name__}: {exc}"})
    print(json.dumps(report, ensure_ascii=False, indent=1))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

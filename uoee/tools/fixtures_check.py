#!/usr/bin/env python3
"""§21.1: манифест фикстур совпадает с файлами (sha256 и размер).

Гейт пересчитывает sha256 каждого файла в `tests/fixtures/` и сверяет с
`fixtures-manifest.yaml`. Перегенерация: `python3 tools/gen_fixtures.py`.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import gen_fixtures  # noqa: E402

REQUIRED_FIXTURES = 14
CANONICAL = (
    "formats/owl_full.owl", "formats/owl_full.ofn",
    "formats/rdf_mixed.ttl", "formats/rdf_mixed.nt", "formats/rdf_mixed.nq",
    "formats/rdf_mixed.trig", "formats/rdf_mixed.jsonld",
    "formats/dtdl_v3.json", "formats/schema_2020.json",
    "formats/equipment.csv", "formats/equipment.xlsx", "formats/package.zip",
    "formats/cim_subset.ttl", "formats/qudt_subset.ttl", "formats/custom_profile.json",
    "real/control_queries.yaml",
)
BROKEN_MIN = 12


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Манифест фикстур §21.1")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--write", action="store_true", help="перегенерировать манифест")
    args = parser.parse_args(argv)

    if args.write:
        gen_fixtures.write_sha_manifest()

    problems = gen_fixtures.verify_sha_manifest()
    files = [path for path in (ROOT / "tests" / "fixtures").rglob("*")
             if path.is_file() and path.name not in {"manifest.json", "fixtures-manifest.yaml"}]
    families = {
        "F-01": ["formats/owl_full.owl"],
        "F-02": ["formats/owl_full.ofn"],
        "F-03": ["formats/rdf_mixed.ttl", "formats/rdf_mixed.nt", "formats/rdf_mixed.nq",
                 "formats/rdf_mixed.trig", "formats/rdf_mixed.jsonld"],
        "F-04": ["formats/dtdl_v3.json"],
        "F-05": ["formats/schema_2020.json"],
        "F-06": ["formats/equipment.csv", "formats/equipment.xlsx"],
        "F-07": ["formats/package.zip"],
        "F-08": ["formats/cim_subset.ttl"],
        "F-09": ["formats/qudt_subset.ttl"],
        "F-10": ["formats/custom_profile.json"],
        "F-12": ["large/gen_1k.ttl", "large/gen_10k.ttl", "large/gen_100k.ttl"],
        "F-13": ["real/integract/index.2.html"],
        "F-14": ["real/control_queries.yaml"],
    }
    missing_families = [fid for fid, names in families.items()
                        if not all((ROOT / "tests" / "fixtures" / name).exists() for name in names)]
    if missing_families:
        problems.append(f"неполные семейства §21.1: {', '.join(missing_families)}")
    broken = list((ROOT / "tests" / "fixtures" / "negative").glob("broken_*"))
    if len(broken) < BROKEN_MIN:
        problems.append(f"повреждённых фикстур: {len(broken)}, требуется ≥{BROKEN_MIN}")
    queries_path = ROOT / "tests" / "fixtures" / "real" / "control_queries.yaml"
    if queries_path.exists():
        import yaml
        queries = yaml.safe_load(queries_path.read_text(encoding="utf-8"))["queries"]
        if len(queries) < 40:
            problems.append(f"контрольных запросов: {len(queries)}, требуется ≥40")
    else:
        problems.append("нет real/control_queries.yaml")

    payload = {"files": len(files), "families": len(families) - len(missing_families),
               "problems": problems}
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=1))
    else:
        print(f"файлов фикстур: {len(files)}, семейств §21.1: "
              f"{len(families) - len(missing_families)}/{len(families)}")
        for problem in problems:
            print(f" - {problem}")
        print("ИТОГ: манифест фикстур сходится" if not problems else f"ИТОГ: проблем {len(problems)}")
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())

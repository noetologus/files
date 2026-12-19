"""Normative fixtures F-01..F-30 loaded from the single versioned registry.

No fixture text is declared here.  Python and JavaScript both read
``fixtures/registry.json``; this module only exposes stable Python names.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
REGISTRY_PATH = ROOT / "fixtures" / "registry.json"


@lru_cache(maxsize=1)
def registry() -> dict[str, Any]:
    data = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    if data.get("schema") != "u3ve.fixtures/1.0":
        raise RuntimeError(f"unsupported fixture registry schema: {data.get('schema')!r}")
    fixtures = data.get("fixtures")
    if not isinstance(fixtures, dict) or len(fixtures) != 30:
        raise RuntimeError("fixture registry must contain exactly 30 records")
    return data


def get(fixture_id: str) -> Any:
    return registry()["fixtures"][fixture_id]["text"]


def record(fixture_id: str) -> dict[str, Any]:
    return registry()["fixtures"][fixture_id]


F01 = get("F-01")
F02 = get("F-02")
F03_A, F03_B = get("F-03")
F04_A, F04_B = get("F-04")
F05 = get("F-05")
F06 = get("F-06")
F07 = get("F-07")
F08 = get("F-08")
F09 = get("F-09")
F10 = get("F-10")
F11 = get("F-11")
F12 = get("F-12")
F13 = get("F-13")
F14 = get("F-14")
F15 = get("F-15")
F16 = get("F-16")
F17 = get("F-17")
F18 = get("F-18")
F19 = get("F-19")
F20 = get("F-20")
F21 = get("F-21")
F22 = get("F-22")
F23 = get("F-23")
F24 = get("F-24")
F25 = get("F-25")
F26 = get("F-26")
F27 = get("F-27")
F28 = get("F-28")
F29 = get("F-29")
F30 = get("F-30")

ALL = {fid: item["text"] for fid, item in registry()["fixtures"].items()}

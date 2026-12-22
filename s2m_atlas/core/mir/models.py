"""Canonical MIR model facade.

The object classes live once in :mod:`s2m_atlas.core.models`; this module is
the stable import surface for the MIR package and adds version migration.
"""
from __future__ import annotations

from typing import Any

from ..models import *  # noqa: F401,F403
from ..models import MIRBase

MIR_SCHEMA_VERSION = "1.1"
LEGACY_SCHEMA_VERSIONS = ("1.0",)


def migrate_object(payload: dict[str, Any]) -> dict[str, Any]:
    """Upgrade a legacy MIR object without inventing fields or values."""
    out = dict(payload)
    version = str(out.get("schema_version", ""))
    if version in LEGACY_SCHEMA_VERSIONS:
        out["schema_version"] = MIR_SCHEMA_VERSION
    return out


def migrate_package(payload: dict[str, Any]) -> dict[str, Any]:
    out = migrate_object(payload)
    for key in ("sources", "fragments", "evidences", "entities", "quantities",
                "frames", "relations", "conditions", "constraints", "formulas",
                "conflicts", "ambiguities", "gaps", "latent", "models"):
        items = out.get(key)
        if isinstance(items, list):
            out[key] = [migrate_object(x) if isinstance(x, dict) else x for x in items]
    return out


def schema_version_of(obj: MIRBase | dict[str, Any]) -> str:
    return obj.schema_version if isinstance(obj, MIRBase) else str(obj.get("schema_version", ""))

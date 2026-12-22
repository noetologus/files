"""Strict JSON-schema access and validation for MIR objects."""
from __future__ import annotations

from typing import Any

from ..models import (
    Ambiguity, ChangeSet, Condition, Constraint, Entity, Evidence, Formula,
    Fragment, Frame, Gap, LatentItem, Model, ModelImpact, Participant, Quantity,
    Relation, Source, TimeInterval,
)
from .models import MIR_SCHEMA_VERSION, migrate_object

MIR_TYPES = {
    "source": Source, "fragment": Fragment,
    "evidence": Evidence,
    "entity": Entity, "participant": Participant, "frame": Frame,
    "quantity": Quantity, "condition": Condition, "time_interval": TimeInterval,
    "relation": Relation, "formula": Formula, "model": Model, "gap": Gap,
    "model_impact": ModelImpact, "ambiguity": Ambiguity, "latent_item": LatentItem,
    "changeset": ChangeSet, "constraint": Constraint,
}


def json_schema(name: str) -> dict[str, Any]:
    if name not in MIR_TYPES:
        raise KeyError(f"unknown MIR type: {name}")
    return MIR_TYPES[name].model_json_schema()


def validate(name: str, payload: dict[str, Any]) -> Any:
    if name not in MIR_TYPES:
        raise KeyError(f"unknown MIR type: {name}")
    return MIR_TYPES[name].model_validate(migrate_object(payload))


def schema_versions() -> dict[str, str]:
    return {name: MIR_SCHEMA_VERSION for name in MIR_TYPES}

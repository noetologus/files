"""Deterministic UUID5 identifiers. No UUID4 identifiers anywhere in the pipeline."""
from __future__ import annotations
import uuid

_NAMESPACE = uuid.UUID("7c0f9f72-6a0e-5d6a-9f3e-4b9a1a4f2d10")


def uid(project: str | uuid.UUID, kind: str, key: str) -> uuid.UUID:
    return uuid.uuid5(_NAMESPACE, f"{project}:{kind}:{key}")


def project_id(name: str) -> uuid.UUID:
    return uid("s2m", "project", name)

"""Ambiguity registry; blocking ambiguities never become silent choices."""
from __future__ import annotations
from .enums import AmbiguityKind
from .models import Alternative, Ambiguity


def make_ambiguity(project_id, obj_id, kind: AmbiguityKind, fragment_id, alternatives, blocking=True):
    return Ambiguity(
        id=obj_id, project_id=project_id, kind=kind, fragment_id=fragment_id,
        alternatives=[Alternative(label=a, basis=b, confidence=c) for a, b, c in alternatives],
        blocking=blocking,
    )

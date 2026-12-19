"""Atomic ChangeSet application with rollback semantics."""
from __future__ import annotations
import copy
from dataclasses import dataclass, field
from typing import Any
from .errors import S2MError
from .models import ChangeSet, Fragment


@dataclass
class ProjectState:
    project_id: str
    version: int = 0
    objects: dict[str, Any] = field(default_factory=dict)
    history: list[dict] = field(default_factory=list)

    def add(self, obj: Any) -> None:
        self.objects[str(obj.id)] = obj

    def get(self, object_id: str) -> Any | None:
        return self.objects.get(str(object_id))


def validate_changeset(state: ProjectState, cs: ChangeSet) -> None:
    if cs.base_mir_version != state.version:
        raise S2MError("E-VERSION", f"base {cs.base_mir_version} != current {state.version}")
    ids = {str(o.id) for o in cs.additions}
    for obj in cs.additions:
        if isinstance(obj, Fragment):
            obj.locator.validate_against(obj.raw)
        for ref in getattr(obj, "provenance_ids", []):
            if str(ref) not in state.objects and str(ref) not in ids:
                raise S2MError("E-REF", f"missing provenance {ref}", object_id=str(obj.id))


def apply_changeset(state: ProjectState, cs: ChangeSet) -> ProjectState:
    """Validate first, then swap a deep copy; partial application is impossible."""
    validate_changeset(state, cs)
    trial = copy.deepcopy(state)
    for obj in cs.additions:
        trial.add(obj)
    for upd in cs.updates:
        oid = str(upd.get("id"))
        if oid not in trial.objects:
            raise S2MError("E-REF", f"update target missing {oid}")
        current = trial.objects[oid]
        payload = {k: v for k, v in upd.items() if k != "id"}
        trial.objects[oid] = current.model_copy(update=payload)
    for sup in cs.supersessions:
        old = trial.objects.get(str(sup.get("old_id")))
        new = trial.objects.get(str(sup.get("new_id")))
        if old is None or new is None:
            raise S2MError("E-REF", "supersession target missing")
        trial.objects[str(old.id)] = old.model_copy(update={"status": "superseded"})
    trial.history.append({"changeset": str(cs.id), "version": state.version,
                          "reason": cs.reason, "additions": len(cs.additions),
                          "snapshot": copy.deepcopy(state)})
    trial.version += 1
    trial.history.append({"changeset": str(cs.id), "version": trial.version,
                          "reason": cs.reason, "additions": len(cs.additions)})
    return trial


def rollback(state: ProjectState, version: int) -> ProjectState:
    """Restore the last committed snapshot by version; unknown version is E-VERSION."""
    for entry in reversed(state.history):
        if entry.get("version") == version and "snapshot" in entry:
            return copy.deepcopy(entry["snapshot"])
    raise S2MError("E-VERSION", f"no snapshot for version {version}")

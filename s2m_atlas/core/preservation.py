"""Preservation contracts for representation transforms.

A transform may lose information, but it may not do so silently.  Every
contract records what was preserved, approximated, lost and added, plus a
verification result and reversibility.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .canonical import canonical_json, sha256_text


@dataclass(frozen=True)
class PreservationContract:
    contract_id: str
    source_representation: str
    target_representation: str
    preserved: tuple[str, ...] = ()
    approximated: tuple[str, ...] = ()
    lost: tuple[str, ...] = ()
    added_assumptions: tuple[str, ...] = ()
    verification: dict[str, Any] = field(default_factory=dict)
    reversibility: str = "lossless"
    source_digest: str = ""
    target_digest: str = ""

    def validate(self) -> list[str]:
        errors: list[str] = []
        if not self.contract_id:
            errors.append("contract_id is required")
        if not self.source_representation or not self.target_representation:
            errors.append("source and target representations are required")
        if self.lost and self.reversibility == "lossless":
            errors.append("a lossy transform cannot be declared lossless")
        if self.approximated and not self.verification.get("max_error") and self.verification.get("max_error") != 0:
            errors.append("approximations require a quantitative max_error")
        if not self.verification.get("checked"):
            errors.append("verification.checked is required")
        return errors

    def as_dict(self) -> dict[str, Any]:
        return {
            "contract_id": self.contract_id,
            "source_representation": self.source_representation,
            "target_representation": self.target_representation,
            "preserved": list(self.preserved),
            "approximated": list(self.approximated),
            "lost": list(self.lost),
            "added_assumptions": list(self.added_assumptions),
            "verification": self.verification,
            "reversibility": self.reversibility,
            "source_digest": self.source_digest,
            "target_digest": self.target_digest,
            "errors": self.validate(),
        }


def _digest(value: Any) -> str:
    return sha256_text(canonical_json(value))


def project_frame(frame: dict[str, Any], keep_roles: list[str]) -> tuple[dict[str, Any], PreservationContract]:
    """Project an n-ary frame to selected roles and account for the loss."""
    participants = list(frame.get("participants", []))
    kept = [p for p in participants if p.get("role") in keep_roles]
    dropped = [p.get("role") for p in participants if p.get("role") not in keep_roles]
    target = {"id": frame.get("id"), "predicate": frame.get("predicate"), "participants": kept,
              "arity": len(kept)}
    contract = PreservationContract(
        contract_id=f"pc-project-{frame.get('id', 'frame')}",
        source_representation="n-ary-frame",
        target_representation="projected-frame",
        preserved=("predicate",) + tuple(r for r in keep_roles if r not in dropped),
        lost=tuple(dropped),
        verification={"checked": True, "source_arity": len(participants), "target_arity": len(kept),
                      "projection_loss": len(dropped)},
        reversibility="lossy" if dropped else "lossless",
        source_digest=_digest(frame),
        target_digest=_digest(target),
    )
    return target, contract


def quantify_transform(source: Any, target: Any, *, contract_id: str,
                       source_repr: str, target_repr: str,
                       max_error: float | None = None) -> PreservationContract:
    """Compare two structures and produce a verified contract."""
    same = canonical_json(source) == canonical_json(target)
    return PreservationContract(
        contract_id=contract_id,
        source_representation=source_repr,
        target_representation=target_repr,
        preserved=("structure",) if same else (),
        approximated=() if max_error is None else ("numeric-values",),
        lost=() if same else ("exact-structure",),
        verification={"checked": True, "identical": same, "max_error": max_error},
        reversibility="lossless" if same else "lossy",
        source_digest=_digest(source),
        target_digest=_digest(target),
    )

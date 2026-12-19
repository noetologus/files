"""Fixed error catalogue (TZ 14.2). Messages always carry ids/locators when known."""
from __future__ import annotations
from dataclasses import dataclass
from typing import Any

ERRORS = {
    "E-LOC": "locator does not match raw source",
    "E-SCHEMA": "object failed schema validation",
    "E-REF": "reference to a missing id",
    "E-VERSION": "base_mir_version is stale",
    "E-DIM": "dimensions do not match",
    "E-DIM-Q": "dimension qualifiers do not match",
    "E-INV": "invariant violated",
    "E-LIM": "limit does not degenerate correctly",
    "E-UNIT": "unknown unit",
    "E-NUM": "unresolvable numeric locale",
    "E-SCOPE": "scope is unresolved",
    "E-COREF": "identity is unresolved",
    "E-GROUND": "quantity is not grounded",
    "E-ARITY": "arity lost without ProjectionLoss",
    "E-TIME": "valid_time substituted with transaction time",
    "E-CAUSAL": "unjustified promotion to causal",
    "E-CONFLICT": "contradiction object required",
    "E-REPLAY-MISS": "no cached response during replay",
    "E-BUDGET": "budget exhausted",
    "E-INJECTION": "instruction-like text found in data",
    "E-UNREADABLE": "source cannot be read",
    "E-OP": "unknown constraint operator",
    "E-UNBOUNDED": "optimization problem is unbounded",
    "E-STALL": "bound-active solver stall",
    "H-01": "channel is empty",
    "H-02": "handoff schema is not supported",
    "H-03": "checksum mismatch",
    "H-04": "handoff TTL expired",
    "H-05": "payload failed validation",
    "H-06": "kind is not registered",
    "H-07": "origin action is not registered",
    "H-08": "handoff is not valid JSON",
    "H-09": "envelopeId was already consumed",
    "H-10": "channel is unavailable",
    "H-11": "handoff exceeds the localStorage quota",
    "H-12": "handoff URL is corrupt",
    "H-13": "envelope identity mismatch",
    "H-14": "tier is not declared",
    "H-15": "legacy key migrated",
}


@dataclass
class S2MError(Exception):
    code: str
    message: str = ""
    object_id: str | None = None
    locator: Any = None

    def __post_init__(self) -> None:
        self.message = self.message or ERRORS.get(self.code, self.code)
        if self.object_id:
            self.message = f"{self.message} [object_id={self.object_id}]"
        if self.locator is not None:
            self.message = f"{self.message} [locator={self.locator}]"
        super().__init__(self.message)

    def as_dict(self) -> dict:
        return {"code": self.code, "message": self.message,
                "object_id": self.object_id, "locator": str(self.locator) if self.locator else None}

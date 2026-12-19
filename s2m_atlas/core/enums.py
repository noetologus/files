"""Fixed vocabularies from TZ section 6 and the operator registry."""
from __future__ import annotations
from enum import Enum


class StrEnum(str, Enum):
    def __str__(self) -> str:
        return self.value


class EpistemicStatus(StrEnum):
    OBSERVED = "OBSERVED"
    REPORTED = "REPORTED"
    DEFINED = "DEFINED"
    DERIVED = "DERIVED"
    HYPOTHESIZED = "HYPOTHESIZED"
    SUPPORTED = "SUPPORTED"
    CONTESTED = "CONTESTED"
    CONTRADICTED = "CONTRADICTED"
    REJECTED = "REJECTED"
    UNKNOWN = "UNKNOWN"
    NOT_OBSERVED = "NOT_OBSERVED"
    ABSENT = "ABSENT"
    NOT_APPLICABLE = "NOT_APPLICABLE"


class ObjectStatus(StrEnum):
    CANDIDATE = "candidate"
    ACCEPTED = "accepted"
    DISPUTED = "disputed"
    REJECTED = "rejected"
    SUPERSEDED = "superseded"
    UNKNOWN = "unknown"


class Tier(StrEnum):
    A = "A"
    B = "B"
    C = "C"


class CausalClass(StrEnum):
    CAUSAL = "causal"
    ASSOCIATIONAL = "associational"
    DEFINITIONAL = "definitional"
    PART_WHOLE = "part_whole"
    CONSTRAINT = "constraint"


class FormalizationLevel(StrEnum):
    M0 = "M0"
    M1 = "M1"
    M2 = "M2"
    M3 = "M3"
    M4 = "M4"
    M5 = "M5"


class AmbiguityKind(StrEnum):
    LEXICAL = "lexical"
    REFERENTIAL = "referential"
    NUMERIC_LOCALE = "numeric_locale"
    UNIT = "unit"
    SCOPE = "scope"
    TEMPORAL = "temporal"
    IDENTITY = "identity"
    SYNTACTIC = "syntactic"
    ELLIPSIS = "ellipsis"
    NOISE = "noise"


class GapType(StrEnum):
    ENTITY = "entity"
    ATTRIBUTE = "attribute"
    QUANTITY = "quantity"
    UNIT = "unit"
    RELATION = "relation"
    MECHANISM = "mechanism"
    PARAMETER = "parameter"
    BOUNDARY = "boundary"
    TIME = "time"
    CONDITION = "condition"
    CONTRADICTION = "contradiction"
    IDENTIFIABILITY = "identifiability"
    REFERENCE = "reference"
    DEFINITION = "definition"

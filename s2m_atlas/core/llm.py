"""LLM boundary contract: proposals only, never direct MIR writes."""
from __future__ import annotations

from pydantic import Field

from .models import Locator, StrictModel


class LLMRequest(StrictModel):
    role: str
    objective: str
    fragments: list[dict] = Field(default_factory=list)
    context: dict = Field(default_factory=dict)
    expected_schema: dict = Field(default_factory=dict)
    constraints: list[str] = Field(default_factory=list)
    require_alternatives: bool = True
    require_source_spans: bool = True
    require_uncertainty: bool = True
    max_tokens: int = 4096
    timeout_s: float = 30.0


class LLMResponse(StrictModel):
    items: list[dict] = Field(default_factory=list)
    alternatives: list[dict] = Field(default_factory=list)
    unresolved: list[dict] = Field(default_factory=list)
    assumptions: list[dict] = Field(default_factory=list)
    source_spans: list[Locator] = Field(default_factory=list)
    model_id: str = ""
    model_version: str = ""
    prompt_hash: str = ""
    usage: dict = Field(default_factory=dict)


def proposals(response: LLMResponse, *, fragments: list[dict]) -> dict:
    """Validate quotes against the immutable raw text before anything is applied."""
    accepted, rejected = [], []
    for item in response.items:
        span = item.get("locator")
        if not span:
            rejected.append({"item": item, "code": "E-LOC", "reason": "missing source span"})
            continue
        raw = next((f.get("raw") for f in fragments if str(f.get("id")) == str(item.get("fragment_id"))), None)
        if raw is None:
            rejected.append({"item": item, "code": "E-REF", "reason": "unknown fragment"})
            continue
        loc = Locator.model_validate(span)
        try:
            loc.validate_against(raw)
        except Exception:
            rejected.append({"item": item, "code": "E-LOC", "reason": "quote does not match raw"})
            continue
        accepted.append(item)
    return {"accepted": accepted, "rejected": rejected, "unresolved": response.unresolved,
            "status": "proposed", "direct_mir_write": False}

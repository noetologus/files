"""Generic LLM port adapter.  Without a provider it returns E-BUDGET, never text."""
from __future__ import annotations

from ..core.errors import S2MError


class GenericLLM:
    def __init__(self, provider=None, model_id: str = "", model_version: str = ""):
        self.provider = provider
        self.model_id = model_id
        self.model_version = model_version

    def complete(self, request: dict) -> dict:
        if self.provider is None:
            raise S2MError("E-BUDGET", "no LLM provider configured; TIER-A cannot be claimed")
        return self.provider.complete(request)

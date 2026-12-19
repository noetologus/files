"""Record/replay LLM adapter.  A missing replay key is E-REPLAY-MISS, not a call."""
from __future__ import annotations

import json
from pathlib import Path

from ..core.canonical import canonical_json, context_hash
from ..core.errors import S2MError


class ReplayLLM:
    def __init__(self, cache_path: str | Path, *, replay: bool = True):
        self.path = Path(cache_path)
        self.replay = replay
        self.cache: dict[str, dict] = {}
        if self.path.exists():
            self.cache = json.loads(self.path.read_text(encoding="utf-8"))

    @staticmethod
    def key(request: dict) -> str:
        return context_hash({
            "role": request.get("role"),
            "prompt_hash": request.get("prompt_hash"),
            "model_id": request.get("model_id"),
            "model_version": request.get("model_version"),
            "params": request.get("params", {}),
            "fragment_hashes": request.get("fragment_hashes", []),
            "context": request.get("context", {}),
        })

    def complete(self, request: dict) -> dict:
        key = self.key(request)
        if key in self.cache:
            return self.cache[key]
        if self.replay:
            raise S2MError("E-REPLAY-MISS", f"no cached response for {key}")
        raise S2MError("E-BUDGET", "no LLM provider configured; TIER-A cannot be claimed")

    def record(self, request: dict, response: dict) -> None:
        self.cache[self.key(request)] = response
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(canonical_json(self.cache), encoding="utf-8")

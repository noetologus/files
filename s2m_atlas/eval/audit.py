"""Static audit entrypoint used by CI and the CLI."""
from __future__ import annotations

from .gates import static_gates


def run() -> dict:
    checks = static_gates()
    return {"ok": all(c["ok"] for c in checks), "checks": checks}

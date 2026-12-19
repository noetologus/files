"""Async bridge to the deterministic Mathesis JS core through tools/mathesis-cli.js."""
from __future__ import annotations

import asyncio
import json
from typing import Any

from .config import get_settings


class NodeUnavailable(RuntimeError):
    pass


async def analyze(text: str, depth: str = "standard") -> dict[str, Any]:
    settings = get_settings()
    cli = settings.root / "tools" / "mathesis-cli.js"
    if not cli.is_file():
        raise NodeUnavailable(f"Mathesis CLI is missing: {cli}")
    payload = json.dumps({"text": text, "depth": depth}).encode("utf-8")
    try:
        proc = await asyncio.create_subprocess_exec(
            settings.node_bin, str(cli),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=str(settings.root),
        )
    except FileNotFoundError as exc:
        raise NodeUnavailable(f"Node runtime not found: {settings.node_bin}") from exc
    try:
        stdout, stderr = await asyncio.wait_for(proc.communicate(payload), timeout=settings.node_timeout)
    except asyncio.TimeoutError as exc:
        proc.kill()
        await proc.wait()
        raise NodeUnavailable("Mathesis CLI timed out") from exc
    if proc.returncode != 0:
        detail = (stderr or stdout).decode("utf-8", "replace")[:1000]
        raise NodeUnavailable(f"Mathesis CLI failed: {detail}")
    try:
        result = json.loads(stdout.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise NodeUnavailable(f"Mathesis CLI returned invalid JSON: {exc}") from exc
    if not result.get("ok"):
        raise NodeUnavailable(result.get("error") or "Mathesis CLI returned an error")
    return result

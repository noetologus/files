"""u3ve.handoff/2.2 transport contract.

The envelope is the only contract between the pipeline and the stand.  It is
pure: time comes from an injected clock, storage is an injected mapping, and
every refusal is a typed H-xx result instead of an exception.  The receive
order is fixed: read -> validate -> normalize -> apply -> consume -> journal.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping, Protocol

from .canonical import canonical_json, fnv1a32, fnv1a64
from .errors import S2MError

SCHEMA = "u3ve.handoff/2.2"
TTL_SECONDS = 86400
MAX_BYTES = 32768
KINDS = {"bank", "mir", "evidence", "report", "model-spec", "solver-task"}
PAGES = {"mathesis", "synthesis", "nexus", "atlas", "index", "solver", "pipeline", "workbench"}
# The product calls index.html "the stand". One page must have one name in the
# contract, so a caller's alias is rewritten rather than admitted to PAGES.
PAGE_ALIASES = {"stand": "index"}


def canonical_page(page: Any) -> str:
    return PAGE_ALIASES.get(str(page), str(page))
TIERS = {"A", "B", "C"}
# 2.2: a bank may carry the participant class and the rule behind it, so the
# receiving page can show why a name is an object and not a measurement.
ENTITY_CLASSES = {"object", "attribute", "place", "source", "medium", "process",
                  "container", "gloss", "ordinal_instance", "stable_id"}
VERSION_FILE = Path(__file__).resolve().parent.parent / "version.json"


def package_version() -> str:
    """The release number lives in version.json; never repeat it as a literal."""
    try:
        return str(json.loads(VERSION_FILE.read_text(encoding="utf-8")).get("version", "unknown"))
    except (OSError, ValueError):
        return "unknown"


REQUIRED_FIELDS = ("schema", "kind", "origin", "payload", "checksum",
                   "expiresAt", "envelopeId", "tier")
ORIGIN_FIELDS = ("page", "action", "ts", "appVersion")
ACTIONS = {
    "send-bank", "send-bank-node", "send-bank-back", "open-in-stand", "export-file", "import-file",
    "export-url", "import-url", "copy-bank", "send-to-solver", "import-task",
    "export-mir", "import-mir", "export-evidence", "import-evidence",
    "journal", "send-task", "return-to-mathesis",
}
MESSAGES = {
    "H-01": "channel is empty",
    "H-02": "handoff schema is not supported: {schema}",
    "H-03": "checksum mismatch ({envelopeId})",
    "H-04": "handoff TTL expired",
    "H-05": "payload failed validation: {field}",
    "H-06": "kind is not registered: {kind}",
    "H-07": "origin action is not registered: {action}",
    "H-08": "handoff is not valid JSON",
    "H-09": "envelopeId was already consumed",
    "H-10": "channel is unavailable: {reason}",
    "H-11": "handoff exceeds the 32768-byte localStorage quota",
    "H-12": "handoff URL is corrupt",
    "H-13": "envelope identity mismatch: expected {expected}, actual {actual}",
    "H-14": "tier is not declared",
    "H-15": "legacy key migrated: {key}",
}


class Clock(Protocol):
    def now(self) -> int: ...


@dataclass(frozen=True)
class FixedClock:
    value: int

    def now(self) -> int:
        return int(self.value)


def message(code: str, **params: Any) -> str:
    text = MESSAGES.get(code, code)
    for key, value in params.items():
        text = text.replace("{" + key + "}", str(value))
    return text


def fail(code: str, **params: Any) -> dict:
    return {"ok": False, "code": code, "message": message(code, **params)}


def canonical(value: Any) -> str:
    return canonical_json(value)


def checksum(payload: Any) -> str:
    return "fnv1a-64:" + f"{fnv1a64(canonical(payload)):016x}"


def envelope_id(payload: Any, origin: Mapping[str, Any]) -> str:
    """The id binds payload *and* origin, so a resend after TTL is not H-09."""
    digest = fnv1a64(canonical({"payload": payload, "origin": dict(origin)}))
    return "he-" + f"{digest:016x}"[:12]


def quota_bytes(envelope: Mapping[str, Any]) -> int:
    return len(canonical(envelope).encode("utf-8"))


def _require(env: Mapping[str, Any], field_name: str) -> Any:
    if field_name not in env:
        raise S2MError("H-05", message("H-05", field=field_name))
    return env[field_name]


def validate_payload(kind: str, payload: Any) -> None:
    if not isinstance(payload, dict) or isinstance(payload, list):
        raise S2MError("H-05", message("H-05", field="payload"))
    if kind == "bank":
        schema = str(payload.get("schema", ""))
        if not schema.startswith("u3ve.bank/1."):
            raise S2MError("H-05", message("H-05", field="schema"))
        if not isinstance(payload.get("symbols", {}), dict):
            raise S2MError("H-05", message("H-05", field="symbols"))
        if not isinstance(payload.get("equations", []), list):
            raise S2MError("H-05", message("H-05", field="equations"))
        entities = payload.get("entities")
        if entities is not None:
            if not isinstance(entities, list):
                raise S2MError("H-05", message("H-05", field="entities"))
            for row in entities:
                if not isinstance(row, dict) or not str(row.get("name", "")).strip():
                    raise S2MError("H-05", message("H-05", field="entities.name"))
                if str(row.get("class", "")) not in ENTITY_CLASSES:
                    raise S2MError("H-05", message("H-05", field="entities.class"))
        return
    if kind == "model-spec":
        if not payload.get("id") and not payload.get("formulaText"):
            raise S2MError("H-05", message("H-05", field="id"))
        return
    if kind == "solver-task":
        if not isinstance(payload.get("text", ""), str) or not payload["text"].strip():
            raise S2MError("H-05", message("H-05", field="text"))
        return
    if kind in ("mir", "evidence"):
        if not isinstance(payload, dict) or not payload:
            raise S2MError("H-05", message("H-05", field="payload"))
        return
    if kind == "report":
        if not isinstance(payload.get("journal", []), list):
            raise S2MError("H-05", message("H-05", field="journal"))


def seal(kind: str, payload: Any, *, origin: Mapping[str, Any], clock: Clock | None = None,
         ttl: int = TTL_SECONDS, tier: str = "B", app_version: str | None = None) -> dict:
    if kind not in KINDS:
        raise S2MError("H-06", message("H-06", kind=kind))
    if tier not in TIERS:
        raise S2MError("H-14", message("H-14"))
    validate_payload(kind, payload)
    ts = int(origin.get("ts", clock.now() if clock else 0))
    origin_full = {
        "page": canonical_page(origin.get("page", "pipeline")),
        "action": str(origin.get("action", "export-file")),
        "ts": ts,
        "appVersion": str(origin.get("appVersion", app_version or package_version())),
    }
    if origin_full["page"] not in PAGES:
        raise S2MError("H-07", message("H-07", action=origin_full["page"]))
    if origin_full["action"] not in ACTIONS:
        raise S2MError("H-07", message("H-07", action=origin_full["action"]))
    env = {
        "schema": SCHEMA,
        "kind": kind,
        "origin": origin_full,
        "payload": payload,
        "checksum": checksum(payload),
        "expiresAt": ts + int(ttl),
        "envelopeId": envelope_id(payload, origin_full),
        "tier": tier,
    }
    if quota_bytes(env) > MAX_BYTES:
        raise S2MError("H-11", message("H-11"))
    return env


def validate(env: Any, *, now: int | None = None, seen: set[str] | None = None) -> dict:
    if not isinstance(env, dict):
        return fail("H-08")
    schema = str(env.get("schema", ""))
    if not schema.startswith("u3ve.handoff/2."):
        return fail("H-02", schema=schema or "—")
    if env.get("kind") not in KINDS:
        return fail("H-06", kind=env.get("kind"))
    if env.get("tier") not in TIERS:
        return fail("H-14")
    for field_name in ("origin", "payload", "checksum", "expiresAt", "envelopeId"):
        if field_name not in env:
            return fail("H-05", field=field_name)
    origin = env.get("origin")
    if not isinstance(origin, dict) or any(k not in origin for k in ORIGIN_FIELDS):
        return fail("H-05", field="origin")
    if canonical_page(origin["page"]) not in PAGES:
        return fail("H-07", action=origin["page"])
    if origin["action"] not in ACTIONS:
        return fail("H-07", action=origin["action"])
    try:
        validate_payload(env["kind"], env["payload"])
    except S2MError as exc:
        return fail("H-05", field=str(exc.message))
    if str(env.get("checksum")) != checksum(env["payload"]):
        return fail("H-03", envelopeId=env.get("envelopeId", "—"))
    expected_id = envelope_id(env["payload"], origin)
    if str(env.get("envelopeId")) != expected_id:
        return fail("H-13", expected=expected_id, actual=env.get("envelopeId", "—"))
    if now is not None and int(env.get("expiresAt", 0)) <= int(now):
        return fail("H-04")
    if seen and str(env.get("envelopeId")) in seen:
        return fail("H-09")
    return {"ok": True, "code": None, "envelope": env, "payload": env["payload"],
            "normalized": normalize(env)}


def normalize(env: Mapping[str, Any]) -> dict:
    """Return the payload projection consumed by the target page."""
    kind = env["kind"]
    payload = env["payload"]
    if kind == "solver-task":
        return {"text": payload.get("text", ""), "meta": payload.get("meta", {})}
    return dict(payload) if isinstance(payload, dict) else {"value": payload}


def read(raw: Any, *, now: int | None = None, seen: set[str] | None = None) -> dict:
    if raw is None or raw == "":
        return fail("H-01")
    if isinstance(raw, (bytes, bytearray)):
        try:
            raw = raw.decode("utf-8")
        except UnicodeDecodeError:
            return fail("H-08")
    if isinstance(raw, str):
        import json
        try:
            raw = json.loads(raw)
        except (ValueError, TypeError):
            return fail("H-08")
    return validate(raw, now=now, seen=seen)


class MemoryChannel:
    """Small deterministic stand-in for localStorage/FileTransfer/UrlParams."""

    def __init__(self, values: Mapping[str, str] | None = None):
        self.values: dict[str, str] = dict(values or {})
        self.journal: list[dict] = []

    def get(self, key: str) -> str | None:
        return self.values.get(key)

    def set(self, key: str, value: str) -> None:
        self.values[key] = value

    def remove(self, key: str) -> None:
        self.values.pop(key, None)


def receive(channel: MemoryChannel, key: str, *, now: int, seen: set[str] | None = None) -> dict:
    """Fixed receive order; a bad envelope is kept and journaled."""
    raw = channel.get(key)
    if raw is None:
        channel.journal.append({"key": key, "code": "H-01", "action": "keep"})
        return fail("H-01")
    result = read(raw, now=now, seen=seen)
    if not result["ok"]:
        channel.journal.append({"key": key, "code": result["code"], "action": "keep"})
        return result
    # apply happens in the caller after this validation; only then consume.
    channel.remove(key)
    channel.journal.append({"key": key, "code": None, "action": "consume",
                            "envelopeId": result["envelope"]["envelopeId"]})
    return result


def sweep(channel: MemoryChannel, keys: list[str], *, now: int) -> dict:
    removed, kept, errors = [], [], []
    for key in keys:
        raw = channel.get(key)
        if raw is None:
            continue
        result = read(raw, now=now)
        if result["ok"]:
            kept.append(key)
            continue
        channel.remove(key)
        removed.append(key)
        channel.journal.append({"key": key, "code": result["code"], "action": "remove"})
        if result["code"] not in ("H-03", "H-04", "H-08"):
            errors.append({"key": key, "code": result["code"]})
    return {"removed": removed, "kept": kept, "errors": errors}


def migrate_legacy(channel: MemoryChannel, *, now: int) -> dict:
    """Read legacy keys once, import valid payloads, remove in every case."""
    out: dict[str, Any] = {"bank": None, "modelSpec": None, "solver": None,
                           "removed": [], "errors": []}
    legacy = {
        "u3ve.mathgen.pending": ("bank", "bank"),
        "u3ve.synth.pending": ("model-spec", "modelSpec"),
        "u3ve.solver.pending": ("solver-task", "solver"),
    }
    for key, (kind, slot) in legacy.items():
        raw = channel.get(key)
        if raw is None:
            continue
        try:
            import json
            payload = json.loads(raw)
            if kind == "bank":
                validate_payload("bank", payload)
            elif kind == "model-spec" and not payload.get("id"):
                raise S2MError("H-05", message("H-05", field="id"))
            elif kind == "solver-task" and not str(payload.get("text", "")).strip():
                raise S2MError("H-05", message("H-05", field="text"))
            out[slot] = payload
        except Exception:
            out["errors"].append({"key": key, "code": "H-05"})
        channel.remove(key)
        out["removed"].append(key)
        channel.journal.append({"key": key, "code": "H-15", "action": "migrate"})
    return out

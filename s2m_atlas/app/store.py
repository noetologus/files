"""Deterministic project store for the CLI (no network, no hidden state)."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Iterable

from ..core.canonical import canonical_json, sha256_text
from ..core.errors import S2MError
from ..core.models import ResearchPackage
from ..s2m.s00_ingest import read_source
from .pipeline import analyze_texts

ROOT = Path(os.environ.get("S2M_HOME", ".s2m"))


def _slug(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "_", name).strip("._") or "project"


def project_dir(name: str) -> Path:
    return ROOT / _slug(name)


def _atomic_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(canonical_json(value), encoding="utf-8")
    tmp.replace(path)


def load_inputs(name: str) -> list[dict]:
    path = project_dir(name) / "inputs.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8")).get("inputs", [])


def ingest(name: str, paths: Iterable[str | Path]) -> dict:
    entries = load_inputs(name)
    seen = {e["sha256"] for e in entries}
    added = []
    for raw_path in paths:
        p = Path(raw_path)
        candidates = [p]
        if p.is_dir():
            candidates = sorted(x for x in p.rglob("*") if x.is_file())
        for file in candidates:
            try:
                text, data, kind = read_source(file)
            except (OSError, ValueError) as exc:
                raise S2MError("E-UNREADABLE", f"{file}: {exc}") from exc
            digest = sha256_text(text)
            if digest in seen:
                continue
            entry = {"title": str(file), "kind": kind, "sha256": digest, "text": text}
            entries.append(entry)
            added.append({k: entry[k] for k in ("title", "kind", "sha256")})
            seen.add(digest)
    _atomic_json(project_dir(name) / "inputs.json",
                 {"project": name, "inputs": entries})
    return {"project": name, "added": added, "total": len(entries)}


def run(name: str, *, tier: str = "B", seed: int = 42, llm: bool = False) -> ResearchPackage:
    inputs = load_inputs(name)
    if not inputs:
        raise S2MError("E-UNREADABLE", f"project {name!r} has no ingested sources")
    pkg = analyze_texts(name, [(e["title"], e["text"]) for e in inputs],
                        tier=tier, seed=seed, llm=llm)
    save_package(name, pkg)
    return pkg


def save_package(name: str, pkg: ResearchPackage) -> Path:
    path = project_dir(name) / "package.json"
    _atomic_json(path, pkg.model_dump(mode="json"))
    return path


def load_package(name: str) -> dict:
    path = project_dir(name) / "package.json"
    if not path.exists():
        raise S2MError("E-REF", f"project {name!r} has no package; run `s2m run --project {name}`")
    return json.loads(path.read_text(encoding="utf-8"))


def verify(package: dict) -> dict:
    from ..core.models import Fragment, Locator

    fragments = {f["id"]: f for f in package.get("fragments", [])}
    checks = []
    bad_loc = []
    for frag in fragments.values():
        try:
            loc = Locator.model_validate(frag["locator"])
            loc.validate_against(frag["raw"])
        except Exception as exc:  # validation result, never a crash
            bad_loc.append({"fragment_id": frag.get("id"), "error": str(exc)})
    checks.append({"gate": "provenance", "ok": not bad_loc, "bad": bad_loc,
                   "valid": len(fragments) - len(bad_loc), "total": len(fragments)})
    ids = set()
    for key in ("sources", "fragments", "evidences", "entities", "quantities",
                "frames", "relations", "conditions", "constraints", "formulas", "gaps"):
        ids.update(str(x.get("id")) for x in package.get(key, []))
    missing_refs = []
    for ev in package.get("evidences", []):
        if str(ev.get("fragment_id")) not in fragments:
            missing_refs.append({"evidence": ev.get("id"), "fragment_id": ev.get("fragment_id")})
    checks.append({"gate": "references", "ok": not missing_refs, "missing": missing_refs})
    arity_bad = [f.get("id") for f in package.get("frames", [])
                 if f.get("arity") != len(f.get("participants", []))]
    checks.append({"gate": "arity", "ok": not arity_bad, "bad": arity_bad})
    formula_bad = []
    for f in package.get("formulas", []):
        if f.get("filters", {}).get("passed") is False:
            formula_bad.append({"formula": f.get("id"), "reason": f.get("rejected_reason")})
    checks.append({"gate": "formula_filters", "ok": not formula_bad, "rejected": formula_bad})
    return {"ok": all(c["ok"] for c in checks), "checks": checks,
            "package": package.get("manifest", {})}

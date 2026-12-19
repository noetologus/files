"""The v25 command-line contract from TZ §3.4."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from ..core.errors import S2MError
from ..eval import gates
from . import report as reports
from . import store


def _print(value) -> None:
    if isinstance(value, str):
        print(value)
    else:
        print(json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2))


def _cmd_ingest(args) -> int:
    _print(store.ingest(args.project, args.paths))
    return 0


def _cmd_run(args) -> int:
    pkg = store.run(args.project, tier=args.tier, seed=args.seed, llm=args.llm == "on")
    model = pkg.models[0] if pkg.models else None
    _print({"project": args.project, "tier": pkg.tier, "sources": len(pkg.sources),
            "fragments": len(pkg.fragments), "quantities": len(pkg.quantities),
            "formulas": len(pkg.formulas), "gaps": len(pkg.gaps),
            "frontier": model.ladder.frontier if model else None,
            "index": model.ladder.index if model else None})
    return 0


def _cmd_verify(args) -> int:
    result = store.verify(store.load_package(args.project))
    _print(result)
    return 0 if result["ok"] else 1


def _cmd_gaps(args) -> int:
    pkg = store.load_package(args.project)
    _print({"project": args.project, "gaps": pkg.get("gaps", [])})
    return 0


def _cmd_report(args) -> int:
    pkg = store.load_package(args.project)
    if args.format == "json":
        text = reports.json_report(pkg)
    elif args.format == "html":
        text = reports.html_report(pkg)
    else:
        text = reports.markdown(pkg)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
        _print({"project": args.project, "format": args.format, "out": args.out})
    else:
        _print(text)
    return 0


def _cmd_gates(args) -> int:
    result = gates.run_all(fast=args.fast)
    for c in result["checks"]:
        status = c.get("status", "PASS" if c["ok"] else "FAIL")
        suffix = f" ({c['skip']})" if c.get("skip") else ""
        print(f"[{status}] {c['gate']}{suffix}")
    print(f"gates: {result['passed']} passed, {result['skipped']} skipped, {result['failed']} failed, {result['total']} total")
    return 0 if result["ok"] else 1


def _cmd_accept(args) -> int:
    result = gates.run_all(fast=True)
    golden = next((c for c in result["checks"] if c["id"] == "G-30"), {})
    detail = golden.get("detail") or {}
    card = {
        "product": "S2M-ATLAS v28",
        "structural_gates": "PASS" if result["ok"] else "FAIL",
        "passed": result["passed"], "total": result["total"],
        "golden_corpus": (f"MEASURED: {detail.get('documents', 0)} authored documents, "
                          f"{detail.get('strata', 0)} strata, run {detail.get('run_id', '-')}"),
        "human_gate": detail.get("human_verification", "N/A"),
        "production_ready": False,
        "reason": "structural engine verified; human verification is an owner-declared N/A",
    }
    _print(card)
    return 0 if result["ok"] else 1


def _cmd_lab(args) -> int:
    # A is not claimed: no LLM provider is configured.  B/C/D run the same
    # deterministic gate suite, so it is executed once and the result is shared;
    # running it three times only tripled the runtime.
    result = gates.run_all(fast=True)
    summary = {"gates_passed": result["passed"], "total": result["total"]}
    configs = {}
    for config in ("B", "C", "D"):
        configs[config] = {**summary,
                           "mode": "offline-local" if config == "B" else "offline-hybrid-simulated"}
    configs["A"] = {"status": "SKIP", "reason": "no LLM provider configured; TIER-A not claimed"}
    _print({"lab": configs, "requested": args.config})
    return 0


def _cmd_audit(args) -> int:
    result = gates.static_gates()
    _print({"audit": result, "ok": all(c["ok"] for c in result)})
    return 0 if all(c["ok"] for c in result) else 1


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="s2m", description="S2M-ATLAS v27")
    sub = p.add_subparsers(dest="command", required=True)

    ing = sub.add_parser("ingest")
    ing.add_argument("paths", nargs="+")
    ing.add_argument("--project", required=True)
    ing.set_defaults(func=_cmd_ingest)

    run = sub.add_parser("run")
    run.add_argument("--project", required=True)
    run.add_argument("--tier", choices=("A", "B", "C"), default="B")
    run.add_argument("--llm", choices=("on", "off"), default="off")
    run.add_argument("--seed", type=int, default=42)
    run.set_defaults(func=_cmd_run)

    ver = sub.add_parser("verify")
    ver.add_argument("--project", required=True)
    ver.set_defaults(func=_cmd_verify)

    gaps = sub.add_parser("gaps")
    gaps.add_argument("--project", required=True)
    gaps.set_defaults(func=_cmd_gaps)

    rep = sub.add_parser("report")
    rep.add_argument("--project", required=True)
    rep.add_argument("--format", choices=("md", "json", "html"), default="md")
    rep.add_argument("--out")
    rep.set_defaults(func=_cmd_report)

    gate = sub.add_parser("gates")
    gate.add_argument("--fast", action="store_true")
    gate.set_defaults(func=_cmd_gates)

    acc = sub.add_parser("accept")
    acc.set_defaults(func=_cmd_accept)

    lab = sub.add_parser("lab")
    lab.add_argument("--config", choices=("A", "B", "C", "D"), default="B")
    lab.set_defaults(func=_cmd_lab)

    aud = sub.add_parser("audit")
    aud.set_defaults(func=_cmd_audit)
    return p


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args))
    except S2MError as exc:
        print(json.dumps(exc.as_dict(), ensure_ascii=False), file=sys.stderr)
        return 1
    except FileNotFoundError as exc:
        print(json.dumps({"code": "E-UNREADABLE", "message": str(exc)}), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

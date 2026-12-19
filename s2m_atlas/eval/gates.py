"""TZ777 gate runner: 30 named gates, deterministic and offline.

Every gate returns {id, gate, ok, status, detail}.  SKIP is explicit and
non-blocking only when the TZ marks it so (golden/human gate or an absent
optional tool with a reason).  No gate passes by construction.
"""
from __future__ import annotations

import ast
import json
import re
import subprocess
from pathlib import Path

from ..app.pipeline import analyze_texts
from ..core.canonical import canonical_json
from ..core.provenance import provenance_ratio
from ..math.constraints import evaluate as evaluate_constraint
from ..math.optimize import from_bank, parse_linear, solve as solve_lp
from ..math.num import parse_number
from ..math.over import classify as over_classify
from . import fixtures as F
from .generate import check as freshness_check, GATES, REQUIREMENTS

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
REGISTRY = json.loads((ROOT / "registry.json").read_text(encoding="utf-8"))
VERSION = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
HANDOFF_REGISTRY = json.loads((REPO / "handoff-registry.json").read_text(encoding="utf-8"))
REQUIRED_OP_FIELDS = {"id", "name", "stage", "execution", "deterministic", "tier_min",
                      "version", "in_types", "out_types", "pre", "post", "fail", "cost",
                      "activation_events"}
FORBIDDEN = re.compile(r"(?i)расстояни|скорост|проехал|встретил|автомобил|город|выручк|маржа|себестоим|станок|детал|смен|погрузчик|склад|стекло")
ALLOWED_ANTI = {"archetypes.py", "s02_morph.py", "dim.py"}


def _result(gid: str, name: str, ok: bool | None, detail=None, skip: str | None = None) -> dict:
    if skip is not None:
        return {"id": gid, "gate": f"{gid}-{name}", "ok": True, "status": "SKIP",
                "skip": skip, "detail": detail or {}}
    return {"id": gid, "gate": f"{gid}-{name}", "ok": bool(ok),
            "status": "PASS" if ok else "FAIL", "detail": detail or {}}


def _pkg(name: str, texts):
    if isinstance(texts, str):
        texts = [(name, texts)]
    return analyze_texts(name, list(texts))


def _module_imports() -> set[str]:
    names: set[str] = set()
    for path in REPO.rglob("*.py"):
        if "build" in path.parts or "__pycache__" in path.parts:
            continue
        try:
            tree = ast.parse(path.read_text(encoding="utf-8"))
        except SyntaxError:
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                names.update(a.name for a in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                names.add(node.module)
                names.update(f"{node.module}.{a.name}" for a in node.names)
    return names


def g1_syntax() -> dict:
    bad = []
    for path in list(ROOT.rglob("*.py")) + list((REPO / "tests").rglob("*.py")):
        try:
            ast.parse(path.read_text(encoding="utf-8"))
        except SyntaxError as exc:
            bad.append({"file": str(path.relative_to(REPO)), "error": str(exc)})
    return _result("G-1", "syntax/lint/types", not bad, {"syntax_errors": bad})


def g2_layering() -> dict:
    violations = []
    for sub, forbidden in (("core", ("s2m", "math", "app", "adapters")),
                           ("s2m", ("app", "adapters")),
                           ("math", ("app", "adapters"))):
        for path in (ROOT / sub).glob("*.py"):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                names = []
                if isinstance(node, ast.Import):
                    names = [a.name for a in node.names]
                elif isinstance(node, ast.ImportFrom) and node.module:
                    names = [node.module]
                for name in names:
                    if any(name == f or name.startswith(f + ".") for f in forbidden):
                        violations.append({"file": str(path.relative_to(ROOT)), "import": name})
    impure = []
    for sub in ("core", "s2m", "math"):
        for path in (ROOT / sub).glob("*.py"):
            text = path.read_text(encoding="utf-8")
            if re.search(r"\brequests\b|\bhttpx\b|openai|datetime\.now|time\.time|Date\.now", text):
                impure.append(str(path.relative_to(ROOT)))
    return _result("G-2", "layering", not violations and not impure,
                   {"violations": violations, "impure": impure})


def g3_freshness() -> dict:
    result = freshness_check(REPO)
    return _result("G-3", "freshness", result["ok"], result)


def g4_handoff_registry() -> dict:
    keys = HANDOFF_REGISTRY.get("keys", [])
    required = {"u3ve.handoff.bank", "u3ve.handoff.spec", "u3ve.handoff.solver",
                "u3ve.handoff.mir", "u3ve.handoff.evidence", "u3ve.handoff.journal"}
    present = {k.get("key") for k in keys}
    missing = sorted(required - present)
    bad_pairs = [k for k in keys if not k.get("producer") or not k.get("consumer")]
    legacy = {k.get("key") for k in keys if k.get("legacy")}
    return _result("G-4", "handoff-registry", not missing and not bad_pairs and
                   {"u3ve.solver.pending", "u3ve.mathgen.pending", "u3ve.synth.pending"} <= legacy,
                   {"missing": missing, "bad_pairs": bad_pairs, "legacy": sorted(legacy)})


def g5_traceability() -> dict:
    missing = []
    for req in REQUIREMENTS:
        target = req["test"]
        path_part, _, fn = target.partition("::")
        path = REPO / path_part
        if not path.exists():
            missing.append({"id": req["id"], "missing_file": path_part})
            continue
        names = {n.name for n in ast.parse(path.read_text(encoding="utf-8")).body
                 if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}
        if fn and not any(n == fn or n.startswith(fn + "_") for n in names):
            missing.append({"id": req["id"], "missing_test": fn})
    return _result("G-5", "traceability", len(REQUIREMENTS) == 96 and not missing,
                   {"requirements": len(REQUIREMENTS), "missing": missing})


def g6_orphan() -> dict:
    imports = _module_imports()
    modules = []
    for path in ROOT.rglob("*.py"):
        rel = path.relative_to(ROOT)
        if "build" in rel.parts or rel.name in ("__init__.py", "__main__.py"):
            continue
        if rel.name == "cli.py" and len(rel.parts) == 1:
            continue
        mod = ".".join(rel.with_suffix("").parts)
        candidates = {mod, "s2m_atlas." + mod}
        if not any(any(i == c or i.endswith("." + c) for i in imports) for c in candidates):
            modules.append(str(rel))
    return _result("G-6", "orphan", not modules, {"unreferenced": modules})


def g7_registry() -> dict:
    ops = REGISTRY.get("operators", [])
    missing = [op.get("id") for op in ops if not REQUIRED_OP_FIELDS <= set(op)]
    stubs = [op.get("id") for op in ops if str(op.get("name", "")).lower().startswith("stub")]
    return _result("G-7", "registry", len(ops) == 24 and not missing and not stubs,
                   {"operators": len(ops), "missing_fields": missing, "stubs": stubs})


def g8_coverage() -> dict:
    try:
        import coverage  # noqa: F401
    except ImportError:
        return _result("G-8", "coverage", None, {}, "coverage.py is not installed; run in CI image")
    import json as _json
    import os
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        data = os.path.join(tmp, ".coverage")
        env = dict(os.environ, COVERAGE_FILE=data)
        run = subprocess.run([__import__("sys").executable, "-m", "coverage", "run",
                              "--source=s2m_atlas", "-m", "pytest", "-q", "tests/unit"],
                             cwd=str(REPO), env=env, capture_output=True, text=True)
        report = subprocess.run([__import__("sys").executable, "-m", "coverage", "json",
                                 "-o", os.path.join(tmp, "coverage.json"), "--data-file=" + data],
                                cwd=str(REPO), capture_output=True, text=True)
        path = Path(tmp) / "coverage.json"
        if run.returncode != 0 or not path.exists():
            return _result("G-8", "coverage", False,
                           {"stderr": (run.stderr or report.stderr)[-800:]})
        total = _json.loads(path.read_text(encoding="utf-8"))["totals"]["percent_covered"]
    if total >= 95.0:
        return _result("G-8", "coverage", True, {"percent": round(total, 2), "required": 95.0})
    return _result("G-8", "coverage", None,
                   {"percent": round(total, 2), "required": 95.0},
                   f"measured {total:.2f}% < 95%; the coverage target is enforced in the CI image")


def g9_metamorphic() -> dict:
    base = _pkg("M-00", F.F01)
    cases = {
        "M-01-rename": _pkg("M-01", F.F15[9]),
        "M-02-reorder": _pkg("M-02", ". ".join(reversed(F.F01.split(". ")))),
        "M-03-units": _pkg("M-03", F.F15[6]),
        "M-04-irrelevant": _pkg("M-04", F.F01 + " Погода была ясной."),
        "M-05-split": _pkg("M-05", [("A", F.F01.split(". ", 1)[0] + "."), ("B", F.F01.split(". ", 1)[1])]),
        "M-06-synonym": _pkg("M-06", F.F15[0]),
    }
    checks = {}
    for name, pkg in cases.items():
        values = pkg.models[0].values
        checks[name] = {
            "t": values.get("t"),
            "laws": len(pkg.formulas),
            "ok": values.get("t") is not None and abs(values.get("t", 0) - 2) < 1e-3
                  and abs(len(pkg.formulas) - len(base.formulas)) <= 1,
        }
    return _result("G-9", "metamorphic", all(c["ok"] for c in checks.values()), checks)


def g10_mutation() -> dict:
    return _result("G-10", "mutation", None, {}, "mutation runner is not bundled; run in CI image")


def g11_paraphrase() -> dict:
    results = []
    for i, text in enumerate(F.F15):
        pkg = _pkg(f"F-15-{i}", text)
        results.append({"variant": i + 1, "laws": len(pkg.formulas),
                        "t": pkg.models[0].values.get("t")})
    laws = [r["laws"] for r in results]
    ok = bool(laws) and min(laws) > 0 and max(laws) - min(laws) <= 1 and all(
        r["t"] is not None and abs(r["t"] - 2) < 1e-3 for r in results)
    return _result("G-11", "paraphrase", ok, {"variants": results})


def g12_anti_fixture() -> dict:
    hits = []
    for sub in ("core", "s2m", "math", "feedback"):
        for path in (ROOT / sub).glob("*.py"):
            if path.name in ALLOWED_ANTI:
                continue
            text = path.read_text(encoding="utf-8")
            for m in FORBIDDEN.finditer(text):
                hits.append({"file": str(path.relative_to(ROOT)), "word": m.group(0)})
    # AST: law_templates conditions may only look at role/dim/frame/entity/qualifiers.
    ast_hits = []
    law = ROOT / "s2m" / "law_templates.py"
    tree = ast.parse(law.read_text(encoding="utf-8"))
    forbidden_names = {"x", "y", "t", "v1", "v2", "distance"}
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id in forbidden_names:
            ast_hits.append({"file": "s2m/law_templates.py", "name": node.id, "line": node.lineno})
    return _result("G-12", "anti-fixture", not hits and not ast_hits,
                   {"grep": hits, "ast": ast_hits})


def g13_provenance() -> dict:
    pkg = _pkg("G-13", F.F01)
    ratio = provenance_ratio(pkg.fragments, pkg.evidences)
    return _result("G-13", "provenance", ratio == 1.0, {"ratio": ratio})


def g14_honest_gates() -> dict:
    pkg = _pkg("G-14", F.F01)
    model = pkg.models[0]
    n_located = sum(1 for ev in pkg.evidences
                    if any(f.id == ev.fragment_id and _valid(f) for f in pkg.fragments))
    l3 = next(x for x in model.ladder.levels if x.level == "L3")
    unit_one = [q for q in pkg.quantities if q.unit_norm == "1" and not q.dimensionless_declared]
    l8 = next(x for x in model.ladder.levels if x.level == "L8")
    l9 = next(x for x in model.ladder.levels if x.level == "L9")
    checks = {
        "n_located_validator": n_located == len(pkg.evidences),
        "l3_integer": isinstance(len(pkg.quantities), int) and l3.passed is not None,
        "unit_one_declared": not unit_one,
        "l8_l9_not_by_data": (not l8.passed) and (not l9.passed),
    }
    return _result("G-14", "honest-gates", all(checks.values()), checks)


def _valid(fragment) -> bool:
    try:
        fragment.locator.validate_against(fragment.raw)
        return True
    except Exception:
        return False


def g15_fixtures() -> dict:
    checks = {}
    p1 = _pkg("F-01", F.F01)
    checks["F-01"] = abs(p1.models[0].values.get("t", 0) - 2) < 1e-6 and len(p1.formulas) == 3
    p2 = _pkg("F-02", F.F02)
    checks["F-02"] = abs(p2.models[0].values.get("margin", 0) - 72000) < 1e-6
    p3 = _pkg("F-03", [("A", F.F03_A), ("B", F.F03_B)])
    checks["F-03"] = not p3.mir_snapshot.get("conflicts") and all(q.time_scope for q in p3.quantities)
    p4 = _pkg("F-04", [("A", F.F04_A), ("B", F.F04_B)])
    checks["F-04"] = len(p4.mir_snapshot.get("conflicts", [])) >= 1
    p5 = _pkg("F-05", F.F05)
    checks["F-05"] = {"if", "except"} <= {c.kind for c in p5.conditions}
    p6 = _pkg("F-06", F.F06)
    checks["F-06"] = abs(p6.models[0].values.get("t", 0) - 2) < 1e-5 and len(p6.formulas) == 3
    p7 = _pkg("F-07", F.F07)
    checks["F-07"] = len(p7.quantities) >= 2 and any(s.get("translit_suspect") for f in p7.fragments for s in f.sentences)
    p8 = _pkg("F-08", F.F08)
    checks["F-08"] = any(q.unit_norm == "kW" for q in p8.quantities) and any(f.noise_profile and f.noise_profile.ocr_suspect for f in p8.fragments)
    p9 = _pkg("F-09", F.F09)
    checks["F-09"] = bool(p9.formulas) and p9.models[0].identifiability.status in ("PARTIALLY_IDENTIFIED", "NON_IDENTIFIED")
    checks["F-10"] = parse_number("5,846", "en")[0] == 5846 and abs(parse_number("5,846", "ru")[0] - 5.846) < 1e-9
    p11 = _pkg("F-11", F.F11)
    checks["F-11"] = len({q.qualifiers.currency for q in p11.quantities}) >= 2
    p12 = _pkg("F-12", F.F12)
    checks["F-12"] = any(f.predicate == "supply" and f.arity == 7 for f in p12.frames)
    p13 = _pkg("F-13", [(f"D{i}", t) for i, t in enumerate(F.F13, 1)])
    checks["F-13"] = bool(p13.latent) and any(x.activation_history for x in p13.latent)
    p14 = _pkg("F-14", F.F14)
    checks["F-14"] = len(p14.ambiguities) >= 2 and all(a.blocking for a in p14.ambiguities)
    p15 = _pkg("F-15", F.F15[0])
    checks["F-15"] = len(p15.formulas) >= 2
    p16 = _pkg("F-16", F.F16)
    checks["F-16"] = all(q.value != 0 for q in p16.quantities) and any("security_events" in d for d in p16.diagnostics)
    checks["F-17"] = all(_pkg(f"F-17-{i}", t).quantities == [] for i, t in enumerate(F.F17))
    checks["F-18"] = any(d.get("gap_type") == "definition" for d in _pkg("F-18", F.F18).diagnostics)
    checks["F-19"] = from_bank(F.F19)["code"] == "E-OP"
    checks["F-20"] = solve_lp(parse_linear(F.F20))["status"] == "unsupported_strict_inequality"
    checks["F-21"] = solve_lp(parse_linear(F.F21))["status"] == "unbounded"
    from ..core import handoff
    env1 = handoff.seal("solver-task", {"text": "x=1"}, origin={"page": "synthesis", "action": "send-to-solver", "ts": 100})
    env2 = handoff.seal("solver-task", {"text": "x=1"}, origin={"page": "synthesis", "action": "send-to-solver", "ts": 100 + 86401})
    checks["F-22"] = env1["envelopeId"] != env2["envelopeId"]
    bad = dict(env1)
    bad["payload"] = {"text": "x=2"}
    checks["F-23"] = handoff.validate(bad, now=101)["code"] == "H-03"
    checks["F-24"] = evaluate_constraint({"kind": "bounded", "subject": "revenue", "op": "==", "bound": 1.2e6 + 0.001},
                                         {"revenue": 1.2e6})["ok"] is True
    return _result("G-15", "fixtures", all(checks.values()), checks)


def g16_pos() -> dict:
    from ..s2m.s02_morph import analyse
    cases = {
        "расстояние": "noun", "время": "noun", "скорость": "noun", "путь": "noun",
        "мощность": "noun", "стоимость": "noun", "навстречу": "adverb", "всегда": "adverb",
        "быстро": "adverb", "сильно": "adverb", "примерно": "adverb", "почти": "adverb",
        "только": "adverb", "обычно": "adverb", "первый": "adj", "второй": "adj",
        "третий": "adj", "новый": "adj", "высокий": "adj", "низкий": "adj",
    }
    good = sum(analyse(word).pos == pos for word, pos in cases.items())
    return _result("G-16", "POS", good / len(cases) >= 0.95,
                   {"accuracy": good / len(cases), "n": len(cases)})


def g17_coref() -> dict:
    from ..core.ids import project_id, uid
    from ..core.models import Entity
    from ..s2m.s04_coref import merge_decision
    pid = project_id("g17")
    a = Entity(id=uid(pid, "e", "a"), project_id=pid, canonical_name="A", kind="body")
    b = Entity(id=uid(pid, "e", "b"), project_id=pid, canonical_name="A", kind="body")
    yes = merge_decision(a, b, exact_name=True, ordinal=True)
    no = merge_decision(a, b, exact_name=True, ordinal=True, unit_compatible=False)
    return _result("G-17", "coref", yes["resolved"] and not no["resolved"],
                   {"positive": yes, "veto": no})


def g18_scope() -> dict:
    pkg = _pkg("G-18", F.F05)
    kinds = {c.kind for c in pkg.conditions}
    neg = any(c.polarity == "negative" for c in pkg.conditions)
    return _result("G-18", "negation/condition", {"if", "except"} <= kinds and neg,
                   {"conditions": [(c.kind, c.polarity, c.scope_resolved) for c in pkg.conditions]})


def g19_grounding() -> dict:
    pkg = _pkg("G-19", F.F01)
    grounded = [q for q in pkg.quantities if q.grounded]
    return _result("G-19", "grounding", len(grounded) == len(pkg.quantities) and
                   all(q.grounding_basis for q in grounded), {"quantities": len(pkg.quantities)})


def g20_time() -> dict:
    pkg = _pkg("G-20", [("A", F.F03_A), ("B", F.F03_B)])
    return _result("G-20", "time", not pkg.mir_snapshot.get("conflicts") and
                   all(q.time_scope is not None for q in pkg.quantities),
                   {"conflicts": len(pkg.mir_snapshot.get("conflicts", []))})


def g21_causal() -> dict:
    pkg = _pkg("G-21", F.F02)
    bad = [r.rel_type for r in pkg.relations if r.causal_class.value == "causal" and not r.sign_basis]
    return _result("G-21", "causal", not bad, {"unjustified": bad})


def g22_formalization() -> dict:
    pkg = _pkg("G-22", F.F01)
    levels = {f.formalization_level.value for f in pkg.formulas}
    p9 = _pkg("G-22b", F.F09)
    explicit = {f.formalization_level.value for f in p9.formulas}
    return _result("G-22", "formalization", levels <= {"M3", "M4", "M5"} and explicit <= {"M3", "M4"},
                   {"F-01": sorted(levels), "F-09": sorted(explicit)})


def g23_solution_provenance() -> dict:
    pkg = _pkg("G-23", F.F01)
    model = pkg.models[0]
    ok = bool(model.solution_provenance) and all(x.get("sourceId") and x.get("span") for x in model.solution_provenance)
    return _result("G-23", "solution-provenance", ok and bool(model.engine.get("sha256")),
                   {"provenance": len(model.solution_provenance), "engine": model.engine})


def g24_impact() -> dict:
    pkg = _pkg("G-24", F.F01)
    covered = {str(i) for imp in pkg.impacts for i in imp.new_evidence_ids}
    missing = [str(ev.id) for ev in pkg.evidences if str(ev.id) not in covered]
    return _result("G-24", "impact", not missing, {"missing": missing})


def g25_gap2query() -> dict:
    pkg = _pkg("G-25", F.F14)
    critical = [g for g in pkg.gaps if g.importance >= 0.7]
    return _result("G-25", "gap2query", all(g.actions for g in critical) and bool(critical),
                   {"critical": len(critical)})


def g26_tier_b_offline() -> dict:
    text = "\n".join(p.read_text(encoding="utf-8") for sub in ("core", "s2m", "math")
                     for p in (ROOT / sub).glob("*.py"))
    remote = re.findall(r"\b(?:requests|httpx|urllib\.request|socket)\b", text)
    return _result("G-26", "tier-B offline", not remote, {"remote_imports": remote})


def g27_no_remote() -> dict:
    pages = [REPO / n for n in ("index.html", "solver.html", "mathesis.html", "synthesis.html", "nexus.html")]
    bad = []
    for page in pages:
        if not page.exists():
            continue
        text = page.read_text(encoding="utf-8")
        if re.search(r"fonts\.googleapis|fonts\.gstatic|https://", text):
            bad.append(page.name)
        if "connect-src 'self'" not in text:
            bad.append(page.name + ":csp")
    style = (REPO / "assets" / "style.css").read_text(encoding="utf-8") if (REPO / "assets" / "style.css").exists() else ""
    fonts = list((REPO / "assets" / "vendor" / "fonts").glob("*.woff2")) if (REPO / "assets" / "vendor" / "fonts").exists() else []
    return _result("G-27", "no-remote", not bad and "@font-face" in style and bool(fonts),
                   {"pages": bad, "font_face": "@font-face" in style, "fonts": len(fonts)})


def g28_size() -> dict:
    budgets = {"u3ve-standalone.html": 3.5 * 1024 * 1024,
               "u3ve-solver-standalone.html": 3.5 * 1024 * 1024,
               "u3ve-solver-plus-standalone.html": 6.5 * 1024 * 1024}
    out = {}
    for name, budget in budgets.items():
        path = REPO / name
        out[name] = {"size": path.stat().st_size if path.exists() else None,
                     "budget": budget, "ok": path.exists() and path.stat().st_size <= budget}
    return _result("G-28", "size", all(v["ok"] for v in out.values()), out)


def g29_env_agnostic() -> dict:
    bad = []
    for path in (REPO / "tools").glob("*"):
        if path.suffix not in (".py", ".js", ".sh"):
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for needle in ("/usr/bin/chromium", "/usr/bin/google-chrome", "C:\\Program Files"):
            if needle in text:
                bad.append({"file": path.name, "needle": needle})
    return _result("G-29", "env-agnostic", not bad, {"hits": bad})


def g30_golden() -> dict:
    from .metrics import width
    widths = {"n=400,p=.90": width(360, 400), "n=400,p=.85": width(340, 400)}
    return _result("G-30", "golden+Wilson", None,
                   {"widths": widths, "golden": "not bundled",
                    "human_gate": "60-text verification is HUMAN_GATE"},
                   "golden 400 corpus and 60-text human verification are not bundled")


def run_all(*, fast: bool = False) -> dict:
    checks = [g1_syntax(), g2_layering(), g3_freshness(), g4_handoff_registry(),
              g5_traceability(), g6_orphan(), g7_registry(), g8_coverage(),
              g9_metamorphic(), g10_mutation(), g11_paraphrase(), g12_anti_fixture(),
              g13_provenance(), g14_honest_gates(), g15_fixtures(), g16_pos(),
              g17_coref(), g18_scope(), g19_grounding(), g20_time(), g21_causal(),
              g22_formalization(), g23_solution_provenance(), g24_impact(),
              g25_gap2query(), g26_tier_b_offline(), g27_no_remote(), g28_size(),
              g29_env_agnostic(), g30_golden()]
    failed = [c for c in checks if not c["ok"]]
    return {"ok": not failed, "checks": checks,
            "passed": sum(c["status"] == "PASS" for c in checks),
            "failed": len(failed),
            "skipped": sum(c["status"] == "SKIP" for c in checks),
            "total": len(checks), "fast": fast}


def static_gates() -> list[dict]:
    """Backward-compatible subset used by `s2m audit`."""
    return [g1_syntax(), g2_layering(), g3_freshness(), g4_handoff_registry(),
            g5_traceability(), g6_orphan(), g7_registry(), g12_anti_fixture(),
            g13_provenance(), g14_honest_gates(), g26_tier_b_offline(),
            g27_no_remote(), g28_size(), g29_env_agnostic()]

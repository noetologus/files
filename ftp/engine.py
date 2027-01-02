"""FTP/1.0 — deterministic side-B engine.

Pure functions: no I/O, no clocks, no network, no LLM.  The registry is passed
in as plain dictionaries.  Three-valued logic is Kleene logic:

    TRUE  = 1
    FALSE = 0
    UNKNOWN = None

A veto fires only on TRUE.  A missing atom is UNKNOWN, never FALSE.
"""
from __future__ import annotations

import ast
import json
import re
from pathlib import Path
from typing import Any

VERSION = "FTP/1.0"
TRUE = 1
FALSE = 0
UNKNOWN = None
TRI_NAME = {TRUE: "TRUE", FALSE: "FALSE", UNKNOWN: "UNKNOWN"}

SCALES = ["static", "ms", "s", "min", "min15", "h", "day", "week", "season", "year"]
SCALE_RANK = {s: i for i, s in enumerate(SCALES)}
OPERATORS = ["DECOMPOSE", "COMPOSE", "PROJECT", "AGGREGATE", "IDENTIFY", "ESTIMATE",
             "PREDICT", "OPTIMIZE", "CONTROL", "VERIFY", "SIMULATE", "INFER"]
ALLOWED_FUNCTIONS = {"has", "claim", "unit_mismatch", "topology_id_mismatch", "overlap", "not_in"}
SLOT_QUESTION = {
    "target": "Какой ряд является целью: нагрузка, PV или цена?",
}

ROOT = Path(__file__).resolve().parent.parent
REGISTRY_PATH = ROOT / "ftp" / "atlas.ftp-1.0.json"
FIXTURE_PATH = ROOT / "ftp" / "fixtures" / "atlas-demo.json"
OUT = ROOT / "out"


def load_registry(path: str | Path | None = None) -> dict[str, Any]:
    return json.loads(Path(path or REGISTRY_PATH).read_text(encoding="utf-8"))


def load_fixture(path: str | Path | None = None) -> dict[str, Any]:
    return json.loads(Path(path or FIXTURE_PATH).read_text(encoding="utf-8"))


def atom_index(registry: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out = {a["id"]: a for a in registry["atoms"]}
    out.update({a["id"]: a for a in registry.get("derived_atoms", [])})
    return out


def pattern_index(registry: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {p["id"]: p for p in registry["patterns"]}


def tri(value: Any) -> int | None:
    if value is None:
        return UNKNOWN
    if value is True or value == 1:
        return TRUE
    if value is False or value == 0:
        return FALSE
    return TRUE


def _and(values: list[int | None]) -> int | None:
    if FALSE in values:
        return FALSE
    if UNKNOWN in values:
        return UNKNOWN
    return TRUE


def _or(values: list[int | None]) -> int | None:
    if TRUE in values:
        return TRUE
    if UNKNOWN in values:
        return UNKNOWN
    return FALSE


def _not(value: int | None) -> int | None:
    if value is UNKNOWN:
        return UNKNOWN
    return FALSE if value == TRUE else TRUE


def normalize_expr(expr: str) -> str:
    """Translate the small DSL into a Python expression without using eval()."""
    s = expr.replace("&&", " and ").replace("||", " or ")
    s = re.sub(r"(?<![=!<>])!(?!=)", " not ", s)
    return s.strip()


def parse_expr(expr: str) -> ast.AST:
    return ast.parse(normalize_expr(expr), mode="eval").body


def expression_functions(node: ast.AST) -> set[str]:
    names: set[str] = set()
    for x in ast.walk(node):
        if isinstance(x, ast.Call) and isinstance(x.func, ast.Name):
            names.add(x.func.id)
    return names


def _unknown_if(value: Any) -> Any:
    return UNKNOWN if value is UNKNOWN else value


def _compare(left: Any, op: ast.cmpop, right: Any) -> int | None:
    left = _unknown_if(left)
    right = _unknown_if(right)
    if left is UNKNOWN or right is UNKNOWN:
        return UNKNOWN
    try:
        if isinstance(op, ast.Eq):
            return TRUE if left == right else FALSE
        if isinstance(op, ast.NotEq):
            return TRUE if left != right else FALSE
        if isinstance(op, ast.Lt):
            return TRUE if left < right else FALSE
        if isinstance(op, ast.LtE):
            return TRUE if left <= right else FALSE
        if isinstance(op, ast.Gt):
            return TRUE if left > right else FALSE
        if isinstance(op, ast.GtE):
            return TRUE if left >= right else FALSE
    except (TypeError, ValueError):
        return UNKNOWN
    return UNKNOWN


def _attribute(value: Any, attr: str) -> Any:
    value = _unknown_if(value)
    if value is UNKNOWN or value is None:
        return UNKNOWN
    if isinstance(value, dict):
        return value.get(attr, UNKNOWN)
    return getattr(value, attr, UNKNOWN)


class EvalContext:
    def __init__(self, instance: dict[str, Any], claims: dict[str, Any] | None = None,
                 variant: str | None = None) -> None:
        self.instance = instance
        self.atoms = instance.get("atoms", {}) or {}
        self.claims = claims if claims is not None else instance.get("claims", {}) or {}
        self.variant = variant if variant is not None else instance.get("variant")
        self.values = {**self.claims, **self.atoms}
        if self.variant is not None:
            self.values["variant"] = self.variant

    def has(self, atom: str | None = None) -> int | None:
        if not isinstance(atom, str) or atom not in self.atoms:
            return UNKNOWN
        v = self.atoms[atom]
        if v is False or v is None:
            return FALSE
        if isinstance(v, dict) and v.get("present") is False:
            return FALSE
        return TRUE

    def claim(self, pred: Any = None) -> int | None:
        if isinstance(pred, (int, bool)) or pred is None:
            return tri(pred)
        if isinstance(pred, str):
            if pred in self.claims:
                return tri(self.claims[pred])
            if pred in self.values:
                return tri(self.values[pred])
            return UNKNOWN
        return tri(pred)

    def unit_mismatch(self, a: Any = None, b: Any = None) -> int | None:
        if a is not None and b is not None:
            return TRUE if a != b else FALSE
        return tri(self.claims.get("unit_mismatch_thermal_injection"))

    def topology_id_mismatch(self, *_: Any) -> int | None:
        return tri(self.claims.get("topology_id_mismatch"))

    @staticmethod
    def overlap(a: Any, b: Any) -> int:
        if a is UNKNOWN or b is UNKNOWN or not isinstance(a, (list, set, tuple)) or not isinstance(b, (list, set, tuple)):
            return UNKNOWN
        return TRUE if set(a) & set(b) else FALSE

    @staticmethod
    def not_in(a: Any, b: Any) -> int | None:
        if a is UNKNOWN or b is UNKNOWN or not isinstance(b, (list, set, tuple)):
            return UNKNOWN
        return TRUE if a not in b else FALSE


def _eval(node: ast.AST, ctx: EvalContext) -> Any:
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        if node.id in ("True", "False", "None"):
            return node.id == "True"
        return ctx.values.get(node.id, UNKNOWN)
    if isinstance(node, ast.Attribute):
        return _attribute(_eval(node.value, ctx), node.attr)
    if isinstance(node, ast.BoolOp):
        vals = [_eval(x, ctx) for x in node.values]
        return _and(vals) if isinstance(node.op, ast.And) else _or(vals)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
        return _not(tri(_eval(node.operand, ctx)))
    if isinstance(node, ast.Compare):
        left = _eval(node.left, ctx)
        result = TRUE
        for op, comparator in zip(node.ops, node.comparators):
            right = _eval(comparator, ctx)
            result = _and([result, _compare(left, op, right)])
            left = right
        return result
    if isinstance(node, ast.Call):
        args = [_eval(a, ctx) for a in node.args]
        if not isinstance(node.func, ast.Name):
            return UNKNOWN
        name = node.func.id
        if name == "has":
            arg = node.args[0]
            return ctx.has(arg.id if isinstance(arg, ast.Name) else (args[0] if args else None))
        if name == "claim":
            arg = node.args[0]
            return ctx.claim(arg.id if isinstance(arg, ast.Name) else (args[0] if args else None))
        if name not in ALLOWED_FUNCTIONS:
            return UNKNOWN
        fn = getattr(ctx, name, None)
        if fn is None:
            return UNKNOWN
        return fn(*args)
    return UNKNOWN


def ev3(expr: str, instance: dict[str, Any], claims: dict[str, Any] | None = None,
        variant: str | None = None) -> int | None:
    return tri(_eval(parse_expr(expr), EvalContext(instance, claims, variant)))


def confirmed(instance: dict[str, Any], atom: str) -> bool:
    atoms = instance.get("atoms", {}) or {}
    if atom not in atoms:
        return False
    v = atoms[atom]
    return not (v is False or v is None or (isinstance(v, dict) and v.get("present") is False))


def resolve_requires(pattern: dict[str, Any], instance: dict[str, Any]) -> list[str]:
    bindings = instance.get("bind", {}) or {}
    out: list[str] = []
    for req in pattern.get("requires", []):
        if req.startswith("bind."):
            slot = req.split(".", 1)[1]
            value = bindings.get(slot)
            out.append(value if isinstance(value, str) and value else req)
        else:
            out.append(req)
    return out


def question_for(atom: str, atoms: dict[str, dict[str, Any]]) -> str:
    if atom in atoms:
        return atoms[atom].get("q") or atom
    if atom.startswith("bind."):
        return SLOT_QUESTION.get(atom.split(".", 1)[1], "Какой атом связать со слотом?")
    return atom


def mr(instance: dict[str, Any], pattern: dict[str, Any], missing: list[str] | None = None) -> int:
    node_mr = int(instance.get("node_mr", 0) or 0)
    core = resolve_requires(pattern, instance)
    any_core = any(confirmed(instance, a) for a in core)
    data = 2 if (not missing and all(confirmed(instance, a) for a in core)) else 1 if (any_core or instance.get("node_has_inp_out")) else 0
    return min(node_mr, data)


def align(instance: dict[str, Any], pattern: dict[str, Any], claims: dict[str, Any] | None = None,
          variant: str | None = None, _allow_forced: bool = True) -> dict[str, Any]:
    atoms = atom_index(load_registry())
    claims = claims if claims is not None else instance.get("claims", {}) or {}
    variant = variant if variant is not None else instance.get("variant")
    violated = []
    conditional = []
    for veto in pattern.get("vetoes", []):
        value = ev3(veto["when"], instance, claims, variant)
        if value == TRUE:
            violated.append({"id": veto["id"], "when": veto["when"], "alt": veto.get("alt", [])})
        elif value == UNKNOWN:
            conditional.append({"id": veto["id"], "when": veto["when"], "alt": veto.get("alt", [])})
    if violated:
        return {
            "instanceId": instance.get("id", ""), "patternId": pattern["id"],
            "status": "INCOMPATIBLE", "violated": violated, "conditional": conditional,
            "alternatives": sorted({a for v in violated for a in v.get("alt", [])}),
            "missing": [], "questions": [], "mr": mr(instance, pattern, ["blocked"]),
        }
    req = resolve_requires(pattern, instance)
    missing = [a for a in req if not confirmed(instance, a)]
    questions = [{
        "instance_id": instance.get("id", ""), "atom_id": a, "unit": atoms.get(a, {}).get("unit", "?"),
        "scale": atoms.get(a, {}).get("scale", "?"), "pattern_id": pattern["id"],
        "question": question_for(a, atoms), "blocking": True,
    } for a in missing]
    forced = []
    if _allow_forced and instance.get("emergence") and pattern["id"] != "FP.AGGREGATION.CORRELATED":
        agg = load_registry()["patterns"]
        agg_pattern = next(x for x in agg if x["id"] == "FP.AGGREGATION.CORRELATED")
        forced.append(align(instance, agg_pattern, claims, variant, _allow_forced=False))
    status = "UNDERDETERMINED" if (missing or conditional) else "MATCHED"
    return {
        "instanceId": instance.get("id", ""), "patternId": pattern["id"],
        "status": status, "violated": [], "conditional": conditional,
        "missing": missing, "questions": questions,
        "mr": mr(instance, pattern, missing),
        "ports": pattern.get("ports", []), "operators": pattern.get("operators", []),
        "forced": forced,
    }


def all_questions(verdict: dict[str, Any]) -> list[dict[str, Any]]:
    out = list(verdict.get("questions", []))
    for f in verdict.get("forced", []):
        out.extend(all_questions(f))
    return out


def all_conditional(verdict: dict[str, Any]) -> list[dict[str, Any]]:
    out = list(verdict.get("conditional", []))
    for f in verdict.get("forced", []):
        out.extend(all_conditional(f))
    return out


# ---------------------------------------------------------------- compose

def compose(p1: dict[str, Any], p2: dict[str, Any]) -> dict[str, Any]:
    edges = []
    conflicts = []
    adapters = []
    for a in p1.get("ports", []):
        if a.get("role") != "out":
            continue
        for b in p2.get("ports", []):
            if b.get("role") != "in" or a.get("name") != b.get("name"):
                continue
            if a.get("unit") != b.get("unit"):
                conflicts.append({"port": a.get("name"), "left": a.get("unit"), "right": b.get("unit"),
                                  "code": "UNIT-CONFLICT"})
                continue
            if a.get("scale") != b.get("scale"):
                coarse = SCALE_RANK.get(b.get("scale", "static"), 0) > SCALE_RANK.get(a.get("scale", "static"), 0)
                adapter = "AGGREGATE" if coarse else "PROJECT"
                adapters.append({"port": a.get("name"), "from": a.get("scale"), "to": b.get("scale"),
                                 "operator": adapter,
                                 "premise": "интерполяция объявлена и допустима" if not coarse else "агрегация объявлена"})
                continue
            edges.append({"from": p1["id"], "to": p2["id"], "port": a.get("name"),
                          "unit": a.get("unit"), "scale": a.get("scale")})
    if conflicts:
        status = "UNIT-CONFLICT"
    elif adapters:
        status = "SCALE-ADAPTER-REQUIRED"
    elif edges:
        status = "COMPOSED"
    else:
        status = "NO-COUPLING"
    return {"status": status, "edges": edges, "adapters": adapters,
            "conflicts": conflicts,
            "reason": "порты согласованы" if status == "COMPOSED" else
                      "конфликт единиц: композиция запрещена" if status == "UNIT-CONFLICT" else
                      "масштабы различаются: нужен явный адаптер" if status == "SCALE-ADAPTER-REQUIRED" else
                      "нет пары out→in с одним именем"}


def ports_graph(registry: dict[str, Any]) -> dict[str, Any]:
    nodes, edges = [], []
    for p in registry["patterns"]:
        nodes.append({"id": p["id"], "label": p["l"], "ports": p["ports"]})
    for p in registry["patterns"]:
        for other in p.get("composable_with", []):
            if p["id"] < other:
                edges.append({"source": p["id"], "target": other, "kind": "COMPOSABLE"})
    return {"schema": "u3ve.ftp-ports/1.0", "nodes": nodes, "edges": edges,
            "note": "composable_with — структурная совместимость; конкретная композиция проверяется compose()."}

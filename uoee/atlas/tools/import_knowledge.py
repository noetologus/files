#!/usr/bin/env python3
"""Перенос атласа знаний из базы INTEGRACT (index.2.html) в data/knowledge.json.

    python3 tools/import_knowledge.py [--base base/index.2.html] [--check]

Данные базы лежат одной строкой `const DATA = {...}` внутри единственного
<script>. Скрипт вынимает JSON, оставляет непустые поля, проверяет целостность
и пишет компактный контракт `u3ve.knowledge/1.0`.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "knowledge.json"
SCHEMA = "u3ve.knowledge/1.0"
NODE_FIELDS = ["i", "t", "l", "p", "c", "g", "a", "z", "m", "t2", "doc", "y", "hub", "qid", "nq", "qs"]
LINK_FIELDS = ["s", "t", "w", "k", "d"]


def extract(base: Path) -> dict:
    text = base.read_text(encoding="utf-8", errors="replace")
    start = text.find("const DATA = ")
    if start < 0:
        raise SystemExit("в базе нет `const DATA = `")
    brace = text.find("{", start)
    line_end = text.find("\n", brace)
    raw = text[brace:line_end].rstrip().rstrip(";")
    return json.loads(raw)


def compact(data: dict) -> dict:
    nodes = []
    for n in data["n"]:
        row = [n.get(f, "") for f in NODE_FIELDS]
        while row and row[-1] == "":
            row.pop()
        nodes.append(row)
    links = []
    for x in data["x"]:
        row = [x.get(f, "") for f in LINK_FIELDS]
        while row and row[-1] == "":
            row.pop()
        links.append(row)
    quiz = [
        {k: q[k] for k in ("id", "node_id", "kind", "q", "options", "answer", "explanation") if k in q}
        for q in data["q"]
    ]
    lex = [[t[0], t[1], t[2]] for t in data["lex"]]
    meta = data["meta"]
    return {
        "schema": SCHEMA,
        "meta": {
            "title": meta.get("title", ""),
            "generated": meta.get("generated", ""),
            "stats": meta.get("stats", {}),
            "tcode": meta.get("tcode", {}),
            "typ": meta.get("typ", {}),
            "facets": meta.get("facets", {}),
        },
        "nodeFields": NODE_FIELDS,
        "linkFields": LINK_FIELDS,
        "nodes": nodes,
        "links": links,
        "quiz": quiz,
        "lex": lex,
    }


def validate(payload: dict) -> list[str]:
    problems: list[str] = []
    idx = {row[0]: row for row in payload["nodes"]}
    if len(idx) != len(payload["nodes"]):
        problems.append(f"дубли id: {len(payload['nodes']) - len(idx)}")
    roots = 0
    for row in payload["nodes"]:
        row = row + [""] * (len(NODE_FIELDS) - len(row))
        nid, ntype, label, parent = row[0], row[1], row[2], row[3]
        if not nid or not ntype or not label:
            problems.append(f"узел без id/типа/метки: {row[:3]}")
            break
        if not parent:
            roots += 1
        elif parent not in idx:
            problems.append(f"родитель {parent} не найден у {nid}")
            break
    if roots != 1:
        problems.append(f"корней {roots}, ожидался 1")
    for row in payload["nodes"]:
        row = row + [""] * (len(NODE_FIELDS) - len(row))
        seen = set()
        cur = row
        while cur[3]:
            if cur[0] in seen:
                problems.append(f"цикл в родителях у {row[0]}")
                return problems
            seen.add(cur[0])
            cur = idx.get(cur[3])
            if cur is None:
                break
    for link in payload["links"]:
        if link[0] not in idx or link[1] not in idx:
            problems.append(f"связь ведёт в никуда: {link[:2]}")
            break
        if link[3] not in ("ref", "cross", "degen", "cooc"):
            problems.append(f"неизвестный тип связи {link[3]}")
            break
    for q in payload["quiz"]:
        if q.get("kind") == "choice" and q.get("answer") not in (q.get("options") or []):
            problems.append(f"ответ {q['id']} не среди вариантов")
            break
        if q.get("node_id") and q["node_id"] not in idx:
            problems.append(f"вопрос {q['id']} ссылается на {q['node_id']}")
            break
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=str(ROOT / "base" / "index.2.html"))
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    base = Path(args.base)
    if not base.is_file():
        raise SystemExit(f"нет базы: {base} — скачайте integract/index.2.html")
    payload = compact(extract(base))
    problems = validate(payload)
    if problems:
        print("данные не приняты:")
        for p in problems[:10]:
            print("  -", p)
        return 1
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    if args.check:
        current = OUT.read_text(encoding="utf-8") if OUT.is_file() else ""
        ok = current.strip() == body.strip()
        print(f"knowledge.json: {'совпадает' if ok else 'устарел'}")
        return 0 if ok else 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(body, encoding="utf-8")
    print(
        f"knowledge.json: {len(payload['nodes'])} узлов, {len(payload['links'])} связей, "
        f"{len(payload['quiz'])} вопросов, {len(payload['lex'])} терминов, "
        f"{OUT.stat().st_size / 1e6:.2f} МБ"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

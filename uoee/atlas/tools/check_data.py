#!/usr/bin/env python3
"""G1 — проверка данных Atlas 3.0: схемы, целостность, санитайз.

    python3 tools/check_data.py [--json ci/data.json]

Проверяет четыре контракта (library, knowledge, sources, registry) и то, что
импортёры дают тот же результат, что лежит в data/.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SCHEMAS = {
    "library.json": "uoee.library/2.0",
    "knowledge.json": "u3ve.knowledge/1.0",
    "sources.json": "u3ve.sources/1.0",
    "registry.json": "u3ve.registry/1.0",
}
UNSAFE = re.compile(r"<\s*(script|iframe|object|embed|svg|form)\b", re.I)
problems: list[str] = []
facts: dict = {}


def fail(message: str) -> None:
    problems.append(message)


def load(name: str) -> dict:
    path = DATA / name
    if not path.is_file():
        fail(f"нет data/{name}")
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        fail(f"{name}: битый JSON ({error})")
        return {}
    if payload.get("schema") != SCHEMAS[name]:
        fail(f"{name}: схема {payload.get('schema')} вместо {SCHEMAS[name]}")
    return payload


def check_library() -> None:
    payload = load("library.json")
    packs = payload.get("packs") or []
    terms = sum(len(pack.get("terms") or []) for pack in packs)
    facts["library"] = {"packs": len(packs), "terms": terms}
    if len(packs) < 20:
        fail(f"library: пакетов {len(packs)}")
    if terms < 9000:
        fail(f"library: терминов {terms}")
    for pack in packs:
        if not pack.get("id") or not pack.get("title"):
            fail(f"library: пакет без id/title: {pack.get('id')}")
            break
        for term in pack.get("terms") or []:
            if not term.get("i") or not term.get("k"):
                fail(f"library/{pack.get('id')}: термин без IRI/вида")
                return


def check_knowledge() -> None:
    payload = load("knowledge.json")
    nodes = payload.get("nodes") or []
    links = payload.get("links") or []
    quiz = payload.get("quiz") or []
    lex = payload.get("lex") or []
    facts["knowledge"] = {"nodes": len(nodes), "links": len(links), "quiz": len(quiz), "lex": len(lex)}
    if len(nodes) < 35782:
        fail(f"knowledge: узлов {len(nodes)}")
    ids = {row[0] for row in nodes}
    if len(ids) != len(nodes):
        fail("knowledge: дубли id")
    roots = [row for row in nodes if not row[3]]
    if len(roots) != 1:
        fail(f"knowledge: корней {len(roots)}")
    for row in nodes:
        if row[3] and row[3] not in ids:
            fail(f"knowledge: родитель {row[3]} не найден у {row[0]}")
            break
        if len(row) > 4 and row[4] and UNSAFE.search(row[4]):
            fail(f"knowledge: небезопасный HTML в {row[0]}")
            break
    kinds = {link[3] for link in links if len(link) > 3}
    if not kinds <= {"ref", "cross", "degen", "cooc"}:
        fail(f"knowledge: типы связей {sorted(kinds)}")
    for link in links:
        if link[0] not in ids or link[1] not in ids:
            fail(f"knowledge: связь в никуда {link[:2]}")
            break
    for item in quiz:
        if item.get("kind") == "choice" and item.get("answer") not in (item.get("options") or []):
            fail(f"knowledge: ответ {item.get('id')} вне вариантов")
            break
        if item.get("node_id") not in ids:
            fail(f"knowledge: вопрос {item.get('id')} ссылается на {item.get('node_id')}")
            break
    if len(quiz) < 2330:
        fail(f"knowledge: вопросов {len(quiz)}")


def check_sources() -> None:
    payload = load("sources.json")
    items = payload.get("sources") or []
    files = sum(len(item.get("files") or []) for item in items)
    formats = sorted({(file.get("fmt") or "").lower() for item in items for file in item.get("files") or []})
    facts["sources"] = {"sources": len(items), "files": files, "formats": len(formats)}
    if len(items) < 21:
        fail(f"sources: источников {len(items)}")
    if files < 34:
        fail(f"sources: файлов {files}")
    if len(formats) < 9:
        fail(f"sources: форматов {len(formats)}")
    for item in items:
        for file in item.get("files") or []:
            if not file.get("name") or not file.get("fmt"):
                fail(f"sources/{item.get('id')}: файл без имени/формата")
                return
            if not file.get("content") and (file.get("fmt") or "").lower() in {"turtle", "jsonld", "csv", "ntriples"}:
                fail(f"sources/{item.get('id')}/{file.get('name')}: пустой текстовый файл")
                return


def check_registry() -> None:
    payload = load("registry.json")
    items = payload.get("items") or []
    clauses = {item.get("clause") for item in items if item.get("clause")}
    facts["registry"] = {"items": len(items), "clauses": len(clauses)}
    if len(items) < 697:
        fail(f"registry: находок {len(items)}")
    for item in items:
        if not item.get("id") or not item.get("text"):
            fail(f"registry: находка без id/текста {item.get('id')}")
            break


def check_importers() -> None:
    if not (ROOT / "base").is_dir():
        facts["importers"] = "пропущено: нет base/ (в релизе исходники базы не поставляются)"
        return
    for tool in ("import_knowledge.py", "import_sources.py"):
        result = subprocess.run([sys.executable, str(ROOT / "tools" / tool), "--check"], capture_output=True, text=True)
        if result.returncode != 0:
            fail(f"{tool} --check: {result.stdout.strip() or result.stderr.strip()}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", default="")
    args = parser.parse_args()
    check_library()
    check_knowledge()
    check_sources()
    check_registry()
    check_importers()
    report = {"schema": "uoee.atlas.data/1.0", "ok": not problems, "facts": facts, "problems": problems}
    if args.json:
        Path(args.json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.json).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    if problems:
        print("данные не приняты:")
        for problem in problems[:12]:
            print("  -", problem)
        return 1
    print(
        "данные в порядке: "
        f"{facts['library']['packs']} пакетов / {facts['library']['terms']} терминов, "
        f"{facts['knowledge']['nodes']} узлов / {facts['knowledge']['links']} связей / {facts['knowledge']['quiz']} вопросов, "
        f"{facts['sources']['sources']} источников / {facts['sources']['files']} файлов / {facts['sources']['formats']} форматов, "
        f"{facts['registry']['items']} находок"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

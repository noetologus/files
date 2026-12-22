#!/usr/bin/env python3
"""asset-versions.py — привязать ?v= к содержимому файла, а не к номеру ревизии.

Зачем: nginx отдаёт JS с max-age=604800, а сборка держала ?v= вручную
(240/243/250). После правки solver-core.js ссылка осталась ?v=250, сервер отдал
правильные байты, браузер — старую копию из кэша, и исправление стало невидимым
(ровно этот случай — stand12 и деплой 20261222-004356). Здесь версия — это
первые 10 hex sha256 самого файла, поэтому «содержимое изменилось, а ?v= нет»
невозможно по построению.

Ссылки переписываются в двух местах:
  * HTML: src/href на assets/*.js|css;
  * JS/CSS: строковые литералы вида "assets/x.js?v=..." (new Worker,
    importScripts), путь резолвится относительно самого модуля.
Ссылки на страницы (*.html?v=...) не трогаются: HTML отдаётся no-cache, а
взаимные ссылки страниц дали бы цикл «хеш A зависит от хеша B».

Использование:
    python3 tools/asset-versions.py --check   # гейт: расхождение = fail
    python3 tools/asset-versions.py --write   # переписать версии
"""
from __future__ import annotations

import argparse
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOKEN_LEN = 10
MAX_PASSES = 12

# The ?v= is optional on purpose: a reference that never had one was invisible
# to this tool, so three releases in a row shipped changed assets behind an
# unversioned <script src>. Matching both shapes means "missing version" and
# "stale version" are the same defect, repaired the same way.
HTML_ATTR = re.compile(r'(?P<attr>\b(?:src|href))=(?P<q>["\'])(?P<path>[^"\'?#]*\.(?:js|css))(?:\?v=[0-9A-Za-z]*)?(?P=q)')
JS_LITERAL = re.compile(r'(?P<q>["\'])(?P<path>(?:\.{1,2}/|assets/)?[\w./@-]+\.(?:js|mjs|css))\?v=[0-9A-Za-z]*(?P=q)')
# The engine registry names its adapter with a version too, and a stale one
# there would be cached exactly like a stale <script src>.
JSON_REF = re.compile(r'(?P<q>")(?P<path>(?:\.{1,2}/|assets/)?[\w./@-]+\.(?:js|mjs|css|wasm))\?v=[0-9A-Za-z]*(?P=q)')
CSS_URL = re.compile(r'url\((?P<q>["\']?)(?P<path>[^"\'()]*\.(?:css|js))\?v=[0-9A-Za-z]*(?P=q)\)')
EXTERNAL = re.compile(r'^(?:[a-z][a-z0-9+.-]*:|//)')


def token(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:TOKEN_LEN]


def scanned_files(root: Path) -> list[Path]:
    pages = sorted(p for p in root.glob("*.html") if p.is_file())
    modules = sorted(
        p for p in (root / "assets").rglob("*")
        if p.is_file() and p.suffix in {".js", ".css", ".json"}
    )
    return pages + modules


def rewrite_text(path: Path, text: str, contents: dict[Path, bytes], root: Path, problems: list[str]) -> str:
    def resolve(ref: str) -> Path | None:
        if EXTERNAL.match(ref):
            return None
        target = (root / ref.lstrip("/")).resolve() if ref.startswith("assets/") else (path.parent / ref).resolve()
        if not target.is_file():
            # The HiGHS payload is optional and lives only in the solver-plus
            # archive; registry.json pins it in both, so absence here is a split
            # archive, not a broken reference. tools/solver-plus-e2e.py owns the
            # presence check for the archive that must carry it.
            wanted = target.relative_to(root).as_posix() if str(target).startswith(str(root)) else ref
            if not wanted.startswith("assets/engines/highs/"):
                problems.append(f"{path.relative_to(root)}: {ref} does not resolve")
            return None
        return target

    def versioned(match: re.Match[str]) -> str:
        ref = match.group("path")
        target = resolve(ref)
        if target is None:
            return match.group(0)
        data = contents.get(target)
        if data is None:
            data = target.read_bytes()
        new = token(data)
        if path.suffix == ".css":
            q = match.group("q")
            return f"url({q}{ref}?v={new}{q})"
        q = match.group("q")
        if "attr" in match.groupdict() and match.group("attr"):
            return f'{match.group("attr")}={q}{ref}?v={new}{q}'
        return f"{q}{ref}?v={new}{q}"

    pattern = (HTML_ATTR if path.suffix == ".html"
               else CSS_URL if path.suffix == ".css"
               else JSON_REF if path.suffix == ".json"
               else JS_LITERAL)
    return pattern.sub(versioned, text)


def expected(root: Path) -> tuple[dict[Path, bytes], list[str]]:
    files = scanned_files(root)
    contents = {p: p.read_bytes() for p in files}
    problems: list[str] = []
    for _ in range(MAX_PASSES):
        changed = False
        for path in files:
            text = contents[path].decode("utf-8")
            new = rewrite_text(path, text, contents, root, problems)
            if new != text:
                contents[path] = new.encode("utf-8")
                changed = True
        if not changed:
            return contents, problems
    raise SystemExit(f"asset-versions: ?v= does not converge in {MAX_PASSES} passes — a cycle in asset references")


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description="Content-hash ?v= versions for local assets")
    ap.add_argument("--write", action="store_true", help="rewrite the files in place")
    ap.add_argument("--check", action="store_true", help="fail when a ?v= does not match its file")
    ap.add_argument("--root", default=str(ROOT), help="tree to process (default: the repository)")
    args = ap.parse_args(argv)
    if not (args.write or args.check):
        ap.error("choose --check or --write")

    root = Path(args.root).resolve()
    want, problems = expected(root)
    stale = [p for p, data in want.items() if p.read_bytes() != data]
    problems = sorted(set(problems))

    if args.write:
        for p in stale:
            p.write_bytes(want[p])
        for line in problems:
            print(f"[WARN] {line}")
        print(f"ASSET VERSIONS WRITTEN · {len(stale)} file(s) updated, {len(problems)} unresolved ref(s)")
        return 0

    for line in problems:
        print(f"[FAIL] {line}")
    for p in stale:
        print(f"[FAIL] {p.relative_to(root)}: ?v= does not match the file content — run tools/asset-versions.py --write")
    if stale or problems:
        print(f"ASSET VERSION CHECK FAILED · {len(stale)} stale file(s), {len(problems)} unresolved ref(s)")
        return 1
    print(f"ASSET VERSION CHECK PASSED · {len(want)} files carry a content-hash ?v=")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

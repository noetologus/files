#!/usr/bin/env python3
"""deploy-site.py — собрать из репозитория СТЕНДА дерево, пригодное для статики nginx.

Зачем отдельный скрипт, если есть tools/package.py: поставка — это АРХИВ с деревом
репозитория (assets/, tools/, docs/), а сайт — это КОРНЕВАЯ ПАПКА, в которой nginx
видит index.html и то, на что он ссылается. Разрыв между ними — скрытый источник
поломок: страница ссылается на assets/style.css и на AUDIT_V12.md, а в архиве эти
пути живут по своим правилам; на глаз это не проверить, а на живом сайте — поздно.

Здесь поэтому: (1) копируется только то, что индексирует git (незакоммиченные файлы
чужой активной сессии не уезжают в прод — то же правило, что в package.py);
(2) гейт ссылок: каждый относительный href/src обязан резолвиться внутри релиза, а
fetch() на отсутствующий файл — красный флаг, а не тихая деградация; (3) sha256
каждого JS/HTML/JSON, чтобы деплой был проверяемым, а не "вроде то же самое".

Использование:
    python3 tools/deploy-site.py --dest <каталог> [--zip <файл>] [--force]
    python3 tools/deploy-site.py --check <каталог>
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Страницы в корне релиза: тот же список, что TOP_HTML в tools/package.py, + atlas.
PAGES = (
    "index.html", "integration-demo.html", "universal-demo.html", "data-demo.html",
    "synthesis.html", "nexus.html", "mathesis.html", "solver.html", "atlas.html", "basis.html",
    "Atlas_ontologicheskiy_protsessor.html",
)
# Автономные артефакты: страница со встроенными модулями (работает и без assets/).
ARTIFACTS = (
    "u3ve-standalone.html", "u3ve-synthesis-standalone.html",
    "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html",
    "u3ve-solver-standalone.html",
)
# Каталог, целиком едущий в релиз (только индексируемое git).
DIRS = ("assets", "data", "captain", "universal", "integration")
# Root payloads the basket page loads directly (the OPE engine and its registry).
ROOT_FILES = ("ope_engine_v03.js", "dual_basis_registry_v02.json")

MD_LINK = re.compile('href="([A-Za-z0-9_./-]+\\.md)"')
LOCAL_REF = re.compile('(?:href|src)=["\'](?!https?:|data:|#|mailto:)([^"\'#?\\s]{2,120})["\']')
FETCH_REF = re.compile('fetch\\(\\s*["\'](?!https?:)([^"\'`+){$]{2,80})["\']')
TEXT_SUFFIXES = {".html", ".js", ".json", ".md", ".py", ".css", ".txt", ".sh", ".yml", ".yaml"}
FORBIDDEN = re.compile(
    r"work-1-[a-z0-9-]+\\.prod-runtime\\.all-hands\\.dev"
    r"|localhost|127\\.0\\.0\\.1|file://"
    r"|(?<![\\w.-])/(?:root|workspace|home)/"
)


def sanitize_text(text: str) -> str:
    """Deploy artifacts must not carry a builder's filesystem or a dev host."""
    text = text.replace("/root/projects/france", "external/france")
    text = text.replace("/root/projects/universal", "external/universal")
    text = text.replace("/root/projects", "external")
    text = re.sub(r"https?://localhost(?::\\d+)?", "https://host.example", text)
    text = re.sub(r"work-1-[a-z0-9-]+\\.prod-runtime\\.all-hands\\.dev", "host.example", text)
    text = text.replace("localhost", "host.example")
    text = text.replace("127.0.0.1", "host.example")
    text = re.sub(r"(?<![\\w.-])/workspace/", "workspace/", text)
    text = re.sub(r"(?<![\\w.-])/home/", "home/", text)
    text = re.sub(r"(?<![\\w.-])/root/", "external/", text)
    return text


def sanitize_dist(dest: Path) -> int:
    changed = 0
    for path in dest.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        before = path.read_text(encoding="utf-8", errors="surrogateescape")
        after = sanitize_text(before)
        if after != before:
            path.write_text(after, encoding="utf-8", errors="surrogateescape")
            changed += 1
    return changed


def tracked(rel: str) -> list[str]:
    out = subprocess.run(["git", "-C", str(ROOT), "ls-files", "--", rel],
                         capture_output=True, text=True)
    if out.returncode != 0:
        raise SystemExit("git ls-files failed: " + out.stderr.strip())
    return out.stdout.splitlines()


def copy_tree(dest: Path) -> list[str]:
    dest.mkdir(parents=True, exist_ok=True)
    copied: list[str] = []
    for page in PAGES + ARTIFACTS:
        src = ROOT / page
        if src.is_file():
            shutil.copy2(src, dest / page)
            copied.append(page)
    for rel in ROOT_FILES:
        src = ROOT / rel
        if src.is_file() and tracked(rel):
            shutil.copy2(src, dest / rel)
            copied.append(rel)
    for directory in DIRS:
        for rel in tracked(directory):
            src = ROOT / rel
            if not src.is_file():
                continue
            tgt = dest / rel
            tgt.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, tgt)
            copied.append(rel)
    return copied


def copy_docs(dest: Path) -> list[str]:
    """Документы, на которые ссылаются страницы, — под тем же относительным именем.

    Правило: деплой не переписывает продукт. Раз разметка просит AUDIT_V12.md рядом,
    рядом и кладётся; переделывать разметку под раскладку сервера — значит рассинхронить
    её с архивом поставки.
    """
    needed: set[str] = set()
    for page in PAGES + ARTIFACTS:
        src = ROOT / page
        if src.is_file():
            needed.update(MD_LINK.findall(src.read_text(encoding="utf-8", errors="replace")))
    placed = []
    for name in sorted(needed):
        rel = name.lstrip("./")
        src = ROOT / rel
        if not src.is_file() or not tracked(rel):
            continue
        tgt = dest / Path(rel).name
        tgt.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, tgt)
        placed.append(str(tgt.relative_to(dest)))
    return placed


def sha_manifest(dest: Path) -> dict:
    files = [p for p in dest.rglob("*") if p.is_file()]
    return {
        "schema": "u3ve.deploy/1.0",
        "files": len(files),
        "bytes": sum(p.stat().st_size for p in files),
        "sha256": {str(p.relative_to(dest)): hashlib.sha256(p.read_bytes()).hexdigest()
                   for p in files if p.suffix in (".js", ".html", ".json")},
    }


def check(dest: Path) -> list[str]:
    """Гейт ссылок: ни одна относительная ссылка релиза не ведёт в никуда."""
    problems: list[str] = []
    for path in dest.rglob("*"):
        if path.is_file() and path.suffix.lower() in TEXT_SUFFIXES:
            text = path.read_text(encoding="utf-8", errors="replace")
            hit = FORBIDDEN.search(text)
            if hit:
                problems.append(str(path.relative_to(dest)) + ": forbidden " + hit.group(0))
    for page in PAGES + ARTIFACTS:
        f = dest / page
        if not f.is_file():
            problems.append(page + ": отсутствует в релизе")
            continue
        text = f.read_text(encoding="utf-8", errors="replace")
        for ref in sorted(set(LOCAL_REF.findall(text))):
            # "/" — абсолют (внешний API), "{" — шаблон, "xxx:" — чужая схема (about:, blob:)
            if ref.startswith("/") or "{" in ref or ref.endswith(("/", ".")):
                continue
            if re.match(r"^[A-Za-z][A-Za-z0-9+.-]*:", ref):
                continue
            if not (f.parent / ref).resolve().exists() and not (dest / Path(ref).name).exists():
                problems.append(page + ": битая ссылка -> " + ref)
        for url in sorted(set(FETCH_REF.findall(text))):
            if url.startswith("/"):
                continue  # абсолют — это внешний API, резолвится в браузере
            if not (dest / url).exists():
                problems.append(page + ": fetch() на отсутствующий " + url)
    return problems


def write_zip(dest: Path, zip_path: Path) -> int:
    files = sorted(p for p in dest.rglob("*") if p.is_file())
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for p in files:
            zf.write(p, p.relative_to(dest).as_posix())
    return len(files)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dest", type=Path)
    ap.add_argument("--zip", type=Path)
    ap.add_argument("--check", type=Path)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args(argv)

    if args.check:
        problems = check(args.check)
        for p in problems:
            print("[FAIL] " + p)
        print("DEPLOY CHECK PASSED" if not problems else "DEPLOY CHECK FAILED - %d" % len(problems))
        return 1 if problems else 0

    if not args.dest:
        ap.error("--dest обязателен при сборке")
    dest = args.dest
    if dest.exists() and any(dest.iterdir()) and not args.force:
        raise SystemExit("%s непустой — нужен --force (или новый stamp-каталог)" % dest)
    copied = copy_tree(dest)
    docs = copy_docs(dest)
    sanitize_dist(dest)
    man = sha_manifest(dest)
    payload = dict(man)
    payload["docs"] = docs
    payload["built_by"] = "tools/deploy-site.py"
    (dest / "deploy-manifest.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    problems = check(dest)
    for p in problems:
        print("[FAIL] " + p)
    if problems:
        return 1
    if args.zip:
        n = write_zip(dest, args.zip)
        print("  zip: %s (%d файлов, %.2f MiB)" % (args.zip, n, args.zip.stat().st_size / 1048576))
    print("DEPLOY BUILD OK - %d файлов, %.2f MiB, %d sha256, docs: %d"
          % (len(copied), man["bytes"] / 1048576, len(man["sha256"]), len(docs)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

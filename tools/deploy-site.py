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
    "synthesis.html", "nexus.html", "mathesis.html", "solver.html", "atlas.html",
    # the browser self-test for the LLM connector: the page a user opens when the
    # panel says nothing, so it must travel with the site and the archive
    "llm-selftest.html", "workbench.html", "problem.html", "irmi.html",
)# Автономные артефакты: страница со встроенными модулями (работает и без assets/).
ARTIFACTS = (
    "u3ve-standalone.html", "u3ve-synthesis-standalone.html",
    "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html",
    "u3ve-solver-standalone.html", "u3ve-solver-plus-standalone.html",
)
# Каталог, целиком едущий в релиз (только индексируемое git).
DIRS = ("assets", "data", "captain", "universal", "integration")

MD_LINK = re.compile('href="([A-Za-z0-9_./-]+\\.md)"')
LOCAL_REF = re.compile('(?:href|src)=["\'](?!https?:|data:|#|mailto:)([^"\'#?\\s]{2,120})["\']')
FETCH_REF = re.compile('fetch\\(\\s*["\'](?!https?:)([^"\'`+){$]{2,80})["\']')
TEXT_SUFFIXES = {".html", ".js", ".json", ".md", ".py", ".css", ".txt", ".sh", ".yml", ".yaml"}
FORBIDDEN = re.compile(
    r"work-1-[a-z0-9-]+\.prod-runtime\.all-hands\.dev"
    r"|file://"
    r"|(?<![\w.-])/(?:root|workspace|home)/"
)


def sanitize_text(text: str) -> str:
    """Deploy artifacts must not carry a builder's filesystem or a dev host.

    `localhost` and `127.0.0.1` are product values, not builder leaks: the
    connector presets point at a local Ollama/LM Studio, and the CSP has to
    allow those origins. Rewriting them to `host.example` is what made local
    models unreachable in the v29.7 deploy, so only the ephemeral runtime host
    and absolute builder paths are rewritten here.
    """
    text = text.replace("/root/projects/france", "external/france")
    text = text.replace("/root/projects/universal", "external/universal")
    text = text.replace("/root/projects", "external")
    text = re.sub(r"work-1-[a-z0-9-]+\.prod-runtime\.all-hands\.dev", "host.example", text)
    text = re.sub(r"(?<![\w.-])/workspace/", "workspace/", text)
    text = re.sub(r"(?<![\w.-])/home/", "home/", text)
    text = re.sub(r"(?<![\w.-])/root/", "external/", text)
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


def tracked(rel: str, src_root: Path = ROOT) -> list[str]:
    """Files under rel, from the git index when there is one.

    An unpacked delivery archive has no .git, and this tool has to build the
    same dist/ from it — otherwise the site is assembled by hand and drifts from
    the archive. The walk keeps the same relative-path shape.
    """
    src_root = Path(src_root)
    if src_root.resolve() != ROOT.resolve() or not (src_root / ".git").exists():
        base = src_root / rel
        if base.is_file():
            return [rel]
        if not base.is_dir():
            return []
        return sorted(str(p.relative_to(src_root)) for p in base.rglob("*") if p.is_file())
    out = subprocess.run(["git", "-C", str(src_root), "ls-files", "--", rel],
                         capture_output=True, text=True)
    if out.returncode != 0:
        raise SystemExit("git ls-files failed: " + out.stderr.strip())
    return out.stdout.splitlines()


def copy_tree(dest: Path, src_root: Path = ROOT) -> list[str]:
    src_root = Path(src_root)
    dest.mkdir(parents=True, exist_ok=True)
    copied: list[str] = []
    for page in PAGES + ARTIFACTS:
        src = src_root / page
        if src.is_file():
            shutil.copy2(src, dest / page)
            copied.append(page)
    for directory in DIRS:
        for rel in tracked(directory, src_root):
            src = src_root / rel
            if not src.is_file():
                continue
            tgt = dest / rel
            tgt.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, tgt)
            copied.append(rel)
    return copied


def copy_docs(dest: Path, src_root: Path = ROOT) -> list[str]:
    """Документы, на которые ссылаются страницы, — под тем же относительным именем.

    Правило: деплой не переписывает продукт. Раз разметка просит AUDIT_V12.md рядом,
    рядом и кладётся; переделывать разметку под раскладку сервера — значит рассинхронить
    её с архивом поставки.
    """
    src_root = Path(src_root)
    needed: set[str] = set()
    for page in PAGES + ARTIFACTS:
        src = src_root / page
        if src.is_file():
            needed.update(MD_LINK.findall(src.read_text(encoding="utf-8", errors="replace")))
    placed = []
    for name in sorted(needed):
        rel = name.lstrip("./")
        src = src_root / rel
        if not src.is_file() or not tracked(rel, src_root):
            continue
        tgt = dest / Path(rel).name
        tgt.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, tgt)
        placed.append(str(tgt.relative_to(dest)))
    return placed


def sha_manifest(dest: Path) -> dict:
    # Sorted: rglob order follows directory creation, so an unsorted dict gave
    # the same files a different JSON key order and therefore a different hash.
    files = sorted(p for p in dest.rglob("*") if p.is_file())
    return {
        "schema": "u3ve.deploy/1.1",
        # All paths below are relative to this root. The archive also carries a
        # copy of this file at its top level; without this field a reader can
        # mistake the copy for a manifest of the archive root and compare a
        # dist/ hash with the source page.
        "tree": "dist",
        "files": len(files),
        "bytes": sum(p.stat().st_size for p in files),
        "sha256": {str(p.relative_to(dest)): hashlib.sha256(p.read_bytes()).hexdigest()
                   for p in files if p.name != "deploy-manifest.json"},
    }


def rehash_versions(dest: Path) -> None:
    """sanitize_dist rewrites some served JS, so the bytes the server answers with
    are not the bytes the ?v= token was computed from. Re-hash the sanitised tree:
    the version must describe what actually ships, otherwise the browser caches a
    file under a hash it never had."""
    refreshed = subprocess.run([sys.executable, str(ROOT / "tools" / "asset-versions.py"),
                                "--write", "--root", str(dest)], capture_output=True, text=True)
    if refreshed.returncode != 0:
        sys.stdout.write(refreshed.stdout + refreshed.stderr)
        raise SystemExit("deploy-site: could not version the sanitised tree")


def assemble(dest: Path, src_root: Path = ROOT) -> None:
    """The one assembly path: copy, sanitise, version. deploy-fresh-check and
    package.py call this too, so a freshness claim and the build cannot describe
    different trees."""
    copy_tree(dest, src_root)
    copy_docs(dest, src_root)
    sanitize_dist(dest)
    rehash_versions(dest)


def check_manifest(dest: Path) -> list[str]:
    """deploy-manifest.json is the delivery proof, so a ghost entry is a defect.

    Two releases in a row shipped a manifest that listed files the tree did not
    contain: the manifest was computed from one set of files and the tree was
    assembled from another. Both directions are checked, because a missing entry
    is the same lie as a ghost one — the manifest then cannot prove delivery.
    """
    man_path = dest / "deploy-manifest.json"
    if not man_path.is_file():
        return []
    try:
        man = json.loads(man_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"deploy-manifest.json: unreadable ({exc.__class__.__name__})"]
    problems: list[str] = []
    listed = man.get("sha256") or {}
    on_disk = {str(p.relative_to(dest)): p for p in dest.rglob("*")
               if p.is_file() and p.name != "deploy-manifest.json"}
    for rel, want in sorted(listed.items()):
        path = dest / rel
        if not path.is_file():
            problems.append(f"deploy-manifest.json: lists {rel}, which is not in the tree")
            continue
        got = hashlib.sha256(path.read_bytes()).hexdigest()
        if got != want:
            problems.append(f"deploy-manifest.json: {rel} sha256 {want[:12]} but the file is {got[:12]}")
    # Every served file is hashed, including CSS and binary payloads. A manifest
    # that silently omits workbench.css cannot prove the page's stylesheet shipped.
    for rel in sorted(set(on_disk) - set(listed)):
        problems.append(f"deploy-manifest.json: does not list {rel}, which the tree serves")
    # sha_manifest runs before the manifest is written, so its count excludes
    # deploy-manifest.json itself — and so does on_disk.
    if isinstance(man.get("files"), int) and man["files"] != len(on_disk):
        problems.append(f"deploy-manifest.json: says {man['files']} files, the tree has {len(on_disk)}")
    if man.get("tree") not in (None, "dist"):
        problems.append(f"deploy-manifest.json: tree is {man.get('tree')!r}, expected 'dist'")
    return problems


def check(dest: Path, src_root: Path = ROOT) -> list[str]:
    """Гейт ссылок и гейт манифеста: ни одна ссылка не ведёт в никуда, и ни
    одна запись манифеста не обещает файл, которого нет."""
    src_root = Path(src_root)
    problems: list[str] = []
    problems.extend(check_manifest(dest))
    for path in dest.rglob("*"):
        if path.is_file() and path.suffix.lower() in TEXT_SUFFIXES:
            text = path.read_text(encoding="utf-8", errors="replace")
            hit = FORBIDDEN.search(text)
            if hit:
                # Emscripten's runtime tests filename.startsWith("file://"); this
                # is a scheme check, not a filesystem path in the delivery.
                if path.name == "u3ve-solver-plus-standalone.html" and hit.group(0) == "file://":
                    continue
                problems.append(str(path.relative_to(dest)) + ": forbidden " + hit.group(0))
    for page in PAGES + ARTIFACTS:
        # The base archive ships without the solver-plus artifact, so a page is
        # required only where the source tree has it. The repository has all of
        # them, and tools/package.py --check proves the artifacts are fresh.
        if not (src_root / page).is_file():
            continue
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


# A fixed stamp keeps the archive reproducible: two builds of one tree must
# produce one sha256, otherwise the published checksum means nothing.
ZIP_STAMP = (1980, 1, 1, 0, 0, 0)


def write_zip(dest: Path, zip_path: Path) -> int:
    files = sorted(p for p in dest.rglob("*") if p.is_file())
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for p in files:
            info = zipfile.ZipInfo(p.relative_to(dest).as_posix(), ZIP_STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o644 & 0xFFFF) << 16
            zf.writestr(info, p.read_bytes())
    return len(files)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dest", type=Path)
    ap.add_argument("--build", type=Path, help="alias for --dest (single-source build)")
    ap.add_argument("--source", type=Path, default=ROOT,
                    help="source tree (default: repository root); used by package.py on the staged archive")
    ap.add_argument("--zip", type=Path)
    ap.add_argument("--check", type=Path)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args(argv)
    src_root = args.source.resolve()

    if args.check:
        problems = check(args.check, src_root)
        for p in problems:
            print("[FAIL] " + p)
        print("DEPLOY CHECK PASSED" if not problems else "DEPLOY CHECK FAILED - %d" % len(problems))
        return 1 if problems else 0

    dest = args.dest or args.build
    if not dest:
        ap.error("--dest or --build is required")

    if dest.exists() and any(dest.iterdir()) and not args.force:
        raise SystemExit("%s непустой — нужен --force (или новый stamp-каталог)" % dest)
    if dest.exists() and args.force:
        # Rebuilding over a stale tree kept files the source no longer has, and
        # the old deploy-manifest.json was hashed into the new one, so the same
        # tree produced a different archive on every build.
        shutil.rmtree(dest)
    # A site whose JS changed but whose ?v= did not is served from the browser
    # cache for a week (stand12). Refuse to build such a tree.
    stale = subprocess.run([sys.executable, str(ROOT / "tools" / "asset-versions.py"),
                            "--check", "--root", str(src_root)],
                           capture_output=True, text=True)
    if stale.returncode != 0:
        sys.stdout.write(stale.stdout)
        print("DEPLOY BUILD FAILED - stale asset versions; run tools/asset-versions.py --write")
        return 1
    copied = copy_tree(dest, src_root)
    docs = copy_docs(dest, src_root)
    sanitize_dist(dest)
    rehash_versions(dest)
    man = sha_manifest(dest)
    payload = dict(man)
    payload["docs"] = docs
    payload["built_by"] = "tools/deploy-site.py"
    manifest_text = json.dumps(payload, ensure_ascii=False, indent=1)
    (dest / "deploy-manifest.json").write_text(manifest_text, encoding="utf-8")
    # The repository root carries the same proof for archive consumers. Keeping
    # two independently edited manifests is how the v30.0 audit found drift.
    if dest.resolve() == (ROOT / "dist").resolve():
        (ROOT / "deploy-manifest.json").write_text(manifest_text, encoding="utf-8")
    problems = check(dest)
    for p in problems:
        print("[FAIL] " + p)
    if problems:
        return 1
    if args.zip:
        n = write_zip(dest, args.zip)
        print("  zip: %s (%d файлов, %.2f MiB)" % (args.zip, n, args.zip.stat().st_size / 1048576))
    total = sum(1 for q in dest.rglob("*") if q.is_file())
    print("DEPLOY BUILD OK - %d файлов, %.2f MiB, %d sha256, docs: %d"
          % (total, man["bytes"] / 1048576, len(man["sha256"]), len(docs)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

#!/usr/bin/env python3
"""Shared machinery for the standalone builders and for tools/package.py.

Why this file exists: the three builders used to be near-identical copies, and
none of them verified that the artifact it wrote (or the artifact committed in
the tree) really contains every local script and stylesheet of its page. That
made packaging a silent blind zone: a new module under assets/ could simply
never reach a delivered standalone file, and nothing said so.

Everything here is dynamic: local references are discovered by parsing the page,
so a module joins the artifact the moment the page loads it, and the manifest /
coverage guard pick it up without anyone editing a list.
"""
from __future__ import annotations

import base64
import hashlib
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# JS modules in these directories must stay reachable from a shipped page.
# A new file dropped into one of them is picked up by the manifest and by the
# coverage guard automatically.
WATCH_DIRS = ("assets/ingest", "assets/synth", "assets/nexus", "assets/atlas", "assets/mathesis", "assets/solver")
# Loaded on demand by a test, never shipped as part of the stand.
WATCH_ALLOWLIST = {
    "assets/integration/energyholland3.js",  # fake host page injected by tools/e2e.py
}

SCRIPT_RE = re.compile(r'<script src="(assets/[^"]+)"></script>')
LOCAL_REF_RE = re.compile(r'(?:src|href)="(assets/[^"]+)')
CSS_LINK_TMPL = '<link rel="stylesheet" href="{rel}(?:\\?[^"]*)?"\\s*/>'
# Shipped pages whose local references define what reaches a deliverable.
# One stylesheet tuple per page. package.py and the four builders must read this table:
# the France Atlas project learned the hard way that a duplicated schema drifts by exactly
# one entry and then produces an artifact that passes its own --check but not the packager.
BASE_CSS = ("assets/style.css", "assets/themes.css", "assets/tabs.css")
PAGE_CSS = {
    "index.html": BASE_CSS,
    "mathesis.html": BASE_CSS + ("assets/mathesis/mathesis.css", "assets/scroll.css", "assets/vendor/katex/katex.min.css"),
    "synthesis.html": BASE_CSS + ("assets/synth/synth.css", "assets/scroll.css", "assets/vendor/katex/katex.min.css"),
    "nexus.html": BASE_CSS + ("assets/nexus/nexus.css", "assets/scroll.css", "assets/vendor/katex/katex.min.css"),
    "solver.html": BASE_CSS + ("assets/solver/solver.css", "assets/scroll.css"),
    "problem.html": BASE_CSS + ("assets/problem/problem.css",),
    "irmi.html": BASE_CSS + ("assets/problem/problem.css",),
}

PAGES = (
    "index.html", "synthesis.html", "nexus.html", "atlas.html",
    "data-demo.html", "universal-demo.html", "integration-demo.html", "mathesis.html", "solver.html",
    "workbench.html", "problem.html", "irmi.html",)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    return sha256_bytes(path.read_bytes())


def tracked_files(subdir: str, root: Path = ROOT) -> list[Path] | None:
    """Files under subdir that git INDEXES, or None when there is no git to ask.

    Why the index and not the directory listing: a builder that globs `assets/**/*.js` ships whatever
    happens to sit in the folder, including a half-written module belonging to another session working
    in the same checkout. That is not hypothetical — on 2026-12-15 three untracked files under
    assets/contracts/ entered both the manifest and the tar.gz while their author was still editing
    them, and nothing complained because they were syntactically valid JS.

    The git index is the only list that means "this is part of the product". Without a .git (a plain
    unpacked archive) the filesystem is all there is, so the caller falls back to globbing.
    """
    try:
        proc = subprocess.run(["git", "ls-files", "-z", "--", subdir],
                              cwd=str(root), capture_output=True, check=True)
    except Exception:
        return None
    return sorted(Path(n.decode()) for n in proc.stdout.split(b"\0") if n)


def module_files(root: Path = ROOT) -> list[Path]:
    """Shipped JS modules: tracked by git AND present on disk.

    Both filters matter. Tracked-but-missing means an incomplete checkout; on-disk-but-untracked means
    work in progress that no review has seen. The product is what is committed, so that is what ships.
    """
    tracked = tracked_files("assets", root)
    candidates = tracked if tracked is not None else sorted(
        p.relative_to(root) for p in root.glob("assets/**/*.js"))
    return [p for p in candidates if p.suffix == ".js" and (root / p).is_file()]


def untracked_files(subdir: str, root: Path = ROOT) -> list[str]:
    """On disk but not in the index: work in progress the delivery must not absorb."""
    try:
        proc = subprocess.run(["git", "ls-files", "-z", "--others", "--exclude-standard", "--", subdir],
                              cwd=str(root), capture_output=True, check=True)
    except Exception:
        return []
    return sorted(n.decode() for n in proc.stdout.split(b"\0") if n)


def local_refs(html: str) -> list[str]:
    """Every local asset a page references, in document order (?v=NNN stripped)."""
    return [re.split(r"[?#]", ref)[0] for ref in LOCAL_REF_RE.findall(html)]


def watched_modules(root: Path = ROOT) -> list[str]:
    """JS modules under the watched directories that must stay reachable."""
    out: list[str] = []
    for rel in WATCH_DIRS:
        for path in sorted((root / rel).glob("*.js")):
            posix = path.relative_to(root).as_posix()
            if posix not in WATCH_ALLOWLIST:
                out.append(posix)
    return out


def loaded_modules(root: Path = ROOT, pages: tuple[str, ...] = PAGES) -> set[str]:
    """assets/* paths loaded by any shipped page.

    Cross-page on purpose: nexus/ui.js belongs to nexus.html and synth/ui.js to
    synthesis.html, so "no page loads it" is the only real delivery bug.
    """
    loaded: set[str] = set()
    for name in pages:
        path = root / name
        if path.is_file():
            loaded.update(local_refs(path.read_text(encoding="utf-8")))
    return loaded


def orphan_modules(root: Path = ROOT) -> list[str]:
    """Watched modules no shipped page loads — invisible to every artifact."""
    loaded = loaded_modules(root)
    return [rel for rel in watched_modules(root) if rel not in loaded]


CSS_URL_RE = re.compile('url\\((["\']?)([^)"\']+?)\\1\\)')
EMBED_FONT_MIME = {".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf"}


def embed_css_urls(css: str, base: Path, lost: list[str]) -> str:
    """Rewrite relative url(…) inside a stylesheet into data URIs.

    A standalone artifact is a single file that gets dropped into someone else's site;
    a leftover url(fonts/KaTeX_Main.woff2) resolves against the *host* page and fails
    silently — no console error, just lost math typography. So fonts must be embedded.
    """
    def substitute(match: re.Match) -> str:
        quote, ref = match.group(1), match.group(2)
        if ref.startswith("data:") or ref.startswith("http") or ref.startswith("#"):
            return match.group(0)
        clean = re.split(r"[?#]", ref)[0]
        target = (base / clean).resolve()
        if not target.is_file():
            lost.append(f"{base.relative_to(ROOT)}: {ref}")
            return match.group(0)
        suffix = target.suffix.lower()
        mime = EMBED_FONT_MIME.get(suffix)
        if mime is None:
            lost.append(f"{base.relative_to(ROOT)}: unsupported url target {ref}")
            return match.group(0)
        encoded = base64.b64encode(target.read_bytes()).decode("ascii")
        return f'url(data:{mime};base64,{encoded})'

    return CSS_URL_RE.sub(substitute, css)



def compact_js(text: str) -> str:
    """Conservative comment/indent trim for a single-file artifact.

    Strings and regular expressions are left byte-for-byte; only whole-line
    comments, block comments and leading indentation are removed.
    """
    try:
        import rjsmin
        return rjsmin.jsmin(text)
    except Exception:
        pass
    lines = []
    in_block = False
    for line in text.splitlines():
        t = line.strip()
        if in_block:
            if "*/" in t:
                in_block = False
            continue
        if t.startswith("/*"):
            if "*/" not in t:
                in_block = True
            continue
        if not t or t.startswith("//"):
            continue
        lines.append(t)
    return "\n".join(lines)


def compact_css(text: str) -> str:
    text = re.sub(r"/\*[\s\S]*?\*/", "", text)
    try:
        import csscompressor
        return csscompressor.compress(text)
    except Exception:
        return "\n".join(line.strip() for line in text.splitlines() if line.strip())

def inline_css(html: str, rels: tuple[str, ...]) -> tuple[str, list[str]]:
    """Replace stylesheet links with their contents; report missing files."""
    lost: list[str] = []
    for rel in rels:
        path = ROOT / rel
        if not path.is_file():
            lost.append(rel)
            continue
        css = compact_css(embed_css_urls(path.read_text(encoding="utf-8"), path.parent, lost))
        pattern = CSS_LINK_TMPL.format(rel=re.escape(rel))
        html = re.sub(pattern, lambda _m, body=css: "<style>\n" + body + "\n</style>", html)
    return html, lost


def inline_scripts(html: str) -> tuple[str, list[str]]:
    """Replace local script tags with their contents; report missing files."""
    lost: list[str] = []

    def substitute(match: re.Match) -> str:
        src = match.group(1).split("?")[0]
        path = ROOT / src
        if not path.is_file():
            lost.append(src)
            return match.group(0)
        return "<script>\n" + compact_js(path.read_text(encoding="utf-8")) + "\n</script>"

    return SCRIPT_RE.sub(substitute, html), lost


def guards(page_html: str, artifact_html: str, lost: list[str]) -> list[str]:
    """Structural invariants of a built artifact; returns defect strings."""
    defects: list[str] = [f"local file not found while inlining: {name}" for name in lost]
    leftover = {ref for ref in LOCAL_REF_RE.findall(artifact_html) if not ref.endswith(".css")}
    if leftover:
        defects.append("artifact still references local files (not inlined): "
                       + ", ".join(sorted(leftover)[:5]))
    wanted = len(SCRIPT_RE.findall(page_html))
    got = artifact_html.count("<script>")
    if got < wanted:
        defects.append(f"artifact inlined {got} of {wanted} local scripts")
    return defects


ARTIFACT_BY_PAGE = {
    "index.html": "u3ve-standalone.html",
    "mathesis.html": "u3ve-mathesis-standalone.html",
    "synthesis.html": "u3ve-synthesis-standalone.html",
    "nexus.html": "u3ve-nexus-standalone.html",
    "solver.html": "u3ve-solver-standalone.html",
}


def standalone_links(html: str) -> str:
    """Point page links at the sibling artifact that ships in the same folder."""
    for page, artifact in ARTIFACT_BY_PAGE.items():
        html = html.replace(page, artifact)
    return html


def render(page_name: str, css: tuple[str, ...]) -> tuple[str, list[str]]:
    """Build a page's artifact in memory: (artifact_html, defect_strings)."""
    page = ROOT / page_name
    source_html = page.read_text(encoding="utf-8")
    html, lost = inline_css(source_html, css)
    html, js_lost = inline_scripts(html)
    html = standalone_links(html)
    return html, guards(source_html, html, lost + js_lost)


def build(page_name: str, out_name: str, css: tuple[str, ...], builder: str,
          check_only: bool = False, rewrite=None) -> int:
    """Inline one page into out_name.

    check_only compares the committed artifact against a fresh build instead of
    writing, so gates can catch a stale deliverable without mutating the tree.
    """
    page = ROOT / page_name
    artifact = ROOT / out_name
    if not page.is_file():
        print(f"[FAIL] {page_name}: page not found")
        return 1
    html, defects = render(page_name, css)
    if rewrite:
        html = rewrite(html)
    orphans = orphan_modules()
    if orphans:
        print("[WARN] not loaded by any shipped page, so it cannot reach an artifact: "
              + ", ".join(sorted(orphans)))
    if defects:
        for defect in defects:
            print(f"[FAIL] {defect}")
        return 1

    if check_only:
        if not artifact.is_file():
            print(f"[STALE] {out_name}: artifact missing — run: python3 {builder}")
            return 3
        committed = artifact.read_text(encoding="utf-8")
        if committed == html:
            print(f"[OK] {out_name} is fresh ({len(html.encode()) / 1024:.1f} KiB)")
            return 0
        lines_committed = committed.splitlines()
        lines_fresh = html.splitlines()
        pairs = zip(lines_committed, lines_fresh, strict=False)
        first = next((i for i, (a, b) in enumerate(pairs) if a != b),
                     min(len(lines_committed), len(lines_fresh)))
        print(f"[STALE] {out_name} differs from a fresh build "
              f"(committed {len(committed.encode())} B, fresh {len(html.encode())} B, "
              f"first differing line {first + 1})")
        print(f"        rebuild with: python3 {builder}")
        return 3

    artifact.write_text(html, encoding="utf-8")
    print(f"{artifact.name}  {artifact.stat().st_size / 1024:.1f} KiB")
    return 0

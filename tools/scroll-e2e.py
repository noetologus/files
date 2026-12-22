#!/usr/bin/env python3
"""Browser gate for SPEC-017: sections must be reachable, formulas must render.

The defect this locks out was reported by a human, not by any existing check: on
Mathesis/Synthesis/Nexus the page was clipped (wheel moved 0 -> 0), so everything below
the fold — Mathesis equation blocks, Nexus 06 · RESULT after a successful Solve — existed
in the DOM but could not be reached. A DOM-only assertion passes on such a page, which is
exactly why this gate measures geometry and real wheel events instead of innerHTML.

Runs against the local HTTP server (file:// would hide path problems) and also loads the
standalone artifacts, because those are what ships to the Holland/France atlas hosts.
"""
from __future__ import annotations

import contextlib
import functools
import http.server
import os
import socket
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# page → how to make it produce equations, and where those equations must be visible
TEX_RUNS = [
    {
        "page": "synthesis.html",
        "run": "#synth-parse",
        "host": "#synth-equations",
        "fill": ("#synth-text",
                 "x = 2\ny = 3\nz = x + y\nz = x * y"),
        "wait": 1200,
    },
    {
        "page": "mathesis.html",
        "run": "#mg-run",
        "tab": '[data-tab="equations"]',
        "host": "#mg-panel",
        "fill": ("#mg-text",
                 "A tank holds 500 kg of water at 20 degrees. A heater supplies 3 kW for 10 minutes. "
                 "Heat loss to the room is proportional to the temperature difference, coefficient 12 W/K. "
                 "Specific heat of water is 4186 J per kg per K. Find the final temperature."),
        "wait": 2600,
    },
    {
        "page": "nexus.html",
        "run": "#nexus-solve",
        "tab": '[data-tab="equations"]',
        "host": "#nexus-tab-content",
        "wait": 1800,
    },
]

STUDIOS = {
    "mathesis.html": {
        "scrollables": [".mg-pane"],
        "must_reach": [".mg-eq"],
    },
    "synthesis.html": {
        "scrollables": [".synth-panel"],
        "must_reach": ["#synth-equations table tr"],
    },
    "nexus.html": {
        "scrollables": [".nexus-left", ".nexus-center", ".nexus-right"],
        "must_reach": ["#nexus-result-panel"],
    },
}
ARTIFACTS = [
    "u3ve-mathesis-standalone.html",
    "u3ve-synthesis-standalone.html",
    "u3ve-nexus-standalone.html",
]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextlib.contextmanager
def serve(port: int):
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    class _Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
        daemon_threads = True
        allow_reuse_address = True

    with _Server(("127.0.0.1", port), handler) as httpd:
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{port}"
        finally:
            httpd.shutdown()


JS_PANES = """(sel) => [...document.querySelectorAll(sel)].map((e, i) => ({
  i, can: e.scrollHeight > e.clientHeight + 2, sh: e.scrollHeight, ch: e.clientHeight
}))"""

JS_CLIPPED = """() => {
  const bad = [];
  const se = document.scrollingElement;
  // A clipped page is only acceptable when every pane has its own path.
  const locked = getComputedStyle(document.body).overflowY === 'hidden';
  if (locked && se.scrollHeight > se.clientHeight + 8) {
    const scrollable = [...document.querySelectorAll('body *')]
      .filter(e => { const c = getComputedStyle(e); return /(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 2; });
    if (!scrollable.length) bad.push('body clipped with no scroll path anywhere');
  }
  return bad;
}"""

JS_UNREACHABLE = """() => {
  // Anything whose own box is taller than the viewport and which is clipped,
  // with no scrollable ancestor, cannot be read by a human.
  const bad = [];
  document.querySelectorAll('section, .card, .mg-pane, .synth-panel, .nexus-panel').forEach(e => {
    const c = getComputedStyle(e);
    let node = e, owner = null;
    while (node && node !== document.documentElement) {
      const cc = getComputedStyle(node);
      if (/(auto|scroll)/.test(cc.overflowY) && node.scrollHeight > node.clientHeight + 2) { owner = node; break; }
      node = node.parentElement;
    }
    const pageScrolls = document.scrollingElement.scrollHeight > document.scrollingElement.clientHeight + 8
      && getComputedStyle(document.body).overflowY !== 'hidden';
    if (!owner && !pageScrolls && e.scrollHeight > innerHeight) {
      bad.push((e.id || e.className.toString().slice(0, 24)) + ' ' + e.scrollHeight + 'px unreachable');
    }
  });
  return bad.slice(0, 4);
}"""


def check_panes(pg, cfg, label, fails):
    """Wheel over each overflowing pane; the pane or the page must move.

    Indices, not element handles: Playwright cannot pass a DOM node back into evaluate.
    """
    sel = ", ".join(cfg["scrollables"])
    panes = pg.evaluate(JS_PANES, sel)
    moved = 0
    for p in panes:
        if not p["can"]:
            continue
        box = pg.evaluate("""([s, k]) => {
            const e = document.querySelectorAll(s)[k];
            e.scrollIntoView({ block: 'center' });
            const r = e.getBoundingClientRect();
            // hover the pane body, not its sticky head
            return [Math.round(r.x + Math.min(220, r.width / 2)), Math.round(r.top + r.height * 0.55)];
        }""", [sel, p["i"]])
        before = pg.evaluate("([s, k]) => document.querySelectorAll(s)[k].scrollTop", [sel, p["i"]])
        pg.mouse.move(box[0], max(90, min(pg.evaluate("() => innerHeight") - 40, box[1] + 130)))
        pg.mouse.wheel(0, 600)
        pg.wait_for_timeout(220)
        after = pg.evaluate("([s, k]) => document.querySelectorAll(s)[k].scrollTop", [sel, p["i"]])
        if after > before:
            moved += 1
            continue
        # A sticky header or toolbar legitimately owns the wheel at the pane top;
        # only a total absence of movement anywhere counts as the defect.
        page = pg.evaluate("() => document.scrollingElement.scrollTop")
        inner = pg.evaluate("""([s, k]) => [...document.querySelectorAll(s)[k].querySelectorAll('*')]
            .filter(e => { const c = getComputedStyle(e); return /(auto|scroll)/.test(c.overflowY) && e.scrollTop > 0; })
            .map(e => e.scrollTop)""", [sel, p["i"]])
        owner = pg.evaluate("""([x, y]) => {
            let e = document.elementFromPoint(x, y);
            while (e) {
                const c = getComputedStyle(e);
                if (/(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 2) return 'pane:' + (e.className || '').toString().slice(0, 16);
                if (e.tagName === 'TEXTAREA') return 'textarea';
                e = e.parentElement;
            }
            return 'page';
        }""", [box[0], max(90, min(pg.evaluate("() => innerHeight") - 40, box[1] + 130))])
        if after <= before and page < 60 and not inner and owner == "page":
            fails.append(f"{label}: pane {p['sh']}/{p['ch']} overflowed, wheel owned by page, nothing moved")
    return moved, len([p for p in panes if p["can"]])


def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("SKIP playwright is not installed (use /root/projects/universal/.venv/bin/python)")
        return 0

    missing = [a for a in ARTIFACTS if not (ROOT / a).is_file()]
    if missing:
        print(f"SKIP artifacts not built yet: {', '.join(missing)}")
        return 0

    fails: list[str] = []
    port = free_port()
    with serve(port) as base, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception:
            browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"), args=["--no-sandbox"])
        for size in ({"width": 1440, "height": 900}, {"width": 1280, "height": 720}):
            for name, cfg in STUDIOS.items():
                for mode in ("columns", "stacked"):
                    pg = browser.new_page(viewport=size)
                    errors: list[str] = []
                    pg.on("pageerror", lambda e: errors.append(str(e)[:160]))
                    pg.goto(f"{base}/{name}", wait_until="load")
                    pg.wait_for_timeout(700)
                    pg.evaluate("(m) => localStorage.setItem('u3ve-scroll-mode', m)", mode)
                    pg.reload(wait_until="load")
                    pg.wait_for_timeout(800)
                    label = f"{name} {size['height']}p {mode}"
                    cls = pg.evaluate("() => document.body.className")
                    if name == "mathesis.html":
                        # mathesis.css already ships true columns and a locked viewport;
                        # scroll-mode.js deliberately leaves it alone (see its comment).
                        pass
                    elif ("u3ve-stacked" if mode == "stacked" else "u3ve-columns") not in cls:
                        fails.append(f"{label}: mode class not applied ({cls})")
                    moved, needed = check_panes(pg, cfg, label, fails)
                    # page-level wheel must always be able to reach the bottom blocks
                    pg.evaluate("() => document.scrollingElement.scrollTop = 0")
                    pg.mouse.move(size["width"] - 60, 200)
                    pg.mouse.wheel(0, 1500)
                    pg.wait_for_timeout(220)
                    page_y = pg.evaluate("() => document.scrollingElement.scrollTop")
                    unreachable = pg.evaluate(JS_UNREACHABLE)
                    clipped = pg.evaluate(JS_CLIPPED)
                    if unreachable:
                        fails.append(f"{label}: unreachable content: {unreachable}")
                    if clipped:
                        fails.append(f"{label}: {clipped}")
                    if mode == "stacked" and page_y < 100 and name != "mathesis.html":
                        fails.append(f"{label}: stacked mode page did not scroll ({page_y})")
                    if mode == "columns" and needed and not moved and page_y < 60:
                        fails.append(f"{label}: columns mode had {needed} overflowing panes, none scrolled")
                    if errors:
                        fails.append(f"{label}: JS errors {errors[:2]}")
                    print(f"  [{'ok' if not fails else 'chk'}] {label:34s} panes {moved}/{needed} page:{page_y} unreachable:{len(unreachable)}")
                    pg.close()
            # TeX must actually appear where equations are displayed. Reading the page cold
            # proves nothing (studios render on run), so the gate runs each studio first:
            # the user's complaint was literally "show the equations in LaTeX/KaTeX".
            for spec in TEX_RUNS:
                pg = browser.new_page(viewport={"width": 1440, "height": 900})
                errors = []
                pg.on("pageerror", lambda e: errors.append(str(e)[:160]))
                pg.goto(f"{base}/{spec['page']}", wait_until="load")
                pg.wait_for_timeout(700)
                if spec.get("fill"):
                    el = pg.query_selector(spec["fill"][0])
                    if el:
                        el.fill(spec["fill"][1])
                btn = pg.query_selector(spec["run"])
                if not btn:
                    fails.append(f"tex-run {spec['page']}: button {spec['run']} missing")
                    pg.close()
                    continue
                btn.click()
                pg.wait_for_timeout(spec.get("wait", 1600))
                if spec.get("tab"):
                    t = pg.query_selector(spec["tab"])
                    if not t:
                        fails.append(f"tex-run {spec['page']}: tab {spec['tab']} missing")
                    else:
                        t.click()
                        pg.wait_for_timeout(500)
                got = pg.evaluate("""(sel) => {
                    const host = document.querySelector(sel);
                    if (!host) return { missing: true };
                    const katex = host.querySelectorAll('.katex').length;
                    const raw = host.querySelectorAll('.tex-raw').length;
                    const img = host.querySelectorAll('img').length;   // never an image, always markup
                    return { katex, raw, img, html: host.innerHTML.length };
                }""", spec["host"])
                if got.get("missing"):
                    fails.append(f"tex-run {spec['page']}: host {spec['host']} missing")
                elif got["katex"] == 0:
                    fails.append(f"tex-run {spec['page']}: no KaTeX node in {spec['host']} after running ({got})")
                elif got["img"]:
                    fails.append(f"tex-run {spec['page']}: math rendered as <img> (needs network)")
                if errors:
                    fails.append(f"tex-run {spec['page']}: JS errors {errors[:2]}")
                print(f"  [tex] {spec['page']:16s} {got}")
                pg.close()

            # Model graph geometry (the truncated "Model gra…" report). Nodes must not
            # hide each other and everything must be reachable: either inside the canvas
            # viewport or within its own scroll range.
            pg = browser.new_page(viewport=size)
            pg.goto(f"{base}/nexus.html", wait_until="load")
            pg.wait_for_timeout(900)
            geo = pg.evaluate("""() => {
                const c = document.querySelector('#nexus-canvas');
                if (!c) return { missing: true };
                const cr = c.getBoundingClientRect();
                const nodes = [...document.querySelectorAll('#nexus-nodes .nexus-node')];
                const rects = nodes.map(n => n.getBoundingClientRect());
                let overlaps = 0;
                for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
                    const a = rects[i], b = rects[j];
                    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++;
                }
                const contentRight = Math.max(0, ...rects.map(r => r.right - cr.left + c.scrollLeft));
                const contentBottom = Math.max(0, ...rects.map(r => r.bottom - cr.top + c.scrollTop));
                return { nodes: nodes.length, overlaps,
                         reachableX: contentRight <= c.scrollWidth + 1,
                         reachableY: contentBottom <= c.scrollHeight + 1,
                         scrollable: c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1 };
            }""")
            if geo.get("missing"):
                fails.append(f"graph {size['height']}p: #nexus-canvas missing")
            elif geo["overlaps"]:
                fails.append(f"graph {size['height']}p: {geo['overlaps']} node overlaps")
            elif not (geo["reachableX"] and geo["reachableY"]):
                fails.append(f"graph {size['height']}p: nodes outside the canvas scroll range {geo}")
            print(f"  [graph] {size['height']}p nodes:{geo.get('nodes')} overlaps:{geo.get('overlaps')} reachable:{geo.get('reachableX') and geo.get('reachableY')} scrollable:{geo.get('scrollable')}")
            pg.close()

            # standalone artifacts: no clipped body, no dangling local refs
            for art in ARTIFACTS:
                pg = browser.new_page(viewport={"width": 1440, "height": 900})
                errors = []
                pg.on("pageerror", lambda e: errors.append(str(e)[:160]))
                pg.goto(f"{base}/{art}", wait_until="load")
                pg.wait_for_timeout(900)
                broken = pg.evaluate("""() => [...document.querySelectorAll('link[href],script[src]')]
                    .filter(e => (e.getAttribute('href')||e.getAttribute('src')||'').startsWith('assets/')).length""")
                failed_res = []
                pg.on("requestfailed", lambda r: failed_res.append(r.url[-40:]))
                has_tex = pg.evaluate("() => !!(window.U3VE && U3VE.Tex && U3VE.Tex.texFromExpr)")
                scroll_css = pg.evaluate("() => [...document.querySelectorAll('style')].some(s => s.textContent.includes('u3ve-stacked'))")
                fonts_ok = pg.evaluate("""() => {
                    const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('');
                    return { embedded: (css.match(/data:font\\/woff2/g) || []).length, dangling: /url\\(fonts\\//.test(css) };
                }""")
                if broken:
                    fails.append(f"{art}: {broken} un-inlined local refs")
                if not has_tex:
                    fails.append(f"{art}: U3VE.Tex missing")
                if not scroll_css:
                    fails.append(f"{art}: scroll contract missing")
                if fonts_ok["embedded"] < 20 or fonts_ok["dangling"]:
                    fails.append(f"{art}: fonts embedded={fonts_ok['embedded']} dangling={fonts_ok['dangling']}")
                if errors:
                    fails.append(f"{art}: JS errors {errors[:2]}")
                print(f"  [art] {art[:30]:30s} refs:{broken} tex:{has_tex} scroll:{scroll_css} fonts:{fonts_ok['embedded']}")
                pg.close()
        browser.close()

    if fails:
        print("SCROLL/TEX E2E FAILED")
        for f in fails[:12]:
            print("  ✗", f)
        return 1
    print("SCROLL/TEX E2E PASSED · studios × modes × viewports + standalone artifacts")
    return 0


if __name__ == "__main__":
    sys.exit(main())

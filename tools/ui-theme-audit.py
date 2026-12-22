#!/usr/bin/env python3
"""v9 theme, typography and contrast audit.

Checks all ten themes on the stand and Atlas, verifies persistence and URL
selection, catches functional text below 10px, and reports WCAG 2.2 contrast
warnings. Screenshots are written to ui-audit-v9/.
"""
from __future__ import annotations

import contextlib
import http.server
import json
import socket
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ui-audit-v9"
THEMES = ["midnight", "neon-cyan", "neon-magenta", "neon-emerald", "neon-solar", "graphite", "paper", "arctic", "sand", "lilac"]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class QuietServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


@contextlib.contextmanager
def server():
    port = free_port()
    handler = lambda *a, **k: QuietHandler(*a, directory=str(ROOT), **k)  # noqa: E731
    httpd = QuietServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield port
    finally:
        httpd.shutdown()
        httpd.server_close()


AUDIT_JS = r"""
() => {
  function parse(c) {
    c = (c || "").trim();
    if (!c || c === "transparent") return [0, 0, 0, 0];
    let m = c.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(",").map(v => parseFloat(v));
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    m = c.match(/^#([0-9a-f]{6})$/i);
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1];
    m = c.match(/^#([0-9a-f]{3})$/i);
    if (m) return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16), 1];
    return [0, 0, 0, 0];
  }
  function over(fg, bg) {
    const a = fg[3] + bg[3] * (1 - fg[3]);
    if (a <= 0) return [0, 0, 0, 0];
    return [(fg[0] * fg[3] + bg[0] * bg[3] * (1 - fg[3])) / a,
            (fg[1] * fg[3] + bg[1] * bg[3] * (1 - fg[3])) / a,
            (fg[2] * fg[3] + bg[2] * bg[3] * (1 - fg[3])) / a, a];
  }
  function lum(rgb) {
    const v = rgb.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function ratio(a, b) {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBg(el) {
    if (el.closest(".holo-caption")) {
      const cap = getComputedStyle(el.closest(".holo-caption"));
      const c = parse(cap.backgroundColor);
      if (c[3] > 0) return c;
      const gm = cap.backgroundImage.match(/rgba?\([^)]+\)/);
      if (gm) { const g = parse(gm[0]); if (g[3] > 0) return g; }
    }
    if (el.closest(".holo-readout")) {
      const ro = getComputedStyle(el.closest(".holo-readout"));
      const rc = parse(ro.backgroundColor);
      if (rc[3] > 0) return rc;
      const rg = ro.backgroundImage.match(/rgba?\([^)]+\)/);
      if (rg) { const g = parse(rg[0]); if (g[3] > 0) return g; }
    }
    if (el.closest(".stage-canvas-wrap")) {
      const deep = parse(getComputedStyle(document.documentElement).getPropertyValue("--stage-deep").trim());
      if (deep[3] > 0) return deep;
    }
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.push(n);
    chain.push(document.body);
    let bg = [0, 0, 0, 0];
    for (let i = chain.length - 1; i >= 0; i--) {
      const st = getComputedStyle(chain[i]);
      const c = parse(st.backgroundColor);
      if (c[3] > 0) bg = over(c, bg);
      const bi = st.backgroundImage;
      if (bi && bi !== "none") {
        const m = bi.match(/rgba?\([^)]+\)/);
        if (m) { const g = parse(m[0]); if (g[3] > 0) bg = over(g, bg); }
      }
    }
    return bg[3] ? bg : parse(getComputedStyle(document.body).backgroundColor);
  }
  const tiny = [];
  const contrast = [];
  const all = [...document.querySelectorAll("body *")];
  for (const el of all) {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (el.children.length) continue;
    const txt = (el.innerText || "").trim().replace(/\s+/g, " ");
    if (!txt || !/[A-Za-zА-Яа-яЁё0-9]/.test(txt)) continue;
    const fs = parseFloat(s.fontSize);
    if (fs < 10) tiny.push({ text: txt.slice(0, 42), size: fs, tag: el.tagName.toLowerCase(), cls: (el.className || "").toString().slice(0, 60) });
    if (txt.length < 2) continue;
    const fg = parse(s.color);
    if (fg[3] === 0) continue;
    const bg = effectiveBg(el);
    const cr = ratio(fg, bg);
    const large = fs >= 24 || (fs >= 18.66 && parseInt(s.fontWeight, 10) >= 700);
    const min = large ? 3 : 4.5;
    if (cr + 0.02 < min) contrast.push({ text: txt.slice(0, 42), size: fs, ratio: Math.round(cr * 100) / 100, min, cls: (el.className || "").toString().slice(0, 60) });
  }
  return {
    theme: document.documentElement.dataset.theme,
    mode: document.documentElement.dataset.themeMode,
    options: document.querySelector("#theme-select") ? document.querySelector("#theme-select").options.length : 0,
    bodyFont: getComputedStyle(document.body).fontSize,
    tiny, contrast,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
}
"""


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover
        print(f"SKIP ui-theme-audit: Playwright is not installed ({exc.__class__.__name__}).")
        return 0
    OUT.mkdir(exist_ok=True)
    failures: list[str] = []
    warnings: list[str] = []
    import os
    import shutil
    with server() as port, sync_playwright() as p:
        exe = os.environ.get("CHROMIUM_PATH") or shutil.which("chromium") or shutil.which("chromium-browser") or shutil.which("google-chrome")
        browser = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        for theme in THEMES:
            ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
            page = ctx.new_page()
            page.add_init_script(f"localStorage.setItem('u3ve.theme', '{theme}')")
            page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
            page.wait_for_timeout(700)
            result = page.evaluate(AUDIT_JS)
            page.screenshot(path=str(OUT / f"{theme}.png"))
            if result["theme"] != theme:
                failures.append(f"{theme}: boot theme is {result['theme']}")
            if result["options"] != len(THEMES):
                failures.append(f"{theme}: theme select has {result['options']} options")
            if result["overflow"] > 2:
                failures.append(f"{theme}: horizontal overflow {result['overflow']}px")
            if result["tiny"]:
                failures.append(f"{theme}: {len(result['tiny'])} functional text nodes below 10px; first={result['tiny'][0]}")
            if result["contrast"]:
                warnings.append(f"{theme}: {len(result['contrast'])} contrast warnings; first={result['contrast'][0]}")
            print(f"{theme:14} mode={result['mode']:5} body={result['bodyFont']} options={result['options']} tiny={len(result['tiny'])} contrast_warn={len(result['contrast'])}")
            ctx.close()

        # Persistence and URL selection.
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        page = ctx.new_page()
        page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
        page.select_option("#theme-select", "neon-cyan")
        page.wait_for_timeout(300)
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(400)
        if page.evaluate("() => document.documentElement.dataset.theme") != "neon-cyan":
            failures.append("theme did not persist across reload")
        page.goto(f"http://127.0.0.1:{port}/index.html?theme=paper", wait_until="networkidle")
        page.wait_for_timeout(400)
        if page.evaluate("() => document.documentElement.dataset.theme") != "paper":
            failures.append("?theme=paper did not apply")
        ctx.close()

        # Atlas must expose the same switcher and light-theme surfaces.
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        page = ctx.new_page()
        page.add_init_script("localStorage.setItem('u3ve.theme', 'paper')")
        page.goto(f"http://127.0.0.1:{port}/atlas.html", wait_until="networkidle")
        page.wait_for_timeout(700)
        result = page.evaluate(AUDIT_JS)
        page.screenshot(path=str(OUT / "atlas-paper.png"))
        if result["theme"] != "paper" or result["options"] != len(THEMES):
            failures.append(f"atlas: theme={result['theme']} options={result['options']}")
        if result["tiny"]:
            failures.append(f"atlas: {len(result['tiny'])} functional text nodes below 10px; first={result['tiny'][0]}")
        if result["contrast"]:
            warnings.append(f"atlas: {len(result['contrast'])} contrast warnings; first={result['contrast'][0]}")
        print(f"atlas-paper    mode={result['mode']:5} options={result['options']} tiny={len(result['tiny'])} contrast_warn={len(result['contrast'])}")
        ctx.close()

        # Demo hosts must expose the same switcher; universal must push the theme into the iframe.
        for demo, theme in (("integration-demo.html", "paper"), ("universal-demo.html", "neon-magenta")):
            ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
            page = ctx.new_page()
            page.add_init_script(f"localStorage.setItem('u3ve.theme', '{theme}')")
            page.goto(f"http://127.0.0.1:{port}/{demo}", wait_until="networkidle")
            page.wait_for_timeout(900)
            res = page.evaluate(AUDIT_JS)
            if res["theme"] != theme or res["options"] != len(THEMES):
                failures.append(f"{demo}: theme={res['theme']} options={res['options']}")
            if demo == "universal-demo.html":
                frame_theme = page.evaluate("() => { const f=document.querySelector('#u3ve iframe'); return f && f.contentDocument ? f.contentDocument.documentElement.dataset.theme : null; }")
                if frame_theme != theme:
                    failures.append(f"universal iframe theme is {frame_theme}, expected {theme}")
            print(f"{demo:20} theme={res['theme']:12} options={res['options']} tiny={len(res['tiny'])}")
            ctx.close()

        # The single-file build must carry the same theme system offline.
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        page = ctx.new_page()
        page.add_init_script("localStorage.setItem('u3ve.theme', 'neon-cyan')")
        page.goto(f"http://127.0.0.1:{port}/u3ve-standalone.html", wait_until="networkidle")
        page.wait_for_timeout(700)
        res = page.evaluate(AUDIT_JS)
        if res["theme"] != "neon-cyan" or res["options"] != len(THEMES):
            failures.append(f"standalone: theme={res['theme']} options={res['options']}")
        print(f"standalone           theme={res['theme']:12} options={res['options']} tiny={len(res['tiny'])}")
        ctx.close()
        browser.close()

    print(f"\nUI THEME AUDIT: {len(failures)} fail, {len(warnings)} warning(s)")
    for w in warnings[:20]:
        print("WARN", w)
    for f in failures:
        print("FAIL", f)
    if failures:
        return 1
    print("UI THEME AUDIT PASSED · 10 themes, persistence, URL selection, Atlas, type floor")
    return 0


if __name__ == "__main__":
    sys.exit(run())

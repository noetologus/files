#!/usr/bin/env python3
"""Theme contract across every shipped studio and standalone artifact.

A theme selector that exists on one page but silently fails on another is an
interface inconsistency a static HTML check cannot see. This gate loads each
page, changes the selector to Paper, verifies the root attribute and the CSS
variable, reloads to prove persistence, then restores Midnight.
"""
from __future__ import annotations

import contextlib
import functools
import http.server
import os
import socket
import socketserver
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = [
    "index.html", "atlas.html", "synthesis.html", "nexus.html",
    "mathesis.html", "solver.html", "problem.html", "irmi.html", "universal-demo.html",
    "integration-demo.html", "workbench.html",    "u3ve-standalone.html", "u3ve-synthesis-standalone.html",
    "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html",
    "u3ve-solver-standalone.html", "u3ve-solver-plus-standalone.html",
]
THEME = "paper"
BASE_THEME = "midnight"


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
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    with QuietServer(("127.0.0.1", port), handler) as httpd:
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{port}"
        finally:
            httpd.shutdown()
            httpd.server_close()


def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("SKIP playwright is not installed")
        return 0
    available = [p for p in PAGES if (ROOT / p).is_file()]
    missing = [p for p in PAGES if p not in available]
    if not available:
        print("SKIP no product pages found")
        return 0
    if missing:
        print("  note: not shipped in this archive: " + ", ".join(missing))

    failures: list[str] = []
    with server() as base, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception:
            browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"),
                                         args=["--no-sandbox"])
        for name in available:
            pg = browser.new_page(viewport={"width": 1440, "height": 900})
            errors: list[str] = []
            pg.on("pageerror", lambda e: errors.append(str(e)[:160]))
            pg.goto(f"{base}/{name}", wait_until="networkidle")
            pg.wait_for_timeout(250)
            selects = pg.locator("[data-theme-select]")
            if selects.count() == 0:
                failures.append(f"{name}: no [data-theme-select]")
                pg.close()
                continue
            options = selects.first.locator("option")
            values = [options.nth(i).get_attribute("value") for i in range(options.count())]
            if len(values) < 10 or THEME not in values or BASE_THEME not in values:
                failures.append(f"{name}: theme options incomplete ({len(values)}: {values[:4]}…)")
                pg.close()
                continue
            selects.first.select_option(THEME)
            pg.wait_for_timeout(180)
            state = pg.evaluate("""() => {
                const r = document.documentElement;
                return { theme: r.getAttribute('data-theme'),
                         mode: r.getAttribute('data-theme-mode'),
                         bg: getComputedStyle(r).getPropertyValue('--bg').trim(),
                         stored: localStorage.getItem('u3ve.theme') || '' };
            }""")
            if state["theme"] != THEME:
                failures.append(f"{name}: selected {THEME} but root is {state['theme']}")
            if state["mode"] != "light":
                failures.append(f"{name}: {THEME} should set data-theme-mode=light (got {state['mode']!r})")
            if not state["bg"]:
                failures.append(f"{name}: --bg is empty after theme switch")
            if state["stored"] != THEME:
                failures.append(f"{name}: theme not persisted (stored={state['stored']!r})")
            pg.reload(wait_until="networkidle")
            pg.wait_for_timeout(180)
            after = pg.evaluate("() => document.documentElement.getAttribute('data-theme')")
            if after != THEME:
                failures.append(f"{name}: theme did not survive reload ({after})")
            selects = pg.locator("[data-theme-select]")
            if selects.count():
                selects.first.select_option(BASE_THEME)
                pg.wait_for_timeout(100)
            if errors:
                failures.append(f"{name}: JS errors {errors[:2]}")
            print(f"  [{'ok' if not any(f.startswith(name + ':') for f in failures) else 'chk'}] {name}")
            pg.close()
        browser.close()

    if failures:
        print("THEME CONSISTENCY FAILED")
        for f in failures[:16]:
            print("  ✗", f)
        return 1
    print(f"THEME CONSISTENCY PASSED · {len(available)} pages, selector + CSS variable + persistence")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

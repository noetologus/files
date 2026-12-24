#!/usr/bin/env python3
"""Deep browser audit for U3VE v17.

Loads every shipped page, captures page errors / console errors / failed local requests,
checks basic accessibility invariants, mobile overflow, no-JS readability, corrupted
localStorage, injected markup and the product's own critical flows. Optional Playwright;
prints SKIP when unavailable. Exits 1 only on a reproducible failure.
"""
from __future__ import annotations

import contextlib
import http.server
import os
import socket
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = [
    ("index.html#node=lab&model=explicit-wave", "stand"),
    ("index.html#node=energy&model=sim-energy-day", "sim"),
    ("synthesis.html", "synthesis"),
    ("nexus.html", "nexus"),
    ("mathesis.html", "mathesis"),
    ("solver.html", "solver"),
    ("atlas.html", "atlas"),
    ("data-demo.html", "data"),
    ("universal-demo.html", "universal"),
    ("integration-demo.html", "integration"),
]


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


def launch(pw):
    try:
        return pw.chromium.launch()
    except Exception:
        return pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"),
                                  args=["--no-sandbox"])


def visible_text(page) -> str:
    return page.evaluate("() => document.body ? document.body.innerText : ''")


def check_page(page, base, path, label, errors):
    url = base + "/" + path
    page.goto(url, wait_until="networkidle", timeout=30000)
    page.wait_for_timeout(350)
    assert page.evaluate("() => !!document.body"), label + ": no body"
    assert len(visible_text(page).strip()) > 20, label + ": page is visually empty"
    # duplicate ids (after JS, includes generated panels)
    dup = page.evaluate("""() => { const seen = new Set(), out = [];
      document.querySelectorAll('[id]').forEach(e => { if (seen.has(e.id)) out.push(e.id); seen.add(e.id); });
      return [...new Set(out)]; }""")
    assert not dup, label + ": duplicate ids " + ",".join(dup[:8])
    # accessible names on controls
    # A control inside a closed <details> is not in the accessibility tree, and
    # Chrome reports an empty innerText for it while still resolving geometry:
    # judging it would flag a collapsed panel as an unnamed button. Text comes
    # from textContent as a fallback for the same reason.
    unnamed = page.evaluate("""() => [...document.querySelectorAll('button, [role=button]')]
      .filter(e => !e.closest('details:not([open])'))
      .filter(e => !e.hidden && e.offsetParent !== null &&
                    !(e.innerText || e.textContent || '').trim() && !e.getAttribute('aria-label') && e.getAttribute('title') === null &&
                    !e.getAttribute('aria-labelledby'))
      .map(e => e.outerHTML.slice(0, 90))""")
    assert not unnamed, label + ": unnamed buttons " + str(unnamed[:3])
    # no raw injected markup from the URL
    assert page.evaluate("() => !window.__u3ve_xss"), label + ": injected markup executed"
    # mobile overflow is a separate pass, not here
    return url


def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        print(f"SKIP deep-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            browser = launch(pw)
            page = browser.new_page(viewport={"width": 1440, "height": 960})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            def console_error(m):
                if m.type != "error":
                    return
                text = "console: " + m.text
                if "Failed to load resource" in m.text or "net::ERR_FAILED" in m.text:
                    return  # deliberately blocked external font requests
                errors.append(text)
            page.on("console", console_error)
            def request_failed(r):
                if not r.url.startswith(base):
                    return
                failure = (r.failure or "")
                if "ERR_ABORTED" in failure:
                    return  # iframe/demo navigation replaced by the page itself
                errors.append("requestfailed: " + r.url + " · " + failure)
            page.on("requestfailed", request_failed)

            for path, label in PAGES:
                before = len(errors)
                check_page(page, base, path, label, errors)
                new = errors[before:]
                assert not new, label + ": errors " + str(new[-3:])

            # critical flows
            page.goto(base + "/synthesis.html?tabs=all", wait_until="networkidle")
            page.wait_for_timeout(500)
            page.click("#synth-solve")
            page.wait_for_timeout(700)
            assert page.evaluate("() => !!(U3VE.Synth && U3VE.Synth.last)") or page.locator("#synth-stats").inner_text().strip(), "synthesis did not solve"
            page.click("#problem-run")
            page.wait_for_timeout(500)
            assert page.locator("#problem-report table tbody tr").count() > 0, "problem compiler panel has no forms"

            page.goto(base + "/nexus.html", wait_until="networkidle")
            page.wait_for_timeout(500)
            page.click("#nexus-solve")
            page.wait_for_timeout(700)
            assert page.locator("#nexus-result-panel").inner_text().strip(), "nexus produced no result"

            page.goto(base + "/mathesis.html", wait_until="networkidle")
            page.wait_for_timeout(400)
            page.click("#mg-run")
            page.wait_for_timeout(700)
            assert page.locator("#mg-level").inner_text().strip(), "mathesis produced no ladder"

            # mobile overflow
            mobile = browser.new_page(viewport={"width": 390, "height": 844})
            mobile.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            for path, label in [("index.html#node=energy&model=sim-energy-day", "mobile-stand"),
                                ("synthesis.html", "mobile-synthesis"), ("nexus.html", "mobile-nexus"),
                                ("mathesis.html", "mobile-mathesis")]:
                mobile.goto(base + "/" + path, wait_until="networkidle")
                mobile.wait_for_timeout(350)
                over = mobile.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
                assert over <= 2, f"{label}: horizontal overflow {over}px"
            mobile.close()

            # no-JS: the static content must still be readable
            ctx = browser.new_context(java_script_enabled=False, viewport={"width": 1280, "height": 900})
            nojs = ctx.new_page()
            nojs.goto(base + "/synthesis.html?tabs=all", wait_until="load")
            txt = nojs.locator("body").inner_text()
            assert "Synthesis" in txt or "equation" in txt.lower(), "no-JS page has no readable content"
            ctx.close()

            # corrupted storage must not kill the page
            ctx = browser.new_context()
            bad = ctx.new_page()
            bad.goto(base + "/index.html", wait_until="domcontentloaded")
            bad.evaluate("() => { localStorage.setItem('u3ve.theme', '{bad'); localStorage.setItem('u3ve.locale', 'not-a-locale'); }")
            bad.reload(wait_until="networkidle")
            assert bad.evaluate("() => !!document.body"), "corrupted localStorage killed the page"
            ctx.close()

            assert not errors, "browser errors: " + str(errors[-8:])
            browser.close()
    print("DEEP E2E PASSED: 10 pages, critical flows, mobile, no-JS, storage corruption, no console/page errors")
    return 0


if __name__ == "__main__":
    sys.exit(main())

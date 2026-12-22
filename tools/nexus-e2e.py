#!/usr/bin/env python3
"""Browser E2E for the v13 Nexus typed-model studio."""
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


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover - optional dependency
        print(f"SKIP nexus-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch()
            except Exception:
                try:
                    browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"), args=["--no-sandbox"])
                except Exception as exc:
                    print(f"SKIP nexus-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            page = browser.new_page(viewport={"width": 1600, "height": 1100})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            page.goto(f"{base}/nexus.html?theme=midnight", wait_until="networkidle")
            page.wait_for_selector("#nexus-status", timeout=15000)
            page.wait_for_timeout(900)
            assert "solved" in page.text_content("#nexus-status"), "Nexus page did not solve the default scenario"
            assert page.evaluate("() => !!U3VE.NexusAssembler && !!U3VE.NexusDAE && !!U3VE.NexusStructure"), "Nexus modules did not load"
            assert page.evaluate("() => document.querySelectorAll('.nexus-node').length") == 17, "NL graph does not have 17 nodes"
            assert page.evaluate("() => document.querySelectorAll('.nexus-edge').length") == 16, "NL graph does not have 16 edges"
            assert "€" in page.text_content("#nexus-metrics"), "metrics did not render"

            page.click('[data-tab="structure"]')
            page.wait_for_timeout(250)
            text = page.text_content("#nexus-tab-content")
            assert "Pantelides" in text and "BLT" in text, "structure inspector is incomplete"
            page.click('[data-tab="units"]')
            page.wait_for_timeout(200)
            assert "dimensionally consistent" in page.text_content("#nexus-tab-content"), "unit inspector reports a mismatch"
            page.click('[data-tab="provenance"]')
            page.wait_for_timeout(200)
            assert "No conflicts" in page.text_content("#nexus-tab-content"), "provenance inspector reports a conflict"

            page.click('[data-tab="uncertainty"]')
            page.wait_for_timeout(200)
            page.click("#nexus-run-sensitivity")
            page.wait_for_timeout(1600)
            assert "Identifiability" in page.text_content("#nexus-tab-content"), "sensitivity did not finish"

            page.select_option("#nexus-preset", "microgrid")
            page.click("#nexus-load")
            page.wait_for_timeout(900)
            assert "solved" in page.text_content("#nexus-status"), "microgrid did not solve"
            assert page.evaluate("() => document.querySelectorAll('.nexus-node').length") == 9, "microgrid node count changed"

            page.fill("#nexus-text", "Wind capacity = 6000 MW. Gas price = 32 EUR/MWh. Assume no losses.\np_gas = p_max * 0.5")
            page.click("#nexus-extract")
            page.wait_for_timeout(250)
            extracted = page.text_content("#nexus-extract-result")
            assert "equations" in extracted and "Wind" in extracted and "Gas" in extracted, "text extraction did not produce candidates"

            assert not errors, f"page errors: {errors}"
            browser.close()
    print("NEXUS E2E PASSED: graph, DAE, units, structure, provenance, sensitivity and text extraction")
    return 0


if __name__ == "__main__":
    sys.exit(run())

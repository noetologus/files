#!/usr/bin/env python3
"""HiGHS payload delivery check.

Two hosts, one page: the first serves `.mjs` and `.wasm` with the correct MIME
types, the second answers both with `application/octet-stream` — what a plain
static host does when it does not know the extensions. The second case is the
one that produced "Failed to fetch dynamically imported module" in the field:
the browser refuses to import a module whose Content-Type is not JavaScript.

Both runs must reach `READY · HIGHS`, solve an LP and report
`transport: "worker"` with an empty console. The transport assertion is the one
that matters: before the page prepared the Blob URL for the worker, an
octet-stream host still reached READY by falling back to the main thread, so the
4 MiB WASM was parsed on the UI thread and every load printed "Failed to load
module script ... Strict MIME type checking" — a warning the earlier check did
not look at. Playwright is optional; without it the script prints a SKIP line
and exits 0.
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
LP = "max 3*x + 2*y\nsubject to:\nx + y <= 10\nx <= 4\nx >= 0\ny >= 0\nx in [0, 10]\ny in [0, 10]"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class OctetHandler(QuietHandler):
    """A host that does not know .mjs/.wasm: everything is octet-stream."""

    def guess_type(self, path):
        name = str(path).lower()
        if name.endswith((".mjs", ".wasm")):
            return "application/octet-stream"
        return super().guess_type(path)


class QuietServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


@contextlib.contextmanager
def server(handler):
    port = free_port()
    h = lambda *a, **k: handler(*a, directory=str(ROOT), **k)  # noqa: E731
    httpd = QuietServer(("127.0.0.1", port), h)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield port
    finally:
        httpd.shutdown()
        httpd.server_close()


def exercise(page, base: str, label: str) -> str:
    page.goto(f"{base}/solver.html?tabs=all", wait_until="networkidle")
    page.wait_for_selector("#solver-engine", timeout=15000)
    page.select_option("#solver-engine", "highs")
    page.click("#solver-engine-load")
    page.wait_for_function(
        "() => /READY · HIGHS|ERROR|UNAVAILABLE/i.test(document.getElementById('solver-engine-state').textContent)",
        timeout=30000,
    )
    state = page.inner_text("#solver-engine-state")
    assert "READY" in state.upper() and "HIGHS" in state.upper(), f"{label}: engine state is {state!r}"

    page.click('[data-solver-mode="optimize"]')
    page.fill("#solver-text", LP)
    page.click("#solver-run")
    page.wait_for_function("() => /optimal|infeasible|unbounded|failed/i.test(document.getElementById('solver-verdict').textContent)", timeout=30000)
    verdict = page.inner_text("#solver-verdict").lower()
    assert "optimal" in verdict, f"{label}: LP did not solve on HiGHS ({verdict[:120]!r})"
    engine = page.inner_text("#solver-engine-state").upper()
    assert "HIGHS" in engine, f"{label}: result fell back to the built-in engine ({engine!r})"
    transport = page.evaluate(
        "() => { const s = window.U3VE && U3VE.SolverEngines ? U3VE.SolverEngines.status('highs') : null;"
        " return s ? s.transport : null; }"
    )
    return transport


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover - optional dependency
        print(f"SKIP engine-serve: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    adapter = ROOT / "assets/engines/highs/highs-adapter.mjs"
    if not adapter.exists():
        print("SKIP engine-serve: this archive has no HiGHS payload.")
        return 0

    checks = 0
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception:
            try:
                browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"))
            except Exception as exc:
                print(f"SKIP engine-serve: Chromium is not available ({exc.__class__.__name__}).")
                return 0
        for handler, label in ((QuietHandler, "mjs served as javascript"), (OctetHandler, "mjs served as octet-stream")):
            with server(handler) as port:
                page = browser.new_page(viewport={"width": 1440, "height": 960})
                page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
                page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
                errors: list[str] = []
                console: list[str] = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("console", lambda m: console.append(m.text) if m.type == "error" else None)
                transport = exercise(page, f"http://127.0.0.1:{port}", label)
                assert not errors, f"{label}: page errors {errors[:2]}"
                assert not console, f"{label}: console errors {console[:2]}"
                assert transport == "worker", (
                    f"{label}: engine ran on {transport or 'an unrecorded transport'} — "
                    "the worker did not start, so the WASM runs on the main thread"
                )
                page.close()
                checks += 1
        browser.close()
    print(f"engine-serve: {checks} hosts, HiGHS loaded and solved on both")
    return 0


if __name__ == "__main__":
    sys.exit(run())

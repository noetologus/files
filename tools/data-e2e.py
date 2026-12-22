#!/usr/bin/env python3
"""Browser E2E for the v11 data fabric: upload, real axis scaling, Atlas upload
and the host-side live dataset demo. Playwright is optional."""
from __future__ import annotations

import contextlib
import http.server
import os
import socket
import socketserver
import tempfile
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
    except Exception as exc:
        print(f"SKIP data-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    csv = "timestamp,load_mw,price_eur_mwh\n" + "\n".join(
        f"2026-12-01T{h:02d}:00:00Z,{1000 + h * 100},{50 + h * 5}" for h in range(8)
    )
    tmpdir = tempfile.mkdtemp(prefix="u3ve-data-e2e-")
    csv_path = str(Path(tmpdir) / "test-data.csv")
    Path(csv_path).write_text(csv, encoding="utf-8")

    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch()
            except Exception:
                try:
                    browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"))
                except Exception as exc:
                    print(f"SKIP data-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            page = browser.new_page(viewport={"width": 1440, "height": 1000})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            page.goto(f"{base}/index.html", wait_until="networkidle")
            page.click("#btn-data")
            page.wait_for_selector("#data-modal.open")
            page.set_input_files("#data-file", csv_path)
            page.wait_for_selector("#data-summary .data-summary-head", timeout=10000)
            summary = page.locator("#data-summary").inner_text()
            assert "QUALITY 100" in summary.upper(), "upload quality was not computed"
            assert "MW" in summary, "units were not inferred"
            page.click("#data-load-model")
            page.wait_for_timeout(800)
            assert "test-data" in page.locator("#model-title").inner_text(), "dataset model did not open"
            assert page.locator("#stage-chart svg text.chart-tick").count() > 4, "real axis ticks are missing"
            assert "LOCAL FILE" in page.locator("#model-meta").inner_text().upper(), "provenance chip is missing"

            page.goto(f"{base}/atlas.html", wait_until="networkidle")
            page.wait_for_selector(".tree-node")
            page.locator(".tree-node").first.click()
            page.wait_for_selector("#data-upload", state="attached")
            page.set_input_files("#data-upload", csv_path)
            page.wait_for_timeout(500)
            assert "SNAPSHOT" in page.locator(".data-stats").inner_text().upper(), "Atlas snapshot label is missing"
            page.click("[data-open-data]")
            page.wait_for_timeout(1600)
            frames = [f for f in page.frames if "u3ve-standalone" in f.url]
            assert frames, "Atlas did not open the stand"
            assert "test-data" in frames[0].locator("#model-title").inner_text(), "Atlas did not pass the uploaded dataset"

            page.goto(f"{base}/data-demo.html", wait_until="networkidle")
            page.wait_for_timeout(2200)
            assert "stand received" in page.locator("#status").inner_text(), "host demo did not receive an ack"
            first = int(page.locator("#k-points").inner_text())
            page.wait_for_timeout(1600)
            second = int(page.locator("#k-points").inner_text())
            assert first == second == 288, f"live window is not bounded: {first} -> {second}"

            if errors:
                raise AssertionError("browser errors: " + " | ".join(errors[:5]))
            browser.close()
    print("DATA E2E PASSED: upload, units, quality, real axis, Atlas and live window")
    return 0


if __name__ == "__main__":
    raise SystemExit(run())

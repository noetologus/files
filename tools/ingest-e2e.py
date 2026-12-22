#!/usr/bin/env python3
"""Browser E2E for v7 arbitrary model ingestion.

Covers the composer (paste LaTeX, upload DOCX/CSV) and the host bridge
(`controller.ingest`). Playwright is optional; without it the script prints SKIP.
"""
from __future__ import annotations

import contextlib
import http.server
import os
import socket
import socketserver
import tempfile
import threading
import zipfile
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


def make_docx(path: Path) -> None:
    xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:r><w:t>Imported DOCX surface</w:t></w:r></w:p>
<w:p><w:r><w:t>z = a*sin(x)*cos(y) + b*x</w:t></w:r></w:p>
<w:p><w:r><w:t>a = 1.5</w:t></w:r></w:p>
<w:p><w:r><w:t>b = 0.4</w:t></w:r></w:p>
<w:p><w:r><w:t>x in [0, 10]</w:t></w:r></w:p>
</w:body></w:document>"""
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("word/document.xml", xml)


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover
        print(f"SKIP ingest-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    tmp = Path(tempfile.mkdtemp(prefix="u3ve-ingest-e2e-"))
    docx = tmp / "surface.docx"
    make_docx(docx)
    csv = tmp / "series.csv"
    csv.write_text("time; demand; solar\n0; 0,42; 0,00\n4; 0,55; 0,10\n8; 0,82; 0,38\n12; 0,91; 0,52\n", encoding="utf-8")

    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch()
            except Exception:
                try:
                    browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"))
                except Exception as exc:
                    print(f"SKIP ingest-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            page = browser.new_page(viewport={"width": 1440, "height": 960})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            page.goto(f"{base}/index.html#node=lab&model=explicit-wave", wait_until="networkidle")
            page.wait_for_selector("#btn-compose", timeout=15000)
            before = page.evaluate("() => U3VE.Catalog.models.length")

            # Paste LaTeX into the composer.
            page.click("#btn-compose")
            page.click('[data-family="ingest"]')
            latex = ("\\documentclass{article}\n\\begin{document}\n"
                     "z = \\frac{a \\sin(x)}{1+y^2}, \\quad a=2, \\quad x\\in[-3,3],\\; y\\in[-2,2]\n"
                     "\\end{document}")
            page.fill('[data-field="ingestText"]', latex)
            page.click('[data-act="compose-preview"]')
            page.wait_for_function("() => /Detected Explicit/.test(document.querySelector('#compose-preview').innerText)", timeout=15000)
            preview = page.locator("#compose-preview").inner_text()
            assert "confidence" in preview.lower(), "ingest preview has no confidence"
            page.click('[data-act="compose-create"]')
            page.wait_for_function("() => document.querySelector('#modal').getAttribute('aria-hidden') === 'true'", timeout=15000)
            after_latex = page.evaluate("() => U3VE.Catalog.models.length")
            assert after_latex == before + 1, f"LaTeX import did not add a model ({before} -> {after_latex})"

            # Upload DOCX.
            page.click("#btn-compose")
            page.click('[data-family="ingest"]')
            page.set_input_files('[data-ingest-file]', str(docx))
            page.wait_for_function("() => /Detected Explicit/.test(document.querySelector('#compose-preview').innerText)", timeout=15000)
            page.click('[data-act="compose-create"]')
            page.wait_for_function("() => document.querySelector('#modal').getAttribute('aria-hidden') === 'true'", timeout=15000)
            after_docx = page.evaluate("() => U3VE.Catalog.models.length")
            assert after_docx == after_latex + 1, f"DOCX import did not add a model ({after_latex} -> {after_docx})"

            # Upload a semicolon CSV with decimal commas.
            page.click("#btn-compose")
            page.click('[data-family="ingest"]')
            page.set_input_files('[data-ingest-file]', str(csv))
            page.wait_for_function("() => /Detected Data series/.test(document.querySelector('#compose-preview').innerText)", timeout=15000)
            page.click('[data-act="compose-create"]')
            page.wait_for_function("() => document.querySelector('#modal').getAttribute('aria-hidden') === 'true'", timeout=15000)
            after_csv = page.evaluate("() => U3VE.Catalog.models.length")
            assert after_csv == after_docx + 1, f"CSV import did not add a model ({after_docx} -> {after_csv})"

            # Host bridge: controller.ingest must add a model inside the iframe.
            page.goto(f"{base}/integration-demo.html", wait_until="networkidle")
            page.click('[data-open="energy"]')
            page.wait_for_selector("#live-state[data-ready='1']", timeout=20000)
            frame = page.frame_locator("#frame")
            bridge_before = frame.locator("body").evaluate("() => U3VE.Catalog.models.length")
            page.evaluate("""() => {
              window.__u3veDemoController.ingest(
                'z = a*sin(x)*cos(y)\\na = 1.5\\nx in [0, 10]\\ny in [-2, 2]',
                { name: 'host-model.txt', create: true }
              );
            }""")
            page.wait_for_function(
                "() => document.querySelector('#frame').contentWindow.U3VE.Catalog.models.length > " + str(bridge_before),
                timeout=15000,
            )
            bridge_after = frame.locator("body").evaluate("() => U3VE.Catalog.models.length")
            assert bridge_after > bridge_before, "bridge ingest did not add a model"

            assert not errors, "page errors: " + " | ".join(errors)
            print(f"INGEST E2E PASSED · LaTeX/DOCX/CSV + bridge ({before} -> {after_csv} models)")
            browser.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(run())

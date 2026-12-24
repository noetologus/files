#!/usr/bin/env python3
"""Stand → Solver handoff, header navigation and the Optimize parser.

Four defects shared one symptom — a click that did nothing:
  * `OPEN IN SOLVER` sealed with page "stand", which the closed page set did
    not contain, so seal() answered H-07 and the handler returned early;
  * the same early return killed the `Solver` header link, which is navigation
    first and must never depend on a handoff;
  * Optimize answered "no decision variables" to correct LP spelling
    (`min`, `subject to:`, `x >= 0`) without naming the format it accepts.

Playwright is optional: without it the script exits with a SKIP line.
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
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield port
    finally:
        httpd.shutdown()
        httpd.server_close()


TOASTS = ".toast, #toast, [class*=toast]"
STAND_LP = "min 3*x + 2*y\nsubject to:\nx + y >= 10\nx >= 0\ny >= 0\nx <= 10\ny <= 10"


def toasts(page) -> list[str]:
    return [t.strip() for t in page.eval_on_selector_all(TOASTS, "els => els.map(e => e.textContent)") if t.strip()]


def open_stand(page, base: str) -> None:
    page.goto(f"{base}/index.html", wait_until="networkidle")
    page.wait_for_selector("#btn-solver", timeout=15000)
    page.evaluate("() => { try { localStorage.clear(); } catch (e) {} }")


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover - optional dependency
        print(f"SKIP handoff-nav-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    checks = 0
    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch()
            except Exception:
                try:
                    browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"))
                except Exception as exc:
                    print(f"SKIP handoff-nav-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            page = browser.new_page(viewport={"width": 1440, "height": 960})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            # 1. OPEN IN SOLVER on a catalog model.
            open_stand(page, base)
            page.click("#btn-solver")
            page.wait_for_url("**/solver.html*", timeout=15000)
            page.wait_for_timeout(900)
            text = page.input_value("#solver-text")
            assert text.strip(), "MODEL TEXT is empty after OPEN IN SOLVER"
            assert "Действие источника не зарегистрировано" not in " ".join(toasts(page)), "H-07 is still raised"
            assert "model received" in page.inner_text("#solver-status").lower(), "solver did not report the received model"
            checks += 1

            # 2. The same button on a model built with + COMPOSE MODEL.
            open_stand(page, base)
            page.click("#btn-compose")
            page.wait_for_selector('[data-act="compose-create"]', timeout=10000)
            page.click('[data-act="compose-create"]')
            page.wait_for_timeout(1200)
            page.click("#btn-solver")
            page.wait_for_url("**/solver.html*", timeout=15000)
            page.wait_for_timeout(900)
            composed = page.input_value("#solver-text")
            assert composed.strip(), "MODEL TEXT is empty for a composed model"
            assert "Действие источника не зарегистрировано" not in " ".join(toasts(page)), "H-07 on a composed model"
            checks += 1

            # 3. SAVE EXPERIMENT and EXPORT SCENE answer without a handoff refusal.
            open_stand(page, base)
            page.click("#btn-save")
            page.wait_for_timeout(400)
            assert page.url.endswith("index.html?locale=en") or "/index.html" in page.url, "SAVE EXPERIMENT left the stand"
            with page.expect_download(timeout=8000) as download:
                page.click("#btn-export")
            assert download.value.suggested_filename.endswith(".json"), "EXPORT SCENE produced no scene file"
            assert "Действие источника не зарегистрировано" not in " ".join(toasts(page)), "H-07 on save/export"
            checks += 1

            # 4. A plain left click on the header link is navigation.
            open_stand(page, base)
            page.click("#nav-solver")
            page.wait_for_url("**/solver.html*", timeout=15000)
            checks += 1

            # 5. Optimize reads standard LP spelling and solves it.
            page.goto(f"{base}/solver.html?tabs=all", wait_until="networkidle")
            page.wait_for_selector("#solver-text", timeout=15000)
            page.evaluate("() => { try { localStorage.clear(); } catch (e) {} }")
            page.click('[data-solver-mode="optimize"]')
            page.fill("#solver-text", STAND_LP)
            page.click("#solver-run")
            page.wait_for_timeout(1500)
            diag = page.inner_text("#solver-diagnostics")
            assert "No decision variables" not in diag, f"standard LP still reports no variables: {diag[:200]}"
            verdict = page.inner_text("#solver-verdict")
            assert "optimal" in verdict.lower(), f"the LP did not reach an optimum: {verdict[:200]}"
            assert page.inner_text("#solver-cert-verdict").strip().upper() in {"VERIFIED", "OK"}, "the certificate did not verify"
            checks += 1

            # 6. A one-sided bound refuses with the DSL hint, not a silent zero.
            page.fill("#solver-text", "min 3*x + 2*y\nsubject to:\nx + y >= 10\nx >= 0\ny >= 0")
            page.click("#solver-run")
            page.wait_for_timeout(1200)
            diag = page.inner_text("#solver-diagnostics")
            assert "x in [0, 10]" in diag, f"the DSL hint is missing: {diag[:200]}"
            checks += 1

            # 7. RETURN TO MATHESIS: a stale bank envelope must not raise H-04.
            page.goto(f"{base}/solver.html?tabs=all", wait_until="networkidle")
            page.wait_for_selector("#solver-text", timeout=15000)
            page.evaluate("""() => {
              const old = Math.floor(Date.now() / 1000) - 32 * 3600;
              const bank = { schema: "u3ve.bank/1.2", symbols: { x: { role: "independent", min: 0, max: 1 } }, equations: [], constraints: [] };
              const sealed = U3VE.Handoff.seal("bank", bank, { ts: old, origin: { page: "synthesis", action: "send-bank" } });
              localStorage.setItem("u3ve.handoff.bank", JSON.stringify(sealed.envelope));
            }""")
            page.click('[data-solver-mode="solve"]')
            page.fill("#solver-text", "x^2 = 4\nx in [0.1, 10]")
            page.click("#solver-run")
            page.wait_for_timeout(1200)
            page.click("#solver-return")
            page.wait_for_url("**/mathesis.html*", timeout=15000)
            page.wait_for_timeout(1200)
            banner = page.inner_text("#mg-handoff")
            assert "H-04" not in banner.upper(), f"a stale envelope raised H-04: {banner!r}"
            checks += 1

            # 8. A blow-up is reported, not thrown: no page error, REJECTED.
            page.goto(f"{base}/solver.html?tabs=all", wait_until="networkidle")
            page.wait_for_selector("#solver-text", timeout=15000)
            page.click('[data-solver-mode="simulate"]')
            page.fill("#solver-text", "dx/dt = x^2\nx(0) = 1\n@time = [0, 2]")
            page.click("#solver-run")
            page.wait_for_timeout(2500)
            status = page.inner_text("#solver-status").lower()
            assert ".map is not a function" not in status, f"the render still crashes: {status!r}"
            assert "blow-up" in status, f"the blow-up status is missing: {status!r}"
            assert page.inner_text("#solver-cert-verdict").strip().upper() == "REJECTED", "a blow-up must be rejected"
            checks += 1

            assert not errors, f"page errors: {errors[:3]}"
            browser.close()

    print(f"handoff-nav-e2e: {checks} checks, 0 failed")
    return 0


if __name__ == "__main__":
    sys.exit(run())

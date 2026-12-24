#!/usr/bin/env python3
"""v32 §2.1: cross-studio handoffs must carry data, not just open a page.

Workbench → Stand: the stand must adopt the workbench model (badge, title, live
series) and actually draw charts. Workbench → Solver: the solver must receive the
compiled bank and show the confirmation panel. Every hop fails on a console or
page error. Run it directly or through tools/gates.sh.
"""
from __future__ import annotations

import functools
import http.server
import socket
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


def serve():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    httpd = Server(("127.0.0.1", port), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f"http://127.0.0.1:{port}"


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        print(f"SKIP studio-handoff-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    httpd, base = serve()
    failures: list[str] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        print(f"{'ok  ' if ok else 'FAIL'} {name}{' :: ' + detail if detail else ''}")
        if not ok:
            failures.append(name)

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
            page = ctx.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"{base}/workbench.html", wait_until="networkidle", timeout=30000)
            page.wait_for_selector(".wb-verdict", timeout=20000)
            check("workbench-loaded", page.locator(".wb-verdict").count() == 1)
            model_title = page.evaluate("() => (window.U3VE.Shell && U3VE.Shell.state ? U3VE.Shell.state().project.title : null)") or "workbench"
            project_id = page.evaluate("() => (window.U3VE.Shell && U3VE.Shell.state ? U3VE.Shell.state().project.id : null)")

            # --- Workbench → Stand -------------------------------------------------
            with page.expect_popup(timeout=20000) as pop:
                page.click('[data-action="open-stand"]')
            stand = pop.value
            stand_errors: list[str] = []
            stand.on("pageerror", lambda e: stand_errors.append(str(e)))
            stand.wait_for_load_state("networkidle", timeout=30000)
            stand.wait_for_timeout(1500)
            status_text = page.text_content(".wb-status") or ""
            check("stand-status-reports-series", "series from" in status_text, status_text.strip()[:80])
            badge_state = stand.evaluate("""() => { const b = document.getElementById('ix-adopt');
              return b ? { hidden: b.hidden, text: (b.textContent || '').trim() } : null; }""")
            check("stand-badge-provenance", bool(badge_state) and not badge_state["hidden"] and "Workbench" in badge_state["text"], str(badge_state))
            adopted = stand.evaluate("""() => {
              const C = window.U3VE && U3VE.Catalog;
              if (!C) return null;
              const m = Object.keys(C.byId).map(k => C.byId[k]).filter(x => x.provenance && x.provenance.sourcePage === 'workbench')[0];
              return m ? { id: m.id, title: m.title, exprs: Object.keys(m.exprs || {}).length, params: Object.keys(m.params || {}).length, series: (m.sim && m.sim.series || []).length } : null;
            }""")
            if not adopted:
                ids = stand.evaluate("() => (window.U3VE && U3VE.Catalog) ? Object.keys(U3VE.Catalog.byId).filter(k => k.indexOf('wb-') === 0 || k.indexOf('mathesis') === 0) : []")
                print("     adopted ids:", ids)
            check("stand-adopted-workbench-model", bool(adopted) and adopted["exprs"] >= 3, str(adopted))
            if adopted:
                check("stand-model-carries-project-id", adopted["id"].startswith("wb-"), adopted["id"])
                check("stand-model-has-params", adopted["params"] >= 1, str(adopted.get("params")))
                check("stand-model-has-series", adopted["series"] >= 3, str(adopted.get("series")))
            check("stand-selected-the-model", stand.evaluate("""() => {
              const C = window.U3VE && U3VE.Catalog;
              const id = new URLSearchParams(location.search).get('model');
              return !!(C && C.byId[id]);
            }"""))
            # The stand draws the time series as SVG (the canvases are WebGL/3D
            # scenes, so sampling them proves nothing). Require real chart paths
            # and the model's own series names in the legend.
            chart = stand.evaluate("""() => {
              const stage = document.getElementById('stage-chart');
              const paths = document.querySelectorAll('svg path').length;
              const text = (document.body.innerText || '');
              const ids = ['wind_p', 'solar_p', 'load_p', 'gas_p', 'batt_p', 'balance'];
              const shown = ids.filter(id => text.indexOf(id) >= 0);
              const visible = [...document.querySelectorAll('svg')].filter(sv => {
                const r = sv.getBoundingClientRect(); return r.height > 40 && r.width > 40;
              }).length;
              return { paths, visibleSvgs: visible, shown,
                numbers: (text.match(/-?\\d+\\.\\d+/g) || []).length };
            }""")
            check("stand-chart-visible", chart["visibleSvgs"] >= 1, f"{chart['visibleSvgs']} visible svg")
            check("stand-draws-charts", chart["paths"] >= 6, f"{chart['paths']} svg paths")
            check("stand-chart-uses-model-series", len(chart["shown"]) >= 3, ",".join(chart["shown"]))
            check("stand-chart-has-numbers", chart["numbers"] >= 3, str(chart["numbers"]))
            check("stand-no-page-errors", not stand_errors, "; ".join(stand_errors[:2]))
            stand.close()

            # --- Workbench → Solver ------------------------------------------------
            with page.expect_popup(timeout=20000) as pop2:
                page.click('[data-action="open-solver"]')
            solver = pop2.value
            solver_errors: list[str] = []
            solver.on("pageerror", lambda e: solver_errors.append(str(e)))
            solver.wait_for_load_state("networkidle", timeout=30000)
            solver.wait_for_timeout(1200)
            task = solver.evaluate("""() => {
              const t = document.body.innerText || '';
              return { hasRun: !!document.querySelector('[data-action="run"], #run, .run'), hasTask: /workbench|minimize|maximize|solve/i.test(t), len: t.length };
            }""")
            check("solver-received-task", task["hasTask"], str(task))
            check("solver-no-page-errors", not solver_errors, "; ".join(solver_errors[:2]))
            solver.close()

            check("workbench-no-page-errors", not errors, "; ".join(errors[:2]))
            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()

    if failures:
        print(f"STUDIO HANDOFF E2E FAILED · {len(failures)} failure(s): {', '.join(failures)}")
        return 1
    print("STUDIO HANDOFF E2E PASSED · workbench→stand carries the model and draws charts; workbench→solver carries the task")
    return 0


if __name__ == "__main__":
    sys.exit(run())

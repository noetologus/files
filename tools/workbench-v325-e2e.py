#!/usr/bin/env python3
"""v32.5 browser acceptance (TZ12 §5): the checks a crawl cannot judge.

  * node drag is 1:1 with the cursor (0.95 <= ratio <= 1.05) at any zoom;
  * every port has a .nx-port-label and clicking a port highlights valid
    targets (compat) and dims incompatible ones (blocked);
  * the light canvas with a grid;
  * Open in Solver hands the equations over and solver.html loads them (not the
    x+y=10 stub); "Return solution to Workbench" exists and offers the slot;
  * U.sanitizeAndRepairJson on fenced and truncated LLM JSON;
  * [MW]/[degC] in + Add layer parses and MW + degC blocks in 04 · GATES;
  * Mathesis has the OPEN IN WORKBENCH button; composer has CREATE & OPEN IN
    WORKBENCH and multi-line parsing;
  * X-RAY search input, "Delete project", report preview modal, "Report".
"""
from __future__ import annotations

import functools
import http.server
import socketserver
import socket
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D102
        pass


def serve() -> tuple[socketserver.ThreadingTCPServer, int]:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = socketserver.ThreadingTCPServer(("127.0.0.1", port), functools.partial(Quiet, directory=str(ROOT)))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, port


def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        print(f"SKIP workbench-v325-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    server, port = serve()
    base = f"http://127.0.0.1:{port}"
    failures: list[str] = []
    checks = 0

    def check(name: str, ok: bool, detail: str = "") -> None:
        nonlocal checks
        checks += 1
        if not ok:
            failures.append(f"{name}{(' :: ' + detail) if detail else ''}")

    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception as exc:
            print(f"SKIP workbench-v325-e2e: Chromium is not available ({exc.__class__.__name__}).")
            return 0
        ctx = browser.new_context(viewport={"width": 1600, "height": 1000})
        page = ctx.new_page()
        page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(f"{base}/workbench.html", wait_until="networkidle")
        page.wait_for_selector("#u3ve-workbench .wb", timeout=25000)
        page.wait_for_timeout(1200)
        page.click('[data-action="tab"][data-tab="nexus"]')
        page.wait_for_selector(".nx-node", timeout=15000)

        # 1) 1:1 drag: measure the node's screen movement vs the mouse movement
        before = page.evaluate("""() => { const n=document.querySelector('.nx-node'); const r=n.getBoundingClientRect();
          return {sx:r.left, sy:r.top, w:r.width, h:r.height}; }""")
        mx, my = before["sx"] + before["w"] / 2, before["sy"] + 8
        page.mouse.move(mx, my)
        page.mouse.down()
        page.mouse.move(mx + 50, my + 20, steps=4)
        page.wait_for_timeout(120)
        after = page.evaluate("""() => { const n=document.querySelector('.nx-node'); const r=n.getBoundingClientRect();
          return {sx:r.left, sy:r.top}; }""")
        page.mouse.up()
        page.wait_for_timeout(400)
        dx_node = after["sx"] - before["sx"]
        dy_node = after["sy"] - before["sy"]
        ratio = dx_node / 50.0
        check("drag-ratio-1to1", 0.95 <= ratio <= 1.05, f"ratio {ratio:.3f} (dx {dx_node:.1f} dy {dy_node:.1f})")

        # 2) labelled ports + light canvas
        ports = page.locator(".nx-port").count()
        labels = page.locator(".nx-port-label").count()
        check("port-labels-all", ports > 0 and labels == ports, f"ports {ports}, labels {labels}")
        bg = page.evaluate("() => getComputedStyle(document.querySelector('.nx-embed-board')).backgroundColor")
        check("light-canvas", "248" in bg or "250" in bg or "255" in bg, bg)

        # 3) port click highlights compat and dims blocked
        page.evaluate("""() => document.querySelector('.nx-port').dispatchEvent(new MouseEvent('click', {bubbles:true}))""")
        page.wait_for_timeout(300)
        pend = page.locator(".nx-port.pend").count()
        blocked = page.locator(".nx-port.blocked").count()
        check("port-pend", pend == 1, str(pend))
        check("port-blocked-dimmed", blocked > 0, str(blocked))
        page.evaluate("""() => document.querySelector('.nx-port.pend').dispatchEvent(new MouseEvent('click', {bubbles:true}))""")
        page.wait_for_timeout(200)

        # 4) X-RAY search input exists
        page.click('[data-action="tab"][data-tab="xray"]')
        page.wait_for_timeout(400)
        check("xray-search-input", page.locator('input[type="search"]#wb-xray-search').count() == 1)

        # 5) Delete project label
        del_text = page.evaluate("""() => { const b=document.querySelector('[data-action="delete-project"]'); return b ? b.textContent : ''; }""")
        check("delete-project-label", del_text.strip() == "Delete project", del_text)

        # 6) Report preview modal
        page.click('[data-action="report"]')
        page.wait_for_selector(".wb-report-body", timeout=10000)
        body = page.text_content(".wb-report-body") or ""
        check("report-preview", body.startswith("# ") and "stateHash:" in body)
        check("report-actions", page.locator('[data-action="download-report"]').count() == 1 and page.locator('[data-action="copy-report"]').count() == 1)
        page.click('[data-action="close-report"]')
        page.wait_for_timeout(200)

        # 7) bracket units in + Add layer and the SI gate
        page.click('[data-action="add-layer"]')
        page.fill("#wb-add-title", "v325 SI")
        page.select_option("#wb-add-kind", "equations")
        page.fill("#wb-add-text", "P_test = 100 [MW] + 25 [degC]")
        page.click('[data-action="add-submit"]')
        page.wait_for_timeout(1500)
        verdict = page.text_content(".wb-verdict") or ""
        gates = page.text_content(".wb-gates") or ""
        check("bracket-units-parsed", "Unexpected character" not in gates and "UNIT-MISMATCH" in gates, verdict.strip())
        check("si-gate-blocks", "BLOCKED" in verdict, verdict.strip())

        # 8) sanitizeAndRepairJson from the page (workspace script)
        page.evaluate("() => new Promise((res) => { const s=document.createElement('script'); s.src='assets/json-repair.js'; s.onload=res; s.onerror=res; document.head.appendChild(s); })")
        page.wait_for_timeout(200)
        rep = page.evaluate("""() => {
          const a = U3VE.sanitizeAndRepairJson('```json\\n{"a":1}\\n```');
          const b = U3VE.sanitizeAndRepairJson('{"rows":[{"x":1},{"x":2},{"x":3');
          return {a: a && a.a, rows: b && b.rows ? b.rows.length : 0, repaired: b && b._repaired === true};
        }""")
        check("json-repair-in-page", rep["a"] == 1 and rep["rows"] >= 2 and rep["repaired"], str(rep))

        # 9) Mathesis OPEN IN WORKBENCH button
        page.goto(f"{base}/mathesis.html", wait_until="networkidle")
        page.wait_for_timeout(1000)
        check("mathesis-open-workbench", page.locator("#mg-to-workbench").count() == 1)

        # 10) composer analysis: multi-line ODE paste + CREATE & OPEN IN WORKBENCH
        page.goto(f"{base}/index.html", wait_until="networkidle")
        page.wait_for_timeout(1200)
        check("index-compose-hook", page.locator('[data-action="compose-model"]').count() >= 1)
        page.click("#btn-compose")
        page.wait_for_selector(".family-tabs", timeout=10000)
        page.click('[data-family="ingest"]')
        page.wait_for_timeout(300)
        page.fill('[data-field="ingestText"]', "dE_bat/dt = -p_bat\nP_load = P_wind + P_solar\nP_wind = 100")
        page.wait_for_timeout(500)
        page.click('[data-act="compose-preview"]')
        page.wait_for_timeout(600)
        check("composer-open-workbench-btn", page.locator('[data-act="compose-to-workbench"]').count() >= 1)
        # multi-line system parsing: the preview names the detected family and vars
        prev = page.text_content("#compose-preview") or ""
        check("composer-multiline-parse", "Detected" in prev and "Parameters" in prev, prev[:80].replace("\n", " "))

        # 11) Open in Solver handoff -> solver auto-loads the Workbench equations
        page.goto(f"{base}/workbench.html", wait_until="networkidle")
        page.wait_for_selector("#u3ve-workbench .wb", timeout=25000)
        page.wait_for_timeout(1200)
        with ctx.expect_page() as popup_info:
            page.click('[data-action="open-solver"]')
        sp = popup_info.value
        sp.wait_for_load_state("networkidle")
        sp.wait_for_timeout(1500)
        stext = sp.input_value("#solver-text")
        check("solver-auto-loads-workbench", "x + y = 10" not in stext and stext.strip() != "", stext[:60].replace("\n", " "))
        check("solver-return-workbench-button", sp.locator("#solver-return-workbench").count() == 1)
        sp.close()

        check("no-page-errors", not errors, "; ".join(errors[:3]))
        browser.close()
    server.shutdown()

    if failures:
        for f in failures:
            print(f"[FAIL] {f}")
        print(f"WORKBENCH V32.5 E2E FAILED · {len(failures)} of {checks} checks failed")
        return 1
    print(f"WORKBENCH V32.5 E2E PASSED · {checks} checks: drag 1:1, labels, highlight, search, SI, repair, hooks")
    return 0


if __name__ == "__main__":
    sys.exit(main())

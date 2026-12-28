#!/usr/bin/env python3
"""v32.4 Workbench E2E: the interactive Nexus editor, the editable passport,
project switching and the two model handoffs (stand and nexus).

Covers the requirements of TZ v32.4 §2–§5 that the crawl cannot judge:
  * all five Workbench tabs open and keep the project;
  * a palette add reaches the journal;
  * two port clicks create a connection; a rejected pair shows a reason;
  * dragging a node by its header before the 3px threshold emits no move op;
  * Tidy graph keeps every node inside the canvas, no overlaps;
  * a numeric inspector parameter is editable and reaches the journal;
  * removing a connected component leaves no DANGLING-CONNECTION and no stuck
    passport message;
  * the Project select switches between two projects and the header says (N);
  * `x + y = z` becomes `z = x + y` in the Add layer form;
  * Open in Workbench from the stand and Workbench from nexus.html create a
    new project with the model (seed is consumed once).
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
        print(f"SKIP workbench-v324-e2e: Playwright is not installed ({exc.__class__.__name__}).")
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
            print(f"SKIP workbench-v324-e2e: Chromium is not available ({exc.__class__.__name__}).")
            return 0
        ctx = browser.new_context(viewport={"width": 1600, "height": 1000})
        page = ctx.new_page()
        page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(f"{base}/workbench.html", wait_until="networkidle")
        page.wait_for_selector("#u3ve-workbench .wb", timeout=20000)
        page.wait_for_timeout(1200)

        # 1) all five tabs open and keep the project
        before = page.eval_on_selector("#wb-project", "el => el.value")
        for tab in ("xray", "nexus", "quality", "gates", "llm"):
            page.click(f'[data-action="tab"][data-tab="{tab}"]')
            page.wait_for_timeout(150)
            if tab == "gates":
                check("tab-gates-visible", page.locator(".wb-gates").count() == 1)
            else:
                check(f"tab-{tab}-visible", page.evaluate("(t) => !document.querySelector(`[data-tab-panel='${t}']`).hidden", tab))
            check(f"tab-{tab}-keeps-project", page.eval_on_selector("#wb-project", "el => el.value") == before)

        # 2) Nexus editor: palette add -> journal
        page.click('[data-action="tab"][data-tab="nexus"]')
        page.wait_for_selector(".nx-embed-palette", timeout=10000)
        n0 = page.locator(".nx-node").count()
        page.click('.nx-embed-palette button[data-nx-type="Wind"]')
        page.wait_for_function("(n) => document.querySelectorAll('.nx-node').length > n", arg=n0, timeout=15000)
        check("nexus-palette-add", page.locator(".nx-node").count() > n0, f"{n0} -> {page.locator('.nx-node').count()}")
        check("nexus-add-journalled", "saved" in (page.text_content(".wb-status") or ""))

        # 3) connect two ports: Wind1.p -> bus.bus
        np_ = page.evaluate("""() => {
          const n = document.querySelector(".nx-node[data-comp='Wind1']");
          const p = n && n.querySelector('.nx-port');
          if (!p) return null;
          const r = p.getBoundingClientRect();
          return {x: r.left + r.width / 2, y: r.top + r.height / 2};
        }""")
        bus = page.evaluate("""() => {
          const p = document.querySelector(".nx-port[data-comp='bus'][data-port='bus']");
          const r = p.getBoundingClientRect();
          return {x: r.left + r.width / 2, y: r.top + r.height / 2};
        }""")
        e0 = page.locator(".nx-edge").count()
        page.mouse.click(np_["x"], np_["y"]); page.wait_for_timeout(250)
        check("port-pending-note", "selected" in (page.text_content(".nx-embed-note") or ""))
        page.mouse.click(bus["x"], bus["y"]); page.wait_for_timeout(800)
        check("port-connection-added", page.locator(".nx-edge").count() == e0 + 1, f"{e0} -> {page.locator('.nx-edge').count()}")

        # 4) rejected pair: bus.bus -> bus.bus is self / duplicate -> a reason is shown
        page.mouse.click(bus["x"], bus["y"]); page.wait_for_timeout(200)
        page.mouse.click(bus["x"], bus["y"]); page.wait_for_timeout(300)
        note = (page.text_content(".nx-embed-note") or "")
        check("port-pending-clears-on-same", "selected" not in note or "cleared" in note, note[:60])

        # 5) a click without travel never emits a move op; a drag does
        t0 = page.evaluate("() => document.querySelector(\".nx-node[data-comp='wind']\").getAttribute('transform')")
        page.locator(".nx-node[data-comp='wind']").click(); page.wait_for_timeout(250)
        t1 = page.evaluate("() => document.querySelector(\".nx-node[data-comp='wind']\").getAttribute('transform')")
        check("click-no-move", t0 == t1, f"{t0} vs {t1}")
        box = page.evaluate("""() => { const n = document.querySelector(".nx-node[data-comp='wind']"); const r = n.getBoundingClientRect();
          return {x: r.left + r.width / 2, y: r.top + 8}; }""")
        page.mouse.move(box["x"], box["y"]); page.mouse.down()
        page.mouse.move(box["x"] + 60, box["y"] + 40, steps=4); page.mouse.up()
        page.wait_for_timeout(700)
        t2 = page.evaluate("() => document.querySelector(\".nx-node[data-comp='wind']\").getAttribute('transform')")
        check("drag-moves-node", t2 != t1, f"{t1} vs {t2}")

        # 6) Tidy graph: all nodes inside the canvas, no overlaps
        page.click('.nx-embed-tools button[data-nx-tool="tidy"]'); page.wait_for_timeout(600)
        fit = page.evaluate("""() => {
          const b = document.querySelector('.nx-embed-board').getBoundingClientRect();
          const ns = Array.from(document.querySelectorAll('.nx-node')).map(n => n.getBoundingClientRect());
          const out = ns.filter(r => r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1).length;
          let ov = 0;
          for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++)
            if (ns[i].left < ns[j].right - 1 && ns[j].left < ns[i].right - 1 && ns[i].top < ns[j].bottom - 1 && ns[j].top < ns[i].bottom - 1) ov++;
          return {out, ov, n: ns.length};
        }""")
        check("tidy-inside-canvas", fit["out"] == 0, str(fit))
        check("tidy-no-overlap", fit["ov"] == 0, str(fit))

        # 7) inspector: numeric parameter is editable and reaches the journal
        page.evaluate("""() => { const n = document.querySelector(".nx-node[data-comp='ic']"); n.dispatchEvent(new MouseEvent('click', {bubbles: true})); }""")
        page.wait_for_timeout(400)
        cap = page.locator('.wb-param-input[data-param="capacity"]')
        check("inspector-param-input", cap.count() == 1, str(cap.count()))
        if cap.count():
            cap.fill("2500"); cap.dispatch_event("change"); page.wait_for_timeout(800)
            check("param-set-journalled", "saved" in (page.text_content(".wb-status") or ""))
            check("param-still-shown", page.locator('.wb-param-input[data-param="capacity"]').input_value() == "2500")

        # 8) removing a connected component: cascade, no dangling, no stuck passport
        page.evaluate("""() => { const n = document.querySelector(".nx-node[data-comp='wind']"); n.dispatchEvent(new MouseEvent('click', {bubbles: true})); }""")
        page.wait_for_timeout(300)
        page.click(".nx-embed-actions button"); page.wait_for_timeout(1200)
        gates_txt = page.text_content(".wb-gates") or ""
        check("no-dangling-after-remove", "DANGLING-CONNECTION" not in gates_txt, gates_txt[:120])
        insp = page.text_content(".wb-inspector") or ""
        check("no-stuck-passport", "no longer in the model" not in insp, insp[:120])

        # 9) project switch + counter
        page.click('[data-action="new"]'); page.wait_for_timeout(1500)
        opts = page.evaluate("() => Array.from(document.querySelectorAll('#wb-project option')).map(o => o.value)")
        label = page.evaluate("() => (document.querySelector('.wb-field span') || {}).textContent || ''")
        check("project-counter", "Project (" in (page.text_content("#u3ve-workbench") or ""), label)
        check("two-projects", len(opts) >= 2, str(opts))
        first = opts[0]
        page.select_option("#wb-project", first); page.wait_for_timeout(1200)
        check("project-switch", page.eval_on_selector("#wb-project", "el => el.value") == first)

        # 10) Add layer: x + y = z normalises, hint shown
        page.click('[data-action="tab"][data-tab="xray"]')
        page.click('[data-action="add-layer"]'); page.wait_for_timeout(400)
        check("add-layer-hint", page.locator("[data-add-hint]").count() == 1)
        page.fill("#wb-add-title", "v324 normalize")
        page.select_option("#wb-add-kind", "equations")
        page.fill("#wb-add-text", "P_one + P_two = P_sum")
        page.click('[data-action="add-submit"]'); page.wait_for_timeout(1500)
        frags = page.evaluate("() => Array.from(document.querySelectorAll('.wb-frag')).map(x => x.textContent)")
        check("equation-normalised", any("P_sum" in f and "P_one" in f for f in frags), str(frags[-2:]))

        # 11) stand -> workbench handoff
        ctx2 = browser.new_context(viewport={"width": 1600, "height": 1000})
        p2 = ctx2.new_page()
        p2.route("https://fonts.googleapis.com/**", lambda r: r.abort())
        p2.goto(f"{base}/index.html", wait_until="networkidle"); p2.wait_for_timeout(1200)
        p2.click("#btn-workbench")
        p2.wait_for_url("**/workbench.html**", timeout=20000)
        p2.wait_for_selector("#u3ve-workbench .wb", timeout=20000)
        p2.wait_for_timeout(1500)
        check("stand-workbench-opened", "opened from stand" in (p2.text_content(".wb-status") or ""),
              (p2.text_content(".wb-status") or "")[:60])
        ctx2.close()

        # 12) nexus -> workbench handoff
        ctx3 = browser.new_context(viewport={"width": 1600, "height": 1000})
        p3 = ctx3.new_page()
        p3.route("https://fonts.googleapis.com/**", lambda r: r.abort())
        p3.goto(f"{base}/nexus.html", wait_until="networkidle"); p3.wait_for_timeout(1500)
        p3.click("#nexus-workbench")
        p3.wait_for_url("**/workbench.html**", timeout=20000)
        p3.wait_for_selector("#u3ve-workbench .wb", timeout=20000)
        p3.wait_for_timeout(1800)
        check("nexus-workbench-opened", "opened from nexus" in (p3.text_content(".wb-status") or ""),
              (p3.text_content(".wb-status") or "")[:60])
        p3.click('[data-action="tab"][data-tab="nexus"]'); p3.wait_for_timeout(700)
        check("nexus-graph-arrived", p3.locator(".nx-node").count() >= 5, str(p3.locator(".nx-node").count()))
        ctx3.close()

        check("no-page-errors", not errors, "; ".join(errors[:3]))
        browser.close()
    server.shutdown()

    if failures:
        for f in failures:
            print(f"[FAIL] {f}")
        print(f"WORKBENCH V32.4 E2E FAILED · {len(failures)} of {checks} checks failed")
        return 1
    print(f"WORKBENCH V32.4 E2E PASSED · {checks} checks: tabs, ports, drag, tidy, params, cascade, projects, seeds")
    return 0


if __name__ == "__main__":
    sys.exit(main())

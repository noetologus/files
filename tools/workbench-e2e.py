#!/usr/bin/env python3
"""Browser E2E for the v30 Workbench S1 path.

Fork a project, add a formula layer, see the gate refuse an invented symbol,
commit, reload from IndexedDB, toggle the layer and export a pack.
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
        print(f"SKIP workbench-e2e: Playwright is not installed ({exc.__class__.__name__}).")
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
                    print(f"SKIP workbench-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            context = browser.new_context(viewport={"width": 1600, "height": 1100}, accept_downloads=True)
            page = context.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            page.goto(f"{base}/workbench.html?theme=midnight", wait_until="networkidle")
            page.wait_for_selector("#u3ve-workbench .wb", timeout=15000)
            page.wait_for_selector(".wb-layer", timeout=15000)
            assert page.evaluate("() => !!U3VE.Hash && !!U3VE.Journal && !!U3VE.ProjectStore && !!U3VE.Gates"), "workbench modules did not load"
            assert page.evaluate("() => !!U3VE.Shell"), "shell did not expose U3VE.Shell"
            project_id = page.eval_on_selector("#wb-project", "el => el.value")
            assert project_id, "project selector is empty"
            assert page.evaluate("() => !!U3VE.Aggregate && !!U3VE.Xray && !!U3VE.WorkerPipeline"), "v30 modules did not load"
            assert page.locator(".wb-xray-svg").count() == 1, "X-RAY graph did not render"
            xray_nodes = page.locator(".wb-xray-svg .xr-node").count()
            assert xray_nodes >= 2, f"X-RAY graph has too few nodes ({xray_nodes})"
            page.click('[data-action="add-component"]')
            page.wait_for_function("() => document.querySelectorAll('.wb-xray-svg .xr-node').length > " + str(xray_nodes), timeout=15000)
            assert page.locator(".wb-xray-svg .xr-node").count() > xray_nodes, "adding a component did not update X-RAY"

            # v32.3 R-7.2: the write-ahead journal. The op is on disk at the moment
            # the UI acknowledges it (the WAL is folded and cleared), and after a
            # pause the debounced auto-commit leaves a checkpoint without a click.
            # getProject may race the store's own write on a slow run: retry a few
            # times instead of reading a null document.
            def _store_probe(js: str, want_commits: bool = False) -> dict:
                for _ in range(12):
                    out = page.evaluate(js, page.eval_on_selector("#wb-project", "el => el.value"))
                    if out.get("present"):
                        return out
                    page.wait_for_timeout(250)
                return out

            probe_js = """async (id) => {
              const s = U3VE.ProjectStore.create(U3VE.ProjectStore.idbAdapter('u3ve'));
              const p = await s.getProject(id);
              if (!p) return { present: false };
              const wal = await s.readWal(id);
              return { present: true, journal: (p.journal || []).length, wal: wal.length, commits: (p.commits || []).length };
            }"""
            wa = _store_probe(probe_js)
            assert wa.get("present"), f"the project is not in IndexedDB: {wa}"
            assert wa["journal"] >= 1, f"the op is not on disk at ack: {wa}"
            assert wa["wal"] == 0, f"the WAL was not folded on ack: {wa}"
            page.wait_for_timeout(1800)  # autoCommitMs = 1200 in the shell
            ac = _store_probe(probe_js, True)
            assert ac.get("present"), f"the project disappeared from IndexedDB: {ac}"
            assert ac["commits"] >= 1, f"debounced auto-commit left no checkpoint: {ac}"

            # v31 §2/§3: tabs share one journal, a palette edit becomes an op, and the
            # deterministic analyzer can be switched off without touching the model.
            project_before = page.eval_on_selector("#wb-project", "el => el.value")
            for tab in ("nexus", "quality", "gates", "xray"):
                page.click(f'[data-action="tab"][data-tab="{tab}"]')
                page.wait_for_timeout(120)
                if tab != "gates":
                    assert page.evaluate(
                        "(t) => !document.querySelector(`[data-tab-panel='${t}']`).hidden", tab), f"tab {tab} did not open"
                assert page.eval_on_selector("#wb-project", "el => el.value") == project_before, f"tab {tab} reset the project"
            page.click('[data-action="tab"][data-tab="nexus"]')
            page.wait_for_selector(".nx-embed-palette", timeout=10000)
            nodes_before = page.locator(".nx-node").count()
            page.click(".nx-embed-palette button")
            page.wait_for_function("(n) => document.querySelectorAll('.nx-node').length > n", arg=nodes_before, timeout=15000)
            assert "saved" in (page.text_content(".wb-status") or ""), "a Nexus edit did not reach the journal"
            # Removing the just-added component must restore the model exactly, so the
            # later verdict assertions still describe the same graph.
            page.locator(".nx-node").last.click()
            page.wait_for_selector(".nx-embed-actions button", timeout=5000)
            page.click(".nx-embed-actions button")
            page.wait_for_function("(n) => document.querySelectorAll('.nx-node').length === n", arg=nodes_before, timeout=15000)
            # The canvas is the model here, so a node has to stay where it was
            # dropped, take its edges with it, and answer in the passport. All
            # three were broken: snap-back, frozen lines, empty inspector.
            first = page.locator(".nx-node").first
            box = first.bounding_box()
            transform_before = first.get_attribute("transform")
            # a v32.5 edge is a cubic path (the endpoints follow the port slot),
            # so its geometry is in d, not in x1/y1
            edge_js = ("ls => ls.map(l => (l.getAttribute('d') || "
                       "[l.getAttribute('x1'), l.getAttribute('y1'), "
                       "l.getAttribute('x2'), l.getAttribute('y2')].join(',')))")
            edges_before = page.eval_on_selector_all(".nx-edge", edge_js)
            page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 12)
            page.mouse.down()
            for step in range(1, 6):
                page.mouse.move(box["x"] + box["width"] / 2 + step * 24, box["y"] + 12 + step * 8)
                page.wait_for_timeout(60)
            edges_during = page.eval_on_selector_all(".nx-edge", edge_js)
            transform_drag = first.get_attribute("transform")
            page.mouse.up()
            page.wait_for_timeout(900)
            assert transform_drag != transform_before, "dragging did not move the node"
            assert any(a != b for a, b in zip(edges_before, edges_during)), "edges did not follow the dragged node"
            assert "saved" in (page.text_content(".wb-status") or ""), "a node move did not reach the journal"
            transform_saved = page.eval_on_selector(".nx-node", "g => g.getAttribute('transform')")
            page.click('[data-action="tab"][data-tab="quality"]')
            page.click('[data-action="tab"][data-tab="nexus"]')
            page.wait_for_timeout(300)
            transform_after = page.eval_on_selector(".nx-node", "g => g.getAttribute('transform')")
            assert transform_after == transform_saved, f"node snapped back: {transform_saved} -> {transform_after}"
            page.locator(".nx-node").first.click()
            page.wait_for_timeout(250)
            passport = page.text_content(".wb-inspector") or ""
            assert "PORTS" in passport.upper(), "the Nexus passport shows no ports"
            assert "Connections" in passport, "the Nexus passport shows no connections"

            page.click('[data-action="tab"][data-tab="quality"]')
            page.wait_for_selector('[data-action="quality-toggle"]', timeout=10000)
            page.uncheck('[data-action="quality-toggle"]')
            page.wait_for_function(
                "() => (document.querySelector('.wb-quality') || {}).textContent.includes('Analyzer is off')", timeout=10000)
            page.check('[data-action="quality-toggle"]')
            page.wait_for_timeout(200)
            page.click('[data-action="tab"][data-tab="xray"]')

            page.click('[data-action="add-layer"]')
            page.fill("#wb-add-title", "E2E formulas")
            page.select_option("#wb-add-kind", "equations")
            page.fill("#wb-add-text", "gas_p = 0.5 * gas_p_max")
            page.click('[data-action="add-submit"]')
            page.wait_for_function("() => [...document.querySelectorAll('.wb-frag')].some(x => x.textContent.includes('gas_p'))", timeout=15000)
            assert "BLOCKED" in page.text_content(".wb-verdict"), "an invented symbol must block the gate"
            formula_layer = page.evaluate(
                "() => [...document.querySelectorAll('.wb-layer')].map(r => r.querySelector('input[data-action=toggle]').getAttribute('data-layer')).pop()")
            assert page.evaluate("() => document.querySelectorAll('.wb-layer').length") >= 2, "new layer is not visible"

            page.click('[data-action="add-layer"]')
            page.fill("#wb-add-title", "E2E SCADA")
            page.select_option("#wb-add-kind", "data")
            page.set_input_files("#wb-add-file", {
                "name": "scada.csv", "mimeType": "text/csv",
                "buffer": b"t,gas_p\n1,4.1\n2,4.0\n3,3.9\n4,4.2\n5,4.0\n6,3.8\n",
            })
            page.click('[data-action="add-submit"]')
            page.wait_for_function("() => document.querySelectorAll('.wb-layer').length >= 3", timeout=15000)
            assert page.evaluate("() => document.querySelectorAll('.wb-frag').length") >= 1, "formula fragment was lost after CSV import"

            page.once("dialog", lambda d: d.accept("E2E commit"))
            page.click('[data-action="commit"]')
            page.wait_for_selector(".wb-commit-row", timeout=15000)
            page.click('[data-action="verify-chain"]')
            assert "verified" in page.text_content(".wb-status"), "commit chain did not verify"
            before = page.evaluate(
                """async (id) => {
                  const s = U3VE.ProjectStore.create(U3VE.ProjectStore.idbAdapter('u3ve'));
                  const p = await s.getProject(id);
                  const m = U3VE.Journal.materialize(p);
                  return U3VE.Hash.stateHash({ ir: m.ir, interface: m.interface, pins: m.pins });
                }""",
                project_id,
            )

            page.reload(wait_until="networkidle")
            page.wait_for_selector(".wb-layer", timeout=15000)
            page.wait_for_selector(".wb-commit-row", timeout=15000)
            after = page.evaluate(
                """async (id) => {
                  const s = U3VE.ProjectStore.create(U3VE.ProjectStore.idbAdapter('u3ve'));
                  const p = await s.getProject(id);
                  const m = U3VE.Journal.materialize(p);
                  return U3VE.Hash.stateHash({ ir: m.ir, interface: m.interface, pins: m.pins });
                }""",
                project_id,
            )
            assert before == after, f"reload changed stateHash: {before} != {after}"

            page.locator(f'.wb-layer input[data-action="toggle"][data-layer="{formula_layer}"]').uncheck()
            page.wait_for_function("() => document.querySelectorAll('.wb-frag').length === 0", timeout=15000)
            assert "BLOCKED" not in page.text_content(".wb-verdict"), "disabling the invented-symbol layer must clear the block"

            with page.expect_download() as dl:
                page.click('[data-action="export"]')
            download = dl.value
            path = download.path()
            assert path and Path(path).stat().st_size > 100, "export is empty"
            # v32.5 §4.3: Report opens a preview (Copy / Print / Download);
            # the download is the explicit "Download .md" action inside it.
            page.click('[data-action="report"]')
            page.wait_for_selector(".wb-report-body", timeout=10000)
            preview = page.text_content(".wb-report-body") or ""
            assert preview.startswith("# ") and "stateHash:" in preview, "markdown report preview is incomplete"
            with page.expect_download() as md:
                page.click('[data-action="download-report"]')
            report = Path(md.value.path()).read_text(encoding="utf-8")
            assert report.startswith("# ") and "stateHash:" in report, "markdown report is incomplete"
            page.click('[data-action="close-report"]')
            page.wait_for_timeout(200)
            with page.expect_download() as cert:
                page.click('[data-action="certificate"]')
            certificate = Path(cert.value.path()).read_text(encoding="utf-8")
            assert "u3ve.certificate/1.0" in certificate and "stateHash" in certificate, "certificate is incomplete"

            page.click('[data-action="new"]')
            page.wait_for_timeout(500)
            page.click('[data-action="aggregate-open"]')
            page.wait_for_selector(".wb-agg-row", timeout=15000)
            page.locator(".wb-agg-row input[type=checkbox]").first.check()
            page.click('[data-action="aggregate-submit"]')
            page.wait_for_function("() => /aggregate/.test(document.querySelector('.wb-status').textContent)", timeout=15000)
            page.wait_for_function("() => document.querySelectorAll('#wb-project option').length >= 3", timeout=15000)

            page.click('[data-action="pin-a"]')
            page.click('[data-action="iface-open"]')
            page.fill("#wb-iface-id", "P_grid")
            page.fill("#wb-iface-domain", "electrical")
            page.fill("#wb-iface-role", "input")
            page.fill("#wb-iface-unit", "MW")
            page.fill("#wb-iface-map", "comp:grid.p")
            page.click('[data-action="iface-submit"]')
            page.wait_for_function("() => /saved|operation refused/.test(document.querySelector('.wb-status').textContent)", timeout=15000)
            # A successful port closes its own sheet; clicking Close would wait
            # on a button that is no longer visible.
            page.wait_for_function("() => document.querySelectorAll('.wb-modal:not([hidden])').length === 0", timeout=15000)
            page.click('[data-action="pin-b"]')
            page.click('[data-action="diff-open"]')
            page.wait_for_selector(".wb-diff-row", timeout=15000)
            assert page.locator(".wb-diff-row").count() >= 1, "diff between the pins is empty"
            page.click('[data-action="close-diff"]')

            page.click('[data-action="fork-open"]')
            page.click('[data-action="fork-blank"]')
            page.wait_for_function("() => document.querySelectorAll('#wb-project option').length >= 4", timeout=15000)
            assert not errors, "page errors: " + "; ".join(errors)
            context.close()
            browser.close()
    print("PASS workbench-e2e · add/commit/reload/toggle/export/xray/aggregate/fork/pin/diff/interface/tabs/nexus/quality")
    return 0


if __name__ == "__main__":
    sys.exit(run())

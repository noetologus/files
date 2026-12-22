#!/usr/bin/env python3
"""Browser E2E for U3VE v4.

Checks the catalog, the simulation-target contract, the surface axis and the
bridge demo. Playwright is optional: when it is not installed the script exits
with a clear SKIP instead of failing the build.
"""
from __future__ import annotations

import contextlib
import http.server
import os
import socket
import socketserver
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D401 - silence the test server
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
        print(f"SKIP e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch()
            except Exception:
                try:
                    browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"))
                except Exception as exc:
                    print(f"SKIP e2e: Chromium for Playwright is not available ({exc.__class__.__name__}).")
                    return 0
            page = browser.new_page(viewport={"width": 1440, "height": 960})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            page.goto(f"{base}/index.html#node=lab&model=explicit-wave", wait_until="networkidle")
            page.wait_for_selector("#catalog .catalog-item", timeout=15000)

            # CAT-03: search by formula fragment.
            page.fill("#catalog-search", "sin")
            page.wait_for_timeout(200)
            count = page.locator("#catalog .catalog-item").count()
            assert count > 0, "catalog search returned no models"
            page.press("#catalog-search", "Escape")

            # CAT-01/02: tree nodes and families are collapsible.
            assert page.locator("#catalog [data-cat-node]").count() >= 4, "catalog has no node headers"
            assert page.locator("#catalog [data-cat-family]").count() > 0, "catalog has no family headers"

            # SIM-01/02/04 and VIZ-01/02: open a sim model.
            page.goto(f"{base}/index.html#node=energy&model=sim-energy-day", wait_until="networkidle")
            page.wait_for_selector("#sim-panel .sim-target", timeout=15000)
            state = page.evaluate("() => ({ surface: U3VE.App.state.sim.surfaceParam, motion: U3VE.App.state.sim.motion, family: U3VE.App.state.analysis.family })")
            assert state["family"] == "sim", "sim-energy-day did not load"
            active = [k for k, v in state["motion"].items() if v]
            assert active and any(k != state["surface"] for k in active), "default motion equals the surface axis"

            # Select a second target and play; both values must move.
            page.locator('[data-target="solarCap"]').check()
            page.locator('[data-target="windCap"]').check()
            before = page.evaluate("() => ({ solarCap: U3VE.App.state.params.solarCap, windCap: U3VE.App.state.params.windCap })")
            page.click('[data-sim="toggle"]')
            page.wait_for_timeout(650)
            page.click('[data-sim="toggle"]')
            after = page.evaluate("() => ({ solarCap: U3VE.App.state.params.solarCap, windCap: U3VE.App.state.params.windCap })")
            assert abs(after["solarCap"] - before["solarCap"]) > 1e-6, "solarCap did not move during Play"
            assert abs(after["windCap"] - before["windCap"]) > 1e-6, "windCap did not move during Play"

            # VIZ-01/03: surface axis selector and baseline ghost exist.
            assert page.locator('[data-sim="surface"]').count() == 1, "surface axis selector is missing"
            page.select_option('[data-sim="surface"]', "windPhase")
            assert page.evaluate("() => U3VE.App.state.sim.surfaceParam") == "windPhase", "surface axis did not change"
            assert page.locator('[data-sim="baseline"]').count() == 1, "baseline toggle is missing"
            holo = page.evaluate("() => U3VE.App.state.result && U3VE.App.state.result.scene && U3VE.App.state.result.scene.holoMeta")
            assert holo and holo.get("deforms") is True, "holoMeta.deforms is false after selecting deforming targets"

            # V6-01: fullscreen keeps the simulation column usable.
            page.goto(f"{base}/index.html#node=energy&model=sim-energy-day", wait_until="networkidle")
            page.wait_for_selector("#sim-panel .sim-target", timeout=15000)
            page.click("#btn-focus")
            page.wait_for_timeout(350)
            assert page.evaluate("() => document.body.classList.contains('stage-focus')"), "focus mode did not activate"
            assert page.evaluate("() => getComputedStyle(document.querySelector('.inspector')).position") == "fixed", "inspector is not fixed in focus mode"
            focus_rect = page.evaluate("() => { const r=document.querySelector('.stage-card').getBoundingClientRect(); return {w:r.width,h:r.height}; }")
            assert focus_rect["w"] > 800 and focus_rect["h"] > 800, f"focus stage is too small: {focus_rect}"
            assert page.locator("#sim-panel .sim-target").count() > 0, "simulation targets disappeared in focus mode"
            page.keyboard.press("Escape")
            page.wait_for_timeout(250)
            assert not page.evaluate("() => document.body.classList.contains('stage-focus')"), "Escape did not leave focus mode"

            # V6-02: the 3D basis can be swapped and the grid can be resized.
            default_basis = page.evaluate("() => U3VE.App.state.sim.basis")
            assert default_basis["y"].startswith("param:"), f"default basis is not parameter-based: {default_basis}"
            page.select_option('[data-basis="x"]', "param:solarCap")
            page.wait_for_timeout(300)
            swapped = page.evaluate("() => ({ basis: U3VE.App.state.sim.basis, axes: U3VE.App.state.result.scene.axes, meta: U3VE.App.state.result.scene.holoMeta })")
            assert swapped["basis"]["x"] == "param:solarCap", "basis X was not applied"
            assert swapped["basis"]["y"] != "param:solarCap", "basis X and Y must differ"
            assert swapped["axes"]["x"].startswith(swapped["meta"]["xDim"]["label"]), "axis label did not follow the basis"
            page.eval_on_selector("#grid-nx", "e => { e.value = 15; e.dispatchEvent(new Event('input', { bubbles: true })); }")
            page.wait_for_timeout(450)
            grid = page.evaluate("() => ({ grid: U3VE.App.state.result.scene.grid, vertices: U3VE.App.state.result.scene.meshes[0].vertices.length })")
            assert grid["grid"]["nx"] == 15, f"grid X was not applied: {grid}"
            assert grid["vertices"] == 15 * grid["grid"]["ny"], "grid node count does not match the surface mesh"

            # V6-03: locale switching is immediate and configurable.
            page.select_option("#locale-select", "ru")
            page.wait_for_timeout(250)
            assert page.evaluate("() => U3VE.App.state.locale") == "ru", "locale did not switch to ru"
            assert "Матрица" in page.text_content("#btn-support"), "Russian topbar translation is missing"
            assert page.text_content('[data-tab="analysis"]') == "Анализ", "Russian tab translation is missing"
            page.select_option("#locale-select", "nl")
            page.wait_for_timeout(250)
            assert "Supportmatrix" in page.text_content("#btn-support"), "Dutch topbar translation is missing"
            page.select_option("#locale-select", "en")
            page.wait_for_timeout(200)
            assert "Support matrix" in page.text_content("#btn-support"), "English topbar translation is missing"
            languages = ["en", "ru", "uk", "de", "fr", "es", "it", "pt", "nl", "pl", "cs", "sk", "hu", "ro", "bg", "el", "hr", "sr", "sl", "sv", "no", "da", "fi", "tr", "et", "lv", "lt", "ga", "mt"]
            for code in languages:
                page.select_option("#locale-select", code)
                page.wait_for_timeout(40)
                assert page.evaluate("() => U3VE.App.state.locale") == code, f"locale did not switch to {code}"
                assert page.input_value("#locale-select") == code, f"selector did not follow {code}"
            page.select_option("#locale-select", "mt")
            page.wait_for_timeout(100)
            page.reload(wait_until="networkidle")
            page.wait_for_timeout(300)
            assert page.input_value("#locale-select") == "mt", "locale did not persist across reload"
            assert page.evaluate("() => U3VE.App.state.locale") == "mt", "state locale did not persist across reload"
            page.select_option("#locale-select", "en")
            page.wait_for_timeout(200)

            # V6-04: Atlas nodes enter the stand without owning the catalog.
            atlas_stats = page.evaluate("() => U3VE.AtlasImport.stats()")
            assert atlas_stats["total"] >= 45, f"atlas fixture is too small: {atlas_stats}"
            page.select_option("[data-node-source]", "atlas:nl-zeeland-hydrogen")
            page.wait_for_timeout(500)
            atlas_state = page.evaluate("() => ({ tree: U3VE.App.state.treeNode, context: U3VE.App.state.context, model: U3VE.App.state.modelId, node: U3VE.App.state.nodeId })")
            assert atlas_state["tree"] == "nl-zeeland-hydrogen", "atlas node was not selected"
            assert atlas_state["context"] == "Zeeland Hydrogen", "atlas context was not applied"
            assert atlas_state["model"] and atlas_state["node"] == "energy", "atlas node did not fall back to the energy model"
            page.click('[data-tab="atlas"]')
            page.wait_for_timeout(250)
            assert page.locator(".atlas-table tbody tr").count() == atlas_stats["total"], "atlas table does not list every node"
            page.locator('[data-act="open-atlas"][data-id="nl-utrecht-grid"]').click()
            page.wait_for_timeout(500)
            assert page.evaluate("() => U3VE.App.state.treeNode") == "nl-utrecht-grid", "atlas table Open did not select the node"

            # V17.1: a selected model that is NOT in the catalog is a legal state, not a crash.
            # The France bridge reaches it two ways: applyConfig replaces nodes and nulls
            # State.modelId, and loadModel/setAtlasNode may name an id the catalog never
            # registered (a stale FR node id, a synth model that failed to persist across the
            # reload). tabAnalysis read U.Catalog.byId[State.modelId].title directly and threw
            # TypeError, killing the Analysis tab immediately after entering the stand from the
            # atlas. No node gate caught it — the crash only exists in a browser, and the e2e
            # harness was green because it never left the catalog's own models selected.
            # Rendered through the real click handler (App exposes renderTab but not tab clicks).
            before = len(errors)
            page.evaluate("() => { U3VE.App.state.modelId = 'fr-RTE-phantom-not-in-catalog'; }")
            page.click('[data-tab="spec"]')
            page.wait_for_timeout(200)
            page.click('[data-tab="analysis"]')
            page.wait_for_timeout(300)
            assert len(errors) == before, f"unknown model id crashed the Analysis tab: {errors[before:]}"
            assert (page.text_content("#tab-panel") or "").strip(), \
                "Analysis panel rendered empty for an unknown model"
            page.evaluate("() => { U3VE.App.state.modelId = null; }")
            page.click('[data-tab="spec"]')
            page.wait_for_timeout(200)
            page.click('[data-tab="analysis"]')
            page.wait_for_timeout(250)
            assert len(errors) == before, f"null model id crashed the Analysis tab: {errors[before:]}"
            assert (page.text_content("#tab-panel") or "").strip(), "empty-state panel is blank"
            page.goto(f"{base}/index.html#node=energy&model=sim-energy-day", wait_until="networkidle")
            page.wait_for_selector("#sim-panel .sim-target", timeout=15000)

            # V6-05: simulation collapses and parameters can be lifted to the top.
            page.goto(f"{base}/index.html#node=energy&model=sim-energy-day", wait_until="networkidle")
            page.wait_for_selector("#sim-panel .sim-target", timeout=15000)
            page.click('[data-card-toggle="sim"]')
            page.wait_for_timeout(200)
            assert page.evaluate("() => document.querySelector('.sim-card').classList.contains('collapsed')"), "simulation card did not collapse"
            assert page.evaluate("() => getComputedStyle(document.querySelector('#sim-panel')).display") == "none", "simulation panel is still visible when collapsed"
            page.click('[data-card-toggle="sim"]')
            page.wait_for_timeout(150)
            page.click("#btn-params-first")
            page.wait_for_timeout(150)
            assert page.evaluate("() => document.querySelector('.inspector').classList.contains('params-first')"), "params-first order was not applied"
            top_controls = page.evaluate("() => document.querySelector('.controls-card').getBoundingClientRect().top")
            top_sim = page.evaluate("() => document.querySelector('.sim-card').getBoundingClientRect().top")
            assert top_controls < top_sim, "parameters card was not moved above the simulation card"
            page.evaluate("() => { document.querySelector('.workspace').scrollTop = 360; document.querySelector('.workspace').dispatchEvent(new Event('scroll')); }")
            page.wait_for_timeout(250)
            assert page.evaluate("() => document.body.classList.contains('sim-compact')"), "scroll did not compact the simulation block"

            # CAT-06: favorite toggle does not change the selected model.
            page.goto(f"{base}/index.html#node=lab&model=explicit-wave", wait_until="networkidle")
            page.wait_for_selector("#catalog .catalog-item", timeout=15000)
            model_before = page.evaluate("() => U3VE.App.state.modelId")
            page.locator('[data-fav="explicit-wave"]').first.click()
            page.wait_for_timeout(150)
            assert page.evaluate("() => U3VE.App.state.modelId") == model_before, "favorite click changed the model"
            assert page.evaluate("() => U3VE.App.state.catalog.favorites.includes('explicit-wave')"), "favorite was not stored"

            # INT-01: embed hides the rail; embed+catalog shows it.
            page.goto(f"{base}/index.html?embed=1#node=energy&model=sim-energy-day", wait_until="networkidle")
            assert page.evaluate("() => getComputedStyle(document.querySelector('.rail')).display") == "none", "embed mode did not hide the rail"
            page.goto(f"{base}/index.html?embed=1&catalog=1#node=energy&model=sim-energy-day", wait_until="networkidle")
            assert page.evaluate("() => getComputedStyle(document.querySelector('.rail')).display") != "none", "embed+catalog did not show the rail"
            assert page.locator("#catalog .catalog-item").count() > 0, "embed+catalog has no models"

            # INT-06: the demo host talks to the stand through the bridge.
            page.goto(f"{base}/integration-demo.html", wait_until="networkidle")
            page.click('[data-open="energy"]')
            page.wait_for_function("() => document.getElementById('live-state').getAttribute('data-ready') === '1'", timeout=20000)
            page.wait_for_function("() => document.getElementById('live-state').textContent.indexOf('surface:') >= 0", timeout=20000)
            live = page.text_content("#live-state")
            assert "sim-energy-day" in live, "bridge demo did not receive u3ve:state"
            assert "surface:" in live, "bridge demo state has no surfaceParam"

            # INT-02: <u3ve-stand> mounts, fires ready and accepts commands.
            custom = page.evaluate(
                """async () => {
                    U3VE.Bridge.defineElement();
                    const el = document.createElement('u3ve-stand');
                    el.setAttribute('src', 'u3ve-standalone.html');
                    el.setAttribute('node', 'energy');
                    el.setAttribute('model', 'sim-energy-day');
                    el.setAttribute('height', '300px');
                    document.body.appendChild(el);
                    const ready = await new Promise((res) => {
                      el.addEventListener('u3ve-ready', (e) => res(e.detail), { once: true });
                      setTimeout(() => res(null), 20000);
                    });
                    if (!ready) return { ready: false };
                    const state = await new Promise((res) => {
                      const handler = (e) => {
                        if (e.detail && e.detail.motion && e.detail.motion.solarCap === true) {
                          el.removeEventListener('u3ve-state', handler); res(e.detail);
                        }
                      };
                      el.addEventListener('u3ve-state', handler);
                      el.setMotion({ solarCap: true });
                      setTimeout(() => res(null), 8000);
                    });
                    return { ready: true, state: !!state, motion: state && state.motion, surface: state && state.surfaceParam };
                }"""
            )
            assert custom["ready"], "custom element did not fire u3ve-ready"
            assert custom["state"], "custom element did not report a state after setMotion"
            assert custom["motion"].get("solarCap") is True, "custom element setMotion did not reach the stand"
            assert custom["surface"], "custom element state has no surfaceParam"

            # INT-03: the EH3 adapter maps a host path to a node and model.
            page.add_script_tag(url=f"{base}/assets/integration/energyholland3.js")
            ctx = page.evaluate("() => U3VE.EH3.fromSiteContext({ path: '/energy/storage', search: '', title: 'Storage' })")
            assert ctx["node"] == "energy", f"EH3 resolved node {ctx['node']}"
            assert ctx["model"] == "sim-energy-storage", f"EH3 resolved model {ctx['model']}"

            # UNI-01: a host can replace the catalog with custom datasets/nodes,
            # brand the stand, theme it and hide features through one config.
            page.goto(f"{base}/universal-demo.html", wait_until="load")
            page.wait_for_function("() => window.northwind && window.northwind.ready", timeout=20000)
            page.wait_for_function(
                "() => { var f=document.querySelector('#u3ve iframe'); return f && f.contentWindow.U3VE && f.contentWindow.U3VE.App && f.contentWindow.U3VE.App.state.modelId==='sales-monthly'; }",
                timeout=20000,
            )
            brand = page.evaluate("() => document.querySelector('#u3ve iframe').contentDocument.querySelector('.wordmark').textContent.trim()")
            assert "NORTHWIND" in brand, f"universal brand not applied: {brand}"
            models = page.evaluate("() => document.querySelector('#u3ve iframe').contentWindow.U3VE.Catalog.models.map(m=>m.id)")
            assert models == ["explicit-wave", "sales-monthly", "ops-load"], f"universal models: {models}"
            nodes = page.evaluate("() => document.querySelector('#u3ve iframe').contentWindow.U3VE.Nodes.list.map(n=>n.id)")
            assert nodes == ["sales", "ops", "math"], f"universal nodes: {nodes}"
            accent = page.evaluate("() => getComputedStyle(document.querySelector('#u3ve iframe').contentDocument.documentElement).getPropertyValue('--cyan').trim()")
            assert accent == "#7ef0b0", f"universal theme accent: {accent}"
            xlabels = page.evaluate("() => document.querySelector('#u3ve iframe').contentWindow.U3VE.App.state.result.views[0].xLabels")
            assert xlabels[:2] == ["Jan", "Feb"], f"universal categorical x labels: {xlabels}"
            assert page.evaluate("() => document.querySelector('#u3ve iframe').contentDocument.querySelector('[data-tab=experiments]').style.display") == "none"
            assert page.evaluate("() => getComputedStyle(document.querySelector('#u3ve iframe').contentDocument.querySelector('#btn-compose')).display") == "none"

            page.click('[data-scene="ops"]')
            page.wait_for_function("() => document.querySelector('#u3ve iframe').contentWindow.U3VE.App.state.modelId==='ops-load'", timeout=10000)
            page.click('[data-scene="math"]')
            page.wait_for_function("() => document.querySelector('#u3ve iframe').contentWindow.U3VE.App.state.modelId==='explicit-wave'", timeout=10000)
            page.select_option("#theme-select", "paper")
            page.wait_for_timeout(400)
            assert page.evaluate("() => getComputedStyle(document.querySelector('#u3ve iframe').contentDocument.documentElement).getPropertyValue('--bg').trim()") == "#f6f1e7"
            page.click("#catalog")
            page.wait_for_timeout(250)
            assert page.evaluate("() => getComputedStyle(document.querySelector('#u3ve iframe').contentDocument.querySelector('.rail')).display") == "none"
            page.click("#reload")
            page.wait_for_function("() => document.querySelector('#u3ve iframe').contentWindow.U3VE.App.state.modelId==='sales-monthly'", timeout=10000)

            assert not errors, "page errors: " + "; ".join(errors)
            browser.close()

    print("E2E PASSED: v11 themes, focus, basis, grid, 29 locales, persistence, Atlas, bridge and universal config")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(run())
    except AssertionError as exc:
        print(f"E2E FAILED: {exc}")
        raise SystemExit(1)

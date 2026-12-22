#!/usr/bin/env python3
"""Click-through audit of the stand's visible controls.

The audit is deliberately state-aware: it opens the simulation model, then
exercises topbar actions, tabs, node/model pickers, stage modes, simulation
controls, grid/basis controls, language selection, Atlas nodes, inspector
collapse/reorder and workspace actions. Every click must leave the page free of
JavaScript errors. Downloads are cancelled; modals are closed after opening.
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
    handler = lambda *a, **k: QuietHandler(*a, directory=str(ROOT), **k)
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
        print(f"SKIP ui-audit: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch()
            except Exception:
                browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"))
            page = browser.new_page(viewport={"width": 1440, "height": 960})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("download", lambda d: d.cancel())
            page.goto(f"{base}/index.html#node=energy&model=sim-energy-day", wait_until="networkidle")
            page.wait_for_selector("#sim-panel .sim-target", timeout=15000)
            clicked: list[str] = []

            def click(name: str, selector: str, required: bool = False) -> None:
                loc = page.locator(selector).first
                try:
                    if loc.count() == 0:
                        if required:
                            raise AssertionError(f"{name}: missing {selector}")
                        return
                    if not loc.is_visible():
                        if required:
                            raise AssertionError(f"{name}: hidden {selector}")
                        return
                    loc.click(timeout=2500)
                    clicked.append(name)
                    page.wait_for_timeout(90)
                    if page.locator("#modal.open").count():
                        page.keyboard.press("Escape")
                        page.wait_for_timeout(80)
                except Exception as exc:
                    if required:
                        raise AssertionError(f"{name}: {exc}") from exc

            def set_range(name: str, selector: str, value: str) -> None:
                page.eval_on_selector(selector, "(e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }", value)
                clicked.append(name)
                page.wait_for_timeout(120)

            # Accessibility: modal focus trap and restoration.
            page.click("#btn-support")
            page.wait_for_timeout(120)
            if not page.evaluate("document.activeElement && document.activeElement.closest('#modal')"):
                raise AssertionError("support modal did not receive focus")
            page.keyboard.press("Tab")
            page.keyboard.press("Tab")
            if not page.evaluate("document.activeElement && document.activeElement.closest('#modal')"):
                raise AssertionError("Tab escaped the support modal")
            page.keyboard.press("Escape")
            page.wait_for_timeout(120)
            if page.locator("#modal.open").count():
                raise AssertionError("Escape did not close the support modal")
            if page.evaluate("document.activeElement && document.activeElement.id") != "btn-support":
                raise AssertionError("focus was not restored to the support button")

            # Data modal: focus trap, tab semantics and Escape.
            page.click("#btn-data")
            page.wait_for_timeout(120)
            if not page.evaluate("document.activeElement && document.activeElement.closest('#data-modal')"):
                raise AssertionError("data modal did not receive focus")
            if page.locator('[data-data-tab="upload"]').get_attribute("aria-selected") != "true":
                raise AssertionError("data tab aria-selected is missing")
            page.keyboard.press("ArrowRight")
            if page.locator('[data-data-tab="url"]').get_attribute("aria-selected") != "true":
                raise AssertionError("data tab arrow navigation failed")
            page.keyboard.press("Escape")
            page.wait_for_timeout(120)
            if page.locator("#data-modal.open").count():
                raise AssertionError("Escape did not close the data modal")
            if page.evaluate("document.activeElement && document.activeElement.id") != "btn-data":
                raise AssertionError("focus was not restored to the data button")

            if not page.locator("#scene3d[aria-label]").count():
                raise AssertionError("3D canvas has no accessible label")
            if page.locator("#toast").get_attribute("role") != "status":
                raise AssertionError("toast is not a live status region")

            # Topbar actions.
            click("support", "#btn-support", True)
            click("architecture", "#btn-arch", True)
            click("compose", "#btn-compose", True)

            # Stage controls.
            for mode in ("solid", "wire"):
                click(f"stage-{mode}", f'[data-mode="{mode}"]')
            click("stage-auto", "#btn-auto")
            click("stage-reset-cam", "#btn-reset-cam")
            click("stage-focus-on", "#btn-focus")
            click("stage-focus-off", "#btn-focus")

            # Tabs.
            for tab in ("analysis", "plan", "spec", "validation", "dependencies", "experiments", "atlas"):
                click(f"tab-{tab}", f'[data-tab="{tab}"]', True)

            # Base nodes and model picker.
            for node in ("mobility", "heat", "lab", "energy"):
                click(f"node-{node}", f'[data-node="{node}"]', True)
            page.select_option("[data-node-model]", "sim-energy-day")
            clicked.append("model-select")

            # Simulation controls.
            click("sim-play", '[data-sim="toggle"]', True)
            click("sim-pause", '[data-sim="toggle"]', True)
            click("sim-step", '[data-sim="step"]', True)
            click("sim-reset", '[data-sim="reset"]', True)
            for mode in ("all", "none", "invert"):
                click(f"target-{mode}", f'[data-target-mode="{mode}"]')
            page.locator('[data-target="solarCap"]').check()
            page.locator('[data-target="windCap"]').check()
            clicked.extend(["target-solar", "target-wind"])
            page.select_option('[data-sim="surface"]', "windPhase")
            clicked.append("surface-axis")
            page.locator('[data-sim="baseline"]').check()
            clicked.append("baseline")
            set_range("holo-grid-density", "#holo-gridDensity", "64")
            set_range("holo-grid-opacity", "#holo-gridOpacity", "0.4")
            set_range("holo-surface-alpha", "#holo-surfaceOpacity", "0.7")
            set_range("grid-nx", "#grid-nx", "21")
            set_range("grid-ny", "#grid-ny", "9")
            set_range("grid-chart", "#grid-chart", "91")

            # Basis controls.
            page.select_option('[data-basis="x"]', "param:solarCap")
            page.select_option('[data-basis="y"]', "time")
            page.select_option('[data-basis="z"]', "out:gas")
            clicked.extend(["basis-x", "basis-y", "basis-z"])
            click("basis-reset", "[data-basis-reset]", True)

            # Language selector.
            for lang in ("ru", "nl", "en"):
                page.select_option("#locale-select", lang)
                clicked.append(f"locale-{lang}")
                page.wait_for_timeout(80)

            # Atlas node source and tab action.
            page.select_option("[data-node-source]", "atlas:nl-zeeland-hydrogen")
            clicked.append("atlas-source")
            page.wait_for_timeout(300)
            click("tab-atlas-again", '[data-tab="atlas"]', True)
            click("atlas-open", '[data-act="open-atlas"][data-id="nl-utrecht-grid"]', True)

            # Inspector collapse/order.
            for key in ("sim", "controls", "indicators", "plan"):
                click(f"collapse-{key}", f'[data-card-toggle="{key}"]', True)
                click(f"expand-{key}", f'[data-card-toggle="{key}"]', True)
            click("params-first", "#btn-params-first", True)
            click("params-first-off", "#btn-params-first", True)

            # Workspace actions.
            click("save-experiment", "#btn-save", True)
            click("export-scene", "#btn-export", True)
            click("reset-model", "#btn-reset", True)

            # Catalog controls.
            page.fill("#catalog-search", "wave")
            page.press("#catalog-search", "Escape")
            clicked.append("catalog-search")
            for flt in ("sim", "math", "all"):
                click(f"filter-{flt}", f'[data-filter="{flt}"]', True)
            click("favorite", '[data-fav="explicit-wave"]')

            # Mobile catalog must be vertically scrollable, never a clipped row.
            mobile = browser.new_page(viewport={"width": 390, "height": 844})
            mobile.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            mobile.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            mobile_errors: list[str] = []
            mobile.on("pageerror", lambda e: mobile_errors.append(str(e)))
            mobile.goto(f"{base}/index.html", wait_until="networkidle")
            mobile.wait_for_timeout(300)
            overflow = mobile.locator(".catalog").evaluate("(e) => e.scrollWidth - e.clientWidth")
            if overflow > 2:
                raise AssertionError(f"mobile catalog overflows horizontally by {overflow}px")
            if mobile.locator(".catalog .catalog-item").first.bounding_box()["width"] < 120:
                raise AssertionError("mobile catalog items are too narrow to read")
            mobile.close()
            if mobile_errors:
                errors.extend(mobile_errors)

            if errors:
                print("UI AUDIT FAILED: page errors: " + "; ".join(errors))
                return 1
            print(f"UI AUDIT PASSED · {len(clicked)} controls exercised, 0 page errors, modal focus, tabs and mobile catalog")
            browser.close()
            return 0


if __name__ == "__main__":
    try:
        raise SystemExit(run())
    except AssertionError as exc:
        print(f"UI AUDIT FAILED: {exc}")
        raise SystemExit(1)

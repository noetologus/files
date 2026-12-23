#!/usr/bin/env python3
"""Mathesis LLM panel — browser gate.

The v29.4 panel shipped a provider list, a Test button and a Deep parse button,
and all three were dead: the two connector modules were mode 0600, so a web
server owned by another user answered 403, `U.MathesisLLM` was undefined and
`init()` returned without a word. A headless unit test cannot see that, so this
gate drives the real page against a real endpoint:

1. the panel opens and the provider list is populated (a 403 leaves it empty);
2. a named connection is saved, survives a reload and can be deleted;
3. Test connection reaches the endpoint and reports CONNECTED;
4. Deep parse sends the task envelope, verifies the quotes and moves the ladder,
   and "Back to the offline run" restores the local report.

Optional Playwright; prints SKIP when unavailable. Exits 1 only on a failure.
"""
from __future__ import annotations

import contextlib
import http.server
import json
import os
import socket
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

TEXT = (
    "The North CHP runs a gas turbine GT1 that feeds the city grid. "
    "The gas unit P_gas covers the peak. "
    "Wind adds to the balance P_wind. "
    "Demand P_load is 12.5 MW. "
    "The grid operator limits the gas unit P_gas to 18 MW."
)

ANSWER = {
    "schema": "u3ve.mathesis.llm-payload/1.2",
    "entities": [{"name": "GT1", "class": "process", "quote": "a gas turbine GT1", "reason": "the unit"}],
    "symbols": [
        {"id": "P_gas", "label": "gas power", "unit": "MW", "role": "independent", "sort": "quantity", "pos": "noun", "unit_known": True, "quote": "The gas unit P_gas covers the peak."},
        {"id": "P_wind", "label": "wind power", "unit": "MW", "role": "independent", "sort": "quantity", "pos": "noun", "unit_known": True, "quote": "Wind adds to the balance P_wind."},
        {"id": "P_load", "label": "demand", "unit": "MW", "role": "parameter", "sort": "quantity", "pos": "noun", "unit_known": True, "value": 12.5, "quote": "Demand P_load is 12.5 MW."},
        {"id": "P_total", "label": "balance", "unit": "MW", "role": "output", "sort": "quantity", "pos": "noun", "unit_known": True, "quote": "Wind adds to the balance P_wind."},
        {"id": "GT1", "label": "gas turbine", "unit": "", "role": "constant", "sort": "asset", "pos": "noun", "unit_known": False, "quote": "a gas turbine GT1"},
        {"id": "grid", "label": "city grid", "unit": "", "role": "constant", "sort": "place", "pos": "noun", "unit_known": False, "quote": "feeds the city grid"},
    ],
    "relations": [
        {"from": "GT1", "to": "P_gas", "sign": 1, "kind": "supplies", "quote": "a gas turbine GT1"},
        {"from": "P_wind", "to": "P_total", "sign": 1, "kind": "increases", "quote": "Wind adds to the balance P_wind."},
        {"from": "P_load", "to": "P_total", "sign": -1, "kind": "reduces", "quote": "Demand P_load is 12.5 MW."},
    ],
    "equations": [{"id": "e1", "lhs": "P_total", "rhs": "P_wind + P_gas - P_load", "law": "balance", "quote": "Wind adds to the balance P_wind."}],
    "constraints": [{"id": "c1", "lhs": "P_gas", "op": "<=", "rhs": "18", "quote": "limits the gas unit P_gas to 18 MW"}],
    "refusals": [{"code": "TEXT-AMBIGUOUS", "construct": "efficiency", "why": "no curve", "unlock": "what is eta at part load?"}],
    "notes": ["no efficiency curve"],
}


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class StaticServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


class Forbidden(Static):
    """The v29.4 production failure: a web server that may not read the two
    connector modules answers 403, and the panel must say so instead of
    rendering an empty provider list and a button that does nothing."""

    def do_GET(self):
        if "mathesis/llm-" in self.path:
            self.send_response(403)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        super().do_GET()


class Missing(Static):
    """An archive without the connector, or a path typo: the files answer 404."""

    def do_GET(self):
        if "mathesis/llm-" in self.path:
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        super().do_GET()


class MockLLM(http.server.BaseHTTPRequestHandler):
    requests: list = []

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def _json(self, obj):
        raw = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self._cors()
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        # This mock stands in for tools/llm-relay.py, so it answers the relay's
        # liveness contract; otherwise the panel correctly reports a dead relay.
        # It deliberately has no /models: the mock answers any model id, and a
        # fake list would make the strict model gate refuse that id.
        if self.path.split("?")[0].rstrip("/").endswith("/__relay"):
            self._json({"ok": True, "relay": "u3ve.llm-relay/1.0", "target": self.headers.get("X-LLM-Target") or "mock",
                        "port": 0, "allowed": [], "aliases": {}})
            return
        self.send_error(404)

    def do_POST(self):
        length = int(self.headers.get("content-length") or 0)
        body = self.rfile.read(length).decode("utf-8", "replace")
        try:
            parsed = json.loads(body)
        except Exception:
            parsed = {}
        MockLLM.requests.append({"path": self.path, "body": parsed})
        prompt = json.dumps(parsed)
        content = "ready" if "single word ready" in prompt else json.dumps(ANSWER)
        raw = json.dumps({"choices": [{"message": {"content": content}}], "usage": {"total_tokens": 7}}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self._cors()
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *args):
        pass


class MockServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


@contextlib.contextmanager
def serve(handler_cls, directory=None):
    port = free_port()
    if directory:
        handler = lambda *a, **k: handler_cls(*a, directory=directory, **k)  # noqa: E731
    else:
        handler = handler_cls
    httpd = MockServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield port
    finally:
        httpd.shutdown()
        httpd.server_close()


def launch(pw):
    try:
        return pw.chromium.launch()
    except Exception:
        return pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"), args=["--no-sandbox"])


def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        print(f"SKIP llm-panel: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    checks: list[tuple[str, bool, str]] = []

    def check(name, ok, detail=""):
        checks.append((name, bool(ok), str(detail)))

    with serve(Static, str(ROOT)) as site_port, serve(MockLLM) as llm_port:
        base = f"http://127.0.0.1:{site_port}"
        endpoint = f"http://127.0.0.1:{llm_port}/v1"
        with sync_playwright() as pw:
            browser = launch(pw)
            page = browser.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
            page.goto(base + "/mathesis.html", wait_until="load", timeout=30000)
            page.wait_for_timeout(600)

            check("connector-loaded", page.evaluate("() => typeof window.U3VE?.MathesisLLM === 'object'"),
                  page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent"))
            page.click("#mg-llm-panel summary")
            page.wait_for_timeout(150)
            options = page.evaluate("() => document.querySelector('#mg-llm-provider')?.options.length || 0")
            check("provider-menu-populated", options >= 8, options)

            page.fill("#mg-llm-name", "North CHP · mock")
            page.select_option("#mg-llm-provider", "custom")
            page.fill("#mg-llm-base", endpoint)
            page.fill("#mg-llm-model", "mock-model")
            page.fill("#mg-llm-key", "sk-test-123456789")
            page.dispatch_event("#mg-llm-key", "change")
            page.wait_for_timeout(150)
            stored = page.evaluate("() => localStorage.getItem('u3ve.mathesis.llm')")
            check("config-saved", stored and "mock-model" in stored, stored)
            check("key-not-in-local", "sk-test-123456789" not in (stored or ""), stored)
            key_tab = page.evaluate("() => { const L = window.U3VE.MathesisLLM; const c = L.normalizeConfig({ name: 'North CHP · mock', provider: 'custom', baseUrl: 'http://127.0.0.1', model: 'mock-model' }); return sessionStorage.getItem(L.keySlot(c)); }")
            check("key-in-tab-slot", key_tab == "sk-test-123456789", key_tab)

            page.click("#mg-llm-save")
            page.wait_for_timeout(150)
            names = page.evaluate("() => [...document.querySelectorAll('#mg-llm-saved option')].map(o => o.value)")
            check("profile-listed", "North CHP · mock" in names, names)

            page.click("#mg-llm-test")
            page.wait_for_timeout(1200)
            status = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            check("test-connected", "CONNECTED" in status and "North CHP" in status, status)

            page.reload(wait_until="load")
            page.wait_for_timeout(600)
            page.click("#mg-llm-panel summary")
            page.wait_for_timeout(150)
            name_after = page.evaluate("() => document.querySelector('#mg-llm-name')?.value || ''")
            names_after = page.evaluate("() => [...document.querySelectorAll('#mg-llm-saved option')].map(o => o.value)")
            check("name-survives-reload", name_after == "North CHP · mock", name_after)
            check("profile-survives-reload", "North CHP · mock" in names_after, names_after)
            check("endpoint-survives-reload", page.evaluate("() => document.querySelector('#mg-llm-base')?.value") == endpoint,
                  page.evaluate("() => document.querySelector('#mg-llm-base')?.value"))

            before = page.evaluate("() => window.U3VE.MathesisUI.getReport()?.ladder?.level ?? null")
            page.fill("#mg-text", TEXT)
            page.click("#mg-run")
            page.wait_for_timeout(800)
            offline = page.evaluate("() => window.U3VE.MathesisUI.getReport()?.ladder?.level ?? null")
            page.click("#mg-deep-llm")
            page.wait_for_timeout(1500)
            deep = page.evaluate("() => document.querySelector('#mg-deep-status')?.textContent || ''")
            after = page.evaluate("() => window.U3VE.MathesisUI.getReport()?.ladder?.level ?? null")
            check("deep-parse-ran", "→" in deep, deep)
            check("deep-parse-moved-ladder", isinstance_level(after) and isinstance_level(offline) and after >= offline,
                  f"offline={offline} llm={after}")
            check("deep-parse-verified-quotes", "quote(s) verified" in deep and "no verified quotes" not in deep, deep)
            evidence = page.evaluate("() => window.U3VE.MathesisUI.getReport()?.llm?.evidence || null")
            check("evidence-recorded", bool(evidence) and evidence.get("verified", 0) > 0, evidence)

            envelope = next((r["body"] for r in MockLLM.requests if "llm-task/1.1" in json.dumps(r["body"])), None)
            check("task-envelope-sent", envelope is not None, len(MockLLM.requests))
            if envelope:
                message = envelope["messages"][-1]["content"]
                check("task-carries-ladder", "llm-task/1.1" in message and "\"ladder\"" in message, message[:120])
                check("task-key-absent", "sk-test-123456789" not in json.dumps(envelope), "key must not travel in the body")

            check("restore-visible", page.evaluate("() => !document.querySelector('#mg-llm-restore')?.hidden"))
            page.click("#mg-llm-restore")
            page.wait_for_timeout(300)
            restored = page.evaluate("() => window.U3VE.MathesisUI.getReport()?.ladder?.level ?? null")
            check("restore-returns-offline", restored == offline, f"{restored} vs {offline}")

            page.click("#mg-llm-panel summary") if page.evaluate("() => !document.querySelector('#mg-llm-panel')?.open") else None
            page.wait_for_timeout(100)
            page.select_option("#mg-llm-saved", "North CHP · mock")
            page.click("#mg-llm-delete")
            page.wait_for_timeout(150)
            names_end = page.evaluate("() => [...document.querySelectorAll('#mg-llm-saved option')].map(o => o.value)")
            check("profile-deleted", "North CHP · mock" not in names_end, names_end)

            # The direct Qwen preset must reach the endpoint without the
            # pre-network proxy guard; Token Plan remains a separate,
            # proxy-required preset.
            page.fill("#mg-llm-name", "Qwen direct")
            page.select_option("#mg-llm-provider", "qwen")
            page.fill("#mg-llm-base", endpoint)
            page.fill("#mg-llm-model", "qwen-flash")
            page.fill("#mg-llm-key", "sk-qwen-test")
            page.fill("#mg-llm-proxy", "")
            page.click("#mg-llm-test")
            page.wait_for_timeout(1200)
            direct_status = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            check("qwen-direct-connected", "CONNECTED" in direct_status, direct_status)

            page.fill("#mg-llm-base", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1")
            page.fill("#mg-llm-proxy", endpoint)
            page.click("#mg-llm-test")
            page.wait_for_timeout(1200)
            relay_status = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            check("qwen-relay-connected", "CONNECTED" in relay_status, relay_status)
            relay_req = next((r for r in MockLLM.requests if r["path"].endswith("/chat/completions")), None)
            check("qwen-relay-path", relay_req is not None, len(MockLLM.requests))

            page.select_option("#mg-llm-provider", "qwen-token-plan")
            page.fill("#mg-llm-proxy", "")
            page.click("#mg-llm-test")
            page.wait_for_timeout(400)
            token_status = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            check("qwen-token-plan-blocked", "LLM-CORS-PROXY-REQUIRED" in token_status, token_status)

            real_errors = [e for e in errors if "favicon" not in e]
            check("no-page-errors", not real_errors, real_errors[:3])
            browser.close()

    with serve(Forbidden, str(ROOT)) as bad_port:
        with sync_playwright() as pw:
            browser = launch(pw)
            page = browser.new_page()
            page.goto(f"http://127.0.0.1:{bad_port}/mathesis.html", wait_until="load", timeout=30000)
            page.wait_for_timeout(700)
            text = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            deep = page.evaluate("() => document.querySelector('#mg-deep-status')?.textContent || ''")
            disabled = page.evaluate("() => ['mg-llm-test', 'mg-llm-save', 'mg-deep-llm'].map(id => document.getElementById(id)?.disabled)")
            check("403-panel-explains", "connector not" in text and "403" in text, text)
            check("403-deep-says-offline", "missing" in deep and "offline" in deep, deep)
            page.click("#mg-llm-panel summary")
            before = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            page.click("#mg-llm-test")
            page.wait_for_timeout(800)
            after = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            check("403-click-answers", after and ("403" in after or "not" in after.lower()), f"before={before!r} after={after!r}")
            browser.close()

    # --- every shipped shape of the page, not just the root page over http ----
    # v29.5 shipped a panel that passed the check above and was still dead in the
    # artifacts people actually open: the single-file bundle and a double-clicked
    # file. The gate now drives each shape and refuses silence on every one.
    with serve(Static, str(ROOT)) as shape_port:
        shapes = [
            ("root-http", f"http://127.0.0.1:{shape_port}/mathesis.html"),
            ("standalone-http", f"http://127.0.0.1:{shape_port}/u3ve-mathesis-standalone.html"),
            ("dist-http", f"http://127.0.0.1:{shape_port}/dist/mathesis.html"),
            ("root-file", (ROOT / "mathesis.html").as_uri()),
            ("standalone-file", (ROOT / "u3ve-mathesis-standalone.html").as_uri()),
        ]
        for label, url in shapes:
                with sync_playwright() as pw:
                    browser = launch(pw)
                    page = browser.new_page()
                    try:
                        page.goto(url, wait_until="load", timeout=30000)
                        page.wait_for_timeout(900)
                        stamp = page.evaluate("() => document.querySelector('#mg-llm-stamp')?.textContent || ''")
                        options = page.evaluate("() => document.querySelectorAll('#mg-llm-provider option').length")
                        page.click("#mg-llm-panel summary")
                        page.wait_for_timeout(150)
                        page.fill("#mg-llm-model", "gpt-4o-mini")
                        page.fill("#mg-llm-key", "sk-shape-test")
                        page.dispatch_event("#mg-llm-key", "change")
                        page.wait_for_timeout(120)
                        before = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                        page.click("#mg-llm-test")
                        page.wait_for_timeout(2500)
                        after = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                        page.click("#mg-llm-clear")
                        page.wait_for_timeout(250)
                        forgotten = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                        check(f"{label}-stamp-ready", "ready" in stamp and "NOT" not in stamp, stamp)
                        check(f"{label}-providers", options >= 8, options)
                        check(f"{label}-test-reacts", after and after != before, f"before={before!r} after={after!r}")
                        check(f"{label}-forget-reacts", "forgotten" in forgotten, forgotten)
                    except Exception as exc:
                        check(f"{label}-drives", False, f"{exc.__class__.__name__}: {exc}")
                    browser.close()

    # --- the self-test page: the tool a user runs when nothing happens -------
    with serve(Static, str(ROOT)) as ok_port:
        with sync_playwright() as pw:
            browser = launch(pw)
            page = browser.new_page()
            page.goto(f"http://127.0.0.1:{ok_port}/llm-selftest.html", wait_until="load", timeout=30000)
            page.wait_for_timeout(1800)
            rows = page.evaluate("() => [...document.querySelectorAll('#rows tr')].map(r => [r.children[1]?.textContent, r.children[0]?.textContent, r.children[2]?.textContent])")
            fails = [r for r in rows if r[0] == "FAIL"]
            check("selftest-healthy-no-fail", rows and not fails, fails[:3])
            check("selftest-registers-modules",
                  any("U.MathesisLLM" == r[1] and r[0] == "PASS" for r in rows) and
                  any("U.MathesisLLMUI" == r[1] and r[0] == "PASS" for r in rows), rows)
            browser.close()

    with serve(Forbidden, str(ROOT)) as bad_port:
        with sync_playwright() as pw:
            browser = launch(pw)
            page = browser.new_page()
            page.goto(f"http://127.0.0.1:{bad_port}/llm-selftest.html", wait_until="load", timeout=30000)
            page.wait_for_timeout(1500)
            rows = page.evaluate("() => [...document.querySelectorAll('#rows tr')].map(r => [r.children[1]?.textContent, r.children[0]?.textContent, r.children[2]?.textContent])")
            file_rows = [r for r in rows if r[1] and r[1].startswith("assets/mathesis/llm-")]
            check("selftest-403-names-status", len(file_rows) == 2 and all(r[0] == "FAIL" and "403" in r[2] for r in file_rows), file_rows)
            browser.close()

    with serve(Missing, str(ROOT)) as miss_port:
        with sync_playwright() as pw:
            browser = launch(pw)
            page = browser.new_page()
            page.goto(f"http://127.0.0.1:{miss_port}/mathesis.html", wait_until="load", timeout=30000)
            page.wait_for_timeout(1200)
            stamp = page.evaluate("() => document.querySelector('#mg-llm-stamp')?.textContent || ''")
            before = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            page.click("#mg-llm-panel summary")
            page.click("#mg-llm-test")
            page.wait_for_timeout(900)
            after = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
            check("404-stamp-says-not-initialised", "NOT initialised" in stamp, stamp)
            check("404-click-is-never-silent", bool(after) and ("404" in after or "not" in after.lower()),
                  f"before={before!r} after={after!r}")
            browser.close()

    failed = [c for c in checks if not c[1]]
    for name, ok, detail in checks:
        print(("ok   " if ok else "FAIL ") + name + ("" if ok else " :: " + detail))
    print(f"\n{len(checks) - len(failed)}/{len(checks)} checks passed")
    return 1 if failed else 0


def isinstance_level(value) -> bool:
    return isinstance(value, int)


if __name__ == "__main__":
    sys.exit(main())

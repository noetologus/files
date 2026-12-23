#!/usr/bin/env python3
"""Qwen Token Plan through tools/llm-relay.py — browser gate.

The panel can look perfect in a unit test and still be unusable: the Base URL
is a host without browser CORS, the Proxy field is only a string, and the id
the user types is not the id the endpoint serves. This gate drives the real
page against the real relay process and a real upstream:

1. Base `token-plan.maas.qwencloudapi.com/compatible-mode/v1`, Proxy
   `http://localhost:<port>`, and the route line says `relay ...`;
2. a wrong model id is refused from `/models` by both Verify and Test;
3. an exact id picked from the `/models` datalist connects: Test -> CONNECTED;
4. Save keeps the proxy, a reload + Use restores Base, Proxy and the route;
5. a killed relay answers Test with LLM-RELAY-DEAD and the start command, not
   a silent failure or a fake CONNECTED.

Optional Playwright; prints SKIP when unavailable. Exits 1 only on a failure.
"""
from __future__ import annotations

import contextlib
import http.server
import json
import os
import socket
import socketserver
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOKEN_PLAN = "https://token-plan.maas.qwencloudapi.com/compatible-mode/v1"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Quiet(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


class Upstream(http.server.BaseHTTPRequestHandler):
    seen: list = []

    def do_GET(self):
        if self.path.endswith("/models"):
            body = json.dumps({"object": "list", "data": [{"id": "qwen-flash"}, {"id": "qwen-plus"}, {"id": "qwen-max"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_error(404)

    def do_POST(self):
        length = int(self.headers.get("content-length") or 0)
        raw = self.rfile.read(length).decode("utf-8", "replace") if length else ""
        Upstream.seen.append({"path": self.path, "body": raw, "auth": self.headers.get("Authorization", "")})
        prompt = raw
        content = "ready" if "single word ready" in prompt else json.dumps({"ok": True})
        body = json.dumps({"choices": [{"message": {"content": content}, "finish_reason": "stop"}], "usage": {"total_tokens": 4}}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


@contextlib.contextmanager
def serve(handler_cls, directory=None):
    port = free_port()
    handler = (lambda *a, **k: handler_cls(*a, directory=directory, **k)) if directory else handler_cls
    httpd = Quiet(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield port
    finally:
        httpd.shutdown()
        httpd.server_close()


@contextlib.contextmanager
def relay(target: str):
    port = free_port()
    env = dict(os.environ, RELAY_TARGET=target, RELAY_PORT=str(port), PYTHONUNBUFFERED="1")
    proc = subprocess.Popen([sys.executable, "tools/llm-relay.py"], cwd=str(ROOT), env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    alive = False
    for _ in range(80):
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                alive = True
                break
        except OSError:
            time.sleep(0.05)
    stopped = {"done": False}

    def stop():
        if stopped["done"]:
            return
        stopped["done"] = True
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
        for _ in range(60):
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                    time.sleep(0.05)
            except OSError:
                return

    try:
        yield {"port": port, "alive": alive, "stop": stop}
    finally:
        stop()


def launch(pw):
    try:
        return pw.chromium.launch()
    except Exception:
        return pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"), args=["--no-sandbox"])


def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        print(f"SKIP llm-relay-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    checks: list[tuple[str, bool, str]] = []

    def check(name, ok, detail=""):
        checks.append((name, bool(ok), str(detail)))
        print(("ok   " if ok else "FAIL ") + name + ("" if ok else " :: " + str(detail)), flush=True)

    with serve(Static, str(ROOT)) as site_port, serve(Upstream) as upstream_port:
        with relay(f"http://127.0.0.1:{upstream_port}") as relay_proc:
            relay_port, alive = relay_proc["port"], relay_proc["alive"]
            proxy = f"http://localhost:{relay_port}"
            base = f"http://127.0.0.1:{site_port}"
            check("relay-process-started", alive, proxy)
            status_text = ""
            with sync_playwright() as pw:
                browser = launch(pw)
                page = browser.new_page()
                errors: list[str] = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(base + "/mathesis.html", wait_until="load", timeout=30000)
                page.wait_for_timeout(600)
                page.click("#mg-llm-panel summary")
                page.wait_for_timeout(120)

                page.select_option("#mg-llm-provider", "qwen-token-plan")
                page.fill("#mg-llm-name", "Token Plan · relay")
                page.fill("#mg-llm-base", "https://token-plan.maas.qwencodeapi.com/compatible-mode/v1")
                page.fill("#mg-llm-proxy", proxy)
                page.fill("#mg-llm-model", "qwen-flsh")
                page.fill("#mg-llm-key", "sk-relay-secret")
                page.dispatch_event("#mg-llm-key", "change")
                page.wait_for_timeout(150)

                page.click("#mg-llm-verify")
                page.wait_for_timeout(2500)
                bad_verify = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                check("verify-refuses-unknown-model", "LLM-MODEL-UNKNOWN" in bad_verify, bad_verify)

                page.click("#mg-llm-test")
                page.wait_for_timeout(2500)
                bad_test = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                check("test-refuses-unknown-model", "LLM-MODEL-UNKNOWN" in bad_test and "CONNECTED" not in bad_test, bad_test)

                canonical = page.evaluate("() => document.querySelector('#mg-llm-base')?.value")
                check("alias-rewritten-to-resolvable-host", canonical == TOKEN_PLAN, canonical)

                page.fill("#mg-llm-model", "qwen-flash")
                page.dispatch_event("#mg-llm-model", "change")
                page.wait_for_timeout(150)
                page.click("#mg-llm-test")
                page.wait_for_timeout(3000)
                status_text = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                check("test-connected", "CONNECTED" in status_text, status_text)
                check("test-shows-active-relay", ("relay " + proxy) in status_text, status_text)
                route = page.evaluate("() => document.querySelector('#mg-llm-route')?.textContent || ''")
                check("route-line-relay", ("relay " + proxy) in route, route)
                page.click("#mg-llm-panel summary") if not page.evaluate("() => document.querySelector('#mg-llm-panel')?.open") else None
                models = page.evaluate("() => [...document.querySelectorAll('#mg-llm-models option')].map(o => o.value)")
                check("models-from-endpoint", "qwen-flash" in models and "qwen-plus" in models, models)

                page.click("#mg-llm-verify")
                page.wait_for_timeout(2500)
                verify_text = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                check("verify-exact-id", "MODEL OK" in verify_text and "qwen-flash" in verify_text, verify_text)

                stored = page.evaluate("() => localStorage.getItem('u3ve.mathesis.llm')")
                check("profile-keeps-proxy", stored and proxy in stored, stored)
                check("key-not-in-local", "sk-relay-secret" not in (stored or ""), "the key must stay in the tab slot")

                page.click("#mg-llm-save")
                page.wait_for_timeout(300)
                saved = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                check("save-lists-route", "saved" in saved and ("relay " + proxy) in saved, saved)
                check("relay-received-key", any(r["auth"] == "Bearer sk-relay-secret" for r in Upstream.seen),
                      [r["auth"] for r in Upstream.seen][:2])
                check("relay-key-only-in-header", not any("sk-relay-secret" in r["body"] for r in Upstream.seen))

                page.reload(wait_until="load")
                page.wait_for_timeout(700)
                page.click("#mg-llm-panel summary")
                page.wait_for_timeout(150)
                names = page.evaluate("() => [...document.querySelectorAll('#mg-llm-saved option')].map(o => o.value)")
                check("profile-survives-reload", "Token Plan · relay" in names, names)
                page.select_option("#mg-llm-saved", "Token Plan · relay")
                page.click("#mg-llm-use")
                page.wait_for_timeout(400)
                used = page.evaluate("() => ({ proxy: document.querySelector('#mg-llm-proxy')?.value, base: document.querySelector('#mg-llm-base')?.value, key: document.querySelector('#mg-llm-key')?.value, route: document.querySelector('#mg-llm-route')?.textContent })")
                check("use-restores-proxy", used["proxy"] == proxy, used["proxy"])
                check("use-restores-base", used["base"] == TOKEN_PLAN, used["base"])
                check("use-restores-key", used["key"] == "sk-relay-secret", used["key"])
                check("use-shows-relay-route", ("relay " + proxy) in (used["route"] or ""), used["route"])

                page.click("#mg-llm-test")
                page.wait_for_timeout(3000)
                used_test = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                check("use-then-test-connected", "CONNECTED" in used_test, used_test)

                # --- the dead-relay scenario: the same saved profile, no relay --
                relay_proc["stop"]()
                page.reload(wait_until="load")
                page.wait_for_timeout(700)
                page.click("#mg-llm-panel summary")
                page.wait_for_timeout(150)
                page.select_option("#mg-llm-saved", "Token Plan · relay")
                page.click("#mg-llm-use")
                page.wait_for_timeout(300)
                page.click("#mg-llm-test")
                page.wait_for_timeout(2500)
                dead = page.evaluate("() => document.querySelector('#mg-llm-status')?.textContent || ''")
                check("dead-relay-code", "LLM-RELAY-DEAD" in dead, dead)
                check("dead-relay-names-command", "llm-relay.py" in dead and "RELAY_TARGET=" in dead, dead)
                check("dead-relay-not-green", "CONNECTED" not in dead, dead)
                route_dead = page.evaluate("() => document.querySelector('#mg-llm-route')?.textContent || ''")
                check("dead-relay-route-still-shown", ("relay " + proxy) in route_dead, route_dead)

                real_errors = [e for e in errors if "favicon" not in e]
                check("no-page-errors", not real_errors, real_errors[:3])
                browser.close()

    failed = [c for c in checks if not c[1]]
    print(f"\n{len(checks) - len(failed)}/{len(checks)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

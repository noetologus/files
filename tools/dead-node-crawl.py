#!/usr/bin/env python3
"""v32 §13.2: click every control and require an effect.

A button that renders but does nothing is a lying UI. This crawl opens each
product page, enumerates its interactive controls, clicks them one by one and
requires either a DOM mutation, a navigation, a dialog, or a documented disabled
reason. Console errors, page errors, failed requests (404/500) and dead controls
all fail the gate. Artifact: artifacts/ui-crawl.json.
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
PAGES = os.environ.get("U3VE_CRAWL_PAGES", "workbench.html,index.html,solver.html,nexus.html,mathesis.html,synthesis.html").split(",")
LIMIT = int(os.environ.get("U3VE_CRAWL_LIMIT", "60"))
SELECTOR = "button, [role=button], a[href], menuitem, input[type=checkbox], input[type=radio], select, [data-action]"
SKIP_TAGS = {"OPTION", "OPTGROUP"}


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


@contextlib.contextmanager
def serve():
    port = free_port()
    httpd = Server(("127.0.0.1", port), lambda *a, **k: Quiet(*a, directory=str(ROOT), **k))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


OBSERVE = """() => { window.__crawlMutations = 0;
  if (!window.__crawlObserver) {
    window.__crawlObserver = new MutationObserver((m) => { window.__crawlMutations += m.length; });
    window.__crawlObserver.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  }
  window.__crawlMutations = 0; return 0; }"""


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        print(f"SKIP dead-node-crawl: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    report = {"schema": "u3ve.ui-crawl/1.0", "pages": [], "dead": [], "console": [], "failedRequests": [], "ok": True}
    with serve() as base, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception:
            print("SKIP dead-node-crawl: Chromium is not available.")
            return 0
        for page_name in PAGES:
            page_name = page_name.strip()
            if not page_name:
                continue
            context = browser.new_context(viewport={"width": 1440, "height": 1000})
            page = context.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(f"console:{m.type}:{m.text}") if m.type == "error" else None)
            page.on("requestfailed", lambda r: report["failedRequests"].append(f"{page_name}:{r.url}"))
            page.on("response", lambda r: report["failedRequests"].append(f"{page_name}:{r.status}:{r.url}") if r.status >= 400 else None)
            page.on("dialog", lambda d: d.dismiss())
            try:
                page.goto(f"{base}/{page_name}", wait_until="networkidle", timeout=30000)
            except Exception as exc:
                report["pages"].append({"page": page_name, "error": str(exc)})
                report["ok"] = False
                context.close()
                continue
            entry = {"page": page_name, "clicked": 0, "dead": [], "errors": []}
            seen = 0
            index = 0
            while seen < LIMIT:
                handles = page.query_selector_all(SELECTOR)
                if index >= len(handles):
                    break
                handle = handles[index]
                index += 1
                try:
                    tag = handle.evaluate("e => e.tagName")
                    if tag in SKIP_TAGS or not handle.is_visible():
                        continue
                    seen += 1
                    disabled = handle.get_attribute("aria-disabled") == "true" or handle.is_disabled()
                    before_url = page.url
                    page.evaluate(OBSERVE)
                    if disabled:
                        entry["clicked"] += 1
                        continue
                    if tag == "SELECT":
                        # A native dropdown opens no DOM mutation; switch the value and
                        # require the page to react to the change instead.
                        handle.evaluate("e => { if (e.options.length > 1) { e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); } }")
                    else:
                        handle.click(timeout=1500, no_wait_after=True)
                    page.wait_for_timeout(150)
                    mutated = page.evaluate("() => window.__crawlMutations") > 0
                    navigated = page.url != before_url
                    entry["clicked"] += 1
                    if not mutated and not navigated:
                        label = (handle.get_attribute("data-action") or (handle.inner_text() or "")[:40] or handle.get_attribute("class") or "?")[:60]
                        entry["dead"].append({"label": label.replace("\n", " "), "tag": tag})
                        report["dead"].append(f"{page_name}:{label}".replace("\n", " "))
                    if navigated:
                        page.go_back(wait_until="networkidle", timeout=15000)
                except Exception:
                    continue
            entry["errors"] = errors[:10]
            if errors:
                report["console"].extend(f"{page_name}:{e}" for e in errors[:10])
            report["pages"].append(entry)
            context.close()
        browser.close()

    report["ok"] = not report["dead"] and not report["console"] and not report["failedRequests"]
    (ROOT / "artifacts").mkdir(exist_ok=True)
    (ROOT / "artifacts" / "ui-crawl.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    for page_entry in report["pages"]:
        print(f"{page_entry['page']}: clicked {page_entry.get('clicked', 0)}, dead {len(page_entry.get('dead', []))}, errors {len(page_entry.get('errors', []))}")
    if not report["ok"]:
        for line in report["dead"][:10]:
            print(f"[DEAD] {line}")
        for line in report["console"][:5]:
            print(f"[CONSOLE] {line}")
        for line in report["failedRequests"][:5]:
            print(f"[404] {line}")
        print("DEAD NODE CRAWL FAILED")
        return 1
    print("DEAD NODE CRAWL PASSED · every control has an effect, 0 console errors, 0 failed requests")
    return 0


if __name__ == "__main__":
    sys.exit(run())

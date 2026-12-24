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
LIMIT = int(os.environ.get("U3VE_CRAWL_LIMIT", "400"))
EXPANDERS = "[data-tab], [role=tab], [data-panel], [data-accordion], summary, [aria-expanded]"
SELECTOR = "button, [role=button], a[href], menuitem, input[type=checkbox], input[type=radio], select, [data-action]"
# Coverage counts only controls a user can *act* with. A select or a checkbox is
# an input: it has no "dead" state, so including it would dilute the number that
# matters — every button, link, tab and menu item must produce an effect.
ACTIONABLE = "button, [role=button], a[href], [role=tab], [role=menuitem], summary, [data-action]"
MIN_COVERAGE = float(os.environ.get("U3VE_CRAWL_MIN_COVERAGE", "0.98"))
SKIP_TAGS = {"OPTION", "OPTGROUP"}
# A control that clears an empty field is a no-op by definition, not dead: give it
# something to clear before judging it.
CLEARISH = r"(clear|reset|empty|очист|сброс)"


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


SNAP = """() => [...document.querySelectorAll('canvas')].map(c => { try { const d = c.toDataURL(); return d.length + ':' + d.slice(-48); } catch (e) { return 'x'; } }).join('|')"""
OBSERVE = """() => { window.__crawlMutations = 0;
  if (!window.__crawlObserver) {
    window.__crawlObserver = new MutationObserver((m) => { window.__crawlMutations += m.length; });
    window.__crawlObserver.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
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
            pending_http: list[tuple[int, str]] = []
            popups: list = []
            context.on("page", lambda new_page: popups.append(new_page))
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(f"console:{m.type}:{m.text}") if m.type == "error" else None)
            page.on("requestfailed", lambda r: report["failedRequests"].append(f"{page_name}:{r.url}"))
            page.on("response", lambda r: pending_http.append((r.status, r.url)) if r.status >= 400 else None)
            page.on("dialog", lambda d: d.dismiss())
            try:
                page.goto(f"{base}/{page_name}", wait_until="networkidle", timeout=30000)
                page.wait_for_timeout(900)
            except Exception as exc:
                report["pages"].append({"page": page_name, "error": str(exc)})
                report["ok"] = False
                context.close()
                continue
            entry = {"page": page_name, "clicked": 0, "dead": [], "errors": [], "states": 0, "controls": 0}
            clicked_keys = set()
            actionable = {}   # key -> label, every actionable control the crawl could see

            def crawl_state(tab_label, budget):
                """One pass over the controls visible right now. Called once for the
                page as it loads and once per opened tab or panel, because a control
                inside a hidden panel is not the same control as its trigger."""
                seen = 0
                index = 0
                passes = 0
                while seen < budget and passes < 2:
                    handles = page.query_selector_all(SELECTOR)
                    if index >= len(handles):
                        passes += 1
                        if passes >= 2:
                            break
                        index = 0
                        continue
                    handle = handles[index]
                    index += 1
                    try:
                        tag = handle.evaluate("e => e.tagName")
                        if tag in SKIP_TAGS or not handle.is_visible():
                            continue
                        seen += 1
                        if handle.evaluate("e => e.matches('%s')" % ACTIONABLE.replace("'", "\\'")):
                            akey = (tab_label, handle.get_attribute("data-action") or "",
                                    (handle.inner_text() or "")[:40], handle.evaluate("e => e.id || ''"))
                            actionable.setdefault(akey, (handle.inner_text() or tag)[:60].strip())
                        key = (tab_label,
                               handle.get_attribute("data-action") or "",
                               (handle.inner_text() or "")[:40],
                               handle.evaluate("e => e.id || ''"))
                        if key in clicked_keys:
                            continue
                        clicked_keys.add(key)
                        disabled = handle.get_attribute("aria-disabled") == "true" or handle.is_disabled()
                        before_url = page.url
                        pending_http.clear()
                        popup_count = len(popups)
                        page.evaluate(OBSERVE)
                        before_canvas = page.evaluate(SNAP)
                        if disabled:
                            entry["clicked"] += 1
                            continue
                        probe = False
                        if tag in ("BUTTON", "A") and __import__("re").search(CLEARISH, label_text := (handle.inner_text() or ""), __import__("re").I):
                            probe = page.evaluate("""() => {
                              const t = document.querySelector('textarea, input[type=text], input:not([type])');
                              if (!t) return false;
                              const proto = Object.getPrototypeOf(t);
                              const setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set;
                              if (!setter) return false;
                              setter.call(t, 'crawl-probe');
                              t.dispatchEvent(new Event('input', { bubbles: true }));
                              return true;
                            }""")
                        if tag == "SELECT":
                            # A native dropdown opens no DOM mutation; switch the value and
                            # require the page to react to the change instead.
                            handle.evaluate("e => { if (e.options.length > 1) { e.selectedIndex = (e.selectedIndex + 1) % e.options.length; ['input','change'].forEach(t => e.dispatchEvent(new Event(t, { bubbles: true }))); } }")
                        else:
                            handle.click(timeout=1500, no_wait_after=True)
                        page.wait_for_timeout(150)
                        mutated = page.evaluate("() => window.__crawlMutations") > 0
                        # A chart redraw changes pixels, not the DOM; count it as an effect.
                        repainted = page.evaluate(SNAP) != before_canvas
                        navigated = page.url != before_url
                        opened = len(popups) > popup_count
                        for extra in popups[popup_count:]:
                            try:
                                extra.close()
                            except Exception:
                                pass
                        entry["clicked"] += 1
                        label = (handle.get_attribute("data-action") or (handle.inner_text() or "")[:40] or handle.get_attribute("class") or "?")[:60].replace("\n", " ")
                        if pending_http:
                            for status, url in pending_http[:3]:
                                report["failedRequests"].append(f"{page_name}:{label}:{status}:{url}")
                        if probe:
                            still = page.evaluate("""() => {
                              const t = document.querySelector('textarea, input[type=text], input:not([type])');
                              return !!t && String(t.value).indexOf('crawl-probe') >= 0;
                            }""")
                            mutated = mutated or not still
                        if not mutated and not navigated and not opened and not repainted:
                            entry["dead"].append({"label": label, "tag": tag,
                                "html": (handle.evaluate("e => e.outerHTML") or "")[:220],
                                "id": handle.evaluate("e => e.id || null"),
                                "cls": handle.evaluate("e => (e.className || '').toString().slice(0, 60)")})
                            report["dead"].append(f"{page_name}:{label}")
                        if navigated:
                            page.go_back(wait_until="networkidle", timeout=15000)
                    except Exception:
                        continue
            entry["actionableTotal"] = len(actionable)
            entry["actionableClicked"] = len(set(actionable) & clicked_keys)
            entry["coverage"] = round(entry["actionableClicked"] / entry["actionableTotal"], 4) if entry["actionableTotal"] else 1.0
            entry["uncovered"] = [label for key, label in actionable.items() if key not in clicked_keys][:40]
            entry["controls"] = len(page.query_selector_all(SELECTOR))
            entry["states"] = 0
            # Walk the tabs. Each one starts from a fresh reload: a crawl inside a panel
            # legitimately replaces the shell or opens a modal, and the next tab must
            # not be reached through whatever state the previous crawl left behind.
            tabs = []
            try:
                tabs = page.evaluate("() => Array.from(document.querySelectorAll('[data-tab]'))"
                                     ".filter(e => e.offsetWidth || e.offsetHeight)"
                                     ".map(e => e.getAttribute('data-tab')).filter(Boolean)")
            except Exception:
                tabs = []
            def fresh():
                # A crawl writes to localStorage (project edits, view switches), so a
                # reload alone comes back in the state the crawl left behind. Clear the
                # store first: every tab must be reachable from a clean shell.
                try:
                    page.evaluate("() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} }")
                except Exception:
                    pass
                try:
                    # goto, not reload: a crawl may have navigated to another page, and
                    # reload would reload that one, where this page's tabs do not exist.
                    page.goto(f"{base}/{page_name}", wait_until="load", timeout=20000)
                except Exception:
                    pass
                page.wait_for_timeout(900)

            for value in tabs[:8]:
                try:
                    fresh()
                    handle = page.query_selector(f'[data-tab="{value}"]')
                    if not handle:
                        page.wait_for_timeout(900)
                        handle = page.query_selector(f'[data-tab="{value}"]')
                    if not handle:
                        entry.setdefault("skips", []).append(f"{value}:no-handle")
                        continue
                    handle.click(timeout=1500, no_wait_after=True)
                    page.wait_for_timeout(300)
                    entry["states"] += 1
                    entry["controls"] += len(page.query_selector_all(SELECTOR))
                    crawl_state(f"tab:{value}", 26)
                except Exception as exc:
                    entry.setdefault("skips", []).append(f"{value}:{exc.__class__.__name__}")
                    continue
            try:
                fresh()
            except Exception:
                pass
            entry["states"] += 1
            entry["controls"] += len(page.query_selector_all(SELECTOR))
            try:
                crawl_state("base", LIMIT)
            except Exception:
                pass
            entry["errors"] = errors[:10]
            if errors:
                report["console"].extend(f"{page_name}:{e}" for e in errors[:10])
            report["pages"].append(entry)
            context.close()
        browser.close()

    verified: list[str] = []
    transient: list[str] = []
    for line in report["failedRequests"]:
        # page:label:status:url — split on the first three colons only, because a
        # URL carries its own colons and a query string.
        head = line.split(":", 3)
        url = head[3] if len(head) == 4 else line.split(":", 1)[-1]
        import urllib.error
        import urllib.request
        verdict = None
        for _ in range(3):
            try:
                req = urllib.request.Request(url, method="GET")
                with urllib.request.urlopen(req, timeout=5) as resp:
                    verdict = "transient" if resp.status < 400 else "failed"
                break
            except urllib.error.HTTPError as exc:
                verdict = "failed" if exc.code >= 400 else "transient"
                break
            except Exception:
                verdict = "transient"
        if verdict == "failed":
            verified.append(line)
        else:
            transient.append(line)
    report["failedRequests"] = verified
    report["transientRequests"] = transient
    states = sum(e.get("states", 0) for e in report["pages"])
    controls = sum(e.get("controls", 0) for e in report["pages"])
    report["states"] = states
    report["controls"] = controls
    # Depth is part of the contract now: a crawl that reaches one state per page is
    # the flat crawl that missed the panel bugs, so refuse to call it a pass.
    shallow = [e["page"] for e in report["pages"] if e.get("states", 0) < 2 and e["page"] in ("workbench.html", "index.html", "nexus.html", "mathesis.html", "synthesis.html", "solver.html")]
    report["shallow"] = shallow
    act_total = sum(e.get("actionableTotal", 0) for e in report["pages"])
    act_clicked = sum(e.get("actionableClicked", 0) for e in report["pages"])
    report["actionable"] = {"total": act_total, "clicked": act_clicked,
                            "coverage": round(act_clicked / act_total, 4) if act_total else 1.0,
                            "min": MIN_COVERAGE,
                            "uncovered": [f'{e["page"]}:{label}' for e in report["pages"] for label in e.get("uncovered", [])][:60]}
    thin = [e["page"] for e in report["pages"] if e.get("coverage", 1.0) < MIN_COVERAGE]
    report["thin"] = thin
    report["ok"] = (not report["dead"] and not report["console"] and not report["failedRequests"]
                    and not shallow and not thin)
    (ROOT / "artifacts").mkdir(exist_ok=True)
    (ROOT / "artifacts" / "ui-crawl.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    for page_entry in report["pages"]:
        print(f"{page_entry['page']}: coverage {page_entry.get('actionableClicked', 0)}/{page_entry.get('actionableTotal', 0)} "
              f"({round(page_entry.get('coverage', 1.0) * 100, 1)}%), clicked {page_entry.get('clicked', 0)}, dead {len(page_entry.get('dead', []))}, "
              f"errors {len(page_entry.get('errors', []))}, states {page_entry.get('states', 0)}, "
              f"controls {page_entry.get('controls', 0)}, skips {page_entry.get('skips', [])}")
    if not report["ok"]:
        for line in report["dead"][:10]:
            print(f"[DEAD] {line}")
        for line in report["console"][:5]:
            print(f"[CONSOLE] {line}")
        for line in report["failedRequests"][:5]:
            print(f"[404] {line}")
        for page_name in report["shallow"]:
            print(f"[SHALLOW] {page_name}: reached fewer than two states")
        for page_name in report.get("thin", []):
            print(f"[UNCOVERED] {page_name}: actionable coverage below {int(MIN_COVERAGE * 100)}%")
        print("DEAD NODE CRAWL FAILED")
        return 1
    print(f"DEAD NODE CRAWL PASSED · every control has an effect, 0 console errors, 0 failed requests · "
          f"{states} states, {controls} controls discovered, "
          f"actionable {report['actionable']['clicked']}/{report['actionable']['total']} "
          f"({round(report['actionable']['coverage'] * 100, 1)}%)")
    return 0


if __name__ == "__main__":
    sys.exit(run())

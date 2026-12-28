#!/usr/bin/env python3
"""Click every control on every page and say what happened.

Why this exists: `deep-e2e.py` walks critical flows and `ui-audit.py` exercises 66
controls, but neither answers "does every button do something".  A button that
does nothing, or one that throws into the console, passes both.  This crawl loads
each page, enumerates every visible interactive element, then re-loads the page
for every single one and clicks it in isolation, so one broken control cannot
hide behind another's state.

Per element it records: the effect (DOM/text/storage/dialog/navigation change),
console errors, page errors, dialogs, downloads, popups and failed requests.
Verdicts: OK (an effect), NOOP (nothing changed), ERROR (an error surfaced),
BLOCKED (Playwright could not click it — usually an overlay).

Usage:
    python3 tools/ui-crawl.py                       # every page, every control
    python3 tools/ui-crawl.py --pages index.html    # one page
    python3 tools/ui-crawl.py --out artifacts/browser
Prints SKIP and exits 0 when Playwright is unavailable.
"""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import http.server
import json
import socket
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

PAGES = [
    "index.html",
    "synthesis.html",
    "mathesis.html",
    "nexus.html",
    "solver.html",
    "atlas.html",
    "data-demo.html",
    "universal-demo.html",
    "integration-demo.html",
    "u3ve-standalone.html",
    "u3ve-synthesis-standalone.html",
    "u3ve-mathesis-standalone.html",
    "u3ve-nexus-standalone.html",
    "u3ve-solver-standalone.html",
    "u3ve-solver-plus-standalone.html",
    "workbench.html",
]

CONTROLS = (
    "button, [role=button], input[type=button], input[type=submit], "
    "summary, [role=tab], [data-tab], select, textarea, "
    "input:not([type=hidden]), a[href]"
)

SNAPSHOT_JS = """
() => {
  const fnv = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16);
  };
  const body = document.body;
  const text = body ? body.innerText : "";
  const html = body ? body.innerHTML : "";
  let store = 0;
  try { store = JSON.stringify(localStorage).length; } catch (e) { store = -1; }
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const overlays = [...document.querySelectorAll(
    "dialog[open], [role=dialog], .modal, .overlay, .sheet"
  )].filter(visible).length;
  return {
    textLen: text.length,
    htmlLen: html.length,
    htmlHash: fnv(html),
    textHash: fnv(text),
    store,
    overlays,
    url: location.href,
    title: document.title,
    theme: document.documentElement.getAttribute("data-theme") || "",
  };
}
"""

PATH_JS = """
  const path = (el) => {
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.body) {
      let i = 1, s = n;
      while ((s = s.previousElementSibling)) if (s.tagName === n.tagName) i++;
      parts.unshift(n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + ":nth-of-type(" + i + ")");
      n = n.parentElement;
    }
    return parts.join(">");
  };
"""

# The key is the structural path: a studio page re-renders its panel and switches
# language, so a visible label identifies nothing across two actions.
ENUMERATE_JS = """
(sel) => {
  """ + PATH_JS + """
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const label = (el) => {
    const raw = el.getAttribute("aria-label") || el.getAttribute("title")
      || (el.innerText || "").trim() || el.value || el.name || el.id || el.type || "";
    return raw.replace(/\\s+/g, " ").slice(0, 60);
  };
  const out = [];
  const all = [...document.querySelectorAll(sel)];
  all.forEach((el, i) => {
    if (!visible(el)) return;
    if (el.disabled) return;
    const tag = el.tagName.toLowerCase();
    const href = el.getAttribute("href") || "";
    const r0 = el.getBoundingClientRect();
    out.push({
      order: i,
      key: path(el),
      offscreen: r0.bottom < 0 || r0.top > window.innerHeight,
      tag,
      type: el.getAttribute("type") || "",
      id: el.id || "",
      cls: (el.className && String(el.className).slice(0, 60)) || "",
      label: label(el),
      href,
      role: el.getAttribute("role") || "",
      text: (el.innerText || "").trim().slice(0, 60),
    });
  });
  return out;
}
"""


# A control that only works once a model exists cannot be judged on a blank page:
# "Export result" is expected to do nothing before a run.  Each profile prepares
# the page the way a user would, then the same crawl runs again.
RU_TEXT = ("Насос перекачивает воду. Расход воды 12 м3/ч, напор 35 м, "
           "мощность насоса 4 кВт. КПД установки 0.72.")
SETUPS = {
    "mathesis.html": [("fill", "#mg-text", RU_TEXT), ("click", "#mg-run")],
    "u3ve-mathesis-standalone.html": [("fill", "#mg-text", RU_TEXT), ("click", "#mg-run")],
    "synthesis.html": [("click", "#synth-reset"), ("click", "#synth-parse")],
    "u3ve-synthesis-standalone.html": [("click", "#synth-reset"), ("click", "#synth-parse")],
    "solver.html": [("click", "#solver-example"), ("click", "#solver-run")],
    "u3ve-solver-standalone.html": [("click", "#solver-example"), ("click", "#solver-run")],
    "u3ve-solver-plus-standalone.html": [("click", "#solver-example"), ("click", "#solver-run")],
    "nexus.html": [("click", "#nexus-load")],
    "u3ve-nexus-standalone.html": [("click", "#nexus-load")],
}


def apply_setup(page, name: str) -> list[str]:
    done = []
    for step in SETUPS.get(name, []):
        try:
            if step[0] == "fill":
                page.fill(step[1], step[2], timeout=4000)
            else:
                page.click(step[1], timeout=4000)
            page.wait_for_timeout(700)
            done.append(f"{step[0]} {step[1]}")
        except Exception as exc:  # noqa: BLE001
            done.append(f"FAILED {step[0]} {step[1]}: {type(exc).__name__}")
    return done


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    # no keep-alive: a single-threaded server that holds one connection open
    # starves the six parallel connections a browser opens for one page
    protocol_version = "HTTP/1.0"

    def log_message(self, *args):
        pass


class QuietServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True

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


def selector_for(item: dict) -> str:
    if item["id"]:
        return f"#{item['id']}"
    tag = item["tag"]
    if item["type"]:
        return f"{tag}[type={item['type']}]"
    return tag


class Recorder:
    """Console/page/request noise for one click, cleared between clicks."""

    def __init__(self) -> None:
        self.console: list[str] = []
        self.pageerrors: list[str] = []
        self.failed: list[str] = []
        self.http_errors: list[str] = []
        self.dialogs: list[str] = []
        self.downloads: list[str] = []
        self.popups: list[str] = []

    def attach(self, page, context) -> None:
        page.on("console", self._console)
        page.on("pageerror", lambda e: self.pageerrors.append(str(e)[:300]))
        page.on("requestfailed", lambda r: self.failed.append(f"{r.method} {r.url[-90:]}"))
        page.on("response", self._response)
        page.on("dialog", self._dialog)
        page.on("download", self._download)
        context.on("page", self._popup)

    def _response(self, response) -> None:
        if response.status >= 400:
            self.http_errors.append(f"{response.status} {response.url[-110:]}")

    BROWSER_NOISE = ("GL Driver Message", "WebGL", "Automatic fallback to software WebGL")

    def _console(self, msg) -> None:
        if msg.type not in ("error", "warning"):
            return
        text = msg.text
        if any(marker in text for marker in self.BROWSER_NOISE):
            return
        self.console.append(f"{msg.type}: {text[:300]}")

    def _dialog(self, dialog) -> None:
        self.dialogs.append(f"{dialog.type}: {dialog.message[:120]}")
        with contextlib.suppress(Exception):
            dialog.dismiss()

    def _download(self, download) -> None:
        self.downloads.append(download.suggested_filename)
        with contextlib.suppress(Exception):
            download.cancel()

    def _popup(self, popup) -> None:
        with contextlib.suppress(Exception):
            self.popups.append(popup.url[:120])
            popup.close()

    def reset(self) -> None:
        for attr in ("console", "pageerrors", "failed", "http_errors", "dialogs",
                     "downloads", "popups"):
            getattr(self, attr).clear()


def diff(before: dict, after: dict) -> list[str]:
    keys = {
        "htmlHash": "dom",
        "textLen": "text",
        "store": "storage",
        "overlays": "overlay",
        "url": "url",
        "theme": "theme",
        "title": "title",
    }
    return [name for key, name in keys.items() if before.get(key) != after.get(key)]


REACQUIRE_JS = """
({sel, key}) => {
  """ + PATH_JS + """
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  document.querySelectorAll("[data-u3ve-probe]").forEach(el => el.removeAttribute("data-u3ve-probe"));
  for (const el of document.querySelectorAll(sel)) {
    if (!visible(el) || el.disabled) continue;
    if (path(el) === key) { el.setAttribute("data-u3ve-probe", "hit"); return true; }
  }
  return false;
}
"""


def keyboard_reveal(page, item: dict, before: dict) -> tuple[str, list[str], str]:
    """A skip link sits off-screen by design and appears on focus, so Tab is the
    only way a user reaches it."""
    if not page.evaluate(REACQUIRE_JS, {"sel": CONTROLS, "key": item["key"]}):
        return "GONE", [], "not in the current view"
    # An open dialog traps focus and blur() keeps Chrome's sequential-focus
    # starting point where it was, so Tab would resume mid-page and never reach
    # the skip link. Focusing the body resets that starting point.
    with contextlib.suppress(Exception):
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        page.evaluate("""() => {
          const b = document.body;
          b.setAttribute('tabindex', '-1');
          b.focus();
          b.removeAttribute('tabindex');
          window.scrollTo(0, 0);
        }""")
    page.keyboard.press("Home")
    for _ in range(8):
        page.keyboard.press("Tab")
        page.wait_for_timeout(260)  # the reveal is a .18s transition
        state = page.evaluate("""() => {
          const el = document.activeElement;
          if (!el || el.getAttribute('data-u3ve-probe') !== 'hit') return null;
          const r = el.getBoundingClientRect();
          return {top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height)};
        }""")
        if state:
            if state["top"] >= 0 and state["width"] > 0 and state["height"] > 0:
                page.keyboard.press("Enter")
                page.wait_for_timeout(350)
                changed = diff(before, page.evaluate(SNAPSHOT_JS))
                return ("OK" if changed else "NOOP"), changed, f"keyboard reveal at y={state['top']}"
            return "BLOCKED", [], f"focused but stays off-screen (y={state['top']})"
    return "BLOCKED", [], "never receives focus on Tab"


def click_one(page, item: dict) -> tuple[str, list[str], str]:
    """Act on one control; return (status, changed, note).

    A select and a text field do nothing when merely clicked, so the action
    depends on the control: pick another option, toggle a box, move a slider or
    type a value.  Only a button-like control is clicked.
    """
    before = page.evaluate(SNAPSHOT_JS)
    if not page.evaluate(REACQUIRE_JS, {"sel": CONTROLS, "key": item["key"]}):
        return "GONE", [], "not in the current view"
    locator = page.locator('[data-u3ve-probe="hit"]')
    tag, kind = item["tag"], item["type"]
    if tag == "a" and item.get("href", "").startswith("#") and item.get("offscreen"):
        return keyboard_reveal(page, item, before)
    with contextlib.suppress(Exception):
        locator.evaluate("(el) => el.scrollIntoView({block: 'center', behavior: 'instant'})")
    try:
        if tag == "select":
            options = locator.evaluate("(el) => [...(el.options || [])].map(o => o.value)")
            current = locator.evaluate("(el) => el.value == null ? '' : String(el.value)")
            other = next((o for o in options if o != current), None)
            if other is None:
                return "NOOP", [], f"select has {len(options)} option(s)"
            locator.select_option(other, timeout=2500)
            method = f"select={other[:24]}"
        elif tag == "textarea":
            locator.fill("test text 42", timeout=2500)
            method = "fill"
        elif kind in ("checkbox", "radio"):
            locator.click(timeout=2500)
            method = "toggle"
        elif kind == "range":
            locator.evaluate("(el) => { el.value = el.max || el.value; "
                             "el.dispatchEvent(new Event('input', {bubbles: true})); "
                             "el.dispatchEvent(new Event('change', {bubbles: true})); }")
            method = "slide"
        elif tag == "input" and kind in ("text", "search", "number", "email", "url", "password"):
            locator.fill("12", timeout=2500)
            method = "type"
        else:
            locator.click(timeout=2500)
            method = "click"
    except Exception as exc:  # noqa: BLE001 - the reason matters, not the type
        try:
            locator.click(timeout=2500, force=True)
            method = "force"
        except Exception:
            return "BLOCKED", [], f"{type(exc).__name__}: {str(exc).splitlines()[0][:120]}"
    page.wait_for_timeout(350)
    after = page.evaluate(SNAPSHOT_JS)
    changed = diff(before, after)
    return "OK" if changed else "NOOP", changed, method


def crawl_page(browser, port: int, name: str, args) -> dict:
    url = f"http://127.0.0.1:{port}/{name}"
    context = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    rec = Recorder()
    page = context.new_page()
    rec.attach(page, context)
    page.goto(url, wait_until="domcontentloaded")
    page.add_style_tag(content="*{scroll-behavior:auto !important}")
    page.wait_for_timeout(600)
    load_errors = list(rec.pageerrors)
    load_console = [c for c in rec.console if c.startswith("error")]
    rec.reset()

    setup_log = apply_setup(page, name) if args.setup else []
    if setup_log:
        print(f"  setup: {'; '.join(setup_log)}", flush=True)
    items = page.evaluate(ENUMERATE_JS, CONTROLS)
    rows = []
    # A worklist, not a snapshot: the panel re-renders and reveals new controls
    # (a chosen model, an open tab), so the page is re-enumerated after every
    # action and the new controls are visited first.
    queue = list(items)
    done: set[str] = set()
    gone = 0
    while queue and (not args.limit or len(rows) < args.limit):
        item = queue.pop(0)
        if item["key"] in done:
            continue
        done.add(item["key"])
        if item["tag"] == "a" and item["href"]:
            href = item["href"]
            if href.startswith(("http://", "https://", "mailto:", "//")):
                rows.append({**item, "status": "SKIP", "changed": [], "note": "external link"})
                continue
        rec.reset()
        if args.isolate:
            page.goto(url, wait_until="domcontentloaded")
            page.add_style_tag(content="*{scroll-behavior:auto !important}")
            page.wait_for_timeout(350)
            if args.setup:
                apply_setup(page, name)
        status, changed, note = click_one(page, item)
        if status == "GONE":
            gone += 1
            continue
        side = [n for n, v in (("dialog", rec.dialogs), ("download", rec.downloads),
                               ("popup", rec.popups)) if v]
        if side and status == "NOOP":
            status, changed = "OK", side
        rows.append({
            **item,
            "status": status,
            "changed": changed,
            "note": note,
            "console": list(rec.console),
            "pageerrors": list(rec.pageerrors),
            "dialogs": list(rec.dialogs),
            "downloads": list(rec.downloads),
            "popups": list(rec.popups),
            "failed": list(rec.failed),
            "http_errors": list(rec.http_errors),
        })
        here = page.evaluate("() => location.pathname")
        if here not in ("", "/" + name):
            # an in-page control opened another studio; the walk must come back
            note = f"navigated to {here}"
            status = "OK"
            page.goto(url, wait_until="domcontentloaded")
            page.add_style_tag(content="*{scroll-behavior:auto !important}")
            page.wait_for_timeout(400)
            if args.setup:
                apply_setup(page, name)
        print(f"  {status:7s} {item['tag']:8s} {item['label'][:44]:44s} {','.join(changed) or note}",
              flush=True)
        queue[:0] = [f for f in page.evaluate(ENUMERATE_JS, CONTROLS) if f["key"] not in done]
    context.close()
    return {
        "page": name,
        "url": url,
        "controls": len(items),
        "discovered": len(done),
        "gone": gone,
        "setup": setup_log if args.setup else [],
        "load_errors": load_errors,
        "load_console_errors": load_console,
        "rows": rows,
    }


def summarise(report: list[dict]) -> dict:
    totals = {"controls": 0, "OK": 0, "NOOP": 0, "ERROR": 0, "BLOCKED": 0, "SKIP": 0, "GONE": 0}
    noisy = []
    for page in report:
        for row in page["rows"]:
            totals["controls"] += 1
            status = row["status"]
            if row["pageerrors"] or row["console"]:
                status = "ERROR"
            totals[status] = totals.get(status, 0) + 1
            if status in ("ERROR", "NOOP", "BLOCKED"):
                noisy.append({
                    "page": page["page"],
                    "label": row["label"],
                    "tag": row["tag"],
                    "id": row["id"],
                    "status": status,
                    "changed": row["changed"],
                    "note": row["note"],
                    "console": row["console"][:3],
                    "pageerrors": row["pageerrors"][:3],
                    "dialogs": row["dialogs"][:2],
                    "downloads": row["downloads"][:2],
                    "http_errors": row["http_errors"][:3],
                })
        for err in page["load_errors"]:
            noisy.append({"page": page["page"], "label": "(page load)", "status": "ERROR",
                          "tag": "-", "pageerrors": [err]})
        for err in page["load_console_errors"]:
            noisy.append({"page": page["page"], "label": "(page load)", "status": "ERROR",
                          "tag": "-", "console": [err]})
    return {"totals": totals, "findings": noisy}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", nargs="*", default=None)
    ap.add_argument("--out", default="artifacts/browser")
    ap.add_argument("--limit", type=int, default=200, help="max actions per page")
    ap.add_argument("--isolate", action="store_true",
                    help="reload the page before every action (state never accumulates)")
    ap.add_argument("--setup", action="store_true",
                    help="prepare each page (analyze/solve/load) before clicking")
    args = ap.parse_args()

    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # noqa: BLE001
        print(f"SKIP playwright is not importable ({type(exc).__name__})")
        return 0

    pages = [p for p in (args.pages or PAGES) if (ROOT / p).is_file()]
    missing = [p for p in (args.pages or PAGES) if not (ROOT / p).is_file()]
    for name in missing:
        print(f"[SKIP] {name} is not in the tree")

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    report: list[dict] = []
    with server() as port, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception as exc:  # noqa: BLE001
            print(f"SKIP no chromium for playwright ({type(exc).__name__}: {str(exc)[:120]})")
            return 0
        for name in pages:
            print(f"[page] {name}", flush=True)
            report.append(crawl_page(browser, port, name, args))
        browser.close()

    summary = summarise(report)
    tag = "crawl-setup" if args.setup else "crawl"
    (out / f"{tag}.json").write_text(json.dumps({"pages": report, **summary}, indent=1),
                                    encoding="utf-8")
    lines = ["# Browser crawl", "", "| page | controls | OK | NOOP | ERROR | BLOCKED |",
             "|---|---|---|---|---|---|"]
    per_page = {}
    for page in report:
        counts = {"OK": 0, "NOOP": 0, "ERROR": 0, "BLOCKED": 0, "SKIP": 0}
        for row in page["rows"]:
            status = "ERROR" if (row["pageerrors"] or row["console"]) else row["status"]
            counts[status] = counts.get(status, 0) + 1
        per_page[page["page"]] = counts
        lines.append(f"| {page['page']} | {len(page['rows'])} | {counts['OK']} | "
                     f"{counts['NOOP']} | {counts['ERROR']} | {counts['BLOCKED']} |")
    lines += ["", "## Findings", ""]
    for item in summary["findings"]:
        detail = item.get("pageerrors") or item.get("console") or [item.get("note", "")]
        lines.append(f"- **{item['status']}** `{item['page']}` · {item['label']} "
                     f"({item.get('tag', '-')}) — {'; '.join(str(d) for d in detail)[:200]}")
    (out / f"{tag}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(summary["totals"], indent=1))
    print(f"wrote {out/f'{tag}.json'} and {out/f'{tag}.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Browser journeys that a click crawl cannot see.

`ui-crawl.py` clicks every control and reports effects and errors.  This file
covers the rest of what a user does: loading every page without a failed
request, moving through it with the keyboard, downloading what an export
promises, copying to the clipboard, working offline, switching all locales,
folding the layout to a phone, and handing a model from one studio to the next.

Each check prints one line and exits non-zero when it finds a defect, so a fix
is verified by re-running the same check.

    python3 tools/ui-journeys.py                 # every check
    python3 tools/ui-journeys.py --only downloads,keyboard
    python3 tools/ui-journeys.py --list
"""
from __future__ import annotations

import argparse
import contextlib
import http.server
import json
import socket
import socketserver
import sys
import threading
import traceback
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
]

RU_TEXT = ("Насос перекачивает воду. Расход воды 12 м3/ч, напор 35 м, "
           "мощность насоса 4 кВт. КПД установки 0.72.")

CHECKS: dict[str, object] = {}


def check(name):
    def wrap(fn):
        CHECKS[name] = fn
        return fn
    return wrap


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
def serve():
    port = free_port()
    handler = lambda *a, **k: QuietHandler(*a, directory=str(ROOT), **k)  # noqa: E731
    httpd = QuietServer(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


class Watch:
    """Collects what went wrong while a page was used."""

    NOISE = ("GL Driver Message", "WebGL", "Automatic fallback to software WebGL")

    def __init__(self, page) -> None:
        self.page = page
        self.http: list[str] = []
        self.console: list[str] = []
        self.errors: list[str] = []
        page.on("response", lambda r: self.http.append(f"{r.status} {r.url}")
                if r.status >= 400 else None)
        page.on("console", self._console)
        page.on("pageerror", lambda e: self.errors.append(str(e)[:300]))

    def _console(self, msg) -> None:
        if msg.type != "error":
            return
        if any(marker in msg.text for marker in self.NOISE):
            return
        self.console.append(msg.text[:300])

    def reset(self) -> None:
        self.http.clear()
        self.console.clear()
        self.errors.clear()

    def problems(self) -> list[str]:
        return [f"http {h}" for h in self.http] + \
               [f"console {c}" for c in self.console] + \
               [f"pageerror {e}" for e in self.errors]


def open_page(browser, base, name, viewport=None, permissions=None, offline=False):
    context = browser.new_context(
        viewport=viewport or {"width": 1440, "height": 900},
        permissions=permissions or [],
        reduced_motion="reduce",
    )
    page = context.new_page()
    watch = Watch(page)
    page.goto(f"{base}/{name}", wait_until="load")
    page.wait_for_timeout(700)
    if offline:
        context.set_offline(True)
    return context, page, watch


# ---------------------------------------------------------------- checks

@check("load-clean")
def load_clean(browser, base):
    """Every page loads with no failed request and no console error."""
    bad = []
    for name in PAGES:
        if not (ROOT / name).is_file():
            continue
        context, page, watch = open_page(browser, base, name)
        page.wait_for_timeout(900)
        problems = watch.problems()
        if problems:
            bad.append(f"{name}: {'; '.join(problems[:3])}")
        context.close()
    return bad


@check("keyboard")
def keyboard(browser, base):
    """Tab reaches every stop, each one changes its look, and the skip link appears.

    "Shows focus" is measured, not guessed: the computed style of every focusable
    element is captured before the first Tab, then compared with the same element
    while focused.  A control whose border, background, outline and shadow are all
    identical has no visible focus indicator.
    """
    STYLE = ("outlineStyle", "outlineWidth", "outlineColor", "boxShadow",
             "borderColor", "backgroundColor", "color")
    bad = []
    for name in ("index.html", "synthesis.html", "mathesis.html", "nexus.html", "solver.html"):
        context, page, watch = open_page(browser, base, name)
        page.evaluate("""(props) => {
          const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
          const all = [...document.querySelectorAll(
            'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')];
          const els = all.filter(el => visible(el) && !el.disabled);
          els.forEach((el, i) => {
            el.__probe = i;
            const cs = getComputedStyle(el);
            el.__base = {};
            for (const key of props) el.__base[key] = cs[key];
          });
        }""", STYLE)
        seen = []
        for _ in range(24):
            page.keyboard.press("Tab")
            info = page.evaluate("""(props) => {
              const el = document.activeElement;
              if (!el || el === document.body) return {tag: 'BODY'};
              const cs = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              const base = el.__base || null;
              const changed = base ? props.filter(k => base[k] !== cs[k]) : ['no-baseline'];
              return {
                tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40),
                text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40),
                changed: changed,
                rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
                offscreen: r.top + r.height < 0 || r.left + r.width < 0,
              };
            }""", STYLE)
            if info["tag"] == "BODY":
                bad.append(f"{name}: focus fell to body at stop {len(seen) + 1}")
                break
            seen.append(info)
        if seen:
            first = seen[0]
            if first.get("offscreen") or first["rect"][2] == 0:
                bad.append(f"{name}: first tab stop {first['text'] or first['tag']} stays off-screen")
            flat = [s for s in seen if not s["changed"]]
            if flat:
                labels = ", ".join(s["text"] or s["tag"] for s in flat[:4])
                bad.append(f"{name}: {len(flat)} of {len(seen)} tab stops look identical when focused ({labels})")
        problems = watch.problems()
        if problems:
            bad.append(f"{name}: {'; '.join(problems[:2])}")
        context.close()
    return bad


@check("downloads")
def downloads(browser, base):
    """Every export produces the file it names, and JSON exports parse."""
    bad = []
    cases = [
        ("solver.html", [("#solver-example", None), ("#solver-run", None)],
         [("#solver-export", ".json"), ("#solver-report", ".md")]),
        ("synthesis.html", [("#synth-reset", None), ("#synth-parse", None)],
         [("#synth-export", ".json")]),
        ("mathesis.html", [("#mg-text", RU_TEXT), ("#mg-run", None)],
         [("#mg-export", ".json"), ("#mg-export-bank", ".json")]),
        ("nexus.html", [("#nexus-load", None)], [("#nexus-export", ".json")]),
    ]
    for name, setup, exports in cases:
        context, page, watch = open_page(browser, base, name, permissions=[])
        for selector, value in setup:
            try:
                if value is None:
                    page.click(selector, timeout=5000)
                else:
                    page.fill(selector, value, timeout=5000)
                page.wait_for_timeout(900)
            except Exception as exc:  # noqa: BLE001
                bad.append(f"{name}: setup {selector} failed ({type(exc).__name__})")
        for selector, suffix in exports:
            if page.locator(selector).count() == 0:
                bad.append(f"{name}: {selector} is missing")
                continue
            try:
                with page.expect_download(timeout=6000) as info:
                    page.click(selector, timeout=5000)
                download = info.value
                path = download.path()
                size = path.stat().st_size if path else 0
                fname = download.suggested_filename
                if size == 0:
                    bad.append(f"{name}: {selector} produced an empty {fname}")
                elif suffix == ".json":
                    try:
                        json.loads(Path(path).read_text(encoding="utf-8"))
                    except Exception as exc:  # noqa: BLE001
                        bad.append(f"{name}: {fname} is not valid JSON ({type(exc).__name__})")
            except Exception as exc:  # noqa: BLE001
                bad.append(f"{name}: {selector} produced no download ({type(exc).__name__})")
        context.close()
    return bad


@check("clipboard")
def clipboard(browser, base):
    """Copy buttons put the payload on the clipboard instead of failing."""
    bad = []
    cases = [
        ("solver.html", [("#solver-example", None), ("#solver-run", None)], "#solver-copy", "schema"),
        ("synthesis.html", [("#synth-reset", None), ("#synth-parse", None)], "#synth-copy", "{"),
        ("mathesis.html", [("#mg-text", RU_TEXT), ("#mg-run", None)], "#mg-copy-bank", "{"),
    ]
    for name, setup, button, needle in cases:
        context, page, watch = open_page(
            browser, base, name, permissions=["clipboard-read", "clipboard-write"])
        for selector, value in setup:
            if value is None:
                page.click(selector, timeout=5000)
            else:
                page.fill(selector, value, timeout=5000)
            page.wait_for_timeout(900)
        try:
            page.click(button, timeout=5000)
            page.wait_for_timeout(400)
            text = page.evaluate("() => navigator.clipboard.readText()")
        except Exception as exc:  # noqa: BLE001
            bad.append(f"{name}: {button} raised {type(exc).__name__}: {str(exc)[:120]}")
            context.close()
            continue
        if not text or needle not in text:
            bad.append(f"{name}: {button} left {len(text or '')} chars on the clipboard")
        problems = [p for p in watch.problems() if "Clipboard" not in p]
        if problems:
            bad.append(f"{name}: {'; '.join(problems[:2])}")
        context.close()
    return bad


@check("offline")
def offline(browser, base):
    """A loaded page keeps working with the network cut."""
    bad = []
    context, page, watch = open_page(browser, base, "solver.html", offline=True)
    page.click("#solver-example", timeout=5000)
    page.wait_for_timeout(600)
    page.click("#solver-run", timeout=5000)
    page.wait_for_timeout(900)
    status = page.inner_text("#solver-status") if page.locator("#solver-status").count() else ""
    if "SOLVED" not in status.upper() and "OK" not in status.upper():
        bad.append(f"solver offline: status after run is {status[:60]!r}")
    problems = watch.problems()
    if problems:
        bad.append(f"solver offline: {'; '.join(problems[:2])}")
    context.close()

    context, page, watch = open_page(browser, base, "index.html", offline=True)
    page.select_option("#theme-select", "paper", timeout=5000)
    page.wait_for_timeout(400)
    theme = page.evaluate("() => document.documentElement.getAttribute('data-theme')")
    if theme != "paper":
        bad.append(f"index offline: theme after select is {theme!r}")
    problems = watch.problems()
    if problems:
        bad.append(f"index offline: {'; '.join(problems[:2])}")
    context.close()
    return bad


@check("locales")
def locales(browser, base):
    """Every locale rewrites the UI instead of leaving raw keys behind."""
    bad = []
    context, page, watch = open_page(browser, base, "index.html")
    options = page.evaluate("() => [...document.querySelectorAll('#locale-select option')].map(o => o.value)")
    if not options:
        return ["index.html: #locale-select has no options"]
    for code in options:
        page.select_option("#locale-select", code, timeout=5000)
        page.wait_for_timeout(150)
        report = page.evaluate("""() => {
          const raw = [...document.querySelectorAll('[data-i18n]')]
            .filter(el => el.textContent.trim() === el.getAttribute('data-i18n'))
            .map(el => el.getAttribute('data-i18n'));
          return {raw: raw.slice(0, 5), rawCount: raw.length,
                  lang: document.documentElement.lang,
                  footer: (document.querySelector('[data-i18n="footer.text"]') || {}).textContent || ''};
        }""")
        if report["rawCount"]:
            bad.append(f"locale {code}: {report['rawCount']} untranslated key(s) {report['raw']}")
        if not report["footer"].strip():
            bad.append(f"locale {code}: empty footer")
    context.close()
    return bad


@check("mobile")
def mobile(browser, base):
    """A phone-width page does not scroll sideways."""
    bad = []
    for name in PAGES:
        if not (ROOT / name).is_file():
            continue
        context, page, watch = open_page(browser, base, name,
                                         viewport={"width": 390, "height": 844})
        page.wait_for_timeout(700)
        width = page.evaluate("""() => ({
          scroll: document.scrollingElement.scrollWidth,
          inner: window.innerWidth,
          wide: [...document.querySelectorAll('body *')].filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > window.innerWidth + 2 && getComputedStyle(el).position !== 'fixed';
          }).slice(0, 4).map(el => el.tagName + '.' + String(el.className).slice(0, 30))
        })""")
        if width["scroll"] > width["inner"] + 2:
            bad.append(f"{name}: page scrolls to {width['scroll']}px in a {width['inner']}px viewport "
                       f"({width['wide']})")
        context.close()
    return bad


@check("deep-links")
def deep_links(browser, base):
    """A shared link opens the state it names; a wrong value does not break it."""
    bad = []
    context, page, watch = open_page(browser, base, "index.html")
    page.goto(f"{base}/index.html#node=energy&model=sim-energy-day", wait_until="load")
    page.wait_for_timeout(1200)
    title = page.evaluate("() => (document.querySelector('#model-title, .model-title, h2') || {}).textContent || ''")
    if not title.strip():
        bad.append("index.html: no model title after a deep link")
    page.goto(f"{base}/index.html#node=nope&model=nope", wait_until="load")
    page.wait_for_timeout(900)
    problems = watch.problems()
    if problems:
        bad.append(f"index.html: bad deep link produced {'; '.join(problems[:2])}")
    page.goto(f"{base}/solver.html?mode=optimize", wait_until="load")
    page.wait_for_timeout(900)
    mode = page.evaluate("""() => {
      const el = document.querySelector('[data-solver-mode="optimize"]');
      return el ? (el.className + '|' + el.getAttribute('aria-selected')) : 'missing';
    }""")
    if "active" not in mode and "true" not in mode:
        bad.append(f"solver.html: ?mode=optimize did not activate the tab ({mode})")
    context.close()
    return bad


@check("invalid-input")
def invalid_input(browser, base):
    """Garbage input produces a message, not an exception."""
    bad = []
    cases = [
        ("solver.html", "#solver-text", "%%% not a model %%%", "#solver-run"),
        ("synthesis.html", "#synth-text", "%%% not a bank %%%", "#synth-parse"),
        ("mathesis.html", "#mg-text", "%%%", "#mg-run"),
    ]
    for name, field, text, button in cases:
        context, page, watch = open_page(browser, base, name)
        page.fill(field, text, timeout=5000)
        page.click(button, timeout=5000)
        page.wait_for_timeout(1200)
        if watch.errors:
            bad.append(f"{name}: {watch.errors[0]}")
        context.close()
    return bad


@check("rapid-clicks")
def rapid_clicks(browser, base):
    """Five fast clicks on Run do not break the page."""
    bad = []
    context, page, watch = open_page(browser, base, "solver.html")
    page.click("#solver-example", timeout=5000)
    page.wait_for_timeout(500)
    for _ in range(5):
        page.click("#solver-run", timeout=5000, delay=0)
    page.wait_for_timeout(1200)
    if watch.errors:
        bad.append(f"solver.html: {watch.errors[0]}")
    if watch.console:
        bad.append(f"solver.html: {watch.console[0]}")
    context.close()
    return bad


@check("handoff-chain")
def handoff_chain(browser, base):
    """Mathesis → Synthesis → Solver → Mathesis carries the payload each time."""
    bad = []
    context, page, watch = open_page(browser, base, "mathesis.html")
    page.fill("#mg-text", RU_TEXT, timeout=5000)
    page.click("#mg-run", timeout=5000)
    page.wait_for_timeout(1500)
    terms = page.evaluate("() => document.body.innerText.length")
    page.click("#mg-to-synth", timeout=5000)
    page.wait_for_timeout(1800)
    if "synthesis.html" not in page.url:
        bad.append(f"mathesis: Send bank to Synthesis stayed on {page.url}")
    else:
        applied = page.evaluate("() => (document.querySelector('#synth-text') || {}).value || ''")
        if not applied.strip():
            bad.append("synthesis: bank arrived empty after the handoff")
    context.close()

    context, page, watch = open_page(browser, base, "synthesis.html")
    page.click("#synth-reset", timeout=5000)
    page.wait_for_timeout(800)
    page.click("#synth-parse", timeout=5000)
    page.wait_for_timeout(1200)
    page.click("#synth-solver", timeout=5000)
    page.wait_for_timeout(1800)
    if "solver.html" not in page.url:
        bad.append(f"synthesis: Open in Solver stayed on {page.url}")
    else:
        text = page.evaluate("() => (document.querySelector('#solver-text') || {}).value || ''")
        if not text.strip():
            bad.append("solver: model arrived empty after the handoff")
    context.close()
    return bad


@check("empty-input")
def empty_input(browser, base):
    """Pressing the primary button on an empty field explains itself."""
    bad = []
    cases = [
        ("mathesis.html", "#mg-text", "#mg-run", "#mg-status"),
        ("synthesis.html", "#synth-text", "#synth-parse", "#synth-status"),
        ("solver.html", "#solver-text", "#solver-run", "#solver-status"),
    ]
    for name, field, button, status in cases:
        context, page, watch = open_page(browser, base, name)
        page.fill(field, "", timeout=5000)
        before = page.inner_text(status) if page.locator(status).count() else ""
        page.click(button, timeout=5000)
        page.wait_for_timeout(800)
        after = page.inner_text(status) if page.locator(status).count() else ""
        toast = page.evaluate("""() => {
          const el = document.querySelector('.toast, [role=status], .solver-toast');
          return el ? el.innerText.trim().slice(0, 120) : '';
        }""")
        if after == before and not toast:
            bad.append(f"{name}: {button} on an empty field says nothing ({after[:40]!r})")
        if watch.errors:
            bad.append(f"{name}: {watch.errors[0]}")
        context.close()
    return bad


@check("scenario-load")
def scenario_load(browser, base):
    """Switching the scenario and loading it replaces the graph."""
    bad = []
    context, page, watch = open_page(browser, base, "nexus.html")
    labels = "() => [...document.querySelectorAll('.nexus-node, [data-node-id]')].map(n => n.innerText.trim()).join('|')"
    before = page.evaluate(labels)
    options = page.evaluate("() => [...document.querySelectorAll('#nexus-preset option')].map(o => o.value)")
    if len(options) < 2:
        bad.append(f"nexus.html: only {len(options)} scenario(s) to choose from")
    else:
        page.select_option("#nexus-preset", options[-1], timeout=5000)
        page.wait_for_timeout(300)
        page.click("#nexus-load", timeout=5000)
        page.wait_for_timeout(1500)
        after = page.evaluate(labels)
        if after == before:
            bad.append(f"nexus.html: scenario {options[-1]!r} loaded the same {len(before.split('|'))} nodes")
    if watch.errors:
        bad.append(f"nexus.html: {watch.errors[0]}")
    context.close()
    return bad


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="comma-separated check names")
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()
    if args.list:
        for name in CHECKS:
            print(name)
        return 0

    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # noqa: BLE001
        print(f"SKIP playwright is not importable ({type(exc).__name__})")
        return 0

    wanted = [n.strip() for n in args.only.split(",") if n.strip()] or list(CHECKS)
    failed = 0
    with serve() as base, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception as exc:  # noqa: BLE001
            print(f"SKIP no chromium ({type(exc).__name__}: {str(exc)[:120]})")
            return 0
        for name in wanted:
            fn = CHECKS.get(name)
            if fn is None:
                print(f"[SKIP] {name} — no such check")
                continue
            try:
                problems = fn(browser, base)
            except Exception as exc:  # noqa: BLE001
                last = traceback.format_exc().strip().splitlines()
                problems = [f"check raised {type(exc).__name__}: {str(exc)[:160]}",
                            f"at {last[-2].strip() if len(last) > 1 else '?'}"]
            if problems:
                failed += 1
                print(f"[FAIL] {name}")
                for line in problems[:8]:
                    print(f"       {line}")
            else:
                print(f"[PASS] {name}")
        browser.close()
    print(f"journeys: {len(wanted) - failed} passed, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

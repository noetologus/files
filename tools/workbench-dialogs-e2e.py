#!/usr/bin/env python3
"""The two Workbench controls the crawler cannot judge: Rename and Delete.

Both ask for confirmation through window.prompt / window.confirm. The crawler
dismisses every dialog so a stray modal cannot wedge the run, which makes these
two look inert. This gate accepts the dialogs instead and checks the effect on
the project store, so the exemption in tools/dead-node-crawl.py is backed by a
test rather than by a comment.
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
        print(f"SKIP workbench-dialogs-e2e: Playwright is not installed ({exc.__class__.__name__}).")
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
            print(f"SKIP workbench-dialogs-e2e: Chromium is not available ({exc.__class__.__name__}).")
            server.shutdown()
            return 0
        page = browser.new_page(viewport={"width": 1500, "height": 950})
        page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
        page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: d.accept("renamed-node" if d.type == "prompt" else None))

        page.goto(f"{base}/workbench.html", wait_until="networkidle")
        page.wait_for_selector("#wb-project", timeout=15000)
        page.wait_for_timeout(1200)

        def titles() -> list[str]:
            return page.evaluate("() => Array.from(document.querySelectorAll('#wb-project option')).map(o => o.textContent)")

        before = titles()
        check("workbench has a project", bool(before), str(before))

        page.click('[data-action="rename-project"]', no_wait_after=True)
        page.wait_for_timeout(900)
        after = titles()
        check("rename changes the project title", "renamed-node" in after, f"{before} -> {after}")

        page.click('[data-action="delete-project"]', no_wait_after=True)
        page.wait_for_timeout(1200)
        remaining = titles()
        check("delete removes the renamed project", "renamed-node" not in remaining, str(remaining))
        check("delete keeps a working project", bool(remaining), str(remaining))

        # v32.3 R-7.3 crash-replay: close the tab immediately after an op (no
        # debounce wait, no commit), reopen the page, and the op is still there.
        page.wait_for_selector('[data-action="add-component"]', timeout=15000)
        page.wait_for_timeout(300)
        project_before = page.eval_on_selector("#wb-project", "el => el.value")
        count_before = page.evaluate(
            """async (id) => {
              const s = U3VE.ProjectStore.create(U3VE.ProjectStore.idbAdapter('u3ve'));
              const p = await s.getProject(id);
              return (p.journal || []).length;
            }""", project_before)
        page.click('[data-action="add-component"]')
        page.wait_for_function(
            "() => /component .* added|saved/.test((document.querySelector('.wb-status') || {}).textContent || '')",
            timeout=15000)
        # Read the journal straight out of IndexedDB right after the ack and
        # then reload: the op must be on disk without waiting for auto-commit.
        immediate = page.evaluate(
            """async (id) => {
              const s = U3VE.ProjectStore.create(U3VE.ProjectStore.idbAdapter('u3ve'));
              const p = await s.getProject(id);
              return (p.journal || []).length;
            }""", project_before)
        check("op persisted before reload", immediate > count_before, f"{count_before} -> {immediate}")
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#wb-project", timeout=15000)
        page.wait_for_timeout(900)
        count_after = page.evaluate(
            """async (id) => {
              const s = U3VE.ProjectStore.create(U3VE.ProjectStore.idbAdapter('u3ve'));
              const p = await s.getProject(id);
              return (p.journal || []).length;
            }""", project_before)
        check("crash-replay: op survives close+reload", count_after >= immediate,
              f"after reload {count_after}, before {immediate}")

        check("no page errors", not errors, str(errors[:2]))
        browser.close()

    server.shutdown()
    if failures:
        for line in failures:
            print(f"[FAIL] {line}")
        print(f"WORKBENCH DIALOGS E2E FAILED · {checks - len(failures)}/{checks} checks")
        return 1
    print(f"WORKBENCH DIALOGS E2E PASSED · {checks} checks (rename and delete act on the store)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

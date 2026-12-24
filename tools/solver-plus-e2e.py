#!/usr/bin/env python3
"""Browser proof that the single-file Solver Plus artifact is self-contained.

It must load HiGHS from the embedded payload, solve an LP and a MIP, and make no
request for assets/engines/*. A page that silently falls back to built-in
numerics would otherwise look green in a screenshot while shipping no engine.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from e2e import server  # noqa: E402


def run() -> int:
    artifact = Path(__file__).resolve().parent.parent / "u3ve-solver-plus-standalone.html"
    if not artifact.is_file():
        print("SKIP solver-plus-e2e: base archive has no Solver Plus standalone artifact.")
        return 0
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover - optional dependency
        print(f"SKIP solver-plus-e2e: Playwright is not installed ({exc.__class__.__name__}).")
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
                    print(f"SKIP solver-plus-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            page = browser.new_page(viewport={"width": 1440, "height": 960})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            engine_requests: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("request", lambda r: engine_requests.append(r.url) if "/assets/engines/" in r.url else None)

            page.goto(f"{base}/u3ve-solver-plus-standalone.html?engine=highs&mode=optimize&tabs=all",
                      wait_until="domcontentloaded")
            page.wait_for_selector("#solver-engine-state.ready", timeout=30000)
            page.wait_for_function(
                "() => /highs 1\\.16\\.1/i.test(document.querySelector('#solver-verdict')?.innerText || '')",
                timeout=30000)
            assert "ready · highs" in page.locator("#solver-engine-state").inner_text().lower(), "engine did not report ready"
            hint = page.locator("#solver-engine-hint").inner_text()
            assert "MIT" in hint and "wasm" in hint, "engine evidence is incomplete: " + hint

            # Integer knapsack exercises the MIP path in the same embedded module.
            page.locator('[data-example="1"]').click()
            page.wait_for_function(
                "() => /MIP gap/i.test(document.querySelector('#solver-stats')?.innerText || '')",
                timeout=30000)
            assert "highs 1.16.1" in page.locator("#solver-verdict").inner_text().lower(), "MIP did not run on HiGHS"

            # The equality example exercises the single-equals constraint parser through the UI.
            page.locator('[data-example="4"]').click()
            page.wait_for_function(
                "() => /objective\\s+4/i.test(document.querySelector('#solver-stats')?.innerText || '')",
                timeout=30000)
            assert "satisfied" in page.locator("#solver-constraints").inner_text().lower(), "equality constraint was not satisfied"

            assert not engine_requests, "standalone fetched an external engine asset: " + ", ".join(engine_requests[:3])
            assert not errors, "page errors: " + " | ".join(errors[:3])
            browser.close()
    print("SOLVER PLUS E2E PASSED · embedded HiGHS LP + MIP + equality, no engine requests")
    return 0


if __name__ == "__main__":
    raise SystemExit(run())

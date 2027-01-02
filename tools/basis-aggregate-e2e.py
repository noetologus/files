#!/usr/bin/env python3
"""Browser proof of the aggregate layer and the Atlas intake contour.

1. Basis builds the aggregate view (left/right basis, clusters, structure).
2. «В Атлас с агрегатом» opens Atlas with the accepted portfolio.
3. Atlas shows the portfolio and the aggregate summary.
4. A portfolio node opens as an external dossier without mutating the tree.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from e2e import server  # noqa: E402


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover - optional dependency
        print(f"SKIP basis-aggregate-e2e: Playwright is not installed ({exc.__class__.__name__}).")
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
                    print(f"SKIP basis-aggregate-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            context = browser.new_context(viewport={"width": 1440, "height": 1100})
            page = context.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())

            page.goto(f"{base}/basis.html", wait_until="networkidle")
            page.wait_for_function("() => Number(document.querySelector('#bz-count-basket')?.textContent || 0) >= 1", timeout=30000)
            page.locator('[data-view="aggregate"]').click()
            page.wait_for_function("() => /Левый базис/.test(document.querySelector('#aggregate-content')?.innerText || '')", timeout=30000)
            text = page.locator("#aggregate-content").inner_text()
            for needle in ("Правый базис", "Эмерджентность", "Кластеры", "сопряжение"):
                assert needle in text, "aggregate view is missing: " + needle

            with page.expect_popup() as popup_info:
                page.locator('[data-act="send-to-atlas"]').click()
            atlas = popup_info.value
            atlas.wait_for_load_state("networkidle")
            atlas.wait_for_selector("#portfolio-drawer:not([hidden])", timeout=30000)
            body = atlas.locator("#portfolio-content").inner_text()
            assert "ПРИНЯТЫЙ ПОРТФЕЛЬ" in body, "Atlas did not accept the portfolio"
            assert "АГРЕГАТ" in body, "Atlas did not receive the aggregate summary"
            assert atlas.locator("[data-portfolio-item]").count() >= 1, "Atlas portfolio has no items"

            atlas.locator("[data-portfolio-item]").first.click()
            atlas.wait_for_timeout(250)
            detail = atlas.locator("#detail").inner_text()
            assert "PORTFOLIO NODE" in detail or "NODE DOSSIER" in detail.upper(), "Atlas did not open the portfolio node"
            assert not errors, "page errors: " + " | ".join(errors[:3])
            browser.close()
    print("BASIS AGGREGATE E2E PASSED · aggregate view → Atlas portfolio → external node")
    return 0


if __name__ == "__main__":
    raise SystemExit(run())

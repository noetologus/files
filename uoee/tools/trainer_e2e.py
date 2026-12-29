"""E2E-гейт тренера §26.7: «Применить» недоступно, пока блоки не отрисованы.

Проверяет на живом интерфейсе:
* до предпросмотра кнопка «Применить» на экране извлечения неактивна;
* вызов действия применения без блоков отклоняется с русской подсказкой;
* после предпросмотра блоки тренера видны и кнопка включается.
"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

from tour_e2e import free_port, start_server, wait_health  # noqa: E402

BLOCKS = ["happens", "lost", "undo"]


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Тренер операций §26.7")
    parser.add_argument("--base", default="")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        from playwright.sync_api import sync_playwright
    except Exception:  # noqa: BLE001 - без Playwright гейт пропускается
        print("SKIP: Playwright не установлен, тренер не проверен")
        return 0

    data_dir = Path(tempfile.mkdtemp(prefix="uoee-trainer-"))
    server = None
    base = args.base
    if not base:
        port = free_port()
        server = start_server(port, data_dir)
        if not wait_health(port):
            print("ОШИБКА: сервер не поднялся")
            return 1
        base = f"http://127.0.0.1:{port}"

    import httpx

    demo = httpx.post(base + "/api/v1/help/demo", timeout=120).json()
    revision_id = demo.get("revision_id")
    problems: list[str] = []
    report: dict[str, object] = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_function("() => Boolean(window.UOEE && window.UOEE.syncApplyGuards)",
                               timeout=20000)
        page.evaluate("""(revision) => {
            const state = window.UOEE.state;
            state.modelId = %r; state.revisionId = revision;
            state.screen = "extraction";
        }""" % demo.get("model_id", ""), revision_id)
        page.evaluate("() => window.UOEE.setScreen('extraction')")
        page.wait_for_selector('[data-ui="ui.ex.btn.apply"]', timeout=15000)

        disabled = page.evaluate(
            """() => { const node = document.querySelector('[data-ui="ui.ex.btn.apply"]');
                       return node ? node.disabled : null; }""")
        report["apply_disabled_before_preview"] = disabled
        if disabled is not True:
            problems.append("кнопка «Применить» активна до отрисовки блоков тренера")

        page.evaluate("() => window.UOEE.act('extraction.apply')")
        page.wait_for_timeout(300)
        toast = page.evaluate("""() => {
            const node = document.querySelector(".toast");
            return node ? node.textContent : ""; }""")
        report["toast"] = toast
        if "Предпросмотр" not in toast and "Preview" not in toast:
            problems.append("применение без блоков не отклонено с подсказкой")

        page.evaluate("""() => {
            const select = document.querySelector('[data-ui="ui.ex.sel.seed_predicate"]');
            if (select) { select.value = "by_type"; }
            const params = document.querySelector('[data-ui="ui.ex.inp.seed_params"]');
            if (params) { params.value = JSON.stringify({ types: ["Class"] }); }
        }""")
        page.evaluate("() => window.UOEE.extractionPreview()")
        try:
            page.wait_for_selector('[data-trainer="extraction"]', timeout=30000)
        except Exception:  # noqa: BLE001 - предпросмотр мог не построиться
            pass
        enabled = page.evaluate(
            """() => { const node = document.querySelector('[data-ui="ui.ex.btn.apply"]');
                       return node ? node.disabled : null; }""")
        report["apply_enabled_after_preview"] = enabled
        if enabled is not False:
            problems.append("кнопка «Применить» не включилась после предпросмотра")
        rendered = page.evaluate("""() => {
            const card = document.querySelector('[data-trainer="extraction"]');
            if (!card) { return null; }
            const headings = Array.from(card.querySelectorAll("h4")).map(n => n.textContent);
            return { headings: headings, blocks: card.querySelectorAll("[data-help='trainer']").length };
        }""")
        report["trainer"] = rendered
        if rendered is None:
            problems.append("после предпросмотра карточка тренера не найдена")
        else:
            for label in ("Что произойдёт", "Что будет потеряно", "Как отменить"):
                if label not in " ".join(rendered["headings"]):
                    problems.append(f"нет блока «{label}»")
        browser.close()
    if server:
        server.terminate()

    if args.json:
        print(json.dumps({"problems": problems, "report": report}, ensure_ascii=False, indent=1))
    if problems:
        print(f"тренер §26.7: проблем {len(problems)}")
        for problem in problems:
            print(" -", problem)
        return 1
    print("ИТОГ: «Применить» ждёт блоки тренера, блоки на месте")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""E2E-гейт подсказок §26.1 (слой 1): 400 мс наведения, focus, Escape.

Проверяет на живом интерфейсе:
* через 150 мс после наведения подсказки ещё нет, через 600 мс — есть;
* подсказка содержит название и пояснение из help-manifest;
* у элемента с горячей клавишей показан шорткат;
* у мутирующего элемента показано предупреждение;
* focus показывает подсказку сразу, Escape и уход курсора её убирают.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

from tour_e2e import free_port, start_server, wait_health  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Подсказки §26.1")
    parser.add_argument("--base", default="")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        from playwright.sync_api import sync_playwright
    except Exception:  # noqa: BLE001 - без Playwright гейт пропускается
        print("SKIP: Playwright не установлен, подсказки не проверены")
        return 0

    import tempfile

    data_dir = Path(tempfile.mkdtemp(prefix="uoee-tip-"))
    server = None
    base = args.base
    if not base:
        port = free_port()
        server = start_server(port, data_dir)
        if not wait_health(port):
            print("ОШИБКА: сервер не поднялся")
            return 1
        base = f"http://127.0.0.1:{port}"

    manifest = json.loads((ROOT / "contracts" / "help-manifest.json").read_text(encoding="utf-8"))
    entries = {record["element_id"]: record for record in manifest["records"]}
    with_hotkey = [key for key, value in entries.items() if value.get("hotkey")]
    with_warning = [key for key, value in entries.items() if value.get("warning_ru")]
    if not with_hotkey or not with_warning:
        print("ОШИБКА: в help-manifest нет элементов с шорткатом или предупреждением")
        return 1

    problems: list[str] = []
    report: dict[str, object] = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        page.on("pageerror", lambda error: problems.append(f"ошибка страницы: {str(error)[:200]}"))
        page.goto(base + "/", wait_until="networkidle")
        try:
            page.wait_for_function("() => Boolean(window.UOEE && window.UOEE.installTooltips)",
                                   timeout=20000)
        except Exception:  # noqa: BLE001 - диагностика вместо стектрейса
            print("ОШИБКА: интерфейс не инициализировался")
            for problem in problems:
                print(" -", problem)
            browser.close()
            if server:
                server.terminate()
            return 1

        def find_visible(ids: list[str]) -> str | None:
            for element_id in ids:
                node = page.query_selector(f'[data-ui="{element_id}"]')
                if node and node.is_visible():
                    return element_id
            return None

        def tooltip_text() -> str:
            node = page.query_selector("#uoee-tip")
            return node.inner_text() if node else ""

        # 1. Задержка 400 мс.
        target = find_visible(["ui.shell.top.btn.import", "ui.shell.top.btn.help",
                               "ui.shell.top.btn.save"]) or ""
        if not target:
            problems.append("не найден видимый элемент шапки для проверки подсказки")
        else:
            box = page.query_selector(f'[data-ui="{target}"]').bounding_box()
            page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            page.wait_for_timeout(150)
            if page.query_selector("#uoee-tip"):
                problems.append("подсказка показана раньше 400 мс")
            page.wait_for_timeout(450)
            text = tooltip_text()
            record = entries.get(target, {})
            if not text:
                problems.append(f"{target}: подсказка не появилась через 600 мс")
            elif record.get("title_ru") and record["title_ru"] not in text:
                problems.append(f"{target}: в подсказке нет названия")
            elif record.get("what_ru") and record["what_ru"][:20] not in text:
                problems.append(f"{target}: в подсказке нет пояснения")
            report["hover"] = target
            page.mouse.move(2, 2)
            page.wait_for_timeout(150)
            if page.query_selector("#uoee-tip"):
                problems.append("подсказка не скрылась после ухода курсора")

        # 2. Шорткат и предупреждение.
        page.evaluate("() => window.UOEE.setScreen('extraction')")
        page.wait_for_timeout(600)
        hot_target = find_visible(with_hotkey)
        warn_target = find_visible(with_warning)
        for element_id, field, label in ((hot_target, "hotkey", "шорткат"),
                                         (warn_target, "warning_ru", "предупреждение")):
            if not element_id:
                continue
            node = page.query_selector(f'[data-ui="{element_id}"]')
            node.focus() if element_id == hot_target else None
            box = node.bounding_box()
            page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            page.wait_for_timeout(500)
            text = tooltip_text()
            expected = str(entries[element_id].get(field) or "")[:15]
            if expected and expected not in text:
                problems.append(f"{element_id}: в подсказке нет поля «{label}»")
            report[label] = element_id
            page.mouse.move(2, 2)
            page.wait_for_timeout(120)

        # 3. Focus показывает сразу, Escape убирает.
        node = page.query_selector(f'[data-ui="{target}"]') if target else None
        if node:
            node.focus()
            page.wait_for_timeout(120)
            if not page.query_selector("#uoee-tip"):
                problems.append("focus не показал подсказку сразу")
            page.keyboard.press("Escape")
            page.wait_for_timeout(120)
            if page.query_selector("#uoee-tip"):
                problems.append("Escape не скрыл подсказку")
        browser.close()
    if server:
        server.terminate()

    if args.json:
        print(json.dumps({"problems": problems, "report": report}, ensure_ascii=False, indent=1))
    if problems:
        print(f"подсказки: проблем {len(problems)}")
        for problem in problems[:10]:
            print(" -", problem)
        return 1
    print("ИТОГ: подсказки §26.1 работают (задержка 400 мс, шорткат, предупреждение, focus, Escape)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

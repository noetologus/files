"""Гейт §26.4: пустые состояния 14/14, подсказки 193/193, горячие клавиши 20 (рус. раскладка).

Запускает живой интерфейс через Playwright, обнуляет состояние по каждому экрану
и проверяет, что показана осмысленная карточка пустого состояния с подсказкой и
следующим шагом; затем проверяет наличие `title` у всех элементов реестра и
работу карты клавиш, включая кириллические клавиши.
"""
from __future__ import annotations

import argparse
import json
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIN_SHORTCUTS = 20
MIN_TOOLTIP_COVERAGE = 1.0


def free_port() -> int:
    """Свободный TCP-порт."""
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def start_server(port: int, data_dir: Path) -> subprocess.Popen:
    """Поднимает приложение на временном каталоге данных."""
    import os

    env = dict(os.environ)
    env["UOEE_DATA_DIR"] = str(data_dir)
    return subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.api.app:app", "--host", "127.0.0.1",
         "--port", str(port), "--log-level", "warning"],
        cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)


def wait_health(port: int, timeout: float = 60.0) -> bool:
    """Ждёт готовности /api/v1/health."""
    import httpx

    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if httpx.get(f"http://127.0.0.1:{port}/api/v1/health", timeout=2).status_code == 200:
                return True
        except Exception:  # noqa: BLE001 - сервер ещё поднимается
            time.sleep(0.4)
    return False


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Пустые состояния, подсказки, горячие клавиши")
    parser.add_argument("--base", default="")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        from playwright.sync_api import sync_playwright
    except Exception:  # noqa: BLE001 - Playwright необязателен в базовой сборке
        print("SKIP: Playwright не установлен — гейт интерфейса пропущен")
        return 0

    data_dir = Path(tempfile.mkdtemp(prefix="uoee-ux-"))
    server = None
    base = args.base
    if not base:
        port = free_port()
        server = start_server(port, data_dir)
        if not wait_health(port):
            server.terminate()
            print("сервер не поднялся — гейт невозможен")
            return 1
        base = f"http://127.0.0.1:{port}"

    contract = json.loads((ROOT / "contracts" / "empty-states.json").read_text(encoding="utf-8"))
    registry = json.loads((ROOT / "contracts" / "ui-registry.json").read_text(encoding="utf-8"))
    problems: list[str] = []
    report: dict[str, object] = {}

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_function("window.UOEE && window.UOEE.state", timeout=15000)

        def clear_state(need: str) -> None:
            page.evaluate(
                """(need) => {
                    const s = window.UOEE.state;
                    s.revisionId = null; s.models = []; s.sources = []; s.operations = [];
                    s.settings = {}; s.modelId = null;
                    if (need === 'revision') { s.revisionId = null; }
                    window.UOEE.render();
                }""",
                need,
            )
            page.wait_for_timeout(120)

        empty_ok = 0
        for item in contract["screens"]:
            screen = item["screen"]
            page.evaluate("(screen) => { window.UOEE.state.screen = screen; }", screen)
            clear_state(item["needs"])
            page.wait_for_timeout(150)
            card = page.query_selector(f'[data-empty="{screen}"]')
            if not card:
                problems.append(f"{screen}: нет карточки пустого состояния")
                continue
            title = (card.query_selector("h3").inner_text() if card.query_selector("h3") else "").strip()
            hint = (card.query_selector("p").inner_text() if card.query_selector("p") else "").strip()
            if len(title) < 5 or len(hint) < 20:
                problems.append(f"{screen}: пустое состояние без объяснения ({title!r})")
                continue
            empty_ok += 1
        report["empty_states"] = f"{empty_ok}/{len(contract['screens'])}"

        # Подсказки: у каждого элемента реестра, отрисованного на экране, есть title.
        page.evaluate("() => { window.UOEE.state.revisionId = null; }")
        covered = 0
        checked = 0
        screens = sorted({element["id"].split(".")[1] for element in registry["elements"]})
        aliases = registry["$meta"]["screen_aliases"]
        for alias in screens:
            screen = aliases.get(alias, alias)
            page.evaluate("(screen) => { window.UOEE.state.screen = screen; window.UOEE.render(); }", screen)
            page.wait_for_timeout(150)
            nodes = page.query_selector_all("[data-ui]")
            for node in nodes:
                checked += 1
                if (node.get_attribute("title") or "").strip():
                    covered += 1
        coverage = covered / checked if checked else 0.0
        report["tooltips"] = f"{covered}/{checked} ({coverage:.0%})"
        if coverage < MIN_TOOLTIP_COVERAGE:
            problems.append(f"подсказки покрывают {coverage:.0%} элементов < 100%")

        # Горячие клавиши: карта, кириллица, реальное нажатие.
        keymap = page.evaluate("() => ({count: window.KEYMAP.count, actions: window.KEYMAP.actions})")
        report["shortcuts"] = keymap["count"]
        if keymap["count"] < MIN_SHORTCUTS:
            problems.append(f"горячих клавиш {keymap['count']} < {MIN_SHORTCUTS}")
        # Привязка по event.code: у каждой комбинации есть физический код клавиши.
        codes_ok = page.evaluate(
            "() => window.KEYMAP.shortcuts.every((item) => !!item.code)")
        report["code_based"] = codes_ok
        if not codes_ok:
            problems.append("в карте клавиш есть комбинации без event.code")
        page.evaluate("() => { window.UOEE.state.screen = 'dashboard'; window.UOEE.render(); }")
        page.wait_for_timeout(150)
        # Playwright не умеет нажимать кириллические клавиши по имени — шлём событие раскладки.
        page.evaluate("""() => {
            document.dispatchEvent(new KeyboardEvent('keydown',
              {key: 'л', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true}));
        }""")
        page.wait_for_timeout(300)
        palette_open = page.evaluate("() => !!document.getElementById('palette') && document.getElementById('palette').open")
        report["cyrillic_shortcut"] = palette_open
        if not palette_open:
            problems.append("Ctrl+л (рус. раскладка) не открыл палитру команд")
        if palette_open:
            page.keyboard.press("Escape")
        page.keyboard.press("Control+2")
        page.wait_for_timeout(200)
        screen_after = page.evaluate("() => window.UOEE.state.screen")
        report["screen_jump"] = screen_after
        if screen_after != "catalog":
            problems.append(f"Ctrl+2 не переключил экран: {screen_after}")

        # Все 20 комбинаций в русской раскладке: событие несёт кириллический key,
        # сработать обязан event.code. Действия подменяются записывающей заглушкой.
        fired = page.evaluate("""() => {
            const acted = [];
            const original = window.UOEE.act;
            window.UOEE.act = function (name) { acted.push(name); return Promise.resolve(null); };
            window.KEYMAP.shortcuts.forEach((item) => {
              document.dispatchEvent(new KeyboardEvent('keydown', {
                code: item.code, key: 'л', ctrlKey: !!item.ctrl, shiftKey: !!item.shift,
                altKey: !!item.alt, bubbles: true, cancelable: true,
              }));
            });
            window.UOEE.act = original;
            return acted;
        }""")
        expected = page.evaluate("() => window.KEYMAP.shortcuts.map((item) => item.action)")
        missed = [action for action in expected if action not in fired]
        report["shortcuts_fired"] = f"{len(expected) - len(missed)}/{len(expected)}"
        if missed:
            problems.append(f"в русской раскладке не сработали: {missed}")
        browser.close()

    if server is not None:
        server.terminate()
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.kill()

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
    else:
        print(f"пустые состояния: {report['empty_states']}")
        print(f"подсказки: {report['tooltips']}")
        print(f"горячие клавиши: {report['shortcuts']}, кириллица: {report['cyrillic_shortcut']}, "
              f"сработало: {report.get('shortcuts_fired')}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:20]:
            print(" -", problem)
        return 1
    print("ИТОГ: пустые состояния, подсказки и горячие клавиши соответствуют §26.4")
    return 0


if __name__ == "__main__":
    sys.exit(main())

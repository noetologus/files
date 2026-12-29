"""E2E-гейт тура §26.4 (DoD-36 п.36): восемь шагов проходятся до конца.

Открывает живой интерфейс, запускает тур, нажимает «Далее» восемь раз и
проверяет, что на каждом шаге видна карточка с заголовком из контракта, а
после последнего шага тур закрыт и помечен завершённым. Дополнительно
проверяет «Назад» и «Пропустить».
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
    parser = argparse.ArgumentParser(description="Тур §26.4 end-to-end")
    parser.add_argument("--base", default="")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        from playwright.sync_api import sync_playwright
    except Exception:  # noqa: BLE001 - Playwright необязателен в базовой сборке
        print("SKIP: Playwright не установлен — E2E-гейт тура пропущен")
        return 0

    tour = json.loads((ROOT / "contracts" / "tour.json").read_text(encoding="utf-8"))
    steps = tour["steps"]
    problems: list[str] = []
    data_dir = Path(tempfile.mkdtemp(prefix="uoee-tour-"))
    server = None
    base = args.base
    if not base:
        # Тур идёт на демо-данных: фикстуры импортируются до старта сервера.
        import os

        env = dict(os.environ)
        env["UOEE_DATA_DIR"] = str(data_dir)
        subprocess.run([sys.executable, "-m", "backend.tools.seed_demo"], cwd=ROOT, env=env,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
        port = free_port()
        server = start_server(port, data_dir)
        if not wait_health(port):
            server.terminate()
            print("сервер не поднялся — гейт невозможен")
            return 1
        base = f"http://127.0.0.1:{port}"

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page()
            page.goto(base + "/", wait_until="networkidle")
            page.wait_for_function("window.UOEE && window.UOEE.tour", timeout=15000)

            # Демо-ревизия: тур показывает элементы, которым нужна модель.
            page.evaluate(
                """async () => {
                    const models = await fetch('/api/v1/models').then(r => r.json());
                    const list = models.models || models || [];
                    for (const model of list) {
                        const id = model.id || model.model_id;
                        const revs = await fetch('/api/v1/models/' + id + '/revisions').then(r => r.json());
                        const first = (revs.revisions || [])[0];
                        if (first) {
                            window.UOEE.state.modelId = id;
                            window.UOEE.state.revisionId = first.id || first.revision_id;
                            break;
                        }
                    }
                    window.UOEE.tour.start();
                }""")
            page.wait_for_timeout(600)

            passed: list[str] = []
            for index, step in enumerate(steps):
                number = index + 1
                try:
                    page.wait_for_selector(f'[data-ui="{step["target"]}"][data-tour="active"]',
                                           timeout=25000)
                except Exception:  # noqa: BLE001 - таймаут подсветки это дефект гейта
                    problems.append(f"шаг {number}: цель {step['target']} не подсвечена")
                card = page.query_selector("#tour-card")
                if not card or card.get_attribute("hidden") is not None:
                    problems.append(f"шаг {number}: карточка тура не показана")
                    break
                text = card.inner_text()
                if step["title_ru"] not in text:
                    problems.append(f"шаг {number}: нет заголовка {step['title_ru']!r}")
                if f"{number}/{len(steps)}" not in text:
                    problems.append(f"шаг {number}: нет счётчика прогресса")
                if page.evaluate("() => window.UOEE.state.screen") != step["screen"]:
                    problems.append(f"шаг {number}: экран не переключился на {step['screen']}")
                if index < len(steps) - 1:
                    page.click('[data-ui="ui.hp.btn.tour_next"]')
                    page.wait_for_timeout(250)
                passed.append(step["id"])

            page.click('[data-ui="ui.hp.btn.tour_next"]')
            page.wait_for_timeout(400)
            state = page.evaluate("() => window.UOEE.state.tour")
            if state.get("active"):
                problems.append("после последнего шага тур остался активным")
            if not state.get("done"):
                problems.append("тур не помечен завершённым")
            card = page.query_selector("#tour-card")
            if card and card.get_attribute("hidden") is None:
                problems.append("карточка тура осталась видимой после завершения")

            # «Назад» возвращает на предыдущий шаг, «Пропустить» закрывает карточку.
            page.evaluate("() => { window.UOEE.tour.start(); window.UOEE.tour.goto(3); }")
            page.wait_for_timeout(300)
            page.click('[data-ui="ui.hp.btn.tour_prev"]')
            page.wait_for_timeout(300)
            if page.evaluate("() => window.UOEE.state.tour.index") != 2:
                problems.append("кнопка «Назад» не вернула на шаг 3")
            page.click('[data-ui="ui.hp.btn.tour_skip"]')
            page.wait_for_timeout(300)
            if page.evaluate("() => window.UOEE.state.tour.active"):
                problems.append("кнопка «Пропустить» не закрыла тур")

            # Возобновление: состояние тура переживает перезагрузку (§26.4).
            page.evaluate("() => { window.UOEE.tour.start(); window.UOEE.tour.goto(4); }")
            page.wait_for_function(
                "() => JSON.parse(localStorage.getItem('uoee.tour') || '{}').index === 4",
                timeout=15000)
            page.reload(wait_until="networkidle")
            try:
                page.wait_for_function(
                    "() => window.UOEE && window.UOEE.state.tour && window.UOEE.state.tour.active",
                    timeout=15000)
            except Exception:  # noqa: BLE001 - отсутствие возобновления это дефект гейта
                pass
            resumed = page.evaluate("() => window.UOEE.state.tour")
            if not resumed.get("active") or resumed.get("index") != 4:
                problems.append(f"тур не возобновился после перезагрузки: {resumed}")

            # Первый запуск: предложение тура показывается один раз.
            page.evaluate("""() => {
                localStorage.removeItem('uoee.tour');
                localStorage.removeItem('uoee.tour.seen');
            }""")
            page.reload(wait_until="networkidle")
            page.wait_for_selector('[data-ui="ui.hp.btn.tour_start"]', timeout=15000)
            page.click('[data-ui="ui.hp.btn.tour_start"]')
            page.wait_for_timeout(400)
            if not page.evaluate("() => window.UOEE.state.tour.active"):
                problems.append("кнопка «Начать тур» в предложении не запустила тур")
            browser.close()
    finally:
        if server:
            server.terminate()

    if args.json:
        print(json.dumps({"steps": len(passed), "problems": problems}, ensure_ascii=False))
    else:
        print(f"тур пройден: {len(passed)}/{len(steps)} шагов")
    if problems:
        for problem in problems[:15]:
            print(" -", problem)
        return 1
    print("ИТОГ: тур из восьми шагов проходится end-to-end, «Назад» и «Пропустить» работают")
    return 0


if __name__ == "__main__":
    sys.exit(main())

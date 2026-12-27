"""Браузерный гейт контракта интерфейса §13.

Поднимает сервер на свободном порту, импортирует фикстуру, обходит все экраны
и проверяет:
* каждый из 191 элементов реестра отрисован (data-testid == id);
* каждое из 187 действий зарегистрировано в диспетчере;
* нет ошибок консоли, pageerror и ответов 4xx/5xx;
* переключение языка не оставляет сырых ключей i18n;
* темы dark/dawn/paper/contrast применяются к data-theme;
* справка и палитра открываются.

Запуск: python3 tools/ui_contract_gate.py [--headful]
Код выхода 0 — контракт выполнен.
"""
from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TTL = b"""@prefix ex: <http://e#>. @prefix owl: <http://www.w3.org/2002/07/owl#>.
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>.
ex:Thing a owl:Class ; rdfs:label "Thing"@ru .
ex:Agent a owl:Class ; rdfs:subClassOf ex:Thing ; rdfs:label "Agent"@ru .
ex:Person a owl:Class ; rdfs:subClassOf ex:Agent ; rdfs:label "Person"@ru .
ex:worksFor a owl:ObjectProperty ; rdfs:label "worksFor"@ru .
ex:Person ex:worksFor ex:Agent .
ex:Agent ex:worksFor ex:Missing .
ex:Person rdfs:subClassOf ex:Agent .
ex:Person rdfs:label "Person"@ru, "Person"@en .
ex:CycleA a owl:Class ; rdfs:subClassOf ex:CycleB .
ex:CycleB a owl:Class ; rdfs:subClassOf ex:CycleA .
ex:OntoA a owl:Ontology ; owl:imports ex:OntoB .
ex:OntoB a owl:Ontology ; owl:imports ex:OntoA .
ex:OntoA owl:imports <http://missing.example/onto> .
"""

SCREENS = ["dashboard", "catalog", "import", "library", "graph", "element", "extraction",
           "validation", "matching", "composition", "diff", "ai", "export", "ops", "settings",
           "help"]


def free_port() -> int:
    """Свободный TCP-порт."""
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def start_server(port: int, data_dir: Path) -> subprocess.Popen:
    """Запускает uvicorn с временным каталогом данных."""
    env = dict(os.environ)
    env["UOEE_DATA_DIR"] = str(data_dir)
    process = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.api.app:app", "--host", "127.0.0.1",
         "--port", str(port), "--log-level", "warning"],
        cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    return process


def wait_health(port: int, timeout: float = 40.0) -> bool:
    """Ждёт готовности /api/v1/health."""
    import httpx

    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            response = httpx.get(f"http://127.0.0.1:{port}/api/v1/health", timeout=2)
            if response.status_code == 200:
                return True
        except Exception:  # noqa: BLE001 — сервер ещё не поднялся
            time.sleep(0.4)
    return False


def import_fixture(port: int) -> str:
    """Импортирует TTL-фикстуру и возвращает revision_id."""
    import httpx

    response = httpx.post(f"http://127.0.0.1:{port}/api/v1/imports",
                          files={"file": ("gate.ttl", TTL, "text/turtle")}, timeout=60)
    response.raise_for_status()
    return response.json()["revision_id"]


def run_browser(port: int, registry: dict, headful: bool) -> tuple[list[str], dict[str, int]]:
    """Обходит экраны браузером и возвращает найденные проблемы и счётчики."""
    from playwright.sync_api import sync_playwright

    problems: list[str] = []
    counts: dict[str, int] = {}
    seen: set[str] = set()
    elements = registry["elements"]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not headful)
        page = browser.new_page(viewport={"width": 1440, "height": 960})
        page.on("pageerror", lambda error: problems.append(f"pageerror: {error}"))
        page.on("console", lambda message: problems.append(f"console: {message.text}")
                if message.type == "error" else None)
        page.on("response", lambda response: problems.append(
            f"http {response.status} {response.url}") if response.status >= 400 else None)
        page.goto(f"http://127.0.0.1:{port}/", wait_until="load")
        page.wait_for_function("window.UOEE && window.UOEE.state.models.length >= 0", timeout=20000)
        page.wait_for_timeout(1200)
        handlers = page.evaluate("Object.keys(window.UOEE.actions)")
        missing_handlers = [element["act"] for element in elements if element["act"] not in handlers]
        for act in sorted(set(missing_handlers)):
            problems.append(f"нет обработчика действия: {act}")
        page.evaluate("""() => {
          const first = document.querySelector('[data-ui="ui.catalog.tree.node"]');
          if (first) { first.click(); }
        }""")
        page.wait_for_timeout(800)
        page.evaluate("""() => {
          const node = document.querySelector('[data-testid="ui.catalog.tree.node"]');
          if (node) { window.UOEE.act('catalog.open', {node: node}); }
        }""")
        page.wait_for_timeout(1200)
        page.evaluate("""() => {
          const graphNode = document.querySelector('[data-testid="ui.wb.canvas.minimap"] circle');
          if (graphNode) { window.UOEE.act('selection.single', {node: graphNode}); }
        }""")
        page.wait_for_timeout(1200)
        exercise_flows(page, port, seen)
        page.wait_for_timeout(1500)
        for screen in SCREENS:
            page.evaluate("(name) => window.UOEE.setScreen(name)", screen)
            page.wait_for_timeout(700)
            found = page.evaluate("""() => Array.from(document.querySelectorAll('[data-testid]'))
                .map((node) => node.getAttribute('data-testid'))""")
            counts[screen] = len(found)
            seen.update(found)
        all_found = sorted({element_id for element_id in seen})
        missing = [element["id"] for element in elements if element["id"] not in all_found]
        if missing:
            problems.append(f"не отрисовано элементов: {len(missing)}: {', '.join(missing)}")
        problems.extend(theme_checks(page))
        problems.extend(language_checks(page))
        problems.extend(help_checks(page))
        problems.extend(export_checks(page))
        handled = page.evaluate("""() => (window.UOEE.state.errors || []).map(
            (error) => String((error && error.code) ? error.code : error))""")
        if handled:
            problems.append(f"обработанные ошибки действий: {', '.join(sorted(set(handled))[:5])}")
        browser.close()
    return problems, counts


def collect(page, seen: set[str]) -> None:
    """Добавляет отрисованные идентификаторы в общий набор."""
    found = page.evaluate("""() => Array.from(document.querySelectorAll('[data-testid]'))
        .map((node) => node.getAttribute('data-testid'))""")
    seen.update(found)


def exercise_flows(page, port: int, seen: set[str]) -> None:
    """Проходит сценарии, без которых часть элементов не имеет данных."""
    page.evaluate("(name) => window.UOEE.setScreen(name)", "import")
    page.wait_for_timeout(500)
    page.set_input_files("#import-file", files=[{
        "name": "gate-ui.ttl", "mimeType": "text/turtle", "buffer": TTL}])
    page.wait_for_timeout(300)
    page.evaluate("() => window.UOEE.act('import.start')")
    page.wait_for_timeout(2500)
    collect(page, seen)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "element")
    page.wait_for_timeout(600)
    page.evaluate("() => window.UOEE.act('passport.tab', {node: {value: 'provenance'}})")
    page.wait_for_timeout(800)
    collect(page, seen)
    page.evaluate("() => window.UOEE.act('ai.explain')")
    page.wait_for_timeout(1500)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "ai")
    page.wait_for_timeout(900)
    collect(page, seen)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "extraction")
    page.wait_for_timeout(600)
    page.evaluate("() => window.UOEE.extractionPreview && window.UOEE.extractionPreview()")
    page.wait_for_timeout(2500)
    collect(page, seen)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "validation")
    page.wait_for_timeout(1200)
    collect(page, seen)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "matching")
    page.wait_for_timeout(1800)
    collect(page, seen)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "workbench")
    page.wait_for_timeout(600)
    page.evaluate("() => window.UOEE.act('graph.reduce')")
    page.wait_for_timeout(1800)
    collect(page, seen)
    page.evaluate("() => window.UOEE.act('view.switch', {node: {value: 'dependency'}})")
    page.wait_for_timeout(2000)
    collect(page, seen)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "validation")
    page.wait_for_timeout(600)
    page.evaluate("() => window.UOEE.act('validation.run_all')")
    page.wait_for_timeout(3000)
    collect(page, seen)
    page.evaluate("() => { const button = document.querySelector('[data-ui=\"ui.val.btn.explain_error\"]');"
                  " if (button) { button.click(); } }")
    page.wait_for_timeout(1500)
    collect(page, seen)
    page.evaluate("() => window.UOEE.act('validation.unsupported')")
    page.wait_for_timeout(1500)
    collect(page, seen)
    page.evaluate("(name) => window.UOEE.setScreen(name)", "help")
    page.wait_for_timeout(1500)
    collect(page, seen)
    page.evaluate("() => window.UOEE.act('help.quick', {node: {value: 'shortcuts'}})")
    page.wait_for_timeout(900)
    page.evaluate("() => window.UOEE.act('help.tour')")
    page.wait_for_timeout(1500)
    collect(page, seen)


def export_checks(page) -> list[str]:
    """Проверяет сквозной экспорт: выбор формата, скачивание, блок контрольной суммы."""
    problems: list[str] = []
    page.evaluate("() => window.UOEE.setScreen('export')")
    page.wait_for_timeout(800)
    formats = page.evaluate("""() => Array.from(document.querySelectorAll(
        '[data-testid="ui.exp.sel.format"] option')).map((option) => option.value)""")
    if len(formats) < 8:
        return [f"форматов экспорта мало: {len(formats)}"]
    target = formats[-1]
    page.evaluate("(format) => window.UOEE.act('export.format', {node: {value: format}})", target)
    page.wait_for_timeout(200)
    page.evaluate("() => window.UOEE.act('export.download')")
    page.wait_for_timeout(2500)
    payload = page.evaluate("window.UOEE.state.lastExport || null")
    if not payload or payload.get("format_id") != target:
        problems.append(f"экспорт не выполнился: {payload and payload.get('format_id')} вместо {target}")
    elif len(payload.get("content") or "") < 20:
        problems.append(f"артефакт экспорта {target} пуст")
    rendered = page.evaluate("document.getElementById('view').innerText.toLowerCase()")
    if "sha256" not in rendered:
        problems.append("контрольная сумма экспорта не показана")
    return problems


def theme_checks(page) -> list[str]:
    """Проверяет применение всех тем реестра."""
    problems: list[str] = []
    for theme in ["dark", "dawn", "paper", "contrast"]:
        page.evaluate("(theme) => window.UOEE.act('settings.theme', {node: {value: theme}})", theme)
        page.wait_for_timeout(200)
        applied = page.evaluate("document.documentElement.getAttribute('data-theme')")
        if applied != theme:
            problems.append(f"тема {theme} не применилась: {applied}")
    page.evaluate("() => window.UOEE.act('settings.theme', {node: {value: 'dark'}})")
    return problems


def language_checks(page) -> list[str]:
    """Переключает язык и ищет сырые ключи i18n в тексте."""
    problems: list[str] = []
    page.evaluate("() => window.UOEE.act('settings.language', {node: {value: 'en'}})")
    page.wait_for_timeout(900)
    raw = page.evaluate("""() => {
      const text = document.body.innerText || "";
      return (text.match(/\\b(nav|act|help|app|dashboard|element|validation)\\.[a-z_]+\\b/g) || []).slice(0, 8);
    }""")
    if raw:
        problems.append(f"сырые ключи i18n (en): {raw}")
    page.evaluate("() => window.UOEE.act('settings.language', {node: {value: 'ru'}})")
    page.wait_for_timeout(600)
    return problems


def help_checks(page) -> list[str]:
    """Открывает справку и командную палитру."""
    problems: list[str] = []
    page.evaluate("() => window.UOEE.act('help.context')")
    page.wait_for_timeout(400)
    visible = page.evaluate("() => !document.getElementById('help-panel').hidden")
    if not visible:
        problems.append("панель справки не открылась")
    page.evaluate("() => window.UOEE.act('palette.open')")
    page.wait_for_timeout(400)
    count = page.evaluate("() => document.querySelectorAll('#palette-list button').length")
    if count < 10:
        problems.append(f"палитра пуста: {count}")
    page.evaluate("() => document.getElementById('palette').close()")
    return problems


def main(argv: list[str]) -> int:
    """Точка входа гейта."""
    registry = json.loads((ROOT / "contracts" / "ui-registry.json").read_text(encoding="utf-8"))
    port = free_port()
    data_dir = Path(tempfile.mkdtemp(prefix="uoee-gate-"))
    process = start_server(port, data_dir)
    try:
        if not wait_health(port):
            print("сервер не поднялся")
            output = process.stdout.read() if process.stdout else ""
            print(output[-2000:])
            return 1
        import_fixture(port)
        problems, counts = run_browser(port, registry, "--headful" in argv)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
    print("элементов в реестре:", len(registry["elements"]))
    print("по экранам:", ", ".join(f"{name}={count}" for name, count in counts.items()))
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:30]:
            print(" -", problem)
        return 1
    print("ИТОГ: браузерный контракт интерфейса выполнен")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

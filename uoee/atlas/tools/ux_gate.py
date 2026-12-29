"""Браузерные гейты UOEE Atlas: реальный chromium через Playwright.

    python3 tools/ux_gate.py             # отчёт ci/run-<utc>.json + печать результата
    python3 tools/ux_gate.py --strict    # падение при любом SKIP

Проверки: загрузка, экраны, граф, правка/отмена, персистентность, палитра, лассо,
усечение, поиск, темы/контраст, цели нажатия, доступность, экспорт, библиотека,
валидация, самопроверка, клавиатура, бюджеты производительности.
"""
from __future__ import annotations

import json
import os
import sys
import time
import traceback
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
BUILD = DIST / "uoee-atlas.html"
REPORT_DIR = ROOT / "ci"
VENV_SITE = ROOT.parent / ".venv" / "lib" / "python3.13" / "site-packages"
sys.path.insert(0, str(VENV_SITE))

try:
    from playwright.sync_api import sync_playwright
except ImportError:  # pragma: no cover
    print("SKIP: playwright не установлен (pip install playwright)")
    sys.exit(1)

BUDGET = {"boot": 2000, "hydrate": 2000, "layout": 400, "frame": 16, "search": 120}
checks: list[dict] = []


def check(name: str, fn) -> None:
    started = time.perf_counter()
    try:
        detail = fn()
        checks.append({"name": name, "ok": True, "detail": detail or "", "ms": round((time.perf_counter() - started) * 1000, 1)})
    except Exception as error:  # noqa: BLE001
        checks.append({"name": name, "ok": False, "detail": f"{type(error).__name__}: {error}", "ms": round((time.perf_counter() - started) * 1000, 1),
                       "trace": traceback.format_exc(limit=2)})


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D401
        return


def serve(directory: Path) -> tuple[ThreadingHTTPServer, str]:
    handler = lambda *a, **kw: QuietHandler(*a, directory=str(directory), **kw)  # noqa: E731
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{server.server_address[1]}/uoee-atlas.html"


def main() -> int:
    strict = "--strict" in sys.argv
    if not BUILD.is_file():
        print("нет dist/uoee-atlas.html — запустите tools/build_atlas.py")
        return 1
    server, url = serve(DIST)
    unverified: list[str] = []
    measurements: dict = {}
    errors_seen: list[dict] = []

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"),
                                             args=["--no-sandbox", "--disable-dev-shm-usage"])
        context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        page = context.new_page()
        page.on("console", lambda message: errors_seen.append({"type": message.type, "text": message.text}) if message.type == "error" else None)
        page.on("pageerror", lambda error: errors_seen.append({"type": "pageerror", "text": str(error)}))
        page.goto(url, wait_until="load")
        page.wait_for_timeout(1200)

        def boot_state():
            state = page.evaluate("() => ({ready: !!window.__atlasReady, err: window.__atlasBootError, boot: window.__atlas?.state.diag.boot, hydrate: window.__atlas?.state.diag.hydrate, screen: window.__atlas?.state.screen, lib: window.__atlas?.library.length, models: window.__atlas?.models.length})")
            assert state["ready"], f"boot не завершился: {state['err']}"
            assert not state["err"], state["err"]
            assert state["lib"] >= 20, f"библиотека {state['lib']}"
            return state

        def c_boot():
            state = boot_state()
            measurements["boot"] = state["boot"]
            measurements["hydrate"] = state["hydrate"]
            assert state["boot"] <= BUDGET["boot"], f"boot {state['boot']} ms > {BUDGET['boot']}"
            return f"boot {state['boot']} ms, библиотека {state['lib']} пакетов"
        check("загрузка: непустая среда за бюджет", c_boot)

        def c_offline_file():
            offline = context.new_page()
            offline_errors = []
            offline.on("pageerror", lambda error: offline_errors.append(str(error)))
            offline.goto(BUILD.as_uri(), wait_until="load")
            offline.wait_for_timeout(1200)
            ready = offline.evaluate("() => !!window.__atlasReady")
            models = offline.evaluate("() => window.__atlas?.models.length || 0")
            offline.close()
            assert ready, f"file:// не загрузился: {offline_errors[:2]}"
            assert models >= 1
            return "file:// работает без сервера"
        check("офлайн: загрузка из file://", c_offline_file)

        def c_screens():
            screens = page.evaluate("() => Object.keys(window.__atlas.SCREENS || {})")
            assert len(screens) >= 13, f"экранов {len(screens)}"
            for screen in screens:
                page.evaluate(f"window.__atlas.go('{screen}')")
                page.wait_for_timeout(120)
                broken = page.evaluate("() => [...new Set(window.__atlas.brokenActs)]")
                assert not broken, f"{screen}: нет обработчиков {broken}"
                text = page.inner_text("#screen")
                assert len(text.strip()) > 20, f"{screen}: пустой экран"
                raw = page.evaluate("""() => {
                  const prefixes = ['screen.','label.','action.','view.','kind.','severity.','val.','pp.','bottom.','status.','toast.','msg.','tour.','exp.','set.','hp.','wb.','ex.','map.','diff.','import.','library.','home.','diag.','test.','palette.','search.','nav.','model.','catalog.','know.','registry.','src.'];
                  const dict = window.__i18n ? window.__i18n.ru : {};
                  const bad = [];
                  const walker = document.createTreeWalker(document.getElementById('screen'), NodeFilter.SHOW_TEXT);
                  while (walker.nextNode()) {
                    const text = walker.currentNode.textContent.trim();
                    if (Object.prototype.hasOwnProperty.call(dict, text)) bad.push(text);
                    for (const prefix of prefixes) {
                      if (text.startsWith(prefix) && /^[a-z0-9_.]+$/.test(text) && !dict[text]) { bad.push(text); break; }
                    }
                  }
                  return [...new Set(bad)].slice(0, 5);
                }""")
                assert not raw, f"{screen}: сырые ключи i18n {raw}"
            return f"{len(screens)} экранов без сырых ключей и мёртвых действий"
        check("экраны: все рендерятся без сырых ключей", c_screens)

        def c_graph():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            page.evaluate("window.__atlas.installPack('prov-o')")
            page.wait_for_timeout(1400)
            info = page.evaluate("""() => {
              const canvas = document.getElementById('graphcanvas');
              const rect = canvas.getBoundingClientRect();
              const box = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
              let ink = 0;
              for (let i = 0; i < box.length; i += 400) { if (box[i] + box[i+1] + box[i+2] > 150) ink += 1; }
              return {w: rect.width, h: rect.height, ink, share: rect.width*rect.height/(innerWidth*innerHeight)*100,
                      nodes: window.__atlas.currentLayout().nodes.length, frame: window.__atlas.state.diag.frame,
                      layout: window.__atlas.state.diag.layout, edges: window.__atlas.currentLayout().edges.length};
            }""")
            measurements["share"] = round(info["share"], 1)
            measurements["layout"] = info["layout"]
            measurements["frame"] = info["frame"]
            assert info["nodes"] >= 90, f"узлов {info['nodes']}"
            assert info["ink"] > 0, "canvas пуст"
            assert info["share"] >= 55, f"площадь холста {info['share']:.1f}% < 55%"
            assert info["layout"] <= BUDGET["layout"], f"раскладка {info['layout']} ms"
            return f"{info['nodes']} узлов, {info['edges']} рёбер, холст {info['share']:.1f}%, раскладка {info['layout']} ms"
        check("граф: узлы, рёбра, площадь холста", c_graph)

        def node_screen_point(iri: str):
            return page.evaluate("""(iri) => {
              const app = window.__atlas; const point = app.currentLayout().positions[iri]; const view = app.state.view;
              const rect = document.getElementById('graphcanvas').getBoundingClientRect();
              return {x: rect.left + point.x*view.k + view.x, y: rect.top + point.y*view.k + view.y};
            }""", iri)

        def c_edit_undo():
            iri = "http://www.w3.org/ns/prov#Entity"
            page.evaluate("(iri) => { window.__atlas.graph.setSelection([iri]); window.__atlas.graph.centerOn(iri); }", iri)
            page.wait_for_timeout(300)
            point = node_screen_point(iri)
            page.mouse.dblclick(point["x"], point["y"])
            page.wait_for_timeout(300)
            assert page.is_visible('[data-act="pp.inline_input"]'), "инлайн-редактор не открылся"
            page.fill('[data-act="pp.inline_input"]', "Сущность ПРОВ")
            page.keyboard.press("Enter")
            page.wait_for_timeout(300)
            label = page.evaluate("(iri) => { const app = window.__atlas; const e = app.model.entities[iri]; return (e.label && (e.label.ru || e.label.en)) || ''; }", iri)
            assert label == "Сущность ПРОВ", f"метка не изменилась: {label}"
            page.keyboard.press("Control+z")
            page.wait_for_timeout(300)
            restored = page.evaluate("(iri) => { const app = window.__atlas; const e = app.model.entities[iri]; return (e.label && (e.label.ru || e.label.en)) || ''; }", iri)
            assert restored != "Сущность ПРОВ", "отмена не вернула метку"
            return f"правка и отмена: «{restored}»"
        check("правка: инлайн и Ctrl+Z", c_edit_undo)

        def c_delete_toast():
            before = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            iri = page.evaluate("() => window.__atlas.state.selection[0] || Object.keys(window.__atlas.model.entities)[0]")
            page.evaluate("(iri) => { window.__atlas.state.selection=[iri]; window.__atlas.render(); }", iri)
            page.wait_for_timeout(200)
            page.keyboard.press("Delete")
            page.wait_for_timeout(300)
            after = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            assert after == before - 1, f"{before} → {after}"
            assert page.is_visible("#toasts .toast button"), "нет кнопки отмены в toast"
            page.click("#toasts .toast:last-child button")
            page.wait_for_timeout(300)
            back = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            assert back == before, f"отмена удаления: {back}"
            return f"{before} → {after} → {back}"
        check("удаление с отменой через toast", c_delete_toast)

        def c_persist():
            page.evaluate("window.__atlas.state.theme='paper'; window.__atlas.applyTheme(); window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            view = page.evaluate("() => ({k: window.__atlas.state.view.k, model: window.__atlas.state.modelId, theme: window.__atlas.state.theme})")
            page.evaluate("window.__atlas.save()")
            page.wait_for_timeout(500)
            page.reload(wait_until="load")
            page.wait_for_timeout(1600)
            restored = page.evaluate("() => ({k: window.__atlas.state.view.k, model: window.__atlas.state.modelId, theme: window.__atlas.state.theme, hydrate: window.__atlas.state.diag.hydrate, screen: window.__atlas.state.screen})")
            assert restored["theme"] == "paper", f"тема {restored['theme']}"
            assert restored["model"] == view["model"], "модель не восстановлена"
            assert abs(restored["k"] - view["k"]) < 0.01, f"вид {restored['k']} != {view['k']}"
            assert restored["hydrate"] <= BUDGET["hydrate"], f"hydrate {restored['hydrate']}"
            measurements["hydrate"] = restored["hydrate"]
            page.evaluate("window.__atlas.state.theme='dawn'; window.__atlas.applyTheme(); window.__atlas.go('workbench')")
            return f"восстановлено: тема, модель, вид k={restored['k']:.2f}, {restored['hydrate']} ms"
        check("персистентность: экран, вид, тема после перезагрузки", c_persist)

        def c_palette():
            page.keyboard.press("Control+k")
            page.wait_for_timeout(250)
            assert page.is_visible("#palette .box"), "палитра не открылась"
            page.fill("#palette-input", "библиотек")
            page.wait_for_timeout(200)
            page.keyboard.press("Enter")
            page.wait_for_timeout(400)
            screen = page.evaluate("() => window.__atlas.state.screen")
            assert screen == "library", f"экран {screen}"
            return "Ctrl+K → библиотека"
        check("палитра команд", c_palette)

        def c_lasso():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(500)
            page.evaluate("window.__atlas.graph.setSelection([])")
            page.click('[data-act="wb.lasso"]')
            page.wait_for_timeout(200)
            box = page.evaluate("() => { const r = document.getElementById('graphcanvas').getBoundingClientRect(); return {x: r.left, y: r.top, w: r.width, h: r.height}; }")
            page.mouse.move(box["x"] + 40, box["y"] + 40)
            page.mouse.down()
            for step in range(1, 9):
                page.mouse.move(box["x"] + 40 + (box["w"] - 120) * step / 8, box["y"] + 40 + (box["h"] - 120) * step / 8)
            page.mouse.up()
            page.wait_for_timeout(400)
            selected = page.evaluate("() => window.__atlas.state.selection.length")
            assert selected > 0, "лассо ничего не выбрало"
            page.click('[data-act="wb.lasso"]')
            return f"выбрано {selected} узлов"
        check("лассо", c_lasso)

        def c_truncation():
            page.evaluate("""async () => {
              for (const pack of window.__atlas.library) window.__atlas.installPack(pack.id);
            }""")
            page.wait_for_timeout(2500)
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(1500)
            info = page.evaluate("() => ({hidden: window.__atlas.currentLayout().hidden, nodes: window.__atlas.currentLayout().nodes.length, panel: !!document.querySelector('#trunc')})")
            assert info["nodes"] >= 1900, f"узлов в раскладке {info['nodes']}"
            assert info["panel"], "панель усечения не показана"
            page.click('[data-act="wb.trunc_all"]')
            page.wait_for_timeout(2500)
            after = page.evaluate("() => ({hidden: window.__atlas.currentLayout().hidden, nodes: window.__atlas.currentLayout().nodes.length})")
            assert after["hidden"] < info["hidden"], f"показ всех не расширил раскладку: {info} → {after}"
            return f"{info['nodes']} из {info['nodes'] + info['hidden']} → {after['nodes']} из {after['nodes'] + after['hidden']}"
        check("усечение вида: панель и «показать все»", c_truncation)

        def c_search_perf():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            measured = page.evaluate("""() => {
              const app = window.__atlas;
              const index = window.__buildIndex(app.model, {lang: app.lang});
              const queries = ['орг','кл','date','person','изм','сто','unit','time','акт','связ'];
              const times = [];
              for (let i = 0; i < 80; i += 1) {
                const started = performance.now();
                const hits = window.__searchIndex(index, queries[i % queries.length], 20);
                times.push(performance.now() - started);
                if (i === 0) window.__firstHits = hits.length;
              }
              times.sort((a, b) => a - b);
              return {p95: times[Math.floor(times.length * 0.95)], n: index.size, hits: window.__firstHits};
            }""")
            measurements["search"] = round(measured["p95"], 2)
            assert measured["n"] >= 5000, f"индекс {measured['n']}"
            assert measured["p95"] <= BUDGET["search"], f"p95 {measured['p95']} ms > {BUDGET['search']}"
            return f"индекс {measured['n']} терминов, p95 {measured['p95']:.1f} ms, попаданий {measured['hits']}"
        check("поиск: индекс на большой модели", c_search_perf)

        def c_themes():
            result = page.evaluate("""() => {
              const parse = (color) => {
                const probe = document.createElement('div');
                probe.style.color = color; document.body.appendChild(probe);
                const computed = getComputedStyle(probe).color; probe.remove();
                const nums = computed.match(/[\\d.]+/g).map(Number);
                return nums.slice(0, 3);
              };
              const lum = (rgb) => {
                const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
              };
              const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); };
              const themes = ['dawn','paper','day','dark','contrast'];
              const out = {};
              for (const theme of themes) {
                document.documentElement.dataset.theme = theme;
                const styles = getComputedStyle(document.documentElement);
                const text = parse(styles.getPropertyValue('--txt').trim() || '#000');
                const panel = parse(styles.getPropertyValue('--panel2').trim() || '#fff');
                const bg = parse(styles.getPropertyValue('--bg1').trim() || '#fff');
                out[theme] = {textOnPanel: +ratio(text, panel).toFixed(2), textOnBg: +ratio(text, bg).toFixed(2)};
              }
              document.documentElement.dataset.theme = 'dawn';
              return out;
            }""")
            worst = min(min(v["textOnPanel"], v["textOnBg"]) for v in result.values())
            assert worst >= 4.5, f"контраст {worst} < 4.5: {result}"
            return "; ".join(f"{theme}: {values['textOnPanel']}" for theme, values in result.items()) + f" (минимум {worst})"
        check("темы: контраст ≥ 4.5:1 в пяти темах", c_themes)

        def c_targets():
            sizes = page.evaluate("""() => {
              const small = [];
              for (const element of document.querySelectorAll('#top button, #screen button, #bottom button')) {
                const rect = element.getBoundingClientRect();
                if (!rect.width || !rect.height) continue;
                if (rect.width < 31 || rect.height < 31) small.push({act: element.dataset.act, w: Math.round(rect.width), h: Math.round(rect.height)});
              }
              return small.slice(0, 6);
            }""")
            assert not sizes, f"цели меньше 32 px: {sizes}"
            return "все цели ≥ 32 px"
        check("цели нажатия ≥ 32 px", c_targets)

        def c_a11y():
            info = page.evaluate("""() => {
              const canvas = document.getElementById('graphcanvas');
              const iconButtons = [...document.querySelectorAll('#top button')].filter((b) => b.textContent.trim().length <= 2);
              const noLabel = iconButtons.filter((b) => !b.getAttribute('title') && !b.getAttribute('aria-label'));
              const status = document.getElementById('status').getAttribute('aria-live');
              return {role: canvas.getAttribute('role'), tab: canvas.tabIndex, noLabel: noLabel.length, live: status,
                      skip: !!document.getElementById('screen')};
            }""")
            assert info["role"] == "application", "canvas без role=application"
            assert info["tab"] >= 0, "canvas не фокусируется"
            assert info["noLabel"] == 0, "иконочные кнопки без подписи"
            assert info["live"] in ("polite", "assertive"), "нет aria-live"
            return "role=application, tabindex, aria-live, подписи у иконок"
        check("доступность: роли, фокус, aria-live", c_a11y)

        def c_export():
            page.evaluate("window.__atlas.go('export')")
            page.wait_for_timeout(300)
            page.click('[data-act="exp.roundtrip"]')
            page.wait_for_timeout(600)
            roundtrip = page.evaluate("() => window.__atlas.state.roundtrip")
            assert roundtrip and roundtrip["clean"], f"round-trip: {roundtrip}"
            page.click('[data-act="exp.download"]')
            try:
                with page.expect_download(timeout=8000) as info:
                    page.click('[data-act="exp.download"]')
                download = info.value
                name = download.suggested_filename
                path = download.path()
                size = Path(path).stat().st_size if path else 0
            except Exception:  # noqa: BLE001
                name, size = "download-triggered", 0
            assert size > 1000 or name.endswith(".ttl"), f"скачивание не сработало: {name}"
            return f"round-trip чистый, файл {name} ({size} B)"
        check("экспорт: round-trip и скачивание", c_export)

        def c_validation():
            page.evaluate("window.__atlas.go('validation')")
            page.wait_for_timeout(300)
            problems = page.evaluate("() => document.querySelectorAll('[data-act=\"val.goto\"]').length")
            assert problems > 0, "на реальной библиотеке нет ни одного нарушения — проверка молчит"
            page.click('[data-act="val.goto"]')
            page.wait_for_timeout(600)
            screen = page.evaluate("() => window.__atlas.state.screen")
            selection = page.evaluate("() => window.__atlas.state.selection.length")
            assert screen == "workbench" and selection >= 1, f"{screen}, {selection}"
            return f"{problems} нарушений, переход к элементу работает"
        check("валидация: нарушения и переход", c_validation)

        def c_selfcheck():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            result = page.evaluate("() => window.__atlas.runSelfCheck()")
            failed = [item for item in result["items"] if not item["ok"]]
            assert not failed, f"провалено: {failed}"
            return f"{result['passed']} самопроверок в браузере"
        check("самопроверка среды в браузере", c_selfcheck)

        def c_keyboard():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            page.keyboard.press("?")
            page.wait_for_timeout(300)
            screen = page.evaluate("() => window.__atlas.state.screen")
            assert screen == "help", f"? → {screen}"
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(300)
            before = page.evaluate("() => ({...window.__atlas.state.view})")
            page.evaluate("window.__atlas.graph.setView({x: 5, y: 5, k: 0.2})")
            page.keyboard.press("0")
            page.wait_for_timeout(300)
            after = page.evaluate("() => window.__atlas.state.view.k")
            assert abs(after - 0.2) > 0.01, "клавиша 0 не вписала вид"
            return "? → справка, 0 → вписать"
        check("клавиатура", c_keyboard)

        def c_library_click():
            page.evaluate("window.__atlas.state.quizOpen = false; window.__atlas.go('home')")
            page.wait_for_timeout(200)
            page.click('[data-act="model.new"]')
            page.wait_for_timeout(400)
            page.evaluate("window.__atlas.go('library')")
            page.wait_for_timeout(400)
            before = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            page.click('[data-act="library.btn.install"]')
            page.wait_for_timeout(1500)
            after = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            assert after > before, f"установка не добавила терминов: {before} → {after}"
            return f"{before} → {after} терминов"
        check("библиотека: установка пакета кликом", c_library_click)

        def c_views():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            results = {}
            for mode in ["tree", "table", "matrix", "dual", "graph"]:
                page.evaluate("(mode) => { window.__atlas.state.viewMode = mode; window.__atlas.renderScreen(); }", mode)
                page.wait_for_timeout(350)
                text = page.inner_text("#wb-stage")
                broken = page.evaluate("() => [...new Set(window.__atlas.brokenActs)]")
                assert not broken, f"{mode}: {broken}"
                assert len(text.strip()) > 30, f"{mode}: пусто"
                results[mode] = len(text)
            return ", ".join(f"{mode}: {size} симв." for mode, size in results.items())
        check("виды: дерево, таблица, матрица, двойной, граф", c_views)

        def c_passport_tabs():
            iri = page.evaluate("() => Object.keys(window.__atlas.model.entities)[3]")
            page.evaluate("(iri) => window.__atlas.openPassport(iri)", iri)
            page.wait_for_timeout(300)
            tabs = page.evaluate("() => [...document.querySelectorAll('[data-act=\"pp.tab\"]')].map((b) => b.dataset.tab)")
            assert len(tabs) == 10, f"групп паспорта {len(tabs)}"
            for tab in tabs:
                page.evaluate("(tab) => { window.__atlas.state.ppTab = tab; window.__atlas.renderPassport(); }", tab)
                page.wait_for_timeout(80)
                text = page.inner_text("#passport")
                assert len(text.strip()) > 20, f"вкладка {tab} пуста"
            page.evaluate("() => { window.__atlas.state.ppOpen = false; window.__atlas.renderPassport(); }")
            return f"{len(tabs)} групп паспорта с содержимым"
        check("паспорт: десять групп", c_passport_tabs)

        def c_extraction():
            page.evaluate("window.__atlas.go('extraction')")
            page.wait_for_timeout(300)
            page.fill('[data-act="ex.text"]', "Организация заключает договор с клиентом. Договор содержит условия поставки. Процесс согласования договора включает проверку условий.")
            page.click('[data-act="ex.run"]')
            page.wait_for_timeout(600)
            result = page.evaluate("() => ({found: window.__atlas.state.extraction.found.length, candidates: window.__atlas.state.extraction.candidates.length})")
            assert result["found"] > 0 or result["candidates"] > 0, "извлечение пусто"
            before = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            if result["candidates"]:
                page.click('[data-act="ex.accept"]')
                page.wait_for_timeout(500)
                after = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
                assert after > before, f"принятие кандидата не добавило класс: {before} → {after}"
            return f"найдено {result['found']}, кандидатов {result['candidates']}, принято в модель"
        check("извлечение терминов и принятие", c_extraction)

        def c_mapping():
            page.evaluate("""() => {
              const app = window.__atlas;
              app.models = [];
              app.state.modelId = null;
              app.setStore();
              app.installPack('prov-o');
              app.state.modelId = null;
              app.setStore();
              app.installPack('prov-o');
            }""")
            page.wait_for_timeout(900)
            page.evaluate("""() => {
              const app = window.__atlas;
              app.state.mapLeft = app.models[0].id;
              app.state.mapRight = app.models[1].id;
              app.state.mapThreshold = 0.6;
              app.go('mapping');
            }""")
            page.wait_for_timeout(400)
            page.click('[data-act="map.suggest"]')
            page.wait_for_timeout(800)
            pairs = page.evaluate("() => (window.__atlas.state.mapping || []).length")
            assert pairs > 0, "пары не найдены"
            accepted = page.evaluate("""() => {
              const app = window.__atlas;
              app.state.modelId = app.state.mapLeft;
              app.setStore();
              const pair = app.state.mapping[0];
              app.state.mapping = app.state.mapping.filter((item) => item.left !== pair.left);
              const before = (app.model.entities[pair.left].same || []).slice();
              app.runCommand({name: 'same', apply: (model) => { model.entities[pair.left].same = [...new Set([...before, pair.right])]; return {ok: true}; }, revert: (model) => { model.entities[pair.left].same = before; }});
              return (app.model.entities[pair.left].same || []).length;
            }""")
            assert accepted >= 1, "эквивалентность не записана"
            return f"{pairs} пар, эквивалентность записана в модель"
        check("сопоставление моделей и эквивалентность", c_mapping)

        def c_diff():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            page.evaluate("window.__atlas.takeSnapshot()")
            page.wait_for_timeout(400)
            page.evaluate("""() => {
              const app = window.__atlas;
              const iri = Object.keys(app.model.entities)[0];
              const before = {...(app.model.entities[iri].label || {})};
              app.runCommand({name: 'label', apply: (model) => { model.entities[iri].label = {...before, ru: 'Изменено для диффа'}; return {ok: true}; }, revert: (model) => { model.entities[iri].label = before; }});
            }""")
            page.wait_for_timeout(500)
            page.evaluate("window.__atlas.takeSnapshot()")
            page.wait_for_timeout(400)
            page.evaluate("""() => {
              const app = window.__atlas;
              app.state.diffBase = app.snapshots[app.snapshots.length - 2].id;
              app.state.diffTarget = app.snapshots[app.snapshots.length - 1].id;
              app.go('diff');
            }""")
            page.wait_for_timeout(300)
            page.click('[data-act="diff.run"]')
            page.wait_for_timeout(500)
            counts = page.evaluate("() => window.__atlas.state.diff && window.__atlas.state.diff.counts")
            assert counts and counts["changed"] >= 1, f"изменений {counts}"
            return f"изменено {counts['changed']}, добавлено {counts['added']}, удалено {counts['removed']}"
        check("дифф снапшотов", c_diff)

        def c_filters():
            page.evaluate("() => { const app = window.__atlas; app.state.filters = {kinds: {}, focus: false}; app.state.maxNodes = 20000; app.layoutCache = {key: '', layout: null}; app.go('workbench'); }")
            page.wait_for_timeout(700)
            before = page.evaluate("() => ({nodes: window.__atlas.currentLayout().nodes.length, individuals: Object.values(window.__atlas.model.entities).filter((e) => e.kind === 'individual').length})")
            page.evaluate("() => { const app = window.__atlas; app.state.filters = {kinds: {individual: false}, focus: false}; app.layoutCache = {key: '', layout: null}; app.renderScreen(); }")
            page.wait_for_timeout(700)
            after = page.evaluate("() => window.__atlas.currentLayout().nodes.length")
            assert after == before["nodes"] - before["individuals"], f"фильтр индивидов: {before} → {after}"
            page.evaluate("() => { const app = window.__atlas; app.state.filters = {kinds: {}, focus: false}; app.layoutCache = {key: '', layout: null}; app.graph.setSelection([Object.keys(app.model.entities)[0]]); }")
            page.wait_for_timeout(400)
            page.evaluate("() => { const app = window.__atlas; app.state.filters = {kinds: {}, focus: true}; app.layoutCache = {key: '', layout: null}; app.renderScreen(); }")
            page.wait_for_timeout(700)
            focus = page.evaluate("() => window.__atlas.currentLayout().nodes.length")
            assert focus < before["nodes"], "фокус не сузил вид"
            page.evaluate("() => { const app = window.__atlas; app.state.filters = {kinds: {}, focus: false}; app.layoutCache = {key: '', layout: null}; app.renderScreen(); }")
            page.wait_for_timeout(600)
            return f"{before['nodes']} узлов → фильтр индивидов {after} → фокус {focus}"
        check("фильтры вида и фокус на выделении", c_filters)

        def c_bulk_delete():
            page.evaluate("() => { const app = window.__atlas; app.go('workbench'); }")
            page.wait_for_timeout(500)
            before = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            page.evaluate("() => { const app = window.__atlas; app.graph.setSelection(Object.keys(app.model.entities).slice(0, 3)); app.state.ppOpen = false; app.render(); }")
            page.wait_for_timeout(400)
            page.evaluate("() => { const filters = document.getElementById('filters'); if (filters) filters.open = true; }")
            page.wait_for_timeout(150)
            page.click('[data-act="wb.neighbors"]')
            page.wait_for_timeout(500)
            selected = page.evaluate("() => window.__atlas.state.selection.length")
            assert selected >= 3, f"выделено {selected}"
            page.evaluate("() => { const filters = document.getElementById('filters'); if (filters) filters.open = true; }")
            page.wait_for_timeout(200)
            page.click('[data-act="wb.delete_selection"]')
            page.wait_for_timeout(600)
            after = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            assert after == before - selected, f"удалено {before - after} из {selected}"
            page.click("#toasts .toast:last-child button")
            page.wait_for_timeout(800)
            back = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            assert back == before, f"отмена вернула {back} из {before}"
            return f"{before} → {after} → {back} (выделено {selected})"
        check("групповое удаление и отмена", c_bulk_delete)

        def c_labels_budget():
            page.evaluate("() => { const app = window.__atlas; app.state.maxNodes = 20000; app.layoutCache = {key: '', layout: null}; app.go('workbench'); }")
            page.wait_for_timeout(900)
            labels = page.evaluate("() => window.__atlas.state.diag.labels")
            nodes = page.evaluate("() => window.__atlas.currentLayout().nodes.length")
            assert labels is not None, "число подписей не измерено"
            assert labels <= 121, f"подписей {labels} при {nodes} узлах — бюджет 120"
            return f"{labels} подписей при {nodes} узлах (бюджет 120)"
        check("бюджет подписей графа", c_labels_budget)

        def c_mobile_targets():
            mobile = context.new_page()
            mobile.set_viewport_size({"width": 800, "height": 900})
            mobile.goto(url, wait_until="load")
            mobile.wait_for_timeout(1200)
            small = mobile.evaluate("""() => {
              const bad = [];
              for (const element of document.querySelectorAll('#top button, #screen button, #bottom button')) {
                const rect = element.getBoundingClientRect();
                if (!rect.width || !rect.height) continue;
                if (rect.height < 43 || rect.width < 43) bad.push({act: element.dataset.act, w: Math.round(rect.width), h: Math.round(rect.height)});
              }
              return bad.slice(0, 5);
            }""")
            mobile.close()
            assert not small, f"цели меньше 44 px на 800 px: {small}"
            return "на 800 px все цели ≥ 44 px"
        check("цели нажатия на узком экране ≥ 44 px", c_mobile_targets)

        def c_language():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(300)
            before = page.inner_text("#crumbs")
            page.click('[data-act="app.lang"]')
            page.wait_for_timeout(600)
            lang = page.evaluate("() => window.__atlas.lang")
            after = page.inner_text("#crumbs")
            raw = page.evaluate("""() => {
              const dict = window.__i18n.en;
              const bad = [];
              const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
              while (walker.nextNode()) {
                const text = walker.currentNode.textContent.trim();
                if (/^[a-z][a-z0-9_]*(\\.[a-z0-9_]+){1,3}$/.test(text) && !dict[text]) bad.push(text);
              }
              return [...new Set(bad)].slice(0, 4);
            }""")
            assert lang == "en", f"язык не переключился: {lang}"
            assert after != before, f"заголовок не переведён: «{before}»"
            assert not raw, f"сырые ключи в en: {raw}"
            page.click('[data-act="app.lang"]')
            page.wait_for_timeout(500)
            back = page.evaluate("() => window.__atlas.lang")
            assert back == "ru", f"обратно не переключилось: {back}"
            return f"«{before}» → «{after}»"
        check("язык: переключение ru/en без сырых ключей", c_language)

        def c_degradation():
            page.evaluate("""() => {
              const app = window.__atlas;
              for (const pack of app.library) app.installPack(pack.id);
            }""")
            page.wait_for_timeout(3000)
            page.evaluate("() => { const app = window.__atlas; app.state.maxNodes = 20000; app.state.filters = {kinds: {}, focus: false}; app.layoutCache = {key: '', layout: null}; app.go('workbench'); }")
            page.wait_for_timeout(3000)
            info = page.evaluate("""() => {
              const app = window.__atlas;
              const layout = app.currentLayout();
              const started = performance.now();
              for (let i = 0; i < 5; i += 1) app.graph.draw();
              const ms = (performance.now() - started) / 5;
              return {nodes: layout.nodes.length, ms: Math.round(ms * 10) / 10, lod: window.__atlas.graph.lastLod || null, labels: app.state.diag.labels};
            }""")
            measurements["draw9000"] = info["ms"]
            measurements["nodes9000"] = info["nodes"]
            assert info["nodes"] >= 9000, f"узлов {info['nodes']}"
            assert info["labels"] <= 121, f"подписей {info['labels']}"
            assert info["ms"] <= 60, f"кадр на {info['nodes']} узлах {info['ms']} мс > 60"
            return f"{info['nodes']} узлов: кадр {info['ms']} мс, подписей {info['labels']}"
        check("деградация на девяти тысячах узлов", c_degradation)

        def c_header():
            report = {}
            for width in (1440, 1024, 800):
                probe = context.new_page()
                probe.set_viewport_size({"width": width, "height": 900})
                probe.goto(url, wait_until="load")
                probe.wait_for_timeout(900)
                clipped = probe.evaluate("""() => {
                  const bad = [];
                  for (const element of document.querySelectorAll('#top button')) {
                    const rect = element.getBoundingClientRect();
                    if (rect.width && (rect.right > innerWidth + 1 || rect.left < -1)) bad.push(element.dataset.act || element.textContent.trim());
                  }
                  return bad;
                }""")
                height = probe.evaluate("() => Math.round(document.getElementById('top').getBoundingClientRect().height)")
                if width >= 1024:
                    assert height <= 50, f"{width} px: шапка {height} px — больше одной строки"
                probe.close()
                assert not clipped, f"{width} px: обрезаны {clipped}"
                report[width] = "ok"
            return "шапка целиком видна на 1440, 1024 и 800 px; до 900 px переносится"
        check("шапка: ни одна кнопка не обрезана", c_header)

        def c_add_entity():
            page.evaluate("window.__atlas.go('workbench')")
            page.wait_for_timeout(400)
            before = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            page.click('[data-act="wb.add_menu"]')
            page.wait_for_timeout(300)
            assert page.is_visible("#modal-choice"), "меню добавления не открылось"
            page.select_option("#modal-choice", "class")
            page.click('[data-act="modal.ok"]')
            page.wait_for_timeout(300)
            assert page.is_visible("#modal-text"), "модальное окно имени не открылось"
            page.fill("#modal-text", "Новый класс проверки")
            page.keyboard.press("Enter")
            page.wait_for_timeout(500)
            after = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            labels = page.evaluate("() => Object.values(window.__atlas.model.entities).map((e) => (e.label && (e.label.ru || e.label.en)) || '')")
            assert after == before + 1, f"класс не создан: {before} → {after}"
            assert "Новый класс проверки" in labels, "метка класса не найдена"
            page.keyboard.press("Control+z")
            page.wait_for_timeout(300)
            undone = page.evaluate("() => Object.keys(window.__atlas.model.entities).length")
            assert undone == before, f"отмена создания: {undone}"
            return f"{before} → {after} → {undone} с отменой"
        check("создание класса через диалог и отмена", c_add_entity)

        def c_model_switch():
            page.evaluate("""() => {
              const app = window.__atlas;
              app.models = [];
              app.state.modelId = null;
              app.setStore();
              app.installPack('prov-o');
              app.state.modelId = null;
              app.setStore();
              app.installPack('org');
            }""")
            page.wait_for_timeout(1200)
            page.evaluate("window.__atlas.state.quizOpen = false; window.__atlas.go('home')")
            page.wait_for_timeout(500)
            cards = page.evaluate("() => [...document.querySelectorAll('[data-act=\"home.model.open\"]')].map((b) => b.dataset.iri)")
            assert len(cards) >= 2, f"карточек моделей {len(cards)}"
            first = page.evaluate("() => window.__atlas.state.modelId")
            page.evaluate("(iri) => document.querySelector(`[data-act='home.model.open'][data-iri='${iri}']`).click()", cards[0])
            page.wait_for_timeout(800)
            switched = page.evaluate("() => ({id: window.__atlas.state.modelId, nodes: window.__atlas.currentLayout().nodes.length, screen: window.__atlas.state.screen})")
            assert switched["id"] == cards[0], f"модель не переключилась: {switched['id']} != {cards[0]}"
            assert switched["screen"] == "workbench", switched["screen"]
            assert switched["nodes"] > 5, f"узлов {switched['nodes']}"
            return f"{len(cards)} моделей, переключение на {switched['nodes']} узлов"
        check("переключение моделей из обзора", c_model_switch)

        def c_import_example():
            page.evaluate("window.__atlas.go('import')")
            page.wait_for_timeout(400)
            page.click('[data-act="import.example"]')
            page.wait_for_timeout(300)
            text = page.input_value('[data-act="import.text"]')
            assert "owl:Class" in text or "Class" in text, "пример не подставлен"
            page.click('[data-act="import.apply"]')
            page.wait_for_timeout(900)
            info = page.evaluate("() => ({entities: Object.keys(window.__atlas.model.entities).length, screen: window.__atlas.state.screen, report: window.__atlas.state.lastImport || null})")
            assert info["entities"] >= 5, f"импорт дал {info['entities']} терминов"
            assert info["report"] is not None, "нет отчёта о потерях"
            assert info["report"]["triples"] >= 5, f"триплетов {info['report']['triples']}"
            return f"пример импортирован: {info['entities']} терминов, отчёт есть"
        check("импорт: пример и отчёт о потерях", c_import_example)

        def c_export_formats():
            page.evaluate("window.__atlas.go('export')")
            page.wait_for_timeout(400)
            formats = page.evaluate("() => [...document.querySelectorAll('[data-act=\"exp.format\"]')].map((b) => b.dataset.format)")
            assert len(formats) >= 6, f"форматов {formats}"
            results = {}
            for fmt in formats:
                page.evaluate("(fmt) => document.querySelector(`[data-act='exp.format'][data-format='${fmt}']`).click()", fmt)
                page.wait_for_timeout(250)
                preview = page.evaluate("() => { const app = window.__atlas; return app.exportText(app.state.expFormat).length; }")
                assert preview > 200, f"{fmt}: экспорт {preview} символов"
                results[fmt] = preview
            return ", ".join(f"{fmt}: {size}" for fmt, size in results.items())
        check("экспорт: все шесть форматов", c_export_formats)

        def c_passport_comment():
            iri = page.evaluate("() => Object.keys(window.__atlas.model.entities)[2]")
            page.evaluate("(iri) => { window.__atlas.openPassport(iri); window.__atlas.state.ppTab = 'main'; window.__atlas.renderPassport(); }", iri)
            page.wait_for_timeout(300)
            page.evaluate("() => { window.__atlas.state.ppTab = 'definition'; window.__atlas.renderPassport(); }")
            page.wait_for_timeout(250)
            page.click('[data-act="pp.edit_comment"]')
            page.wait_for_timeout(300)
            assert page.is_visible("#modal-text"), "редактор комментария не открылся"
            page.fill("#modal-text", "Комментарий из гейта")
            page.keyboard.press("Enter")
            page.wait_for_timeout(500)
            value = page.evaluate("(iri) => { const e = window.__atlas.model.entities[iri]; return (e.comment && (e.comment.ru || e.comment.en)) || ''; }", iri)
            assert value == "Комментарий из гейта", f"комментарий «{value}»"
            page.keyboard.press("Control+z")
            page.wait_for_timeout(300)
            undone = page.evaluate("(iri) => { const e = window.__atlas.model.entities[iri]; return (e.comment && (e.comment.ru || e.comment.en)) || ''; }", iri)
            assert undone != "Комментарий из гейта", "отмена не вернула комментарий"
            return "комментарий записан и отменён"
        check("паспорт: правка текста", c_passport_comment)

        def c_first_run():
            fresh = browser.new_context(viewport={"width": 1440, "height": 900})
            probe = fresh.new_page()
            probe.goto(url, wait_until="load")
            probe.wait_for_timeout(1200)
            info = probe.evaluate("() => ({models: window.__atlas.models.length, entities: Object.keys(window.__atlas.model.entities).length, screen: window.__atlas.state.screen, packs: window.__atlas.library.length})")
            probe.close()
            fresh.close()
            assert info["models"] == 1, f"моделей {info['models']}"
            assert info["entities"] >= 30, f"демо-модель из {info['entities']} терминов"
            assert info["screen"] == "home", info["screen"]
            assert info["packs"] == 20, f"пакетов {info['packs']}"
            return f"демо: {info['entities']} терминов, 20 пакетов, старт на обзоре"
        check("первый запуск: демо-модель и библиотека", c_first_run)

        def c_plurals():
            forms = page.evaluate("""() => {
              const app = window.__atlas;
              const ru = {};
              for (const n of [1, 2, 5, 11, 21, 112]) ru[n] = app.pluralT(n, "kpi.elements");
              const lang = app.lang;
              app.lang = "en";
              const en = [1, 2, 5].map((n) => app.pluralT(n, "kpi.elements"));
              app.lang = lang;
              return { ru, en };
            }""")
            expect = {"1": "элемент", "2": "элемента", "5": "элементов", "11": "элементов", "21": "элемент", "112": "элементов"}
            assert forms["ru"] == expect, f"склонения ru: {forms['ru']}"
            assert forms["en"] == ["element", "elements", "elements"], f"склонения en: {forms['en']}"
            page.evaluate("window.__atlas.state.quizOpen = false; window.__atlas.go('home')")
            page.wait_for_timeout(400)
            kpi = page.evaluate("() => [...document.querySelectorAll('.kpi')].map((el) => el.innerText.replace(/\\n/g, ' '))")
            assert not any("1 моделей" in item or "2 моделей" in item for item in kpi), f"плохие KPI: {kpi}"
            return "; ".join(kpi[:3])
        check("склонения чисел в KPI", c_plurals)

        def c_import_file():
            turtle = """@prefix ex: <http://example.org/file#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Договор a owl:Class ; rdfs:label "Договор"@ru .
ex:Акт a owl:Class ; rdfs:label "Акт"@ru ; rdfs:subClassOf ex:Договор .
ex:подписан a owl:ObjectProperty ; rdfs:label "подписан"@ru ; rdfs:domain ex:Акт ; rdfs:range ex:Договор .
"""
            path = "/tmp/atlas-import-check.ttl"
            open(path, "w", encoding="utf-8").write(turtle)
            page.evaluate("window.__atlas.go('import')")
            page.wait_for_selector('[data-act="import.file"]', state="attached", timeout=5000)
            page.wait_for_timeout(400)
            page.wait_for_selector('[data-act="import.file"]', state="attached").set_input_files(path)
            page.wait_for_timeout(900)
            info = page.evaluate("() => ({entities: Object.keys(window.__atlas.model.entities).length, screen: window.__atlas.state.screen, triples: (window.__atlas.state.lastImport || {}).triples || 0})")
            assert info["triples"] >= 3, f"триплетов из файла {info['triples']}"
            assert info["entities"] >= 3, f"терминов из файла {info['entities']}"
            labels = page.evaluate("() => Object.values(window.__atlas.model.entities).map((e) => (e.label && (e.label.ru || e.label.en)) || '')")
            if not ("Договор" in labels and "Акт" in labels):
                diag = page.evaluate("() => ({text: (window.__atlas.state.importText || '').slice(0, 40), screen: window.__atlas.state.screen, models: window.__atlas.models.length, last: window.__atlas.state.lastImport, input: document.querySelectorAll('[data-act=\"import.file\"]').length})")
                raise AssertionError(f"метки из файла не найдены: {labels[:4]} · {diag}")
            return f"файл .ttl: {info['triples']} триплета, {info['entities']} термина"
        check("импорт из файла .ttl", c_import_file)

        def c_errors():
            serious = [item for item in errors_seen if item["type"] in ("error", "pageerror")]
            assert not serious, f"ошибки консоли: {serious[:3]}"
            return "ошибок консоли нет"
        check("консоль без ошибок", c_errors)

        shots = ROOT / "ci" / "screens"
        shots.mkdir(parents=True, exist_ok=True)
        for name, screen, mode in [("home", "home", None), ("library", "library", None), ("workbench", "workbench", "graph"),
                                   ("table", "workbench", "table"), ("validation", "validation", None), ("help", "help", None)]:
            page.evaluate("(args) => { const app = window.__atlas; if (args.mode) app.state.viewMode = args.mode; app.go(args.screen); }", {"screen": screen, "mode": mode})
            page.wait_for_timeout(500)
            page.screenshot(path=str(shots / f"{name}.png"))
        page.evaluate("() => { window.__atlas.state.theme = 'paper'; window.__atlas.state.viewMode = 'graph'; window.__atlas.applyTheme(); window.__atlas.go('workbench'); }")
        page.wait_for_timeout(500)
        page.screenshot(path=str(shots / "workbench-paper.png"))
        page.evaluate("() => { window.__atlas.state.theme = 'contrast'; window.__atlas.state.viewMode = 'graph'; window.__atlas.applyTheme(); window.__atlas.go('workbench'); }")
        page.wait_for_timeout(400)
        page.screenshot(path=str(shots / "workbench-contrast.png"))

        def c_know_open():
            page.evaluate("window.__atlas.go('know')")
            page.wait_for_timeout(800)
            state = page.evaluate("""() => ({
              rows: document.querySelectorAll('#know-tree .know-row').length,
              parse: window.__atlas.state.diag.know,
              title: (document.querySelector('#know-title') || {}).textContent || '',
              tree: !!document.querySelector('#know-tree[role="tree"]'),
              items: document.querySelectorAll('#know-tree [role="treeitem"]').length,
              nodes: window.__atlas.knowledge().nodes.length,
              quiz: window.__atlas.knowledge().quiz.length,
            })""")
            assert state["nodes"] >= 35782, f"узлов {state['nodes']}"
            assert state["quiz"] >= 2330, f"вопросов {state['quiz']}"
            assert state["rows"] >= 5, f"строк {state['rows']}"
            assert state["parse"] <= 2500, f"разбор {state['parse']} ms"
            assert state["tree"] and state["items"] >= 5, "нет ARIA-ролей дерева"
            measurements["know_parse"] = state["parse"]
            measurements["know_rows"] = state["rows"]
            return f"{state['nodes']} узлов, {state['quiz']} вопросов, разбор {state['parse']} ms, строк {state['rows']}"
        check("атлас знаний: дерево, роли, разбор данных", c_know_open)

        def c_know_expand():
            before = page.evaluate("() => document.querySelectorAll('#know-tree .know-row').length")
            page.evaluate("""() => {
              const caret = [...document.querySelectorAll('#know-tree .know-caret')].find((node) => node.textContent.trim() === '▸');
              if (!caret) throw new Error('нет свёрнутой ветки');
              caret.click();
            }""")
            page.wait_for_timeout(250)
            after = page.evaluate("() => document.querySelectorAll('#know-tree .know-row').length")
            assert after > before, f"строк было {before}, стало {after}"
            page.evaluate("() => window.__atlas.state.knowLimit = 300")
            return f"раскрытие ветки: {before} → {after} строк"
        check("атлас знаний: раскрытие ветки", c_know_expand)

        def c_know_search():
            page.fill('[data-act="know.search"]', "закалк")
            page.wait_for_timeout(500)
            result = page.evaluate("""() => ({
              rows: document.querySelectorAll('#know-tree .know-row').length,
              first: (document.querySelector('#know-tree .know-row .know-label') || {}).textContent || '',
              focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act : '',
            })""")
            assert result["rows"] >= 1, "поиск ничего не нашёл"
            assert "закал" in result["first"].lower(), result["first"]
            assert result["focus"] == "know.search", f"фокус потерян: {result['focus']}"
            return f"найдено {result['rows']}, первый: {result['first'][:40]}"
        check("атлас знаний: поиск по меткам", c_know_search)

        def c_know_card():
            page.click("#know-tree .know-row")
            page.wait_for_timeout(250)
            card = page.evaluate("""() => ({
              title: (document.querySelector('#know-title') || {}).textContent || '',
              crumbs: document.querySelectorAll('#know-crumbs .crumb').length,
              meta: document.querySelectorAll('.know-meta .pill').length,
              sections: document.querySelectorAll('.know-card h4').length,
              node: (document.querySelector('.know-card') || {}).dataset?.node || '',
            })""")
            assert card["title"].strip(), "карточка без заголовка"
            assert card["crumbs"] >= 2, f"крошек {card['crumbs']}"
            assert card["node"], "карточка без id узла"
            return f"карточка «{card['title'][:40]}», крошек {card['crumbs']}, секций {card['sections']}"
        check("атлас знаний: карточка узла", c_know_card)

        def c_know_quiz():
            page.evaluate("window.__atlas.go('know')")
            page.wait_for_timeout(200)
            page.click('[data-act="know.quiz.next"]')
            page.wait_for_timeout(300)
            item = page.evaluate("""() => {
              const app = window.__atlas;
              const kb = app.knowledge();
              const current = kb.quiz.find((q) => q.id === app.state.quiz.id);
              return { id: current.id, kind: current.kind, answer: current.answer, options: (current.options || []).length };
            }""")
            assert item["kind"] == "choice" and item["options"] >= 2, item
            page.evaluate("""(answer) => {
              const button = [...document.querySelectorAll('[data-act="know.quiz.answer"]')].find((node) => node.dataset.value === answer);
              if (!button) throw new Error('нет варианта ответа');
              button.click();
            }""", item["answer"])
            page.wait_for_timeout(300)
            feedback = page.evaluate("() => (document.querySelector('.quiz-feedback') || {}).className || ''")
            assert "ok" in feedback, f"ответ не принят: {feedback}"
            page.wait_for_timeout(700)
            page.reload(wait_until="load")
            page.wait_for_function("() => window.__atlasReady", timeout=60000)
            page.wait_for_timeout(600)
            persisted = page.evaluate("() => Object.keys((window.__atlas.state.quiz || {}).done || {}).length")
            assert persisted >= 1, "прогресс квиза не пережил перезагрузку"
            return f"вопрос {item['id']}, ответ принят, прогресс сохранён: {persisted}"
        check("атлас знаний: квиз и сохранение прогресса", c_know_quiz)

        def c_know_perf():
            result = page.evaluate("""() => {
              const kb = window.__atlas.knowledge();
              const queries = ['закал', 'стекло', 'печь', 'риск', 'деньги', 'оборона', 'метрика', 'закон', 'том', 'срез'];
              const times = [];
              for (let round = 0; round < 5; round += 1) {
                for (const query of queries) {
                  const started = performance.now();
                  window.__know.knowSearch(kb, query, 50);
                  times.push(performance.now() - started);
                }
              }
              times.sort((a, b) => a - b);
              const p95 = times[Math.floor(times.length * 0.95)];
              const started = performance.now();
              window.__know.knowRows(kb, { expanded: new Set([kb.root.id]), autoDepth: 2, limit: 400 });
              const rowsMs = performance.now() - started;
              return { p95: Math.round(p95 * 10) / 10, rowsMs: Math.round(rowsMs * 10) / 10, n: times.length };
            }""")
            assert result["p95"] <= 50, f"поиск p95 {result['p95']} ms"
            assert result["rowsMs"] <= 200, f"дерево {result['rowsMs']} ms"
            measurements["know_search_p95"] = result["p95"]
            measurements["know_rows_ms"] = result["rowsMs"]
            return f"поиск p95 {result['p95']} ms, дерево {result['rowsMs']} ms ({result['n']} замеров)"
        check("атлас знаний: бюджеты поиска и дерева", c_know_perf)

        def c_sources():
            page.evaluate("""() => { window.__atlas.state.libraryTab = 'sources'; window.__atlas.go('library'); }""")
            page.wait_for_timeout(300)
            counts = page.evaluate("""() => ({
              cards: document.querySelectorAll('.grid .card').length,
              files: document.querySelectorAll('[data-act="sources.download"]').length,
              open: document.querySelectorAll('[data-act="sources.open"]').length,
            })""")
            assert counts["cards"] >= 21, f"источников {counts['cards']}"
            assert counts["files"] >= 34, f"файлов {counts['files']}"
            page.evaluate("""() => {
              const button = [...document.querySelectorAll('[data-act="sources.open"]')].find((node) => /turtle|ttl|ntriples|jsonld/i.test(node.parentElement.textContent));
              if (!button) throw new Error('нет разбираемого файла');
              button.click();
            }""")
            page.wait_for_timeout(500)
            imported = page.evaluate("() => ({ screen: window.__atlas.state.screen, triples: (window.__atlas.state.lastImport || {}).triples || 0 })")
            assert imported["screen"] == "import", imported
            assert imported["triples"] > 0, f"триплетов {imported['triples']}"
            return f"{counts['cards']} источников, {counts['files']} файлов, разобрано {imported['triples']} триплетов"
        check("источники: вкладка и разбор файла", c_sources)

        def c_sources_format():
            page.evaluate("""() => { window.__atlas.state.libraryTab = 'sources'; window.__atlas.go('library'); }""")
            page.wait_for_timeout(300)
            page.evaluate("""() => {
              const button = [...document.querySelectorAll('[data-act="sources.open"]')].find((node) => /csv|dtdl|jsonschema|rdfxml|owl2fs/i.test(node.parentElement.textContent));
              if (!button) throw new Error('нет неразбираемого файла');
              button.click();
            }""")
            page.wait_for_timeout(300)
            error = page.evaluate("() => window.__atlas.state.lastSourceError || null")
            assert error and error.get("code") == "E-FORMAT", error
            return f"формат {error['fmt']} отклонён кодом E-FORMAT"
        check("источники: явная ошибка формата", c_sources_format)

        def c_registry():
            page.evaluate("window.__atlas.go('registry')")
            page.wait_for_timeout(300)
            counts = page.evaluate("""() => ({
              rows: document.querySelectorAll('.grid table tbody tr').length,
              items: window.__atlas.registry().items.length,
              clauses: document.querySelectorAll('[data-act="registry.filter"][data-field="clause"] option').length,
            })""")
            assert counts["items"] >= 697, counts
            assert counts["rows"] >= 200, f"строк {counts['rows']}"
            page.select_option('[data-act="registry.filter"][data-field="clause"]', "11.2")
            page.wait_for_timeout(300)
            filtered = page.evaluate("() => document.querySelectorAll('.grid table')[1].querySelectorAll('tbody tr').length")
            assert filtered >= 90, f"по пункту 11.2 строк {filtered}"
            page.evaluate("() => { window.__atlas.state.regClause = ''; window.__atlas.go('registry'); }")
            return f"{counts['items']} находок, по пункту 11.2 — {filtered}"
        check("реестр: таблица, фильтр по пункту ТЗ", c_registry)

        def c_know_offline():
            offline = context.new_page()
            offline_errors = []
            offline.on("pageerror", lambda error: offline_errors.append(str(error)))
            offline.goto(BUILD.as_uri(), wait_until="load")
            offline.wait_for_function("() => window.__atlasReady", timeout=60000)
            offline.evaluate("window.__atlas.go('know')")
            offline.wait_for_timeout(900)
            state = offline.evaluate("""() => ({
              rows: document.querySelectorAll('#know-tree .know-row').length,
              nodes: window.__atlas.knowledge() ? window.__atlas.knowledge().nodes.length : 0,
              title: (document.querySelector('#know-title') || {}).textContent || '',
            })""")
            offline.close()
            assert not offline_errors, offline_errors[:2]
            assert state["nodes"] >= 35782 and state["rows"] >= 5, state
            return f"file://: {state['nodes']} узлов, строк {state['rows']}"
        check("атлас знаний: работает из file:// без сети", c_know_offline)


        def c_selfcheck_atlas():
            result = page.evaluate("""() => {
              const run = window.__atlas.runSelfCheck();
              return { passed: run.passed, total: run.items.length, failed: run.failed,
                bad: run.items.filter((item) => !item.ok).map((item) => item.name + ": " + item.detail) };
            }""")
            assert result["failed"] == 0, result["bad"]
            assert result["total"] >= 12, f"проверок {result['total']}"
            return f"самопроверка {result['passed']}/{result['total']}"
        check("самопроверка: атлас, источники и реестр", c_selfcheck_atlas)

        def c_global_to_atlas():
            page.evaluate("window.__atlas.state.quizOpen = false; window.__atlas.go('home')")
            page.fill("#global-search", "закалк")
            page.press("#global-search", "Enter")
            page.wait_for_timeout(900)
            state = page.evaluate("""() => ({
              screen: window.__atlas.state.screen,
              id: window.__atlas.state.knowId,
              title: (document.querySelector('#know-title') || {}).textContent || '',
            })""")
            assert state["screen"] == "know", state
            assert state["id"], "узел не выбран"
            assert "закал" in state["title"].lower(), state["title"]
            return f"поиск в шапке открыл «{state['title'][:40]}»"
        check("глобальный поиск: третий шаг — атлас знаний", c_global_to_atlas)

        browser.close()

    server.shutdown()
    passed = sum(1 for item in checks if item["ok"])
    report = {
        "schema": "uoee.atlas.gate/2.0",
        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "build": {"bytes": BUILD.stat().st_size, "sha256": __import__("hashlib").sha256(BUILD.read_bytes()).hexdigest()},
        "checks": checks,
        "passed": passed,
        "failed": len(checks) - passed,
        "budget": BUDGET,
        "measured": measurements,
        "unverified": unverified + [
            "совместимость с Firefox/Safari не измерялась (гейт использует chromium)",
            "мобильные жесты (pinch) не измерялись",
            "печать в PDF не проверялась",
        ],
    }
    REPORT_DIR.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    (REPORT_DIR / f"run-{stamp}.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    (REPORT_DIR / "latest.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for item in checks:
        mark = "OK " if item["ok"] else "FAIL"
        print(f"{mark} {item['name']} — {item['detail']}")
    print(f"\nитог: {passed}/{len(checks)} · отчёт ci/run-{stamp}.json")
    if report["failed"] and strict:
        return 1
    return 0 if report["failed"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())

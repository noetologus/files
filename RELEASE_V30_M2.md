# U3VE v30 · Workbench M2 — Firm Nodes, layer compiler, X-RAY, VPP

**База:** v30.2 (`e82bdad`). Это milestone M2 поверх M1; номер `30.2` сохранён, чтобы не ломать уже опубликованные standalone-артефакты. Внутренняя метка Workbench: `v30 · M2`.

## Что изменилось

### Firm Node lifecycle

- Atlas остаётся read-only: `Load from Atlas` клонирует узел в новый Firm Node.
- Уникальные имена (`Name`, `Name #2`) — два клона одного Atlas-узла не конфликтуют.
- `Rename` и `Delete` работают из шапки; удаление удаляет журнал и datasets, затем открывает следующий узел или создаёт `Microgrid`.
- Реестр `u3ve.firmNodes/1.0` синхронизирует список между вкладками (`assets/firm-nodes.js`), Workbench восстанавливает последний выбранный узел.

### Слои и компилятор

- `+ Add layer` → `text`: каждая строка `lhs = rhs` становится фрагментом; слой получает реальный `L1`, `L2`, … и активный статус.
- Пустой ввод блокируется на кнопке и в обработчике.
- Фрагменты участвуют в `NexusAssembler`, `Gates`, X-RAY и Solver handoff.
- `+ Component` использует полный шаблон: Battery/Gas замыкаются policy-законом, Solar/Wind/Load — constitutive, HeatPump/шины/Interconnector — по возможности соединяются с существующими шинами.
- `STRUCT-UNDER` теперь даёт actionable-кнопку `→ declare <symbol>`: форма добавляет типизированный параметр `decl_<symbol>` и уравнение `symbol = decl_<symbol>`, поэтому единица сохраняется и гейт действительно закрывается.

### X-RAY

- Колесо мыши масштабирует вокруг курсора.
- `−` / `+` / `Reset` / `Fit`.
- Drag панорамирует; индикатор `NN%` показывает масштаб.

### VPP / Aggregate

- Динамические дочерние узлы: `+ Add child node`, `×`, select проекта, alias.
- До 24 детей (`MAX_CHILDREN`).
- Реальная цель: `min_total_cost`, `min_total_fuel`, `min_total_emissions` или ручная формула.
- Placeholder `obj = 0` удалён; objective строится из параметров детей или из fallback `Σ dispatch`.
- `problem.objective` и pins сохраняются в проекте.

### Модальные действия

- Atlas, Aggregate, Fork, Interface, Diff и Add layer открываются в модалке (`openModal`/`closeModal`), а не в нижней панели.
- Фокус — на первом поле; `Escape` закрывает; backdrop не перекрывает страницу.
- Кнопка `Add` disabled до валидного ввода.

### Переходы

- `Open in Solver`: bank из активных слоёв → `SolverHandoff.fromBank` → sealed `u3ve.handoff/2.2` (`origin.page=workbench`) → `solver.html`.
- `Open in Stand`: выбор `sim-energy-storage` / `sim-heat-day` / `sim-energy-day` по компонентам, передача имени Firm Node в `context`.
- `workbench` добавлен в закрытый `PAGES` JS- и Python-контракта handoff.

## Файлы

- `assets/workbench-m2.js` — парсер слоёв, шаблоны компонентов, Atlas-адаптер, objective, bank.
- `assets/firm-nodes.js` — реестр Firm Node.
- `assets/shell.js` — модалки, lifecycle, слои, X-RAY, aggregate, переходы.
- `assets/aggregate.js` — динамические дети и objective без placeholder.
- `assets/workbench.css` — модалки, X-RAY, VPP-строки.
- `workbench.html` — подключение модулей и handoff-зависимостей.
- `index.html`, `synthesis.html`, `mathesis.html` — `firm-nodes.js`.
- `assets/domain/handoff.js`, `s2m_atlas/core/handoff.py` — `workbench` в `PAGES`.
- `tools/m2-check.js` — 18 headless-проверок.
- `tools/lib/workbench.js` — новые модули в тестовом загрузчике.
- `TZ_V30_M2_WORKBENCH.md` — формальное ТЗ.
- `RELEASE_V30_M2.md` — этот файл.

## Проверки

```bash
node tools/m2-check.js
node tools/s1-check.js
node tools/gates-check.js
node tools/deploy-check.js
node tools/lint.js
node tools/audit-static.js
node tools/security-check.js
python3 tools/interface-check.py
bash tools/gates.sh --fast
```

Текущий прогон: M2 18/18, S1 12/12, gates 12/12, deploy PASSED, lint PASSED, audit PASSED, security PASSED, interface PASSED. Chromium E2E: WB-01…WB-06, rename/delete, Atlas fork, Solver handoff — без `pageerror`.

## Архив

Полный интегральный архив: `releases/u3ve-v30.2-m2-full.zip` (и `.sha256`).
Он содержит исходники, `dist/`, тесты и документацию; исключены `.git`, `node_modules`, `releases`, `s2m_atlas/build`.

## Известные границы

- `Open in Stand` передаёт модель и контекст, но не строит сцену из слоёв.
- Aggregate ограничен 24 детьми.
- Без Playwright браузерные E2E печатают `SKIP`.


# ЧАСТЬ A. Аудит: что было, что стало, где разрыв
## A1. Проверка фактов, а не впечатлений
Я пересчитал реестр и мастер-спеку независимо. Арифметика агента **честная**:
| Проверка | Результат |
|---|---|
| Записи реестра | 251 (S1) + 446 (S2) = **697** ✓ |
| Сумма по 17 механизмам + 11 без механизма | 686 + 11 = 697 ✓, слияние S1+S2 совпадает с табл. 18 **по всем 17 позициям** ✓ |
| Карта покрытия (Прил. А) vs `by_section` реестра | **0 расхождений по всем 74 разделам** ✓ |
| Приоритеты | P0 = 217, P1 = 46, P2 = 58, без = 376 → 697 ✓ |
| Аудит INTEGRACT: связи | 5200+1861+1187+104 = **8352** ✓ |
| Тесты | 2165+125+30+10 = **2330** ✓ |
| Оси y и g | обе дают ровно **35 782** ✓ |
| «Сжатие» 135 297 → 120 952 знака | **1,12×**, а сам документ **вырос** в объёме |
Вывод: агент не врал в цифрах и обеспечил **трассируемость до строки источника** — это редкая и дорогая дисциплина. Но слово «сжатие» вводит в заблуждение: произошла **нормализация и дедупликация**, а не компрессия. Реальный продукт — не короткий документ, а *индекс требований с решениями по расхождениям*.
## A2. Ценность документов по существу
| Документ | Что дал不可替代ого | Слабость | Оценка (0–10) |
|---|---|---|---|
| **S1** (INTEGRACT-аудит + UOEE P0.1) | Ядро-генератор: **двойное представление + 10 законов**; 6 слоёв L0–L5; контракт адаптера; 4 запрета; 24 пункта DoD; испытания A–J | Перечислительно, нет схем/алгоритмов/чисел | **8,5** инженерная строгость / 3 исполнимость |
| **S2** (Ontology Engineering OS) | Workspace как множество моделей; профили концепций; **Extraction с замыканием и Boundary Nodes**; 12 сценариев FDE; 8 метрик Semantic Integration Score; **Query Equivalence**; buy-vs-build | 25 «Advanced» идей размывают фокус; приоритеты противоречивы | **8,0** продуктовая глубина / 3 исполнимость |
| **registry.json** | 697 атомарных требований с `src/lines/mechanism/priority/section` — **машиночитаемый каркас трассируемости** | Нет сигнатур, нет состояний, нет критериев проверки | **9** как индекс / 0 как ТЗ |
| **master_spec.docx** | Явные решения по 13 расхождениям; матрица «механизм→операция→интерфейс»; сквозные требования; статистика | **Прямо отказывается** от трёх самых рискованных контрактов (S1-0251); 0 строк кода, 0 схем, 0 порогов, 0 гейтов | **8** как аналитика / **2 как ТЗ** |
**Главный вывод аудита:** цепочка S1/S2 → registry → master_spec подняла *связность* с 3 до 8, но **исполнимость осталась на 2–3 из 10**. Агент-кодер, получив master_spec, физически не сможет собрать программу без выдумывания: нет DDL, нет сигнатур, нет алгоритмов замыкания, нет порогов, нет определения «кнопка работает». Он будет лениться не из вредности — **из-за неопределённости**. Моё ТЗ закрывает именно это.
## A3. Реестр дефектов, которые я обязан исправить (найдено, а не выдумано)
| # | Дефект | Доказательство | Последствие для кода |
|---|---|---|---|
| K-01 | **Категорийная ошибка слияния типов**: `AnnotationProperty ≡ Annotation` | табл. 52 master_spec | Property-объявление и assertion-экземпляр сольются → потеря семантики RDF/OWL |
| K-02 | Generic RDF-триплет не имеет типа в IR | 28 типов, нет `Statement` | «Без потерь» невыполнимо для произвольного RDF |
| K-03 | **Смешение осей извлечения**: `Minimal Module` (гарантия сохранности) в одном списке с `Parent Closure` (оператор) | табл. 64 | Агент реализует 10 несравнимых «режимов» → неоднозначность |
| K-04 | `Compare` оставлен режимом композиции, а `Mapping/Compose` объявлены операциями | табл. 68 vs §2.7 | View и материализация путаются |
| K-05 | **Constraint Validation отнесена к «логическому» механизму**, хотя сама спека пишет «SHACL ≠ OWL reasoning» | табл. 72 vs S2-0283 | Одна «зелёная галочка» вместо независимых результатов — прямое нарушение S1-0165 |
| K-06 | **Противоречия приоритетов не сняты**: Semantic Loss Analyzer P0 (S2-0145) vs P1 (S2-0207); Test Lab P0 (S1-0169) vs P1 (S2-0199); Dependency Resolver P0 (S2-0043) vs P1 (S2-0196) | реестр | Планирование невозможно |
| K-07 | MVP содержит AI-волну 1, но её записи помечены **P1**, а P0 определён как «обязателен для первой версии» | S2-0362 P1 + §1.5 | Определение P0 самопротиворечиво |
| K-08 | **DoD-24 не содержит AI**, а MVP-scope содержит | S1-0236 vs S2-0354 | Приёмка не покрывает объём |
| K-09 | **Инверсия зависимостей этапов**: композиция (Э4) требует reasoner+SHACL+regression (S2-0085), а они в Э5 | §11.3 | Э4 нельзя принять |
| K-10 | **Ни одного числового бюджета**: «targets after benchmark» | S1-0208 | Ни один perf-гейт не может упасть → масштаб не доказан |
| K-11 | Security: 17 пунктов без порогов (размер, ratio, timeout, RAM) | S1-0203 | Не проверяемо |
| K-12 | Reasoner unspecified: «OWL reasoner adapters» | S1-0167 | Агент возьмёт `owlrl` и назовёт это «логической согласованностью» — это **OWL 2 RL**, не full DL [[10]][[13]] |
| K-13 | DTDLParser предписан, но он **.NET-only** [[2]] | S1-0167, S2-0266 | Python-бэкенд не сможет его вызвать без сайдкара |
| K-14 | Нет реестра интерактивных элементов → «все кнопки прокликаны» непроверяемо | отсутствует | Мёртвые кнопки гарантированы |
| K-15 | Нет анти-стаб-механизма: 4 запрета декларированы, но нечем ловить | S1-0237 | Подмена парсинга заготовленным JSON пройдёт |
| K-16 | Нет git/checkpoint-протокола | отсутствует | Потеря работы при падении песочницы |
| K-17 | Нет реестра ошибок, нет пагинации, нет идемпотентности API | §4.8 | Разнобой в реализации |
| K-18 | Provenance на уровне элемента, а Test G требует «исходное утверждение» | S1-0132 vs S1-0232 | Test G провалится |
## A4. Эволюция идеи: где мы находимся
```
Стадия 1 (S1/S2)      : ЗАМЫСЕЛ      — противоречие найдено, ядро-генератор сформулирован
Стадия 2 (registry)   : ИНВЕНТАРЬ    — 697 атомов + трассируемость
Стадия 3 (master_spec): АНАЛИТИКА    — решения по расхождениям, механизмы, этапы
Стадия 4 (МОЁ ТЗ)     : ИСПОЛНЯЕМОСТЬ — контракты в коде, алгоритмы, пороги, гейты, протокол агента
```
Скачок 3→4 — единственный, который превращает документ в программу. Он требует не «ещё идей», а **инверсии направления**: не «что хотелось бы», а «что именно проверяется машинно и как падает, если не сделано».
## A5. Пакет моих решений (превосходство над предыдущими агентами)
| ID | Решение | Почему это сильнее |
|---|---|---|
| **D-01** | IR = **32 типа**: 28 + `AnnotationAssertion` (расщепление K-01) + `Statement` (K-02) + `Test` + `ControlQuery`; `Entity`→`Concept` | «Без потерь» становится доказуемым для RDF |
| **D-02** | Извлечение = **4 ортогональные оси**: Seed × ClosureOps × Guarantee × BoundaryPolicy; 10 «режимов» → пресеты | Устраняет K-03, делает алгебру замкнутой |
| **D-03** | Guarantee-уровни **G0/G1/G2/G3** с явным downgrade в отчёте; G2 = locality-based module (⊥-locality) | Обещание «сохранит семантику» заменяется проверяемым контрактом |
| **D-04** | Композиция = **2 view-режима + 5 материализаций** | Устраняет K-04 |
| **D-05** | Валидация = **4 независимых механизма** (structural / open-world logical / closed-world constraint / data) и 4 бейджа в UI | Исправляет K-05, усиливает S1-0165 |
| **D-06** | **Reasoner honesty**: OWL 2 RL (`owlrl`) в P0 + опциональный Java-сайдкар HermiT/OWLAPI; профиль **обязан** быть в capability report и в UI | Исправляет K-12; научная честность вместо маркетинга |
| **D-07** | DTDL: нативный Python-адаптер по метамодели v3 + **опциональный .NET-сайдкар** `DTDLParser` (у него есть `ParseToJson` для не-.NET сценариев [[7]]) | Исправляет K-13 без блокировки |
| **D-08** | **Traceability Gate на registry.json**: все 697 записей обязаны быть связаны с REQ+тестом либо явно отложены с причиной и этапoм | «Без потери информации» становится **машинной проверкой**, а не обещанием |
| **D-09** | **UI Interaction Registry** + Playwright-краулер: 100 % зарегистрированных элементов прокликаны с проверкой реального эффекта | Буквально «прокликать все кнопки», K-14 |
| **D-10** | **Anti-stub AST-детекторы** + запрет фикстур в `src/` + запрет fake-progress | Ловит K-15 автоматически |
| **D-11** | **10 вертикалей линтеров L0–L9** + **13 гейтов G0–G12**, fail-closed | Качество не декларируется, а блокирует |
| **D-12** | **Walking skeleton первым**: к концу M1 реальная вертикаль upload→parse→IR→Postgres→graph→passport→export | Убивает «демо-интерфейс» на старте |
| **D-13** | **Git-протокол**: commit на каждую задачу, push немедленно, checkpoint ≤10 мин, `git bundle` при отказе сети, `.agent/state.json` для восстановления | Работа не пропадает (K-16) |
| **D-14** | **Числовые бюджеты** + эталонная машина + правило rebaseline | K-10, K-11 закрыты |
| **D-15** | **Determinism-by-design**: канонический хеш каждого артефакта, повторный запуск байт-в-байт | Закон 3 (воспроизводимость) becomes testable |
| **D-16** | Statement-level provenance (`prov_statement`), Test G проходит | K-18 |
| **D-17** | Единый **P0 := MVP**, AI-волна 1 внутри P0, **DoD-30** | K-06/07/08 |
| **D-18** | Порядок этапов: **валидационная база до композиции** | K-09 |
| **D-19** | Sigma.js (WebGL) + graphology как renderer-порт; **никакого force-layout в браузере** на >2k узлов (раскладка серверная/предрасчёт) [[47]][[40]] | Реальные 100k узлов, а не обещание |
| **D-20** | Реестр ошибок `UOEE-EXXXX`, идемпотентность, пагинация, job-контракт | K-17 |
| **D-21** | Мутационное тестирование как **гейт качества тестов**, а не «фича P2» | Ловит пустые тесты — главную форму лени агента |
| **D-22** | Протокол анти-лени: запрет остановок, ledger, resume, запрет «сократить объём молча» | Прямой ответ на запрос |
## A6. Что загружать агенту
1. **Моё ТЗ ниже** — единственный источник истины.
2. `index.2.html` (INTEGRACT v9) — как UX-референс **и как обязательный фикстур** для Test J.
3. `UOEE_registry.json` — **обязательно**: на нём работает Traceability Gate G0.4.
4. `UOEE_master_spec.docx` — **не загружать** (или пометить read-only background). Он содержит дефекты K-01…K-18; при конфликте побеждает ТЗ. Реестр расхождений ниже — часть ТЗ.
---
---

# ЧАСТЬ B. ЕДИНОЕ ТЗ

```
================================================================================
UOEE — UNIVERSAL ONTOLOGY ENGINEERING ENVIRONMENT
BUILD SPECIFICATION v1.0 · SINGLE SOURCE OF TRUTH · EXECUTABLE CONTRACT
Адресат: агент-разработчик (autonomous coding agent)
Статус: ОБЯЗАТЕЛЕН К ИСПОЛНЕНИЮ БЕЗ СОКРАЩЕНИЯ ОБЪЁМА
Приоритет документа: выше любых других файлов, кроме явного письменного
                     распоряжения владельца продукта
================================================================================
```
## 0. ПРОТОКОЛ РАБОТЫ АГЕНТА (читать первым, исполнять всегда)
### 0.1 Определения
- **Задача (Task)** — атомарная единица §23. Имеет ID, DoD, тесты, commit.
- **Гейт (Gate)** — машинная проверка §18. Красный гейт = работа НЕ принята.
- **Веха (Milestone)** — M0…M8 §22. Закрывается только всеми своими гейтами.
- **Ledger** — `.agent/ledger.jsonl`,_append-only_ журнал задач.
- **State** — `.agent/state.json`, точка восстановления.
### 0.2 Главный цикл (исполнять буквально, без пропусков)
```
LOOP:
  1. state = read(.agent/state.json)            # если нет — создать
  2. task  = first task in §23 with status != DONE and all deps DONE
  3. if task is None:
        run ALL gates G0..G12
        if all green and DoD-30 all true -> goto FINISH
        else -> create fix-tasks in ledger, goto 2
  4. announce: "TASK <id> START: <title>"
  5. implement code + tests + docs (никаких заглушек, §20)
  6. run: gates of current milestone (§22) + task-specific tests
  7. if any red: fix, goto 6      # ЗАПРЕЩЕНО переходить к п.8 с красным
  8. update docs/traceability.csv, .agent/ledger.jsonl, .agent/state.json
  9. git add -A && git commit && git push   (§19, ОБЯЗАТЕЛЬНО)
 10. print: "TASK <id> DONE | tests: N passed | gates: <list> GREEN | commit <sha>"
 11. goto 1                        # НЕМЕДЛЕННО, без вопроса «продолжать?»
FINISH:
  tag release, push tags, print DoD-30 table with evidence links, STOP
```
### 0.3 ЗАПРЕЩЁННО (нарушение = провал задания)
| # | Запрет |
|---|---|
| F-01 | Останавливаться и спрашивать «продолжать ли», «сделать ли остальное», «нужно ли ещё» |
| F-02 | Писать «здесь можно расширить», «оставлено как упражнение», «аналогично для остальных», «...» вместо кода |
| F-03 | Выдавать план/описание вместо работающего кода |
| F-04 | Уменьшать объём молча. Любое отклонение → ADR + запись `SCOPE_DEVIATION` в ledger + продолжение остальных задач |
| F-05 | Стаб-функции, `pass`, `NotImplementedError`, `TODO` в `src/` (§20) |
| F-06 | Подменять парсинг заготовленным JSON; подменять валидацию текстом LLM |
| F-07 | `--no-verify`, `git push --force` в защищённые ветки, отключение гейтов, `# type: ignore` без ADR |
| F-08 | Ослаблять пороги покрытия/мутации/бюджетов ради «зелёного» |
| F-09 | `pytest.mark.skip`, `xit`, `test.skip`, `@Disabled` без ADR и без issue-ссылки |
| F-10 | Коммитить без push; копить >1 незакоммиченной задачи |
| F-11 | Останавливаться из-за «слишком большой задачи» — декомпозировать в ledger и сделать все подзадачи |
| F-12 | Возвращать пользователю незавершённую веху как готовую |
| F-13 | Молча ловить исключения (`except: pass`), глотать ошибки парсинга |
| F-14 | Считать «зелёный синтаксис» валидацией модели (§10) |
### 0.4 Единственные легальные причины остановиться
1. Все вехи закрыты, DoD-30 = true, релиз запушен.
2. Требуется секрет/доступ, которого нет (креды remote, лицензионный файл). Тогда: записать `BLOCKED` в ledger, **сформулировать один точный вопрос**, и **продолжить все незаблокированные задачи**.
3. Владелец продукта письменно изменил объём.
### 0.5 Формат ledger (одна строка на событие)
```json
{"ts":"2026-12-25T12:00:00Z","task":"T-041","event":"DONE","milestone":"M4",
 "req":["REQ-EX-003"],"registry":["S1-0142","S2-0056"],
 "tests":["test_closure_parent","test_lbm_bot_locality"],
 "gates":["G2","G3","G4","G5"],"commit":"a1b2c3d","files":17,"loc":+842,
 "evidence":"ci/run-2026-12-25-01.json","notes":""}
```

### 0.6 Формат state
```json
{"schema":1,"milestone":"M4","last_done":"T-041","next":"T-042",
 "gates_last":{"G0":"GREEN","G5":"GREEN"},"blocked":[],
 "uncommitted":false,"last_push":"2026-12-25T12:00:03Z","remote":"origin/main"}
```

### 0.7 Восстановление после падения песочницы
```bash
git clone "$UOEE_REMOTE" uoee && cd uoee
cat .agent/state.json                 # точка возврата
make bootstrap                        # §19.5
make gates MS=$(.agent/next_milestone) # проверить, что заявленное зелёное — зелёное
# продолжить LOOP с state.next; НЕ переделывать DONE-задачи
```
---
## 1. ПРОДУКТ, ОБЪЁМ P0, ВНЕ ОБЪЁМА
### 1.1 Продукт
Инженерная среда (не просмотрщик): FDE импортирует чужие модели, понимает их, извлекает модуль с доказанной сохранностью, сопоставляет, компонует, валидирует, экспортирует, передаёт заказчику. Метафора — **IDE для онтологий**.
### 1.2 Определение P0 (единственное, отменяет все прежние трактовки)
**P0 := MVP := вехи M0…M8 §22.** Приоритеты реестра P1/P2 вне §22 — отложены, но обязаны быть учтены Traceability Gate как `DEFERRED` с указанием вехи.
AI-волна 1 (8 функций §12) **входит в P0**.
### 1.3 Обязательный объём P0 (свод)
| Блок | Обязательный минимум |
|---|---|
| Импорт | RDF/XML, Turtle, N-Triples, N-Quads, TriG, JSON-LD; OWL 2 (RDF/XML + Functional Syntax); JSON Schema 2020-12; DTDL v3; CSV; XLSX; ZIP; профиль CIM; профиль INTEGRACT; профиль `uoee.custom` |
| Ядро | L0…L5 (§2), IR-32 (§3), Adapter SDK-12 (§4), Postgres (§5), Operation contract (§6) |
| Операции | Import, Inspect, Understand, Select, Extract, Map, Compose, Validate, Export, Deliver, Evolve (§7–§11) |
| UI | 13 экранов, 11 представлений, 9 линз, 6 уровней зума, 2 режима, паспорт из 10 блоков, 5 студий (§14) |
| Валидация | 10 уровней / 4 механизма / 10 лабораторий (§10) |
| AI | 8 функций волны 1 + ledger + approval (§12) |
| Качество | Линтеры L0–L9, тесты T0–T9, гейты G0–G12 (§16–§18) |
| Миграция | INTEGRACT: точные счётчики + отчёт (§21.3) |
### 1.4 Вне P0 (архитектурно预留, реализовывать НЕЛЬЗЯ — распыление)
Мультиагентный оркестратор; автоматическое создание новых логических языков; доказательство матгипотез; физическая симуляция двойников; Marketplace; многоорганизационная федерация; автономная эволюция; медицинские терминологии (SNOMED/FHIR); 25 «Advanced» анализаторов; workflow-конструктор с GUI.
Для каждого — **порт-интерфейс + ADR «почему отложено»** (это проверяется G0.4).
---
## 2. АРХИТЕКТУРА (границы проверяются линтером, а не словами)
### 2.1 Процессная модель
Один backend-процесс (FastAPI) + изолированные воркеры парсеров/валидаторов (subprocess, лимиты) + опциональные сайдкары (Java OWLAPI/HermiT, .NET DTDLParser) + Postgres + объектное хранилище (FS/S3) + SPA. **Микросервисы запрещены в P0.**
### 2.2 Слои и правило зависимостей
```
L5 services   →  L4 projections  →  L3 graphindex  →  L2 ir  →  L1 native  →  L0 archive
                         ↘            ↓             ↙
                              core (identity, provenance, operations, errors)
adapters/* → ports/* ; api/* → services/* ; services/* → ports/*
ЗАПРЕЩЕНО: любой импорт вверх; adapters → api; ir → adapters; core → anything outer
```
### 2.3 Дерево репозитория (создать буквально в T-001)
```
uoee/
├─ .agent/{state.json,ledger.jsonl,checkpoints/}
├─ .github/workflows/{ci.yml,nightly.yml,release.yml}
├─ docs/
│  ├─ SPEC.md                  # копия этого ТЗ (обязательна, синхронизируется)
│  ├─ traceability.csv         # req_id,registry_id,test_id,code_path,status,milestone
│  ├─ adr/ADR-0001-*.md …
│  ├─ architecture.md, api.md, deployment.md, limitations.md
│  └─ budgets.yaml             # числовые бюджеты §15 (машиночитаемо)
├─ contracts/
│  ├─ ir.schema.json           # §3
│  ├─ openapi.yaml             # §13 (генерируется + проверяется)
│  ├─ errors.yaml              # §24.1
│  ├─ ui-registry.json         # §14.3 (авторитетный список элементов)
│  ├─ capability.schema.json, loss-report.schema.json, operation.schema.json
│  └─ fixtures-manifest.yaml   # §21.1 с sha256
├─ backend/
│  ├─ core/{identity,hashing,provenance,errors,operations,tx,config,logging}.py
│  ├─ archive/            # L0
│  ├─ native/             # L1 модели
│  ├─ ir/                 # L2
│  ├─ graphindex/         # L3
│  ├─ projections/        # L4
│  ├─ services/           # L5: import_,extraction,matching,composition,validation,diff,export,ai,search
│  ├─ ports/              # Protocol-интерфейсы (адаптер, reasoner, renderer-данные, llm, store)
│  ├─ adapters/{rdf,owl,dtdl,jsonschema,csv,xlsx,zip_,cim,integract,custom}/
│  ├─ sidecars/{java_owl/,dotnet_dtdl/}    # опциональные, с capability-декларацией
│  ├─ api/{routers/,schemas/,deps.py,jobs.py}
│  ├─ db/{models.py,migrations/,session.py}
│  └─ workers/{runner.py,limits.py}
├─ frontend/
│  ├─ src/{shell,catalog,workbench,passport,studios,validation,diff,ai,settings,api,state,ui-kit}
│  ├─ src/**/*.test.ts(x)
│  └─ e2e/{crawler.spec.ts,screens/*.spec.ts,a11y.spec.ts}
├─ tests/
│  ├─ unit/ contract/ integration/ property/ golden/ perf/ security/ semantic/ migration/
│  └─ fixtures/{real/,generated/,integract/}
├─ tools/
│  ├─ traceability.py  ui_registry_check.py  anti_stub.py  spec_conformance.py
│  ├─ budgets_check.py  determinism_check.py  gen_fixtures.py  error_registry_check.py
│  └─ coverage_gate.py  mutation_gate.py  perf_gate.py
├─ ci/{gates.sh,run_gates.py,reference-machine.md}
├─ Makefile  pyproject.toml  package.json  docker-compose.yml  .pre-commit-config.yaml
└─ README.md
```
### 2.4 Стек (фиксирован; отклонение только через ADR)
| Слой | Технология | Обоснование |
|---|---|---|
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic | зрелость семантических библиотек |
| RDF | `rdflib` ≥7 | все синтаксисы RDF |
| OWL-вывод | `owlrl` (OWL 2 RL) + опц. Java-сайдкар OWLAPI/HermiT/ELK | `owlrl` — **только RL**, не full DL [[10]][[13]]; профиль декларировать |
| SHACL | `pySHACL` | валидация графов; зависит от owlrl [[12]] |
| JSON Schema | `jsonschema` (2020-12) | |
| DTDL | нативный Python-адаптер v3 + опц. .NET `DTDLParser` сайдкар | библиотека .NET-only [[2]], имеет `ParseToJson` для внешних сценариев [[7]] |
| Matching | собственный детерминированный каскад §9; LogMap/AML — **опциональные сайдкары после benchmark** [[19]] | не писать своё до сравнения готовых — но и не блокировать P0 |
| БД | PostgreSQL 16 (+`pg_trgm`), объектное хранилище FS/S3 | |
| Frontend | React 18 + TypeScript 5 strict + Vite + TanStack Query + Zustand | |
| Граф | **Sigma.js v3 (WebGL) + graphology** за портом `GraphRenderer` [[39]][[47]] | 10k–100k+ узлов; force-layout в браузере запрещён >2k узлов [[40]] |
| Таблицы | TanStack Table + virtual | |
| Тесты BE | pytest, pytest-cov, hypothesis, schemathesis, mutmut | |
| Тесты FE | Vitest, Testing Library, Playwright, axe-core, Stryker | |
| Линт | ruff, mypy --strict, import-linter [[29]], bandit, semgrep, pip-audit, vulture, radon, jscpd, interrogate; eslint+typescript-eslint strict, dependency-cruiser, knip, prettier | |

---
## 3. CANONICAL IR v1 (контракт, а не пожелание)
### 3.1 32 типа (реестр типов; расширение — только через реестр)
| Группа | Типы |
|---|---|
| Структура (4) | `Model`, `Namespace`, `Module`, `ImportDependency` |
| Семантика (8) | `Class`, `Individual`, `Concept`, `ObjectProperty`, `DataProperty`, `AnnotationProperty`, `Relation`, `Statement` |
| Логика (4) | `Axiom`, `Constraint`, `Rule`, `Shape` |
| Аннотация (1) | `AnnotationAssertion` |
| Поведение (6) | `Event`, `Process`, `State`, `Function`, `Action`, `DataBinding` |
| Инженерия (9) | `Mapping`, `Evidence`, `ProvenanceRecord`, `Diagnostic`, `ValidationRun`, `ChangeSet`, `Operation`, `Test`, `ControlQuery` |

Правила:
- `Concept` — единица смысла в неформальных источниках (CSV/PDF/словарь). Алиас `Entity` **запрещён в коде**.
- `AnnotationProperty` ≠ `AnnotationAssertion` (исправление K-01).
- `Statement` — любой RDF-триплет/утверждение, не покрытое другими типами. **Обязателен для lossless RDF.**
- DTDL `Telemetry`/`Command`/`Component`/`Relationship` — **подтипы** `DataProperty`/`Function`/`Concept`/`ObjectProperty` через `native_type` + `semantic_profile="dtdl.v3"`; специфические поля — в `native_payload` **без потерь**.
- INTEGRACT `cooc/ref/cross/degen` → `Relation` с `semantic_profile="integract.v9"`, `relation_kind` = исходный код. **Запрещено** отображать в OWL ObjectProperty.
- Поведенческие типы в P0 порождает только профиль `uoee.custom` (§21.1 F-13) — но паспорта и тесты обязательны для всех 32.
### 3.2 Поля объекта (24 = 19 из S1 + 5 обязательных новых)
```jsonc
{
  "internal_uid": "uuid-v7",           // системный, неизменный
  "content_hash": "sha256:…",          // NEW: канонический хеш语义-содержимого
  "source_model_id": "uuid",
  "source_revision_id": "uuid",
  "native_id": "string",               // IRI / DTMI / JSON-pointer / INTEGRACT id
  "native_type": "string",
  "canonical_type": "Class",
  "namespace_id": "uuid|null",
  "preferred_label": "string|null",
  "alternative_labels": ["string"],
  "description": "string|null",
  "annotations": {},                   // только аннотации, не аксиомы
  "native_payload_ref": "obj://…",     //无损 payload
  "semantic_profile": "owl2.dl|dtdl.v3|jsonschema.2020-12|csv.tabular|integract.v9|uoee.custom|cim.iec61970",
  "provenance_ref": "uuid",
  "validation_status": "unknown|valid|warning|invalid",
  "mapping_status": "unmapped|candidate|mapped|conflicted",
  "version": 1,
  "created_at": "iso8601", "updated_at": "iso8601",
  "signature": ["iri"],                // NEW: символы, используемые объектом (для замыкания)
  "deps_hard": ["uuid"],               // NEW: обязательные зависимости
  "deps_soft": ["uuid"],               // NEW: необязательные
  "role_flags": ["boundary","stub","deprecated","excluded"]  // NEW
}
```
`identity_key = (semantic_profile, namespace_iri, native_id)` — уникален в пределах ревизии. `internal_uid` не используется для сравнения версий.
### 3.3 Типизированные рёбра (10 классов, обязательны)
`hierarchy`, `inheritance`, `semantic_relation`, `logical_assertion`, `external_ref`, `dependency`, `constraint`, `mapping`, `provenance`, `temporal`.
Каждое ребро: `{edge_id, kind, src_uid, dst_uid, native_predicate, interpretation, provenance_ref, properties, weight}`. **N-арные утверждения** — через `Axiom`/`Statement` с упорядоченным списком участников, не через бинарные рёбра.
### 3.4 Детерминизм (закон 3, проверяется G10)
Каноническая сериализация: сортировка ключей, UTF-8, LF, без whitespace-шума; RDF — канонизация датасета (изоморфизм blank nodes через `rdflib.compare.to_isomorphic`); `content_hash` считается от канонической формы. Повторная операция с теми же входами и параметрами даёт **тот же `content_hash`** (тест `test_determinism_*` для каждой операции).
---
## 4. ADAPTER SDK (12 методов, точные сигнатуры)
```python
# backend/ports/adapter.py
from typing import Protocol, Sequence, Iterator
from pydantic import BaseModel

class SourceRef(BaseModel):
    uri: str; filename: str; mime: str|None; size: int; sha256: str
    declared_profile: str|None = None

class DetectResult(BaseModel):
    format_id: str            # "rdf.turtle","owl.functional","dtdl.v3",…
    format_version: str|None
    confidence: float         # 0..1
    model_kind: str           # ontology|schema|vocabulary|information_model|document|corpus
    evidence: list[str]

class InspectResult(BaseModel):
    files: int; namespaces: list[str]; estimated_elements: int|None
    dependencies: list[str]; warnings: list["Diagnostic"]

class ParseResult(BaseModel):
    native_model_ref: str; elements_count: int
    statements_count: int; unknown_constructs: list["UnknownConstruct"]

class CapabilityReport(BaseModel):
    adapter_id: str; adapter_version: str
    formats: list[str]; standard_versions: list[str]
    supported_constructs: list[str]
    partial_constructs: list[str]
    unsupported_constructs: list[str]
    semantic_completeness: float          # 0..1, обосновать в docs/limitations.md
    reverse_export: str                   # full|partial|none
    reasoning_profile: str|None           # "owl2.rl" | "owl2.dl" | None  ← ОБЯЗАТЕЛЬНО ЧЕСТНО
    fixture_set_sha256: str; compatibility: str

class ParserAdapter(Protocol):
    id: str; version: str
    def detect_format(self, src: SourceRef) -> DetectResult: ...
    def inspect_source(self, src: SourceRef) -> InspectResult: ...
    def extract_metadata(self, src: SourceRef) -> dict: ...
    def parse_native(self, src: SourceRef, opt: "ParseOptions") -> ParseResult: ...
    def validate_native(self, native_ref: str) -> "ValidationRun": ...
    def project_to_ir(self, native_ref: str, profile: str) -> Iterator["IRObject"]: ...
    def extract_dependencies(self, native_ref: str) -> list["DependencyDecl"]: ...
    def iter_statements(self, native_ref: str) -> Iterator["Statement"]: ...   # NEW: lossless RDF
    def diagnostics(self) -> list["Diagnostic"]: ...
    def export_native(self, ir_revision: str, target_format: str) -> "ExportArtifact": ...
    def loss_report(self, native_ref: str, ir_revision: str) -> "LossReport": ...  # NEW
    def capability_report(self) -> CapabilityReport: ...
```

Правила:
1. `project_to_ir` — **генератор**, чтобы работать на 1M триплетов без загрузки в RAM.
2. Неизвестные конструкции → `UnknownConstruct` + сохранение в `native_payload` + WARNING. Молча выбрасывать **запрещено** (детектор §20).
3. `capability_report()` статичен, версионируется, покрыт contract-тестом; ложь в нём = провал G10.
4. Любой адаптер обязан пройти **единый adapter conformance suite** (§17 T2, 24 проверки) — иначе не регистрируется.
5. Сайдкары: запуск через `workers/runner.py` с таймаутом, лимитом RAM, запретом сети; при отсутствии сайдкара `reasoning_profile` = `"owl2.rl"` или `None`, **никогда не подделывать**.
---

## 5. ХРАНЕНИЕ (DDL — создавать буквально)

```sql
CREATE TABLE workspace(id uuid PRIMARY KEY, name text NOT NULL, settings jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE source(id uuid PRIMARY KEY, workspace_id uuid REFERENCES workspace,
  filename text, mime text, size bigint, sha256 char(64) NOT NULL, uri text,
  license text, source_version text, import_profile text, adapter_id text,
  adapter_version text, object_key text NOT NULL, imported_at timestamptz NOT NULL,
  UNIQUE(workspace_id, sha256, import_profile));            -- идемпотентность импорта
CREATE TABLE model(id uuid PRIMARY KEY, workspace_id uuid, source_id uuid REFERENCES source,
  profile text NOT NULL, model_kind text NOT NULL, namespace_iri text,
  label text, elements_count int, relations_count int, created_at timestamptz NOT NULL);
CREATE TABLE revision(id uuid PRIMARY KEY, model_id uuid REFERENCES model,
  parent_revision_id uuid, rev_no int NOT NULL, content_hash char(64) NOT NULL,
  native_ref text NOT NULL, created_by text, operation_id uuid, created_at timestamptz NOT NULL,
  UNIQUE(model_id, rev_no));
CREATE TABLE ir_object(internal_uid uuid PRIMARY KEY, revision_id uuid REFERENCES revision,
  canonical_type text NOT NULL, native_type text NOT NULL, native_id text NOT NULL,
  namespace_id uuid, identity_key text NOT NULL, preferred_label text,
  payload jsonb NOT NULL, signature text[] NOT NULL DEFAULT '{}',
  content_hash char(64) NOT NULL, validation_status text NOT NULL DEFAULT 'unknown',
  mapping_status text NOT NULL DEFAULT 'unmapped', role_flags text[] NOT NULL DEFAULT '{}',
  native_payload_ref text, provenance_ref uuid NOT NULL, version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
  UNIQUE(revision_id, identity_key));
CREATE INDEX ON ir_object USING gin(payload jsonb_path_ops);
CREATE INDEX ON ir_object USING gin(preferred_label gin_trgm_ops);
CREATE INDEX ON ir_object(revision_id, canonical_type);
CREATE INDEX ON ir_object USING gin(signature);
CREATE TABLE ir_edge(edge_id uuid PRIMARY KEY, revision_id uuid, kind text NOT NULL,
  src_uid uuid, dst_uid uuid, native_predicate text, interpretation text,
  properties jsonb NOT NULL DEFAULT '{}', provenance_ref uuid NOT NULL);
CREATE INDEX ON ir_edge(revision_id, src_uid, kind); CREATE INDEX ON ir_edge(revision_id, dst_uid, kind);
CREATE TABLE prov_record(id uuid PRIMARY KEY, revision_id uuid, subject_uid uuid,
  subject_kind text NOT NULL, source_id uuid, native_locator text, operation_id uuid,
  agent text, actor text, ts timestamptz NOT NULL, prev_hash char(64), entry_hash char(64) NOT NULL);
CREATE TABLE prov_statement(id uuid PRIMARY KEY, prov_id uuid REFERENCES prov_record,
  subject text NOT NULL, predicate text NOT NULL, object text NOT NULL,
  graph text, native_locator text);                       -- ← закрывает Test G
CREATE TABLE operation(id uuid PRIMARY KEY, workspace_id uuid, kind text NOT NULL,
  state text NOT NULL, params jsonb NOT NULL, input_revisions jsonb NOT NULL,
  params_hash char(64) NOT NULL, result jsonb, diagnostics jsonb,
  preview_hash char(64), applied_hash char(64), reversible bool NOT NULL,
  created_at timestamptz NOT NULL, applied_at timestamptz, actor text);
CREATE TABLE changeset(id uuid PRIMARY KEY, operation_id uuid, revision_id uuid,
  change_type text NOT NULL, target_uid uuid, before jsonb, after jsonb, ordinal int NOT NULL);
CREATE TABLE module_artifact(id uuid PRIMARY KEY, workspace_id uuid, revision_id uuid,
  source_revision_id uuid, manifest jsonb NOT NULL, deps jsonb NOT NULL,
  extraction_rules jsonb NOT NULL, guarantee_level text NOT NULL,
  content_hash char(64) NOT NULL, checks jsonb NOT NULL, created_at timestamptz NOT NULL);
CREATE TABLE mapping(id uuid PRIMARY KEY, workspace_id uuid, src_uid uuid, dst_uid uuid,
  mapping_type text NOT NULL, confidence numeric(4,3), evidence jsonb NOT NULL,
  counter_evidence jsonb NOT NULL, algorithm text, human_decision text,
  status text NOT NULL, version int NOT NULL, created_at timestamptz NOT NULL);
CREATE TABLE validation_run(id uuid PRIMARY KEY, revision_id uuid, level text NOT NULL,
  mechanism text NOT NULL, engine text NOT NULL, profile text, status text NOT NULL,
  report jsonb NOT NULL, started_at timestamptz, finished_at timestamptz);
CREATE TABLE test_case(id uuid PRIMARY KEY, workspace_id uuid, kind text NOT NULL,
  input jsonb NOT NULL, expected jsonb NOT NULL, actual jsonb, status text,
  diagnostics jsonb, revision_id uuid, executed_at timestamptz);
CREATE TABLE control_query(id uuid PRIMARY KEY, workspace_id uuid, label text NOT NULL,
  language text NOT NULL, body text NOT NULL, expected_bindings jsonb);
CREATE TABLE ai_task(id uuid PRIMARY KEY, workspace_id uuid, goal text, context jsonb,
  input_objects jsonb, sources jsonb, model_id text, model_version text, algorithm text,
  result jsonb, confidence numeric(4,3), evidence jsonb, checks jsonb,
  cost_usd numeric(10,4), duration_ms int, changes jsonb, approval_status text NOT NULL);
CREATE TABLE job(id uuid PRIMARY KEY, kind text NOT NULL, state text NOT NULL,
  progress numeric(5,2) NOT NULL DEFAULT 0, counters jsonb NOT NULL DEFAULT '{}',
  diagnostics jsonb, cancel_requested bool NOT NULL DEFAULT false, result_ref text,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE TABLE audit_log(id bigserial PRIMARY KEY, actor text, action text,
  target text, ts timestamptz NOT NULL, payload jsonb);
```

Правила: оригиналы **никогда** не перезаписываются (L0 append-only, проверка sha256 при чтении); `localStorage` — только UI-настройки (линт-правило + E2E-assert); triple store — опциональный порт, не требуется для первого запуска; все миграции — Alembic, `alembic check` в G1.

---
## 6. КОНТРАКТ ОПЕРАЦИИ (единый для всех 11 операций)
### 6.1 Машина состояний
```
CREATED → PREVIEWING → PREVIEWED → APPLYING → APPLIED → VERIFYING → VERIFIED → COMMITTED
   │           │            │          │          │          │
   └───────────┴────────────┴──────────┴──────────┴──────────┴──→ FAILED
PREVIEWED/APPLIED/VERIFIED/COMMITTED → UNDONE (обратная операция) → ROLLED_BACK
любой → CANCELLED (по job.cancel_requested)
```
Инварианты (тесты обязательны):
- I-1: ни один API-вызов не меняет модель без `apply` (двухфазность).
- I-2: `preview_hash` вычисляется от `(input_revisions, params, algorithm_version)`; `apply` с другим preview → 409 `UOEE-E2003`.
- I-3: транзакционность: либо все changeset применены, ни один (тест с инъекцией сбоя на 50 %).
- I-4: `undo` восстанавливает связи, свойства, зависимости, индексы (Test H).
- I-5: каждая операция пишет `prov_record` + `prov_statement` + `audit_log`.
- I-6: повтор операции с теми же входами → идентичный `applied_hash` (закон 3).
- I-7: операция с потенциальной потерей семантики **не может** перейти в APPLIED без непустого `LossReport`, показанного в preview (закон 7).
### 6.2 Реестр операций (kind)
`import`, `inspect`, `understand.query`, `select`, `extract`, `map.candidates`, `map.decide`, `compose`, `validate`, `export`, `deliver.handover`, `evolve.diff`, `edit.bulk`, `edit.relation`, `edit.delete`, `branch.create`, `branch.merge`, `snapshot`, `rollback`.
Для каждого: JSON-Schema параметров в `contracts/operation.schema.json` (`$defs/<kind>`), обязательные поля результата, тесты preview/apply/undo/rollback/determinism.

---

## 7. IMPORT (13 шагов → исполняемый пайплайн)

```python
def import_source(ws, src, profile=None, opts=ImportOptions()) -> ImportResult:
    # 1 receive (stream to object store, compute sha256 while streaming)
    # 2 detect_format (adapters ranked by confidence; tie → ask user via 409 + candidates)
    # 3 model_kind (ontology|schema|vocabulary|information_model|document|corpus) — ЧЕСТНО
    # 4 inspect_source (files/ns/est_elements/deps)
    # 5 preflight_security (§15.2)  → fail fast
    # 6 create source row (immutable, idempotent by (ws,sha256,profile))
    # 7 spawn adapter worker (timeout, mem cap, no network)
    # 8 parse_native → native_ref
    # 9 project_to_ir (streaming, batch 5000) + iter_statements (lossless)
    #10 build graph index (typed edges, incremental)
    #11 structural validation (§10 L1,L2,L6)
    #12 loss_report + diagnostics + capability_report attached
    #13 register in catalog; emit job counters (REAL numbers, not fake progress)
```
Обязательно: ZIP-bomb/paths/XXE/JSON-LD context/OWL imports — по §15.2; отмена задачи на любом шаге; повторный импорт той же ревизии → semantic diff, а не дубликат; прогресс = `processed/total` из реальных счётчиков.

**Dependency Resolver** (8 шагов): найти → версии → доступность → циклы → граф импортов → предложить загрузку → лицензии/доверие → локальные копии+sha256. Внешние URL **по умолчанию не грузятся**; allowlist; SSRF-запрет приватных диапазонов; лимиты.
---
## 8. SELECT + EXTRACT (алгебра, замыкания, гарантии, границы)
### 8.1 Четыре ортогональные оси (исправление K-03)
**Ось 1 — Seed (способ выделения), 24 предиката:** single, multi, rect, lasso, connected_component, community, hierarchy_branch, by_type, by_namespace, by_source, by_depth, semantic_query, sparql, ai_suggestion, depends_on(node), path, descendants, ancestors, impacted_by_change, by_metadata, by_date, by_confidence, by_relation, by_property.
Все возвращают `Selection{uids, seed_spec}`; `seed_spec` сериализуем → воспроизводимость.

**Ось 2 — ClosureOps (комбинируемый набор операторов):**
```
C_exact      : Σ
C_parent     : ↑ subClassOf/subPropertyOf транзитивно
C_descendant : ↓ транзитивно
C_relation   : рёбра выбранных kind, глубина d
C_dependency : транзитивное замыкание deps_hard
C_logical    : аксиомы α, где signature(α) ⊆ Σ_module  (итеративно до фиксированной точки)
C_import     : owl:imports транзитивно (политика разрешений)
C_custom     : пользовательское правило (DSL: whitelist типов/предикатов + глубина)
```
Пресеты (совместимость с прежними названиями): `ExactSelection=C_exact`, `ParentClosure=HierarchyClosure=C_parent`, `DependencyClosure=C_dependency`, `LogicalClosure=SemanticClosure=C_logical`, `ImportClosure=C_import`, `ExtendedModule=C_parent+C_dependency+C_logical`, `CustomClosure=C_custom`.

**Ось 3 — Guarantee (что доказано):**
| Уровень | Определение | Как проверяется |
|---|---|---|
| **G0** | сохранности нет (exact) | отчёт «no guarantee» |
| **G1** | структурная замкнутость: каждый упомянутый символ объявлен | обход signature, 0 dangling |
| **G2** | signature-entailment: для OWL — **locality-based module** (⊥-locality), консервативное расширение для Σ | алгоритм 8.2 + проверка выводимости контрольных утверждений |
| **G3** | query-equivalence на контрольных запросах | §10.4, все запросы дают идентичные ответы |
`MinimalModule` — **не режим**, а `guarantee=G2` + минимизация по включению..Downgrade (например, аксиома вне поддерживаемого OWL-профиля) **обязан** быть в отчёте с перечнем аксиом.
**Ось 4 — BoundaryPolicy** для каждой внешней зависимости: `include | reference | stub | exclude | require_resolution`.
Точная семантика:
- `include` — копия объекта + его аксиом в модуль;
- `reference` — объект не копируется, остаётся внешняя ссылка + запись в `deps`;
- `stub` — создаётся объявление с `role_flags=["stub"]`, аннотация `uoee:stub=true`, аксиомы с ним сохраняются, но помечаются `unresolved`;
- `exclude` — объект и **все** аксиомы с ним удаляются, каждая — в LossReport с критичностью;
- `require_resolution` — операция не завершается, статус `PREVIEWED` + blocking diagnostic.

### 8.2 Алгоритм ⊥-locality (обязателен к реализации для OWL-подмножества)
```
function is_bot_local(axiom α, signature Σ):
    # нормализуем α в структурную форму OWL 2
    for each symbol s occurring in α:
        if s ∉ Σ and s ∉ builtin(rdf,rdfs,owl,xsd):
            replace s by ⊥ (для классов) / bottomObjectProperty / bottomDataProperty
    return is_tautology(normalized α)     # синтаксические правила тавтологичности

function locality_module(O, Σ):
    M ← ∅ ; changed ← true
    while changed:
        changed ← false
        for α in O \ M (детерминированный порядок):
            if not is_bot_local(α, Σ ∪ sig(M)):
                M ← M ∪ {α} ; changed ← true
    return M
```
Поддерживаемое подмножество P0 (декларировать в capability): class/property axioms, SubClassOf, EquivalentClasses, DisjointClasses, DisjointUnion, ObjectPropertyDomain/Range, SubObjectPropertyOf, InverseObjectProperties, TransitiveObjectProperty, FunctionalObjectProperty, ClassAssertion, ObjectPropertyAssertion, DataPropertyAssertion, Restriction (someValuesFrom/allValuesFrom/min/max/exact/hasValue).
Вне подмножества → **явный downgrade G2→G1** + список аксиом + WARNING. Молчаливый fallback запрещён (детектор §20).

### 8.3 Extraction Preview (7 счётчиков) и Impact Report (8 пунктов) — обязательны оба
Preview: selected, auto_added, excluded, external_deps, potentially_broken_constraints, result_size_bytes, semantic_loss_risks.
Impact: elements_left, deps_auto_added, edges_lost, axioms_excluded, unresolvable_classes, required_imports, no_longer_entailed (список утверждений), autonomous_usable (bool + обоснование).

### 8.4 Module Artifact (8 атрибутов) + воспроизводимость
`{id, source, version, manifest, deps, provenance, extraction_rules, checks}` + `content_hash` + `guarantee_level`.
Тест: повторный запуск → тот же hash; повторный импорт модуля → 0 необъяснимых потерь (Test D).
### 8.5 Семь операций, которые нельзя путать (реализовать раздельно, с разными эндпоинтами)
`hide`(view), `filter`(view), `extract`(new module), `remove`(new revision), `exclude`(composition), `deprecate`(flag+provenance), `replace`(new revision + mapping table).
UI обязан визуально различать view-операции и мутации (иконка + подтверждение для мутаций). Тест: `hide` не создаёт ревизию.

### 8.6 Cluster Surgery (10 операций)
split, merge, detach_branch, collapse(view), expand(view), reparent, rewire, remove_redundant (с проверкой выводимости до/после), extract_subgraph, create_boundary_nodes. Каждая — операция §6 с preview/undo.
---
## 9. MAP + COMPOSE
### 9.1 Каскад (детерминированный, дешёвое первым; LLM не вызывается на элемент)
```
S1 exact_iri            → confidence 1.00, auto-accept ONLY if namespace policy allows
S2 namespace+localname  → 0.95
S3 label_normalized     → NFKC+casefold+punct-strip; exact→0.85, trigram→0.6..0.8
S4 skos_altLabel/synonym→ 0.75
S5 definition_similarity→ TF-IDF cosine (детерминированно), 0.4..0.7
S6 structural           → Jaccard типизированного окружения (1-hop), 0.3..0.8
S7 logical_compat       → domain/range/disjointness/cardinality проверка (veto-сигнал)
S8 data_evidence        → пересечение значений на реальных данных (опционально)
```
Blocking: инвертированный индекс по токенам + namespace-бакеты; верхняя граница пар на элемент = 50; порядок детерминированный. Эмбеддинги/LLM — только §12 и только для трудных случаев.
**Карточка кандидата (11 атрибутов)** обязательна: src, dst, proposed_type, evidence[], counter_evidence[], confidence, explanation, alternatives[], algorithm, conflicts[], human_decision.
Типы соответствий (9): Equivalent, SubClassOf, SuperClassOf, Related, Disjoint, ExactMapping, TransformationMapping, ManualMapping, Unresolved.
Различаемые отношения (10): Identity, Equivalence, Subsumption, Specialization, Overlap, Relatedness, RepresentationOf, InstanceOf, RoleOf, Mapping.
**Запрет:** лексическое сходство → `Equivalent` без структурного/логического подтверждения (тест-негатив обязателен).
### 9.2 Конфликты: 12 структурных классов с точными предикатами
| Класс | Предикат обнаружения |
|---|---|
| NameCollision | одинаковый label, разные identity_key |
| NamespaceCollision | одинаковый localname в сливаемых namespace без mapping |
| TypeConflict | canonical_type несовместим при mapping=Equivalent |
| PropertyConflict | одно имя свойства, разные datatype/характеристики |
| DomainRangeConflict | домены/диапазоны несовместны (disjoint) |
| CardinalityConflict | min>max при пересечении ограничений |
| LogicalConflict | вывод даёт `owl:Nothing`-membership / нарушена disjointness |
| InheritanceConflict | цикл в объединённой иерархии |
| ConstraintConflict | SHACL-shapes дают несовместные требования |
| VersionConflict | mapping ссылается на устаревшую ревизию |
| ProvenanceConflict | один uid заявлен из двух несовместимых источников |
| SemanticAmbiguity | ≥2 равносильных кандидата, Δconfidence<0.05 |
Разрешения (8): KeepA, KeepB, CreateNew, Map, Split, Merge, PreserveBoth, Defer (+ AI-объяснение, применение только после подтверждения человека).
### 9.3 Режимы (исправление K-04)
**View-режимы (не создают ревизию):** `Overlay`, `Compare` (+`DualGraph`, `SplitView` как раскладки).
**Материализации (создают ревизию в отдельной ветке):**
| Режим | Семантика |
|---|---|
| `LinkedComposition` | только mapping-утверждения; исходные модели не меняются (базовый, рекомендуемый) |
| `IntegratedModel` | новая модель = `owl:imports` источников + mapping-аксиомы; provenance каждого элемента сохранён |
| `NormalizedMerge` | копирование аксиом в новый namespace по rewrite-map; **обязателен LossReport** |
| `FederatedOntology` | запросы через mappings без копирования (порт в P0, реализация — DEFERRED с ADR) |
| `CustomHybrid` | новая модель из частей + пользовательские правила |
Инварианты: исходные ревизии неизменны; namespace isolation (никакого автослияния по имени); identity tooling (namespace/prefix/URI/alias mapping, identity resolution, duplicate detection).
### 9.4 Integration Sandbox — 10 артефактов
snapshot, MappingSet, transformations, result, LossReport, ConflictReport, reasoner results, SHACL results, regression tests, publication record. Публикация — только после всех проверок.
### 9.5 Semantic Integration Score — 8 независимых показателей (не один рейтинг)
IdentityResolution, MappingCoverage, SemanticPreservation, LogicalConsistency, ConstraintCompatibility, ProvenanceCompleteness, QueryEquivalence, ExportFidelity. Каждый — число + метод расчёта + ссылка на evidence. UI: 8 отдельных индикаторов.
---
## 10. ВАЛИДАЦИЯ (4 механизма, 10 уровней, 10 лабораторий)
### 10.1 Четыре НЕЗАВИСИМЫХ механизма (исправление K-05)
`structural` (формат/ссылки), `logical_open_world` (OWL-вывод), `constraint_closed_world` (SHACL/JSON Schema), `data` (реальные данные). **Четыре отдельных бейджа в UI. Одна общая галочка запрещена.**
### 10.2 Матрица
| Уровень | Механизм | Лаборатория | Движок P0 |
|---|---|---|---|
| Syntax | structural | Syntax | rdflib / json / DTDL-adapter |
| Structural | structural | Structure | свой обход ссылок/циклов |
| NativeSemantic | structural | Structure | adapter.validate_native |
| LogicalConsistency | logical_open_world | Logic | `owlrl` (**OWL 2 RL**) + опц. HermiT-сайдкар (**full DL**) [[10]][[13]] |
| Constraint | constraint_closed_world | Constraint | `pySHACL` [[12]] |
| Dependency | structural | Structure | resolver |
| Mapping | structural + logical | Mapping | предикаты §9.2 |
| Data | data | Data | jsonschema / pySHACL |
| Export | structural | Interoperability | round-trip изоморфизм + QueryEquivalence |
| Regression | все | Regression | сохранённые test_case |
| — | — | Query | ControlQuery-прогон |
| — | — | Performance | бюджеты §15 |

**Honesty rule:** отчёт обязан содержать `engine`, `profile`, `covered_constructs`, `not_covered`. Если профиль RL — писать «OWL 2 RL», **не** «логическая согласованность доказана». Нарушение = провал G10.

### 10.3 Test Lab (7 возможностей) + генератор (8 видов тестов)
saved tests, auto-generation, regression suites, before/after, counterexample reports, mutation testing, semantic contract tests.
Генератор: Positive, Negative, Boundary, Cardinality, Type, Relationship, Inference, Regression.
Counterexample: различать логический контрпример (из вывода) и пример из данных — два разных поля в отчёте.
Mutation testing (для онтологий): удалить связь / сменить тип свойства / изменить кардинальность / убрать ограничение / переместить класс / сменить domain-range → тесты обязаны это заметить (порог §17).
### 10.4 Query Equivalence (ключевая содержательная проверка)
```
для каждого ControlQuery q:
   A = eval(q, source_revision)         # канонизация: сортировка bindings, изоморфизм bnodes
   B = eval(rewrite(q, mapping), target_revision)
   equal = canonical(A) == canonical(B)
результат: {q_id, equal, |A|, |B|, diff_sample, reason}
```
Обязательно для: extraction (G3), composition, export. Без него нельзя заявлять сохранность.
---

## 11. DIFF, ВЕРСИИ, PROVENANCE

Semantic Diff: 12 типов изменений (added, removed, renamed, type_changed, property_changed, relation_changed, axiom_changed, constraint_changed, import_changed, namespace_changed, dependency_changed, logical_consequence_delta).
Rename detection: similarity(signature+labels) ≥0.85 при несовпадении identity_key → кандидат переименования (не «удалено+добавлено»).
Представления: GraphDiff, TableDiff, ChangeReport. Каждое изменение: автор, операция, время, исходная ревизия.
VCS-операции (8): Undo, Redo, Commit, Branch, Snapshot, Rollback, Compare, Restore. Все транзакционны.
Provenance: цепочка `prov_record.entry_hash = sha256(prev_hash + canonical(entry))` — tamper-evident; Test G проходит по любому элементу до исходного файла, ID, ревизии и **утверждения** (`prov_statement`).

---
## 12. AI (волна 1, 8 функций; детерминизм первым)
### 12.1 Конвейер (обязателен, порядок неизменен)
`deterministic_search → namespace/type filter → context_subgraph (≤N узлов, N=200 по умолчанию) → candidate_generation → cheap_model_classify → strong_model (только трудные) → deterministic_validation → human_approval → operation_logging`.
Запрещено: передавать весь граф; вызывать LLM на каждый элемент; применять изменения без операции §6.
### 12.2 8 функций P0
`SemanticSearch`, `FindSimilarConcepts`, `SuggestClusters`, `SuggestMapping`, `ExplainNode`, `DetectDuplicates`, `ExplainValidationErrors`, `SuggestMissingRelations`.
Режим по умолчанию — **Advisory**. `Autonomous` разрешён только для обратимых операций над рабочими копиями (hide/filter/draft/test-run); исходные модели и необратимые интеграции — никогда.
### 12.3 Контракт точки AI
Request: `{point, task_type, refs[(uid,revision)], context_subgraph, profile, mode, budget_usd}`.
Response: `{proposals[{change, evidence[uid], confidence, explanation, alternatives}], affected[], core_checks[], cost}`.
`ai_task` — 16 полей (§5). Объяснение **обязано** ссылаться на конкретные uid, иначе отклоняется валидатором.
LLM-провайдер — за портом; при отсутствии ключа работает **детерминированный fallback** (эвристики), и это честно помечается в UI (`engine: heuristic`). Никаких выдуманных ответов.

---

## 13. API (18 групп + обязательные правила)

`/workspaces /sources /imports /models /revisions /entities /relations /modules /extractions /mappings /compositions /validations /reasoning /diff /exports /queries /operations /ai/tasks`

Правила (проверяются schemathesis + contract-тестами):
1. OpenAPI 3.1 генерируется из кода и **коммитится**; каждый эндпоинт имеет summary, description, ≥1 example, все error-ответы.
2. Двухфазность мутаций: `POST /…/preview` → `POST /…/{op_id}/apply`.
3. Идемпотентность: заголовок `Idempotency-Key` для всех POST-мутаций; повтор → тот же результат.
4. Пагинация: `?limit≤500&cursor=…`; ответ `{items, next_cursor, total_estimate}`.
5. Долгие операции → `job` (§5) с `job_id, state, progress, counters, diagnostics, cancel_requested, result_ref`; `GET /jobs/{id}`, `POST /jobs/{id}/cancel`, SSE `/jobs/{id}/events`.
6. Ошибки: единый формат `{code:"UOEE-Exxxx", message, details[], trace_id, element_refs[]}`; реестр `contracts/errors.yaml`; **никаких голых 500**.
7. Версионирование `/api/v1`; ETag для ревизий; 409 при конфликте preview.
8. Никакой бизнес-логики в роутерах (архитектурный линт).
---
## 14. ИНТЕРФЕЙС (13 экранов + реестр элементов)
### 14.1 Зоны главного экрана
TOP: workspace, global search, command palette (Ctrl+K), import, save, undo/redo, validation status (4 бейджа), AI copilot, settings.
LEFT: Universal Model Catalog (13 разделов, виртуализация обязательна).
CENTER: Graph / Tree / Table / Matrix / DualGraph / Module / Dependency / Provenance / Validation / Mapping / SemanticDiff (11 представлений).
RIGHT: Entity Passport (10 блоков, типизированный; нерелевантные поля не показываются).
BOTTOM: Diagnostics, Validation Results, Import Progress, Operation Timeline, AI Task Ledger, Semantic Diff.

### 14.2 Обязательные правила UI
- Tree View при множественных родителях показывает **ссылки**, не строит ложную иерархию.
- Semantic Zoom 6 уровней (Global, Domain, Cluster, Entity, Property, Axiom/Relation); при отдалении — агрегаты; **никогда** не рисовать десятки тысяч подписей.
- Раскладка >2k узлов — серверная/предрасчёт; в браузере force-layout запрещён [[40]].
- 9 линз меняют отображение, **не копируют модель**; выделение синхронно во всех представлениях.
- 2 режима: Compact Engineering (по умолчанию) / Spatial Exploration; переключение без потери контекста и выделения; переключатель «отключить все эффекты».
- Визуализация за портом `GraphRenderer` (замена renderer без изменения логики).
- Никаких многоуровневых модальных «лестниц»: операции доступны из контекста.
- Состояния **обязательны** для каждого экрана: loading / empty / error / partial / offline / no-permission. Отсутствие любого = провал G7.
- a11y: axe-core 0 violations уровня serious/critical; клавиатурная навигация; focus-visible.
- 20 UX-инструментов: CommandPalette, ContextMenu, Shortcuts, Breadcrumbs, SelectionHistory, SavedViews, NodeCompare, SemanticClipboard(5 режимов), QuickRelation, BulkEdit, FocusMode, Minimap, Pinning, Expand/Collapse, FilterChips, SearchByID/Namespace/Label/Relation/Property.

### 14.3 UI INTERACTION REGISTRY (авторитетный; `contracts/ui-registry.json`)
Каждый интерактивный элемент обязан быть зарегистрирован. Формат:
```json
{"id":"ui.shell.top.btn.import","screen":"shell","kind":"button","testid":"ui.shell.top.btn.import",
 "action":"open_import_wizard","effect":{"type":"route","to":"/import"},
 "req":["REQ-UI-010"],"e2e":"e2e/screens/shell.spec.ts::import_opens"}
```
Правило: **build-time extractor** собирает все `data-testid` и обработчики из кода; расхождение с реестром = красный G7. Новый элемент без записи в реестре = красный G7.
**Обязательный P0-реестр (минимум; агент расширяет, но не сокращает):**
| Экран | ID (префикс `ui.`) | kind | Эффект |
|---|---|---|---|
| shell | `shell.top.btn.{import,save,undo,redo,ai,settings,palette}`; `shell.top.sel.workspace`; `shell.top.inp.search`; `shell.top.badge.{structural,logical,constraint,data}` | button/select/input/badge | route/mutation/state |
| catalog | `catalog.btn.{new_ws,refresh,group,sort,multi_select}`; `catalog.inp.{search,filter}`; `catalog.tree.node`; `catalog.ctx.{open,compare,rename,delete,export,duplicate,validate,diff,add_to_favorites}`; `catalog.sec.{sources,imported,revisions,native,modules,integrated,user,queries,views,favorites,recent,reports,ai}` | 13 секций + 9 ctx | реальное чтение/мутация API |
| import | `import.drop.zone`; `import.btn.{add_files,add_folder,add_url,add_git,add_sparql,next,back,cancel,start}`; `import.step.{1..6}`; `import.sel.{profile,format,model_kind}`; `import.chk.{keep_originals,resolve_deps,extract_all,premap,loss_report}`; `import.tbl.detected`; `import.panel.diagnostics`; `import.btn.{show_errors,show_unknown,open_map,compare,go_select}` | wizard | job + реальные счётчики |
| workbench | `wb.tab.{graph,tree,table,matrix,dual,module,dependency,provenance,validation,mapping,diff}`; `wb.tool.{single,multi,rect,lasso,expand,collapse,focus,hide_unselected,keep,invert,neighbors,parent,children,deps,component,by_type,by_ns,by_relation,by_property,by_query}`; `wb.act.{copy_subgraph,paste_subgraph,create_rel,edit_rel,delete_rel,bulk_edit,bulk_tag,compare_nodes,pin,auto_layout,reset_layout,save_view}`; `wb.zoom.{in,out,fit,level}`; `wb.lens.{ontological,logical,data,dependency,provenance,temporal,integration,operational,mathematical}`; `wb.layout.{hierarchical,radial,force,circular,grid,layered,clustered,dependency,timeline,manual}`; `wb.minimap`; `wb.btn.effects_off`; `wb.filter.chips` | 60+ | каждый — реальное изменение состояния/ревизии |
| passport | `pp.tab.{identity,definition,properties,relations,logic,dependencies,provenance,integration,validation,history}`; `pp.btn.{edit,save,cancel,explain,find_similar,find_deps,suggest_rel,improve_def,find_dup,check_sem,find_other,gen_tests,gen_doc}`; `pp.link.{source_file,native_locator,operation}` | 10 tabs + 12 actions | чтение реальных данных; AI — §12 |
| extraction | `ex.panel.{selected,required_deps,external_refs,excluded,logical_deps,imported,broken_refs,loss_risks}`; `ex.sel.closure_preset`; `ex.chk.closure_ops`; `ex.sel.guarantee`; `ex.sel.boundary_policy`; `ex.inp.depth`; `ex.btn.{preview,apply,cancel,export_module,impact_report}`; `ex.tbl.preview`; `ex.cluster.{extract,hide,duplicate_to_branch,merge,keep,package,submodel,export_fragment,analyze_deps,ai_review}` | 8 панелей + 10 cluster-ops | создаёт module_artifact |
| mapping | `map.dual.{left,right}`; `map.btn.{run_cascade,accept,reject,defer,split,merge,create_new,keep_a,keep_b,preserve_both}`; `map.tbl.candidates`; `map.card.{evidence,counter,alternatives,explanation}`; `map.filter.{type,confidence,status}`; `map.link.visual_connect` | | mapping-строки в БД |
| compose | `cmp.sel.mode`; `cmp.btn.{create_branch,apply_mappings,validate,diff,publish,discard}`; `cmp.panel.{snapshot,mappingset,transformations,result,loss,conflicts,reasoner,shacl,regression}`; `cmp.score.{8 indicators}` | | новая ревизия в ветке |
| validation | `val.btn.{run_all,run_level,export_report}`; `val.lab.{syntax,structure,logic,constraint,mapping,data,query,regression,performance,interop}`; `val.tbl.findings`; `val.btn.{goto_element,explain_error,gen_tests,counterexample,mutation}`; `val.badge.profile` | 10 labs | validation_run в БД |
| diff | `diff.sel.{left,right}`; `diff.tab.{graph,table,report}`; `diff.filter.change_type`; `diff.btn.{restore,compare_branches,export}` | | реальный semantic diff |
| ai | `ai.panel.proposals`; `ai.btn.{approve,reject,explain,rerun}`; `ai.ledger.row`; `ai.sel.mode`; `ai.badge.engine` | | ai_task + approval |
| timeline | `tl.row.operation`; `tl.btn.{undo,redo,rollback,snapshot,branch,restore}`; `tl.job.cancel` | | operation state |
| settings | `set.sel.{theme,mode,language}`; `set.inp.{llm_key,allowlist}`; `set.chk.{effects,telemetry}`; `set.btn.{save,reset}` | | только UI-настройки в localStorage |

Итого ≥170 элементов. **Gate G7 требует 100 % покрытия кликов/вводов с проверкой эффекта.**
---
## 15. НЕФУНКЦИОНАЛЬНЫЕ БЮДЖЕТЫ (числа обязательны)
### 15.1 Эталонная машина (зафиксировать в `ci/reference-machine.md`)
4 vCPU (x86_64, ≥2.5 GHz), 16 GB RAM, SSD ≥500 MB/s, Python 3.12, Node 20, Postgres 16 локально, headless Chromium. Все замеры — на ней; отклонение конфигурации → пересчёт baseline с ADR.
### 15.2 Бюджеты P0 (provisional; ребaseline после первого benchmark, но **гейт падает** при превышении)
| Метрика | Бюджет | Данные |
|---|---|---|
| Импорт (полный цикл) | ≤3 s | 10k триплетов |
| Импорт | ≤180 s, RAM ≤2 GB | 1M триплетов |
| Парсинг | ≤1.5 s / ≤90 s | 10k / 1M |
| Построение IR | ≤1 s / ≤60 s | 10k / 1M |
| Графовый индекс | ≤1 s / ≤45 s | 10k / 1M |
| Первое отображение графа | ≤1.5 s | 10k узлов (viewport ≤2000) |
| FPS графа | ≥30 fps | 5000 видимых узлов |
| Поиск p95 | ≤300 ms | 100k сущностей |
| Выделение+замыкание | ≤2 s | 10k узлов, depth 3 |
| Extraction preview | ≤2 s | 10k |
| SHACL | ≤30 s | 100k триплетов |
| OWL 2 RL closure | ≤60 s | 100k триплетов |
| Matching cascade | ≤20 s | 2×10k сущностей |
| Semantic diff | ≤5 s | 2×10k |
| Export | ≤10 s | 100k триплетов |
| API p95 (catalog/passport) | ≤200 ms | 100k сущностей |
| Cold start backend | ≤5 s | |
| Bundle frontend (gzip) | ≤600 KB initial | |

Правило ребaseline: после M7 зафиксировать измеренное; **новое значение не может быть хуже provisional более чем на 20 %**, иначе это дефект, а не «новый baseline».
### 15.3 Лимиты безопасности (числа обязательны, тесты обязательны)
| Параметр | Значение |
|---|---|
| Макс. размер файла | 512 MB |
| Макс. суммарный размер ZIP-распаковки | 2 GB |
| Макс. compression ratio | 100:1 (превышение → отказ) |
| Макс. файлов в ZIP | 20 000 |
| Path traversal / absolute paths / symlinks | запрещены |
| XML: DTD/external entities | запрещены (XXE) |
| JSON-LD remote contexts | запрещены по умолчанию; allowlist |
| owl:imports / внешние URL | не грузятся без явной политики |
| SSRF | запрет private/loopback/link-local диапазонов |
| Таймаут парсера | 300 s (настраиваемо, но не ∞) |
| RAM воркера | 2 GB hard cap |
| Сеть у воркера | запрещена |
| HTML-контент | sanitization (bleach), CSP strict |
| Целостность | sha256 при записи и при каждом чтении L0 |
---
## 16. ДЕСЯТЬ ВЕРТИКАЛЕЙ ЛИНТЕРОВ L0–L9 (все обязательны, все блокирующие)
| Вертикаль | Инструменты | Порог / правило |
|---|---|---|
| **L0 Spec-conformance** | `tools/spec_conformance.py`, `traceability.py`, `ui_registry_check.py`, `error_registry_check.py` | 100 % REQ покрыты; 697 записей реестра имеют статус; 32 IR-типа имеют паспорт+тест; все эндпоинты OpenAPI реализованы; все ошибки из реестра используются; UI-реестр == код |
| **L1 Architecture** | `import-linter` (layers+forbidden+independence) [[29]], `dependency-cruiser` | 0 нарушений §2.2; 0 циклов; `adapters` не импортируют `api`; `ir` не импортирует `adapters`; роутеры без бизнес-логики |
| **L2 Types** | `mypy --strict --warn-unreachable --disallow-any-explicit`, `tsc --noEmit --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes` | 0 ошибок; `Any`/`any` только по allowlist с ADR; `# type: ignore` ≤5 на весь репозиторий, каждый с ADR |
| **L3 Lint/Format** | `ruff` (E,F,W,I,N,UP,B,A,C4,SIM,PTH,ARG,ERA,PL,RUF,ANN,S,ASYNC,DTZ,RET,TCH), `ruff format`, `eslint` (typescript-eslint strict-type-checked, unicorn, import, jsx-a11y, react-hooks), `prettier --check` | 0 warnings; max-line 100; cyclomatic complexity ≤10 (C901); функция ≤60 строк; файл ≤600 строк |
| **L4 Security** | `bandit -ll`, `semgrep` (кастомные правила §20), `pip-audit`, `npm audit --audit-level=high`, `gitleaks`, `trivy fs` | 0 high/critical; 0 секретов; 0 `eval/exec/shell=True/pickle.loads` в src |
| **L5 Maintainability** | `radon cc -n B`, `xenon --max-absolute B --max-modules A --max-average A`, `vulture` (allowlist), `knip`, `ts-prune`, `jscpd` | 0 dead code вне allowlist; дублирование ≤3 %; 0 неиспользуемых экспортов |
| **L6 Docs** | `interrogate --fail-under 95`, проверка OpenAPI (описания+примеры+errors), ADR-наличие | ≥95 % публичных docstrings; каждый публичный контракт документирован; каждое отклонение имеет ADR |
| **L7 Contracts/Data** | `jsonschema` на всех фикстурах, `alembic check`, `schemathesis run` | 0 drift БД; 0 невалидных фикстур; 0 падений API-фаззера (5xx) |
| **L8 Test-quality** | `coverage_gate.py`, `mutation_gate.py`, детектор пустых утверждений | пороги §17.3; 0 skip; 0 тестов без assert; 0 flaky (3 прогона) |
| **L9 UI-wiring/a11y** | Playwright-краулер, `axe-core`, `visual-regression` | 100 % элементов реестра прокликаны с эффектом; 0 console.error/unhandledrejection; 0 serious/critical a11y; 0 мёртвых обработчиков |

Конфигурации (`pyproject.toml`, `.importlinter`, `eslint.config.js`, `.dependency-cruiser.js`, `semgrep/*.yml`) **коммитятся в T-002** и не ослабляются позже (git-diff-гейт G2 проверяет, что пороги не понижались без ADR).

---
## 17. ДЕСЯТЬ УРОВНЕЙ ТЕСТОВ T0–T9
### 17.1 Уровни
| Уровень | Что | Инструмент | Обязательный объём |
|---|---|---|---|
| **T0 Unit** | каждая функция ядра | pytest / Vitest | ≥1 тест на публичную функцию; ветви ошибок |
| **T1 Property** | инварианты | hypothesis | ≥12 свойств: замыкание идемпотентно; монотонность; extract∘import не теряет; diff(A,A)=∅; undo∘apply=id; hash-детерминизм; канонизация RDF; locality-модуль ⊆ O; G1⇒0 dangling; mapping симметричен для Equivalent; hide не создаёт ревизию; score-монотонность |
| **T2 Contract** | Adapter SDK, API, IR | pytest + schemathesis | **24 проверки на каждый адаптер** (detect/inspect/parse/validate/project/deps/statements/diagnostics/export/loss/capability + 13 негативов); все 32 IR-типа; все ошибки |
| **T3 Golden** | канонические артефакты | snapshot-тесты | на каждый формат: IR-дамп, loss-report, export round-trip (изоморфизм) |
| **T4 Integration** | сквозные пайплайны | pytest + testcontainers | 11 операций × (preview/apply/undo/rollback/determinism) |
| **T5 Semantic** | сохранность смысла | §10.4 | Test A–J; QueryEquivalence для extraction/composition/export; locality-модули; контрпримеры |
| **T6 E2E/UI** | все экраны и элементы | Playwright | **краулер 100 % реестра** + 13 сценарных путей + 6 состояний каждого экрана |
| **T7 Performance** | бюджеты §15 | pytest-benchmark + Playwright traces | 9 метрик × 4 набора (1k/10k/100k/1M) |
| **T8 Security** | лимиты §15.3 | pytest + semgrep | ZIP-bomb, traversal, XXE, SSRF, JSON-LD context, OWL imports, XSS в HTML-контенте, лимиты RAM/time, целостность sha256 |
| **T9 Mutation** | качество тестов | mutmut (Python core), Stryker (TS) | пороги §17.3 |

### 17.2 UI-краулер (обязательный алгоритм — «прокликать все кнопки»)
```
for entry in ui-registry.json:
    navigate(entry.screen, seed_state)          # детерминированный seed
    el = page.getByTestId(entry.testid)
    assert el.isVisible() and el.isEnabled()
    before = snapshot(state) + network_log + db_snapshot_hashes
    perform(entry.kind, el)                     # click/fill/select/drag/hotkey
    wait_for_idle()
    after = snapshot(...)
    assert effect_matches(entry.effect, before, after)   # route|api_call|state|revision|job
    assert no console.error, no unhandledrejection
    assert no unexpected HTTP >= 400
    assert axe(page).serious == 0
    record(entry.id, PASS, evidence: trace+video+screenshot)
coverage = passed / len(registry)
assert coverage == 1.0                          # НЕ 0.95, а 1.0
```
Дополнительно: **обратная проверка** — каждый зарегистрированный узел графа открывает паспорт с реальными данными (тест на 32 типа); каждая вкладка паспорта рендерит непустой контент или явное «нет данных», но не падает.
### 17.3 Пороги покрытия и мутации (жёсткие)
| Область | Line | Branch | Mutation |
|---|---|---|---|
| `core/`, `ir/`, `services/extraction`, `services/composition`, `services/validation`, `adapters/*` | ≥95 % | ≥90 % | ≥80 % |
| Backend остальное | ≥90 % | ≥85 % | ≥75 % |
| Frontend `state/`, `api/`, `studios/` | ≥90 % | ≥85 % | ≥70 % |
| Frontend остальное | ≥85 % | ≥80 % | ≥65 % |
| UI interaction coverage | **100 %** | — | — |
| REQ coverage (P0) | **100 %** | — | — |
| Registry coverage (697) | **100 %** (implemented/deferred) | — | — |

Пустые тесты (`assert True`, отсутствие assert, только smoke-render) детектируются и **не计入** покрытие.
---
## 18. ГЕЙТЫ G0–G12 (fail-closed; красный = стоп-релиз, но НЕ стоп-работа)
| Gate | Команда | Критерий |
|---|---|---|
| G0 hygiene | `make g0` | ledger/state актуальны; SPEC.md синхронен; traceability 100 %; UI/API/error/IR реестры согласованы; нет незакоммиченного |
| G1 build | `make g1` | backend+frontend собираются; `alembic upgrade head` + `check`; docker-compose up healthy |
| G2 lint | `make g2` | L3+L5+L6 = 0 нарушений; пороги не понижены без ADR |
| G3 types | `make g3` | L2 = 0 ошибок |
| G4 architecture | `make g4` | L1 = 0 нарушений |
| G5 unit+contract+property+golden | `make g5` | T0–T3 зелёные; покрытие ≥ порогов |
| G6 integration | `make g6` | T4 зелёный (11 операций × 5 сценариев) |
| G7 ui | `make g7` | T6: interaction coverage = 100 %; 0 console errors; a11y 0 serious; все состояния экранов |
| G8 security | `make g8` | L4 + T8 = 0 high/critical; все лимиты подтверждены тестами |
| G9 performance | `make g9` | T7: все бюджеты §15 соблюдены на эталонной машине |
| G10 semantic | `make g10` | T5: Test A–J + QueryEquivalence + determinism + capability-honesty |
| G11 mutation | `make g11` | T9 ≥ порогов §17.3 |
| G12 release | `make g12` | DoD-30 (§21.4) все true с evidence; docs齐全; тег создан и запушен |

Правила:
- Гейты запускаются **одной командой** `make gates MS=<milestone>`; результат пишется в `ci/run-<ts>.json` и коммитится.
- **Запрещено** объявлять веху закрытой при любом красном.
- Красный гейт → создать fix-task в ledger → исправить → перезапустить. Не «задокументировать как известное ограничение».
- Ночной прогон: полный набор + mutation + perf (nightly.yml).
---
## 19. GIT, CHECKPOINT, ВОССТАНОВЛЕНИЕ (работа не должна пропасть)
### 19.1 Инициализация (T-001, до всего остального)
```bash
git init -b main && git config user.name "uoee-agent" && git config user.email "agent@uoee.local"
git remote add origin "$UOEE_REMOTE"        # если нет — BLOCKED-вопрос + работать локально с bundle
printf '%s\n' node_modules .venv __pycache__ dist .pytest_cache coverage .mutmut-cache \
  tests/fixtures/generated/*.ttl >> .gitignore
git add -A && git commit -m "chore(T-001): bootstrap repo, spec, agent protocol [REQ-AG-001]"
git push -u origin main
```

### 19.2 Правила коммитов
- Формат: `<type>(<task-id>): <summary> [REQ-…] [REG:S1-0142,S2-0056]`
- type ∈ feat|fix|test|docs|refactor|perf|chore|ci|build.
- **Один коммит = одна задача** (или её подзадача). Никаких «WIP» в main.
- Коммитить: код + тесты + docs + traceability + ledger + state + gate-report **вместе**.
- Push **сразу после каждого коммита**. Запрещено копить >1 локального коммита.
### 19.3 Checkpoint-протокол (защита от падения песочницы)
```bash
# каждые ≤10 минут работы ИЛИ каждые ≥300 изменённых строк — что раньше:
git add -A
git commit -m "checkpoint(<task-id>): partial <what> [WIP-SAFE]"   # в ветке wip/<task-id>
git push -u origin "wip/<task-id>"
# при завершении задачи: squash wip-ветки в один осмысленный коммит в main
```
Дополнительно каждые 30 минут: `git bundle create .agent/checkpoints/uoee-<ts>.bundle --all` + `git push origin --tags`. Если push невозможен — bundle сохранять локально и **сообщить путь пользователю** в отчёте, продолжая работу.
### 19.4 Теги и ветки
`main` — всегда зелёный по гейтам текущей вехи. `wip/<task-id>` — частичная работа. Теги: `m0-skeleton`, `m1-vertical-slice`, …, `v1.0.0`. Каждый тег — с аннотацией и списком пройденных гейтов.
### 19.5 Makefile (обязательные цели)
`bootstrap, dev, test, lint, types, arch, sec, perf, semantic, mutation, ui, gates, g0..g12, fixtures, seed, migrate, run, bundle, resume, traceability, ui-registry, anti-stub`.
`make resume` = §0.7.

### 19.6 Pre-commit (обязателен, обход запрещён)
Хуки: ruff+format, mypy, eslint+tsc, gitleaks, anti-stub, ui-registry-check, traceability-check, conventional-commit-lint. `--no-verify` = нарушение F-07.
---
## 20. ANTI-STUB / ANTI-FAKE (машинное принуждение к честности)
`tools/anti_stub.py` — AST/regex-скан **только `backend/` и `frontend/src/`** (тесты исключены). Красный при обнаружении:
| Детектор | Что ловит |
|---|---|
| AST-01 | `pass` / `...` / `NotImplementedError` в теле публичной функции |
| AST-02 | `TODO|FIXME|XXX|HACK|placeholder|not implemented|заглушк` в src |
| AST-03 | `return {}` / `return []` / `return None` как единственное тело нетривиальной функции |
| AST-04 | импорт из `tests/`, `fixtures/`, чтение `*.json`-фикстур внутри парсера |
| AST-05 | `except: pass`, `except Exception: pass` |
| AST-06 | `random.*` / `Math.random` в детерминированных путях (IR, hashing, matching, layout-seed) |
| AST-07 | `time.sleep` / `setTimeout` для имитации прогресса; прогресс не из `counters` |
| AST-08 | `mock|patch|MagicMock|jest.mock|vi.mock` в src |
| AST-09 | `if DEMO|if MOCK|if FAKE|if STUB` ветки |
| AST-10 | UI-обработчик, тело которого только `console.log` / пустое / `alert` |
| AST-11 | элемент с `data-testid` без обработчика или без записи в реестре |
| AST-12 | `localStorage.setItem` для ключей моделей/ревизий/операций |
| AST-13 | строка «валидация пройдена» без соответствующего `validation_run` |
| AST-14 |声称 `reasoning_profile="owl2.dl"` без активного DL-сайдкара |
| AST-15 | «успешный импорт» при непустом списке неизвестных конструкций без WARNING |
| AST-16 | хардкод ожидаемых счётчиков (35782/8352/2330) вне тестов и вне cross-check-констант |
Дополнительно: **behavioral anti-fake** — тест «подмени парсер фикстурой» должен падать; тест «отключи БД» должен давать ошибку, а не успех.
---
## 21. ПРИЁМКА
### 21.1 Фикстуры (обязательны, вендорятся в репозиторий с sha256 в `fixtures-manifest.yaml`)
| ID | Фикстур | Покрытие |
|---|---|---|
| F-01 | `owl_full.owl` (RDF/XML) | все конструкции §8.2 + imports + disjoint + restrictions + assertions |
| F-02 | `owl_full.ofn` | Functional Syntax эквивалент F-01 |
| F-03 | `rdf_mixed.{ttl,nt,nq,trig,jsonld}` | один датасет в 5 синтаксисах, изоморфизм проверяется |
| F-04 | `dtdl_v3.json` | Interface, extends, Component, Property, Telemetry, Command, Relationship, Enum, Object, Map |
| F-05 | `schema_2020.json` | $ref, $defs, allOf/oneOf/anyOf, patternProperties, dependentSchemas |
| F-06 | `equipment.csv` + `equipment.xlsx` | табличный словарь, 12 листов, кириллица, пустые ячейки |
| F-07 | `package.zip` | мультифайловый пакет + вложенные папки |
| F-08 | `cim_subset.ttl` | IEC 61970 подмножество: Substation, PowerTransformer, ConductingEquipment, mRID |
| F-09 | `qudt_subset.ttl` | единицы/величины |
| F-10 | `custom_profile.json` | порождает все 6 поведенческих типов IR |
| F-11 | `broken_*.{ttl,owl,json,zip,xml}` | 12 намеренно повреждённых (синтаксис, ссылки, циклы, XXE, zip-bomb, traversal, cardinality-конфликт…) |
| F-12 | `gen_{1k,10k,100k,1m}.ttl` | генератор `tools/gen_fixtures.py`, seed=42, детерминированный |
| F-13 | `integract/index.2.html` | реальный корпус для Test J |
| F-14 | `control_queries.yaml` | ≥40 ControlQuery (SPARQL ASK/SELECT) для A–J и QueryEquivalence |

### 21.2 Испытания A–J и T-MVP-01…17 → автоматические тесты (все обязательны)
| Испытание | Авто-тест (обязательное имя) | Критерий |
|---|---|---|
| A RDF Import | `tests/semantic/test_A_rdf.py` | оригинал сохранён+sha256; namespaces; triples сохранены; IR; граф; поиск; export изоморфен исходному |
| B OWL Import | `test_B_owl.py` | все аксиомы F-01 сохранены; imports; классы/свойства; RL-валидация; LossReport непустой и точный |
| C DTDL Import | `test_C_dtdl.py` | 8 конструкций F-04 сохранены без потерь в native_payload |
| D Extraction | `test_D_extraction.py` | зависимости найдены; обязательные аксиомы сохранены; внешние ссылки по политике; модуль создан; повторный импорт; **0 необъяснимых потерь**; guarantee≥G1, для OWL-подмножества G2 |
| E Composition | `test_E_composition.py` | кандидаты;不同类型 соответствий; лексика≠эквивалентность (негатив); конфликты; namespace isolation; ветка; diff; валидация |
| F Validation | `test_F_validation.py` | все 12 broken-фикстур дают правильные классы ошибок и понятные сообщения; 4 независимых бейджа |
| G Provenance | `test_G_provenance.py` | элемент → файл → native_id → ревизия → **утверждение** → все преобразования → результат; цепочка хешей валидна |
| H Rollback | `test_H_rollback.py` | 5 операций → undo последней → полное восстановление связей/свойств/зависимостей/индексов |
| I Large Model | `test_I_large.py` | 100k узлов + 1M триплетов: без зависания UI, поиск работает, progressive loading, выделение сохраняется, фильтры, 20 переключений представлений |
| J INTEGRACT | `test_J_integract.py` | см. §21.3 |
| T-MVP-01…17 | `tests/semantic/test_T_MVP_01..17.py` | по одному файлу на тест; T-MVP-04 повторный импорт→diff; 05 раздельная идентичность; 09 нет смешения ID; 12 diff виден; 14 export; 17 persistence после перезапуска |

### 21.3 Test J — миграция INTEGRACT (точность обязательна)
```
1. прочитать HTML, извлечь встроенный DATA bracket-matching сканером (не regex-жадно)
2. посчитать ФАКТИЧЕСКИЕ счётчики из файла
3. cross-check с ожидаемыми: nodes=35782, links=8352 (cooc 5200/ref 1861/cross 1187/degen 104),
   questions=2330 (choice 2165/open 125/dilemma30 30/dilemma 10), depth=21, types=23
   → при расхождении: FAIL с диффом, НЕ «подгонять»
4. перенести 12 видов объектов (узлы, ID, типы, названия, содержимое, родителей,
   классификационные признаки, источники, координаты u/v, поперечные связи,
   тестовые вопросы, аудио/пользовательские материалы если есть)
5. профиль semantic_profile="integract.v9"; cooc/ref/cross/degen → Relation, НЕ OWL-свойства
6. координаты → визуальные метаданные, НЕ семантические свойства
7. отчёт из 7 пунктов; сверка счётчиков; исходный файл остаётся эталоном (sha256)
8. UI: корпус открывается в Graph/Tree/Table, паспорт работает, поиск работает
```

### 21.4 DEFINITION OF DONE — 30 пунктов (расширение DoD-24)
1 самостоятельный продукт запускается; 2 backend/frontend разделены; 3 постоянное хранилище; 4 реальный импорт всех форматов §1.3; 5 оригиналы+sha256; 6 IR-32 работает; 7 native-особенности сохранены; 8 графовая визуализация реальна; 9 Graph/Tree/Table; 10 Node Passport (32 типа); 11 поиск+фильтры; 12 Extraction Engine (4 оси, G0–G3); 13 Composition (2 view + 4 материализации P0); 14 валидация 10 уровней / 4 механизма; 15 Semantic Diff (12 типов); 16 Provenance statement-level; 17 Export + round-trip; 18 Undo/Redo/Rollback; 19 все критические операции покрыты тестами; 20 A–J + T-MVP-01…17 пройдены; 21 OpenAPI-документация; 22 архитектурная документация; 23 инструкции развёртывания; 24 демо-набор реальных моделей;
**25 AI-волна 1 (8 функций) + ledger + approval работают; 26 UI interaction coverage = 100 %; 27 Traceability 697/697; 28 все 13 гейтов зелёные на эталонной машине; 29 mutation-пороги достигнуты; 30 все версии запушены, теги созданы, bundle-checkpoint существует.**
Каждый пункт — со ссылкой на evidence (файл отчёта/тест/коммит). Таблица DoD заполняется агентом в `docs/dod.md`.
---
## 22. ВЕХИ (порядок исправляет инверсию зависимостей K-09)
| Веха | Содержание | Гейты закрытия | Обязательный результат |
|---|---|---|---|
| **M0** Каркас и контракты | репо, CI, все конфиги линтеров, SPEC.md, IR-schema, OpenAPI-скелет, DDL+миграции, error/UI-реестры, fixtures-manifest, health-эндпоинт, пустой SPA с 5 зонами | G0–G4 | `make gates MS=M0` зелёный; push; tag `m0` |
| **M1** Вертикальный срез (walking skeleton) | L0 archive; Turtle/N-Triples адаптер; IR; graph index; catalog+graph+passport+export; operation contract; undo; job | G0–G7 (частичный реестр) | **реальный файл → реальная программа → реальный экспорт**, всё прокликано |
| **M2** OWL + валидационная база | RDF/XML, N-Quads, TriG, JSON-LD, OWL Functional; imports resolver; structural+RL+SHACL+dependency; LossReport; diagnostics UI; 4 бейджа | G0–G8, G10(A,B,F) | семантика OWL сохранена и проверена **до** композиции |
| **M3** Остальные адаптеры | DTDL v3, JSON Schema, CSV, XLSX, ZIP, CIM-профиль, custom-профиль; capability honesty; honest model_kind | G0–G8, G10(C) | все форматы §1.3 |
| **M4** Extraction | 24 seed-предиката; closure-операторы; ⊥-locality; guarantee G0–G3; boundary 5 политик; preview+impact; Module Artifact; Extraction Studio; Cluster Surgery | G0–G8, G10(D), G11 | корректный самостоятельный модуль из 100k |
| **M5** Map + Compose + Diff | каскад; карточка кандидата; 12 конфликтов; 8 разрешений; sandbox 10 артефактов; Linked/Integrated/NormalizedMerge/CustomHybrid; DualGraph; SemanticDiff; 8 score | G0–G8, G10(E,G,H), G11 | интеграция без разрушения идентичности |
| **M6** AI волна 1 | 8 функций; конвейер; ledger 16 полей; approval; cost; heuristic-fallback | G0–G8, G10, G11 | предложения проходят проверку ядра |
| **M7** Масштаб, безопасность, миграция | 1k/10k/100k/1M; все бюджеты; security-suite; mutation; a11y; INTEGRACT-адаптер; Test I, J; rebaseline | **G0–G11** | масштаб и безопасность доказаны числами |
| **M8** Релиз | docs (api/architecture/deployment/limitations), демо-набор, DoD-30, delivery-пакет (handover generator: структура, доки, схемы, запросы, mapping tables, API, ограничения, тестовые данные, известные проблемы, история решений) | **G0–G12** | тег `v1.0.0`, всё запушено |
Параллельно разрешено: UI-kit и адаптеры; frontend на тестовых IR-фикстурах; catalog независимо от AI. **Запрещено**: закрывать M4 без IR+deps+provenance; закрывать M5 без identity+namespace+валидации M2.
---
## 23. АТОМАРНЫЙ BACKLOG (агент исполняет по порядку; декомпозиция обязательна, пропуск запрещён)
Формат: `ID | веха | задача | зависимости`. Каждая задача обязана завершиться: код + тесты + docs + traceability + ledger + commit + push + зелёные гейты вехи.
**M0 (T-001…T-014)**
T-001 bootstrap repo+remote+push · T-002 все конфиги линтеров/хуков · T-003 Makefile+ci/gates · T-004 SPEC.md+docs скелет · T-005 contracts/ir.schema.json (32 типа, 24 поля) · T-006 contracts/errors.yaml (≥60 кодов) · T-007 contracts/openapi.yaml скелет 18 групп · T-008 DDL+Alembic все таблицы §5 · T-009 core/identity+hashing+canonical · T-010 core/errors+logging+config · T-011 core/operations state machine + tx · T-012 core/provenance (record+statement+hash-chain) · T-013 frontend shell 5 зон + ui-registry + extractor · T-014 tools/{traceability,ui_registry_check,anti_stub,spec_conformance,error_registry_check} + G0.

**M1 (T-015…T-032)**
T-015 ports/adapter Protocol+conformance-suite (24 проверки) · T-016 archive L0 (stream+sha256+idempotency) · T-017 workers/runner (limits, no-net, cancel) · T-018 adapters/rdf detect+inspect · T-019 rdf parse_native+iter_statements · T-020 rdf project_to_ir (streaming) · T-021 rdf export_native+round-trip · T-022 rdf loss_report+capability · T-023 graphindex typed edges+n-ary · T-024 services/import_ 13 шагов · T-025 jobs+SSE+counters · T-026 api imports/models/revisions/entities · T-027 catalog UI (13 разделов, virtualization) · T-028 GraphRenderer port + Sigma adapter [[39]] · T-029 Graph View + zoom 6 уровней + server layout · T-030 Tree View (multi-parent ссылки) · T-031 Table View + bulk · T-032 Passport 10 блоков + typed registry + export UI + undo UI.

**M2 (T-033…T-050)**
T-033 rdf/xml+nq+trig+jsonld (безопасные контексты) · T-034 owl functional syntax адаптер · T-035 owl structural model+аксиомы IR · T-036 imports resolver 8 шагов+allowlist+SSRF · T-037 structural validation · T-038 owlrl RL engine + profile honesty [[10]] · T-039 java sidecar OWLAPI/HermiT (опц., capability) · T-040 pySHACL engine [[12]] · T-041 dependency validation · T-042 validation_run API+4 бейджа UI · T-043 LossReport 9 разделов + критичность + ссылки · T-044 Import diagnostics UI (11 проверок+5 действий) · T-045 Validation Lab UI (10 лабораторий) · T-046 unknown construct registry · T-047 broken-фикстуры F-11 (12 шт.) · T-048 Test A,B,F · T-049 ControlQuery модель+runner+QueryEquivalence · T-050 Test Lab base (saved tests, before/after).

**M3 (T-051…T-062)**
T-051 DTDL v3 метамодель+parse · T-052 DTDL project_to_ir (Telemetry/Command/Component без потерь) · T-053 DTDL validate+export+capability · T-054 .NET sidecar (опц.) [[2]][[7]] · T-055 JSON Schema 2020-12 адаптер · T-056 CSV адаптер (dialect, encoding, типы) · T-057 XLSX адаптер (multi-sheet) · T-058 ZIP адаптер (лимиты §15.3) · T-059 CIM профиль · T-060 custom профиль (6 поведенческих типов) · T-061 honest model_kind UI + Import Wizard 6 шагов · T-062 Test C + adapter conformance для всех 9 адаптеров.

**M4 (T-063…T-078)**
T-063 selection algebra 24 предиката · T-064 seed_spec сериализация+воспроизводимость · T-065 closure operators (8) · T-066 signature/deps_hard/deps_soft вычисление · T-067 ⊥-locality алгоритм §8.2 · T-068 guarantee G0–G3 + downgrade-отчёт · T-069 boundary policies 5 · T-070 extraction preview 7 счётчиков · T-071 impact report 8 пунктов · T-072 Module Artifact + hash · T-073 module export + повторный импорт · T-074 Extraction Studio UI 8 панелей · T-075 cluster context panel 10 действий · T-076 Cluster Surgery 10 операций · T-077 hide/filter/remove/exclude/deprecate/replace раздельно · T-078 Test D + property-тесты замыкания.

**M5 (T-079…T-094)**
T-079 blocking+инвертированный индекс · T-080 каскад S1–S8 · T-081 карточка кандидата 11 атрибутов · T-082 9 типов соответствий+10 отношений · T-083 12 конфликтов (предикаты) · T-084 8 разрешений · T-085 namespace/identity tooling · T-086 Mapping Studio + DualGraph + visual connect · T-087 sandbox 10 артефактов · T-088 LinkedComposition · T-089 IntegratedModel · T-090 NormalizedMerge + rewrite-map + loss · T-091 CustomHybrid · T-092 SemanticDiff 12 типов + rename detection · T-093 8 Integration Score + UI · T-094 Test E,G,H + Matrix/Module/Dependency/Provenance/Mapping/Diff views.

**M6 (T-095…T-102)**
T-095 AI point contract + ports/llm · T-096 конвейер 8 шагов + budget · T-097 8 функций волны 1 · T-098 ai_task ledger 16 полей + UI · T-099 approval workflow + operation binding · T-100 heuristic fallback + engine badge · T-101 inline actions панель (10 действий, только разрешённые) · T-102 AI-тесты (детерминизм, no-whole-graph, no-auto-apply).

**M7 (T-103…T-114)**
T-103 gen_fixtures 1k/10k/100k/1M seed=42 · T-104 perf harness + эталонная машина · T-105 оптимизация импорта/IR/index до бюджетов · T-106 оптимизация поиска (pg_trgm/GIN) · T-107 оптимизация графа (aggregation, culling, virtualization) · T-108 security suite T8 (все 12 векторов) · T-109 mutation harness + доведение до порогов · T-110 a11y + состояния экранов (6×13) · T-111 INTEGRACT адаптер + Test J · T-112 Test I (large) · T-113 rebaseline budgets + ADR · T-114 nightly CI + flaky-детектор (3 прогона).

**M8 (T-115…T-122)**
T-115 docs/api+architecture+deployment+limitations · T-116 handover generator (10 артефактов) · T-117 демо-набор реальных моделей · T-118 DoD-30 таблица с evidence · T-119 G12 + релизный тег · T-120 bundle checkpoint + инструкция восстановления · T-121 финальный отчёт (что сделано, что отложено, ADR-индекс, известные ограничения) · T-122 push всех веток/тегов, проверка `git fsck`, финальный ledger.

Правило: если задача оказывается >600 LOC — декомпозировать на `T-0XX.a/b/c` в ledger и выполнить **все**. Ни одна задача не может быть «отложена» без ADR и без записи `DEFERRED` с вехой.
---
## 24. ПРИЛОЖЕНИЯ
### 24.1 Реестр ошибок (минимум; расширять, не сокращать)
`E1xxx` ввод/формат (E1001 unsupported_format, E1002 syntax_error, E1003 encoding, E1004 empty_source) ·
`E2xxx` операции (E2001 invalid_state, E2002 params_invalid, E2003 preview_mismatch, E2004 not_reversible, E2005 cancelled, E2006 conflict) ·
`E3xxx` семантика (E3001 dangling_reference, E3002 namespace_collision, E3003 unsatisfiable, E3004 cardinality_conflict, E3005 cyclic_import, E3006 unresolved_dependency, E3007 guarantee_downgraded) ·
`E4xxx` безопасность (E4001 too_large, E4002 zip_bomb, E4003 path_traversal, E4004 xxe, E4005 ssrf, E4006 remote_context_blocked, E4007 timeout, E4008 memory_cap, E4009 integrity_mismatch) ·
`E5xxx` платформа (E5001 storage_error, E5002 db_error, E5003 sidecar_unavailable, E5004 job_not_found) ·
`E6xxx` AI (E6001 budget_exceeded, E6002 no_evidence, E6003 approval_required, E6004 provider_unavailable).
Каждый код: HTTP-статус, message-шаблон, details-схема, ≥1 тест.

### 24.2 Соглашения об идентификаторах
`REQ-<AREA>-<NNN>` (AREA: AG, AR, IR, AD, DB, OP, IM, SE, EX, MA, CM, VA, DF, AI, AP, UI, NF, QA, MG).
`T-<NNN>` задача; `G<N>` гейт; `L<N>` вертикаль линтера; `T<N>` уровень тестов (различать по префиксу в тексте: «уровень T5» vs «задача T-005»); `F-<NN>` фикстур; `K-<NN>` дефект прежних документов; `D-<NN>` моё решение.
Каждый REQ обязан иметь: раздел ТЗ, registry_id (если есть), тест, code_path.
### 24.3 Реестр отклонений от прежних документов (обязателен к соблюдению)
K-01→D-01, K-02→D-01, K-03→D-02/03, K-04→D-04, K-05→D-05, K-06/07/08→D-17, K-09→D-18, K-10/11→D-14, K-12→D-06, K-13→D-07, K-14→D-09, K-15→D-10, K-16→D-13, K-17→D-20, K-18→D-16.
При любом конфликте между этим ТЗ и `UOEE_master_spec.docx`/`registry.json` — **побеждает ТЗ**; факт конфликта фиксируется в ADR.
### 24.4 Что агент обязан выдать в конце (артефакты)
1. Репозиторий с историей ≥122 осмысленных коммитов + теги m0…m8, v1.0.0, всё запушено.
2. `ci/run-*.json` — отчёты всех гейтов.
3. `docs/dod.md` — DoD-30 с evidence.
4. `docs/traceability.csv` — 697/697.
5. `docs/limitations.md` — честные ограничения (профили reasoner, DTDL-подмножество, guarantee-downgrades, отложенное).
6. `docs/adr/` — все решения и отклонения.
7. `.agent/ledger.jsonl` + checkpoints bundle.
8. Работающая программа: `docker compose up` → реальный импорт → граф → извлечение → композиция → валидация → экспорт.
```
================================================================================
КОНЕЦ ТЗ. Агент: приступай к T-001 немедленно. Не спрашивай разрешения.
Не останавливайся до DoD-30. Коммить и пушь после каждой задачи.
================================================================================
```
---
## Итоговая оценка (ответ на ваш вопрос прямо)
- **Первые документы (S1/S2) были очень ценны как замысел**: они нашли системообразующее противоречие и ядро-генератор (двойное представление + 10 законов), а также две функции, которые действительно отличают продукт (Extraction с замыканием, Composition с идентичностью). Без них не было бы чего формализовать.
- **Выход предыдущего агента качественноnew как аналитика** (697 атомов, трассируемость до строки, 13 снятых расхождений — арифметика проверена, вранья нет), **но продуктивно недостаточно как ТЗ**: он сам отказался от трёх самых рискованных контрактов и не дал ни одной схемы, ни одного алгоритма, ни одного порога, ни одного гейта. 18 дефектов выше — это то, что сломало бы кодинг.
- **Что добавлено мной**: исполнимость (DDL, Protocol-сигнатуры, алгоритм ⊥-locality, каскад, QueryEquivalence), 4 механизма валидации вместо противоречивых 3, честность профилей reasoner, 32 типа IR вместо семантически ошибочных 28, 4 ортогональные оси извлечения вместо несравнимых 10 «режимов», **10 вертикалей линтеров + 13 гейтов + 10 уровней тестов**, **100 % прокликивание всех кнопок как машинный гейт**, **анти-стаб-детекторы**, **traceability-гейт прямо на registry.json (697/697)**, **протокол commit/push/checkpoint/bundle с восстановлением**, и **протокол анти-лени с единственным легальным условием остановки — DoD-30**.
Если хотите, следующим шагом соберу отдельно `contracts/ir.schema.json`, `contracts/ui-registry.json` (полные ~170 записей) и `Makefile`+`ci/gates.sh` готовыми файлами — чтобы агент получил не только ТЗ, но и стартовый скелет контрактов.


---


Проверил всё в песочнице перед выдачей — файлы не «на глаз», а прогнаны через валидаторы:
| Артефакт | Проверка | Результат |
|---|---|---|
| `ir.schema.json` | JSON Schema 2020-12, минимальный валидный экземпляр **для каждого из 32 типов** | **0 невалидных** |
| `ir.schema.json` | 7 негативных кейсов (нет `objects`, лишнее поле, Axiom без `terms`, Mapping без `evidence`, `stub` без `stub_of`, запрещённый тип `Entity`, неверный код ошибки) | **все 7 отклонены** |
| `ui-registry.json` | уникальность id, префиксы, kinds, типы эффектов, наличие REQ, наличие `values` у мульти-состояний | **0 проблем; 191 элемент, 401 состояние, 14 экранов** |
| `Makefile` | `make -n bootstrap`, `make -n gates MS=M4`, `make -n checkpoint/resume` | rc=0, подстановки `T-042`/`M4` работают |
| `ci/gates.sh` | `bash -n` | rc=0 |

Найдена и исправлена реальная ловушка JSON Schema: `if: {properties: …}` **истинно, когда поля нет** — без `"required"` в каждом `if` условие `stub` требовало `stub_of` у всех объектов. В файле ниже `required` добавлен везде.
---
# ФАЙЛ 1 · `contracts/ir.schema.json`
```json
{"$schema":"https://json-schema.org/draft/2020-12/schema","$id":"https://uoee.local/contracts/ir.schema.json","title":"UOEE Canonical IR v1 — каноническое промежуточное представление","description":"Единственный контракт обмена между адаптерами, ядром, API и фикстурами. 32 типа, 24 поля, 10 классов рёбер. Диагностика — на русском (message_ru).","type":"object","additionalProperties":false,"required":["ir_version","revision_id","objects","edges"],"properties":{"ir_version":{"const":"1.0"},"revision_id":{"$ref":"#/$defs/Uuid"},"content_hash":{"$ref":"#/$defs/Sha256"},"objects":{"type":"array","items":{"$ref":"#/$defs/IRObject"}},"edges":{"type":"array","items":{"$ref":"#/$defs/IREdge"}}},"$defs":{
"Uuid":{"type":"string","pattern":"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"},
"Sha256":{"type":"string","pattern":"^[0-9a-f]{64}$"},
"ObjRef":{"type":"string","pattern":"^obj://[A-Za-z0-9._/-]+$"},
"Iso8601":{"type":"string","format":"date-time"},
"SemanticProfile":{"enum":["owl2.dl","owl2.rl","rdf.rdfs","shacl","dtdl.v3","jsonschema.2020-12","csv.tabular","xlsx.tabular","cim.iec61970","integract.v9","uoee.custom"]},
"CanonicalType":{"enum":["Model","Namespace","Module","ImportDependency","Class","Individual","Concept","ObjectProperty","DataProperty","AnnotationProperty","Relation","Statement","Axiom","Constraint","Rule","Shape","AnnotationAssertion","Event","Process","State","Function","Action","DataBinding","Mapping","Evidence","ProvenanceRecord","Diagnostic","ValidationRun","ChangeSet","Operation","Test","ControlQuery"]},
"EdgeKind":{"enum":["hierarchy","inheritance","semantic_relation","logical_assertion","external_ref","dependency","constraint","mapping","provenance","temporal"]},
"IRObject":{"type":"object","additionalProperties":false,"required":["internal_uid","content_hash","source_model_id","source_revision_id","native_id","native_type","canonical_type","semantic_profile","provenance_ref","validation_status","mapping_status","version","created_at","updated_at","signature","deps_hard","deps_soft","role_flags","payload"],"properties":{"internal_uid":{"$ref":"#/$defs/Uuid"},"content_hash":{"$ref":"#/$defs/Sha256"},"source_model_id":{"$ref":"#/$defs/Uuid"},"source_revision_id":{"$ref":"#/$defs/Uuid"},"native_id":{"type":"string","minLength":1},"native_type":{"type":"string","minLength":1},"canonical_type":{"$ref":"#/$defs/CanonicalType"},"namespace_id":{"oneOf":[{"$ref":"#/$defs/Uuid"},{"type":"null"}]},"identity_key":{"type":"string","minLength":3},"preferred_label":{"oneOf":[{"type":"string"},{"type":"null"}]},"alternative_labels":{"type":"array","items":{"type":"string"},"uniqueItems":true},"description":{"oneOf":[{"type":"string"},{"type":"null"}]},"annotations":{"type":"object"},"native_payload_ref":{"oneOf":[{"$ref":"#/$defs/ObjRef"},{"type":"null"}]},"semantic_profile":{"$ref":"#/$defs/SemanticProfile"},"provenance_ref":{"$ref":"#/$defs/Uuid"},"validation_status":{"enum":["unknown","valid","warning","invalid"]},"mapping_status":{"enum":["unmapped","candidate","mapped","conflicted"]},"version":{"type":"integer","minimum":1},"created_at":{"$ref":"#/$defs/Iso8601"},"updated_at":{"$ref":"#/$defs/Iso8601"},"signature":{"type":"array","items":{"type":"string"},"uniqueItems":true},"deps_hard":{"type":"array","items":{"$ref":"#/$defs/Uuid"},"uniqueItems":true},"deps_soft":{"type":"array","items":{"$ref":"#/$defs/Uuid"},"uniqueItems":true},"role_flags":{"type":"array","items":{"enum":["boundary","stub","deprecated","excluded","imported","inferred"]},"uniqueItems":true},"payload":{"type":"object"}},"allOf":[
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Axiom"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadAxiom"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Mapping"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadMapping"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"AnnotationAssertion"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadAnnotationAssertion"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Statement"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadStatement"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"ControlQuery"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadControlQuery"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Test"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadTest"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Class"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadClass"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"enum":["ObjectProperty","DataProperty","AnnotationProperty"]}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadProperty"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Relation"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadRelation"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Module"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadModule"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"ImportDependency"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadImportDependency"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"const":"Diagnostic"}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadDiagnostic"}}}},
{"if":{"required":["canonical_type"],"properties":{"canonical_type":{"enum":["Event","Process","State","Function","Action","DataBinding"]}}},"then":{"properties":{"payload":{"$ref":"#/$defs/PayloadBehavioral"}}}},
{"if":{"required":["role_flags"],"properties":{"role_flags":{"contains":{"const":"stub"}}}},"then":{"properties":{"payload":{"required":["stub_of"]}}}}]},
"IREdge":{"type":"object","additionalProperties":false,"required":["edge_id","kind","src_uid","dst_uid","native_predicate","interpretation","provenance_ref","properties"],"properties":{"edge_id":{"$ref":"#/$defs/Uuid"},"kind":{"$ref":"#/$defs/EdgeKind"},"src_uid":{"$ref":"#/$defs/Uuid"},"dst_uid":{"$ref":"#/$defs/Uuid"},"native_predicate":{"type":"string"},"interpretation":{"type":"string"},"provenance_ref":{"$ref":"#/$defs/Uuid"},"properties":{"type":"object"},"weight":{"type":"number","minimum":0,"maximum":1},"participants":{"type":"array","items":{"$ref":"#/$defs/Uuid"},"minItems":2}}},
"PayloadAxiom":{"type":"object","required":["axiom_type","terms","serialization"],"properties":{"axiom_type":{"enum":["SubClassOf","EquivalentClasses","DisjointClasses","DisjointUnion","SubObjectPropertyOf","EquivalentObjectProperties","DisjointObjectProperties","InverseObjectProperties","ObjectPropertyDomain","ObjectPropertyRange","SubDataPropertyOf","DataPropertyDomain","DataPropertyRange","FunctionalObjectProperty","InverseFunctionalObjectProperty","TransitiveObjectProperty","SymmetricObjectProperty","AsymmetricObjectProperty","ReflexiveObjectProperty","IrreflexiveObjectProperty","ClassAssertion","ObjectPropertyAssertion","DataPropertyAssertion","NegativeObjectPropertyAssertion","NegativeDataPropertyAssertion","DatatypeDefinition","HasKey","Declaration","Restriction"]},"terms":{"type":"array","items":{"type":"string"},"minItems":1},"serialization":{"type":"string","minLength":1},"profile_supported":{"type":"boolean"},"locality_checked":{"type":"boolean"}}},
"PayloadMapping":{"type":"object","required":["mapping_type","src_uid","dst_uid","status","evidence"],"properties":{"mapping_type":{"enum":["Equivalent","SubClassOf","SuperClassOf","Related","Disjoint","ExactMapping","TransformationMapping","ManualMapping","Unresolved"]},"src_uid":{"$ref":"#/$defs/Uuid"},"dst_uid":{"$ref":"#/$defs/Uuid"},"status":{"enum":["candidate","accepted","rejected","deferred"]},"confidence":{"type":"number","minimum":0,"maximum":1},"evidence":{"type":"array","minItems":1,"items":{"type":"object","required":["signal","detail"],"properties":{"signal":{"enum":["exact_iri","namespace_localname","label","synonym","definition","structural","logical","data"]},"detail":{"type":"string"},"weight":{"type":"number"}}}},"counter_evidence":{"type":"array","items":{"type":"object"}},"algorithm":{"type":"string"},"human_decision":{"type":"string"}}},
"PayloadAnnotationAssertion":{"type":"object","required":["property_iri","target","value"],"properties":{"property_iri":{"type":"string"},"target":{"type":"string"},"value":{"type":["string","number","boolean","object"]},"lang":{"type":"string"}}},
"PayloadStatement":{"type":"object","required":["s","p","o"],"properties":{"s":{"type":"string"},"p":{"type":"string"},"o":{"type":"string"},"o_kind":{"enum":["iri","literal","bnode"]},"datatype":{"type":"string"},"lang":{"type":"string"},"graph":{"type":"string"}}},
"PayloadControlQuery":{"type":"object","required":["language","body"],"properties":{"language":{"enum":["sparql","sql","jsonpath","uoee.filter"]},"body":{"type":"string","minLength":1},"expected_bindings":{"type":"object"},"signature":{"type":"array","items":{"type":"string"}}}},
"PayloadTest":{"type":"object","required":["kind","input","expected"],"properties":{"kind":{"enum":["positive","negative","boundary","cardinality","type","relationship","inference","regression"]},"input":{"type":"object"},"expected":{"type":"object"},"actual":{"type":"object"},"status":{"enum":["not_run","passed","failed","error"]}}},
"PayloadClass":{"type":"object","required":["iri"],"properties":{"iri":{"type":"string"},"deprecated":{"type":"boolean"},"equivalent_to":{"type":"array","items":{"type":"string"}},"disjoint_with":{"type":"array","items":{"type":"string"}}}},
"PayloadProperty":{"type":"object","required":["iri","kind"],"properties":{"iri":{"type":"string"},"kind":{"enum":["object","data","annotation"]},"domain":{"type":"array","items":{"type":"string"}},"range":{"type":"array","items":{"type":"string"}},"characteristics":{"type":"array","items":{"type":"string"}},"cardinality_min":{"type":"integer","minimum":0},"cardinality_max":{"type":["integer","null"],"minimum":0}}},
"PayloadRelation":{"type":"object","required":["relation_kind"],"properties":{"relation_kind":{"type":"string","minLength":1},"is_formal":{"type":"boolean"},"directed":{"type":"boolean"},"native_weight":{"type":"number"}}},
"PayloadModule":{"type":"object","required":["manifest","guarantee_level","extraction_rules"],"properties":{"manifest":{"type":"array","items":{"$ref":"#/$defs/Uuid"}},"guarantee_level":{"enum":["G0","G1","G2","G3"]},"extraction_rules":{"type":"object"},"boundary_policies":{"type":"object"},"downgraded_from":{"enum":["G2","G3"]}}},
"PayloadImportDependency":{"type":"object","required":["target_iri","resolution"],"properties":{"target_iri":{"type":"string"},"version":{"type":"string"},"resolution":{"enum":["resolved","local_copy","unresolved","blocked_by_policy"]},"sha256":{"$ref":"#/$defs/Sha256"},"license":{"type":"string"}}},
"PayloadDiagnostic":{"type":"object","required":["code","severity","message_ru"],"properties":{"code":{"type":"string","pattern":"^UOEE-E[1-6][0-9]{3}$"},"severity":{"enum":["info","warning","error","critical"]},"message_ru":{"type":"string","minLength":1},"element_refs":{"type":"array","items":{"$ref":"#/$defs/Uuid"}},"help_id":{"type":"string"}}},
"PayloadBehavioral":{"type":"object","required":["behavior_kind"],"properties":{"behavior_kind":{"enum":["event","process","state","function","action","data_binding"]},"inputs":{"type":"array","items":{"type":"string"}},"outputs":{"type":"array","items":{"type":"string"}},"trigger":{"type":"string"},"binding":{"type":"object"},"stub_of":{"type":"string"}}}}}
```

---

# ФАЙЛ 2 · `contracts/ui-registry.json`

191 элемент, 401 состояние. Правило гейта G7: **каждый элемент × каждое его `values`-состояние** обязано быть прокликано с проверкой реального эффекта.
```json
{
"$meta":{
 "version":"1.0",
 "id_convention":"ui.<screen>.<zone>.<kind>.<name>; data-testid == id",
 "screen_aliases":{"shell":"shell","catalog":"catalog","import":"import","wb":"workbench","pp":"passport","ex":"extraction","map":"mapping","cmp":"composition","val":"validation","diff":"diff","ai":"ai","tl":"timeline","set":"settings","hp":"help"},
 "keys":{"id":"идентификатор и data-testid","kind":"тип виджета","act":"семантическое действие (код)","eff":"ожидаемый эффект","req":"требования ТЗ","values":"обязательные состояния для перебора"},
 "eff_types":{"route":"переход на маршрут","api":"реальный HTTP-вызов (job:true — фоновая задача)","state":"изменение состояния UI без мутации модели","view":"изменение представления, ревизию НЕ создаёт","rev":"создаёт ревизию через preview/apply","dl":"скачивание артефакта","panel":"открытие панели с реальными данными"},
 "derive":{"screen":"id.split('.')[1] через screen_aliases","testid":"= id","e2e":"e2e/screens/<screen>.spec.ts::<id без 'ui.' с '_' вместо '.'>","help":"help.<screen>.<последний сегмент id>"},
 "coverage_required":{"elements":1.0,"values":1.0},
 "locale":"ru — язык по умолчанию; каждый элемент обязан иметь help-запись на русском",
 "counts":{"elements":191,"states":401,"screens":14}
},
"elements":[
{"id":"ui.shell.top.btn.import","kind":"button","act":"import.open","eff":{"type":"route","to":"/import"},"req":["REQ-UI-010"]},
{"id":"ui.shell.top.btn.save","kind":"button","act":"snapshot.create","eff":{"type":"rev","op":"snapshot"},"req":["REQ-OP-020"]},
{"id":"ui.shell.top.btn.undo","kind":"button","act":"operation.undo","eff":{"type":"api","method":"POST","path":"/operations/undo"},"req":["REQ-OP-021"]},
{"id":"ui.shell.top.btn.redo","kind":"button","act":"operation.redo","eff":{"type":"api","method":"POST","path":"/operations/redo"},"req":["REQ-OP-021"]},
{"id":"ui.shell.top.btn.ai","kind":"button","act":"ai.toggle","eff":{"type":"panel","key":"ai"},"req":["REQ-AI-001"]},
{"id":"ui.shell.top.btn.settings","kind":"button","act":"settings.open","eff":{"type":"route","to":"/settings"},"req":["REQ-UI-090"]},
{"id":"ui.shell.top.btn.palette","kind":"button","act":"palette.open","eff":{"type":"panel","key":"palette"},"req":["REQ-UI-011"]},
{"id":"ui.shell.top.btn.help","kind":"button","act":"help.context","eff":{"type":"panel","key":"help"},"req":["REQ-HP-002"]},
{"id":"ui.shell.top.btn.tour","kind":"button","act":"help.tour","eff":{"type":"state","key":"tour"},"req":["REQ-HP-010"]},
{"id":"ui.shell.top.sel.workspace","kind":"select","act":"workspace.switch","eff":{"type":"api","method":"PATCH","path":"/workspaces/{id}"},"req":["REQ-AR-001"],"values":["ws_a","ws_b"]},
{"id":"ui.shell.top.sel.language","kind":"select","act":"locale.switch","eff":{"type":"state","key":"locale"},"req":["REQ-LN-001"],"values":["ru","en"]},
{"id":"ui.shell.top.inp.search","kind":"input","act":"search.global","eff":{"type":"api","method":"GET","path":"/entities"},"req":["REQ-UI-012"]},
{"id":"ui.shell.top.badge.structural","kind":"button","act":"validation.open.structural","eff":{"type":"panel","key":"validation"},"req":["REQ-VA-001"]},
{"id":"ui.shell.top.badge.logical","kind":"button","act":"validation.open.logical","eff":{"type":"panel","key":"validation"},"req":["REQ-VA-001"]},
{"id":"ui.shell.top.badge.constraint","kind":"button","act":"validation.open.constraint","eff":{"type":"panel","key":"validation"},"req":["REQ-VA-001"]},
{"id":"ui.shell.top.badge.data","kind":"button","act":"validation.open.data","eff":{"type":"panel","key":"validation"},"req":["REQ-VA-001"]},
{"id":"ui.catalog.btn.new_ws","kind":"button","act":"catalog.new_ws","eff":{"type":"api","method":"GET","path":"/models"},"req":["REQ-UI-020"]},
{"id":"ui.catalog.btn.refresh","kind":"button","act":"catalog.refresh","eff":{"type":"api","method":"GET","path":"/models"},"req":["REQ-UI-020"]},
{"id":"ui.catalog.btn.group","kind":"button","act":"catalog.group","eff":{"type":"api","method":"GET","path":"/models"},"req":["REQ-UI-020"]},
{"id":"ui.catalog.btn.sort","kind":"button","act":"catalog.sort","eff":{"type":"api","method":"GET","path":"/models"},"req":["REQ-UI-020"]},
{"id":"ui.catalog.btn.multi_select","kind":"button","act":"catalog.multi_select","eff":{"type":"api","method":"GET","path":"/models"},"req":["REQ-UI-020"]},
{"id":"ui.catalog.btn.collapse_all","kind":"button","act":"catalog.collapse_all","eff":{"type":"api","method":"GET","path":"/models"},"req":["REQ-UI-020"]},
{"id":"ui.catalog.inp.search","kind":"input","act":"catalog.search","eff":{"type":"api","method":"GET","path":"/models"},"req":["REQ-UI-021"]},
{"id":"ui.catalog.inp.filter","kind":"input","act":"catalog.filter","eff":{"type":"state","key":"catalog_filter"},"req":["REQ-UI-021"]},
{"id":"ui.catalog.tree.sections","kind":"tree","act":"catalog.section","eff":{"type":"state","key":"catalog_section"},"req":["REQ-UI-022"],"values":["sources","imported","revisions","native","modules","integrated","user","queries","views","favorites","recent","reports","ai"]},
{"id":"ui.catalog.tree.node","kind":"treeitem","act":"catalog.open","eff":{"type":"route","to":"/workbench"},"req":["REQ-UI-023"]},
{"id":"ui.catalog.menu.context","kind":"menu","act":"catalog.ctx","eff":{"type":"api","method":"POST","path":"/operations"},"req":["REQ-UI-024"],"values":["open","compare","rename","delete","export","duplicate","validate","diff","favorite","add_to_module"]},
{"id":"ui.import.drop.zone","kind":"dropzone","act":"import.add","eff":{"type":"api","method":"POST","path":"/imports","job":true},"req":["REQ-IM-001"]},
{"id":"ui.import.btn.add_files","kind":"button","act":"import.add_files","eff":{"type":"api","method":"POST","path":"/imports","job":true},"req":["REQ-IM-002"]},
{"id":"ui.import.btn.add_folder","kind":"button","act":"import.add_folder","eff":{"type":"api","method":"POST","path":"/imports","job":true},"req":["REQ-IM-002"]},
{"id":"ui.import.btn.add_url","kind":"button","act":"import.add_url","eff":{"type":"api","method":"POST","path":"/imports","job":true},"req":["REQ-IM-002"]},
{"id":"ui.import.btn.add_git","kind":"button","act":"import.add_git","eff":{"type":"api","method":"POST","path":"/imports","job":true},"req":["REQ-IM-002"]},
{"id":"ui.import.btn.add_sparql","kind":"button","act":"import.add_sparql","eff":{"type":"api","method":"POST","path":"/imports","job":true},"req":["REQ-IM-002"]},
{"id":"ui.import.btn.next","kind":"button","act":"import.next","eff":{"type":"state","key":"wizard_step"},"req":["REQ-IM-003"]},
{"id":"ui.import.btn.back","kind":"button","act":"import.back","eff":{"type":"state","key":"wizard_step"},"req":["REQ-IM-003"]},
{"id":"ui.import.btn.cancel","kind":"button","act":"import.cancel","eff":{"type":"api","method":"POST","path":"/jobs/{id}/cancel"},"req":["REQ-IM-003"]},
{"id":"ui.import.btn.start","kind":"button","act":"import.start","eff":{"type":"api","method":"POST","path":"/imports","job":true},"req":["REQ-IM-003"]},
{"id":"ui.import.tab.steps","kind":"tablist","act":"import.step","eff":{"type":"state","key":"wizard_step"},"req":["REQ-IM-004"],"values":["1","2","3","4","5","6"]},
{"id":"ui.import.sel.profile","kind":"select","act":"import.profile","eff":{"type":"state","key":"import_profile"},"req":["REQ-IM-005"],"values":["owl2.dl","dtdl.v3","jsonschema.2020-12","csv.tabular","cim.iec61970","integract.v9","uoee.custom"]},
{"id":"ui.import.sel.format","kind":"select","act":"import.format","eff":{"type":"state","key":"import_format"},"req":["REQ-IM-006"],"values":["auto","rdf.xml","turtle","nt","nq","trig","jsonld","owl.ofn","json","zip"]},
{"id":"ui.import.sel.model_kind","kind":"select","act":"import.kind","eff":{"type":"state","key":"model_kind"},"req":["REQ-IM-007"],"values":["ontology","schema","vocabulary","information_model","document","corpus"]},
{"id":"ui.import.chk.options","kind":"checkgroup","act":"import.options","eff":{"type":"state","key":"import_options"},"req":["REQ-IM-008"],"values":["keep_originals","resolve_deps","extract_all","premap","loss_report"]},
{"id":"ui.import.tbl.detected","kind":"table","act":"import.inspect","eff":{"type":"api","method":"GET","path":"/imports/{id}/inspect"},"req":["REQ-IM-009"]},
{"id":"ui.import.panel.diagnostics","kind":"panel","act":"import.diagnostics","eff":{"type":"api","method":"GET","path":"/imports/{id}/diagnostics"},"req":["REQ-IM-010"]},
{"id":"ui.import.btn.show_errors","kind":"button","act":"import.show_errors","eff":{"type":"panel","key":"diagnostics"},"req":["REQ-IM-011"]},
{"id":"ui.import.btn.show_unknown","kind":"button","act":"import.show_unknown","eff":{"type":"panel","key":"diagnostics"},"req":["REQ-IM-011"]},
{"id":"ui.import.btn.open_map","kind":"button","act":"import.open_map","eff":{"type":"panel","key":"diagnostics"},"req":["REQ-IM-011"]},
{"id":"ui.import.btn.compare","kind":"button","act":"import.compare","eff":{"type":"panel","key":"diagnostics"},"req":["REQ-IM-011"]},
{"id":"ui.import.btn.go_select","kind":"button","act":"import.go_select","eff":{"type":"panel","key":"diagnostics"},"req":["REQ-IM-011"]},
{"id":"ui.wb.tab.views","kind":"tablist","act":"view.switch","eff":{"type":"view","key":"view"},"req":["REQ-UI-030"],"values":["graph","tree","table","matrix","dual","module","dependency","provenance","validation","mapping","diff"]},
{"id":"ui.wb.tool.single","kind":"button","act":"selection.single","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.multi","kind":"button","act":"selection.multi","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.rect","kind":"button","act":"selection.rect","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.lasso","kind":"button","act":"selection.lasso","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.expand","kind":"button","act":"selection.expand","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.collapse","kind":"button","act":"selection.collapse","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.focus","kind":"button","act":"selection.focus","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.hide_unselected","kind":"button","act":"selection.hide_unselected","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.keep","kind":"button","act":"selection.keep","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.invert","kind":"button","act":"selection.invert","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.neighbors","kind":"button","act":"selection.neighbors","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.parent","kind":"button","act":"selection.parent","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.children","kind":"button","act":"selection.children","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.deps","kind":"button","act":"selection.deps","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.tool.component","kind":"button","act":"selection.component","eff":{"type":"state","key":"selection"},"req":["REQ-SE-001"]},
{"id":"ui.wb.menu.select_by","kind":"menu","act":"selection.by","eff":{"type":"state","key":"selection"},"req":["REQ-SE-002"],"values":["by_type","by_namespace","by_relation","by_property","by_query","path","community"]},
{"id":"ui.wb.act.copy_subgraph","kind":"button","act":"graph.copy_subgraph","eff":{"type":"state","key":"clipboard"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.paste_subgraph","kind":"button","act":"graph.paste_subgraph","eff":{"type":"rev","op":"edit.bulk"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.create_rel","kind":"button","act":"graph.create_rel","eff":{"type":"rev","op":"edit.relation"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.edit_rel","kind":"button","act":"graph.edit_rel","eff":{"type":"rev","op":"edit.relation"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.delete_rel","kind":"button","act":"graph.delete_rel","eff":{"type":"rev","op":"edit.delete"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.bulk_edit","kind":"button","act":"graph.bulk_edit","eff":{"type":"rev","op":"edit.bulk"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.bulk_tag","kind":"button","act":"graph.bulk_tag","eff":{"type":"rev","op":"edit.bulk"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.compare_nodes","kind":"button","act":"graph.compare_nodes","eff":{"type":"panel","key":"compare"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.pin","kind":"button","act":"graph.pin","eff":{"type":"state","key":"pinned"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.auto_layout","kind":"button","act":"graph.auto_layout","eff":{"type":"view","key":"layout"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.reset_layout","kind":"button","act":"graph.reset_layout","eff":{"type":"view","key":"layout"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.save_view","kind":"button","act":"graph.save_view","eff":{"type":"api","method":"POST","path":"/queries"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.extract_selection","kind":"button","act":"graph.extract_selection","eff":{"type":"rev","op":"extract"},"req":["REQ-UI-031"]},
{"id":"ui.wb.act.delete_selection","kind":"button","act":"graph.delete_selection","eff":{"type":"rev","op":"edit.delete"},"req":["REQ-UI-031"]},
{"id":"ui.wb.btn.zoom_in","kind":"button","act":"zoom.in","eff":{"type":"view","key":"zoom"},"req":["REQ-UI-032"]},
{"id":"ui.wb.btn.zoom_out","kind":"button","act":"zoom.out","eff":{"type":"view","key":"zoom"},"req":["REQ-UI-032"]},
{"id":"ui.wb.btn.zoom_fit","kind":"button","act":"zoom.fit","eff":{"type":"view","key":"zoom"},"req":["REQ-UI-032"]},
{"id":"ui.wb.sel.zoom_level","kind":"select","act":"zoom.level","eff":{"type":"view","key":"zoom"},"req":["REQ-UI-033"],"values":["global","domain","cluster","entity","property","axiom"]},
{"id":"ui.wb.sel.lens","kind":"select","act":"lens.switch","eff":{"type":"view","key":"lens"},"req":["REQ-UI-034"],"values":["ontological","logical","data","dependency","provenance","temporal","integration","operational","mathematical"]},
{"id":"ui.wb.sel.layout","kind":"select","act":"layout.switch","eff":{"type":"view","key":"layout"},"req":["REQ-UI-035"],"values":["hierarchical","radial","force","circular","grid","layered","clustered","dependency","timeline","manual"]},
{"id":"ui.wb.canvas.minimap","kind":"canvas","act":"minimap.navigate","eff":{"type":"view","key":"viewport"},"req":["REQ-UI-036"]},
{"id":"ui.wb.chk.effects_off","kind":"toggle","act":"effects.off","eff":{"type":"state","key":"effects"},"req":["REQ-UI-037"]},
{"id":"ui.wb.chips.filter","kind":"chip","act":"filter.chip","eff":{"type":"view","key":"filter"},"req":["REQ-UI-038"]},
{"id":"ui.wb.inp.search_within","kind":"input","act":"search.within","eff":{"type":"api","method":"GET","path":"/entities"},"req":["REQ-UI-039"]},
{"id":"ui.pp.tab.blocks","kind":"tablist","act":"passport.tab","eff":{"type":"state","key":"passport_tab"},"req":["REQ-UI-040"],"values":["identity","definition","properties","relations","logic","dependencies","provenance","integration","validation","history"]},
{"id":"ui.pp.btn.explain","kind":"button","act":"ai.explain","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.find_similar","kind":"button","act":"ai.find_similar","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.find_deps","kind":"button","act":"ai.find_deps","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.suggest_rel","kind":"button","act":"ai.suggest_rel","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.improve_def","kind":"button","act":"ai.improve_def","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.find_dup","kind":"button","act":"ai.find_dup","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.check_sem","kind":"button","act":"ai.check_sem","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.find_other","kind":"button","act":"ai.find_other","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.gen_tests","kind":"button","act":"ai.gen_tests","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.gen_doc","kind":"button","act":"ai.gen_doc","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-010"]},
{"id":"ui.pp.btn.edit","kind":"button","act":"passport.edit","eff":{"type":"state","key":"editing"},"req":["REQ-UI-041"]},
{"id":"ui.pp.btn.save","kind":"button","act":"passport.save","eff":{"type":"rev","op":"edit.bulk"},"req":["REQ-UI-041"]},
{"id":"ui.pp.btn.cancel","kind":"button","act":"passport.cancel","eff":{"type":"state","key":"editing"},"req":["REQ-UI-041"]},
{"id":"ui.pp.link.source_file","kind":"link","act":"provenance.source_file","eff":{"type":"panel","key":"provenance"},"req":["REQ-DF-010"]},
{"id":"ui.pp.link.native_locator","kind":"link","act":"provenance.native_locator","eff":{"type":"panel","key":"provenance"},"req":["REQ-DF-010"]},
{"id":"ui.pp.link.operation","kind":"link","act":"provenance.operation","eff":{"type":"panel","key":"provenance"},"req":["REQ-DF-010"]},
{"id":"ui.ex.acc.panels","kind":"accordion","act":"extraction.panel","eff":{"type":"state","key":"ex_panel"},"req":["REQ-EX-001"],"values":["selected","required_deps","external_refs","excluded","logical_deps","imported","broken_refs","loss_risks"]},
{"id":"ui.ex.sel.closure_preset","kind":"select","act":"extraction.preset","eff":{"type":"state","key":"closure"},"req":["REQ-EX-002"],"values":["exact","parent","descendant","relation","dependency","logical","import","extended","minimal","custom"]},
{"id":"ui.ex.chk.closure_ops","kind":"checkgroup","act":"extraction.ops","eff":{"type":"state","key":"closure_ops"},"req":["REQ-EX-003"],"values":["C_exact","C_parent","C_descendant","C_relation","C_dependency","C_logical","C_import","C_custom"]},
{"id":"ui.ex.sel.guarantee","kind":"select","act":"extraction.guarantee","eff":{"type":"state","key":"guarantee"},"req":["REQ-EX-004"],"values":["G0","G1","G2","G3"]},
{"id":"ui.ex.sel.boundary_policy","kind":"select","act":"extraction.boundary","eff":{"type":"state","key":"boundary"},"req":["REQ-EX-005"],"values":["include","reference","stub","exclude","require_resolution"]},
{"id":"ui.ex.inp.depth","kind":"input","act":"extraction.depth","eff":{"type":"state","key":"depth"},"req":["REQ-EX-006"]},
{"id":"ui.ex.btn.preview","kind":"button","act":"extraction.preview","eff":{"type":"api","method":"POST","path":"/extractions/preview"},"req":["REQ-EX-007"]},
{"id":"ui.ex.btn.apply","kind":"button","act":"extraction.apply","eff":{"type":"rev","op":"extract"},"req":["REQ-EX-007"]},
{"id":"ui.ex.btn.cancel","kind":"button","act":"extraction.cancel","eff":{"type":"api","method":"POST","path":"/jobs/{id}/cancel"},"req":["REQ-EX-007"]},
{"id":"ui.ex.btn.export_module","kind":"button","act":"extraction.export_module","eff":{"type":"dl","kind":"module"},"req":["REQ-EX-007"]},
{"id":"ui.ex.btn.impact_report","kind":"button","act":"extraction.impact_report","eff":{"type":"panel","key":"impact"},"req":["REQ-EX-007"]},
{"id":"ui.ex.menu.cluster","kind":"menu","act":"cluster.op","eff":{"type":"rev","op":"extract"},"req":["REQ-EX-008"],"values":["extract","hide","duplicate_to_branch","merge","keep","package","submodel","export_fragment","analyze_deps","ai_review"]},
{"id":"ui.map.canvas.left","kind":"canvas","act":"mapping.left","eff":{"type":"view","key":"dual_left"},"req":["REQ-MA-001"]},
{"id":"ui.map.canvas.right","kind":"canvas","act":"mapping.right","eff":{"type":"view","key":"dual_right"},"req":["REQ-MA-001"]},
{"id":"ui.map.btn.run_cascade","kind":"button","act":"mapping.cascade","eff":{"type":"api","method":"POST","path":"/mappings/candidates","job":true},"req":["REQ-MA-002"]},
{"id":"ui.map.menu.decision","kind":"menu","act":"mapping.decide","eff":{"type":"api","method":"POST","path":"/mappings/{id}/decision"},"req":["REQ-MA-003"],"values":["accept","reject","defer","split","merge","create_new","keep_a","keep_b","preserve_both"]},
{"id":"ui.map.tbl.candidates","kind":"table","act":"mapping.select","eff":{"type":"state","key":"mapping_selection"},"req":["REQ-MA-004"]},
{"id":"ui.map.sel.filter_type","kind":"select","act":"mapping.filter_type","eff":{"type":"view","key":"mapping_filter"},"req":["REQ-MA-005"],"values":["Equivalent","SubClassOf","SuperClassOf","Related","Disjoint","ExactMapping","TransformationMapping","ManualMapping","Unresolved"]},
{"id":"ui.map.sel.filter_confidence","kind":"select","act":"mapping.filter_conf","eff":{"type":"view","key":"mapping_filter"},"req":["REQ-MA-005"],"values":["all","high","medium","low"]},
{"id":"ui.map.link.visual_connect","kind":"link","act":"mapping.connect","eff":{"type":"api","method":"POST","path":"/mappings"},"req":["REQ-MA-006"]},
{"id":"ui.map.btn.explain_candidate","kind":"button","act":"ai.explain_mapping","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-011"]},
{"id":"ui.cmp.sel.mode","kind":"select","act":"composition.mode","eff":{"type":"state","key":"cmp_mode"},"req":["REQ-CM-001"],"values":["linked","integrated","normalized_merge","custom_hybrid","overlay"]},
{"id":"ui.cmp.btn.create_branch","kind":"button","act":"composition.create_branch","eff":{"type":"rev","op":"branch.create"},"req":["REQ-CM-002"]},
{"id":"ui.cmp.btn.apply_mappings","kind":"button","act":"composition.apply_mappings","eff":{"type":"rev","op":"compose"},"req":["REQ-CM-002"]},
{"id":"ui.cmp.btn.validate","kind":"button","act":"composition.validate","eff":{"type":"api","method":"POST","path":"/validations","job":true},"req":["REQ-CM-002"]},
{"id":"ui.cmp.btn.diff","kind":"button","act":"composition.diff","eff":{"type":"api","method":"GET","path":"/diff"},"req":["REQ-CM-002"]},
{"id":"ui.cmp.btn.publish","kind":"button","act":"composition.publish","eff":{"type":"rev","op":"compose"},"req":["REQ-CM-002"]},
{"id":"ui.cmp.btn.discard","kind":"button","act":"composition.discard","eff":{"type":"rev","op":"rollback"},"req":["REQ-CM-002"]},
{"id":"ui.cmp.tab.sandbox","kind":"tablist","act":"composition.artifact","eff":{"type":"state","key":"cmp_tab"},"req":["REQ-CM-003"],"values":["snapshot","mapping_set","transformations","result","loss","conflicts","reasoner","shacl","regression"]},
{"id":"ui.cmp.btn.score_detail","kind":"button","act":"composition.score","eff":{"type":"panel","key":"score"},"req":["REQ-CM-004"]},
{"id":"ui.val.btn.run_all","kind":"button","act":"validation.run_all","eff":{"type":"api","method":"POST","path":"/validations","job":true},"req":["REQ-VA-002"]},
{"id":"ui.val.btn.run_level","kind":"button","act":"validation.run_level","eff":{"type":"api","method":"POST","path":"/validations","job":true},"req":["REQ-VA-002"]},
{"id":"ui.val.btn.export_report","kind":"button","act":"validation.export_report","eff":{"type":"dl","kind":"validation"},"req":["REQ-VA-002"]},
{"id":"ui.val.tab.labs","kind":"tablist","act":"validation.lab","eff":{"type":"state","key":"val_lab"},"req":["REQ-VA-003"],"values":["syntax","structure","logic","constraint","mapping","data","query","regression","performance","interop"]},
{"id":"ui.val.tbl.findings","kind":"table","act":"validation.select","eff":{"type":"state","key":"val_selection"},"req":["REQ-VA-004"]},
{"id":"ui.val.btn.goto_element","kind":"button","act":"validation.goto_element","eff":{"type":"route","to":"/workbench"},"req":["REQ-VA-005"]},
{"id":"ui.val.btn.explain_error","kind":"button","act":"validation.explain_error","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-VA-005"]},
{"id":"ui.val.btn.gen_tests","kind":"button","act":"validation.gen_tests","eff":{"type":"api","method":"POST","path":"/queries"},"req":["REQ-VA-005"]},
{"id":"ui.val.btn.counterexample","kind":"button","act":"validation.counterexample","eff":{"type":"api","method":"POST","path":"/validations/counterexample"},"req":["REQ-VA-005"]},
{"id":"ui.val.btn.mutation","kind":"button","act":"validation.mutation","eff":{"type":"api","method":"POST","path":"/validations/mutation","job":true},"req":["REQ-VA-005"]},
{"id":"ui.val.link.profile","kind":"link","act":"validation.profile","eff":{"type":"panel","key":"capability"},"req":["REQ-VA-006"]},
{"id":"ui.diff.sel.left","kind":"select","act":"diff.left","eff":{"type":"api","method":"GET","path":"/diff"},"req":["REQ-DF-001"],"values":["rev_a","rev_b"]},
{"id":"ui.diff.sel.right","kind":"select","act":"diff.right","eff":{"type":"api","method":"GET","path":"/diff"},"req":["REQ-DF-001"],"values":["rev_a","rev_b"]},
{"id":"ui.diff.tab.views","kind":"tablist","act":"diff.view","eff":{"type":"view","key":"diff_view"},"req":["REQ-DF-002"],"values":["graph","table","report"]},
{"id":"ui.diff.sel.change_type","kind":"select","act":"diff.filter","eff":{"type":"view","key":"diff_filter"},"req":["REQ-DF-003"],"values":["added","removed","renamed","type_changed","property_changed","relation_changed","axiom_changed","constraint_changed","import_changed","namespace_changed","dependency_changed","consequence_delta"]},
{"id":"ui.diff.btn.restore","kind":"button","act":"diff.restore","eff":{"type":"rev","op":"rollback"},"req":["REQ-DF-004"]},
{"id":"ui.diff.btn.compare_branches","kind":"button","act":"diff.compare_branches","eff":{"type":"api","method":"GET","path":"/diff"},"req":["REQ-DF-004"]},
{"id":"ui.diff.btn.export","kind":"button","act":"diff.export","eff":{"type":"dl","kind":"diff"},"req":["REQ-DF-004"]},
{"id":"ui.ai.list.proposals","kind":"list","act":"ai.select","eff":{"type":"state","key":"ai_selection"},"req":["REQ-AI-002"]},
{"id":"ui.ai.btn.approve","kind":"button","act":"ai.approve","eff":{"type":"api","method":"POST","path":"/ai/tasks/{id}/approve"},"req":["REQ-AI-003"]},
{"id":"ui.ai.btn.reject","kind":"button","act":"ai.reject","eff":{"type":"api","method":"POST","path":"/ai/tasks/{id}/reject"},"req":["REQ-AI-003"]},
{"id":"ui.ai.btn.explain","kind":"button","act":"ai.explain","eff":{"type":"panel","key":"ai_explain"},"req":["REQ-AI-003"]},
{"id":"ui.ai.btn.rerun","kind":"button","act":"ai.rerun","eff":{"type":"api","method":"POST","path":"/ai/tasks"},"req":["REQ-AI-003"]},
{"id":"ui.ai.row.ledger","kind":"table","act":"ai.ledger","eff":{"type":"api","method":"GET","path":"/ai/tasks"},"req":["REQ-AI-004"]},
{"id":"ui.ai.sel.mode","kind":"select","act":"ai.mode","eff":{"type":"state","key":"ai_mode"},"req":["REQ-AI-005"],"values":["passive","advisory","autonomous"]},
{"id":"ui.ai.link.engine","kind":"link","act":"ai.engine","eff":{"type":"panel","key":"capability"},"req":["REQ-AI-006"]},
{"id":"ui.tl.row.operation","kind":"table","act":"operation.open","eff":{"type":"panel","key":"operation"},"req":["REQ-OP-001"]},
{"id":"ui.tl.btn.undo","kind":"button","act":"operation.undo","eff":{"type":"api","method":"POST","path":"/operations/undo"},"req":["REQ-OP-002"]},
{"id":"ui.tl.btn.redo","kind":"button","act":"operation.redo","eff":{"type":"api","method":"POST","path":"/operations/redo"},"req":["REQ-OP-002"]},
{"id":"ui.tl.btn.rollback","kind":"button","act":"operation.rollback","eff":{"type":"rev","op":"rollback"},"req":["REQ-OP-002"]},
{"id":"ui.tl.btn.snapshot","kind":"button","act":"operation.snapshot","eff":{"type":"rev","op":"snapshot"},"req":["REQ-OP-002"]},
{"id":"ui.tl.btn.branch","kind":"button","act":"operation.branch","eff":{"type":"rev","op":"branch.create"},"req":["REQ-OP-002"]},
{"id":"ui.tl.btn.restore","kind":"button","act":"operation.restore","eff":{"type":"rev","op":"rollback"},"req":["REQ-OP-002"]},
{"id":"ui.tl.btn.job_cancel","kind":"button","act":"job.cancel","eff":{"type":"api","method":"POST","path":"/jobs/{id}/cancel"},"req":["REQ-AP-001"]},
{"id":"ui.set.sel.theme","kind":"select","act":"settings.theme","eff":{"type":"state","key":"theme"},"req":["REQ-UI-091"],"values":["dark","dawn","paper","contrast"]},
{"id":"ui.set.sel.mode","kind":"select","act":"settings.mode","eff":{"type":"state","key":"ui_mode"},"req":["REQ-UI-092"],"values":["compact","spatial"]},
{"id":"ui.set.sel.language","kind":"select","act":"settings.language","eff":{"type":"state","key":"locale"},"req":["REQ-LN-002"],"values":["ru","en"]},
{"id":"ui.set.inp.llm_key","kind":"input","act":"settings.llm","eff":{"type":"state","key":"llm_key"},"req":["REQ-AI-007"]},
{"id":"ui.set.inp.allowlist","kind":"input","act":"settings.allowlist","eff":{"type":"state","key":"allowlist"},"req":["REQ-NF-001"]},
{"id":"ui.set.chk.effects","kind":"toggle","act":"settings.effects","eff":{"type":"state","key":"effects"},"req":["REQ-UI-093"]},
{"id":"ui.set.chk.telemetry","kind":"toggle","act":"settings.telemetry","eff":{"type":"state","key":"telemetry"},"req":["REQ-UI-093"]},
{"id":"ui.set.chk.hints","kind":"toggle","act":"settings.hints","eff":{"type":"state","key":"hints"},"req":["REQ-HP-008"]},
{"id":"ui.set.btn.save","kind":"button","act":"settings.save","eff":{"type":"state","key":"settings"},"req":["REQ-UI-094"]},
{"id":"ui.set.btn.reset","kind":"button","act":"settings.reset","eff":{"type":"state","key":"settings"},"req":["REQ-UI-094"]},
{"id":"ui.hp.inp.search","kind":"input","act":"help.search","eff":{"type":"api","method":"GET","path":"/help/search"},"req":["REQ-HP-001"]},
{"id":"ui.hp.tree.sections","kind":"tree","act":"help.section","eff":{"type":"route","to":"/help"},"req":["REQ-HP-003"],"values":["quickstart","scenarios","operations","glossary","formats","validation","shortcuts","faq","limits"]},
{"id":"ui.hp.btn.open_article","kind":"button","act":"help.article","eff":{"type":"route","to":"/help/{id}"},"req":["REQ-HP-004"]},
{"id":"ui.hp.btn.start_tour","kind":"button","act":"help.tour","eff":{"type":"state","key":"tour"},"req":["REQ-HP-010"]},
{"id":"ui.hp.btn.copy_example","kind":"button","act":"help.copy","eff":{"type":"state","key":"clipboard"},"req":["REQ-HP-005"]},
{"id":"ui.hp.btn.run_example","kind":"button","act":"help.run_example","eff":{"type":"api","method":"POST","path":"/help/examples/{id}/run"},"req":["REQ-HP-006"]},
{"id":"ui.hp.tab.quick","kind":"tablist","act":"help.quick","eff":{"type":"state","key":"help_tab"},"req":["REQ-HP-007"],"values":["glossary","faq","shortcuts"]},
{"id":"ui.hp.chk.hints_toggle","kind":"toggle","act":"help.hints","eff":{"type":"state","key":"hints"},"req":["REQ-HP-008"]},
{"id":"ui.hp.link.external_doc","kind":"link","act":"help.external","eff":{"type":"panel","key":"help"},"req":["REQ-HP-009"]},
{"id":"ui.hp.btn.report_issue","kind":"button","act":"help.feedback","eff":{"type":"api","method":"POST","path":"/help/feedback"},"req":["REQ-HP-011"]}
]}
```
---
# ФАЙЛ 3 · `Makefile`
> Рецепты — **табуляция**, не пробелы. Проверено `make -n`.

```make
SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
.DELETE_ON_ERROR:
.DEFAULT_GOAL := help
MS ?= M0
PY ?= python3
NPM ?= npm
BACK := backend
FRONT := frontend
TS := $(shell date -u +%Y%m%dT%H%M%SZ)
NEXT = $(shell python3 -c "import json;print(json.load(open('.agent/state.json'))['next'])")
MS_STATE = $(shell python3 -c "import json;print(json.load(open('.agent/state.json'))['milestone'])")
export UOEE_LOCALE := ru
export PYTHONHASHSEED := 42

.PHONY: help bootstrap dev run migrate seed fixtures test lint types arch sec perf semantic mutation ui i18n help-check traceability ui-registry anti-stub gates checkpoint bundle resume clean

help: ## список целей
	@grep -E '^[a-z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN{FS=":.*?## "}{printf "  %-16s %s\n",$$1,$$2}'

bootstrap: ## зависимости, БД, хуки
	$(PY) -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"
	cd $(FRONT) && $(NPM) ci
	$(PY) -m pre_commit install
	$(MAKE) migrate

dev: ## backend + frontend в режиме разработки
	docker compose up -d db store
	. .venv/bin/activate && uvicorn backend.api.main:app --reload &
	cd $(FRONT) && $(NPM) run dev

run: ## production-запуск
	docker compose up --build -d

migrate: ## миграции + проверка дрейфа
	. .venv/bin/activate && alembic upgrade head && alembic check

seed: ## демонстрационный набор реальных моделей
	. .venv/bin/activate && $(PY) -m backend.tools.seed_demo

fixtures: ## детерминированные наборы 1k/10k/100k/1M
	. .venv/bin/activate && $(PY) tools/gen_fixtures.py --seed 42 --sizes 1000,10000,100000,1000000

test: ## T0–T4
	. .venv/bin/activate && pytest tests/unit tests/contract tests/property tests/golden tests/integration --cov=$(BACK) --cov-branch --cov-report=xml
	cd $(FRONT) && $(NPM) run test -- --coverage

lint: ## L3+L5+L6
	. .venv/bin/activate && ruff check . && ruff format --check . && radon cc -n B $(BACK) && interrogate -f 95 $(BACK)
	cd $(FRONT) && $(NPM) run lint && npx knip

types: ## L2
	. .venv/bin/activate && mypy --strict $(BACK)
	cd $(FRONT) && npx tsc --noEmit

arch: ## L1
	. .venv/bin/activate && lint-imports
	cd $(FRONT) && npx depcruise --config .dependency-cruiser.js src

sec: ## L4 + T8
	. .venv/bin/activate && bandit -ll -r $(BACK) && semgrep --config semgrep --error && pip-audit
	cd $(FRONT) && $(NPM) audit --audit-level=high
	gitleaks detect --no-banner --redact
	. .venv/bin/activate && pytest tests/security

perf: ## T7 бюджеты
	$(MAKE) fixtures
	. .venv/bin/activate && pytest tests/perf --benchmark-json=ci/perf.json && $(PY) tools/perf_gate.py ci/perf.json docs/budgets.yaml

semantic: ## T5 сохранность смысла + детерминизм
	. .venv/bin/activate && pytest tests/semantic tests/migration && $(PY) tools/determinism_check.py

mutation: ## T9 качество тестов
	. .venv/bin/activate && $(PY) tools/mutation_gate.py --min-core 80 --min-rest 75
	cd $(FRONT) && npx stryker run && $(PY) ../tools/mutation_gate.py --frontend --min 70

ui: ## T6+L9 прокликивание 100% реестра и всех values
	cd $(FRONT) && npx playwright test e2e/crawler.spec.ts e2e/screens e2e/a11y.spec.ts
	$(PY) tools/ui_registry_check.py --coverage 1.0 --values-coverage 1.0

i18n: ## L10 русская локализация
	$(PY) tools/i18n_check.py --default ru --coverage 1.0 --no-hardcoded --cyrillic-hotkeys

help-check: ## L11 справка и подсказки
	$(PY) tools/help_check.py --ui-coverage 1.0 --errors-coverage 1.0 --examples-executed

traceability: ## 697/697 + REQ
	$(PY) tools/traceability.py --registry UOEE_registry.json --map docs/traceability.csv --require-all

ui-registry: ## реестр == код
	$(PY) tools/ui_registry_check.py --extract --diff contracts/ui-registry.json

anti-stub: ## AST-01..AST-17
	$(PY) tools/anti_stub.py $(BACK) $(FRONT)/src

gates: ## все гейты вехи MS
	bash ci/gates.sh --ms $(MS)

g0: ; @bash ci/gates.sh --gate G0
g1: ; @bash ci/gates.sh --gate G1
g2: ; @bash ci/gates.sh --gate G2
g3: ; @bash ci/gates.sh --gate G3
g4: ; @bash ci/gates.sh --gate G4
g5: ; @bash ci/gates.sh --gate G5
g6: ; @bash ci/gates.sh --gate G6
g7: ; @bash ci/gates.sh --gate G7
g8: ; @bash ci/gates.sh --gate G8
g9: ; @bash ci/gates.sh --gate G9
g10: ; @bash ci/gates.sh --gate G10
g11: ; @bash ci/gates.sh --gate G11
g12: ; @bash ci/gates.sh --gate G12

checkpoint: ## WIP-коммит + push (защита от падения песочницы)
	git add -A
	git commit -m "checkpoint($(NEXT)): partial [WIP-SAFE]" || true
	git push -u origin HEAD

bundle: ## автономная копия всей истории
	mkdir -p .agent/checkpoints && git bundle create .agent/checkpoints/uoee-$(TS).bundle --all

resume: ## восстановление после сбоя песочницы
	cat .agent/state.json && $(MAKE) bootstrap && bash ci/gates.sh --ms $(MS_STATE)

clean:
	rm -rf .pytest_cache .mypy_cache coverage $(FRONT)/dist $(FRONT)/playwright-report
```

---

# ФАЙЛ 4 · `ci/gates.sh`

```bash
#!/usr/bin/env bash
# UOEE Gate Runner. Fail-closed: любой красный гейт => веха не закрыта.
set -euo pipefail
MS=""; ONE=""; ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; cd "$ROOT"
while [[ $# -gt 0 ]]; do case "$1" in
  --ms) MS="$2"; shift 2;; --gate) ONE="$2"; shift 2;;
  *) echo "неизвестный аргумент: $1" >&2; exit 2;; esac; done
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"; OUT="ci/run-$STAMP.json"; LOGDIR="ci/logs/$STAMP"; mkdir -p "$LOGDIR"
declare -A MATRIX=(
 [M0]="G0 G1 G2 G3 G4" [M1]="G0 G1 G2 G3 G4 G5 G6 G7"
 [M2]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10" [M3]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10"
 [M4]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10 G11" [M5]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10 G11"
 [M6]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G10 G11" [M7]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G9 G10 G11"
 [M8]="G0 G1 G2 G3 G4 G5 G6 G7 G8 G9 G10 G11 G12")
if [[ -n "$ONE" ]]; then LIST="$ONE"; else LIST="${MATRIX[${MS:-M0}]}"; fi
run(){ case "$1" in
 G0) make traceability ui-registry anti-stub i18n help-check && python3 tools/spec_conformance.py && git diff --quiet && git diff --cached --quiet;;
 G1) make bootstrap && (cd frontend && npm run build) && make migrate;;
 G2) make lint && python3 tools/thresholds_guard.py;;
 G3) make types;;
 G4) make arch;;
 G5) make test && python3 tools/coverage_gate.py;;
 G6) pytest tests/integration -k operations;;
 G7) make ui;;
 G8) make sec;;
 G9) make perf;;
 G10) make semantic;;
 G11) make mutation;;
 G12) python3 tools/dod_gate.py --require 36 && git log -1 --pretty=%H;;
 *) echo "нет такого гейта: $1" >&2; return 2;; esac; }
declare -a RESULTS=(); FAILED=0
for g in $LIST; do
  s=$(date +%s); log="$LOGDIR/$g.log"; st="GREEN"
  echo "=== $g START ==="
  if ! run "$g" >"$log" 2>&1; then st="RED"; FAILED=$((FAILED+1)); fi
  d=$(( $(date +%s) - s ))
  echo "=== $g $st (${d}s) ==="; [[ "$st" == "RED" ]] && tail -n 40 "$log"
  RESULTS+=("{\"gate\":\"$g\",\"status\":\"$st\",\"seconds\":$d,\"log\":\"$log\"}")
done
printf '{"ts":"%s","milestone":"%s","failed":%d,"gates":[%s]}\n' \
  "$STAMP" "${MS:-single}" "$FAILED" "$(IFS=,; echo "${RESULTS[*]}")" > "$OUT"
python3 -c "import json,sys;json.load(open('$OUT'))"
echo "отчёт: $OUT"
if [[ "$FAILED" -gt 0 ]]; then echo "ГЕЙТЫ КРАСНЫЕ: $FAILED. Веха НЕ закрыта."; exit 1; fi
echo "ВСЕ ГЕЙТЫ ЗЕЛЁНЫЕ"
```
---
---
# ЧАСТЬ C. ДОПОЛНЕНИЕ К ТЗ v1.1 — РУССКИЙ ЯЗЫК И СИСТЕМА ПОМОЩИ
> Приоритет: **равен основному ТЗ**. При конфликте — побеждает это дополнение.
> Новые решения: D-23…D-32. Новые области REQ: `LN` (локализация), `HP` (помощь).
> DoD-30 → **DoD-36**. Линтеры L0–L9 → **L0–L11**. Экранов 13 → **14** (Help Center).
## 25. Русский язык — язык продукта (REQ-LN-001…012)
### 25.1 Принцип разделения языков
| Слой | Язык | Правило |
|---|---|---|
| Интерфейс, справка, диагностика, отчёты, письма | **русский** | обязателен, приёмка только в `ru` |
| Идентификаторы кода, API, БД, ключи i18n, IR-типы, коды ошибок | английский | **не переводить никогда** |
| Доменные термины | RU + EN в скобках при первом появлении | «Класс (Class)», «Замыкание (Closure)» |
| Вторая локаль `en` | поддерживается архитектурно | не блокирует релиз, но не должна ломать сборку |
`ru` — локаль по умолчанию при первом запуске, без выбора пользователя. Определение по браузеру **не переопределяет** `ru`.
### 25.2 Архитектура i18n
```
frontend/src/i18n/
├─ index.ts                 # ICU MessageFormat, lazy-load по namespace
├─ ru/{common,shell,catalog,import,workbench,passport,extraction,mapping,
│      composition,validation,diff,ai,timeline,settings,help,errors,glossary,tour}.json
└─ en/…                     # та же структура, ключ в ключ
```
- Формат сообщений — **ICU MessageFormat**: плюрализация ru (`one/few/many/other`), выбор по числу/полу/статусу. Пример:
  `"extraction.preview.count": "{n, plural, one {# элемент} few {# элемента} many {# элементов} other {# элемента}}"`.
- Числа — `Intl.NumberFormat('ru-RU')` (неразрывный пробел-разделитель, запятая-десятичная).
- Даты — `Intl.DateTimeFormat('ru-RU', {dateStyle:'short', timeStyle:'short'})`, часовой пояс пользователя.
- Сортировка — `Intl.Collator('ru', {sensitivity:'base', numeric:true})`; **ё сортируется как е**.
- Загрузка: initial-бандл содержит только `common`+`shell`; остальные namespace — лениво.
### 25.3 Запрет хардкода (машинная проверка)
- ESLint `i18next/no-literal-string` (уровень error) для JSX и строк в `src/`.
- Новый детектор **AST-17**: любая кириллица в `frontend/src/**` вне файлов `i18n/ru/**` → красный G0.
- Backend: пользовательские сообщения **только** из `contracts/errors.yaml` → поле `message_ru`; детектор AST-18 ловит русские строки в Python вне каталога локалей.
- Ключи i18n: `screen.zone.element[.state]`, плоские, без конкатенации в рантайме (динамические ключи запрещены — иначе coverage не посчитать).
### 25.4 Горячие клавиши в русской раскладке (критично)
Привязка **по `event.code`** (`KeyF`, `KeyR`, `KeyS`, `Digit1`), а не по `event.key`. Иначе в раскладке ЙЦУКЕН `f`→`а` и半数 шорткатов умрёт.
Обязательные: `Ctrl+K` палитра, `F1` справка, `Esc` закрыть/снять выделение, `Ctrl+Z/Ctrl+Shift+Z` undo/redo, `Ctrl+S` снимок, `Ctrl+F` поиск, `Alt+←/→` история, `Space` предпросмотр операции.
Тест `e2e/a11y.spec.ts::cyrillic_hotkeys`: переключить раскладку на `ru-RU`, прогнать **все 20** шорткатов, каждый обязан сработать.
### 25.5 Поиск, понимающий русский
- Нормализация: NFKC → casefold → `ё→е`, `й→и` (для поиска, не для отображения), схлопывание пробелов/дефисов.
- PostgreSQL: `pg_trgm` + русский стеммер (`russian` config) для `preferred_label`, `description`, `alternative_labels`.
- Транслитерация латиница↔кириллица: запрос `transformer` находит «Трансформатор», и наоборот.
- Морфология: «трансформатор» → «Трансформаторы», «трансформатора».
- Тест: 30 пар запрос/ожидание, включая смешанные RU/EN и опечатки (trigram ≥0.3).
### 25.6 Единый глоссарий (обязателен, фиксируется в `contracts/glossary.json`)
| EN | RU (единственный допустимый перевод) |
|---|---|
| Entity / Element | **элемент** (не «сущность», не «объект») |
| Class | класс |
| Individual | экземпляр |
| Concept | концепт |
| Property | свойство |
| Relation | отношение |
| Axiom | аксиома |
| Constraint | ограничение |
| Shape | форма валидации |
| Mapping | соответствие |
| Closure | замыкание |
| Boundary Node | граничный узел |
| Extraction | извлечение |
| Composition | композиция |
| Revision | ревизия |
| Snapshot | снимок |
| Provenance | происхождение |
| Loss Report | отчёт о потерях |
| Lens | линза |
| Passport | паспорт |
| Workspace | рабочее пространство |
| Guarantee level | уровень сохранности |
Линт: термин из UI, отсутствующий в глоссарии, или запрещённый синоним → красный G0.
### 25.7 Длина строк и вёрстка
RU в среднем на **15–25 %** длиннее EN. Обязательны:
- тест переполнения: ни один элемент реестра не имеет `scrollWidth > clientWidth` при `ru`;
- visual-regression снимки **в ru** для 14 экранов × 2 режима;
- псевдолокаль `[!! … !!]` (+30 % длины) для поиска непрокрытых строк.
### 25.8 Гейт L10 (`make i18n`, входит в G0)
`coverage=1.0` (все ключи ru непустые) · `0 missing` · `0 orphan` · `0 hardcoded` · `0 overflow` · `cyrillic_hotkeys=20/20` · `glossary_violations=0`.

---
## 26. Система помощи: «сразу понятно, как работать» (REQ-HP-001…014)
### 26.1 Восемь слоёв помощи — все обязательны
| № | Слой | Что даёт | Триггер |
|---|---|---|---|
| 1 | **Тултип** | название, что произойдёт, шорткат, предупреждение о мутации | hover 400 мс / focus |
| 2 | **Контекстная справка** | статья о текущем экране/элементе справа, без ухода с экрана | `F1` или кнопка «?» |
| 3 | **Help Center** (14-й экран) | 9 разделов, поиск, примеры | `/help`, кнопка в шапке |
| 4 | **Интерактивный тур** | 8 шагов первого сквозного цикла | первый запуск / кнопка «Тур» |
| 5 | **Пустые состояния** | «Здесь пока пусто. Вот что сделать дальше» + одна целевая кнопка | 14 экранов |
| 6 | **Тренер операций** | preview объясняет по-русски: что будет, что потеряется, как отменить | любой preview |
| 7 | **Объяснитель ошибок** | статья на каждый код `UOEE-Exxxx` | клик по диагностике |
| 8 | **Палитра «Как сделать…»** | поиск по намерению, а не по названию функции | `Ctrl+K`, ввод «как извлечь часть» |
### 26.2 Контракт подсказки (`contracts/help-manifest.json`)
Каждый из **191** элементов реестра обязан иметь запись:
```json
{"help_id":"help.extraction.apply",
 "title_ru":"Применить извлечение",
 "what_ru":"Создаёт самостоятельный модуль из выбранных элементов и их обязательных зависимостей.",
 "how_ru":"Сначала нажмите «Предпросмотр», проверьте отчёт о потерях, затем применяйте.",
 "hotkey":"Space — предпросмотр",
 "effect_kind":"rev",
 "warning_ru":"Создаёт новую ревизию. Отменяется через Ctrl+Z или «Откат» в журнале операций.",
 "learn_more":"help.operations.extract",
 "example_id":"ex.extract_transformers"}
```
Правило: `effect_kind ∈ {rev, api с мутацией}` ⇒ `warning_ru` **обязателен**. Отсутствие — красный G0.
### 26.3 Help Center — 9 разделов (совпадают с `values` в реестре)
`quickstart` (7 шагов до первого результата) · `scenarios` (12 сценариев FDE из S2, каждый — пошагово с кнопками-ссылками) · `operations` (11 операций конвейера) · `glossary` (60 терминов RU↔EN) · `formats` (что поддерживается честно, с capability-таблицей) · `validation` (что означает каждый уровень и каждая ошибка) · `shortcuts` (все 20, с указанием раскладки) · `faq` (≥30 вопросов) · `limits` (известные ограничения, профили reasoner, downgrade G2→G1).
### 26.4 Тур (8 шагов)
Импорт файла → каталог → граф → паспорт → выделение (лассо) → извлечение с замыканием → валидация (4 бейджа) → экспорт.
Свойства: пропускаемый, возобновляемый, не блокирует работу, состояние в `localStorage` (разрешено — UI-настройка), кнопка «Показать на демо-данных» запускает безопасную песочницу.
### 26.5 Проверяемая справка — ключевое решение (D-29)
Примеры в статьях помечаются блоком ```` ```uoee-example id=ex.extract_transformers ```` и **исполняются как тесты**: `POST /help/examples/{id}/run` прогоняет пример в изолированной песочнице на вендоренных фикстурах и сверяет результат с ожидаемым.
Следствие: **справка физически не может устареть** — при изменении поведения пример падает и гейт G0 краснеет. Это перенос принципа «никаких мёртвых кнопок» на документацию.
### 26.6 Объяснитель ошибок
Каждый код из `contracts/errors.yaml` (≥60) обязан иметь статью:
`что случилось` / `почему это произошло` / `что делать (1–3 шага)` / `пример` / `связанные операции`.
Диагностика в UI показывает: код + `message_ru` + кнопка «Почему?» → эта статья. Гейт: `errors_coverage = 1.0`.
### 26.7 Тренер операций
Любой preview обязан содержать три RU-блока: **«Что произойдёт»**, **«Что будет потеряно»** (из LossReport, с ссылками на элементы), **«Как отменить»**. Кнопка «Применить» неактивна, пока блоки не отрендерены — это проверяется E2E.
### 26.8 Гейт L11 (`make help-check`, входит в G0)
`ui_help_coverage = 191/191` · `errors_coverage = 60/60` · `operations_coverage = 11/11` · `ir_types_coverage = 32/32` · `examples_executed = 100 %` · `tour_steps = 8` · `empty_states = 14/14` · `glossary_terms ≥ 60`.

---
## 27. Новые задачи (добавить в backlog §23, исполнять в указанной вехе)
| ID | Веха | Задача |
|---|---|---|
| T-123 | M0 | i18n-каркас: ICU, ru/en, lazy namespaces, `Intl`-хелперы |
| T-124 | M0 | `contracts/glossary.json` (60 терминов) + линт-правило |
| T-125 | M0 | `tools/i18n_check.py` + ESLint no-literal-string + AST-17/18 |
| T-126 | M0 | `contracts/help-manifest.json` + `tools/help_check.py` |
| T-127 | M0 | Help Center: маршрут, каркас, поиск, 9 разделов-заглушек с обязательным заполнением по вехам |
| T-128 | M1 | Хоткеи по `event.code`, карта 20 шорткатов, тест кириллической раскладки |
| T-129 | M1 | Тултипы для всех элементов M1 + warning для мутаций |
| T-130 | M1 | Пустые состояния 14 экранов (текст + целевое действие) |
| T-131 | M1 | RU-поиск: нормализация ё/й, транслит, pg_trgm + russian stemmer |
| T-132 | M2 | Статьи: форматы, capability, уровни валидации; объяснитель первых 30 кодов |
| T-133 | M2 | F1-панель контекстной справки + связка «диагностика → статья» |
| T-134 | M3 | Статьи по всем адаптерам, «честный род модели», примеры импорта |
| T-135 | M4 | Тренер операций: 3 RU-блока в каждом preview; статьи по 4 осям извлечения и G0–G3 |
| T-136 | M4 | Исполняемые примеры справки (`/help/examples/{id}/run`) + 10 примеров |
| T-137 | M5 | Статьи: сопоставление, 12 конфликтов, режимы композиции; примеры CIM+DTDL |
| T-138 | M6 | Статьи: 8 AI-функций, режимы, ledger, «почему ИИ не применил сам» |
| T-139 | M7 | Тур из 8 шагов на демо-данных; сценарии FDE 1–12 в справке |
| T-140 | M7 | Псевдолокализация, тест переполнения, visual-regression в ru |
| T-141 | M7 | Объяснитель всех ≥60 кодов ошибок; FAQ ≥30 |
| T-142 | M8 | Полный прогон L10/L11, DoD-36, RU-экспорт отчётов (HTML/MD/PDF) |
Правило прежнее: **каждая задача = код + тесты + справка + traceability + commit + push + зелёные гейты**.
## 28. DoD-36 (к прежним 30 добавляются)
31. `ru` — локаль по умолчанию, покрытие ключей 100 %, хардкода 0.
32. Все 20 горячих клавиш работают в русской раскладке (тест).
33. 191/191 элементов имеют тултип; у мутаций есть предупреждение.
34. Help Center: 9 разделов заполнены, ≥60 терминов глоссария, ≥30 FAQ.
35. 100 % кодов ошибок и 11 операций имеют статью «что делать».
36. Все примеры справки исполняются и проходят; тур из 8 шагов проходим end-to-end.
## 29. Дополнительные бюджеты
| Метрика | Бюджет |
|---|---|
| Открытие F1-панели | ≤150 мс |
| Поиск по справке p95 | ≤200 мс |
| i18n-бандл на namespace (gzip) | ≤60 КБ |
| Задержка тултипа | 400 мс (настраиваемо, отключаемо) |
| Переполнение текста в `ru` | 0 элементов |
## 30. Что загрузить агенту (порядок важен)
1. **ТЗ v1.0** (Часть B прошлого сообщения) — единственный источник истины.
2. **Это дополнение v1.1** — язык и справка, равный приоритет.
3. `contracts/ir.schema.json` — файл 1.
4. `contracts/ui-registry.json` — файл 2.
5. `Makefile` + `ci/gates.sh` — файлы 3 и 4.
6. `UOEE_registry.json` — для Traceability Gate (697/697).
7. `index.2.html` (INTEGRACT v9) — UX-референс **и** обязательный фикстур Test J.

`UOEE_master_spec.docx` **не загружать** (дефекты K-01…K-18).

Первая команда агента: `make bootstrap && make gates MS=M0`. Дальше — цикл §0.2 без остановок до DoD-36.

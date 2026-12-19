# ТЗ UI v9 — читаемость, светлые и неоновые темы

Версия: 9.0  
Дата: 2026-12-12  
Основание: `UI_RESEARCH_V9.md`, аудит v8, референс `atlas_20261123_170322_70a672_offline.html`  
Статус: реализовано, проверено `tools/ui-theme-audit.py`

## 1. Цель и границы

### 1.1 Цель

Повысить читаемость интерфейса на тёмном фоне, увеличить число тем, добавить
светлые и качественные неоновые темы, сохранить выбор темы и перенести его
между страницами. Не менять математическую модель, API моста и структуру данных.

### 1.2 Входит в объём

- `index.html` (stand), `atlas.html`, `integration-demo.html`,
  `universal-demo.html`, `u3ve-standalone.html` (сборка).
- Токенный слой `assets/themes.css`.
- Boot/переключатель `assets/theme-boot.js`, `assets/theme.js`.
- Типографика и контраст `assets/style.css`, `assets/atlas.css`.
- iframe-синхронизация через существующий мост `u3ve:setTheme`.
- Документация, аудит, упаковка.

### 1.3 Не входит

- Новые математические модели и сценарии.
- Изменение контракта `u3ve-embed.js` (кроме версии).
- Третьи-party JS, сборщики, фреймворки.
- Полный редизайн навигации/структуры страниц.

## 2. Термины

- **Тема** — именованный набор значений CSS custom properties.
- **Режим** — `dark` или `light`; влияет на `color-scheme`, неон и контраст.
- **Токен** — CSS custom property (`--bg`, `--cyan`, `--neon-halo`).
- **Stage** — область 3D/2D визуализации (`stage-canvas-wrap`, `stage-chart`).
- **Holo-caption** — светлая карточка описания поверх stage.
- **Неоновая трубка** — эффект: белый сердечник + цветной слой + ореол.

## 3. Набор тем

| id | Режим | Назначение | Фон | Акцент | Неон |
|---|---|---|---|---|---|
| `midnight` | dark | базовая тема v8, спокойная | `#071018` | cyan `#59e6ff` | да |
| `neon-cyan` | dark | холодный неон, «лаборатория» | `#020914` | `#59e6ff` | да |
| `neon-magenta` | dark | тёплый фиолетово-розовый неон | `#0b0412` | `#ff5ccf` | да |
| `neon-emerald` | dark | зелёный неон, «энергия» | `#02100b` | `#3dffa8` | да |
| `neon-solar` | dark | янтарный неон, «солнце» | `#0d0603` | `#ffb15c` | да |
| `graphite` | dark | нейтральная, без цветного шума | `#121417` | `#9fb6c6` | мягкий |
| `paper` | light | тёплая бумага, дневной режим | `#f6f1e7` | teal `#0e7490` | нет |
| `arctic` | light | холодный светлый, «полярный» | `#eef5fb` | blue `#0369a1` | нет |
| `sand` | light | тёплый песочный | `#f4ead9` | teal `#0f766e` | нет |
| `lilac` | light | светлый лавандовый | `#f2effb` | violet `#6d28d9` | нет |

Требования:

- ровно 10 тем в селекторе на всех страницах;
- названия переводятся на 29 локалей (минимум «Theme»/«Тема»);
- светлые темы не используют неоновый `text-shadow` на body text;
- светлые темы сохраняют тёмный stage, чтобы графики и подписи не теряли
  контраст; это осознанное решение, а не недоделка.

## 4. Контракт токенов

### 4.1 Поверхности

| Токен | Назначение |
|---|---|
| `--bg`, `--bg2` | фон приложения и второй слой |
| `--panel`, `--panel2`, `--panel3` | карточки, панели, вложенные блоки |
| `--panel-soft`, `--panel-solid` | полупрозрачная/плотная панель |
| `--field`, `--field-soft` | поля ввода, select, мягкий фон |
| `--button-bg`, `--button-bg-hover` | вторичные кнопки |
| `--stage-glow`, `--stage-deep` | фон stage |
| `--holo-glow`, `--holo-deep` | фон holo-stage |
| `--caption-a`, `--caption-b` | светлая карточка поверх stage |
| `--modal-bg`, `--scrim` | модальные окна и затемнение |
| `--toast-bg` | toast |

### 4.2 Текст и линии

| Токен | Назначение |
|---|---|
| `--ink` | основной текст |
| `--muted` | вторичный текст |
| `--dim` | метаданные, оси, подписи |
| `--faint` | самый слабый допустимый текст |
| `--line`, `--line2` | границы и акцентные границы |
| `--on-accent` | текст на акцентной заливке |
| `--stage-ink`, `--stage-dim` | текст внутри stage |

### 4.3 Акценты и неон

| Токен | Назначение |
|---|---|
| `--accent`, `--accent-rgb` | главный акцент темы |
| `--cyan`, `--amber`, `--green`, `--pink`, `--violet` | смысловые акценты |
| `--neon-core` | почти белый сердечник |
| `--neon-color` | цвет трубки |
| `--neon-halo` | цвет дальнего ореола |
| `--neon-text-shadow` | готовый стек для текста |
| `--neon-box-shadow` | свечение кнопок/карточек |

### 4.4 Обязательные ограничения

- Компонентные CSS не содержат «магических» hex для фона/текста, кроме
  декоративных SVG/canvas, где цвет задаётся данными.
- Для rgba-акцентов используется `rgba(var(--accent-rgb), α)`, а не
  захардкоженный cyan.
- В светлых темах `--stage-deep` и `--holo-deep` — тёмные; это не баг.
- `color-scheme` соответствует режиму.

## 5. Типографика

### 5.1 Шкала

| Токен | Значение | Применение |
|---|---:|---|
| `--fs-2xs` | 10 px | micro, иконки, счётчики |
| `--fs-xs` | 11 px | метки, бейджи, оси |
| `--fs-sm` | 12 px | вторичный UI, chips |
| `--fs-md` | 13 px | controls, таблицы |
| `--fs-base` | 15 px | body |
| `--fs-lg` | 17 px | подзаголовки |
| `--fs-xl` | 20 px | заголовки карточек |
| `--fs-2xl` | 26 px | секции |
| `--fs-3xl` | 34 px | крупные заголовки |

`--leading-tight:1.2`, `--leading-ui:1.45`, `--leading-body:1.6`.

### 5.2 Жёсткие правила

1. Ни один **функциональный** текст не меньше 10 px.
2. Основные метки и оси — 10.5–12 px.
3. Body text — 15 px, описания — 13–15 px с line-height ≥ 1.55.
4. Заголовки h1 — 34–52 px; на мобильных допускается clamp, но не ниже 28 px.
5. Кнопки — min-height 38 px, иконки-кнопки — 22×22 px.
6. Не использовать `text-transform: uppercase` для длинных описаний; только
   для коротких меток.
7. Не использовать чистый `#fff` на тёмном для body; только `--ink`.

### 5.3 Компонентные минимумы

| Компонент | Минимум |
|---|---:|
| `.eyebrow`, `.card-head`, `.stage-label` | 10.5 px |
| `.pill`, `.tag`, `.chip` | 10–12 px |
| `.ci-act`, `.cn-caret`, `.cf-caret` | 11–12 px |
| `.holo-axes`, `.hc-axes` | 10.5 px |
| `.sim-toggle` | 10 px |
| `.data-table th` | 11 px |
| `.tree-row` | 13 px |
| `.tree-class` | 10.5 px |

## 6. Неоновая тема: спецификация

### 6.1 Текст

```css
color: var(--neon-core);
text-shadow:
  0 0 .02em #fff,
  0 0 .07em #fff,
  0 0 .16em var(--neon-color),
  0 0 .36em var(--neon-color),
  0 0 .72em var(--neon-halo);
```

Для h1 допускается более широкий ореол; для мелких меток — укороченный стек
(`.03em / .10em / .26em`). Body text, таблицы и описания **не** получают
`text-shadow`.

### 6.2 Рамки и кнопки

- Внутренний светлый кант: `inset 0 0 0 1px rgba(255,255,255,.10)`.
- Цветной ореол: `0 0 22px rgba(var(--accent-rgb), .22)`.
- На light-темах `--neon-text-shadow: none`, `--neon-box-shadow` — мягкая тень.

### 6.3 Ограничения

- Неон не должен ухудшать читаемость: сердечник всегда почти белый.
- Не более двух уровней ореола на мелком тексте.
- `prefers-reduced-motion: reduce` отключает анимации свечения.
- На светлых темах эффект отключён полностью.

## 7. Переключение темы

### 7.1 Приоритет выбора

1. `?theme=<id>` или `#theme=<id>`.
2. `localStorage["u3ve.theme"]`.
3. `data-theme`, уже установленный boot-скриптом.
4. `prefers-color-scheme: light` → `paper`, иначе `midnight`.

### 7.2 Boot

`assets/theme-boot.js` в `<head>`:

- синхронно читает URL/localStorage/system;
- ставит `data-theme` и `data-theme-mode` до первой отрисовки;
- не создаёт FOUC.

### 7.3 Переключатель

- `<select id="theme-select" data-theme-select>` в topbar index/atlas/demo.
- `assets/theme.js` заполняет опции, слушает `change`, пишет localStorage,
  обновляет `theme-color` meta.
- Событие `u3ve:themechange` (detail: `{id, mode, tokens}`) для хостов.
- iframe получает `u3ve:setTheme` с `theme` id; `app.js` применяет полную тему.

### 7.4 Синхронизация

- `integration-demo` передаёт `theme` в URL iframe.
- `universal-demo` передаёт `U3VE.Theme.hostTokens(current)` в `CONFIG.theme`;
  при смене вызывает `ctrl.setTheme(...)`.
- Atlas открывает stand в том же origin, поэтому localStorage общий; для
  внешних ссылок допускается `?theme=`.

## 8. Компонентные требования

### 8.1 Topbar

- Высота auto, min-height 84 px; flex-wrap, чтобы селектор темы не ломал nav.
- Theme select: 11 px, min-height 38 px, стрелка нативная или кастомная.
- Логотип: `--neon-core` + неоновый стек в тёмных темах; в светлых — `--ink`.
- Все nav-кнопки: 11 px, min-height 38 px, focus-visible 3:1.

### 8.2 Rail / каталог

- Поиск 12 px, min-height 42 px.
- Элемент каталога 13 px; формула 11 px; счётчик 10 px.
- Активный элемент: фон `--selection`, левая граница `--accent`.

### 8.3 Workspace

- `--fs-md` для controls, `--fs-sm` для chips.
- Заголовок модели: clamp 34–52 px, неоновый/core в тёмных.
- Пилюли статуса: 11 px, border 1 px, без потери контраста.
- Кнопки действий: 11–12 px, min-height 38 px.

### 8.4 Stage

- Фон: `--stage-glow` → `--stage-deep`; в светлых темах тёмный.
- HUD и оси: 10.5 px, `--stage-dim`; контраст ≥ 4.5:1 на `--stage-deep`.
- Holo-caption: светлая карточка `--caption-a/b`, текст `--ink/--muted`.
- Кнопки режимов (Surface/Wire/Auto/Reset): 12 px, min-height 32 px.
- Пустое состояние: `--stage-ink`, не `--dim`.

### 8.5 Inspector

- Заголовки 10–11 px, значения 11–13 px.
- Слайдеры: track 4 px, thumb 13 px, focus ring.
- Цели симуляции: имя 12 px, значение 11 px, чекбокс 16 px.
- Бейджи `SURFACE`, `COMPUTED`, `LIVE`: 10 px, контраст ≥ 4.5:1.

### 8.6 Atlas

- Topbar min-height 84 px, nav 11 px, theme/locale 11 px.
- Дерево: 13 px, `tree-class` 10.5 px, `tree-count` 10 px.
- Detail h1: clamp 46–84 px, `--neon-core` + неон.
- Карточки метрик: label 10 px, value 30 px.
- Кнопки: 11 px, min-height 38 px; primary — `--on-accent`.
- Модальное окно stand: `--bg`, scrim `--scrim`; iframe тёмный.

### 8.7 Demos

- Integration: theme select в nav; light-темы используют затемнённые
  node-акценты; primary CTA — `--on-accent`.
- Universal: theme select в header; `CONFIG.theme` — host tokens; iframe
  синхронизируется; при смене темы host и stand совпадают.
- Standalone: themes.css и theme.js инлайнятся сборщиком; селектор работает
  без сети.

## 9. Доступность

- WCAG 2.2 AA: 4.5:1 обычный текст, 3:1 крупный и UI-границы.
- Focus-visible: 3 px ring, offset 2 px, цвет `--cyan`/`--accent`.
- Все интерактивные элементы доступны с клавиатуры; select имеет label.
- `aria-label` для иконок-кнопок; `aria-pressed` для toggle.
- `prefers-reduced-motion` отключает анимации.
- Никакой информации только цветом: активные состояния имеют рамку/фон/текст.
- Тема не влияет на семантику и порядок чтения.

## 10. Производительность

- Только CSS custom properties; нет JS-перерисовки при смене темы.
- Boot-скрипт < 2 KB; theme.js < 8 KB.
- 10 тем не добавляют запросов: один `themes.css`.
- Standalone растёт не более чем на ~30 KB (фактически темы + скрипты).
- Нет внешних зависимостей; Google Fonts остаются опциональными.

## 11. Приёмка

### 11.1 Функциональная

- [x] 10 тем доступны в селекторе на index, atlas, integration, universal,
      standalone.
- [x] Выбор сохраняется после reload.
- [x] `?theme=paper` применяется.
- [x] iframe получает тему; universal host и stand совпадают.
- [x] `theme-color` meta обновляется.
- [x] 29 локалей: label «Theme» переведён.

### 11.2 Визуальная

- [x] В тёмных темах h1/логотип имеют белый сердечник и цветной ореол.
- [x] В светлых темах неон отключён; stage остаётся тёмным.
- [x] В светлых темах нет светлого текста на светлом фоне.
- [x] Нет обрезанных stage-label и «вертикальных» заголовков.
- [x] Topbar не ломается на 1440 px.

### 11.3 Читаемость

- [x] Нет функционального текста < 10 px (аудит: tiny=0).
- [x] Body 15 px, описания ≥ 12.5 px.
- [x] Контраст: 0 fail в `ui-theme-audit.py`.
- [x] Остаточные warnings относятся к градиентным stage/caption-подсветкам и
      не являются дефектами (проверено вручную).

### 11.4 Регрессии

- [x] `node tools/lint.js` — PASSED.
- [x] `node tools/smoke.js` — PASSED.
- [x] `node tools/sim-check.js` — PASSED.
- [x] `node tools/universal-check.js` — PASSED.
- [x] `node tools/modular-check.js` — PASSED.
- [x] `node tools/ingest-check.js` — PASSED.
- [x] `python3 tools/e2e.py` — PASSED.
- [x] `python3 tools/ui-audit.py` — PASSED.
- [x] `python3 tools/ui-theme-audit.py` — PASSED.
- [x] `python3 tools/build-standalone.py` — OK.

## 12. Файлы

| Файл | Роль |
|---|---|
| `assets/themes.css` | 10 тем, семантические токены, неон |
| `assets/theme-boot.js` | тема до первой отрисовки |
| `assets/theme.js` | селектор, localStorage, URL, события |
| `assets/style.css` | типографика stand, контраст, stage |
| `assets/atlas.css` | типографика Atlas, light-поверхности |
| `index.html` | theme select, meta, boot, themes.css |
| `atlas.html` | theme select, meta, boot, themes.css |
| `integration-demo.html` | theme select, host tokens, light accents |
| `universal-demo.html` | theme select, CONFIG.theme, iframe sync |
| `tools/build-standalone.py` | инлайн themes.css |
| `tools/ui-theme-audit.py` | аудит 10 тем, кегль, контраст, скриншоты |
| `UI_RESEARCH_V9.md` | исследование и каркас |
| `TZ_UI_V9.md` | это ТЗ |
| `REPORT_UI_V9.md` | отчёт о реализации |

## 13. Риски и компромиссы

| Риск | Решение |
|---|---|
| Светлая тема + светлые графики = низкий контраст | stage намеренно тёмный в light-темах |
| Неон «размывает» заголовок | белый сердечник + короткий стек для мелкого текста |
| 10 тем увеличивают CSS | один файл, токены, без дублирования компонентов |
| iframe не получает тему | `theme` id в `u3ve:setTheme` + `CONFIG.theme` |
| FOUC при reload | синхронный `theme-boot.js` в `<head>` |
| Слишком мелкие подписи | жёсткий порог 10 px + автоматический аудит |
| Светлые акценты на светлом | затемнённые палитры `--cyan/--amber/--dim` |
| Тема ломает нативные контролы | `color-scheme` + явные `background/color` |

## 14. Критерий готовности

Релиз v9 считается готовым, если:

1. `tools/ui-theme-audit.py` завершается с `0 fail`.
2. Все функциональные проверки из 11.4 — PASSED.
3. Сборка `u3ve-model-stand-v9.zip` и `.tar.gz` содержит новые файлы и
   standalone с инлайн-темами.
4. На скриншотах 10 тем нет обрезанного текста, светлого текста на светлом и
   «плоского» неона без ореола.

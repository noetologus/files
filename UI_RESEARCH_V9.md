# UI Research v9 — читаемость, светлые темы и неоновая трубка

Дата: 2026-12-12  
Область: U3VE model stand, Atlas, integration demo, universal demo  
Связанный документ: `TZ_UI_V9.md`

## 1. Проблема

В v8 интерфейс был плотным и «терминальным»: большое число подписей жило в диапазоне
7–10 px, часть текста на тёмном фоне имела недостаточный контраст, а тема была одна.
Из-за этого:

- мелкие подписи (каталог, статусы, оси, бейджи) читались только на крупном мониторе;
- на светлом фоне нельзя было работать без инверсии;
- не было визуального языка для «неонового» режима, который пользователь прислал
  как референс;
- переключение темы не сохранялось и не переносилось между страницами.

Цель v9: сделать интерфейс читаемым при той же плотности, добавить 10 тем
(6 тёмных, включая 5 неоновых, и 4 светлых), сохранить выбор и дать неону
физически убедительный вид: почти белый сердечник, цветной спад и ореол вокруг
«трубки».

## 2. Что говорит исследование

### 2.1 Контраст: WCAG 2.2 — нормативная база

WCAG 2.2, критерии 1.4.3 и 1.4.11:

| Элемент | Минимум AA |
|---|---|
| Обычный текст | 4.5:1 |
| Крупный текст (≥ 24 px или ≥ 18.66 px bold) | 3:1 |
| Границы/состояния UI-компонентов, focus ring | 3:1 |

Для v9 принят более строгий практический порог: **4.5:1 для всего текста,
который несёт смысл**, включая 10–11 px метки. Для декоративных иконок и
крупных заголовков допускается 3:1, но фактические палитры проверены с запасом.

### 2.2 APCA: полезная вторая оценка, но не замена WCAG 2.2

APCA (Accessible Perceptual Contrast Algorithm) — кандидат для WCAG 3, но на
2026 год WCAG 2.2 остаётся нормативным. APCA полезен для тёмных тем, потому что
учитывает полярность (светлый текст на тёмном и тёмный на светлом считаются
по-разному) и размер/насыщенность шрифта. В v9 APCA использован как
эвристика: неоновые темы не должны полагаться только на свечение, у текста
всегда есть светлый сердечник с высоким контрастом.

### 2.3 Тёмная тема: не «белым по чёрному»

Практические выводы из исследований dark-mode typography:

- чистый белый на чистом чёрном даёт ореол и утомляет; лучше почти белый
  (`#eef7fb`, `#f2fbff`) на глубоком, но не абсолютно чёрном фоне;
- светлый текст на тёмном фоне субъективно «худеет»; для body text нужен
  вес 450–500, а не 300–400;
- для тёмной темы body text лучше 16–18 px, line-height 1.5–1.7;
- мелкие серые подписи — первое, что теряется; их контраст нельзя оставлять
  «на глаз».

В v9: body 15 px (плотный dashboard), но все функциональные подписи ≥ 10 px,
основные метки 11–12 px, значения 13–15 px, заголовки 24–52 px. Для тёмных тем
используется почти белый, а не `#fff`.

### 2.4 Плотный dashboard: типографическая шкала

Для data-dense UI практический минимум — 12 px для того, что читают, 10–11 px
только для метаданных/бейджей. Шкала v9:

| Роль | Размер | Вес | Пример |
|---|---:|---:|---|
| Micro / icon | 10–11 px | 400–500 | счётчики, оси, бейджи |
| Label | 11–12 px | 500 | заголовки карточек, фильтры |
| Body / control | 13–15 px | 400–500 | параметры, таблицы, описания |
| Value | 13–21 px | 400–600 | показатели, числа |
| Section | 17–26 px | 400–500 | заголовки секций |
| Display | 34–52 px | 400 | h1 модели/узла |

Межстрочный интервал: 1.45 для UI, 1.6 для описаний, 1.15–1.2 для заголовков.

### 2.5 Физика неона и CSS

Реальная неоновая трубка: яркий почти белый сердечник, цветное свечение газа
внутри стекла и мягкий ореол на окружающей поверхности. В CSS это не один
`text-shadow`, а стек слоёв с нулевым смещением и возрастающим blur:

```css
color: #f4feff; /* сердечник */
text-shadow:
  0 0 .04em #fff,              /* смягчение кромки */
  0 0 .10em #fff,              /* белый bloom */
  0 0 .20em var(--neon),       /* цвет у трубки */
  0 0 .45em var(--neon),       /* основной ореол */
  0 0 .90em var(--neon-halo),  /* рассеянный свет */
  0 0 1.40em var(--neon-halo); /* дальний halo */
```

Ключевые правила:

- эффект работает только на тёмном фоне; на светлом `text-shadow` превращается
  в грязную тень, поэтому в light-темах он отключён;
- blur растёт примерно вдвое, иначе получается жёсткий контур, а не свечение;
- свечение не должно применяться к body text — только к заголовкам, бренду,
  активным вкладкам и коротким меткам;
- для рамок/карточек используется не только `text-shadow`, но и
  `box-shadow`: внутренний светлый кант + цветной ореол;
- обязателен `prefers-reduced-motion`; мигание не используется как декор.

### 2.6 Архитектура тем

Рабочая схема: `data-theme` на `<html>` + семантические CSS custom properties.
Плюсы: переключение одного атрибута перекрашивает всё, нет перерисовки
компонентов, легко добавить тему. Дополнительно:

- `color-scheme` переключает нативные контролы, скроллбары и autofill;
- `localStorage["u3ve.theme"]` хранит выбор пользователя;
- `prefers-color-scheme` даёт стартовую тему, если выбора ещё нет;
- синхронный boot-скрипт в `<head>` ставит `data-theme` до первой отрисовки,
  чтобы не было вспышки чужой темы;
- `?theme=` и `#theme=` позволяют дать ссылку на конкретную тему.

## 3. Каркас решения

1. **Токенный слой.** Все поверхности, текст, границы, тени и неоновые
   параметры вынесены в `assets/themes.css`; компонентные стили не знают
   конкретных hex-цветов.
2. **10 тем.** `midnight`, `neon-cyan`, `neon-magenta`, `neon-emerald`,
   `neon-solar`, `graphite`, `paper`, `arctic`, `sand`, `lilac`.
3. **Семантика поверхностей.** `--bg`, `--panel`, `--panel-soft`,
   `--panel-solid`, `--field`, `--field-soft`, `--button-bg`, `--stage-*`,
   `--caption-*`, `--modal-*`, `--scrim`, `--toast-bg`.
4. **Типографическая шкала.** `--fs-2xs` … `--fs-3xl`; body 15 px; ничего
   функционального ниже 10 px.
5. **Неоновый слой.** `--neon-core`, `--neon-color`, `--neon-halo`,
   `--neon-text-shadow`, `--neon-box-shadow`; только тёмные темы.
6. **Светлый инструментальный viewport.** В светлых темах UI светлый, а
   сцена/графики остаются тёмными: канвас и подписи графиков не теряют
   контраст, а интерфейс остаётся светлым.
7. **Переключатель.** Селектор темы в topbar/Atlas/demo, сохранение,
   URL-параметр, синхронизация с iframe через `u3ve:setTheme`.
8. **Проверки.** Playwright-аудит всех тем, контрастный сканер, проверка
   минимального кегля, скриншоты, lint/E2E/UI audit.

## 4. Инструменты, которые использованы

- **Playwright + Chromium** — реальные скриншоты 10 тем на 1440×1000, проверка
  переключения и сохранения темы, обход iframe.
- **Computed styles** — измерение фактического `font-size`, `color`,
  `background`, `background-image` после каскада.
- **Собственный contrast scanner** (`tools/ui-theme-audit.py`) — WCAG-ratio с
  композитингом alpha и градиентов; отдельная обработка stage/caption.
- **CSS custom properties + `data-theme`** — переключение без JS-перерисовки.
- **`prefers-color-scheme` / `color-scheme`** — системная тема и нативные
  контролы.
- **`prefers-reduced-motion`** — отключение анимаций свечения.
- **Lint / E2E / UI audit / sim / ingest / universal gates** — регрессии
  функциональности.
- **Ручная визуальная проверка** — светлые и неоновые скриншоты, Atlas,
  integration/universal demo.

## 5. Ссылки

- WCAG 2.2 contrast: <https://web-accessibility-checker.com/en/blog/color-contrast-checker-wcag-guide>
- WCAG contrast/UI rules: <https://www.brivtools.com/blog/wcag-color-contrast-accessibility-guide>
- APCA vs WCAG 3 draft: <https://colourwise.app/accessibility/apca-and-wcag-3-draft>
- APCA practical guide: <https://lucky.graphics/learn/apca-vs-wcag-contrast-ratio-guide-2026>
- Dark-mode typography: <https://fontpreview.online/best-fonts-for-dark-mode-websites>
- Dark-mode UX framework: <https://timgraf.com/ux-design/designing-dark-mode-that-actually-works-a-comprehensive-ux-ui-framework-for-dark-themes-that-are-usable-accessible-and-visually-compelling>
- Accessible typography / 16px floor: <https://www.typographymaster.com/guide/typography-accessibility>
- Dashboard type scale: <https://artofstyleframe.com/blog/typography-in-dashboards-data-dense-ui>
- Neon CSS layering: <https://nutilz.com/neon-text-generator>
- Neon text recipe: <https://markodenic.com/snippets/css/neon-text>
- Neon physics/notes: <https://purecss.com/examples/neon-text>
- Glow stacks: <https://empire-ui.com/blog/neon-glow-css>
- Theme switcher with CSS variables: <https://blog.openreplay.com/theme-switcher-css-variables>
- Light/dark accessibility pattern: <https://mgifford.github.io/ACCESSIBILITY.md/examples/LIGHT_DARK_MODE_ACCESSIBILITY_BEST_PRACTICES.html>

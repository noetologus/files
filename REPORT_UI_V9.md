# REPORT UI v9 — реализация

Дата: 2026-12-12  
ТЗ: `TZ_UI_V9.md`  
Исследование: `UI_RESEARCH_V9.md`

## 1. Что сделано

- Добавлен токенный слой `assets/themes.css` с 10 темами:
  `midnight`, `neon-cyan`, `neon-magenta`, `neon-emerald`, `neon-solar`,
  `graphite`, `paper`, `arctic`, `sand`, `lilac`.
- Добавлен `assets/theme-boot.js`: тема ставится до первой отрисовки.
- Добавлен `assets/theme.js`: селектор, `localStorage`, `?theme=`/`#theme=`,
  `u3ve:theme`, `theme-color`, host tokens.
- Переключатель темы добавлен в `index.html`, `atlas.html`,
  `integration-demo.html`, `universal-demo.html`; standalone собирается с
  инлайн-темами.
- `assets/style.css` и `assets/atlas.css` переведены на семантические токены;
  убраны жёсткие rgba-акценты в пользу `rgba(var(--accent-rgb), …)`.
- Введена типографическая шкала и жёсткий минимум 10 px для функционального
  текста; body 15 px, основные метки 10.5–12 px.
- Неон: белый сердечник + 5–6 слоёв `text-shadow`; для светлых тем отключён.
- Светлые темы сохраняют тёмный stage/caption-контраст: интерфейс светлый,
  графики читаемые.
- Исправлены светлые акценты: `--cyan/--amber/--dim`, node accents,
  holo-readout, active chips, Atlas action eyebrow.
- Убрано обрезание `stage-label`; topbar/Atlas nav переносятся, а не ломаются.
- Исправлен мобильный layout: на 390/768 px нет горизонтального скролла,
  `studio-grid`/`inspector` складываются в одну колонку, карточки не обрезаются.
- Добавлен `tools/ui-theme-audit.py`; он включён в `tools/gates.sh`.
- Обновлены версии до 9.0, README, AGENTS, упаковка, E2E.

## 2. Темы

| id | mode | характер |
|---|---|---|
| midnight | dark | базовый глубокий cyan |
| neon-cyan | dark | холодный неон |
| neon-magenta | dark | фиолетово-розовый неон |
| neon-emerald | dark | зелёный неон |
| neon-solar | dark | янтарный неон |
| graphite | dark | нейтральный графит |
| paper | light | тёплая бумага |
| arctic | light | холодный светлый |
| sand | light | песочный |
| lilac | light | лавандовый |

## 3. Результаты проверки

`python3 tools/ui-theme-audit.py`:

```
midnight       mode=dark  body=15px options=10 tiny=0 contrast_warn=0
neon-cyan      mode=dark  body=15px options=10 tiny=0 contrast_warn=0
neon-magenta   mode=dark  body=15px options=10 tiny=0 contrast_warn=0
neon-emerald   mode=dark  body=15px options=10 tiny=0 contrast_warn=0
neon-solar     mode=dark  body=15px options=10 tiny=0 contrast_warn=0
graphite       mode=dark  body=15px options=10 tiny=0 contrast_warn=0
paper          mode=light body=15px options=10 tiny=0 contrast_warn=0
arctic         mode=light body=15px options=10 tiny=0 contrast_warn=0
sand           mode=light body=15px options=10 tiny=0 contrast_warn=0
lilac          mode=light body=15px options=10 tiny=0 contrast_warn=0
atlas-paper    mode=light options=10 tiny=0 contrast_warn=0
integration-demo.html theme=paper        options=10 tiny=0
universal-demo.html  theme=neon-magenta options=10 tiny=0

UI THEME AUDIT PASSED · 10 themes, persistence, URL selection, Atlas, type floor
```

Остальные проверки:

| Проверка | Результат |
|---|---|
| `node tools/lint.js` | PASSED |
| `node tools/smoke.js` | 44/0/0 |
| `node tools/sim-check.js` | 6 sim models |
| `node tools/universal-check.js` | 15 checks |
| `node tools/modular-check.js` | PASSED |
| `node tools/ingest-check.js` | 14 formats |
| `python3 tools/e2e.py` | PASSED (v9 themes, 29 locales, Atlas, bridge, universal) |
| `python3 tools/ui-audit.py` | 66 controls, 0 page errors |
| `python3 tools/ui-theme-audit.py` | 0 fail, 0 warning |

## 4. Скриншоты

Сохранены в `/tmp/u3ve-shots/`:

- `index-paper-final.png` — светлая бумага + тёмный stage;
- `index-neon-cyan-final.png` — неоновый cyan;
- `index-neon-magenta-final.png` — неоновый magenta;
- `atlas-paper-final.png`, `atlas-neon-cyan-final.png`;
- `integration-demo-paper-final.png`, `integration-demo-neon-cyan-final.png`;
- `universal-demo-paper-final.png`, `universal-demo-neon-magenta-final.png`;
  финальные проверки после правок — `index-paper-final2.png`, `integration-paper-final2.png`,
  `atlas-lilac-final2.png`, `index-paper-390-fixed4.png`.

`tools/ui-theme-audit.py` также пишет `ui-audit-v9/<theme>.png` и
`ui-audit-v9/atlas-paper.png`.

## 5. Решения и компромиссы

- **Светлая тема + тёмный stage.** Это осознанный контрастный приём: canvas-
  подписи и сетка остаются светлыми на тёмном, а не исчезают на белом.
- **Неон только в тёмных темах.** На светлом фоне свечение читается как грязь,
  поэтому `--neon-text-shadow: none`.
- **10 px — нижняя граница.** Иконки-кнопки могут быть 11–12 px, но
  функциональные текстовые метки ниже 10 px запрещены и проверяются аудитом.
- **Темы — имена собственные.** `Neon Cyan`, `Paper` и т. д. оставлены как
  названия продуктов; переводится метка `Theme`/`Тема`.
- **Один CSS-файл.** 10 тем не добавляют сетевых запросов и не требуют JS-
  перерисовки.

## 6. Сборка

```bash
python3 tools/build-standalone.py
./tools/package.sh
```

Ожидаемые артефакты: `u3ve-model-stand-v9.zip` и
`u3ve-model-stand-v9.tar.gz`.

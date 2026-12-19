# ТЗ на исправление и улучшение U3VE v26

Основание: `AUDIT_V26` (`audits/04_AUDIT_REPORT_V26.md`).
Приоритет: сначала P1, затем P2, затем P3. Каждый пункт закрывается кодом,
тестом и проверкой в поставке.

## R1. Fail-closed origin для всех каналов (P1)

### R1.1. Bridge

- `_origin()` возвращает только concrete origin (`scheme://host[:port]`).
- `"*"`, `"null"`, пустая строка и относительный URL → `null`.
- `_onMessage` принимает сообщение только при:
  `e.source === target`, `origin !== null`, `e.origin === origin`.
- `_post` не вызывает `postMessage`, если origin не вычислен.
- `targetOrigin` хоста нормализуется; `"*"` не допускается.

**Приёмка:** зонд с чужим origin не меняет состояние; `_origin()` без src и
location равен `null`; исходящий `targetOrigin` равен origin iframe.

### R1.2. Stand

- `State.origin` не инициализируется как `"*"`.
- Допустимый origin: `route.origin` → `U3VE_CONFIG.origin` → `location.origin`.
- Listener работает только для встроенного окна:
  `parent !== self`, `e.source === parent`, `e.origin === expected`.
- `postToHost` не отправляет без конкретного origin.

**Приёмка:** в standalone сообщение от произвольного окна не меняет локаль;
в embed same-origin канал работает; в cross-origin нужен явный `origin=`.

### R1.3. Atlas

- Listener требует `e.origin === location.origin` и
  `e.source === frame.contentWindow`.
- Пустой origin не проходит.

**Приёмка:** iframe→atlas `u3ve:ready` работает; сообщение с пустым/чужим
origin игнорируется.

## R2. Свежесть embed и запрет устаревших копий (P2)

- `tools/build-embed.py --check` — блокирующий `py_gate`, не `note_gate`.
- `u3ve-embed.js` пересобран из текущих `u3ve-bridge.js`, data, universal.
- `s2m_atlas/build/` удалён из git; добавлен в `.gitignore`.
- `tools/package.py` не должен включать вторую копию пакета.

**Приёмка:**

```bash
python3 tools/build-embed.py --check   # [OK]
python3 tools/package.py --check       # PASSED
find s2m_atlas/build -type f           # пусто / каталога нет
```

## R3. Контракт handoff JS ↔ Python (P2)

- Единый union `ACTIONS`:
  `send-bank`, `send-bank-node`, `send-bank-back`, `open-in-stand`,
  `export-file`, `import-file`, `export-url`, `import-url`, `copy-bank`,
  `send-to-solver`, `return-to-mathesis`, `import-task`, `export-mir`,
  `import-mir`, `export-evidence`, `import-evidence`, `journal`, `send-task`.
- Единый `PAGES`: `mathesis`, `synthesis`, `nexus`, `atlas`, `index`,
  `solver`, `pipeline`.
- Единый `TIERS`: `A`, `B`, `C`.
- `seal` и `validate` отклоняют неизвестные page/action/tier.
- `H-13` — только identity mismatch; `H-15` — legacy migration.

**Приёмка:**

```bash
node tests/run.js
python3 -m pytest -q tests/unit
```

Новые тесты: `unknown page/action/tier`, `missing origin`, `H-15`.

## R4. Сигнал security-check (P2)

- `SEC-ORIGIN` — `FAIL`, а не `WARN`.
- Анализ `innerHTML` — по всему statement, а не по одной строке.
- Число ложных предупреждений должно уменьшиться, а реальные — остаться.

**Приёмка:** `node tools/security-check.js` завершается 0, `SEC-ORIGIN` в
выводе отсутствует, предупреждений не больше 30 (было 58).

## R5. Регрессия и поставка (P2)

- Пересобрать 5 standalone-страниц, `dist`, `dist.zip`.
- Пересобрать `u3ve-model-stand-v25.zip` и `u3ve-solver-plus-v25.zip`.
- Полный `bash tools/gates.sh` — 11/11 browser, 0 failed.
- Проверить архивы: `testzip`, число файлов, наличие `s2m_atlas`,
  `registry.json`, `requirements.json`, `version.json`.
- Скачать архив по публичной ссылке и сверить SHA-256.

**Приёмка:** `ALL GATES PASSED`; checksums совпадают; в архиве нет
`s2m_atlas/build/`.

## R6. Документация (P3)

- `AUDIT_V26` с доказательствами и честной неготовностью.
- `REMEDIATION_TZ_V26` (этот файл).
- `REMEDIATION_REPORT_V26` с фактическими результатами.
- `AGENTS.md`: инвариант «нет wildcard origin» и «embed freshness — гейт».

## Порядок и запреты

1. Не менять математические результаты ради зелёных тестов.
2. Не понижать уровень `SEC-ORIGIN` обратно в WARN.
3. Не возвращать `s2m_atlas/build` в поставку.
4. Не считать «гейт зелёный» доказательством, если проверка не исполняет
   поведение.

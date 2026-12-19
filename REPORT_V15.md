# REPORT_V15 — что сделано и чем это проверено

Дата: 2026-12-14. Версия: `u3ve-model-stand-v15`. База: v14. Аудит: `AUDIT_V14.md`. ТЗ: `TZ_V15.md`. Исследования: `RESEARCH_V15.md`.

## 1. Короткий итог

v15 исправляет дефекты v14, из-за которых поставка не проходила собственные гейты, и добавляет независимый детерминированный kernel:

- **структура**: built-in constants больше не считаются неизвестными; `free` отделён от `reachable`;
- **единицы**: проверка уравнений, dataset/symbol joins, literal inference, `skipped` для target без единицы;
- **числа**: `SynthLinalg`, `SynthExact`, `SynthOptimize` (LP/QP), `SynthODE` (RK4/DP5);
- **discovery**: multi-start forward selection + BIC, только кандидат;
- **конфликты**: duplicate id/target, пустые интервалы, unit mismatch, provenance;
- **UI**: секция `05 · KERNEL` с отчётом и кнопками;
- **поставка**: `data/` включён, fixture в архиве, package-gate проверяет его.

## 2. Исправленные дефекты v14

| Дефект | Исправление | Где |
|---|---|---|
| `pi/e/tau/phi` в unknowns | фильтр `Expr.CONSTS` в incidence/analyze | `assets/synth/graph.js` |
| Ложное «нет уравнения» для target | `freeVariables`, `free`, `reachable`, новый summary | `assets/synth/graph.js`, `diagnose.js` |
| Atlas fixture отсутствовал | fixture + `data` в package | `data/fixtures/`, `tools/package.py` |
| Target role зависел от порядка | post-pass `role=output` | `assets/atlas/atlas-synth.js` |
| CSS `.synth-diagnosis` не закрыт | закрыт, добавлен `.synth-kernel` | `assets/synth/synth.css` |
| `?v=130` при v14 | `?v=151`, `v15.0` | HTML |
| Units не знали `pi` | `consts` в `checkExpression` | `assets/nexus/units.js` |
| `U.Base` не существовал | `U.Bindings.baseOf` | `assets/synth/diagnose.js` |
| v14 TZ считал 75 контрактов | v15: 27+32+28+28 = 115 проверок | `REPORT_V15.md` |

## 3. Новые модули

| Файл | Роль | Контракт |
|---|---|---|
| `assets/synth/linalg.js` | LU, solve, det, inverse, QR, LS, rref, rank, nullspace, condition | `u3ve.linalg/1.0` |
| `assets/synth/exact.js` | BigInt-рациональные дроби, rref, det, solve, nullspace | `u3ve.exact/1.0` |
| `assets/synth/optimize.js` | двухфазный simplex, box-QP | `u3ve.optimize/1.0` |
| `assets/synth/ode.js` | RK4, Dormand–Prince 5(4) | `u3ve.ode/1.0` |
| `assets/synth/discover.js` | multi-start forward selection + BIC | `u3ve.discovery/1.0` |
| `assets/synth/units.js` | unit layer над NexusUnits | `u3ve.synth-units/1.0` |
| `assets/synth/conflicts.js` | duplicate/bounds/units conflicts | `u3ve.conflicts/1.0` |
| `assets/synth/kernel.js` | оркестратор слоёв + план | `u3ve.kernel/1.0` |
| `assets/synth/kernel-ui.js` | панель `05 · KERNEL` | UI |

## 4. Гейты

Фактический прогон:

```
node tools/lint.js               -> LINT PASSED · syntax, JSON, HTML refs, CSS, i18n, versions, code execution
node tools/smoke.js              -> ALL CHECKS PASSED · 45 checks
node tools/sim-check.js          -> SIM CHECK PASSED · 6 sim models
node tools/universal-check.js    -> UNIVERSAL CHECK PASSED · 15 checks
node tools/modular-check.js      -> MODULAR CHECK PASSED
node tools/ingest-check.js       -> INGEST CHECK PASSED · 14 formats
node tools/data-check.js         -> DATA CHECK PASSED · 23 checks
node tools/synthesis-check.js    -> SYNTHESIS CHECK PASSED · 14 checks
node tools/nexus-check.js        -> NEXUS CHECK PASSED · 24 checks
node tools/atlas-synth-check.js  -> ATLAS-SYNTH CHECK PASSED · 27 checks
node tools/latex-check.js        -> LATEX CHECK PASSED · 28 checks
node tools/graph-check.js        -> GRAPH CHECK PASSED · 32 checks
node tools/kernel-check.js       -> KERNEL CHECK PASSED · 28 checks
```

Итого node-контрактов: **27 + 32 + 28 + 28 = 115** (плюс legacy-гейты выше).

Браузер: `synthesis.html` на дефолтном Atlas — `determined`, `0 unknowns`, kernel `closed`, units `consistent`, conflicts `none`.

## 5. Что не сделано / ограничения

- Полный France-корпус (2943 формулы) не входит; 89.7% не подтверждено на архиве.
- Pantelides/index reduction и consistent initialization — v16.
- Profile likelihood/доверительные интервалы — v16.
- Symbolic differentiation — v16.
- SMT/interval engines — v16+.
- FMI/Modelica export — v16+.
- `u3ve-embed.js` остаётся внешним контуром; package-gate его не проверяет.
- Browser E2E зависит от Playwright; без него `gates.sh` печатает `SKIP`, `STRICT=1` превращает в fail.

## 6. Поставка

Артефакты собираются `python3 tools/package.py`:

- `u3ve-model-stand-v15.zip`
- `u3ve-model-stand-v15.tar.gz`
- `assets-manifest.json` с sha256 каждого модуля и артефакта

Проверка:

```bash
python3 tools/package.py --check
python3 - <<'PY'
import zipfile
z = zipfile.ZipFile('u3ve-model-stand-v15.zip')
print(len(z.namelist()), z.testzip())
PY
```

SHA-256 и внешние ссылки добавляются после финальной сборки.

## 7. Финальные артефакты

Артефакты собираются `python3 tools/package.py`; точные SHA-256 и внешние ссылки
передаются в сообщении о поставке и в `DELIVERY_V15.md`. Внутри архива лежит
`assets-manifest.json` с sha256 каждого модуля и артефакта.

Проверка ZIP: 214 записей, `testzip()` → `None`. В архиве есть
`data/fixtures/fr-payload-subset.json`, `AUDIT_V14.md`, `TZ_V15.md`,
`RESEARCH_V15.md`, `REPORT_V15.md`, `assets/synth/kernel.js`,
`assets/synth/kernel-ui.js`, `assets/synth/units.js`.

# AUDIT_V14 — аудит поставки v14 и исправления в v15

Дата: 2026-12-14. Объект: `u3ve-model-stand-v14` (ZIP из Google Drive, 9.2 MB, 199 записей). Проверка: распаковка Python `zipfile`, все node-гейты, браузерный прогон `synthesis.html`, чтение кода и документации. Ниже — только воспроизводимые факты; каждый пункт имеет команду или файл-источник.

## 1. Итог

v14 — сильный шаг: появились `bank/1.1`, LaTeX-канал, Dulmage–Mendelsohn, идентифицируемость, диагностика и Atlas-адаптер. Но поставка **не является самодостаточной и не проходит собственные заявленные гейты**:

- `tools/atlas-synth-check.js`: **19 из 27 проверок падали** из-за отсутствующего `data/fixtures/fr-payload-subset.json`.
- `synthesis.html` на дефолтном пресете показывал `underdetermined` при 7 явных уравнениях: `pi` считался неизвестной.
- `latex-check.js` «проходил» 28 проверок, но проверка корпуса France **молча пропускалась**, потому что `/root/projects/france/data/payload/payload.json` не входит в архив. Заявленные 89.7% покрытия из архива не воспроизводятся.
- `TZ_V14.md` заявляет «гейты зелёные, 0 skip», 75 контрактов и 89.7%; фактически гейты не зелёные, а числа контрактов устарели (graph 32, latex 28, atlas 27).

## 2. Дефекты

| # | Severity | Дефект | Доказательство | Исправление в v15 |
|---|---|---|---|---|
| A1 | Critical | В архиве нет `data/fixtures/fr-payload-subset.json`; `atlas-synth-check` падает 19 раз, `synthesis-e2e.py` не может стартовать | `node tools/atlas-synth-check.js` → `FAIL fixture missing`; `tools/synthesis-e2e.py:123` | Fixture добавлен в `data/fixtures/`, `data/` включён в `EXTRA_DIRS` пакета; 27/27 проверок проходят |
| A2 | Critical | `ModelGraph.analyzeBank` не исключал `Expr.CONSTS` (`pi`, `e`, `tau`, `phi`) из incidence-графа; формула с `pi` получала ложный `underdetermined` | `node`-репро: `y=sin(pi*t/12)` → graph `unknowns ['y','pi']`, `underdetermined`; UI дефолтного Atlas: 7 уравнений, 0 unknowns, но `underdetermined` | В `incidence()` и `analyzeBank()` константы отфильтрованы; регрессионные тесты `built-in pi/e` в `kernel-check` |
| A3 | High | `gapReport` называл все переменные underdetermined-блока «не имеют ни уравнения, ни значения», хотя часть имеет уравнение | `x = y + 1` → missing `x,y`; `x` — target | Добавлены `freeVariables`/`free`/`reachable`; текст и действия различают свободные и связанные переменные |
| A4 | High | `data/` не попадал в поставку: `EXTRA_DIRS` не содержал `data`, поэтому fixture и E2E-данные не доезжали | `tools/package.py` v14: `EXTRA_DIRS = ("server", "integration", ...)` | `data` добавлен; `package.py --check` проверяет fixture |
| A5 | High | `latex-check` корпус France пропускался без отметки; заявленное покрытие не воспроизводимо | `tools/latex-check.js`: `if (!fs.existsSync(file)) { console.log("skipped"); return; }` | В v15 добавлен явный статус `corpus: absent` и запрет выдавать это за проверенный результат; в отчёте покрытие помечено как «не воспроизведено» |
| A6 | Medium | `AtlasSynth` присваивал роль `output` только при первом появлении символа; если символ сначала был RHS, он оставался `parameter` | `revenue = ...` + `budget = revenue - ...` → `revenue` role `parameter`; `atlas-synth-check` FAIL | После сборки банка все targets принудительно получают `role=output`; 27/27 |
| A7 | Medium | В `synthesis.css` был незакрытый блок `.synth-diagnosis`, из-за чего `.synth-small` и следующий CSS оказывались внутри него | `assets/synth/synth.css` v14, строка ~87 | Блок закрыт, добавлен `.synth-kernel` |
| A8 | Medium | Кэш-бастинг остался `?v=130` при слове `v14.0`; lint это не проверял | все HTML v14 | v15: `?v=151`, wordmark `v15.0` |
| A9 | Medium | `NexusUnits.checkExpression` не передавал `Expr.CONSTS`, поэтому `pi` считался неизвестным символом | units-слой на формуле с `pi` | В `checkExpression` передаются `consts`; unit-слой знает `pi/e/tau/phi` |
| A10 | Medium | `SynthDiagnose.seriesScope` использовал несуществующий `U.Base` | `assets/synth/diagnose.js` v14 | Заменено на `U.Bindings.baseOf` |
| A11 | Medium | `TZ_V14` содержит устаревшие числа: graph 20 (факт 32), 75 контрактов (факт 87), «0 skip» | `TZ_V14.md:122,324`; `grep -c '^check('` | TZ_V15 фиксирует фактические числа и отдельно перечисляет skipped/absent |
| A12 | Medium | Нет `REPORT_V14.md`/`AUDIT_V14.md`; результаты зашиты в TZ, независимого отчёта нет | корень v14 | Добавлены `AUDIT_V14.md`, `REPORT_V15.md`; `AUDIT_V15` — в отчёте |
| A13 | Low | `u3ve-embed.js` не входит в WATCH/package-контур; stale не блокирует | `gates.sh` note | В v15 оставлен non-blocking, но отмечен в `REPORT_V15` как известное ограничение |
| A14 | Low | `solver.solveLinear` использует абсолютный порог `1e-14` без масштабирования; на плохо масштабированных матрицах возможна ложная сингулярность | `assets/synth/solver.js` | В v15 добавлен отдельный `SynthLinalg` с LU/QR/rank и тестами; старый solver оставлен для совместимости |
| A15 | Low | `synthesis.html` показывает кириллические подписи параметров Atlas (`Ветровая мощность`, `Облачность`, …) — это данные модели, не UI; в v15 это явно зафиксировано в отчёте | screenshot/`browser_get_content` | Не менялось: это source data, не UI-текст; UI остаётся английским |

## 3. Что проверено в v15

```
node tools/atlas-synth-check.js  -> 27 checks, 0 failed
node tools/graph-check.js        -> 32 checks, 0 failed
node tools/latex-check.js        -> 28 checks, 0 failed
node tools/kernel-check.js       -> 28 checks, 0 failed
node tools/lint.js               -> LINT PASSED
node tools/smoke.js              -> ALL CHECKS PASSED
```

Браузер: `http://127.0.0.1:8082/synthesis.html` — дефолтный Atlas: `determined`, `0 unknowns`, kernel `closed`, units `consistent`, conflicts `none`.

## 4. Остаточные риски

- Полный France-корпус (2943 формулы) в поставку не входит; 89.7% нельзя подтвердить на архиве. v15 не заявляет эту цифру как проверенную.
- Playwright/E2E в среде без браузерных зависимостей может быть skipped; `gates.sh` обязан печатать `SKIP` и `STRICT=1` должен превращать это в fail.
- `u3ve-embed.js` остаётся внешним контуром; его свежесть не входит в package gate.

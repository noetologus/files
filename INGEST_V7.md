# U3VE v7 — интеллектуальный импорт математических моделей

Документ фиксирует архитектуру, контракты, поддержанные форматы, эвристики и
границы модуля `U3VE.Ingest`. Модуль превращает произвольный текстовый или
структурированный файл в один или несколько `ModelSpec`, которые стенд умеет
анализировать, планировать, вычислять и проверять.

Главный принцип: **никакого `eval` и никакого исполнения загруженного кода**.
Любая формула проходит через тот же безопасный AST-парсер `assets/expr.js`,
который используют встроенные модели.

## 1. Что именно решает модуль

Задача не «нарисовать любую формулу», а корректно провести модель по цепочке:

```
INPUT
  -> detect format
  -> extract equations / declarations / data
  -> normalize notation (LaTeX, MathML, Python, MATLAB, ...)
  -> infer family, variables, parameters, domains, units
  -> compile every expression with the safe AST parser
  -> normalize to ModelSpec
  -> U3VE.Analysis / Planner / Runtime / Validation
```

Модуль не заменяет математическое ядро и не «доверяет» тексту. Он создаёт
гипотезу модели, показывает диагностику и уверенность, а окончательную
проверку выполняют `U3VE.Analysis`, `U3VE.Runtime` и `U3VE.Validation`.

## 2. Двухконтурная архитектура

### Контур 1 — детерминированный

* `assets/ingest/ingest-syntax.js` — Unicode, LaTeX, AsciiMath, Python, MATLAB,
  Mathematica, неявное умножение, разбиение на утверждения.
* `assets/ingest/ingest-xml.js` — минимальный XML-парсер, MathML (presentation и
  content), SBML, CellML.
* `assets/ingest/ingest-parse.js` — определение формата, CSV/TSV, JSON,
  Modelica, Jupyter, текстовые уравнения, параметры, диапазоны, единицы.
* `assets/ingest/ingest-infer.js` — классификация семейства, переменные,
  параметры, домены, начальные условия, `sim`-серии, `matrix`/`graph`.
* `assets/ingest/ingest-docx.js` — чтение `word/document.xml` из DOCX через
  `DecompressionStream`, извлечение текста и OMML-прогонов.
* `assets/ingest/ingest.js` — публичный API, confidence, диагностика,
  нормализация через `U3VE.Catalog.normalize`, адаптеры, `fromFile`.

### Контур 2 — необязательный семантический

Модуль оставляет точки расширения:

* `U3VE.Ingest.registerAdapter({ id, detect, parse })` — OCR, PDF, LLM,
  корпоративный API, нестандартный формат;
* результат адаптера должен быть таким же `IngestResult` или `ModelSpec`;
* AI/OCR не получает права исполнять код сцены и не подменяет валидацию.

Это соответствует требованию ТЗ: AI может интерпретировать и предлагать, но
математическая истина остаётся за детерминированным контуром.

## 3. Публичный контракт

### `U3VE.Ingest.analyze(text, opts)`

```js
const result = U3VE.Ingest.analyze(text, {
  name: "model.tex",       // имя файла, влияет на detect
  title: "Моя модель",     // необязательный заголовок
  format: "latex"          // необязательное принудительное определение
});
```

Возвращает:

```ts
interface IngestResult {
  ok: boolean;
  version: "7.0";
  format: string;
  detectedFormat: string;
  candidates: ModelSpec[];
  diagnostics: Diagnostic[];
  assumptions: string[];    // inferred ranges/domains worth showing to the user
  needsReview: boolean;
  confidence: number;       // 0..1
  text: string;
  sourceName: string;
  stats: { equations: number; params: number; domains: number; candidates: number };
}

interface Diagnostic {
  severity: "info" | "warn" | "error";
  code: string;             // format.pdf, expr.parse, param.inferred, ...
  message: string;
  line?: number | null;
}
```

Каждый кандидат содержит:

```js
model.ingest = {
  version: "7.0",
  format: "latex",
  parser: "deterministic",
  sourceName: "model.tex",
  sourceHash: "…",
  confidence: 0.84,
  needsReview: false,
  diagnostics: [ … ],
  assumptions: [ … ],
  analysis: { family, familyLabel, parameters, independents, warnings, confidence },
  declared: { params, domains, initial, units }
};
```

### `fromText` и `fromFile`

```js
const r1 = U3VE.Ingest.fromText(text, { name: "model.txt" });

const file = document.querySelector("input[type=file]").files[0];
const r2 = await U3VE.Ingest.fromFile(file);
```

`fromFile` читает текст, DOCX, CSV, JSON, MathML, SBML, CellML, Modelica,
Python, MATLAB, Mathematica, IPYNB. PDF без OCR возвращает диагностику
`format.pdf`, а не пытается угадать содержимое.

### `toModel`

```js
const model = U3VE.Ingest.toModel(result.candidates[0]);
U3VE.Catalog.register(model);
```

### Host bridge

```js
const ctrl = U3VE.Bridge.connect("#frame", { onIngested: (r) => console.log(r) });
ctrl.ingest(text, { name: "model.tex", create: true });
```

Стенд отвечает сообщением `u3ve:ingested`:

```js
{
  ok: true,
  format: "latex",
  confidence: 0.84,
  diagnostics: [...],
  candidates: [{ id, title, family, confidence }]
}
```

Если `create: false`, стенд только анализирует и возвращает кандидатов.

## 4. Поддержанные форматы

| Формат | Что извлекается | Статус |
|---|---|---|
| Plain text / Markdown | уравнения, параметры, диапазоны, единицы, таблицы | implemented |
| LaTeX | `\frac`, `\sqrt`, `\sin`, `\omega`, `\dot`, `cases`, `align`, `\in` | implemented, подмножество |
| MathML | presentation (`mfrac`, `msup`, `msqrt`, `mtable`) и content (`apply`, `ci`, `cn`) | implemented |
| AsciiMath | `sqrt`, `frac`, `sin x`, `oo`, `->` | implemented, базово |
| JSON | ModelSpec, `models[]`, `rows`, graph, matrix | implemented |
| CSV / TSV | series, параметрические таблицы, decimal comma | implemented |
| Python / SymPy | `def/return`, `math.`/`np.`, `**`, `Eq(...)`-фрагменты | implemented, подмножество |
| MATLAB / Octave | `function`, `.*`, `./`, `.^`, `%` | implemented, подмножество |
| Wolfram Language | `Sin[x]`, `Pi`, `Sqrt[...]`, `D[...]`-фрагменты | implemented, подмножество |
| Modelica | `model`, `parameter Real`, `Real(start=)`, `equation`, `der()` | implemented, подмножество |
| SBML | species, parameters, rateRule, assignmentRule, reactions | implemented, базово |
| CellML | variables, initial_value, equation math | implemented, базово |
| Jupyter `.ipynb` | markdown + code cells | implemented |
| DOCX | paragraph text + OMML runs | implemented, текст, OMML-дроби, степени, скобки |
| PDF / image | требуется OCR-адаптер | not built-in |
| FMU / binary | требуется распаковка и FMI runtime | roadmap |
| Tensor / CFD / volume | вне текущего runtime | out of scope |

## 5. Эвристики классификации

| Признак | Семейство |
|---|---|
| `dx/dt`, `x'`, `\dot{x}`, `der(x)`, `D(x,t)` | `ode` |
| `x_{n+1}` или `x[n+1]` | `map` |
| `min f = ...`, `minimize`, `maximize` | `optimization` |
| `x=..., y=..., z=...` и `u/v` | `parametric` |
| `F(...) = 0` или `... = 0` с `x/y/z` | `implicit2d` / `implicit3d` |
| несколько `output(t)` или `t` без `x/y` | `sim` |
| `z = f(x,y)` | `explicit` |
| `[[...]]` | `matrix` |
| `nodes` + `edges` | `graph` |
| CSV/TSV/rows | `data` |
| ModelSpec JSON | как указано в JSON |

Параметры:

* явные `a = 1.5`, `a: 0.4`, `a ∈ [0,1]`, `a in [0,1]`, `a = 0..1`;
* таблицы `name | value | min | max | unit | label`;
* `x(0)=1`, `x0=1` — начальные условия;
* символы из правой части, не являющиеся независимыми переменными/выходами;
* диапазоны из `x in [0,10]`, `0 <= x <= 1`, `x = 0..1`.

Все предположения попадают в `diagnostics` с кодом `param.inferred` или
`domain.inferred`. `needsReview` выставляется при низкой уверенности или
ошибке компиляции.

## 6. Безопасность

* Нет `eval`, `Function`, динамических `import`, доступа к свойствам.
* Формула компилируется `Expr.tryCompile`; неизвестная функция или переменная
  даёт диагностику, а не исполнение.
* Загруженный файл не становится исполняемым модулем.
* DOCX/XML читаются как данные; XML-парсер не раскрывает внешние сущности.
  OMML извлекается для дробей, степеней, индексов, корней, скобок, функций,
  массивов и простых матриц; произвольная Word-разметка не исполняется.
* Адаптеры (`registerAdapter`) должны сами отвечать за безопасность внешнего
  OCR/LLM-вызова; стенд не отправляет файлы никуда по умолчанию.

## 7. Что уже проверено

```bash
node tools/ingest-check.js
node tools/lint.js
node tools/smoke.js
node tools/modular-check.js
python3 tools/e2e.py        # Playwright, если установлен
python3 tools/ingest-e2e.py # Playwright: composer + DOCX/CSV + bridge
python3 tools/ui-audit.py   # Playwright, если установлен
```

`tools/ingest-check.js` проверяет 14 форматов и все семейства, которые может
создать импорт: explicit, ode, sim, data, implicit2d, parametric, optimization,
map, matrix, graph, а также JSON ModelSpec, JSON records, DOCX/OMML,
PDF-диагностику и адаптеры. Отдельно проверяются aligned-LaTeX, десятичная
запятая, диапазоны `a..b`, матрица `[1 2; 3 4]` и индексная запись итерационной
карты (`x[n+1]`, `x_{n+1}`). Для каждого кандидата выполняется
`Analysis.analyze` и `Runtime.compute`.

## 8. Исследование: что уже существует

Ниже — не «изобретение с нуля», а сознательный выбор слоёв.

* **MathML / OpenMath.** MathML — формат представления и ограниченной
  семантики; OpenMath Content Dictionaries дают переносимые определения
  символов. Поэтому MathML стоит принимать как вход, но не считать его
  единственной онтологией. <https://openmath.org/om-mml>,
  <https://www.w3.org/Math/>
* **MathJSON / Cortex Compute Engine.** Хороший пример промежуточного
  JSON-представления и разбора LaTeX. Мы не добавляем тяжёлую зависимость, но
  используем ту же идею «сначала AST, потом вычисление».
  <https://cortexjs.io/math-json/>, <https://cortexjs.io/compute-engine/>
* **SymPy.** `parse_expr`, `parse_latex`, `parse_mathematica` показывают, что
  даже зрелые CAS-парсеры считают LaTeX неоднозначным и иногда разбирают его
  частично. Это причина показывать confidence и диагностику, а не молча
  «исправлять» формулу. <https://docs.sympy.org/latest/modules/parsing.html>
* **Modelica.** Грамматика и AST стандартизованы; `modelica-json` и OpenModelica
  `getModelInstance` — примеры промышленного разбора. Мы поддерживаем
  практическое подмножество `parameter/Real/equation/der`, а не полную
  семантику языка. <https://github.com/lbl-srg/modelica-json>,
  <https://openmodelica.org/>
* **SBML / CellML / FMI.** Это разные уровни: SBML/CellML — XML-обмен
  математикой, FMI/FMU — упакованный исполняемый компонент. Поэтому SBML/CellML
  разбираются в браузере, а FMU требует отдельного runtime.
  <https://sbml.org/>, <https://www.cellml.org/>, <https://fmi-standard.org/>
* **PDF / OCR.** Формулы в PDF часто являются изображениями или
  позиционированными глифами. Mathpix, InftyReader, MathSeer и подобные
  инструменты решают OCR/структуру, но это отдельный тяжёлый слой.
  <https://www.cs.rit.edu/~rlaz/files/ICDAR2021_MathSeer_Pipeline.pdf>
* **LLM-извлечение.** LLM полезен для объяснения и восстановления контекста, но
  исследования equation extraction показывают нестабильность на
  нестандартной нотации. Поэтому LLM — адаптер-подсказка, а не источник
  математической истины.
  <https://aclanthology.org/2026.findings-acl.1553.pdf>

## 9. Ограничения и честные обещания

* LaTeX поддерживается не полностью: макросы, пользовательские `\newcommand`,
  интегралы, суммы и произвольные многострочные среды не всегда становятся
  вычислимой моделью.
* MathML content coverage неполный; неизвестные операторы дают диагностику.
* SBML/CellML/Modelica — практические подмножества, а не сертифицированные
  импортёры.
* Единицы сохраняются как метаданные, но размерный анализ не является полным.
* PDF, сканы, рукописные формулы требуют OCR-адаптера.
* FMU, tensors, CFD, complex-valued fields и произвольные PDE вне runtime.
* Автоматическая классификация — гипотеза. Пользователь видит `confidence`,
  `diagnostics` и может выбрать другого кандидата или поправить текст.

## 10. Дорожная карта

1. Полный OMML-парсер для DOCX (сейчас поддержаны дроби, степени, индексы,
   корни, скобки, функции, массивы и простые матрицы).
2. PDF-адаптер: PDF.js + OCR/LLM hook, с явной пометкой «распознано».
3. Unit/dimensional analysis через таблицу единиц и `pint`-совместимый слой.
4. Полные SBML/CellML rules, compartments, events и units.
5. Modelica: imports, connectors, arrays, algorithms, `when`.
6. FMI: распаковка FMU, `modelDescription.xml`, WebAssembly runtime.
7. AI planner: декларативные подсказки `family`, `roles`, `ranges`,
   `visualization` с обязательными `evidence`/`assumptions`.
8. Golden corpus: 100+ реальных файлов и регрессия по кандидатам/диагностике.

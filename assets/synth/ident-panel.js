/* U3VE identification panel: the exact symbolic core made usable from the UI.
   (v15, S5. It adds no mathematics — it renders U3VE.Identification and U3VE.Symbolic.)

   Why this file exists: symbolic.js and ident.js answer "what can this model not tell
   me?" with proofs, but until now only a node script could ask. The studio showed the
   numeric v14 verdict, which reads like an answer while being a property of a 1e-6
   finite-difference step.

   Contract this panel owns:
     · offline — no fetch, no eval, no new Function. The only input is the bank the page
       already holds (or the catalog model projected into one).
     · deterministic — same bank ⇒ same HTML and same JSON. Nothing is cached across
       banks, no timer picks content, and the two probe scopes are fixed, not random.
     · bounded — exact differentiation costs ~0.6 ms per (parameter × observable), so the
       proof runs only on an explicit click, prints its estimate first, and asks once
       more before spending seconds on a 200-formula bank.
     · honest — every claim carries its basis: exact / lower bound / blocked / refused.
       A phantom is shown with the recomputed zeros that prove it, not only by name.
     · derived, never re-implemented — status and headline come from verdict(); the panel
       only adds witnesses, per-column pivots and the canonical survey. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var MAX_ROWS = 12;          /* observation rows the exact data Jacobian unrolls */
  var MAX_EVIDENCE = 24;      /* phantoms whose zeros are recomputed as a witness */
  var MAX_FOCUS_PARAMS = 12;  /* columns of the single-row Jacobian table */
  var MAX_BLOCKED = 30;
  var BUDGET_MS = 2500;       /* a measured plan above this needs a confirming click */
  var PANEL_ID = "u3ve.ident-panel/1.0";

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  /* ------------------------------------------------------------------ strings
     One table, two uses: registered into U3VE.I18N where the dictionary is loaded
     (index.html), and read directly by the panel elsewhere (synthesis.html loads the
     dictionary for its own shell strings but never registers this panel's keys).
     Keys carry their own vars, so no key can be silently lost between languages. */
  var STR = {
    en: {
      "ident.open": "Exact check",
      "ident.title": "Exact model check",
      "ident.lead": "Symbolic verdicts on the bank this page holds: canonical form, invisible parameters, discrete symmetries and the exact rank of the observation Jacobian. Nothing is fetched and no code is executed — what cannot be decided is reported as undecided.",
      "ident.subject": "Subject",
      "ident.sourceStudio": "studio bank", "ident.sourceModel": "stand model", "ident.sourceNone": "nothing loaded",
      "ident.modules": "modules", "ident.engine": "engine",
      "ident.missingModules": "U3VE.Symbolic or U3VE.Identification is not loaded — there is no exact core to show.",
      "ident.noBank": "No bank is loaded in this page.",
      "ident.emptyParams": "This bank declares no parameters to estimate, so there is nothing to identify: the verdict below is about the formulas only.",
      "ident.status": "Verdict",
      "ident.statusCertified": "certified", "ident.statusCertifiedPhantoms": "certified · phantoms",
      "ident.statusFiniteSymmetry": "finite symmetry", "ident.statusUnidentifiable": "unidentifiable",
      "ident.statusInvisible": "invisible", "ident.statusUndecidable": "undecidable",
      "ident.statusNotAssessable": "not assessable",
      "ident.quick": "Check exact rank", "ident.quickAgain": "Re-check rank",
      "ident.plan": "Compute completion plan", "ident.planAgain": "Re-run the plan",
      "ident.computing": "computing exactly…",
      "ident.identifyHint": "Exact differentiation over every formula.",
      "ident.identifyBudget": "budget ≤{rows} points per series",
      "ident.rowsNote": "{rows} matrix rows = ≤{cap} points × every formula",
      "ident.planHint": "The completion plan needs ~{est} of exact differentiation — press again to run it.",
      "ident.planConfirm": "needs ~{est} — press again",
      "ident.planCost": "plan costs ~{est}: {passes} passes × {cands} candidate equations",
      "ident.quickNote": "Rank and phantoms are proved; the completion plan has not been computed for this bank.",
      "ident.stageQuick": "rank layer", "ident.stageVerdict": "core verdict",
      "ident.disagreed": "core disagrees: {a} → {b}",
      "ident.headlineInvisible": "no parameter in this bank is visible to any formula",
      "ident.noObservables": "This bank has no formula to observe, so nothing can be identified from it.",
      "ident.identifyFailed": "The exact layer failed: {message}",
      "ident.stale": "The bank changed after this verdict — run the proof again.",
      "ident.rankLabel": "rank", "ident.rowsLabel": "jacobian rows", "ident.pointsLabel": "points × formulas",
      "ident.resolvedLabel": "resolved", "ident.weakLabel": "not resolved", "ident.timeLabel": "exact work",
      "ident.exactnessOk": "every derivative proven", "ident.exactnessLower": "rank is a lower bound: some derivatives are blocked",
      "ident.blocked": "blocked derivatives ({n})",
      "ident.phantomTitle": "Phantom parameters ({n})",
      "ident.phantomText": "Declared in the bank, absent from every formula: no data can estimate them.",
      "ident.witness": "∂/∂{p} = 0 on all {n} observables",
      "ident.witnessNone": "no observable evaluates",
      "ident.proof": "proof", "ident.proofExact": "exact zero", "ident.proofNumeric": "zero at every probe", "ident.proofContradicted": "contradicted — it is NOT a phantom", "ident.proofUnexamined": "unexamined rows", "ident.proofMixed": "mixed",
      "ident.undecidedTitle": "Undecided ({n})",
      "ident.undecidedText": "A row the parser refused: a phantom cannot be proven from text that was never read.", "ident.undecidedAtom": "An atom the symbolic core refuses to differentiate: dependency is not provable here.", "ident.undecidedRows": "{unexamined} of {rows} rows mentioning it do not parse",
      "ident.symTitle": "Discrete symmetries ({n})",
      "ident.symText": "The map leaves every observable unchanged, so the data cannot choose: a fit returns one root, the model admits the whole orbit.",
      "ident.symNegation": "a ~ −a (sign)", "ident.symInverse": "a ~ 1/a (inverse)",
      "ident.orbit": "orbit", "ident.provedBy": "proved by", "ident.holds": "on {holds}/{mentions} observables",
      "ident.planTitle": "Completion plan",
      "ident.planRank": "rank {before} → {after} of {of}",
      "ident.planText": "Extra observations that raise the exact rank (greedy on a rank lattice: within ln k of minimal, minimality not proven).",
      "ident.planMeasure": "measure {add}", "ident.planResolves": "resolves {n}: {list}", "ident.planVia": "via {via}",
      "ident.planNote": "note", "ident.planUnresolved": "still unresolved: {list}",
      "ident.planNone": "No equation in the bank can raise the rank: new measurement rows are needed, at distinct input values.",
      "ident.canonTitle": "Canonical check of every formula",
      "ident.canonText": "{exact} exact · {lossy} with opaque atoms · {refused} refused by the core · {shown} of {total} shown",
      "ident.canonSearch": "Filter formulas", "ident.canonSearchPh": "id, symbol, source…",
      "ident.canonOpen": "open in formula check",
      "ident.colId": "id", "ident.colEquation": "equation", "ident.colBasis": "basis",
      "ident.colCanonical": "canonical form", "ident.colSymbols": "free symbols",
      "ident.exact": "exact", "ident.lossy": "opaque atoms", "ident.refusedShort": "refused",
      "ident.focusTitle": "Formula check",
      "ident.focusText": "One formula opened: canonical form, free symbols, opaque atoms and the exact Jacobian row against the bank parameters at a fixed probe point.",
      "ident.focusPick": "Formula", "ident.focusProbe": "Probe point",
      "ident.probeDefault": "bank values", "ident.probeAlt": "shifted values",
      "ident.equationLabel": "as written", "ident.canonicalForm": "canonical form",
      "ident.freeSymbols": "free symbols ({n})", "ident.atoms": "opaque atoms ({n})",
      "ident.atomsNone": "no atoms — fully algebraic", "ident.lossyNotes": "lossy rewrite notes",
      "ident.jacTitle": "Exact ∂/∂parameter",
      "ident.jacRowRank": "rank of this row: {rank} of {cols} columns",
      "ident.jacZero": "provably absent", "ident.jacBlocked": "blocked", "ident.jacUndecided": "undecided",
      "ident.obsRank": "rank over observation rows: {rank} of {needed} parameters, from {rows} rows",
      "ident.copyVerdict": "Copy verdict JSON", "ident.copyCanon": "Copy canonical forms",
      "ident.copied": "Verdict JSON copied", "ident.copiedCanon": "Canonical forms copied",
      "ident.clipboardFailed": "Clipboard unavailable — use Download",
      "ident.jacValue": "value at probe: {v}", "ident.none": "none",
      "ident.download": "Download", "ident.close": "Close"
    },
    ru: {
      "ident.open": "Точная проверка",
      "ident.title": "Точная проверка модели",
      "ident.lead": "Символьные вердикты по банку, который держит эта страница: каноническая форма, невидимые параметры, дискретные симметрии и точный ранг якобиана наблюдений. Ничего не грузится по сети и не исполняется; что нельзя решить — так и помечено.",
      "ident.subject": "Объект",
      "ident.sourceStudio": "банк студии", "ident.sourceModel": "модель стенда", "ident.sourceNone": "ничего не загружено",
      "ident.modules": "модули", "ident.engine": "движок",
      "ident.missingModules": "U3VE.Symbolic или U3VE.Identification не загружен — точного ядра нет.",
      "ident.noBank": "На этой странице нет загруженного банка.",
      "ident.emptyParams": "Банк не объявляет параметров для оценки: идентифицировать нечего, вердикт ниже — только о формулах.",
      "ident.status": "Вердикт",
      "ident.statusCertified": "идентифицируемо", "ident.statusCertifiedPhantoms": "идентифицируемо · фантомы",
      "ident.statusFiniteSymmetry": "конечная симметрия", "ident.statusUnidentifiable": "не идентифицируется",
      "ident.statusInvisible": "невидимо", "ident.statusUndecidable": "частично нерешаемо",
      "ident.statusNotAssessable": "оценка невозможна",
      "ident.quick": "Проверить точный ранг", "ident.quickAgain": "Пересчитать ранг",
      "ident.plan": "Посчитать план доопределения", "ident.planAgain": "Пересчитать план",
      "ident.computing": "точное вычисление…",
      "ident.identifyHint": "Точные производные по каждой формуле.",
      "ident.identifyBudget": "бюджет ≤{rows} точек на серию",
      "ident.rowsNote": "{rows} строк матрицы = ≤{cap} точек × каждая формула",
      "ident.planHint": "Плану доопределения нужно ~{est} точного дифференцирования — нажмите ещё раз.",
      "ident.planConfirm": "нужно ~{est} — нажмите ещё раз",
      "ident.planCost": "план ~{est}: {passes} проходов × {cands} уравнений-кандидатов",
      "ident.quickNote": "Ранг и фантомы доказаны; план доопределения для этого банка ещё не вычислен.",
      "ident.stageQuick": "слой ранга", "ident.stageVerdict": "вердикт ядра",
      "ident.disagreed": "ядро не согласно: {a} → {b}",
      "ident.headlineInvisible": "ни один параметр банка не виден ни одной формуле",
      "ident.noObservables": "В банке нет формулы-наблюдения, поэтому идентифицировать не по чему.",
      "ident.identifyFailed": "Точный слой завершился ошибкой: {message}",
      "ident.stale": "Банк изменился после вердикта — пересчитайте доказательство.",
      "ident.rankLabel": "ранг", "ident.rowsLabel": "строк матрицы", "ident.pointsLabel": "точек × формул",
      "ident.resolvedLabel": "решено", "ident.weakLabel": "не решено", "ident.timeLabel": "точное время",
      "ident.exactnessOk": "каждая производная доказана", "ident.exactnessLower": "ранг — нижняя граница: часть производных заблокирована",
      "ident.blocked": "заблокированные производные ({n})",
      "ident.phantomTitle": "Фантомные параметры ({n})",
      "ident.phantomText": "Объявлены в банке и отсутствуют во всех формулах: оценить их не могут никакие данные.",
      "ident.witness": "∂/∂{p} = 0 для всех {n} наблюдаемых",
      "ident.witnessNone": "наблюдаемые не вычисляются",
      "ident.proof": "доказательство", "ident.proofExact": "точный ноль", "ident.proofNumeric": "ноль во всех пробах", "ident.proofContradicted": "противоречие — это НЕ фантом", "ident.proofUnexamined": "строки не разобраны", "ident.proofMixed": "смешанно",
      "ident.undecidedTitle": "Не решено ({n})",
      "ident.undecidedText": "Строка, которую парсер отверг: невидимость нельзя доказать из текста, который не был прочитан.", "ident.undecidedAtom": "Атом, который символьное ядро отказывается дифференцировать: зависимость здесь недоказуема.", "ident.undecidedRows": "{unexamined} из {rows} строк, упоминающих его, не разбираются",
      "ident.symTitle": "Дискретные симметрии ({n})",
      "ident.symText": "Отображение оставляет все наблюдаемые неизменными, значит данные не выбирают: подбор вернёт один корень, а модель допускает всю орбиту.",
      "ident.symNegation": "a ~ −a (знак)", "ident.symInverse": "a ~ 1/a (обратная)",
      "ident.orbit": "орбита", "ident.provedBy": "доказано через", "ident.holds": "на {holds}/{mentions} наблюдаемых",
      "ident.planTitle": "План доопределения",
      "ident.planRank": "ранг {before} → {after} из {of}",
      "ident.planText": "Какие новые наблюдения поднимают точный ранг (жадное покрытие решётки рангов: в пределах ln k от минимума, минимальность не доказана).",
      "ident.planMeasure": "измерить {add}", "ident.planResolves": "закрывает {n}: {list}", "ident.planVia": "через {via}",
      "ident.planNote": "замечание", "ident.planUnresolved": "остаётся нерешённым: {list}",
      "ident.planNone": "Ни одна формула банка не поднимает ранг: нужны новые строки измерений при разных входных значениях.",
      "ident.canonTitle": "Каноническая проверка всех формул",
      "ident.canonText": "{exact} точно · {lossy} с нераскрываемыми атомами · {refused} отклонено ядром · показано {shown} из {total}",
      "ident.canonSearch": "Фильтр формул", "ident.canonSearchPh": "id, символ, источник…",
      "ident.canonOpen": "открыть в проверке формулы",
      "ident.colId": "id", "ident.colEquation": "уравнение", "ident.colBasis": "основание",
      "ident.colCanonical": "каноническая форма", "ident.colSymbols": "свободные символы",
      "ident.exact": "точно", "ident.lossy": "атомы", "ident.refusedShort": "отклонено",
      "ident.focusTitle": "Проверка формулы",
      "ident.focusText": "Одна формула целиком: каноническая форма, свободные символы, нераскрываемые атомы и точная строка якобиана по параметрам банка в фиксированной пробной точке.",
      "ident.focusPick": "Формула", "ident.focusProbe": "Пробная точка",
      "ident.probeDefault": "значения банка", "ident.probeAlt": "сдвинутые значения",
      "ident.equationLabel": "как записано", "ident.canonicalForm": "каноническая форма",
      "ident.freeSymbols": "свободные символы ({n})", "ident.atoms": "нераскрываемые атомы ({n})",
      "ident.atomsNone": "атомов нет — выражение алгебраическое", "ident.lossyNotes": "пометки потери строгости",
      "ident.jacTitle": "Точные ∂/∂параметр",
      "ident.jacRowRank": "ранг строки: {rank} из {cols} столбцов",
      "ident.jacZero": "доказанно отсутствует", "ident.jacBlocked": "заблокировано", "ident.jacUndecided": "не решено",
      "ident.obsRank": "ранг по строкам наблюдений: {rank} из {needed} параметров, {rows} строк",
      "ident.copyVerdict": "Копировать вердикт JSON", "ident.copyCanon": "Копировать канонические формы",
      "ident.copied": "JSON вердикта скопирован", "ident.copiedCanon": "Канонические формы скопированы",
      "ident.clipboardFailed": "Буфер недоступен — используйте «Скачать»",
      "ident.jacValue": "значение в пробной точке: {v}", "ident.none": "нет",
      "ident.download": "Скачать", "ident.close": "Закрыть"
    }
  };

  /* ------------------------------------------------------------------ strings */
  var lang = function () { return U.I18N && U.I18N.lang ? U.I18N.lang() : "en"; };
  /* Dictionary first (so the panel follows the stand's language), then this module's
     own table, then the key itself — never a blank cell. */
  function T(key, vars) {
    var s = null;
    if (U.I18N && U.I18N.t) { try { s = U.I18N.t(key); } catch (e) { s = null; } }
    if (s == null || s === key) {
      var table = STR[lang()] || STR.en;
      s = table[key] != null ? table[key] : (STR.en[key] != null ? STR.en[key] : key);
    }
    if (vars) Object.keys(vars).forEach(function (v) { s = s.split("{" + v + "}").join(String(vars[v])); });
    return s;
  }
  function addI18n() {
    if (!U.I18N || !U.I18N.add) return;
    U.I18N.add("en", STR.en);
    U.I18N.add("ru", STR.ru);
  }

  /* ------------------------------------------------------------------ bank source */
  function normalizeBank(bank) {
    if (!bank || !U.SynthesisBank) return bank || null;
    try { return bank.schema === U.SynthesisBank.SCHEMA ? bank : U.SynthesisBank.normalize(bank); }
    catch (e) { return null; }
  }
  /* A stand model is not an equation bank: `exprs` are definitions, sim.series are measured
     rows. Projected through the same normalize() the studio uses, so the ident layer sees
     exactly the shape its own gate was written against. */
  function bankFromModel(model) {
    if (!model || !U.SynthesisBank) return null;
    var exprs = model.exprs || {}, params = model.params || {}, domain = model.domain || {};
    var series = (model.sim && model.sim.series) || [];
    var symbols = Object.create(null);
    Object.keys(exprs).forEach(function (id) { symbols[id] = { role: "output", unit: (model.units || {})[id] || "" }; });
    var independents = Object.keys(domain).filter(function (k) { return !exprs[k]; });
    independents.forEach(function (k) {
      var d = domain[k] || [];
      symbols[k] = { role: "independent", min: d[0], max: d[1], value: d[0] };
    });
    Object.keys(params).forEach(function (k) {
      if (symbols[k]) return;
      var p = params[k] || {};
      symbols[k] = { role: "parameter", min: p.min, max: p.max, value: p.value, unit: p.unit || "", label: p.label || k };
    });
    var equations = Object.keys(exprs).map(function (id) {
      return { id: "expr-" + id, lhs: id, rhs: exprs[id], target: id, kind: "definition", source: "model:" + (model.id || "model") };
    });
    var datasets = [];
    series.forEach(function (s) {
      if (!s || !s.id) return;
      if (Array.isArray(s.data) && s.data.length) {
        datasets.push({ id: s.id, title: s.label || s.id, symbol: s.id, index: independents[0] || "t",
          x: (s.x || []).slice(), series: [{ label: s.label || s.id, data: s.data.slice() }] });
      } else if (Array.isArray(s.values) && s.values.length) {
        datasets.push({ id: s.id, title: s.id, symbol: s.symbol || s.id, index: s.index || independents[0] || "t", values: s.values.slice() });
      }
    });
    return normalizeBank({
      schema: U.SynthesisBank.SCHEMA, id: "model-" + (model.id || "model"),
      title: model.title || model.id || "Model", description: model.description || "",
      symbols: symbols, equations: equations, constraints: [], datasets: datasets,
      meta: { source: "catalog model", family: model.family || "", model: model.id || "" }
    });
  }
  /* Which object a verdict is about, printed in the header: a correct verdict about the
     wrong bank is still a wrong verdict. The studio bank wins when present — that is what
     the user just typed, loaded from a preset, or handed over from the Atlas. */
  function resolveSource(prefer) {
    var studio = U.SynthUI && U.SynthUI.state ? U.SynthUI.state.bank : null;
    var app = U.App && U.App.state ? U.App.state : null;
    var model = app && app.modelId && U.Catalog ? U.Catalog.byId[app.modelId] : null;
    var modelBank = model ? bankFromModel(model) : null;
    var order = prefer === "model" ? ["model", "studio"] : ["studio", "model"];
    for (var i = 0; i < order.length; i++) {
      if (order[i] === "studio" && studio) return { bank: normalizeBank(studio), kind: "studio", label: (studio && studio.title) || "bank" };
      if (order[i] === "model" && modelBank) return { bank: modelBank, kind: "model", label: (model && model.title) || (model && model.id) || "model" };
    }
    return { bank: null, kind: "none", label: "" };
  }
  /* Cheap identity of a bank: a verdict must not outlive the formulas it was proved on. */
  function bankSignature(bank) {
    if (!bank) return "";
    var eq = (bank.equations || []).map(function (e) { return (e.id || "") + ":" + (e.lhs || "") + "=" + (e.rhs || ""); }).join("|");
    var ds = (bank.datasets || []).map(function (d) { return d.id || d.symbol || ""; }).join(",");
    return [Object.keys(bank.symbols || {}).length, (bank.equations || []).length, eq.length, eq.slice(0, 4000), ds].join("#");
  }
  /* One formula as the core sees it: a residual, so a definition and an equation are
     judged by the same rule (the ident layer canonicalises residuals too). */
  function residualOf(e) {
    if (!e) return null;
    if (!e.rhs) return e.lhs || null;
    return "(" + e.lhs + ") - (" + e.rhs + ")";
  }
  function zeros(M) {
    return (M || []).map(function (r) { return r.map(function (v) { return typeof v === "number" && isFinite(v) ? v : 0; }); });
  }
  function uniq(a) { var seen = Object.create(null), out = []; (a || []).forEach(function (x) { if (x != null && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }

  /* ------------------------------------------------------------------ probe scopes
     Two fixed points, never random: a zero at both is a witness the user can recompute,
     and the scope name is printed next to the claim it supports. */
  function probes(bank) {
    var names = Object.keys(bank.symbols || {}).sort(), out = [];
    [{ name: "default", at: 0.5 }, { name: "alt", at: 0.71 }].forEach(function (p) {
      var sc = Object.create(null);
      names.forEach(function (k) {
        var s = bank.symbols[k] || {}, v = Number(s.value), lo = Number(s.min), hi = Number(s.max);
        if (p.name === "default" && isFinite(v) && v !== 0) sc[k] = v;
        else if (isFinite(lo) && isFinite(hi) && hi !== lo) sc[k] = lo + (hi - lo) * p.at;
        else sc[k] = p.name === "default" ? 1.7 : 2.9;
      });
      out.push({ name: p.name, scope: sc });
    });
    return out;
  }

  /* ------------------------------------------------------------------ cheap layer
     Canonicalisation of every formula: milliseconds, and the part a reader can check by
     eye, so it renders the moment the panel opens — before any verdict is claimed. */
  function survey(bank, needle) {
    var S = U.Symbolic;
    var out = { total: (bank.equations || []).length, exact: 0, lossy: 0, refused: 0, items: [], shown: [] };
    if (!S) { out.error = "no-symbolic"; return out; }
    var want = String(needle || "").trim().toLowerCase();
    (bank.equations || []).forEach(function (e) {
      var text = residualOf(e);
      var c = text ? S.canonical(text, { symbols: bank.symbols }) : { ok: false, error: "no-expression" };
      if (!c.ok) out.refused++;
      else if (c.exact) out.exact++;
      else out.lossy++;
      var hay = [e.id, e.lhs, e.rhs, e.source, e.tex, c.text].join(" ").toLowerCase();
      var item = {
        id: e.id, source: e.source || "", equation: (e.lhs || "") + (e.rhs ? " = " + e.rhs : ""),
        residual: text || "", canonical: c.ok ? c.text : null, error: c.ok ? null : (c.error || "not-algebraic"),
        symbols: c.ok ? (c.symbols || []) : [], atoms: c.ok ? (c.atoms || []) : [],
        exact: !!(c.ok && c.exact), ok: !!c.ok,
        lossy: (c.lossy || []).length,
        blocked: (c.lossy || []).filter(function (l) { return l && l.kind === "blocked"; }).length
      };
      out.items.push(item);
      if (!want || hay.indexOf(want) >= 0) out.shown.push(item);
    });
    return out;
  }

  /* --------------------------------------------------- evidence for the phantom claim
     verdict() names a phantom by what it proves: d(observable)/d(parameter) is an EXACT symbolic
     zero. The witness has to be the same proof, or the panel displays a claim stronger than the
     evidence under it. Evaluating the derivative at probe scopes cannot prove invisibility at all —
     it shows zero at the scopes it happened to try — and on a bank containing min/abs it returns
     "blocked" for parameters the kernel proved invisible exactly, so the old basis line went dark
     precisely where the claim was strongest.
     Basis vocabulary, weakest last:
       exact-zero   every observable differentiates to a proven zero, or does not mention the name
       numeric-zero the derivative is computable but not provably exact, and evaluates to 0 anyway
       contradicted some observable provably depends on it — the kernel's phantom list is wrong
       blocked      no observable could be differentiated at all
     Contradiction is reported, never suppressed: a phantom that is not a phantom is the one finding
     worth showing. */
  function phantomProofs(bank, obs, phantom) {
    var S = U.Symbolic, I = U.Identification, out = Object.create(null), pr = probes(bank);
    (phantom || []).slice(0, MAX_EVIDENCE).forEach(function (ph) {
      var exactZero = true, contradicted = 0, blocked = 0, refused = 0, decided = 0, absent = 0;
      /* Token boundary, not substring: "r" occurs inside "abs", "sum" and every name ending in it,
         so an indexOf prefilter silently skips rows that DO mention the parameter and reports a
         witness computed over too few rows. Skipping is only admissible when the name cannot be a
         whole token in that text. */
      var mention = (I && I.tokenTest ? I.tokenTest : function (n) {
        var e = String(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        var re = new RegExp("(^|[^A-Za-z0-9_])" + e + "([^A-Za-z0-9_]|$)");
        return function (x) { return re.test(String(x == null ? "" : x)); };
      })(ph.name);
      obs.forEach(function (text) {
        if (!mention(String(text))) { absent++; return; }   /* absent as a token: zero by construction */
        var d = S.diff(text, ph.name, { symbols: bank.symbols });
        if (!d.ok) { refused++; return; }
        if (d.blocked) { blocked++; return; }
        decided++;
        if (!d.zero) { contradicted++; exactZero = false; return; }
        if (!d.exact) exactZero = false;
      });
      /* Numeric probe is kept as a secondary witness: it says the same thing on the rows the
         symbolic pass could not decide, and it is what the graph plot is drawn from. */
      var probeZeros = 0, probeRows = 0;
      if (blocked || refused) {
        pr.forEach(function (p) {
          var ok = true;
          obs.forEach(function (text) {
            if (!mention(String(text))) return;
            var d = S.diff(text, ph.name, { symbols: bank.symbols });
            if (!d.ok || d.blocked) { ok = false; return; }
            var v = S.evalRf(d.rf, p.scope);
            if (!(isFinite(v) && v === 0)) ok = false;
          });
          probeRows++; if (ok) probeZeros++;
        });
      }
      var basis = contradicted ? "contradicted"
        : (blocked || refused) ? "unexamined"
        : exactZero ? "exact-zero"
        : (probeRows && probeZeros === probeRows) ? "numeric-zero" : "mixed";
      out[ph.name] = {
        basis: basis, contradicted: contradicted, blocked: blocked, refused: refused,
        decided: decided, absent: absent, probeZeros: probeZeros, probeRows: probeRows,
        observables: obs.length
      };
    });
    return out;
  }
  /* Which parameter columns the exact observation Jacobian really pivots on.
     The scope matters: ident.js judges identifiability against one row per OBSERVATION, so this must
     hand it the same scope verdict() builds inside probeScope — scalars only would collapse the
     matrix to one row, and a dataset-blind scope would report a rank that contradicts the core. The
     construction below mirrors ident.probeScope term for term (scalar probe value per symbol, then a
     series entry per dataset, then whatever SynthDiagnose canonicalises); when the two do drift, the
     panel prints the disagreement rather than hiding it. */
  function observationScope(bank) {
    var B = U.Bindings, sc = Object.create(null), syms = bank.symbols || {};
    Object.keys(syms).forEach(function (k) {
      var s = syms[k] || {}, v = Number(s.value), lo = Number(s.min), hi = Number(s.max);
      if (Array.isArray(s.value)) return;                       /* data, not a scalar */
      if (s.given != null && isFinite(v)) sc[k] = v;
      else if (isFinite(v)) sc[k] = v;
      else if (isFinite(lo) && isFinite(hi)) sc[k] = (lo + hi) / 2;
      else sc[k] = 1.7;
    });
    /* a series-valued symbol is data too (ident.js: absorbArrayValues) */
    Object.keys(syms).forEach(function (k) {
      var s = syms[k] || {};
      if (!Array.isArray(s.value)) return;
      sc[k] = { __series: true, base: k, index: s.index || "t",
        values: s.value.map(function (x) { return isFinite(Number(x)) ? Number(x) : null; }),
        x: null, start: 0 };
    });
    [].concat(bank.datasets || []).forEach(function (row) {
      if (!row) return;
      var vals = Array.isArray(row.values) ? row.values : (B && B.valuesOf ? B.valuesOf(row) : null);
      if (!Array.isArray(vals)) return;
      var idx = row.index || "t";
      var base = row.base || (row.symbol ? String(row.symbol).split("_")[0] : (row.id ? String(row.id) : ""));
      if (!base) return;
      var symName = row.symbol || (base + "_" + idx);
      if (sc[symName] && sc[symName].__series) return;
      var start = row.start != null ? row.start
        : (Array.isArray(row.x) && row.x.length ? Number(row.x[0]) : 0);
      sc[symName] = { __series: true, base: base, index: idx, values: vals,
        x: Array.isArray(row.x) ? row.x.slice(0, vals.length) : null,
        start: isFinite(Number(start)) ? Number(start) : 0 };
    });
    if (U.SynthDiagnose && U.SynthDiagnose.seriesScope) {
      var extra = null;
      try { extra = U.SynthDiagnose.seriesScope(bank, null); } catch (e) { extra = null; }
      Object.keys(extra || {}).forEach(function (k) {
        var v = extra[k];
        if (v && v.__series && !(sc[k] && sc[k].__series)) sc[k] = v;
      });
    }
    return sc;
  }
  function columnMap(bank, live, opts) {
    var I = U.Identification;
    var J = I.dataJacobian(bank, live, observationScope(bank), { maxRows: opts.maxRows || MAX_ROWS, symbols: bank.symbols });
    var clean = zeros(J.matrix);
    var piv = I.pivotColumns(clean, opts.tol);
    var rk = I.rankOf(clean, opts.tol);
    return {
      rows: J.rows, observations: J.observations == null ? J.rows : J.observations,
      exact: J.exact, blocked: J.blocked || [], refused: J.refused || [],
      matrix: J.matrix, rankInfo: rk,
      resolved: piv.map(function (i) { return live[i]; }).filter(Boolean),
      weak: live.filter(function (p, i) { return piv.indexOf(i) < 0; })
    };
  }

  /* ------------------------------------------------------------------ exact layer
     Two stages, because the two costs differ by two orders of magnitude on a real France node:

       quick()  — phantoms, symmetry groups, the exact observation Jacobian and its pivot
                  columns. Milliseconds to a few hundred ms. It answers "what is provable now".
       verdict()— what the core adds on top: the completion plan, i.e. (≤5 steps) × (≤40 candidate
                  equations) × one exact Jacobian each. 0.2 s on a 10-parameter node, 7 s on a
                  20-formula one. That is a deliberate click, never a side effect of opening a panel.

     quick() mirrors the status decision order of ident.js (invisible → finite-symmetry →
     unidentifiable → partially-undecidable → certified-with-phantoms → certified) so the badge is
     not blank before the expensive run; when verdict() does return, its object replaces ours, and a
     disagreement is displayed rather than hidden. Nothing here re-degrades a claim: the rank, the
     phantoms and the plan all come from the same exported primitives the node gate calls. */
  function statusFor(live, symmetries, rank, exact, phantom) {
    if (!live.length) return "invisible";
    if (symmetries.length) return "finite-symmetry";
    if (rank < live.length) return "unidentifiable";
    if (!exact) return "partially-undecidable";
    if (phantom.length) return "certified-with-phantoms";
    return "certified";
  }
  function quick(bank, opts) {
    opts = opts || {};
    var I = U.Identification, t0 = Date.now();
    var obs = I.observableTexts(bank), params = I.paramNames(bank);
    var ph = I.phantoms(obs, params, { symbols: bank.symbols });
    var tPh = Date.now() - t0;
    var live = params.filter(function (p) { return !ph.phantom.some(function (x) { return x.name === p; }); });
    if (!obs.length || !params.length) {
      return { stage: "quick", ok: false, error: obs.length ? "no-parameters" : "no-observables",
               status: "not-assessable", headline: "", parameters: params, live: [], phantom: ph.phantom,
               phantomProofs: {}, undecided: ph.undecided, symmetries: [], plan: null,
               rank: 0, needed: live.length, rows: 0, observations: 0, formulas: obs.length,
               exact: true, blocked: [], refused: [],
               resolved: [], weak: [], observables: obs.length, singular: null,
               timing: { phantom_ms: tPh, total_ms: Date.now() - t0 } };
    }
    var t1 = Date.now();
    var sy = I.symmetryGroups(bank, obs, { params: live });
    var tSym = Date.now() - t1;
    var t2 = Date.now();
    var cm = columnMap(bank, live, opts);
    var rk = cm.rankInfo;
    var tRank = Date.now() - t2;
    return {
      stage: "quick", ok: true, error: null,
      status: statusFor(live, sy.symmetries, rk.rank, cm.exact, ph.phantom),
      headline: "", rank: rk.rank, needed: live.length, singular: rk.singular, rows: cm.rows,
      observations: cm.observations, formulas: obs.length,
      exact: !!cm.exact, blocked: cm.blocked || [], refused: cm.refused || [],
      parameters: params, live: live, observables: obs.length,
      phantom: ph.phantom, phantomProofs: phantomProofs(bank, obs, ph.phantom),
      undecided: ph.undecided, symmetries: sy.symmetries, plan: null,
      resolved: cm.resolved, weak: cm.weak,
      scope: { maxRows: opts.maxRows || MAX_ROWS, tol: opts.tol == null ? "default 1e-7" : opts.tol },
      timing: { phantom_ms: tPh, symmetry_ms: tSym, rank_ms: tRank, total_ms: Date.now() - t0 },
      engine: { ident: I.version || "", symbolic: (U.Symbolic && U.Symbolic.version) || "", panel: PANEL_ID }
    };
  }
  /* The core's own verdict, plan included. Returns the object unchanged plus our witnesses, so the
     headline the user reads is the one the tested kernel wrote. */
  function analyze(bank, opts, base) {
    opts = opts || {};
    var I = U.Identification, t0 = Date.now();
    var v = I.verdict(bank, null, { maxRows: opts.maxRows || MAX_ROWS, tol: opts.tol });
    base = base && base.ok ? base : quick(bank, opts);
    if (v.ok === false) return Object.assign(base, { stage: "verdict", ok: false, error: v.error,
      status: v.status, headline: "", timing: { total_ms: Date.now() - t0, quick_ms: base.timing.total_ms } });
    var disagree = base.status !== v.status ? { quick: base.status, verdict: v.status } : null;
    return Object.assign(base, {
      stage: "verdict", ok: true, status: v.status, headline: v.headline || "",
      rank: v.rank, needed: v.needed, singular: v.singular, rows: v.rows, exact: !!v.exact,
      observations: v.rows, formulas: (base && base.formulas) || 0,
      plan: v.plan || null, disagreed: disagree,
      timing: { total_ms: Date.now() - t0, quick_ms: base.timing.total_ms,
                verdict_ms: Math.max(0, Date.now() - t0 - base.timing.total_ms) }
    });
  }
  function residualTexts(bank) {
    return (bank.equations || []).map(residualOf).filter(function (t) { return typeof t === "string" && t.trim(); });
  }
  /* Cost of the completion plan, measured on this bank instead of assumed: time one exact Jacobian
     over the bank's own residuals, then multiply by the loop completionPlan actually runs — up to
     maxSteps+1 passes over up to maxCandidates candidates. The number is printed on the button
     before the click; above budget a second click is the consent. */
  function planCost(bank, live) {
    var I = U.Identification;
    var rows = residualTexts(bank);
    var params = live && live.length ? live : I.paramNames(bank);
    var cands = Math.min(40, Object.keys(bank.symbols || {}).length + (bank.equations || []).length);
    var passes = 5;                                   /* ident.js: maxSteps default 4, +1 base row */
    if (!rows.length || !params.length) return { ms: 0, passes: 0, candidates: cands, per_pass_ms: 0 };
    var scope = observationScope(bank), n = Math.min(3, rows.length), t = Date.now();
    try { I.exactJacobian(rows.slice(0, n), params, scope, { symbols: bank.symbols, maxRows: MAX_ROWS }); }
    catch (e) { /* an unruly formula is priced by its row count alone */ }
    var onePass = Math.max((Date.now() - t) / n, 0.2);
    return { ms: Math.round(passes * cands * onePass), passes: passes, candidates: cands, per_pass_ms: onePass };
  }

  /* ---------------------------------------------------------------- formula deep-dive
     One formula opened: canonical form, free symbols, opaque atoms, and the exact Jacobian
     row of that expression against the bank parameters at a named probe point. */
  function focus(bank, residual, params, probeName) {
    var S = U.Symbolic, out = { ok: false, params: params };
    var pr = probes(bank).filter(function (p) { return p.name === probeName; })[0] || probes(bank)[0];
    var c = S.canonical(residual, { symbols: bank.symbols });
    if (!c.ok) { out.error = c.error; out.probe = pr.name; return out; }
    var j = S.jacobianAt([c.rf], params, pr.scope);
    var rk = U.Identification.rankOf(zeros(j.matrix), null);
    var diffs = params.map(function (p) {
      var d = S.diff(residual, p, { symbols: bank.symbols });
      return d.ok ? { name: p, zero: !!d.zero, exact: !!d.exact, blocked: !!d.blocked, text: d.text, error: null }
        : { name: p, error: d.error || "differentiation-blocked", zero: false, exact: false, blocked: true };
    });
    return {
      ok: true, canonical: c.text, symbols: c.symbols || [], atoms: c.atoms || [],
      exact: !!c.exact, lossy: c.lossy || [], probe: pr.name,
      matrix: j.matrix, jacExact: !!j.exact, blocked: j.blocked || [],
      rank: rk.rank, singular: rk.singular, diffs: diffs, params: params
    };
  }


  /* ------------------------------------------------------------------ CSS */
  /* Injected rather than shipped as a stylesheet: the module then reaches every artifact
     through the script tag alone, and there is no second place to keep a version in sync.
     Tokens come from style.css/themes.css, so the panel follows the active theme. */
  var CSS = [
    ".ident-modal-card{width:min(940px,96vw)}",
    "@keyframes ident-toast{0%,72%{opacity:1}100%{opacity:0}}",
    ".ident-flash{animation:ident-toast 2800ms ease-out forwards}",
    ".ident-lead{font-size:12px;line-height:1.55;color:var(--muted);margin:0 0 12px}",
    ".ident-head-meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end}",
    ".ident-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin:2px 0 10px}",
    ".ident-quiet{font:9px var(--mono);color:var(--dim);margin-left:auto}",
    ".ident-block{margin:12px 0 4px;border-top:1px solid var(--line);padding-top:10px}",
    ".ident-block h4{font-family:var(--mono);font-size:9.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--cyan);margin:10px 0 6px}",
    ".ident-block h5{font-family:var(--mono);font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);margin:12px 0 5px}",
    ".ident-kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:6px;margin:8px 0}",
    ".ident-kv div{border:1px solid var(--line);border-radius:3px;padding:6px 7px;font:8.5px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}",
    ".ident-kv div b{display:block;font:16px var(--mono);color:var(--ink);letter-spacing:0;margin-top:3px}",
    ".ident-badge{display:inline-block;font:12px var(--mono);letter-spacing:.05em;text-transform:uppercase;border:1px solid var(--line);border-radius:3px;padding:3px 8px;color:var(--dim)}",
    ".ident-badge.certified,.ident-badge.certified-with-phantoms{color:var(--green);border-color:rgba(var(--green-rgb),.4)}",
    ".ident-badge.finite-symmetry,.ident-badge.unidentifiable,.ident-badge.invisible{color:var(--amber);border-color:rgba(var(--amber-rgb),.4)}",
    ".ident-badge.partially-undecidable,.ident-badge.not-assessable{color:var(--pink);border-color:rgba(var(--pink-rgb),.4)}",
    ".ident-list{list-style:none;margin:5px 0 0;padding:0;max-height:220px;overflow:auto}",
    ".ident-list li{border-left:2px solid var(--line2);padding:4px 7px;margin-bottom:4px;font-size:10.5px;line-height:1.5;color:var(--muted);background:rgba(255,255,255,.015)}",
    ".ident-list li i{color:var(--cyan);font-style:normal}",
    ".ident-name{font-family:var(--mono);color:var(--ink);font-weight:600}",
    ".ident-probe b{color:var(--green);font-family:var(--mono)}",
    ".ident-probe.bad{color:var(--amber)}",
    ".ident-chips{display:flex;flex-wrap:wrap;gap:4px;margin:5px 0}",
    ".ident-chip{font:9.5px var(--mono);border:1px solid var(--line);border-radius:3px;padding:2px 5px;color:var(--dim);word-break:break-all}",
    ".ident-chip.ok{color:var(--green);border-color:rgba(var(--green-rgb),.35)}",
    ".ident-chip.bad{color:var(--amber);border-color:rgba(var(--amber-rgb),.35)}",
    ".ident-chip.block{color:var(--pink);border-color:rgba(var(--pink-rgb),.35)}",
    ".ident-note{font-size:10.5px;line-height:1.55;color:var(--dim);margin:5px 0}",
    ".ident-note b{color:var(--muted)}",
    ".ident-error{border-left:2px solid var(--pink);background:rgba(255,107,157,.07);color:var(--pink);font-size:10.5px;padding:6px 8px;margin:6px 0}",
    ".ident-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:6px 0 8px}",
    ".ident-controls label{display:flex;flex-direction:column;gap:3px;font:8.5px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim);flex:1 1 180px;min-width:150px}",
    ".ident-controls input,.ident-controls select{width:100%;font:11px var(--mono)}",
    ".ident-table-wrap{overflow:auto;max-height:330px;border:1px solid var(--line)}",
    ".ident-table{width:100%;border-collapse:collapse;font-size:10px}",
    ".ident-table th,.ident-table td{text-align:left;padding:4px 6px;border-bottom:1px solid var(--line);vertical-align:top}",
    ".ident-table th{position:sticky;top:0;background:var(--panel);color:var(--dim);font:8px var(--mono);letter-spacing:.1em;text-transform:uppercase}",
    ".ident-table td.mono{font-family:var(--mono)}",
    ".ident-table td.exact{color:var(--green);font-family:var(--mono)}",
    ".ident-table td.lossy{color:var(--amber);font-family:var(--mono)}",
    ".ident-table td.refused{color:var(--pink);font-family:var(--mono)}",
    ".ident-code{margin:4px 0 0;padding:6px 7px;border:1px solid var(--line);border-radius:3px;background:var(--bg2);color:var(--ink);font:10px/1.55 var(--mono);word-break:break-word;white-space:pre-wrap}",
    ".ident-matrix{display:grid;gap:3px;margin:5px 0 0;grid-template-columns:repeat(auto-fit,minmax(84px,1fr))}",
    ".ident-cell{border:1px solid var(--line);border-radius:2px;padding:3px 5px;font:10px var(--mono);color:var(--ink);background:rgba(94,242,255,.04)}",
    ".ident-cell span{display:block;font-size:8px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);word-break:break-all}",
    ".ident-cell.zero{color:var(--green);border-color:rgba(var(--green-rgb),.3)}",
    ".ident-cell.bad{color:var(--amber);border-color:rgba(var(--amber-rgb),.3)}",
    ".ident-open{border:1px solid var(--line);background:transparent;color:var(--cyan);font:9px var(--mono);border-radius:3px;padding:2px 5px;cursor:pointer;white-space:nowrap}",
    ".ident-open:hover,.ident-open:focus-visible{border-color:var(--cyan);outline:none}",
    ".ident-stale{color:var(--amber);font:9.5px var(--mono);margin-top:6px}"
  ].join("\n");
  function injectCss() {
    if (!document || document.getElementById("ident-panel-css")) return;
    var st = document.createElement("style");
    st.id = "ident-panel-css";
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  /* ------------------------------------------------------------------ markup */
  function modalHTML() {
    return '<div class="modal ident-modal" id="ident-modal" aria-hidden="true">' +
      '<div class="modal-scrim" data-ident-close></div>' +
      '<div class="modal-card ident-modal-card" role="dialog" aria-modal="true" aria-labelledby="ident-title">' +
      '<div class="modal-head"><div><div class="eyebrow">U3VE · EXACT SYMBOLIC CORE</div>' +
      '<h2 id="ident-title">' + esc(T("ident.title")) + '</h2></div>' +
      '<div class="ident-head-meta"><span class="tag" id="ident-src">—</span>' +
      '<button class="btn ghost" data-ident-close aria-label="' + esc(T("ident.close")) + '">✕</button></div></div>' +
      '<div class="modal-body">' +
      '<p class="ident-lead" id="ident-lead">' + esc(T("ident.lead")) + '</p>' +
      '<div class="ident-actions">' +
      '<button class="btn primary" id="ident-quick">' + esc(T("ident.quick")) + '</button>' +
      '<button class="btn ghost" id="ident-plan">' + esc(T("ident.plan")) + '</button>' +
      '<button class="btn ghost" id="ident-copy">' + esc(T("ident.copyVerdict")) + '</button>' +
      '<button class="btn ghost" id="ident-copy-canon">' + esc(T("ident.copyCanon")) + '</button>' +
      '<button class="btn ghost" id="ident-download">' + esc(T("ident.download")) + '</button>' +
      '<span class="ident-quiet" id="ident-quiet"></span></div>' +
      '<div class="ident-block" id="ident-verdict"></div>' +
      '<div class="ident-block" id="ident-canonical"></div>' +
      '<div class="ident-block" id="ident-focus"></div>' +
      '</div></div></div>';
  }

  /* ------------------------------------------------------------------ verdict blocks */
  var STATUS_KEY = {
    "certified": "ident.statusCertified", "certified-with-phantoms": "ident.statusCertifiedPhantoms",
    "finite-symmetry": "ident.statusFiniteSymmetry", "unidentifiable": "ident.statusUnidentifiable",
    "invisible": "ident.statusInvisible", "partially-undecidable": "ident.statusUndecidable",
    "not-assessable": "ident.statusNotAssessable"
  };
  function statusHTML(s) {
    var exactChip = s.exact
      ? '<span class="ident-chip ok">' + esc(T("ident.exactnessOk")) + '</span>'
      : '<span class="ident-chip bad">' + esc(T("ident.exactnessLower")) + '</span>';
    /* dataJacobian reports blocked columns as bare names, verdict() as {col}/{name} objects:
       accept both, and never print "?" for a name the kernel actually gave us. */
    var blocked = uniq((s.blocked || []).map(function (b) {
      if (typeof b === "string") return b;
      return (b && (b.name || b.col || b.symbol)) || "?";
    }));
    var html = '<h4>' + esc(T("ident.status")) + ' · <span class="ident-badge ' + esc(s.status) + '">' +
      esc(T(STATUS_KEY[s.status] || "ident.status")) + '</span></h4>' +
      '<p class="ident-note">' + esc(headlineText(s)) + '</p>' +
      '<div class="ident-kv">' +
      '<div>' + esc(T("ident.rankLabel")) + '<b>' + esc(String(s.rank)) + "/" + esc(String(s.needed)) + '</b></div>' +
      '<div>' + esc(T("ident.rowsLabel")) + '<b>' + esc(String(s.rows)) + '</b></div>' +
      (s.observations != null && s.observations !== s.rows
        ? '<div>' + esc(T("ident.pointsLabel")) + '<b>' + esc(String(s.observations)) + "×" +
          esc(String(s.formulas || "?")) + '</b></div>' : '') +
      '<div>' + esc(T("ident.resolvedLabel")) + '<b>' + esc(String(s.resolved.length)) + '</b></div>' +
      '<div>' + esc(T("ident.weakLabel")) + '<b>' + esc(String(s.weak.length)) + '</b></div>' +
      '<div>' + esc(T("ident.timeLabel")) + '<b>' + esc(String(s.timing.total_ms)) + ' ms</b></div>' +
      '</div><div class="ident-chips">' + exactChip +
      '<span class="ident-chip">' + esc(T("ident.obsRank", { rank: s.rank, needed: s.needed, rows: s.rows })) + '</span>' +
      '<span class="ident-chip ' + (s.stage === "verdict" ? "ok" : "bad") + '">' +
      esc(T(s.stage === "verdict" ? "ident.stageVerdict" : "ident.stageQuick")) + '</span>' +
      (s.disagreed ? '<span class="ident-chip bad">' + esc(T("ident.disagreed", { a: s.disagreed.quick, b: s.disagreed.verdict })) + '</span>' : "") +
      '</div>';
    if (blocked.length) {
      html += '<h5>' + esc(T("ident.blocked", { n: s.blocked.length })) + '</h5><div class="ident-chips">' +
        blocked.slice(0, MAX_BLOCKED).map(function (n) { return '<span class="ident-chip block">' + esc(n) + '</span>'; }).join("") +
        '</div>';
    }
    if (s.resolved.length || s.weak.length) {
      html += '<h5>' + esc(T("ident.resolvedLabel")) + ' · ' + esc(String(s.resolved.length)) + '</h5><div class="ident-chips">' +
        (s.resolved.length ? s.resolved.map(function (n) { return '<span class="ident-chip ok">' + esc(n) + '</span>'; }).join("")
          : '<span class="ident-chip">' + esc(T("ident.none")) + '</span>') + '</div>' +
        '<h5>' + esc(T("ident.weakLabel")) + ' · ' + esc(String(s.weak.length)) + '</h5><div class="ident-chips">' +
        (s.weak.length ? s.weak.map(function (n) { return '<span class="ident-chip bad">' + esc(n) + '</span>'; }).join("")
          : '<span class="ident-chip">' + esc(T("ident.none")) + '</span>') + '</div>';
    }
    return html;
  }
  function phantomsHTML(s) {
    if (!s.phantom.length) return "";
    var items = s.phantom.map(function (ph) {
      var ev = s.phantomProofs[ph.name];
      var proof;
      if (!ev) proof = esc(T("ident.proofMixed")) + ' · ' + esc(ph.proof || "");
      else if (ev.basis === "exact-zero") proof = '<span class="ident-probe"><b>0</b> · ' + esc(T("ident.proofExact")) + '</span>';
      else if (ev.basis === "contradicted") proof = '<span class="ident-probe bad"><b>≠0</b> · ' + esc(T("ident.proofContradicted")) + ' · ' + esc(String(ev.contradicted)) + '</span>';
      else if (ev.basis === "numeric-zero") proof = '<span class="ident-probe warn"><b>0</b> · ' + esc(T("ident.proofNumeric")) + ' · ' + esc(String(ev.probeZeros) + "/" + String(ev.probeRows)) + '</span>';
      else if (ev.basis === "unexamined") proof = '<span class="ident-probe bad">' + esc(T("ident.proofUnexamined")) + ' · ' + esc(String(ev.blocked + ev.refused)) + '</span>';
      else proof = '<span class="ident-probe bad">' + esc(T("ident.proofMixed")) + '</span>';
      var witness = ev && ev.observables ? T("ident.witness", { p: ph.name, n: ev.observables }) : T("ident.witnessNone");
      return '<li><span class="ident-name">' + esc(ph.name) + '</span> · ' + esc(witness) + ' · ' +
        esc(T("ident.proof")) + ': ' + proof + (ph.note ? ' <i>' + esc(ph.note) + '</i>' : "") + '</li>';
    }).join("");
    return '<h4>' + esc(T("ident.phantomTitle", { n: s.phantom.length })) + '</h4>' +
      '<p class="ident-note">' + esc(T("ident.phantomText")) + '</p><ul class="ident-list">' + items + '</ul>';
  }
  function symmetriesHTML(s) {
    if (!s.symmetries.length) return "";
    return '<h4>' + esc(T("ident.symTitle", { n: s.symmetries.length })) + '</h4>' +
      '<p class="ident-note">' + esc(T("ident.symText")) + '</p><ul class="ident-list">' +
      s.symmetries.map(function (x) {
        return '<li><span class="ident-name">' + esc(x.param) + '</span> ~ <i>' + esc(x.map) + '</i> · ' +
          esc(T(x.kind === "inverse" ? "ident.symInverse" : "ident.symNegation")) + '<br>' +
          esc(T("ident.orbit")) + ': [' + esc((x.orbit || []).map(function (o) { return String(o); }).join(", ")) + '] · ' +
          esc(T("ident.holds", { holds: x.holds, mentions: x.mentions })) + ' · ' +
          esc(T("ident.provedBy")) + ' ' + esc((x.proofs || []).join(", ")) + '</li>';
      }).join("") + '</ul>';
  }
  function undecidedHTML(s) {
    if (!s.undecided.length) return "";
    var atomOnly = s.undecided.every(function (u) { return u.reason !== "unparsable-rows"; });
    return '<h4>' + esc(T("ident.undecidedTitle", { n: s.undecided.length })) + '</h4>' +
      '<p class="ident-note">' + esc(T(atomOnly ? "ident.undecidedAtom" : "ident.undecidedText")) + '</p><ul class="ident-list">' +
      s.undecided.map(function (u) {
        var why = u.reason === "unparsable-rows"
          ? T("ident.undecidedRows", { unexamined: u.unexamined, rows: u.rows })
          : T("ident.undecidedText");
        return '<li><span class="ident-name">' + esc(u.name) + '</span> · ' + esc(why) + '</li>';
      }).join("") + '</ul>';
  }
  function planHTML(s) {
    var plan = s.plan;
    if (!plan || plan.ok === false) return "";
    var steps = (plan.steps || []).map(function (st) {
      return '<li>' + esc(T("ident.planMeasure", { add: st.add })) + ' · ' +
        esc(T("ident.planResolves", { n: st.gain, list: (st.resolves || []).join(", ") })) + ' · ' +
        esc(T("ident.planVia", { via: st.via || st.equation || "" })) + '</li>';
    }).join("");
    return '<h4>' + esc(T("ident.planTitle")) + ' · ' +
      esc(T("ident.planRank", { before: plan.rank_before, after: plan.rank_after, of: (plan.params || []).length })) + '</h4>' +
      '<p class="ident-note">' + esc(T(steps ? "ident.planText" : "ident.planNone")) + '</p>' +
      (steps ? '<ul class="ident-list">' + steps + '</ul>' : "") +
      (plan.note ? '<p class="ident-note"><b>' + esc(T("ident.planNote")) + ':</b> ' + esc(plan.note) + '</p>' : "") +
      ((plan.unresolved || []).length ? '<p class="ident-note">' + esc(T("ident.planUnresolved", { list: plan.unresolved.join(", ") })) + '</p>' : "");
  }

  /* ------------------------------------------------------------------ render */
  function renderHead() {
    var src = state.source;
    var tag = $("#ident-src");
    if (tag) {
      tag.textContent = T("ident.subject") + ": " +
        T(src.kind === "studio" ? "ident.sourceStudio" : src.kind === "model" ? "ident.sourceModel" : "ident.sourceNone") +
        (src.label ? " · " + src.label : "");
    }
    var quiet = $("#ident-quiet");
    if (quiet) {
      quiet.textContent = (U.Symbolic && U.Identification
        ? T("ident.modules") + ": symbolic ✓ · ident ✓"
        : T("ident.missingModules")) +
        (shown() ? " · " + T("ident.timeLabel") + " " + shown().timing.total_ms + " ms" : "");
    }
    var qb = $("#ident-quick");
    if (qb && !busy) qb.textContent = state.quick ? T("ident.quickAgain") : T("ident.quick");
    var pb = $("#ident-plan");
    if (pb && !busy) {
      pb.textContent = state.awaiting
        ? T("ident.planConfirm", { est: fmtMs(state.awaiting) })
        : state.analysis ? T("ident.planAgain") : T("ident.plan");
    }
    /* Every label below is set here rather than by data-i18n: the dictionary for these keys is a
       runtime add (assets/i18n.js does not know the panel), so the stand's own apply() cannot
       translate them. Without this the modal opens in English and stays there after a switch. */
    var trig = $("#btn-ident");
    if (trig) trig.textContent = T("ident.open");
    [["#ident-title", "ident.title"], ["#ident-lead", "ident.lead"], ["#ident-copy", "ident.copyVerdict"],
     ["#ident-copy-canon", "ident.copyCanon"], ["#ident-download", "ident.download"]].forEach(function (x) {
      var el = $(x[0]);
      if (el) el.textContent = T(x[1]);
    });
    var cl = $("[data-ident-close][aria-label]");
    if (cl) cl.setAttribute("aria-label", T("ident.close"));
  }
  /* What the panel may claim right now: the core verdict if it was asked for, else the quick
     layer, else nothing. Kept in one place so no block can mix two banks. */
  function shown() { return state.analysis || state.quick; }
  function fmtMs(ms) { return ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : ms + " ms"; }
  function renderVerdict() {
    var host = $("#ident-verdict");
    if (!host) return;
    if (!state.source.bank) { host.innerHTML = '<h4>' + esc(T("ident.status")) + '</h4><div class="ident-error">' + esc(T("ident.noBank")) + '</div>'; return; }
    if (!U.Symbolic || !U.Identification) { host.innerHTML = '<div class="ident-error">' + esc(T("ident.missingModules")) + '</div>'; return; }
    var s = shown();
    if (!s) {
      host.innerHTML = '<h4>' + esc(T("ident.status")) + '</h4>' +
        '<p class="ident-note">' + esc(T("ident.quick")) + '</p>';
      return;
    }
    host.innerHTML = statusHTML(s) + phantomsHTML(s) + symmetriesHTML(s) + undecidedHTML(s) +
      planHTML(s) + (s.stage === "quick" ? quickNote() : "") +
      (state.stale ? '<p class="ident-stale">' + esc(T("ident.stale")) + '</p>' : "");
  }
  /* The quick layer states what it did NOT do, so a user cannot read its badge as the core's
     verdict: the completion plan is the expensive part and it has not run yet. */
  function quickNote() {
    var c = state.planCost || {};
    return '<p class="ident-note">' + esc(T("ident.quickNote")) + '</p>' +
      '<div class="ident-chips">' +
      '<span class="ident-chip">' + esc(T("ident.identifyBudget", { rows: MAX_ROWS })) + '</span>' +
      (shown() && shown().rows > MAX_ROWS
        ? '<span class="ident-chip">' + esc(T("ident.rowsNote", { cap: MAX_ROWS, rows: shown().rows })) + '</span>' : "") +
      (c.ms ? '<span class="ident-chip ' + (c.ms > BUDGET_MS ? "bad" : "") + '">' +
        esc(T("ident.planCost", { est: fmtMs(c.ms), cands: c.candidates, passes: c.passes })) + '</span>' : "") +
      '</div>';
  }
  function renderCanonical() {
    var host = $("#ident-canonical");
    if (!host) return;
    if (!state.source.bank || !U.Symbolic) { host.innerHTML = ""; return; }
    var sv = survey(state.source.bank, state.filter);
    state.survey = sv;
    var rows = sv.shown.map(function (it) {
      var basis = !it.ok ? T("ident.refusedShort") : it.exact ? T("ident.exact") : T("ident.lossy") + (it.blocked ? " (" + it.blocked + ")" : "");
      var cls = !it.ok ? "refused" : it.exact ? "exact" : "lossy";
      return '<tr><td class="mono">' + esc(it.id) + '</td>' +
        '<td class="mono">' + esc(it.equation.slice(0, 96)) + '</td>' +
        '<td class="' + cls + '">' + esc(basis) + '</td>' +
        '<td class="mono">' + esc((it.canonical || it.error || "").slice(0, 140)) + '</td>' +
        '<td class="mono">' + esc((it.symbols || []).slice(0, 9).join(" ")) + '</td>' +
        '<td><button class="ident-open" type="button" data-ident-open="' + esc(it.id) + '">' + esc(T("ident.canonOpen")) + '</button></td></tr>';
    }).join("");
    host.innerHTML = '<h4>' + esc(T("ident.canonTitle")) + '</h4>' +
      '<p class="ident-note">' + esc(T("ident.canonText", { exact: sv.exact, lossy: sv.lossy, refused: sv.refused, shown: sv.shown.length, total: sv.total })) + '</p>' +
      '<div class="ident-controls"><label>' + esc(T("ident.canonSearch")) +
      '<input id="ident-filter" type="search" value="' + esc(state.filter) + '" placeholder="' + esc(T("ident.canonSearchPh")) +
      '" aria-label="' + esc(T("ident.canonSearch")) + '"/></label></div>' +
      (sv.items.length ? '<div class="ident-table-wrap"><table class="ident-table"><thead><tr>' +
        "<th>" + esc(T("ident.colId")) + "</th><th>" + esc(T("ident.colEquation")) + "</th><th>" + esc(T("ident.colBasis")) +
        "</th><th>" + esc(T("ident.colCanonical")) + "</th><th>" + esc(T("ident.colSymbols")) + "</th><th></th>" +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="ident-note">' + esc(T("ident.noBank")) + '</p>');
    var f = $("#ident-filter");
    if (f) f.addEventListener("input", function () {
      var pos = f.selectionStart == null ? f.value.length : f.selectionStart;
      state.filter = f.value;
      renderCanonical();
      var nf = $("#ident-filter");
      if (nf) { nf.focus(); nf.setSelectionRange(pos, pos); }
    });
    Array.prototype.forEach.call(host.querySelectorAll("[data-ident-open]"), function (btn) {
      btn.addEventListener("click", function () {
        state.focusId = btn.getAttribute("data-ident-open");
        state.focus = null;
        renderFocus();
        var fz = $("#ident-focus");
        if (fz && fz.scrollIntoView) fz.scrollIntoView({ block: "nearest" });
      });
    });
  }
  function jacHTML(f) {
    var row = (f.matrix && f.matrix[0]) || [];
    var blockedCols = Object.create(null);
    /* focus() reports blocked params as bare names, the core's verdict as objects: accept both. */
    (f.blocked || []).forEach(function (b) {
      var name = typeof b === "string" ? b : (b && (b.name || b.col || b.symbol));
      if (name) blockedCols[name] = (b && b.reason) || "blocked";
    });
    var cells = f.params.map(function (p, i) {
      var d = f.diffs[i] || {}, val = row[i], cls = "ident-cell", shown;
      if (d.error || blockedCols[p]) { cls += " bad"; shown = "!"; }
      else if (d.zero) { cls += " zero"; shown = "0"; }
      else shown = isFinite(val) ? String(Number(val.toPrecision(3))) : "•";
      var why = d.error ? T("ident.jacBlocked") + ": " + d.error
        : d.zero ? T("ident.jacZero")
        : !d.exact ? T("ident.jacUndecided")
        : T("ident.jacValue", { v: isFinite(val) ? val.toExponential(3) : "NaN" });
      return '<div class="' + cls + '" title="' + esc(why) + '"><span>' + esc(p) + '</span><b>' + esc(shown) + '</b></div>';
    }).join("");
    return '<h5>' + esc(T("ident.jacTitle")) + ' · ' + esc(T("ident.jacRowRank", { rank: f.rank, cols: f.params.length })) + '</h5>' +
      '<div class="ident-matrix">' + cells + '</div>';
  }
  function renderFocus() {
    var host = $("#ident-focus");
    if (!host) return;
    var bank = state.source.bank;
    if (!bank || !U.Symbolic || !U.Identification) { host.innerHTML = ""; return; }
    var sv = state.survey || survey(bank, "");
    state.survey = sv;
    var list = sv.items.filter(function (it) { return it.residual; });
    if (!list.length) { host.innerHTML = ""; return; }
    var id = state.focusId;
    if (!id || !list.some(function (it) { return it.id === id; })) id = list[0].id;
    state.focusId = id;
    var item = list.filter(function (it) { return it.id === id; })[0];
    if (!state.focus || state.focus.id !== id || state.focus.probeName !== state.probe) {
      var s = shown();
      var params = s && (s.resolved.length + s.weak.length) ? uniq(s.resolved.concat(s.weak))
        : U.Identification.paramNames(bank);
      var f = focus(bank, item.residual, params.slice(0, MAX_FOCUS_PARAMS), state.probe);
      f.id = id; f.probeName = state.probe; f.equation = item.equation;
      state.focus = f;
    }
    var fx = state.focus;
    host.innerHTML = '<h4>' + esc(T("ident.focusTitle")) + '</h4>' +
      '<p class="ident-note">' + esc(T("ident.focusText")) + '</p>' +
      '<div class="ident-controls"><label>' + esc(T("ident.focusPick")) +
      '<select id="ident-focus-pick" aria-label="' + esc(T("ident.focusPick")) + '">' +
      list.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === id ? " selected" : "") + ">" + esc(x.id) + " · " + esc(x.equation.slice(0, 46)) + '</option>'; }).join("") +
      '</select></label><label>' + esc(T("ident.focusProbe")) +
      '<select id="ident-focus-probe">' +
      ["default", "alt"].map(function (p) {
        return '<option value="' + p + '"' + (p === state.probe ? " selected" : "") + ">" + esc(T(p === "default" ? "ident.probeDefault" : "ident.probeAlt")) + '</option>';
      }).join("") + '</select></label></div>' +
      '<p class="ident-note"><b>' + esc(T("ident.equationLabel")) + ':</b> <code>' + esc(item.equation) + '</code></p>' +
      (fx.ok
        ? '<p class="ident-note"><b>' + esc(T("ident.canonicalForm")) + ':</b></p><pre class="ident-code">' + esc(fx.canonical) + '</pre>' +
          '<div class="ident-chips">' +
          '<span class="ident-chip">' + esc(T("ident.freeSymbols", { n: fx.symbols.length })) + ': ' + esc(fx.symbols.join(", ") || "—") + '</span>' +
          '<span class="ident-chip ' + (fx.atoms.length ? "bad" : "ok") + '">' +
          esc(fx.atoms.length ? T("ident.atoms", { n: fx.atoms.length }) + ": " + fx.atoms.join(" | ") : T("ident.atomsNone")) + '</span>' +
          '<span class="ident-chip ' + (fx.exact ? "ok" : "bad") + '">' + esc(fx.exact ? T("ident.exact") : T("ident.lossyNotes") + " · " + String(fx.lossy.length)) + '</span>' +
          '</div>' + jacHTML(fx)
        : '<div class="ident-error">' + esc(T("ident.refusedShort")) + ': ' + esc(fx.error || "") + '</div>');
    var pick = $("#ident-focus-pick");
    if (pick) pick.addEventListener("change", function () { state.focusId = pick.value; state.focus = null; renderFocus(); });
    var probe = $("#ident-focus-probe");
    if (probe) probe.addEventListener("change", function () { state.probe = probe.value; state.focus = null; renderFocus(); });
  }
  function renderAll() { renderHead(); renderVerdict(); renderCanonical(); renderFocus(); }

  /* ------------------------------------------------------------------ export / copy */
  function verdictJSON() {
    var sv = state.survey;
    var fx = state.focus;
    return {
      schema: "u3ve.ident-panel/1.0",
      source: { kind: state.source.kind, label: state.source.label, bank: state.source.bank ? {
        id: state.source.bank.id || "", title: state.source.bank.title || "",
        symbols: Object.keys(state.source.bank.symbols || {}).length,
        equations: (state.source.bank.equations || []).length,
        datasets: (state.source.bank.datasets || []).length } : null },
      verdict: state.analysis || null,
      rank_layer: state.quick ? { status: state.quick.status, rank: state.quick.rank, needed: state.quick.needed,
        rows: state.quick.rows, exact: state.quick.exact, observables: state.quick.observables,
        phantom: state.quick.phantom.map(function (p) { return p.name; }),
        phantom_proofs: state.quick.phantomProofs, symmetries: state.quick.symmetries.map(function (x) {
          return { param: x.param, map: x.map, kind: x.kind, orbit: x.orbit, proofs: x.proofs }; }),
        resolved: state.quick.resolved, weak: state.quick.weak, timing: state.quick.timing } : null,
      plan_cost_estimate: state.planCost || null,
      focus: fx && fx.ok ? {
        id: fx.id, equation: fx.equation || null, probe: fx.probe,
        canonical: fx.canonical, symbols: fx.symbols, atoms: fx.atoms, exact: fx.exact,
        lossy: (fx.lossy || []).map(function (l) { return { kind: l.kind, message: l.message || l.text || String(l) }; }),
        jacobian_row: fx.matrix, jacobian_exact: fx.jacExact, blocked: fx.blocked,
        rank: fx.rank, singular: fx.singular, parameters: fx.params, derivatives: fx.diffs
      } : null,
      canonical_survey: sv ? {
        total: sv.total, exact: sv.exact, lossy: sv.lossy, refused: sv.refused,
        items: sv.items.map(function (it) {
          return { id: it.id, canonical: it.canonical, error: it.error, symbols: it.symbols,
                   atoms: it.atoms, exact: it.exact, blocked: it.blocked };
        })
      } : null
    };
  }
  function canonText() {
    var sv = state.survey || (state.source.bank && U.Symbolic ? survey(state.source.bank, "") : null);
    if (!sv) return "";
    return sv.items.map(function (it) {
      return it.id + "\t" + (!it.ok ? "refused" : it.exact ? "exact" : "lossy") + "\t" +
        (it.canonical || it.error || "") + "\t[" + (it.symbols || []).join(" ") + "]" +
        (it.atoms.length ? "\tatoms:" + it.atoms.join("|") : "");
    }).join("\n");
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.left = "-1000px";
      document.body.appendChild(ta); ta.select();
      var done = !!document.execCommand("copy");
      ta.remove();
      return done;
    } catch (e) { return false; }
  }
  function copy(text, key) {
    var ok = function () { toast(T(key)); }, bad = function () { toast(T("ident.clipboardFailed")); };
    if (!text) { bad(); return; }
    try {
      if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok, function () { legacyCopy(text) ? ok() : bad(); });
      } else { legacyCopy(text) ? ok() : bad(); }
    } catch (e) { bad(); }
  }
  function downloadJSON() {
    var bank = state.source.bank;
    var name = ((bank && bank.id) || "bank") .replace(/[^a-zA-Z0-9._-]+/g, "-") + "-verdict.json";
    var blob = new Blob([JSON.stringify(verdictJSON(), null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    /* revoked on the next click of the panel, never by a timer: the module is held to the same
       no-timer rule as the exact core, and an unrevoked object URL dies with the document. */
    toast(T("ident.copied"));
  }

  /* ------------------------------------------------------------------ state */
  var state = { source: { bank: null, kind: "none", label: "" }, signature: "",
    quick: null, analysis: null, planCost: null,
    survey: null, focus: null, focusId: null, filter: "", probe: "default", stale: false, awaiting: 0 };
  var busy = false;

  function toast(msg) {
    if (U.App && U.App.toast) { U.App.toast(msg); return; }
    var t = $("#ident-toast") || $("#synth-toast");
    if (!t) return;
    t.textContent = msg;
    /* Auto-hide by animation, not by timer: the panel is held to the same no-Date, no-timer rule
       as the exact core, and a reflow-restart is deterministic across runs. */
    t.classList.remove("show", "ident-flash");
    void t.offsetWidth;
    t.classList.add("show", "ident-flash");
  }
  /* Re-read the bank; drop everything proved against a different bank. */
  function syncSource(prefer) {
    var src = resolveSource(prefer || state.prefer);
    var sig = bankSignature(src.bank);
    if (sig !== state.signature) {
      state.signature = sig;
      state.quick = null; state.analysis = null; state.survey = null; state.focus = null;
      state.focusId = null; state.stale = false; state.awaiting = 0; state.planCost = null;
    }
    state.source = src;
    state.prefer = src.kind === "none" ? state.prefer : src.kind;
    return src;
  }
  /* ---------------------------------------------------------------- actions
     runQuick — the bounded exact layer: phantoms, symmetry groups, the observation Jacobian and
                its pivot columns. Costs milliseconds to a few hundred on the banks in this stand,
                so opening the panel runs it automatically.
     runPlan  — the core verdict(), which adds the completion plan: (<=5 steps) x (<=40 candidates)
                exact Jacobians, i.e. 0.2 s on a 10-parameter node and ~7 s on a 20-formula one.
                Deliberate click; above budget the button states the measured cost and a second
                click is the consent. */
  function begin(btn) {
    busy = true;
    if (btn) { btn.disabled = true; btn.textContent = T("ident.computing"); }
  }
  function end(btn) {
    busy = false;
    state.awaiting = 0;
    if (btn) btn.disabled = false;
  }
  function runQuick(opts) {
    opts = opts || {};
    if (busy) return;
    var src = syncSource();
    if (!src.bank) { if (!opts.silent) toast(T("ident.noBank")); renderAll(); return; }
    if (!U.Symbolic || !U.Identification) { if (!opts.silent) toast(T("ident.missingModules")); renderAll(); return; }
    var btn = $("#ident-quick");
    begin(btn);
    /* One frame of yield so "computing" paints before the synchronous exact work runs. */
    requestAnimationFrame(function () {
      var err = null, res = null;
      try { res = quick(src.bank, { maxRows: MAX_ROWS }); }
      catch (e) { err = e && e.message ? e.message : String(e); }
      end(btn);
      if (err) { renderVerdictError(err); toast(T("ident.identifyFailed", { message: err })); renderHead(); return; }
      state.quick = res;
      state.analysis = null;            /* a deeper claim never outlives the layer under it */
      state.planCost = res.ok && res.rank < res.needed ? planCost(src.bank, res.live) : { ms: 0, passes: 0, candidates: 0 };
      state.focus = null;
      state.stale = bankSignature(resolveSource().bank) !== state.signature;
      renderAll();
    });
  }
  function runPlan() {
    if (busy) return;
    var src = syncSource();
    if (!src.bank) { toast(T("ident.noBank")); return; }
    if (!U.Symbolic || !U.Identification) { toast(T("ident.missingModules")); return; }
    if (!state.quick) { runQuick({ silent: true }); return; }   /* the plan needs the live list */
    var est = state.planCost ? state.planCost.ms : 0;
    /* The cost is stated instead of silently blocking: the second click is the consent. */
    if (est > BUDGET_MS && state.awaiting !== est) {
      state.awaiting = est;
      renderHead();
      toast(T("ident.planHint", { est: fmtMs(est) }));
      return;
    }
    var btn = $("#ident-plan");
    begin(btn);
    requestAnimationFrame(function () {
      var err = null, res = null;
      try { res = analyze(src.bank, { maxRows: MAX_ROWS }); }
      catch (e) { err = e && e.message ? e.message : String(e); }
      end(btn);
      if (err) { toast(T("ident.identifyFailed", { message: err })); renderHead(); return; }
      state.analysis = res;
      state.focus = null;
      state.stale = bankSignature(resolveSource().bank) !== state.signature;
      renderAll();
    });
  }
  /* A readable headline before the plan has run, built from the same numbers verdict() prints, so
     the quick badge cannot contradict the core — it only precedes it. */
  function headlineText(s) {
    if (s.headline) return s.headline;
    if (s.error === "no-observables") return T("ident.noObservables");
    if (s.error === "no-parameters") return T("ident.emptyParams");
    if (s.status === "invisible") return T("ident.headlineInvisible");
    if (s.status === "finite-symmetry") {
      return T("ident.symTitle", { n: s.symmetries.length }) + ": " +
        s.symmetries.slice(0, 3).map(function (x) { return x.param + " ~ " + x.map; }).join(", ");
    }
    if (s.status === "unidentifiable") {
      return T("ident.obsRank", { rank: s.rank, needed: s.needed, rows: s.rows }) + " · " +
        T("ident.weakLabel") + ": " + s.weak.slice(0, 8).join(", ") + (s.weak.length > 8 ? ", ..." : "");
    }
    if (s.status === "partially-undecidable") return T("ident.exactnessLower");
    if (s.status === "certified-with-phantoms") {
      return T("ident.statusCertified") + " · " + T("ident.phantomTitle", { n: s.phantom.length });
    }
    return T("ident.statusCertified");
  }
  function renderVerdictError(message) {
    var host = $("#ident-verdict");
    if (host) host.innerHTML = '<div class="ident-error">' + esc(T("ident.identifyFailed", { message: message })) + '</div>';
  }
  function open(prefer) {
    if (!mount()) return;
    syncSource(prefer);
    renderAll();
    var modal = $("#ident-modal");
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    /* Opening the panel proves the cheap layer: it costs milliseconds on every bank in this
       stand, so the user sees a real verdict instead of an empty modal. The plan stays a click. */
    runQuick({ silent: true });
    var btn = $("#ident-quick");
    if (btn) btn.focus();
  }
  function close() {
    var modal = $("#ident-modal");
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    var btn = $("#btn-ident");
    if (btn) btn.focus();
  }
  function bindModal() {
    var modal = $("#ident-modal");
    if (!modal || modal.dataset.bound) return;
    modal.dataset.bound = "1";
    modal.addEventListener("click", function (e) { if (e.target.closest("[data-ident-close]")) close(); });
    modal.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    on("#ident-quick", "click", function () { runQuick(); });
    on("#ident-plan", "click", runPlan);
    on("#ident-copy", "click", function () {
      if (!shown()) { toast(T("ident.noBank")); return; }
      copy(JSON.stringify(verdictJSON(), null, 2), "ident.copied");
    });
    on("#ident-copy-canon", "click", function () { copy(canonText(), "ident.copiedCanon"); });
    on("#ident-download", "click", downloadJSON);
  }
  function on(sel, evt, fn) {
    var el = $(sel);
    if (el) el.addEventListener(evt, fn);
  }
  /* The language select belongs to the page shell and is bound by i18n.js. Listening on document
     in the bubble phase runs after that handler (target → ancestors), so the panel repaints with
     the new language and needs no timer and no patch of the stand's own code. */
  function watchLocale() {
    if (typeof document === "undefined" || document.__identLocale) return;
    document.__identLocale = "1";
    document.addEventListener("change", function (e) {
      if (e.target && e.target.id === "locale-select") renderAll();
    });
    if (window.addEventListener) window.addEventListener("u3ve:locale", renderAll);
    /* The trigger label is set from this module, and mount() runs before i18n.init has picked the
       locale off the URL/storage. "load" is the last point at which the page shell is settled, so
       the header repaints there instead of guessing a delay. */
    if (window.addEventListener) window.addEventListener("load", renderHead);
  }
  /* Called on load and again after the app boots: index.html injects its topbar buttons
     statically, so the mount only needs the DOM; nothing here depends on App state. */
  function mount() {
    if (typeof document === "undefined" || !document.body) return null;
    addI18n();
    injectCss();
    if (!$("#ident-modal")) {
      var host = document.createElement("div");
      host.innerHTML = modalHTML();
      document.body.appendChild(host.firstChild);
    }
    bindModal();
    watchLocale();
    var host = $(".top-actions") || $(".synth-actions") || (document.body && document.body.firstChild);
    if (!$("#btn-ident") && host && host.appendChild) {
      var made = document.createElement("button");
      made.className = "btn ghost"; made.id = "btn-ident";
      made.type = "button";
      host.appendChild(made);
    }
    var btn = $("#btn-ident");
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () { open(); });
    }
    if (btn) btn.textContent = T("ident.open");
    return $("#ident-modal");
  }

  addI18n();
  if (typeof document !== "undefined" && document.readyState !== "loading") mount();
  else if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", mount);

  U.IdentificationPanel = {
    mount: mount, open: open, close: close, renderAll: renderAll,
    runQuick: runQuick, runPlan: runPlan, shown: shown,
    quick: quick, analyze: analyze, survey: survey, focus: focus, planCost: planCost,
    probes: probes, observationScope: observationScope, residualTexts: residualTexts,
    verdictJSON: verdictJSON, canonText: canonText,
    statusFor: statusFor, headlineText: headlineText, residualOf: residualOf,
    views: { modalHTML: modalHTML, statusHTML: statusHTML, phantomsHTML: phantomsHTML,
             symmetriesHTML: symmetriesHTML, planHTML: planHTML, quickNote: quickNote,
             undecidedHTML: undecidedHTML }, 
    bankFromModel: bankFromModel, resolveSource: resolveSource, normalizeBank: normalizeBank,
    state: state, strings: STR, addI18n: addI18n,
    limits: { maxRows: MAX_ROWS, maxEvidence: MAX_EVIDENCE, maxFocusParams: MAX_FOCUS_PARAMS, budgetMs: BUDGET_MS },
    version: PANEL_ID
  };
})(typeof window !== "undefined" ? window : globalThis);


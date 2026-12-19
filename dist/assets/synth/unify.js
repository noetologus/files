/* U3VE unifier — ЕДИНАЯ СИСТЕМА из банка формул (TZ V20 §3, schema u3ve.system/1.0).

   Школьный метод: читается текст, собираются банк переменных, банк значений и банк
   уравнений, и дальше решается СИСТЕМА. До v20 компилятор решал по одной форме за раз
   (compileCorpus): восемь вопросов вместо одного. Этот слой добавляет то, чего не
   хватало: группировку разрозненных записей в связные системы, склейку их строк в одну
   постановку и решение получившейся системы — тем же движком.

   Границы слоя (это контракт, а не комментарий):

   - Слой НЕ решает. Ответ отдаётся Problem.solveProblem — единственному месту, где живут
     сведение орфографий слотов (INV-3) и кап открытого индекса цели. Здесь нет ни своей
     канонизации, ни второго LP, ни собственной проверки индексов: форма с незакрытым
     индексом уходит в отказ с тем именем индекса, которое НАЗВАЛ движок, а не то, которое
     угадал унификатор (урок дефекта 4: коммит e058f7e, тест A3b).
   - Слой НЕ изобретает строк (INV-1). Система собирается склейкой LaTeX-текста на УРОВНЕ
     АВТОРСКИХ КУСКОВ постановки (binder + цель + s.t. + куски строк, как их видит
     splitStatement), а не ручным конструированием constraints[]. Компилятор перечитывает
     склейку сам, и любое число отчёта — из его чтения. Развёртка индексов случается ровно
     один раз: склейка уже развёрнутых constraints[i].tex той же французской формы даёт
     2541 строку вместо 1281 и ответ unbounded (замерено 15.12) — компилятор разворачивает
     авторский кусок "\sum_g \Delta P^g_1=\Delta P^{imb}_t" повторно.
   - Слой НЕ лечит распадение: две цели дают две системы; строка, не связанная с символами
     ни одной цели, остаётся видимой как orphan_rows; распад внутри решаемой системы
     публикуется (components_visible) так, как его видит унификатор, и рядом с тем, о чём
     сообщает сам движок (engine_components), — сверка, а не вторая реализация.
   - Слой НЕ сглаживает конфликт: равные (lhs, op) при разных ЧИСЛОВЫХ rhs — это
     contradiction, обе стороны уходят из системы (не last wins).
   - Слой НЕ пишет в банк (INV-5 / ADR-016): mergeBanks только сверяет числа; коллизию
     значения с именем решения по-прежнему разрешает solveProblem через shadowed_values.
   - Молчаливого dropout нет: каждая авторская строка входа получает ровно одну корзину
     покрытия, и равенство сумм проверено assert-ом внутри unify (coverage.broken, если нет).

   Область связности по умолчанию — УЗЕЛ (opts.scope:"node"): совпадение имён между узлами
   атласа есть гипотеза, а не факт (ту же оговорку несёт assets/synth/atlas-system.js),
   поэтому P_i двух узлов не становятся одной величиной, пока вызывающий явно не попросит
   scope:"atlas".

   Детерминизм: обход по отсортированным ключам, поля объектов задаются явно (pack), два
   прогона дают побайтно равный JSON (проверка U7 в tools/unify-check.js). */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.system/1.0";

  /* ------------------------------------------------------------ helpers */
  function str(x) { return x == null ? "" : String(x); }
  function cmpText(a, b) { a = str(a); b = str(b); return a < b ? -1 : a > b ? 1 : 0; }
  function sortedKeys(o) { return Object.keys(o || {}).sort(cmpText); }
  function isNum(x) { return typeof x === "number" && isFinite(x); }
  function ws(t) { return str(t).replace(/\s+/g, " ").trim(); }
  function cut(t, n) { t = ws(t); return t.length > n ? t.slice(0, n) + "…" : t; }
  function uniq(list) {
    var seen = Object.create(null), out = [];
    (list || []).forEach(function (x) { if (x !== "" && x != null && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out.sort(cmpText);
  }
  /* pack: поля в ЗАРАНЕЕ заданном порядке — порядок появления свойств не должен влиять
     на байты JSON (U7). */
  function pack(pairs) {
    var out = Object.create(null);
    pairs.forEach(function (p) { out[p[0]] = p[1]; });
    return out;
  }
  /* Ключ стороны строки: МНОЖЕСТВО токенов, а не текст. Перестановка множителей (A x и
     x A) смысл не меняет, а порядок токенов меняет. Сводка порядка — единственная
     нормализация, которую слой позволяет себе: сведения имён делает solveProblem (INV-3),
     здесь имена СРАВНИВАЮТСЯ, но никогда не ЗАМЕНЯЮТСЯ. */
  function keyOf(text) { return uniq(str(text).split(/[^A-Za-z0-9_]+/)).join("_"); }
  /* splitStatement оставляет в куске цели ведущие `\ `, `\quad`, запятые — снимается то,
     что не является математикой, а не то, что неудобно читать (INV-1) */
  function cleanObj(t) {
    t = ws(t);
    var re = /^(?:(?:\\\s)|(?:\\quad)|(?:,)|(?:~))+/;
    while (re.test(t)) t = ws(t.replace(re, ""));
    return t;
  }
  /* FNV-1a: стабилен между прогонами и машинами, зависимостей нет; нужен ровно для
     одного вопроса — «этот текст уже разобран?». */
  function texHash(tex) {
    var h = 0x811c9dc5, s = str(tex);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8);
  }
  /* Корень имени = имя без индексных сегментов: объявленной буквы множества и её значений.
     Отвечает на ОДИН вопрос: «говорят ли две записи об одном семействе» (кластеризация,
     отбор строк цели, сиротство). Числовые хвосты НЕ сбрасываются: P_1 и P_2 — разные
     величины, слить их значило бы нарушить INV-3. */
  function rootOf(name, drop) {
    var segs = str(name).toLowerCase().split("_"), kept = [];
    segs.forEach(function (s) {
      if (!s) return;
      if (drop && drop[s] === 1) return;
      kept.push(s);
    });
    /* имя из одних индексов (t, g): остаётся первый сегмент — иначе пустой корень
       совпал бы с пустым корнем любого такого же имени */
    return kept.length ? kept.join("_") : (segs.length ? segs[0] : "");
  }
  function keepSet(spec) {
    var o = Object.create(null);
    ((spec && spec.decisions) || []).forEach(function (d) {
      o[d.name] = 1;
      (d.slots || []).forEach(function (s) { o[s] = 1; });
    });
    return o;
  }
  function namesIn(P, text, keep) { return P.namesOf(str(text), keep || Object.create(null)); }
  function rootsOfText(P, text, drop, keep) {
    var out = [];
    namesIn(P, text, keep).forEach(function (n) { var r = rootOf(n, drop); if (r) out.push(r); });
    return out;
  }
  /* Символы АВТОРСКОГО TeX: сначала toAlgebra (примитив компилятора: `\Delta P^g_t` ->
     Delta_P_t_g), только потом namesOf. Иначе цель в TeX никогда не совпадёт со строкой в
     алгебре, и склейка не соберётся — сравнение имён обязано идти через читатель движка,
     а не через две разные tokenizer-правилы (INV-3, правило одной копии). */
  function sigsOfTex(P, tex, drop) {
    var names = [], alg = null;
    try { alg = P.toAlgebra(str(tex)); } catch (e) { alg = null; }
    if (alg && str(alg.expr).trim()) names = namesIn(P, alg.expr, Object.create(null));
    if (!names.length) names = namesIn(P, tex, Object.create(null));
    var out = [];
    names.forEach(function (n) { var k = sig(P, n, drop); if (k) out.push(k); });
    return uniq(out);
  }
  /* Авторский LaTeX-текст имени решения: `Delta_P_t_g` -> `\Delta P^g_t`. Нужен ОДИН раз —
     чтобы склеить постановку, которую перечитает компилятор; обратного разбора algebra->tex
     здесь нет и быть не может (см. пункт INV-1 в шапке). */
  function binderTex(name) {
    var segs = str(name).split("_").filter(Boolean);
    if (!segs.length) return "x";
    var head = segs[0] === "Delta" && segs.length > 1 ? "\\" + segs[0] + " " + segs[1] : "\\" + segs[0];
    var rest = segs.slice(segs[0] === "Delta" ? 2 : 1);
    return head + (rest.length ? "^{" + rest.join(",") + "}" : "");
  }

  /* ------------------------------------------------------ вход: банк формул */
  function nodesOf(input) {
    if (!input) return [];
    if (Array.isArray(input)) return input;
    if (Array.isArray(input.nodes)) return input.nodes;
    return [];
  }
  function nodeId(node) { return str(node && (node.i != null ? node.i : node.id)); }
  /* Тот же обход, что у compileCorpus: LaTeX-запись узла, а не структура ИСБ. */
  function texItems(node) {
    var m = node && node.math;
    if (!m) return [];
    if (typeof m === "string") return [ws(m)];
    if (Array.isArray(m)) return m.map(function (x) { return typeof x === "string" ? x : x && x.tex; }).filter(Boolean);
    return (m.items || []).map(function (x) { return typeof x === "string" ? x : x && x.tex; }).filter(Boolean);
  }

  /* ------------------------------------------------------- банк значений */
  /* Problem.bindValues читает банк как конверты u3ve.dataset (datasets / series / fields).
     Плоский value-bank атласа (values / declared / derived / assumed) ему не виден: замер
     15.12 — bound: 0 при 214 готовых числах, то есть система «не решается из-за чисел»,
     которых у неё на самом деле хватает. Здесь банк приводится к форме, которую движок
     УЖЕ умеет читать, — и дальше числа связывает ОДИН И ТОТ ЖЕ bindValues со своим
     provenance (via), а не копия его правил (INV-2: assumed остаётся подписанным).

     Конфликт слоёв (один символ — два числа) решается старшинством слоя
     values > declared > derived > assumed и ЗАПИСЫВАЕТСЯ в bank.clashes: «last wins»
     ТЗ §2 запрещает. */
  var LAYERS = ["values", "declared", "derived", "assumed"];
  function adaptBank(bank) {
    var out = pack([["datasets", []], ["clashes", []], ["assumed", []], ["scalars", Object.create(null)],
      /* единицы источника едут рядом со скалярами: bindValues пришивает unit к каждому
         связыванию (problem.js §6.6j), иначе «21802.905» приходит в постановку, где λ — цена,
         и никто не может это увидеть. Банк несёт unit в слое; терять его здесь — значит
         делать ложное связывание невидимым ровно тем способом, которым ТЗ это запрещала. */
      ["units", Object.create(null)],
      ["count", 0], ["native", false]]);
    if (!bank || typeof bank !== "object") return out;
    if (Array.isArray(bank) || bank.datasets || bank.series || bank.fields) {
      out.native = true;
      out.datasets = Array.isArray(bank) ? bank : (bank.datasets ? bank.datasets : [bank]);
      return out;
    }
    var series = Object.create(null);
    function offer(name, e, layer) {
      if (!name || !e) return;
      var v = isNum(e.value) ? e.value
        : (e.value != null && e.value !== "" && isNum(Number(e.value)) ? Number(e.value)
          : (isNum(e.rank) ? Number(e.rank) : null));      /* ordinal-ранг merit-order банка */
      if (layer === "assumed") out.assumed.push(name);
      if (v == null) return;
      if (name in series) {
        if (series[name].value !== v) {
          out.clashes.push(pack([["name", name], ["kept", series[name].value], ["kept_layer", series[name].layer],
            ["rejected", v], ["rejected_layer", layer],
            ["why", "один символ — два числа в разных слоях банка: взято старшее по измеренности, конфликт виден"]]));
        }
        return;
      }
      series[name] = pack([["value", v], ["layer", layer], ["unit", str(e.unit || "")]]);
    }
    LAYERS.forEach(function (layer) {
      var src = bank[layer];
      if (!src) return;
      if (Array.isArray(src)) {
        src.forEach(function (e, i) { offer(str(e && (e.name || e.id)) || ("row" + (i + 1)), e, layer); });
        return;
      }
      sortedKeys(src).forEach(function (k) { offer(k, src[k], layer); });
    });
    var names = sortedKeys(series);
    out.count = names.length;
    out.assumed = uniq(out.assumed);
    names.forEach(function (n) {
      out.scalars[n] = series[n].value;
      if (series[n].unit) out.units[n] = series[n].unit;
    });
    out.datasets = [pack([["id", "value-bank"],
      ["title", "value-bank, приведённый к конверту bindValues (u3ve.system/1.0)"],
      ["fields", []],
      ["series", names.map(function (n) {
        /* points:[{v:…}] — именно это читает scalarOfSeries (problem.js:3719); id = label =
           имя, потому что seriesName сворачивает их одной и той же раскладкой */
        return pack([["id", n], ["label", n], ["unit", series[n].unit],
          ["points", [pack([["v", series[n].value]])]]]);
      })]])];
    return out;
  }

  /* -------------------------------------- авторский текст → отношения (один разбор) */
  /* relationsOf — примитив компилятора: цепочка `-F<=Phi*x<=F` даёт ДВА отношения. Свой
     парсер TeX здесь не заводится: тот же toAlgebra, та же разметка отношений. */
  function pieceRels(P, cache, piece) {
    var key = texHash(piece);
    if (cache[key]) return cache[key];
    var out = [], alg = null;
    try { alg = P.toAlgebra(piece); } catch (e) { alg = null; }
    if (alg) {
      var rels = P.relationsOf(alg.expr), last = 0, sides = [];
      rels.forEach(function (rel) {
        sides.push({ lhs: ws(str(alg.expr).slice(last, rel.at)), op: rel.op });
        last = rel.at + rel.len;
      });
      var tail = ws(str(alg.expr).slice(last));
      sides.forEach(function (s, i) {
        var rhs = i + 1 < sides.length ? sides[i + 1].lhs : tail;
        if (s.lhs && rhs) out.push(pack([["lhs", s.lhs], ["op", s.op], ["rhs", rhs]]));
      });
    }
    cache[key] = out;
    return out;
  }
  function isNumeric(text) { return /^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)$/.test(ws(text)); }

  /* Запись без цели (тождество, определение) становится строкой банка. Если отношение
     одно и правая часть — число, это ОБЪЯВЛЕНИЕ ЗНАЧЕНИЯ (`c_1 = 2`), а не ограничение:
     ровно так школьная задача и читается. Число берётся из текста; сочинить его слой не
     вправе (INV-1). */
  function plainLine(P, cache, src) {
    var tex = ws(src.tex || src.text || "");
    var rels = (src.lhs && src.rhs && src.op)
      ? [pack([["lhs", ws(src.lhs)], ["op", str(src.op)], ["rhs", ws(src.rhs)]])]
      : pieceRels(P, cache, tex);
    var line = pack([["tex", tex], ["rels", rels], ["read", rels.length > 0], ["cause", ""], ["why", ""]]);
    if (!tex && !(src.lhs && src.rhs)) return null;
    if (!rels.length) {
      line.cause = tex ? "no-relation" : "no-record";
      line.why = tex
        ? "запись без отношения: ни строки, ни цели — она не утверждает ничего проверяемого"
        : "пустая запись банка";
      return line;
    }
    var value = null;
    if (rels.length === 1 && (rels[0].op === "=" || rels[0].op === "==")) {
      /* имена берём регуляркой, а не namesOf: `D = 10` — значение, а namesOf отбрасывает
         одиночную букву как индекс. Число обязано быть одиночным идентификатором с другой
         стороны, иначе это уравнение, а не объявление. */
      var ln = /^[A-Za-z][A-Za-z0-9_]*$/.exec(ws(rels[0].lhs));
      var rn = /^[A-Za-z][A-Za-z0-9_]*$/.exec(ws(rels[0].rhs));
      if (ln && isNumeric(rels[0].rhs)) value = pack([["name", ln[0]], ["value", Number(rels[0].rhs)]]);
      else if (rn && isNumeric(rels[0].lhs)) value = pack([["name", rn[0]], ["value", Number(rels[0].lhs)]]);
    }
    line.value = value;
    return line;
  }

  /* ====================================================== сбор (шаг 1) */
  /* Записи банка: `nodes[].math.items[].tex`, доменные тождества узла и переданный банк
     relations. Постановка компилируется ОДИН раз и хранит свой ProblemSpec; строки
     формы — это её авторские куски (splitStatement), а не constraints[]: см. шапку. */
  function collect(P, input, opts, ctx) {
    var forms = [], lines = [], unreadable = [], nodes = nodesOf(input);
    var only = null;
    if (Array.isArray(opts.nodes) && opts.nodes.length) {
      only = Object.create(null);
      opts.nodes.forEach(function (n) { only[str(n)] = 1; });
    }
    var seq = 0, records = 0;
    function addLine(rec) { rec.n = seq++; lines.push(rec); return rec; }

    /* Запись банка бывает ТРЕМЯ вещами, и различает их компилятор, а не regex слоя:
       (а) постановка с s.t. — isProblemStatement;
       (б) ЦЕЛЬ БЕЗ СТРОК (`\min_{x} cost`) — splitStatement даёт направление и binder, а
           compileProblem честно отвечает kind:"unknown" / not-a-decision-statement. Это не
           отказ: в школе цель и ограничения записаны РАЗНЫМИ строками, и унификатор собирает
           их вместе (шаг 4). Строки к ней придут из банка.
       (в) строка без цели — банк уравнений (plainLine). */
    function goalFragment(P, tex) {
      if (P.isProblemStatement(tex)) return null;
      var stmt;
      try { stmt = P.splitStatement(tex); } catch (e) { return null; }
      if (!stmt || !stmt.direction || !stmt.binder_group) return null;
      var obj = cleanObj(stmt.objectiveTex);
      if (!obj) return null;
      return pack([["sense", stmt.direction === "maximise" ? "max" : "min"],
        ["binder", ws(stmt.binder_group)], ["objectiveTex", obj]]);
    }
    function take(tex, node, sets, origin, formId) {
      tex = ws(tex);
      if (!tex) return null;
      records++;                       /* авторская запись банка — единица учёта §6.6 */
      if (P.isProblemStatement(tex)) {
        var spec = ctx.compile(tex, node, sets);
        var stmt = P.splitStatement(tex);
        var pieces = (stmt.constraints || []).map(ws).filter(Boolean);
        var defs = (stmt.definitions || []).map(ws).filter(Boolean);
        var form = pack([["id", node + "#" + forms.length], ["node", node], ["tex", tex], ["spec", spec],
          ["sets", sets], ["sense", stmt.direction === "maximise" ? "max" : "min"],
          ["binder", stmt.binder && stmt.binder.group ? ws(stmt.binder.group) : ""],
          ["objectiveTex", cleanObj(stmt.objectiveTex || "")], ["pieces", pieces], ["definitions", defs],
          ["nested", (stmt.nested || []).length], ["lines", []], ["basket", null]]);
        forms.push(form);
        defs.concat(pieces).forEach(function (p) {
          var line = addLine(pack([["n", 0], ["tex", p], ["node", node], ["formId", form.id],
            ["origin", "piece"], ["basket", null], ["piece_of", form.id]]));
          form.lines.push(line.n);
        });
        return form;
      }
      var frag = goalFragment(P, tex);
      if (frag) {
        /* формы-фрагменты НЕ компилируются: у них нет строк, и отказ компилятора на
           них известен заранее. Компилируется СКЛЕЙКА (шаг 5) — один раз, движком. */
        var gform = pack([["id", node + "#" + forms.length], ["node", node], ["tex", tex],
          ["spec", null], ["frag", true], ["sets", sets], ["sense", frag.sense],
          ["binder", frag.binder], ["objectiveTex", frag.objectiveTex],
          ["pieces", []], ["definitions", []], ["nested", 0], ["lines", []], ["basket", null]]);
        forms.push(gform);
        return gform;
      }
      var line = addLine(pack([["n", 0], ["tex", tex], ["node", node], ["formId", formId || ""],
        ["origin", origin || "plain"], ["basket", null]]));
      return line;
    }

    nodes.forEach(function (node) {
      var id = nodeId(node);
      if (!id || (only && !only[id])) return;
      var sets = ctx.setsFor(id);
      texItems(node).forEach(function (tex) { take(tex, id, sets, "math.items"); });
      var dom = node.domain || {};
      (dom.items || []).forEach(function (it) {
        take(ws(typeof it === "string" ? it : (it && it.tex) || ""), id, sets, "domain.items");
      });
      (dom.relations || dom.equations || []).forEach(function (r) {
        if (!r) return;
        if (r.lhs && r.rhs && r.op) {
          var line = addLine(pack([["n", 0], ["tex", ws(r.tex || (str(r.lhs) + " " + r.op + " " + r.rhs))],
            ["node", id], ["formId", ""], ["origin", "domain.relations"], ["basket", null],
            ["given", pack([["lhs", str(r.lhs)], ["op", str(r.op)], ["rhs", str(r.rhs)]])]]));
          void line;
          return;
        }
        take(ws(r.tex || ""), id, sets, "domain.relations");
      });
    });
    /* банк строк передан отдельно (relations payload'а или opts.relations) */
    var rels = (input && input.relations) || (ctx.bankArg && ctx.bankArg.relations) || opts.relations || [];
    rels.forEach(function (r) {
      if (!r || (only && !only[str(r.node)])) return;
      addLine(pack([["n", 0], ["tex", ws(r.tex || (str(r.lhs) + " " + str(r.op) + " " + str(r.rhs)))],
        ["node", str(r.node)], ["formId", ""], ["origin", "bank.relations"], ["basket", null],
        ["given", r.lhs && r.rhs ? pack([["lhs", str(r.lhs)], ["op", str(r.op)], ["rhs", str(r.rhs)]]) : null]]));
    });

    /* разбор строк: отношения, значения, корневые имена, читаемость */
    lines.forEach(function (l) {
      var parsed = plainLine(P, ctx.relCache, l.given ? l.given : { tex: l.tex });
      if (!parsed) {
        l.read = false; l.rels = []; l.value = null; l.cause = "empty-record";
        l.why = "пустая запись банка: ни отношения, ни цели";
        l.roots = [];
        unreadable.push(recordOf(l));
        return;
      }
      l.rels = parsed.rels; l.value = parsed.value || null;
      l.read = parsed.read; l.cause = parsed.cause; l.why = parsed.why;
      var roots = [];
      l.rels.forEach(function (r) {
        roots = roots.concat(rootsOfText(P, r.lhs, ctx.drop, Object.create(null)));
        roots = roots.concat(rootsOfText(P, r.rhs, ctx.drop, Object.create(null)));
      });
      l.roots = uniq(roots);
      if (!l.read) unreadable.push(recordOf(l));
    });

    function recordOf(l) {
      return pack([["tex", cut(l.tex, 200)], ["node", l.node], ["origin", l.origin],
        ["cause", l.cause], ["why", cut(l.why, 240)],
        ["fix", "do not invent the missing half: this line is reported, not solved"]]);
    }
    return pack([["forms", forms], ["lines", lines], ["unreadable", unreadable],
      ["records", records]]);
  }

  /* ============================================ кластеризация (шаг 3) */
  /* Вершина = форма или строка; ребро = общий корень символа (строки ∪ цель) либо общий
     слот. Внутри узла (scope "node") всё соединено по определению: две формулировки одного
     узла — одна задача, и разойти они могут только по целям (шаг 4). Формы без пересечений
     остаются отдельными системами: распад фиксируется, а не лечится дописыванием строк. */
  function sig(P, name, drop) {
    /* одна функция сравнения имён на весь слой: familyKey компилятора (тот же, что в
       сведениях слотов), вызванная СРАВНИТЬ, а не заменить: подмены имён здесь нет (INV-3) */
    var k = P.familyKey(str(name), drop || Object.create(null));
    return k || str(name).toLowerCase();
  }
  function tokensOf(sets) {
    var drop = Object.create(null);
    sortedKeys(sets || {}).forEach(function (k) {
      drop[k] = 1;
      (sets[k] || []).forEach(function (v) { drop[str(v)] = 1; });
    });
    return drop;
  }
  function mergeDrop() {
    var out = Object.create(null);
    for (var i = 0; i < arguments.length; i++) {
      var src = arguments[i] || {};
      sortedKeys(src).forEach(function (k) { out[k] = src[k]; });
    }
    return out;
  }
  function formDrop(P, f, base) {
    var own = Object.create(null);
    try { own = P.indexDrop(f.spec || { integrity: { index_sets: [] } }, f.sets); } catch (e) { own = Object.create(null); }
    return mergeDrop(base, own);
  }
  function formSigs(P, f, drop) {
    if (!f.spec) {
      /* фрагмент цели: его символы — binder и имена цели, прочитанные toAlgebra движка */
      return uniq(sigsOfTex(P, f.binder, drop).concat(sigsOfTex(P, f.objectiveTex, drop)));
    }
    var sp = f.spec, out = [];
    (sp.decisions || []).forEach(function (d) {
      out.push(sig(P, d.name, drop));
      (d.slots || []).forEach(function (s) { out.push(sig(P, s, drop)); });
    });
    out = out.concat(rootsOfText(P, (sp.objective || {}).expr || "", drop, keepSet(sp)));
    /* только ПРОЧИТАННЫЕ строки формы: то, что компилятор не прочитал, ещё ничего не
       утверждает — с него начинается отказ, а не связность */
    (sp.constraints || []).forEach(function (c) {
      if (!c.read) return;
      out = out.concat(rootsOfText(P, str(c.lhs) + " " + str(c.rhs), drop, keepSet(sp)));
    });
    return uniq(out.filter(Boolean));
  }
  function lineSigs(P, l, drop) {
    var out = [];
    (l.rels || []).forEach(function (r) {
      out = out.concat(rootsOfText(P, r.lhs, drop, Object.create(null)));
      out = out.concat(rootsOfText(P, r.rhs, drop, Object.create(null)));
    });
    return uniq(out);
  }

  function cluster(P, forms, lines, ctx, scope) {
    var parent = Object.create(null), owner = Object.create(null);
    function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
    function union(a, b) { var ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }
    var base = tokensOf(ctx.sets);
    /* drop узла: буквы и значения объявленных множеств + то, что сбрасывает компилятор
       для конкретной формы (unsized-индексы её собственных сумм) */
    forms.forEach(function (f) {
      var id = "F:" + f.id;
      parent[id] = id; owner[id] = f;
      f._id = id; f._drop = formDrop(P, f, base); f._sigs = formSigs(P, f, f._drop);
    });
    lines.forEach(function (l) {
      var id = "L:" + l.n;
      parent[id] = id; owner[id] = l;
      l._id = id; l._sigs = lineSigs(P, l, base);
    });
    /* Обход по отсортированным вершинам: состав кластеров не зависит от порядка входа.
       ОБЛАСТЬ СВЯЗНОСТИ: при scope "node" символ связывает только внутри узла. Общее имя
       `x_1` у двух узлов атласа не делает их одной задачей (совпадение имён между узлами —
       гипотеза, см. шапку и assets/synth/atlas-system.js): склейка чужих строк в одну систему
       дала бы ответ, которого ни один автор не просил, — это и есть ложный optimal.
       scope:"atlas" убирает префикс: тогда банк связывается по всему атласу. */
    var bySig = Object.create(null);
    sortedKeys(owner).forEach(function (id) {
      var rec = owner[id], sigs = rec._sigs || [];
      var ns = scope === "atlas" ? "" : str(rec.node) + "|";
      if (id.indexOf("F:") === 0) {
        /* строка формы принадлежит ей по определению */
        (rec.lines || []).forEach(function (n) { union(id, "L:" + n); });
      }
      sigs.forEach(function (sg) {
        if (!sg) return;
        var k = ns + sg;
        if (bySig[k]) union(bySig[k], id); else bySig[k] = id;
      });
    });
    if (scope === "node") {
      var byNode = Object.create(null);
      forms.forEach(function (f) { (byNode[f.node] = byNode[f.node] || []).push(f._id); });
      lines.forEach(function (l) { (byNode[l.node] = byNode[l.node] || []).push(l._id); });
      sortedKeys(byNode).forEach(function (k) {
        var list = byNode[k];
        for (var i = 1; i < list.length; i++) union(list[0], list[i]);
      });
    }
    var groups = Object.create(null);
    sortedKeys(owner).forEach(function (id) {
      var r = find(id);
      if (!groups[r]) groups[r] = pack([["key", r], ["forms", []], ["lines", []]]);
      if (id.indexOf("F:") === 0) groups[r].forms.push(owner[id]); else groups[r].lines.push(owner[id]);
    });
    return sortedKeys(groups).map(function (k) {
      var g = groups[k];
      g.forms.sort(function (a, b) { return cmpText(a.id, b.id); });
      g.lines.sort(function (a, b) { return a.n - b.n; });
      /* drop кластера: объединение сбросов всех его форм, чтобы `p_it` и `P_t_1`
         сравнивались как одна семья (`it` компилятор регистрирует только в indexDrop формы) */
      var drop = base;
      g.forms.forEach(function (f) { drop = mergeDrop(drop, f._drop); });
      g.drop = drop;
      g.lines.forEach(function (l) { l._sigs = lineSigs(P, l, drop); });
      g.order = g.forms.length ? g.forms[0].id : "L:" + g.lines[0].n;
      g.nodes = uniq(g.forms.map(function (f) { return f.node; })
        .concat(g.lines.map(function (l) { return l.node; })));
      return g;
    }).sort(function (a, b) { return cmpText(a.order, b.order); });
  }

  /* ============================================ сборка системы (шаг 4) */
  /* Значения, объявленные автором отдельной строкой (`c_1 = 2`), и конфликты чисел
     ищутся по всему кластеру до склейки: школьник сначала выписывает данные, потом
     решает. Конфликт (одна lhs и одно отношение — два разных числа) выбивает ОБЕ
     строки; `last wins` запрещён (ТЗ §2). */
  function assembleCluster(P, g, ctx) {
    var drop = g.drop, values = Object.create(null), clashes = [];
    var defs = Object.create(null), relIndex = Object.create(null);

    /* (0) значения из текста */
    g.lines.forEach(function (l) {
      if (!l.read || !l.value) return;
      var name = l.value.name, v = l.value.value;
      var slotHit = "";
      g.forms.forEach(function (f) {
        /* формы-фрагменты (цель без строк) решений ещё не имеют: слот назовёт склейка */
        ((f.spec && f.spec.decisions) || []).forEach(function (d) {
          if (sig(P, d.name, drop) === sig(P, name, drop) ||
            (d.slots || []).some(function (s) { return sig(P, s, drop) === sig(P, name, drop); })) slotHit = d.name;
        });
      });
      if (slotHit) {
        /* ЧИСЛО против ИМЕНИ РЕШЕНИЯ: `P_1 = 5` в задаче, где P_1 — слот, — это ограничение,
           а не объявление данных. Слой НЕ подставляет и НЕ решает за автора (INV-5): строка
           остаётся кандидатом в ограничения, а коллизия видна в collisions. Подстановку
           значения в имя решения отсекает движок своим shadowed_values. */
        l.value = null;
        l.collides = slotHit;
        return;
      }
      if (name in values && values[name] !== v) {
        clashes.push(pack([["lhs", name], ["op", "="], ["values", [values[name], v].sort(function (a, b) { return a - b; })],
          ["provenance", uniq([defs[name] ? defs[name].origin : "", l.formId || l.origin])],
          ["why", "имя объявлено дважды с разными числами: ни одно не подставлено"]]));
        l.contradiction = true;
        if (defs[name]) defs[name].line.contradiction = true;
        return;
      }
      values[name] = v;
      defs[name] = pack([["value", v], ["line", l], ["origin", l.formId || l.origin]]);
      l.basket = "value";
    });

    /* (1) конфликты ограничений: равные (lhs, op) при разных числовых rhs */
    /* банк строк кластера: что можно ПРИСОЧИНЯТЬ к цели. Куски самой постановки остаются
       в g.lines (их корзина — own-piece через form.lines), но сюда не зовутся повторно:
       строка, записанная внутри `s.t.`, уже принадлежит своей форме, и второе приглашение
       удвоило бы и систему, и покрытие */
    var bank = g.lines.filter(function (l) {
      return l.read && !l.value && l.basket !== "value" && !l.piece_of;
    });
    bank.forEach(function (l) {
      (l.rels || []).forEach(function (r) {
        if (!isNumeric(r.rhs)) return;
        var k = keyOf(r.lhs) + "|" + r.op;
        var e = relIndex[k];
        if (!e) {
          relIndex[k] = pack([["lhs", r.lhs], ["op", r.op], ["value", Number(r.rhs)],
            ["lines", [l]], ["values", [Number(r.rhs)]], ["origin", [l.formId || l.origin]]]);
          return;
        }
        if (e.values.indexOf(Number(r.rhs)) >= 0) { e.lines.push(l); return; }   /* дубль, не конфликт */
        e.values.push(Number(r.rhs));
        e.lines.push(l);
        e.clash = true;
      });
    });
    sortedKeys(relIndex).forEach(function (k) {
      var e = relIndex[k];
      if (!e.clash) return;
      e.lines.forEach(function (l) { l.contradiction = true; });
      clashes.push(pack([
        ["lhs", cut(e.lhs, 90)], ["op", e.op],
        ["values", e.values.slice().sort(function (a, b) { return a - b; })],
        ["rows_affected", e.lines.length],
        ["provenance", uniq(e.lines.map(function (l) { return l.formId || l.origin; }))],
        ["why", "одна левая часть и одно отношение объявлены с разными числами: обе строки вне системы"]]));
    });

    /* (2) admits: формы, из которых вообще можно строить систему */
    var rejected = [];
    g.forms.forEach(function (f) {
      var sp = f.spec;
      f._sigs = f._sigs || formSigs(P, f, drop);
      if (!sp) {
        /* fragment-goal: нет ни строки, ни решения — но цель есть, и она связывается
           с банком строк по корням имён (шаг 5 её и компилирует) */
        f._goal = uniq(f._sigs);
        return;
      }
      f._goal = uniq(rootsOfText(P, str(f.objectiveTex), drop, keepSet(sp))
        .concat(sigsOfTex(P, str(f.objectiveTex), drop))
        .concat((sp.decisions || []).map(function (d) { return sig(P, d.name, drop); }))
        .concat(rootsOfText(P, (sp.objective || {}).expr || "", drop, keepSet(sp))).filter(Boolean));
      var cause = "", why = "", names = [];
      if (!sp.kind || sp.kind === "unknown") {
        var un = (sp.integrity || {}).unresolved || [];
        cause = "form-" + (uniq(un.map(function (u) { return u.cause; }))[0] || "no-kind");
        why = (un[0] || {}).why || "the statement did not compile into a problem";
        names = sp.unsized_indices || [];
      } else if (!f.objectiveTex) {
        cause = "no-objective-expression";
        why = "binder и строки есть, цели нет: допустимое множество — не решение";
      } else {
        /* кап открытого индекса цели спрашиваем У ДВИЖКА, своими словами: имя индекса
           обязан назвать компилятор, а не regex унификатора (дефект 4) */
        var probe = null;
        /* ЕДИНСТВЕННАЯ точка обращения к решателю — solve1 ниже (правило одной копии,
           INV-3): и проба цели, и решение системы идут через неё, так что второго пути
           к решателю у слоя нет физически */
        try { probe = solve1(P, sp, { values: mergeDropValues(values, ctx.values), indexSets: f.sets }); }
        catch (e) { probe = null; }
        var msg = str(probe && probe.status === "not-compiled" ? probe.infeasible_reason : "");
        if (/leaves the index/.test(msg)) {
          cause = "objective-index-open";
          why = cut(msg, 260);
          names = openIndexes(msg);
        }
      }
      if (!cause) return;
      f.basket = "refused-form";
      f.refused = pack([["cause", cause], ["why", cut(why, 260)], ["index", uniq((names || []).map(str))]]);
      rejected.push(formRefusal(P, f));
      (f.lines || []).forEach(function (n) {
        var l = ctx.lineAt[n];
        if (l && !l.basket) l.basket = "refused-form";
      });
    });

    /* (3) цели: одна система = одна цель; min и max на общих слотах = две системы */
    var goals = Object.create(null);
    g.forms.forEach(function (f) {
      if (f.basket === "refused-form") return;
      var k = f.sense + "|" + f.objectiveTex;
      if (!goals[k]) goals[k] = pack([["sense", f.sense], ["objectiveTex", f.objectiveTex],
        ["forms", []], ["nodes", []], ["goal", []], ["binder", ""], ["decision", ""], ["sets", Object.create(null)]]);
      var G = goals[k];
      G.forms.push(f);
      G.nodes = uniq(G.nodes.concat([f.node]));
      G.goal = uniq(G.goal.concat(f._goal));
      if (!G.binder) {
        G.binder = f.binder ? "\\min_{" + f.binder + "}"
          : "\\min_{" + binderTex(((f.spec.decisions || [])[0] || {}).name || "x") + "}";
        if (f.sense === "max") G.binder = "\\max_{" + (f.binder || binderTex(((f.spec.decisions || [])[0] || {}).name || "x")) + "}";
        var dd = ((f.spec && f.spec.decisions) || [])[0];
        if (dd) G.decision = dd.name;
        else {
          var bn = namesIn(P, f.binder, Object.create(null));
          G.decision = bn[0] || str(f.binder).replace(/[^A-Za-z0-9_]+/g, "_");
        }
      }
      Object.assign(G.sets, f.sets);
    });
    return pack([["values", values], ["defs", Object.keys(defs).sort(cmpText).length],
      ["clashes", clashes], ["rejected", rejected], ["bank", bank], ["goals", goals]]);
  }
  function mergeDropValues(a, b) {
    var out = Object.create(null);
    Object.assign(out, a || {}, b || {});
    return out;
  }
  function formRefusal(P, f) {
    /* `index` называется ТОЛЬКО когда причина про индекс: unsized_indices, приведённые под
       cause "absolute-value", читались бы как выдумка — индекс там ни при чём (INV-1) */
    var named = /index/.test(f.refused.cause) ? f.refused.index : [];
    return pack([
      ["tex", cut(f.tex, 200)], ["node", f.node], ["member", f.id],
      ["cause", f.refused.cause], ["why", f.refused.why], ["index", named],
      ["rows", (f.lines || []).length], ["kind_of", "form"],
      ["kind", f.spec ? f.spec.kind : "fragment"],
      ["fix", fixHint(f.refused.cause, named)]]);
  }
  function fixHint(cause, names) {
    var n = uniq((names || []).map(str));
    if (n.length && /index/.test(cause)) {
      return "enumerate the index `" + n[0] + "` in the objective (\\sum_{" + n[0] + "} ...) or supply an index set for it";
    }
    if (/unbound/.test(cause)) return "give the named parameter a value in the bank (data/value-bank.json) or declare it";
    if (/MILP|discrete/.test(cause)) return "the stand ships no branch-and-bound: relax the domain or model the commitment elsewhere (R7)";
    if (/columns/.test(cause)) return "shrink an index set (fewer units or periods): a connected system is refused rather than truncated";
    if (/not-a-decision-statement|no-objective|no-kind|no-statement/.test(cause)) return "this record is an identity or a definition: it belongs to the bank of rows, not to a goal";
    if (/component/.test(cause)) return "the system fell into independent parts and one of them does not solve: fix that part instead of averaging the answer";
    return "the compiler refused this construct; the cause above names what to change";
  }

  /* ==================================================== склейка и решение (шаг 5) */
  function overlaps(a, b) {
    for (var i = 0; i < (a || []).length; i++) if ((b || []).indexOf(a[i]) >= 0) return true;
    return false;
  }
  /* Распад, видимый СЛОЮ: union-find по СЛОТАМ прочитанных строк склеенной постановки.
     Две разные вещи, и путать их дорого:
       · sig (familyKey движка со сбросом индексов) — СЕМЕЙСТВО имени: годится спросить
         «эта строка про ту же величину, что и цель?», но Delta_P_1_1 и Delta_P_5_7 сворачиваются
         в один ключ, и система из 21 несвязанной задачи выглядит одной;
       · точное имя слота (foldParamName движка) — КОЛОНКА: им и кластеризуется распад.
     Оба правила взяты у компилятора, своей раскладки имён здесь нет (INV-3). Это НЕ копия
     решателя: вопрос «на сколько несвязанных задач развалился банк» задаётся структуре, когда
     решатель отказал раньше, чем разобрал таблицу, — чтобы отказ можно было назвать частями.
     Ответ движка публикуется рядом (engine-числа) и не подменяется. */
  function slotKeys(P, spec) {
    var o = Object.create(null);
    (P.slotNames(spec) || []).forEach(function (n) { o[P.foldParamName(n)] = 1; });
    return o;
  }
  function rowSlots(P, slots, lhs, rhs) {
    var out = [];
    namesIn(P, str(lhs) + " " + str(rhs), Object.create(null)).forEach(function (n) {
      var k = P.foldParamName(n);
      if (slots[k]) out.push(k);
    });
    return out;
  }
  function clusterSlots(P, spec) {
    var slots = slotKeys(P, spec), keys = sortedKeys(slots);
    var parent = Object.create(null);
    keys.forEach(function (k) { parent[k] = k; });
    function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
    (spec.constraints || []).forEach(function (c) {
      if (!c.read) return;
      var hit = rowSlots(P, slots, c.lhs, c.rhs);
      for (var i = 1; i < hit.length; i++) {
        var ra = find(hit[0]), rb = find(hit[i]);
        if (ra !== rb) parent[rb] = ra;
      }
    });
    var groups = Object.create(null);
    keys.forEach(function (k) { var r = find(k); (groups[r] = groups[r] || []).push(k); });
    var sizes = sortedKeys(groups).map(function (k) { return groups[k].length; });
    return pack([["components", sizes.length], ["columns", keys.length],
      ["largest", sizes.reduce(function (a, b) { return Math.max(a, b); }, 0)]]);
  }

  /* Значения системы: банк (через bindValues, его provenance) + числа, объявленные
     автором в тексте. Коллизию имени решения с числом решает движок (shadowed_values). */
  function bindSystem(P, spec, ctx, sets, textValues) {
    var base = mergeDropValues(ctx.scalars, mergeDropValues(textValues, ctx.declared));
    var report = pack([["params", 0], ["bound", 0], ["candidates", 0], ["missing", 0], ["bank_rows", 0]]);
    var bound = [];
    if (ctx.adapted.datasets.length && typeof P.bindValues === "function") {
      try {
        var bv = P.bindValues(spec, ctx.adapted.datasets,
          { indexSets: sets, values: base, declare: ctx.opts.declare, times: ctx.opts.times,
            units: ctx.adapted.units || {} });
        Object.assign(base, bv.values || {});
        report = bv.report; bound = bv.bound || [];
      } catch (e) { /* банк прочитан не был — причина видна в report и в needs системы */ }
    }
    return pack([["values", base], ["report", report], ["bound", bound]]);
  }

  /* Имя открытого индекса и причина берётся СЛОВАМИ ДВИЖКА: сообщение solveProblem —
     единственный источник (самостоятельный regex по TeX — это вторая копия правила,
     а дефект №4 жил именно в такой копии). */
  function openIndexes(msg) {
    var m = /leaves the index ([^ ]+) open/.exec(str(msg));
    if (!m) return [];
    return uniq(m[1].split(",").map(function (x) { return x.replace(/[^A-Za-z0-9_]/g, ""); }).filter(Boolean));
  }
  function systemCause(res) {
    var msg = str(res && res.infeasible_reason);
    if (/leaves the index/.test(msg)) return "objective-index-open";
    if (/unbound parameter/.test(msg)) return "unbound-parameters";
    if (/index/.test(msg)) return "index-" + (uniq(openIndexes(msg))[0] || "open");
    return str((res && res.status) || "not-compiled");
  }
  function needsOf(spec, res, assumedSet) {
    var needs = [], seen = Object.create(null);
    var msg = str(res && res.infeasible_reason || "");
    var named = [];
    var m = /unbound parameter\(s\): ([^—]+)—/.exec(msg);
    if (m) named = m[1].split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    named = named.concat(openIndexes(msg));
    named.forEach(function (n) {
      if (seen[n]) return;
      seen[n] = 1;
      needs.push(pack([["name", n], ["why", "no value in bank"], ["fix", assumedSet[n] ? "the value exists but is assumed: measure it" : "declare or measure this name"],
        ["assumed", !!assumedSet[n]]]));
    });
    (spec.parameters || []).forEach(function (p) {
      if (seen[p.name] || isNum(p.value)) return;
      seen[p.name] = 1;
      needs.push(pack([["name", p.name], ["why", str(p.role) === "cost" ? "a cost coefficient the bank has not declared" : "no value in bank"],
        ["fix", "declare or measure this name"], ["assumed", !!assumedSet[p.name]]]));
    });
    return needs.sort(function (a, b) { return cmpText(a.name, b.name); }).slice(0, 24);
  }

  /* ЕДИНСТВЕННЫЙ вход в решатель (TZ §3 шаг 5, INV-3): и проба каждой цели, и решение
   * каждой собранной системы идут через эту строку. Обёртка намеренно тонкая — она ничего
   * не добавляет к решению; гейт U0 краснеет, если в файле появится второй `P.solveProblem`. */
  function solve1(P, spec, opts) { return P.solveProblem(spec, opts); }

  function buildSystem(P, ctx, g, asm, G, id, nodeHint) {
    var goalSet = G.goal;
    /* Строки системы = КУСКИ ЕЁ СОБСТВЕННЫХ постановок (то, что автор записал после s.t.)
       плюс строки банка, называющие символ цели. Банк (asm.bank) чужие куски не содержит —
       иначе одна и та же строка вошла бы второй раз и удвоила покрытие.
       Строка имеет ПРАВО войти в несколько систем: min и max на одном банке — две задачи,
       а не одна усреднённая, и второй цели нечего было бы строить, забери первая строку
       эксклюзивно. Корзина при этом остаётся одна (покрытие считает строки), остальные
       участия видны в shared. */
    var own = [];
    G.forms.forEach(function (f) {
      (f.lines || []).forEach(function (n) {
        var l = ctx.lineAt[n];
        if (l && !l.contradiction && !l.value) own.push(l);
      });
    });
    var mine = own.concat(asm.bank.filter(function (l) {
      return !l.contradiction && (!l.basket || l.basket === "system") && overlaps(l._sigs, goalSet);
    }));
    if (!mine.length) {
      return pack([["kind", "refusal"], ["refusal", pack([
        ["tex", cut((G.forms[0] || {}).tex || G.objectiveTex, 200)], ["node", nodeHint],
        ["member", uniq(G.forms.map(function (f) { return f.id; }))],
        ["cause", "goal-without-rows"],
        ["why", "ни одна прочитанная строка банка не называет символ этой цели: оптимизировать нечего"],
        ["index", []], ["rows", 0], ["kind_of", "goal"],
        ["fix", "write the row that bounds this decision, or name the quantity the rows already speak"]])]]);
    }
    /* дедуп авторских кусков (одинаковый текст — одна строка), provenance накапливается */
    var seenPiece = Object.create(null), pieces = [], provenance = [];
    mine.forEach(function (l) {
      if (seenPiece[l.tex]) { l.basket = "system"; return; }
      seenPiece[l.tex] = 1;
      pieces.push(l.tex);
      provenance.push(l.formId || l.origin);
      l.basket = "system";
      l.system = id;
    });
    var tex = G.binder + "\\ " + G.objectiveTex + " \\quad\\text{s.t.}\\quad " + pieces.join(", ");
    var sets = G.sets;
    var spec = ctx.compile(tex, nodeHint, sets);
    var res = null, bind = null;
    if (ctx.opts.solve === false) {
      /* режим «только структура»: система собрана и прочитана, но не решается — панель
         показывает это отдельно, а не выдаёт прочитанное за ответ */
      res = pack([["status", "not-solved"],
        ["infeasible_reason", "solve:false — отчёт структурный, решение не запрошено"]]);
    } else if (spec.kind === "unknown") {
      var un = (spec.integrity || {}).unresolved || [];
      res = pack([["status", "not-compiled"],
        ["infeasible_reason", cut((un[0] || {}).cause || "the glued statement did not compile", 200)],
        ["why", cut((un[0] || {}).why || "", 200)]]);
    } else {
      bind = bindSystem(P, spec, ctx, sets, asm.values);
      try {
        res = solve1(P, spec, { values: bind.values, indexSets: sets });
      } catch (e) {
        res = pack([["status", "not-compiled"], ["infeasible_reason", cut("solveProblem threw: " + str(e && e.message), 160)]]);
      }
    }
    var solved = !!(res && (res.status === "optimal" || res.status === "optimal-under-reading"));
    /* корзина назначается ОДИН раз: строка, общая для min и max, принадлежит первой
       системе, а её участие во второй видно в shared_systems. Если в одной из систем
       строка решена — она в rows_read: покрытие считает строки, а не попытки. */
    mine.forEach(function (l) {
      if (!l.basket) { l.basket = "system"; l.system = id; l.solved = solved; return; }
      if (l.basket === "system") {
        (l.shared_systems = l.shared_systems || []).push(id);
        if (solved) l.solved = true;
      }
    });
    var drop = g.drop;
    /* распад считается ТОЛЬКО когда движок не смог его посчитать сам: решённая система
       приносит decomposition из solveProblem, и второй копией её пересказывать нечего */
    var vis = (res && res.decomposition)
      ? pack([["components", res.decomposition.components], ["columns", res.decomposition.columns_total],
        ["largest", (res.decomposition.per_component || []).reduce(function (a, c) { return Math.max(a, c.columns || 0); }, 0)]])
      : clusterSlots(P, spec);
    var duals = (res && res.duals) || Object.create(null);
    var nzDuals = sortedKeys(duals).filter(function (k) { return Math.abs(Number(duals[k])) > 1e-9; });
    var sol = (res && res.solution) || Object.create(null);
    var nzSol = sortedKeys(sol).filter(function (k) { return Math.abs(Number(sol[k])) > 1e-9; });
    var assumedUsed = [];
    ((bind && bind.bound) || []).forEach(function (b) {
      if (b && ctx.assumed[b.name]) assumedUsed.push(b.name);
    });
    assumedUsed = uniq(assumedUsed);
    var rowsRead = 0, rowsRef = 0, causes = Object.create(null);
    (spec.constraints || []).forEach(function (c) {
      if (c.read) rowsRead++; else { rowsRef++; causes[str(c.cause || "unreadable")] = (causes[str(c.cause || "unreadable")] || 0) + 1; }
    });
    var verdict = null;
    try {
      var vd = P.problemVerdict(spec, res);
      if (vd) verdict = pack([["unique_argmin", vd.unique_argmin], ["basis", cut(vd.basis, 90)],
        ["sensitive", uniq((vd.sensitive_to || []).map(function (x) { return str(x.name || x); }))],
        ["invisible", uniq((vd.invisible_to || []).map(function (x) { return str(x.name || x); }))],
        ["undecided", uniq((vd.undecided || []).map(function (x) { return str(x.name || x); }))],
        ["measure", (vd.what_to_measure || []).slice(0, 3).map(function (x) {
          return pack([["target", cut(x.target, 60)], ["kind", str(x.kind)], ["why", cut(x.why, 120)]]);
        })],
        ["note", cut(vd.note, 200)]]);
    } catch (e) { verdict = null; }
    var probe = null;
    if (ctx.opts.probe && solved && assumedUsed.length) {
      try {
        var pr = P.assumptionProbe(spec, { values: bind.values, names: assumedUsed, indexSets: sets });
        probe = pack([["available", !!pr.available], ["verdict", str(pr.verdict)],
          ["load_bearing", uniq(pr.load_bearing || [])], ["feasibility", uniq(pr.feasibility || [])]]);
      } catch (e) { probe = pack([["available", false], ["verdict", "probe-threw"]]); }
    }
    var sys = pack([
      ["id", id], ["node", nodeHint],
      /* nodes: полный список узлов системы, но с той же планкой — 24 id + счётчик */
      ["nodes", G.nodes.length > 24 ? G.nodes.slice(0, 24).concat([G.nodes.length - 24 + " more"]) : G.nodes],
      ["nodes_total", G.nodes.length],
      ["decision", G.decision], ["direction", G.sense],
      ["members", uniq(G.forms.map(function (f) { return f.id; }))],
      ["member_forms", G.forms.length],
      ["binder", G.binder], ["objective_tex", G.objectiveTex],
      ["tex", cut(tex, 400)], ["tex_hash", texHash(tex)],
      ["lines_used", pieces.length], ["line_provenance", uniq(provenance)],
      ["rows_compiled", (spec.constraints || []).length],
      ["rows_used", res && isNum(res.rows_used) ? res.rows_used : rowsRead],
      ["rows_read", rowsRead], ["rows_refused", rowsRef],
      ["refused_causes", sortedKeys(causes).map(function (k) { return pack([["cause", k], ["rows", causes[k]]]); })],
      ["rows_inert", res && isNum(res.rows_inert) ? res.rows_inert : 0],
      ["components", isNum(res && res.decomposition && res.decomposition.components) ? res.decomposition.components : vis.components],
      ["components_visible", vis.components],
      ["columns", vis.columns],
      ["status", res ? str(res.status) : "not-compiled"],
      ["objective", res && isNum(res.objective) ? res.objective : null],
      ["objective_value", res && isNum(res.objective) ? res.objective : null],
      ["solution_nonzero", nzSol.length],
      /* ТЕНЬ = дуальное значение строки: слой их не пересчитывает, только публикует то,
         что вернул движок, и число ненулевых — по нему же (ранг активной грані) */
      ["duals_nonzero_count", nzDuals.length],
      ["duals_nonzero", nzDuals.slice(0, 12).map(function (k) { return pack([["row", k], ["value", Number(duals[k])]]); })],
      ["duals_total", sortedKeys(duals).length],
      ["shadowed_values", (res && res.shadowed_values) || []],
      ["assumed_used", assumedUsed],
      ["needs", needsOf(spec, res, ctx.assumed)],
      ["bind", bind ? bind.report : null],
      ["verdict", verdict], ["probe", probe],
      ["index_sets", sortedKeys(sets).map(function (k) { return pack([["name", k], ["size", (sets[k] || []).length]]); })],
      /* shared / shared_rows заполняет unify, когда названы ВСЕ системы: делить строку
         можно только с тем, кто уже существует (min и max на одном банке) */
      ["shared", []], ["shared_rows", 0],
      ["orphan_rows", []],
      ["reason", cut(res && (res.infeasible_reason || res.note) || "", 260)],
      ["fix", solved ? "" : fixHint(str(res && res.infeasible_reason), openIndexes(res && res.infeasible_reason))]
    ]);
    if (res && res.decomposition) {
      sys.engine_components = res.decomposition.components;
      sys.engine_columns_total = res.decomposition.columns_total;
    }
    var openIdx = openIndexes(res && res.infeasible_reason);
    var refusalCause = systemCause(res);
    if (res && res.status === "not-compiled" && !openIdx.length && sys.refused_causes.length) {
      refusalCause = "system-" + sys.refused_causes[0].cause;
    }
    var refusal = solved ? null : pack([
      ["tex", cut(tex, 200)], ["node", nodeHint], ["member", sys.members[0] || ""],
      ["cause", refusalCause],
      ["why", cut(res && res.infeasible_reason, 260)], ["index", openIdx],
      ["rows", pieces.length], ["kind_of", "system"],
      ["fix", openIdx.length ? fixHint("objective-index-open", openIdx) : sys.fix]]);
    return pack([["kind", "system"], ["system", sys], ["refusal", refusal]]);
  }

  /* ============================================================== unify */
  /* unify(payloadOrBank, opts) -> report (u3ve.system/1.0)

     opts = { indexSets:{g:[...]}, sizes:{node:{t:[...]}}, values:{...}, declare:{...}, times:[...],
              assumed:[names], nodes:[ids]|null, scope:"node"|"atlas", maxSystems=32,
              solve=true, probe=false, bank=..., relations=[...] }  */
  function unify(input, opts) {
    opts = opts || {};
    var P = U.Problem;
    if (!P || typeof P.compileProblem !== "function" || typeof P.solveProblem !== "function") {
      throw new Error("U3VE.Problem is not loaded: the unifier composes the compiler, it never ships a second one");
    }
    var maxSystems = isNum(opts.maxSystems) && opts.maxSystems > 0 ? Math.floor(opts.maxSystems) : 32;
    var scope = opts.scope === "atlas" ? "atlas" : "node";
    var nodes = nodesOf(input);
    var bankArg = opts.bank || (!nodes.length && input && !Array.isArray(input)
      && (input.values || input.declared || input.derived || input.assumed || input.datasets) ? input : null);
    var adapted = adaptBank(bankArg);
    var globalSets = Object.create(null);
    Object.assign(globalSets, (input && input.sets) || (bankArg && bankArg.sets) || {}, opts.indexSets || {});

    var cache = Object.create(null);
    var lineAt = Object.create(null);
    var ctx = pack([
      ["sets", globalSets], ["adapted", adapted], ["bankArg", bankArg], ["opts", opts],
      ["relCache", Object.create(null)], ["compile", compile], ["lineAt", lineAt],
      ["scalars", mergeDropValues(adapted.scalars, opts.values || Object.create(null))],
      ["declared", opts.declare || Object.create(null)],
      ["values", opts.values || Object.create(null)],
      ["assumed", (function () {
        var o = Object.create(null);
        (opts.assumed || []).forEach(function (n) { o[str(n)] = 1; });
        (adapted.assumed || []).forEach(function (n) { o[str(n)] = 1; });
        return o;
      })()]]);
    function setsFor(id) {
      var out = Object.create(null);
      Object.assign(out, globalSets, (opts.sizes && opts.sizes[id]) || {});
      return out;
    }
    ctx.setsFor = setsFor;
    /* компиляция кэшируется: узел с десятью одинаковыми записями не умножает работу */
    function compile(tex, id, sets) {
      var k = texHash(tex) + "|" + str(id) + "|" +
        sortedKeys(sets).map(function (x) { return x + (sets[x] || []).length; }).join(",");
      if (!cache[k]) cache[k] = P.compileProblem(tex, { node: str(id), indexSets: sets });
      return JSON.parse(JSON.stringify(cache[k]));
    }

    var collected = collect(P, input, opts, ctx);
    var forms = collected.forms, lines = collected.lines;
    /* записей может быть больше строк (постановка = одна запись, N кусков), и меньше
       (пустая запись): обе разницы показываются числом, а не пропадают */
    var recordsTotal = collected.records;
    lines.forEach(function (l) { lineAt[l.n] = l; });
    ctx.drop = tokensOf(globalSets);
    var clusters = cluster(P, forms, lines, ctx, scope);

    /* ---------- основной поток: система на цель, покрытие на строку ---------- */
    var systems = [], refused = [], contradictions = [], orphans = [], overflow = [];
    var bankClashes = (adapted.clashes || []).length;
    contradictions = contradictions.concat(adapted.clashes || []);
    var rowsTotal = lines.length;
    clusters.forEach(function (g) {
      var asm = assembleCluster(P, g, ctx);
      /* строка-конфликт получает свою корзину сразу: иначе она «прочитана» или потеряна */
      g.lines.forEach(function (l) {
        if (l.contradiction && !l.basket) l.basket = "contradiction";
      });
      contradictions = contradictions.concat(asm.clashes);
      refused = refused.concat(asm.rejected);
      var gkeys = sortedKeys(asm.goals);
      var nodeHint = g.nodes.length === 1 ? g.nodes[0] : uniq(g.nodes).join("+");
      if (!gkeys.length) {
        /* целей нет: строки видны как orphan_rows, решается всё равно нечего */
        asm.bank.forEach(function (l) {
          if (l.basket || l.contradiction) return;
          l.basket = "orphan";
          orphans.push(orphRecord(l, nodeHint, "no-goal", []));
        });
        return;
      }
      /* узел-подсказка: на атласе кластер может включать сотни узлов — имя показывается
         первыми шестью с числом остальных, иначе отчёт раздувается до нечитаемого */
      if (g.nodes.length > 6) nodeHint = g.nodes.slice(0, 6).join("+") + "+" + (g.nodes.length - 6) + "more";
      var clusterSystems = [];        /* системы этого кластера — им подписываются orphan_rows */
      gkeys.forEach(function (gk) {
        var G = asm.goals[gk];
        if (systems.length >= maxSystems) {
          overflow.push(pack([["cluster", g.key], ["goal", cut(G.objectiveTex, 90)],
            ["forms", uniq(G.forms.map(function (f) { return f.id; }))],
            ["why", "maxSystems=" + maxSystems + " достигнут: остаток банка не решён молча, а заявлен"]]));
          G.forms.forEach(function (f) {
            if (f.basket) return;
            f.basket = "overflow";
            /* Строки переполненной формы обязаны получить ту же корзину, что и форма:
               иначе они падают в unaccounted и слой бросает на полном атласе (замер
               16.12: scope:"node" — дефолт панели — падал на 637 неучтённых строках). */
            (f.lines || []).forEach(function (ln) {
              var l = lines[ln];
              if (l && !l.basket) l.basket = "overflow";
            });
          });
          return;
        }
        var sid = "S" + (systems.length + 1);
        var built = buildSystem(P, ctx, g, asm, G, sid, nodeHint);
        /* kind:"refusal" — цели нечего склеивать: система не заводится, отказ виден */
        if (built.kind === "system") { systems.push(built.system); clusterSystems.push(built.system); }
        if (built.refusal) refused.push(built.refusal);
      });
      /* строки, не связанные ни с одним символом ни одной цели кластера: у каждой системы
         они подписаны списком — контрактом orphan_rows (видимы, не решаются) */
      var clOrphans = [];
      asm.bank.forEach(function (l) {
        if (l.basket || l.contradiction) return;
        l.basket = "orphan";
        var rec = orphRecord(l, nodeHint, "no-goal-root", gkeys.map(function (k) { return asm.goals[k].goal; }));
        orphans.push(rec);
        clOrphans.push(rec);
      });
      clusterSystems.forEach(function (sys) { sys.orphan_rows = clOrphans.map(function (o) { return o.tex; }); });
    });

    function orphRecord(l, nodeHint, whyCode, goalSets) {
      var related = [];
      (goalSets || []).forEach(function (gs) { (gs || []).forEach(function (s) { related.push(s); }); });
      var shared = uniq((l._sigs || []).filter(function (s) { return related.indexOf(s) >= 0; }));
      return pack([
        ["tex", cut(l.tex, 140)], ["node", l.node || nodeHint], ["from", l.formId || l.origin],
        ["op", (l.rels || []).map(function (r) { return r.op; }).join(",")],
        ["names", uniq(l._sigs || [])],
        ["shared", shared],
        ["why", whyCode === "no-goal"
          ? "в этом кластере нет ни одной цели: строка осталась банком уравнений без задачи"
          : "ни один символ ни одной цели кластера не встречается в этой строке: она ограничивает другую величину, поэтому показана, но не решена"],
        ["fix", whyCode === "no-goal"
          ? "state a goal for these rows (a binder), or accept them as a definition of data"
          : "write the row against a decision of this goal, or move it to the node that owns that symbol"]]);
    }

    /* ---------------- формы: ровно одна корзина на постановку (U6 «каждая форма») ---------
       Форма либо вошла в систему, либо названа в refused (форма / цель без строк / система),
       либо переполнена. «Прочая» форма = молчаливый dropout, и она ломает учёт ниже. */
    var inSystem = Object.create(null), inRefused = Object.create(null);
    systems.forEach(function (sys) { sys.members.forEach(function (m) { inSystem[m] = sys.id; }); });
    refused.forEach(function (r) {
      (Array.isArray(r.member) ? r.member : [r.member]).forEach(function (m) { if (m) inRefused[m] = 1; });
    });
    var formBasket = Object.create(null), formUnaccounted = [];
    forms.forEach(function (f) {
      var b = f.basket === "overflow" ? "overflow"
        : (inSystem[f.id] ? "system" : (inRefused[f.id] ? "refused" : "unaccounted-form"));
      f.form_basket = b;
      if (b === "unaccounted-form" && formUnaccounted.length < 3) {
        formUnaccounted.push(pack([["form", cut(str(f.id), 24)], ["node", cut(str(f.node), 40)],
          ["frag", !!f.frag], ["tex", cut(str(f.tex), 70)]]));
      }
      formBasket[b] = (formBasket[b] || 0) + 1;
    });
    /* ключи — по алфавиту: объект попадает в JSON, а значит в байты отчёта (U7) */
    var formBasketSorted = Object.create(null);
    sortedKeys(formBasket).forEach(function (k) { formBasketSorted[k] = formBasket[k]; });
    var formsSum = sortedKeys(formBasket).reduce(function (a, k) { return a + formBasket[k]; }, 0);
    var formsClosed = formsSum === forms.length && !formBasket["unaccounted-form"];

    /* ---------------- общие строки: участие во второй системе видно, но не удваивает ---- */
    var byId = Object.create(null);
    systems.forEach(function (sys) { byId[sys.id] = sys; });
    lines.forEach(function (l) {
      var ids = uniq((l.system ? [l.system] : []).concat(l.shared_systems || []));
      ids.forEach(function (sid) {
        var sys = byId[sid];
        if (!sys) return;
        var others = ids.filter(function (x) { return x !== sid; });
        if (!others.length) return;
        sys.shared_rows = sys.shared_rows + 1;
        sys.shared = uniq(sys.shared.concat(others));
      });
    });
    systems.forEach(function (sys) { sys.shared = sys.shared.slice().sort(cmpText); });

    /* ---------------- покрытие: ровно одна корзина на авторскую строку ----------------
       Корзина назначается один раз и не переодевается: строка, попавшая в две системы
       (min и max на общих ограничениях), учтена в первой, а её участие во второй видно
       в shared. Сумма корзин равна числу строк входа — иначе слой что-то потерял. */
    var basketCount = Object.create(null), unaccountedSamples = [];
    lines.forEach(function (l) {
      var b = l.basket || (l.read ? "unaccounted" : "unreadable");
      l.basket = b;
      if (b === "unaccounted" && unaccountedSamples.length < 3) {
        unaccountedSamples.push(pack([["node", cut(str(l.node), 40)], ["piece", cut(str(l.tex), 60)],
          ["system", str(l.system || "")], ["form_id", str(l.formId || "")]]));
      }
      basketCount[b] = (basketCount[b] || 0) + 1;
    });
    var rowsSolvedSystem = 0, rowsStuckSystem = 0;
    lines.forEach(function (l) {
      if (l.basket !== "system") return;
      if (l.solved) rowsSolvedSystem++; else rowsStuckSystem++;
    });
    var rowsRead = rowsSolvedSystem;
    var rowsOrphan = basketCount.orphan || 0;
    var rowsContradiction = basketCount.contradiction || 0;
    var rowsRefusedForm = (basketCount["refused-form"] || 0) + (basketCount.overflow || 0);
    var rowsValue = basketCount.value || 0;
    var rowsUnreadable = (basketCount.unreadable || 0) + (basketCount.unaccounted || 0);
    var rowsRefused = rowsRefusedForm + rowsStuckSystem + rowsUnreadable;
    var coverageSum = rowsRead + rowsOrphan + rowsContradiction + rowsRefused + rowsValue;
    var closed = coverageSum === rowsTotal && !basketCount.unaccounted;

    var report = pack([
      ["schema", SCHEMA],
      ["engine", pack([["compiler", str(P.version)], ["decision", "P.solveProblem: one LP copy, no second engine here (INV-3)"],
        ["binding", "P.bindValues: values bind through the engine, this layer only adapts the flat bank shape"]])],
      ["counts", pack([
        /* statements — записи, которые компилятор признал ПОЛНОЙ постановкой;
           goal_fragments — цели без строк без строк (школа пишет их отдельными записями) */
        ["statements", forms.filter(function (f) { return !f.frag; }).length],
        ["goal_fragments", forms.filter(function (f) { return !!f.frag; }).length],
        ["records", recordsTotal],
        ["rows", rowsTotal],
        ["systems", systems.length],
        ["read", rowsRead],
        ["refused", rowsRefused],
        ["clusters", clusters.length],
        ["contradictions", contradictions.length],
        ["orphan_rows", rowsOrphan],
        ["value_rows", rowsValue],
        ["unreadable_rows", rowsUnreadable]])],
      ["systems", systems],
      ["contradictions", contradictions],
      ["refused", refused],
      ["orphan_rows", orphans],
      ["overflow", overflow],
      ["coverage", pack([
        ["records_total", recordsTotal],
        ["rows_total", rowsTotal],
        ["rows_read", rowsRead],
        ["rows_refused", rowsRefused],
        ["rows_orphan", rowsOrphan],
        ["rows_contradiction", rowsContradiction],
        ["rows_value", rowsValue],
        ["rows_unreadable", rowsUnreadable],
        ["rows_stuck_system", rowsStuckSystem],
        ["sum", coverageSum],
        ["closed", closed],
        ["percent", rowsTotal ? Math.round(1000 * coverageSum / rowsTotal) / 10 : 100],
        ["forms_total", forms.length],
        ["forms_sum", formsSum],
        ["forms_baskets", formBasketSorted],
        ["forms_closed", formsClosed]])],
      ["bank", pack([["numbers", adapted.count], ["native", adapted.native],
        ["clashes", bankClashes], ["assumed", adapted.assumed],
        ["note", "банк значений не тронут: унификатор в bank.symbols не пишет (INV-5, ADR-016)"]])],
      ["stats", pack([
        ["solved", systems.filter(function (s) { return /optimal/.test(s.status); }).length],
        ["optimal", systems.filter(function (s) { return s.status === "optimal"; }).length],
        ["under_reading", systems.filter(function (s) { return s.status === "optimal-under-reading"; }).length],
        ["not_compiled", systems.filter(function (s) { return s.status === "not-compiled"; }).length],
        ["other", systems.filter(function (s) { return !/optimal|not-compiled/.test(s.status); }).length]])]
    ]);
    /* Инвариант покрытия — assert внутри слоя: Σ корзин = Σ строк входа. Молчаливый
       dropout превращается здесь в красную строку отчёта (гейт U6 делает её падением). */
    if (!closed || !formsClosed) {
      report.coverage.broken = pack([["sum", coverageSum], ["rows_total", rowsTotal],
        ["delta", rowsTotal - coverageSum], ["baskets", (function () {
        var o = Object.create(null); sortedKeys(basketCount).forEach(function (k) { o[k] = basketCount[k]; }); return o; })()],
        ["forms_sum", formsSum], ["forms_total", forms.length], ["form_baskets", formBasketSorted],
        ["why", "учёт не сходится: строка или форма не попала ни в прочитанные, ни в отказ, ни в конфликт"]]);
      /* Assert обязан назвать dropout, а не только констатировать: равные суммы при
         непустой корзине unaccounted означают «строка/форма учтена, но корзины не получила»,
         и без имён это невозможно починить (замер 16.12: падение на полном атласе FR). */
      throw new Error("u3ve.system/1.0 coverage does not close: rows " + coverageSum + "/" + rowsTotal +
        ", forms " + formsSum + "/" + forms.length +
        "; baskets " + JSON.stringify(report.coverage.broken.baskets) +
        "; form_baskets " + JSON.stringify(report.coverage.broken.form_baskets) +
        "; unaccounted_rows " + JSON.stringify(unaccountedSamples) +
        "; unaccounted_forms " + JSON.stringify(formUnaccounted));
    }
    return report;
  }

  /* systemOfNode: одна система по узлу (точка входа моста Франции вместо цикла по формам). */
  function systemOfNode(nodeOrId, payloadOrBank, opts) {
    opts = opts || {};
    var id = nodeOrId && typeof nodeOrId === "object" ? nodeId(nodeOrId) : str(nodeOrId);
    var nodes = [];
    if (nodeOrId && typeof nodeOrId === "object" && (nodeOrId.math || nodeOrId.domain)) nodes = [nodeOrId];
    else {
      nodes = nodesOf(payloadOrBank).filter(function (n) { return nodeId(n) === id; });
      if (!nodes.length) {
        throw new Error("systemOfNode: узел `" + id + "` не найден в payload — унифицировать нечего, изобретать его слой не вправе (INV-1)");
      }
    }
    var o = Object.assign({}, opts);
    o.nodes = opts.nodes ? opts.nodes : [id];
    var isBank = payloadOrBank && !Array.isArray(payloadOrBank) &&
      (payloadOrBank.values || payloadOrBank.derived || payloadOrBank.declared || payloadOrBank.assumed || payloadOrBank.datasets);
    if (isBank) return unify({ nodes: nodes }, Object.assign(o, { bank: payloadOrBank }));
    return unify({ nodes: nodes }, o);
  }

  /* mergeBanks: сверка банков. Ничего не решает, ни во что не пишет — показывает, где один
     символ получает два числа (contradiction вместо last wins) и какие имена не имеют числа. */
  function mergeBanks(list) {
    var first = Object.create(null), conflicts = [], missing = [], inputs = [];
    (list || []).forEach(function (entry, i) {
      var name = (entry && entry.name) || ("bank" + (i + 1));
      /* слои (values/declared/derived/assumed) или готовый конверт datasets разбирает
         adaptBank: саму запись здесь не разворачиваем — иначе теряются слои, а с ними
         и старшинство (TZ §2: «last wins» запрещён) */
      var b = (entry && entry.b) || entry;
      inputs.push(name);
      var adapted = adaptBank(b);
      sortedKeys(adapted.scalars).forEach(function (k) {
        var v = adapted.scalars[k];
        if (!(k in first)) { first[k] = pack([["value", v], ["from", name]]); return; }
        if (first[k].value !== v) {
          conflicts.push(pack([["name", k], ["a", first[k].value], ["a_from", first[k].from],
            ["b", v], ["b_from", name], ["kept", first[k].value],
            ["why", "два банка объявляют одно символ с разными числами: старшинство по порядку входа НЕ решает, конфликт — это находка слоя"]]));
        }
      });
      if (Array.isArray(b && b.missing)) b.missing.forEach(function (m) { missing.push(str(m && m.name || m)); });
    });
    return pack([
      ["schema", "u3ve.banks/1.0"], ["inputs", inputs], ["symbols", sortedKeys(first).length],
      ["conflicts", conflicts], ["missing", uniq(missing)],
      ["values", (function () {
        var out = Object.create(null);
        sortedKeys(first).forEach(function (k) { out[k] = first[k].value; });
        return out;
      })()],
      ["note", "mergeBanks сверяет, но не решает: значения связывает bindValues, а коллизию имени решения с числом разрешает solveProblem через shadowed_values (INV-5)"]
    ]);
  }

  U.Unify = {
    SCHEMA: SCHEMA, version: SCHEMA,
    unify: unify, systemOfNode: systemOfNode, mergeBanks: mergeBanks,
    /* примитивы наружу — чтобы гейт и панель проверяли ПРАВИЛА этого слоя, а не свою копию */
    adaptBank: adaptBank, sig: sig, cluster: cluster, pieceRels: pieceRels, binderTex: binderTex
  };
})(typeof window !== "undefined" ? window : globalThis);

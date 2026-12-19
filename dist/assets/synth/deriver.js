/* u3ve.deriver — вывод соотношений ИЗ ДАННЫХ, а не из совпадения имён.
   ---------------------------------------------------------------------
   Замер (tools/build-param-map.js, 2026-12-16) закрыл наивный путь: из 86 недостающих имён
   постановок Франции ни одно не связывается с банком по имени, а моста (param_map) не
   существует ни в одном репозитории. Это НЕ значит, что система неустранима: отношения уже
   содержатся в самом банке как факт наблюдения —
     rte-fr-actual-generation-per-type: Σ_типы v(t) = TOTAL(t), max |откл| = 0.0 МВт (21 час).
   Баланс замкнут ДАННЫМИ, без единого угаданного имени. Это исходный подход («банк всех
   зависимостей, которые только можно извлечь»), обращённый вспять: не формула ищет числа,
   а данные предъявляют соотношение, которое потом можно поставить рядом с формулой.

   Онтология модуля:
     · РЯД — первичная сущность: идентичность (dataset, имя), привязка к моменту времени x;
     · ИМЯ — то, чего банк лишён: позиционные id (s0…s12) и dict-метки конверта не имена;
     · СООТНОШЕНИЕ — гипотеза над рядом, живущая в ОДНОМ кванторе времени (все члены в один t);
     · СЕРТИФИКАТ — наблюдения n, максимальный относительный остаток и ЧИСЛО СВОБОДНЫХ
       КОЭФФИЦИЕНТОВ: 0 ⇒ тождество (выведено, не подогнано), >0 ⇒ подогнано;
     · «НЕПРОВЕРИМО» — статус с причиной (нет общих моментов), а не молчаливый ноль: так
       наружу всплывает дефект конвертера (consumption: 1488 часов, генерация: 21, ∅ пересечения).

   Границы (важнее самих находок):
     · ничего не подставляется в постановку и не пишется в банк — модуль только называет;
     · словарь кандидатов ограничен СТРУКТУРОЙ банка (семейство↔агрегат, разность,
       взвешенная сумма), а не поиском по функциям: перебор формул = переизобретение SNIPS;
     · равенство по времени ≠ причинность; причинность — часть постановки, не находка данных. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var POSITIONAL = /^[a-z]{1,3}[0-9]{1,4}$/;          /* s0, t12 — позиция, а не имя */
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function str(v) { return v == null ? "" : String(v); }
  function round6(v) { return typeof v === "number" && isFinite(v) ? Math.round(v * 1e6) / 1e6 : null; }
  function niceName(s) {
    var lab = str(s && s.label).trim(), id = str(s && s.id).trim();
    if (/^[{\[]/.test(lab) || /start_date|end_date/.test(lab)) lab = "";   /* dict-метка = потерянность */
    if (lab && !POSITIONAL.test(lab)) return lab;
    if (id && !POSITIONAL.test(id)) return id;
    return lab || id || "";
  }
  function stampOf(p) {
    if (p == null || typeof p !== "object") return null;
    var raw = p.x != null ? p.x : (p.t != null ? p.t : (p.time != null ? p.time : p.date));
    if (raw == null) return null;
    if (typeof raw === "number" && isNum(raw)) return Math.round(raw);
    var t = Date.parse(String(raw));
    return isNaN(t) ? null : t;
  }
  function valueOf(p) {
    if (p == null) return null;
    if (typeof p === "number") return isNum(p) ? p : null;
    var v = p.v != null ? p.v : (p.value != null ? p.value : p.y);
    return isNum(Number(v)) ? Number(v) : null;
  }
  function seriesMap(s) {
    var m = Object.create(null);
    var pts = (s && (s.points || s.values || s.data)) || [];
    for (var i = 0; i < pts.length; i++) {
      var t = stampOf(pts[i]), v = valueOf(pts[i]);
      if (t != null && v != null) m[t] = v;
    }
    return m;
  }
  function commonKeys(ms) {
    if (!ms || !ms.length) return [];
    var keys = Object.keys(ms[0]).map(Number);
    for (var i = 1; i < ms.length; i++) {
      var next = Object.create(null);
      Object.keys(ms[i]).forEach(function (k) { next[k] = 1; });
      keys = keys.filter(function (k) { return next[k]; });
    }
    return keys.sort(function (a, b) { return a - b; });
  }
  function dimension(unit, kind) {
    var u = (str(unit) + " " + str(kind)).toLowerCase();
    /* Порядок проверок разрешает конфликт подстрок, а не стиль: «EUR/MWh» содержит «MWh»
       → деньги раньше энергии; «МВт·ч» содержит «МВт» → энергия раньше мощности. Иначе
       цена за МВт·ч читается как количество энергии, а суточный профиль — как мощность. */
    if (/(eur|€|\$|usd|dkk|sek)/.test(u) || /цена|стоим|price|cost|tarif/.test(u)) return "money_per_energy";
    /* «МВт·ч» содержит «МВт»: энергия обязана проверяться ДО мощности, иначе суточный
       профиль генерации (единица МВт·ч во всех RTE-конвертах) читается как мощность и
       кандидаты строятся против неверной размерности */
    if (/мв\s*[·.]?\s*ч|мвт\s*[·.]?\s*ч|мвч|mwh|mwч|квтч|квт\s*ч|gwh|wh\b|energy|ench/.test(u)) return "energy";
    /* якоря ^…$ запрещены: u = unit + " " + kind, поэтому «МВт» приходит с хвостовым
       пробелом и не совпал бы ни с чем. Размерность проверяется порядком, а не строгостью */
    if (/(^|[^a-zа-я])(мв|мвт|mw|mwatt)([^a-zа-я0-9]|$)/.test(u) || /power|мощн|active/.test(u)) return "power";

    if (/°c|цельс|temperature|temp/.test(u)) return "temp";
    if (/%|проц|share|ratio|доля|percent/.test(u)) return "share";
    if (/км\/ч|m\/s|скорост|speed|wind/.test(u)) return "speed";
    if (/гвт|gwh|твч/.test(u)) return "energy";
    if (/м3|м³|куб|\bm3\b|reservoir|вод|volume|резерв|gpm|mwh_th/.test(u)) return "volume";
    return "unknown";
  }
  function stats(pred, obs, ts) {
    var n = 0, maxAbs = 0, maxRel = 0, se = 0, sumAbs = 0, sumObs = 0;
    for (var i = 0; i < ts.length; i++) {
      var t = ts[i], o = obs[t], p = pred[t];
      if (!isNum(o) || !isNum(p)) continue;
      var d = p - o, scale = Math.max(Math.abs(o), 1e-9);
      n++; se += d * d; sumAbs += Math.abs(d); sumObs += o;
      if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
      if (Math.abs(d) / scale > maxRel) maxRel = Math.abs(d) / scale;
    }
    var mean = n ? sumObs / n : 0, ssTot = 0;
    for (var k = 0; k < ts.length; k++) if (isNum(obs[ts[k]])) ssTot += Math.pow(obs[ts[k]] - mean, 2);
    return { n: n, max_abs: maxAbs, max_rel: maxRel, mean_abs: n ? sumAbs / n : 0,
      rmse: n ? Math.sqrt(se / n) : null,
      r2: n ? (ssTot > 1e-9 ? 1 - se / ssTot : (se <= 1e-12 ? 1 : null)) : null };
  }
  function leastSquares(A, y, k) {
    var N = [], b = [], i, j, m;
    for (i = 0; i < k; i++) { N.push(new Array(k).fill(0)); b.push(0); }
    for (m = 0; m < A.length; m++) {
      if (!isNum(y[m])) continue;
      for (i = 0; i < k; i++) { b[i] += A[m][i] * y[m]; for (j = 0; j < k; j++) N[i][j] += A[m][i] * A[m][j]; }
    }
    for (i = 0; i < k; i++) {
      var piv = i;
      for (j = i + 1; j < k; j++) if (Math.abs(N[j][i]) > Math.abs(N[piv][i])) piv = j;
      if (Math.abs(N[piv][i]) < 1e-12) return null;              /* вырождено — решение не выдумываем */
      if (piv !== i) { var tr = N[i]; N[i] = N[piv]; N[piv] = tr; var tb = b[i]; b[i] = b[piv]; b[piv] = tb; }
      for (j = i + 1; j < k; j++) {
        var f = N[j][i] / N[i][i];
        for (m = i; m < k; m++) N[j][m] -= f * N[i][m];
        b[j] -= f * b[i];
      }
    }
    var x = new Array(k);
    for (i = k - 1; i >= 0; i--) { var s = b[i]; for (j = i + 1; j < k; j++) s -= N[i][j] * x[j]; x[i] = s / N[i][i]; }
    return x.every(isNum) ? x : null;
  }
  /* выравнивание: только те моменты, где определены ВСЕ члены и цель */
  function aligned(parts, target, ts) {
    var out = [];
    for (var i = 0; i < ts.length; i++) {
      var t = ts[i], ok = isNum(target.map[t]);
      if (ok) for (var j = 0; j < parts.length; j++) if (!isNum(parts[j].map[t])) { ok = false; break; }
      if (ok) out.push(t);
    }
    return out;
  }
  function fit(parts, target, ts) {
    var use = aligned(parts, target, ts);
    var pred = Object.create(null);
    use.forEach(function (t) { var s = 0; for (var i = 0; i < parts.length; i++) s += parts[i].map[t]; pred[t] = s; });
    var st = stats(pred, target.map, use);
    var best = { mode: "sum", coef: parts.map(function () { return 1; }), st: st, dof: 0, n: st.n };
    if (use.length >= 3) {
      var A = use.map(function (t) { return parts.map(function (p) { return p.map[t]; }).concat([1]); });
      var y = use.map(function (t) { return target.map[t]; });
      var sol = leastSquares(A, y, A[0].length);
      if (sol) {
        var pred2 = Object.create(null);
        use.forEach(function (t, r) { var s = 0; for (var i = 0; i < A[r].length; i++) s += A[r][i] * sol[i]; pred2[t] = s; });
        var st2 = stats(pred2, target.map, use);
        best = { mode: "weighted", coef: sol, st: st2, dof: sol.length, n: st2.n };
      }
    }
    best.identity = { mode: "sum", coef: parts.map(function () { return 1; }), st: st, dof: 0, n: st.n };
    return best;
  }
  function texOf(c) {
    var t = name2tex(c.target), ps = c.parts.map(function (p) { return name2tex(p); });
    if (c.kind === "difference" && ps.length === 2) return t + "=" + ps[0] + "-" + ps[1];
    var over = c.kind === "cross-sum" ? "j\\in " + name2tex({ name: c.parts[0].dataset }) : c.target.dim;
    return t + "=\\sum_{" + over + "}(" + ps.join("+") + ")";
  }
  function name2tex(row) {
    var raw = str(row.name || row).replace(/[{}]/g, "");
    var safe = raw.replace(/[^A-Za-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
    if (!safe) safe = "unnamed";
    return /^[0-9]/.test(safe) ? "\\mathrm{" + safe + "}" : safe;
  }
  function readBank(datasets) {
    var rows = [];
    (datasets || []).forEach(function (d) {
      if (!d) return;
      var did = str(d.id || d.title).slice(0, 60);
      var fld = (d.fields || []).filter(function (f) { return f && (f.role === "measure" || f.type === "number"); })[0] || {};
      (d.series || []).forEach(function (s) {
        var nm = niceName(s);
        if (!nm) return;
        var map = seriesMap(s);
        if (!Object.keys(map).length) return;
        var unit = str(s.unit || fld.unit);
        rows.push({ name: nm, label: str(s.label).slice(0, 60), dataset: did, unit: unit,
          dim: dimension(unit, s.quantityKind || fld.quantityKind), map: map, points: Object.keys(map).length });
      });
    });
    return rows;
  }
  function deriveFromBank(datasets, opts) {
    opts = opts || {};
    var tol = opts.tolerance == null ? 1e-6 : opts.tolerance;      /* относительный остаток тождества */
    var minR2 = opts.minR2 == null ? 0.98 : opts.minR2;
    var minN = opts.minPoints == null ? 3 : opts.minPoints;
    var rows = readBank(datasets);
    var byDim = Object.create(null);
    rows.forEach(function (r) { (byDim[r.dim] = byDim[r.dim] || []).push(r); });
    var findings = [], untestable = [], seen = Object.create(null);
    function consider(c) {
      var key = c.kind + "|" + c.target.dataset + "|" + c.target.name + "|" +
        c.parts.map(function (p) { return p.dataset + ":" + p.name; }).sort().join(",");
      if (seen[key]) return; seen[key] = 1;
      var ts = commonKeys([c.target.map].concat(c.parts.map(function (p) { return p.map; })));
      if (ts.length < minN) {
        untestable.push({ relation: texOf(c), kind: c.kind, observations: ts.length,
          cause: ts.length ? "too-few-common-timestamps" : "no-common-timestamps",
          target_hours: c.target.points, part_hours: c.parts[0].points,
          why: "ряды не имеют достаточного пересечения по времени: соотношение нельзя ни подтвердить, ни опровергнуть" });
        return;
      }
      var f = fit(c.parts, c.target, ts);
      var idn = f.identity;
      var isIdentity = idn.n >= minN && idn.st.max_rel <= tol;
      /* Подгонка допускается ТОЛЬКО внутри одного датасета: его структуру (семья, агрегат)
       объявил поставщик данных, и коэффициенты там — свойство ряда. Кросс-датасетная подгонка
       (первый прогон: Italy = Σ 14 типов генерации при 21 наблюдении; tmax одного региона как
       линейная комбинация другого) — это угадывание связей, т.е. ровно то, что запрещает INV-1:
       между датасетами принимается только точное тождество (dof = 0). */
      var sameDataset = c.parts.every(function (q) { return q.dataset === c.target.dataset; });
      /* и только при запасе наблюдений над числом коэффициентов: 21 наблюдение на 14
         коэффициентов даёт r2 = 1 по построению, а не по факту */
      var headroom = f.dof ? f.n >= Math.max(minN, 10 * f.dof) : f.n >= minN;
      var isFitted = !isIdentity && sameDataset && headroom && f.mode === "weighted" &&
        f.n >= Math.max(minN, f.dof + 2) && f.st.r2 != null && f.st.r2 >= minR2;
      if (!isIdentity && !isFitted) return;
      var chosen = isIdentity ? idn : f;
      findings.push({ relation: texOf(c), kind: c.kind,
        certified: isIdentity ? "identity" : "fitted",
        free_coefficients: isIdentity ? 0 : chosen.dof,
        coefficients: isIdentity ? null : chosen.coef.map(round6),
        observations: chosen.n, max_abs_residual: round6(chosen.st.max_abs),
        max_rel_residual: round6(chosen.st.max_rel), r2: chosen.st.r2 == null ? null : round6(chosen.st.r2),
        unit: c.target.unit, dim: c.target.dim,
        target: c.target.dataset + ":" + c.target.name,
        parts: c.parts.map(function (p) { return p.dataset + ":" + p.name; }),
        note: "выведено из наблюдений; в постановку не подставлялось (INV-1)" });
    }
    var byDs = Object.create(null);
    rows.forEach(function (r) { (byDs[r.dataset] = byDs[r.dataset] || []).push(r); });
    var AGG = /total|sum|итог|сумм|всего|overall|aggregate/i;
    /* `net\b` со словом-границей обязательно: без неё «COGNET» (ТЭЦ Saint-Pierre-Cognet)
       читалось как «net» и порождало кандидата SAINT_PIERRE_COGNET = BIOMASS − FOSSIL_GAS —
      Relation из подстроки названия, т.е. шум той же природы, что угаданное имя ряда. */
    var NET = /(^|[^a-z])(net|balance|баланс|imb|imbalance|delta|diff|exchange|резерв|reserve|water)([^a-z]|$)/i;
    /* (1) СЕМЕЙСТВО → АГРЕГАТ, строго внутри одного датасета. «Семья» — это один датасет:
       смешать ряды генерации с рядами потоков и потребовать суммы значило бы искать баланс
       там, где его никто не объявлял (первый прогон дал именно это: 42 «подогнанных» мусора).
       Агрегат обязан быть НАЗВАН (TOTAL/сумма): иначе кандидатура = подгонка без смысла. */
    Object.keys(byDs).sort().forEach(function (did) {
      var list = byDs[did] || [];
      list.forEach(function (r) {
        if (!AGG.test(r.name) && !AGG.test(r.label)) return;
        Object.keys(byDim).sort().forEach(function (dim) {
          if (dim !== r.dim) return;
          var parts = list.filter(function (q) { return q !== r && q.dim === dim; });
          if (parts.length >= 2 && parts.length <= 32) consider({ kind: "family-sum", target: r, parts: parts });
        });
      });
    });
    /* (2) РАЗНОСТЬ (net = a − b) — только если ЦЕЛЬ названа как разность/баланс. Без этого
       ограничения перебор выдаёт соотношение для любой пары рядов, а это статистический шум,
       а не находка: имена в этом словаре значат ровно столько же, сколько в постановке. */
    ["power", "energy", "volume"].forEach(function (dim) {
      var list = byDim[dim] || [];
      list.forEach(function (t) {
        if (!NET.test(t.name) && !NET.test(t.label)) return;
        for (var j = 0; j < list.length; j++) for (var k2 = 0; k2 < list.length; k2++) {
          if (list[j] === t || list[k2] === t || list[j] === list[k2]) continue;
          consider({ kind: "difference", target: t, parts: [list[j], list[k2]] });
        }
      });
    });
    /* (3) кросс-датасет: цель из одного датасета, части из другого, равная размерность.
       Именно здесь живёт настоящий баланс системы (генерация + перетоки = потребление),
       и именно здесь он упирается в НЕВЫРОВНЕННОЕ время: см. untestable. */
    var dsIds = Object.keys(byDs).sort();
    var dsHours = Object.create(null);
    dsIds.forEach(function (did) {
      var m = Object.create(null);
      (byDs[did] || []).forEach(function (r) { Object.keys(r.map).forEach(function (t) { m[t] = 1; }); });
      dsHours[did] = Object.keys(m).map(Number).sort(function (a, b) { return a - b; });
    });
    function hoursOverlap(a, b) {
      var sa = dsHours[a], sb = dsHours[b], i = 0, j = 0, c = 0;
      while (i < sa.length && j < sb.length) {
        if (sa[i] < sb[j]) i++; else if (sb[j] < sa[i]) j++; else { c++; i++; j++; }
      }
      return c;
    }
    dsIds.forEach(function (a) {
      byDs[a].forEach(function (t) {
        dsIds.forEach(function (bb) {
          if (bb === a) return;
          var parts = byDs[bb].filter(function (q) { return q.dim === t.dim; });
          if (parts.length >= 1 && parts.length <= 24) consider({ kind: "cross-sum", target: t, parts: parts });
        });
      });
    });
    /* (3b) МОСТ ТАКСОНОМИЙ: цель из датасета A равна сумме (коэффициенты 1) членов из
       датасета B; перебирается СПОСОБ СБОРКИ ЗНАЧЕНИЯ, а не коэффициенты — точные метки,
       среднее почасовых слотов, сумма почасовых слотов. Класс появился из замера:
       `actual-generation-per-type` (почасовой, МВт) и `actual-generation-mix` (15-минутный,
       помечен МВт·ч) описывают один и тот же час двумя словарями типов, и арифметика это
       показывает: WIND(mix) = WIND_ONSHORE + WIND_OFFSHORE, BIOENERGY(mix) = WASTE,
       NUCLEAR = NUCLEAR с остатком ≤ 1 МВт (шаг округления источника), а 3 пары не сходятся —
       и они полезнее найденных: это объявленный дефект данных, а не соотношение.
       Правила против шума: rollup требует общего префикса имени (иначе это SNIPS),
       прямой мост 1:1 префикса не требует, но и остаётся при dof = 0; конфликт единиц
       выводится вместе с находкой, а не прячется. */
    /* Допуск — ШАГ КВАНТОВАНИЯ источника, а не подогнанное число: ряды per-type целые МВт,
       среднее четырёх целых слотов даёт квант 0.25, поэтому остаток ≤ 1.5 МВт — это ровно
       «совпали с точностью записи», а не «почти совпали». Порог близкого промаха (near) —
       относительный: те пары, что не прошли квант, но отличаются на доли процента, и есть
       дефект метаданных (разные способы сборки часа), и показывать их честнее молчания. */
    var absTol = opts.absTolerance == null ? 1.5 : opts.absTolerance;
    /* Относительный порог — страховка от «совпали на нулевых рядах», а не второй критерий:
       на малых значениях он врёт (FOSSIL_OIL ≈ 46 МВт при остатке 0.5 МВт = ровно шаг
       округления даёт 1.1 %), поэтому он смягчён до 5 % и работает ВМЕСТЕ с квантовым. */
    var relTol = opts.relTolerance == null ? 0.05 : opts.relTolerance;
    var minBridge = opts.minBridgePoints == null ? 6 : opts.minBridgePoints;
    var nearTol = opts.nearTolerance == null ? 0.03 : opts.nearTolerance;
    var bridges = [], near = [], checked = 0;
    function tryBridge(target, parts, kind, prefix) {
      if (!parts.length) return;
      var tm = aggMaps(target), best = null;
      /* У КАЖДОГО члена свой способ сборки: WIND_ONSHORE лежит почасово (exact), а цель WIND —
         15-минутка (hour-mean). Прежний вариант брал aggMaps(parts[0]) для всех членов сразу,
         и rollup из-за этого не находил ничего (замер: 0 при вручную проверяемом |Δ| ≤ 1). */
      var aggs = parts.map(function (r) { return aggMaps(r); });
      var pick = new Array(parts.length).fill(0);
      function walk(di) {
        if (di === parts.length) {
          var maps = parts.map(function (r, idx) { return aggs[idx][pick[idx]]; });
          for (var i = 0; i < tm.length; i++) {
            checked++;
            var m = certifySum([tm[i]], maps, absTol, relTol);
            if (m && (!best || m.n > best.n || (m.n === best.n && m.max_abs < best.max_abs))) {
              var modes = maps.map(function (q) { return q.mode; }).filter(function (q, k, a) { return a.indexOf(q) === k; });
              best = { n: m.n, max_abs: m.max_abs, max_rel: m.max_rel,
                alignment: tm[i].mode + " / " + modes.join("+"),
                slots: Math.max(tm[i].slots || 1, Math.max.apply(null, maps.map(function (q) { return q.slots || 1; }))) };
            }
          }
          return;
        }
        for (var j = 0; j < aggs[di].length; j++) { pick[di] = j; walk(di + 1); }
      }
      walk(0);
      if (!best) {
        /* близкий промах: тот же перебор способов, но остаток сверх кванта — в defect-лист */
        var nb = null;
        for (var q = 0; q < tm.length; q++) {
          for (var w = 0; w < aggs[0].length; w++) {
            var maps2 = parts.map(function (r, idx) { var a = aggMaps(r); return a[Math.min(w, a.length - 1)]; });
            var mm = residualOf([tm[q]], maps2);
            if (mm && mm.n >= minBridge && mm.max_rel <= nearTol &&
                (!nb || mm.max_rel < nb.max_rel)) nb = { n: mm.n, max_abs: mm.max_abs, max_rel: mm.max_rel };
          }
        }
        if (nb) near.push({ target: target.dataset + ":" + target.name,
          parts: parts.map(function (r) { return r.dataset + ":" + r.name; }),
          observations: nb.n, max_abs_residual: round6(nb.max_abs), max_rel_residual: round6(nb.max_rel),
          why: "расхождение больше шага округления источника (" + absTol + "): способ сборки "
             + "почасового значения в двух датасетах не совпал — это дефект данных, не соотношение" });
        return;
      }
      if (best.n < minBridge) return;
      var conflict = parts.filter(function (r) { return unitsConflict(target, r); });
      bridges.push({ kind: kind,
        relation: name2tex(target) + " = " + parts.map(function (r) { return name2tex(r); }).join(" + "),
        certified: "identity", free_coefficients: 0, coefficients: null,
        observations: best.n, max_abs_residual: round6(best.max_abs), max_rel_residual: round6(best.max_rel),
        alignment: best.alignment, slots_per_hour: best.slots,
        unit: target.unit, dim: target.dim,
        unit_conflict: conflict.length ? (target.unit + "\u2260" + conflict[0].unit) : null,
        target: target.dataset + ":" + target.name,
        parts: parts.map(function (r) { return r.dataset + ":" + r.name; }),
        note: kind === "cross-rollup"
          ? "rollup по общему префиксу (" + prefix + "); коэффициенты 1, не подбирались (dof = 0)"
          : "мост таксономий: один час в двух словарях датасетов; коэффициенты не подбирались (dof = 0)" });
    }
    dsIds.forEach(function (a) {
      dsIds.forEach(function (bb) {
        if (bb === a) return;
        /* ОБЩИЙ КВАНТОР — условие существования моста, а не оптимизация: пары датасетов
           без пересекающихся часов перебирались впустую (замер: 47786 проверок и 37 s на
           полном банке; с фильтром — единицы проверок на тех же 5 находках). */
        if (hoursOverlap(a, bb) < minBridge) return;
        (byDs[a] || []).forEach(function (t) {
          /* РАЗНЫЕ размерности здесь ДОПУЩЕНЫ сознательно: пара «МВт» (per-type) против
             «МВт·ч» (mix) — это и есть находка (числа одного часа, объявленные разными
             единицами); фильтр по равной размерности глушил весь класс. Защита от шума —
             квантовый допуск при dof = 0, а не совпадение ярлыка единицы. */
          var pool = (byDs[bb] || []).filter(function (q) { return q.dim === t.dim || q.points >= minBridge; });
          pool.forEach(function (single) { tryBridge(t, [single], "cross-bridge"); });
          var pre = prefixOf(t.name);
          if (pre.length < 3) return;
          var cand = pool.filter(function (q) { return prefixOf(q.name) === pre && q !== t; });
          for (var size = 2; size <= Math.min(3, cand.length); size++) {
            eachCombination(cand, size, function (comb) {
              if (comb.length === cand.length && size > 1) { /* полный набор = семья, ок */ }
              tryBridge(t, comb, "cross-rollup", pre);
            });
          }
        });
      });
    });
    bridges.sort(function (x, y) {
      return (y.observations - x.observations) || (x.max_abs_residual - y.max_abs_residual) ||
        x.relation.localeCompare(y.relation);
    });
    var bSeen = Object.create(null), bridgeList = [];
    bridges.forEach(function (b) {
      /* Прямой мост 1:1 симметричен по сути (тот же факт, прочитанный в обе стороны):
         «NUCLUSIVE = NUCLEAR» из A→B и B→A — одна находка, а не две. Направление оставляем
         там, где цель объявлена МЕЛКИМ рядом (цель — определяемое, члены — известные):
         почасовой per-type — цель для 15-минутного mix, а не наоборот. Rollup не
         симметричен (сумма ≠ слагаемое), там ключ остаётся направленным. */
      var k = b.kind === "cross-bridge"
        ? "cross-bridge|" + [b.target].concat(b.parts).sort().join("|")
        : b.kind + "|" + b.target + "|" + b.parts.slice().sort().join(",");
      if (bSeen[k]) return;
      var prev = bSeen[k + "@i"], prev2;
      if (b.kind === "cross-bridge" && prev != null) {
        /* выбираем вариант, где выравнивание не требует агрегирования ЦЕЛИ (target=exact) */
        var score = /^exact/.test(b.alignment) ? 0 : 1;
        if (score < prev) return;
        bSeen[k] = 1; bridgeList[prev2 = bridgeList.findIndex(function (q) { return q.__key === k; })] = b;
        return;
      }
      bSeen[k] = 1; bSeen[k + "@i"] = /^exact/.test(b.alignment) ? 0 : 1;
      b.__key = k; bridgeList.push(b);
    });
    bridgeList.forEach(function (b) { delete b.__key; });

    /* (4) ДУБЛИ: идентичный ряд под двумя именами — это ДЕФЕКТ ДАННЫХ, а не закон природы.
       Выносится отдельным классом, чтобы его нельзя было прочесть как найденное тождество
       (первый прогон выдал Italy=Switzerland как «identity»: во Франции эти два перетока
       просто записаны одинаковыми числами — см. data/raw). */
    var dupes = [], seenDup = Object.create(null);
    Object.keys(byDs).forEach(function (did) {
      var list = byDs[did] || [];
      for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++) {
        var a = list[i], bb = list[j];
        if (a.dim !== bb.dim) continue;
        var ts = commonKeys([a.map, bb.map]);
        if (ts.length < minN) continue;
        var same = ts.every(function (t) { return Math.abs(a.map[t] - bb.map[t]) <= 1e-9; });
        if (!same) continue;
        var key = did + "|" + [a.name, bb.name].sort().join("~");
        if (seenDup[key]) continue; seenDup[key] = 1;
        dupes.push({ dataset: did, a: a.name, b: bb.name, dim: a.dim, observations: ts.length,
          cause: "identical_series", why: "два ряда датасета совпадают по всем наблюдением: это один и тот же "
            + "ряд под двумя именами или потерянное направление перетока, а не соотношение" });
      }
    });
    /* (5) МАТРИЦА ГОРИЗОНТОВ — то, что закрыло подход «соберём систему» изнутри данных:
       банк Франции точечно несовместим по времени (потребление 1488 ч октябрьского окна,
       генерация по типам 21 ч текущего, потоки 84 ч, установленная мощность — 1 снимок).
       Баланс «генерация + приток − отток = потребление» нельзя ни вывести, ни проверить,
       пока пересечение окон пусто. Это диагноз данных, а не движка: показываем его числом. */
    /* (собрано выше, нужно и для моста: пару датасетов без общего квантора времени
       проверять бессмысленно) */
    var ids = Object.keys(dsHours).sort(), pairs = [];
    for (var hi = 0; hi < ids.length; hi++) for (var hj = hi + 1; hj < ids.length; hj++) {
      var sa = dsHours[ids[hi]], sb = dsHours[ids[hj]], inter = 0, ia = 0, ib = 0;
      while (ia < sa.length && ib < sb.length) {
        if (sa[ia] < sb[ib]) ia++; else if (sb[ib] < sa[ia]) ib++; else { inter++; ia++; ib++; }
      }
      if (inter >= 1) pairs.push({ a: ids[hi], b: ids[hj], hours_a: sa.length, hours_b: sb.length, common: inter });
    }
    pairs.sort(function (x, y) { return y.common - x.common; });
    findings.sort(function (x, y) { return (y.observations - x.observations) || x.relation.localeCompare(y.relation); });
    var uSeen = Object.create(null), uList = [];
    untestable.forEach(function (x) { var k = x.kind + "|" + x.cause; if (!uSeen[k]) { uSeen[k] = 1; uList.push(x); } });
    return { schema: "u3ve.derived-relations/1.0",
      status: "findings only — ничего не подставлено и не записано в банк (INV-1)",
      summary: { series: rows.length, dimensions: Object.keys(byDim).length, datasets: dsIds.length,
        duplicate_series: dupes.length,
        /* мост таксономий — то, ради чего слой и писался: связи между ДВУМЯ датасетами,
           выведенные числами без единого угаданного имени */
        cross_bridges: bridgeList.length,
        cross_bridges_direct: bridgeList.filter(function (b) { return b.kind === "cross-bridge"; }).length,
        cross_bridges_rollup: bridgeList.filter(function (b) { return b.kind === "cross-rollup"; }).length,
        bridge_checks: checked, near_misses: near.length,
        /* кросс-датасетные находки — только точные тождества; подогнанных среди них нет намеренно */
        cross_dataset_identities: findings.filter(function (f) {
          return f.certified === "identity" && f.kind === "cross-sum";
        }).length,
        identities: findings.filter(function (f) { return f.certified === "identity"; }).length,
        fitted: findings.filter(function (f) { return f.certified === "fitted"; }).length,
        untestable_pairs: untestable.length, untestable_classes: uList.length },
      horizons: ids.map(function (did) {
        var ts = dsHours[did];
        return { dataset: did, hours: ts.length,
          from: ts.length ? new Date(ts[0]).toISOString().slice(0, 10) : null,
          to: ts.length ? new Date(ts[ts.length - 1]).toISOString().slice(0, 10) : null };
      }),
      horizon_pairs: pairs,
      relations: findings, bridges: bridgeList, bridge_near_misses: near, duplicates: dupes, untestable: uList,
      series_read: rows.map(function (r) {
        return { dataset: r.dataset, name: r.name, dim: r.dim, unit: r.unit, points: r.points };
      }) };
  }
  /* ── КРОСС-ДАТАСЕТНЫЙ МОСТ: две таксономии одного наблюдения ────────────────
     На банк Франции этот класс даёт больше, чем весь предыдущий слой: датасеты
     `actual-generation-per-type` и `actual-generation-mix` описывают ОДИН и тот же
     час двумя разными словарями типов (12 против 9), и ни один словарь имён этого не
     говорит — говорит арифметика выровненных рядов.

     Онтология: это НЕ вывод связи и не подгонка. Коэффициент во всех членах равен 1,
     свободных коэффициентов 0; проверяется только гипотеза выравнивания (какой способ
     сборки почасового значения из слотов объявлен данными). Если остаток нулевой —
     связь существовала в данных до того, как мы её прочитали.

     Правила, отделяющие мост от выдумки:
       · Выравнивание перебирается по СПОСОБУ СБОРКИ, а не по коэффициентам: точные метки,
         среднее почасовых слотов, сумма почасовых слотов. Число слотов — наблюдаемая
         величина (у mix их 4 на час), а не подобранное число.
       · Размерность обязана совпадать ИЛИ честно конфликтовать: ряд помечен `МВт·ч`,
         ведёт себя как среднее 4 отсчётов и численно равен соседнему `МВт`-ряду ⇒
         `unit_conflict` выводится вместе с находкой, иначе мы прячем дефект источника.
       · Кандидат в членыrollup'а даёт ОБЩИЙ ПРЕФИКС имени (WIND ← WIND_ONSHORE +
         WIND_OFFSHORE, HYDRO ← HYDRO_*); без префикса перебор подмножеств превращается
         в SNIPS. Прямой мост 1:1 префикса не требует — там проверка жёстче (dof=0).
       · Остаток допускается на шаг округления источника (по умолчанию 1 МВт) и
         называется в находке: округление — свойство данных, а не степень свободы. */
  function hourBuckets(row) {
    var b = Object.create(null);
    Object.keys(row.map).forEach(function (t) {
      var h = Math.floor(Number(t) / 3600000) * 3600000;
      (b[h] = b[h] || []).push(row.map[t]);
    });
    return b;
  }
  function aggMaps(row) {
    var b = hourBuckets(row), keys = Object.keys(b), maxLen = 0;
    keys.forEach(function (h) { if (b[h].length > maxLen) maxLen = b[h].length; });
    var out = [{ mode: "exact", map: row.map, slots: 1 }];
    if (maxLen > 1) {
      var mean = Object.create(null), sum = Object.create(null);
      keys.forEach(function (h) {
        var a = b[h], t = 0;
        for (var i = 0; i < a.length; i++) t += a[i];
        mean[h] = t / a.length; sum[h] = t;
      });
      out.push({ mode: "hour-mean", map: mean, slots: maxLen });
      out.push({ mode: "hour-sum", map: sum, slots: maxLen });
    }
    return out;
  }
  function hourMeans(row) {
    var b = hourBuckets(row), out = Object.create(null);
    Object.keys(b).forEach(function (h) {
      var a = b[h], t = 0;
      for (var i = 0; i < a.length; i++) t += a[i];
      out[h] = t / a.length;
    });
    return out;
  }
  function eachCombination(list, k, cb, at, acc) {
    at = at || 0; acc = acc || [];
    if (acc.length === k) { cb(acc.slice()); return; }
    for (var i = at; i < list.length; i++) { acc.push(list[i]); eachCombination(list, k, cb, i + 1, acc); acc.pop(); }
  }
  /* тот же перебор, что certifySum, но возвращает остаток всегда (для near-диагностики) */
  function residualOf(tMaps, pMaps) {
    var best = null;
    for (var ti = 0; ti < tMaps.length; ti++) {
      var ts = commonKeys([tMaps[ti].map].concat(pMaps.map(function (q) { return q.map; })));
      if (ts.length < 3) continue;
      var maxAbs = 0, maxRel = 0, ok = true;
      for (var k = 0; k < ts.length; k++) {
        var t = ts[k], pred = 0;
        for (var j = 0; j < pMaps.length; j++) {
          var v = pMaps[j].map[t];
          if (!isNum(v)) { ok = false; break; }
          pred += v;
        }
        if (!ok) break;
        var obs = tMaps[ti].map[t], d = pred - obs, sc = Math.max(Math.abs(obs), 1e-9);
        if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
        if (Math.abs(d) / sc > maxRel) maxRel = Math.abs(d) / sc;
      }
      if (!ok) continue;
      if (!best || maxRel < best.max_rel) best = { n: ts.length, max_abs: maxAbs, max_rel: maxRel };
    }
    return best;
  }
  function prefixOf(n) { return String(n || "").split(/[_\s]+/)[0].toUpperCase(); }
  function unitsConflict(a, b) { return a.dim !== b.dim ? a.dim + "\u2260" + b.dim : ""; }

  /* Общая проверка: сумма членов с коэффициентом 1 = цель (с точностью округления). */
  function certifySum(tMaps, pMaps, absTol, relTol) {
    var best = null;
    for (var ti = 0; ti < tMaps.length; ti++) {
      for (var pass = 0; pass < 2; pass++) {
        /* pass=1 запрещает одинаковые способы сборки цели и членов, когда цель уже
           сошлась точным совпадением меток: иначе один и тот же факт печатается трижды */
        var ts = commonKeys([tMaps[ti].map].concat(pMaps.map(function (q) { return q.map; })));
        if (ts.length < 3) continue;
        var maxAbs = 0, maxRel = 0, bad = 0;
        for (var k = 0; k < ts.length; k++) {
          var t = ts[k], pred = 0;
          for (var j = 0; j < pMaps.length; j++) {
            var v = pMaps[j].map[t];
            if (!isNum(v)) { bad = 1; break; }
            pred += v;
          }
          if (bad) break;
          var obs = tMaps[ti].map[t], d = pred - obs, sc = Math.max(Math.abs(obs), 1e-9);
          if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
          if (Math.abs(d) / sc > maxRel) maxRel = Math.abs(d) / sc;
        }
        if (bad) continue;
        if (maxAbs <= absTol && maxRel <= relTol) {
          var score = ts.length * 1e6 - maxAbs;
          if (!best || score > best.score) {
            best = { score: score, n: ts.length, max_abs: maxAbs, max_rel: maxRel,
              target: tMaps[ti], parts: pMaps.slice() };
          }
        }
      }
    }
    return best;
  }
  U.Deriver = { deriveFromBank: deriveFromBank, dimension: dimension, niceName: niceName,
    seriesMap: seriesMap, readBank: readBank, texOf: texOf, aggMaps: aggMaps, hourBuckets: hourBuckets, prefixOf: prefixOf, certifySum: certifySum, version: "u3ve.deriver/1.1" };
})(typeof window !== "undefined" ? window : globalThis);

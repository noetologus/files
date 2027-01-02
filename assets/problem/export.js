/* Export a portfolio as a stable JSON artifact, a Markdown engineering report,
   or a short mathematization brief.  No DOM and no download: callers decide how
   to deliver the string. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  function stable(value) {
    if (U.CanonicalJSON && typeof U.CanonicalJSON.stringify === "function") return U.CanonicalJSON.stringify(value);
    function walk(v, seen) {
      if (v === null || typeof v !== "object") return v;
      if (seen.indexOf(v) >= 0) throw new Error("circular");
      seen.push(v);
      var out = Array.isArray(v) ? v.map(function (x) { return walk(x, seen); }) : Object.keys(v).sort().reduce(function (o, k) { o[k] = walk(v[k], seen); return o; }, {});
      seen.pop();
      return out;
    }
    return JSON.stringify(walk(value, []));
  }
  function digest(pf) {
    if (U.FNV1a && typeof U.FNV1a.hex64 === "function") return "fnv1a-64:" + U.FNV1a.hex64(stable(pf));
    var s = stable(pf), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return "fnv1a-32:" + (h >>> 0).toString(16);
  }
  function pct(v) { return Math.round(Number(v || 0) * 100) + "%"; }
  function n(v, d) { return Number(v || 0).toFixed(d == null ? 1 : d); }
  function esc(s) { return String(s == null ? "" : s).replace(/\|/g, "\\|").replace(/\n/g, " "); }

  function report(pf, atlas, opts) {
    opts = opts || {};
    var rank = opts.ranking || PS.Ensemble.rank(pf, opts);
    var st = opts.structure || PS.Ensemble.structure(pf);
    var gates = opts.gates || PS.Gates.runAll(pf, atlas, opts);
    var trace = opts.trace || PS.Gates.traceability(pf);
    var sum = PS.Portfolio.summary(pf);
    var L = [];
    L.push("# Портфель проблем: " + (pf.title || "без названия"));
    L.push("");
    L.push("Предприятие: **" + (pf.enterprise || "не задано") + "**  ");
    L.push("Онтология: " + (pf.ontology && pf.ontology.atlasId || "atlas") + " · " + (pf.ontology && pf.ontology.version || "") + "  ");
    L.push("Артефакт: `" + pf.id + "` · digest `" + digest(pf) + "`");
    L.push("");
    L.push("## 1. Сводка");
    L.push("");
    L.push("| показатель | значение |");
    L.push("|---|---:|");
    L.push("| экземпляров | " + sum.instances + " |");
    L.push("| подтверждено | " + sum.confirmed + " |");
    L.push("| предложено | " + sum.proposed + " |");
    L.push("| отклонено | " + sum.rejected + " |");
    L.push("| связей | " + sum.relations + " (подтверждено " + sum.confirmedRelations + ") |");
    L.push("| канонических узлов | " + sum.canonicalNodes + " |");
    L.push("| MR-1+ | " + (sum.math["MR-1"] + sum.math["MR-2"] + sum.math["MR-3"]) + " |");
    L.push("");
    L.push("## 2. Ранжирование");
    L.push("");
    L.push("Приоритет — многомерный профиль, а не одна истина. `local` — взвешенная значимость; `systemic` — вклад влияния; `band` — диапазон места при возмущении весов и оценок.");
    L.push("");
    L.push("| # | проблема | слой | similarity | local | systemic | band | MR |");
    L.push("|---:|---|---|---:|---:|---:|---|---|");
    rank.rows.forEach(function (r) {
      L.push("| " + r.rank + " | " + esc(r.title) + " | " + esc(r.layer) + " | " + pct(r.profile.similarity) + " | " + n(r.local) + " | " + n(r.systemic) + " | " + r.band[0] + "–" + r.band[1] + " | " + r.mathReadiness + " |");
    });
    L.push("");
    L.push("## 3. Структура");
    L.push("");
    L.push("Кластеров: **" + st.clusterCount + "**, типизированных связей: **" + st.structuralRelations + "**, плотность: **" + st.density + "**.");
    if (st.hubs.length) L.push("\nХабы: " + st.hubs.map(function (h) { return esc(h.title) + " (" + h.degree + ")"; }).join(", ") + ".");
    if (st.isolated.length) L.push("\nИзолированные: " + st.isolated.map(function (id) { var x = (pf.instances || []).filter(function (y) { return y.id === id; })[0]; return esc(x ? x.title : id); }).join(", ") + ".");
    if (st.commonCauses.length) L.push("\nОбщие причины: " + st.commonCauses.map(function (h) { return esc(h.title) + " → " + h.out; }).join(", ") + ".");
    if (st.cycles.length) L.push("\nПричинные циклы: " + st.cycles.length + ".");
    if (st.conflicts.length) L.push("\nПротиворечия: " + st.conflicts.length + ".");
    L.push("");
    L.push("## 4. Пробелы");
    L.push("");
    var gaps = PS.Alignment.gaps(atlas, pf, opts);
    if (!gaps.length) L.push("Явных пробелов не обнаружено (это не доказательство полноты).");
    else gaps.forEach(function (g) { L.push("- **" + g.code + "** " + g.message); });
    L.push("");
    L.push("## 5. Engineering gates");
    L.push("");
    L.push("| gate | статус | причина |");
    L.push("|---|---|---|");
    gates.gates.forEach(function (g) { L.push("| " + g.label + " | **" + g.status + "** | " + esc(g.reasons.slice(0, 3).join("; ")) + " |"); });
    L.push("");
    L.push("Следующий gate: **" + (gates.next || "—") + "**. Готовность к ТЗ: **" + (gates.readyForSpec ? "да" : "нет") + "**.");
    L.push("");
    L.push("## 6. Трассируемость");
    L.push("");
    L.push("| проблема | требования | компоненты | тесты |");
    L.push("|---|---|---|---|");
    trace.chains.forEach(function (c) {
      L.push("| " + esc(c.title) + " | " + (c.requirements.join(", ") || "—") + " | " + (c.components.join(", ") || "—") + " | " + (c.tests.join(", ") || "—") + " |");
    });
    L.push("");
    L.push("## 7. Оговорки");
    L.push("");
    L.push("- Сходство с каноническим узлом — не актуальность и не критичность; это разные оси.");
    L.push("- Связи атласа — навигационное свидетельство; причинной связью они становятся только после типизированного утверждения.");
    L.push("- ИИ предлагает; инженер подтверждает. Каждое утверждение хранит origin и status.");
    L.push("- Неполнота не скрывается: `conditional` разрешает предварительную работу с явными гипотезами.");
    return L.join("\n") + "\n";
  }

  function artifact(pf, atlas, opts) {
    opts = opts || {};
    var rank = opts.ranking || PS.Ensemble.rank(pf, opts);
    var st = opts.structure || PS.Ensemble.structure(pf);
    var gates = opts.gates || PS.Gates.runAll(pf, atlas, opts);
    var trace = opts.trace || PS.Gates.traceability(pf);
    return {
      schema: "u3ve.problem-report/1.0",
      generatedAt: opts.at || "",
      digest: digest(pf),
      portfolio: pf,
      summary: PS.Portfolio.summary(pf),
      ranking: rank,
      structure: st,
      gaps: PS.Alignment.gaps(atlas, pf, opts),
      gates: gates,
      traceability: trace,
      method: "graph source of truth; sparse tensor projection rebuilt on demand; no hidden score"
    };
  }

  function brief(pf, instanceId, atlas) {
    var x = (pf.instances || []).filter(function (y) { return y.id === instanceId; })[0];
    if (!x) return "";
    var nodes = (x.canonicalNodeIds || []).map(function (id) { return atlas && atlas.byId[id]; }).filter(Boolean);
    var L = [];
    L.push("# Математизационный бриф: " + x.title);
    L.push("");
    L.push("Проблема предприятия: " + (x.statement || "—"));
    L.push("Границы: " + (x.scope || "—"));
    L.push("Отличие от канонического узла: " + (x.deviation || "—"));
    L.push("");
    L.push("## Канонические узлы");
    nodes.forEach(function (n) {
      L.push("### " + n.title);
      L.push("Входы: " + (n.inputs.join("; ") || "—"));
      L.push("Выходы: " + (n.outputs.join("; ") || "—"));
      L.push("Ограничения: " + (n.constraints.join("; ") || "—"));
      L.push("Метрики: " + (n.metrics.join("; ") || "—"));
      L.push("Математика: " + (n.math.summary || "—"));
      L.push("");
    });
    L.push("## Готовность");
    L.push("MR: " + x.mathReadiness);
    L.push("Переменные: " + ((x.mathNeeds && x.mathNeeds.variables || []).join("; ") || "—"));
    L.push("Данные: " + ((x.mathNeeds && x.mathNeeds.data || []).join("; ") || "—"));
    L.push("Модели: " + ((x.mathNeeds && x.mathNeeds.models || []).join("; ") || "—"));
    L.push("");
    L.push("## Ограничение ответственности");
    L.push("Если данных или причинной связи нет, математизатор обязан сказать «модель пока невозможна» и назвать, что измерить. Красивое, но недостоверное уравнение хуже отказа.");
    return L.join("\n") + "\n";
  }

  PS.Export = { stable: stable, digest: digest, report: report, artifact: artifact, brief: brief };
})(typeof window !== "undefined" ? window : globalThis);

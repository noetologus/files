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
    L.push("| отклонённых узлов | " + (sum.rejectedNodes || 0) + " |");
    L.push("| отложенных узлов | " + (sum.deferredNodes || 0) + " |");
    L.push("| связей | " + sum.relations + " (подтверждено " + sum.confirmedRelations + ") |");
    L.push("| канонических узлов | " + sum.canonicalNodes + " |");
    L.push("| MR-1+ | " + (sum.math["MR-1"] + sum.math["MR-2"] + sum.math["MR-3"]) + " |");
    L.push("| предложений нового узла | " + (sum.proposals || 0) + " |");
    L.push("| узлов на ре-валидации | " + (sum.revalidation || 0) + " |");
    if (pf.profile && (pf.profile.name || pf.profile.domain || pf.profile.scale)) {
      L.push("| профиль предприятия | " + [pf.profile.name, pf.profile.domain, pf.profile.scale].filter(Boolean).join(" · ") + " |");
    }
    L.push("");
    L.push("## 2. Ранжирование");
    L.push("");
    L.push("Приоритет — многомерный профиль, а не одна истина. `L` — локальная значимость; `P` — системный приоритет; `E` — эффект устранения; `R` — ранг с учётом уверенности; `band` — диапазон места при возмущении весов и оценок.");
    L.push("");
    L.push("| # | проблема | слой | similarity | L | P | E | R | band | MR |");
    L.push("|---:|---|---|---:|---:|---:|---:|---:|---|---|");
    rank.rows.forEach(function (r) {
      L.push("| " + r.rank + " | " + esc(r.title) + " | " + esc(r.layer) + " | " + pct(r.profile.similarity) + " | " + n(r.local) + " | " + n(r.systemic) + " | " + n(r.effect) + " | " + n(r.confidenceRank) + " | " + r.band[0] + "–" + r.band[1] + " | " + r.mathReadiness + " |");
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
    L.push("## 5. Базис и позиционирование");
    L.push("");
    if (PS.Basis) {
      var bm = PS.Basis.matrix(pf, atlas);
      L.push("Размерность B: **" + bm.shape[0] + " × " + bm.shape[1] + "** (экземпляры × оси). Это проекция графа, не хранилище.");
      L.push("");
      L.push("| экземпляр | " + bm.axes.join(" | ") + " |");
      L.push("|---|" + bm.axes.map(function () { return "---:"; }).join("|") + "|");
      bm.rows.forEach(function (row) {
        L.push("| " + esc(row.title) + " | " + row.vector.map(function (v) { return n(v, 2); }).join(" | ") + " |");
      });
      var bg = PS.Basis.gaps(pf, atlas);
      L.push("");
      L.push("Пустые оси: " + (bg.emptyAxes.length ? bg.emptyAxes.join(", ") : "нет") + ". Пустые слои: " + (bg.emptyLayers.length ? bg.emptyLayers.join(", ") : "нет") + ".");
    } else L.push("Модуль базиса не загружен.");
    L.push("");
    L.push("## 6. Врата готовности G1–G5");
    L.push("");
    var readiness = PS.Gates.readiness ? PS.Gates.readiness(pf, atlas, opts) : { gates: [] };
    L.push("| gate | статус | критерии |");
    L.push("|---|---|---|");
    readiness.gates.forEach(function (g) {
      L.push("| " + g.id + " · " + esc(g.label) + " | **" + g.status + "** | " + g.rows.map(function (row) { return esc(row[0]) + ": " + esc(row[1]); }).join("; ") + " |");
    });
    L.push("");
    L.push("## 7. Engineering gates");
    L.push("");
    L.push("| gate | статус | причина |");
    L.push("|---|---|---|");
    gates.gates.forEach(function (g) { L.push("| " + g.label + " | **" + g.status + "** | " + esc(g.reasons.slice(0, 3).join("; ")) + " |"); });
    L.push("");
    L.push("Следующий gate: **" + (gates.next || "—") + "**. Готовность к ТЗ: **" + (gates.readyForSpec ? "да" : "нет") + "**.");
    L.push("");
    L.push("## 8. Трассируемость");
    L.push("");
    L.push("| проблема | требования | компоненты | тесты |");
    L.push("|---|---|---|---|");
    trace.chains.forEach(function (c) {
      L.push("| " + esc(c.title) + " | " + (c.requirements.join(", ") || "—") + " | " + (c.components.join(", ") || "—") + " | " + (c.tests.join(", ") || "—") + " |");
    });
    L.push("");
    if (PS.POCS) {
      L.push("## 9. POCS-базис");
      L.push("");
      var pq = PS.POCS.quality(pf, atlas, opts);
      L.push("Профиль базиса, не одна оценка: " + pq.profile.map(function (c) { return c.label + " " + pct(c.score); }).join("; ") + ".");
      L.push("");
      var pm = PS.POCS.matrix(pf, atlas, opts);
      L.push("| проблема | " + PS.POCS.AXES.map(function (a) { return esc(a.label); }).join(" | ") + " |");
      L.push("|---|" + PS.POCS.AXES.map(function () { return "---"; }).join("|") + "|");
      pm.rows.forEach(function (r) {
        L.push("| " + esc(r.title) + " | " + PS.POCS.AXES.map(function (a) { return esc((r.coordinates[a.key].values || []).join(", ")); }).join(" | ") + " |");
      });
      L.push("");
    }
    if (PS.PFSAE) {
      L.push("## 9.1. PRB × UFKB");
      L.push("");
      var dual = PS.PFSAE.portfolio(pf, atlas, opts);
      L.push("Позиционировано: **" + dual.positioned + "** из **" + dual.rows.length + "**; требует реконструкции: **" + dual.needsReconstruction + "**. Это профиль соответствия, не доказательство модели.");
      L.push("");
      L.push("| проблема | статус | топ-паттерн | оценка | неизвестные PRB |");
      L.push("|---|---|---|---:|---|");
      dual.rows.forEach(function (r) {
        var top = r.alignment && r.alignment.selected && r.alignment.selected[0];
        L.push("| " + esc(r.title || r.problemId) + " | " + esc(r.status || "—") + " | " + esc(top ? top.patternLabel : "—") + " | " + (top ? pct(top.score) : "—") + " | " + esc((r.prb && r.prb.unknowns || []).join(", ") || "—") + " |");
      });
      L.push("");
    }
    L.push("## 10. Допуск прототипа");
    L.push("");
    var eligibility = PS.Gates.prototypeEligibility ? PS.Gates.prototypeEligibility(pf, atlas, opts) : null;
    if (eligibility) {
      L.push("Вердикт: **" + eligibility.verdict + "**. Это не «идеальное ТЗ», а граница трассированного подграфа, который можно собрать бесплатно.");
      L.push("");
      L.push("| проверка | результат | подробности |");
      L.push("|---|---|---|");
      eligibility.checks.forEach(function (c) { L.push("| " + esc(c.label) + " | **" + (c.ok ? "pass" : "fail") + "** | " + esc(c.detail) + " |"); });
      L.push("");
    }
    L.push("## 11. Оговорки");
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
    var eligibility = opts.eligibility || (PS.Gates.prototypeEligibility ? PS.Gates.prototypeEligibility(pf, atlas, opts) : null);
    var audit = opts.audit || (PS.Gates.auditArtifact ? PS.Gates.auditArtifact(pf, atlas, opts) : null);
    return {
      schema: "u3ve.problem-report/1.0",
      generatedAt: opts.at || "",
      digest: digest(pf),
      portfolio: pf,
      profile: pf.profile || null,
      summary: PS.Portfolio.summary(pf),
      ranking: rank,
      structure: st,
      basis: PS.Basis ? PS.Basis.matrix(pf, atlas) : null,
      basisMap: PS.Basis ? PS.Basis.map(pf, atlas) : null,
      basisGaps: PS.Basis ? PS.Basis.gaps(pf, atlas) : null,
      readiness: PS.Gates.readiness ? PS.Gates.readiness(pf, atlas, opts) : null,
      gaps: PS.Alignment.gaps(atlas, pf, opts),
      gates: gates,
      traceability: trace,
      pocs: PS.POCS ? { matrix: PS.POCS.matrix(pf, atlas, opts), quality: PS.POCS.quality(pf, atlas, opts),
        gaps: PS.POCS.gaps(pf, atlas, opts), analogies: PS.POCS.analogies(pf, atlas, opts),
        structures: PS.MathStructures ? PS.MathStructures.matrix(pf, atlas) : null } : null,
      dualBasis: PS.PFSAE ? { schema: PS.PFSAE.VERSION, portfolio: PS.PFSAE.portfolio(pf, atlas, opts),
        alignments: PS.PFSAE.registry(pf, atlas, opts),
        prb: PS.PRB ? { categories: PS.PRB.CATEGORIES, ddd: PS.PRB.DDD, distinctions: PS.PRB.DISTINCTIONS } : null,
        ufkb: PS.UFKB ? { levels: PS.UFKB.LEVELS, fitKeys: PS.UFKB.FIT_KEYS,
          statusLadder: PS.UFKB.STATUS_LADDER, registries: PS.UFKB.REGISTRIES,
          theories: PS.UFKB.THEORIES, patterns: PS.UFKB.PATTERNS, operators: PS.UFKB.OPERATORS,
          primitives: PS.UFKB.PRIMITIVES } : null } : null,
      ftp: PS.FTP && PS.FTP.snapshot ? PS.FTP.snapshot() : null,
      prototypeEligibility: eligibility,
      audit: audit,
      proposals: pf.proposals || [],
      revalidation: pf.revalidation || [],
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
    if (PS.POCS) {
      var pp = PS.POCS.position(x, nodes[0], { portfolio: pf });
      L.push("## POCS-координаты");
      PS.POCS.AXES.forEach(function (a) { L.push("- " + a.label + ": " + pp.coordinates[a.key].values.join(", ")); });
      L.push("");
    }
    if (PS.PFSAE) {
      var pos = PS.PFSAE.position(x, nodes[0], { portfolio: pf });
      L.push("## PRB × UFKB");
      L.push("Статус: " + pos.status + ". Наблюдаемость: " + pos.signature.observability + ".");
      L.push("PRB: " + PS.PRB.COMPONENTS.map(function (c) { return c.symbol + "=" + (pos.prb.components[c.key].value || "UNKNOWN"); }).join("; "));
      L.push("");
      L.push("| паттерн | оценка | статус | теории |");
      L.push("|---|---:|---|---|");
      pos.alignment.selected.forEach(function (c) { L.push("| " + esc(c.patternLabel) + " | " + pct(c.score) + " | " + c.status + " | " + esc(c.theoryLabels.join(", ")) + " |"); });
      L.push("");
      if (pos.gaps.length) {
        L.push("Пробелы:");
        pos.gaps.slice(0, 12).forEach(function (g) { L.push("- " + g.message); });
        L.push("");
      }
    }
    L.push("## Ограничение ответственности");
    L.push("Если данных или причинной связи нет, математизатор обязан сказать «модель пока невозможна» и назвать, что измерить. Красивое, но недостоверное уравнение хуже отказа.");
    return L.join("\n") + "\n";
  }

  PS.Export = { stable: stable, digest: digest, report: report, artifact: artifact, brief: brief };
})(typeof window !== "undefined" ? window : globalThis);

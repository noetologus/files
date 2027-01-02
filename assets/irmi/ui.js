/* IRMI P0.1 read-only demo UI. It renders the stored demo record; it never
   recomputes or invents a verdict in the browser. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var state = { demo: null, current: null };
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = String(text); return x; }
  function clear(x) { while (x && x.firstChild) x.removeChild(x.firstChild); }
  function chip(text, cls) { return el("span", "problem-chip" + (cls ? " " + cls : ""), text); }
  function renderList() {
    var host = $("irmi-list"); clear(host);
    (state.demo.scenarios || []).forEach(function (s) {
      var b = el("button", "problem-btn ghost", s.id + " · " + s.run.verdict);
      b.style.display = "block"; b.style.width = "100%"; b.style.margin = "4px 0"; b.style.textAlign = "left";
      b.addEventListener("click", function () { state.current = s; renderDetail(); });
      host.appendChild(b);
    });
  }
  function table(rows, head) {
    var t = el("table", "problem-table"), thead = el("thead"), tr = el("tr");
    head.forEach(function (h) { tr.appendChild(el("th", null, h)); }); thead.appendChild(tr); t.appendChild(thead);
    var tb = el("tbody"); rows.forEach(function (r) { var x = el("tr"); r.forEach(function (c) { x.appendChild(el("td", null, c)); }); tb.appendChild(x); });
    t.appendChild(tb); return t;
  }
  function renderDetail() {
    var host = $("irmi-detail"); clear(host); var s = state.current;
    if (!s) { host.appendChild(el("p", "problem-note", "Выберите сценарий слева.")); return; }
    host.appendChild(el("div", "problem-eyebrow", "02 · " + s.id + " · intent " + s.intent));
    var h = el("div", "problem-row"); h.appendChild(chip(s.run.verdict, s.run.verdict === "COMPLETED" ? "good" : s.run.verdict === "INCONCLUSIVE" ? "hot" : "bad"));
    h.appendChild(chip("plan " + (s.plan.hash || "").slice(0, 18))); h.appendChild(chip("edges " + s.plan.edges.length));
    host.appendChild(h);
    host.appendChild(el("p", "problem-note", "BuildPlan: " + (s.plan.valid ? "допустим" : "частичный") + " · strategy " + s.plan.strategy + " · unresolved " + s.plan.unresolved.length + " · results " + s.run.results.length));
    host.appendChild(el("div", "problem-eyebrow", "Модели и адаптеры"));
    host.appendChild(table(s.plan.models.map(function (m) { return [m.id, m.version]; }), ["model", "version"]));
    if (s.plan.adapters.length) host.appendChild(table(s.plan.adapters.map(function (a) { return [a.id, a.version]; }), ["adapter", "version"]));
    host.appendChild(el("div", "problem-eyebrow", "Связи"));
    if (!s.plan.edges.length) host.appendChild(el("p", "problem-note", "Связей нет: L0-сосуществование моделей."));
    else host.appendChild(table(s.plan.edges.map(function (e) { return [e.kind, e.from.model + "." + e.from.port, e.to.model + "." + e.to.port, e.adapter || "direct"]; }), ["kind", "from", "to", "adapter"]));
    if (s.plan.unresolved.length) {
      host.appendChild(el("div", "problem-eyebrow", "Unresolved / следующий шаг"));
      host.appendChild(table(s.plan.unresolved.map(function (u) { return [u.type, u.locus, u.next_action, u.blocking ? "blocking" : "open", u.description]; }), ["type", "locus", "next", "status", "description"]));
    }
    if (s.run.results.length) {
      host.appendChild(el("div", "problem-eyebrow", "RunRecord · " + s.run.verdict));
      host.appendChild(table(s.run.results.map(function (r) { return [r.model, r.port, String(r.value), r.unit]; }), ["model", "port", "value", "unit"]));
    }
    if (s.run.conflicts.length) {
      host.appendChild(el("div", "problem-eyebrow", "Conflicts (не усредняются)"));
      s.run.conflicts.forEach(function (c) { host.appendChild(el("p", "problem-note", c.description)); });
    }
  }
  function renderReality(d) {
    var host = $("irmi-reality"); if (!host) return; clear(host);
    if (!d) { host.appendChild(el("p", "problem-note", "Reality-демо не загружено.")); return; }
    host.appendChild(el("div", "problem-eyebrow", "03 · Reality Basis · " + d.record.id));
    var h = el("div", "problem-row");
    h.appendChild(chip("klir " + d.signature.klir)); h.appendChild(chip("time " + d.signature.time));
    h.appendChild(chip("ladder " + (d.alignment.ladder.max || "—")));
    host.appendChild(h);
    host.appendChild(el("p", "problem-note", "8 измерений + 2 трансверсали. Значения уровней вычислены из количества элементов и их статусов; диагностика и DDD не являются утверждением истины."));
    var dims = Object.keys(d.signature.dims).map(function (k) { return [k, String(d.signature.dims[k])]; });
    host.appendChild(table(dims, ["dimension", "level"]));
    host.appendChild(el("div", "problem-eyebrow", "Alignment"));
    host.appendChild(el("p", "problem-note", "patterns: matched " + d.alignment.summary.patterns_matched + " · partial " + d.alignment.summary.patterns_partial + " · theories: candidates " + d.alignment.summary.candidates + " · incompatible " + d.alignment.summary.incompatible));
    host.appendChild(el("p", "problem-note", "composition: " + (d.alignment.composition.selected.length ? d.alignment.composition.selected.join(", ") : "нет") + " · status " + d.alignment.composition.status));
    if (d.counterfactual) {
      host.appendChild(el("div", "problem-eyebrow", "Counterfactual audit · приоритет пустых измерений"));
      host.appendChild(table(d.counterfactual.dimensions.filter(function (x) { return x.nodes; }).slice(0, 6).map(function (x) { return [x.dim, String(x.nodes), String(x.mean_opened), String(x.mean_baseline)]; }), ["dim", "nodes", "opened mean", "baseline mean"]));
    }
    if (d.ddd.objects.length) {
      host.appendChild(el("div", "problem-eyebrow", "DDD / противоречия и развитие"));
      host.appendChild(table(d.ddd.objects.slice(0, 8).map(function (o) { return [o.type, o.rule, o.name, o.status]; }), ["type", "rule", "name", "status"]));
    }
    host.appendChild(el("div", "problem-eyebrow", "Вопросы инженеру · приоритет по открываемым теориям"));
    host.appendChild(table(d.questions.questions.slice(0, 8).map(function (q) { return [q.trigger, String(q.priority), q.text.slice(0, 180)]; }), ["trigger", "priority", "question"]));
    host.appendChild(el("p", "problem-note", "Статус: " + (d.alignment.ladder.max || "—") + ". Полный фрагмент ТЗ и 27 паттернов/70 теорий — в out/irmi/reality.json."));
  }
  function renderAtlasAudit(a) {
    var host = $("irmi-atlas-audit"); if (!host) return; clear(host);
    if (!a) { host.appendChild(el("p", "problem-note", "Atlas audit не загружен.")); return; }
    host.appendChild(el("div", "problem-eyebrow", "04 · Atlas audit · " + a.counts.nodes + " узлов"));
    host.appendChild(el("p", "problem-note", "Ноль измерения означает отсутствие свидетельства, а не измеренный ноль. Аудит — вход для вопросов, а не утверждение истины."));
    var dims = Object.keys(a.dims.mean).map(function (k) { return [k, String(a.dims.mean[k]), String(a.dims.empty[k] || 0)]; });
    host.appendChild(table(dims, ["dimension", "mean level", "empty nodes"]));
    if (a.layers && a.layers.length) host.appendChild(table(a.layers.map(function (x) { return [x.layer, String(x.nodes), String(x.mean.D5), String(x.mean.D6)]; }), ["layer", "nodes", "D5 mean", "D6 mean"]));
  }
  function renderComposition(pf) {
    var host = $("irmi-composition"); if (!host) return; clear(host);
    var PS = U.ProblemSpace || {};
    if (!PS.Ports || !PS.Category) { host.appendChild(el("p", "problem-note", "Ports/category modules are not loaded.")); return; }
    if (!pf) { host.appendChild(el("p", "problem-note", "Демонстрационный портфель не загружен.")); return; }
    var p = PS.Ports.fromPortfolio(pf, { byId: {} });
    var c = PS.Category.fromPortfolio(pf, { byId: {} });
    host.appendChild(el("div", "problem-eyebrow", "05 · Ports & category · " + pf.title));
    var h = el("div", "problem-row");
    h.appendChild(chip("ports " + p.assembly.status, p.assembly.status === "COMPLETE" ? "good" : "hot"));
    h.appendChild(chip("objects " + c.check.objects)); h.appendChild(chip("morphisms " + c.check.morphisms));
    h.appendChild(chip("laws " + (c.check.ok ? "OK" : "FAIL"), c.check.ok ? "good" : "bad"));
    host.appendChild(h);
    host.appendChild(el("p", "problem-note", "Порт: direction + domain + kind + unit + scope + cardinality. Морфизм — только подтверждённая структурная связь; причинность требует отдельного сертификата."));
    host.appendChild(table(p.components.slice(0, 8).map(function (x) { return [x.id, String(x.ports.length), String(x.diagnostics.length)]; }), ["component", "ports", "errors"]));
    if (p.assembly.unresolved.length) host.appendChild(table(p.assembly.unresolved.slice(0, 8).map(function (x) { return [x.code, x.locus, x.message]; }), ["code", "locus", "message"]));
    var objs = c.category.objects.slice(0, 2);
    if (objs.length === 2) {
      var po = PS.Category.pushout(objs[0], objs[1]);
      host.appendChild(el("p", "problem-note", "Pushout: " + po.status + " · universal " + (po.universal ? "да" : "не доказано") + " · портов " + po.ports.length + " · конфликтов " + po.conflicts.length));
    }
    host.appendChild(el("p", "problem-note", "Это presentation-only слой: он не строит модель и не выбирает теорию."));
  }
  function start() {
    var status = $("irmi-status");
    Promise.all([
      fetch("data/irmi/demo.json?v=1").then(function (r) { if (!r.ok) throw new Error("demo " + r.status); return r.json(); }),
      fetch("data/irmi/reality-demo.json?v=2").then(function (r) { if (!r.ok) return null; return r.json(); }),
      fetch("data/irmi/atlas-audit.json?v=2").then(function (r) { if (!r.ok) return null; return r.json(); }),
      fetch("data/atlas/problem-demo-portfolio.json?v=1").then(function (r) { if (!r.ok) return null; return r.json(); })
    ]).then(function (all) {
      var d = all[0]; state.demo = d; state.current = d.scenarios[0] || null; renderList(); renderDetail(); renderReality(all[1]); renderAtlasAudit(all[2]); renderComposition(all[3]);
      if (status) status.textContent = d.scenarios.length + " сценариев · Reality Basis · ports · read-only";
    }).catch(function (e) { if (status) status.textContent = "ошибка: " + e.message; var h = $("irmi-detail"); if (h) { clear(h); h.appendChild(el("p", "problem-note", "Не удалось загрузить IRMI demo: " + e.message)); } });
  }
  IRMI.UI = { start: start, state: state };
})(typeof window !== "undefined" ? window : globalThis);

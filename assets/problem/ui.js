/* Problem Engineering Workspace UI.
   Presentation only: every score, diagnostic and gate comes from the engine.
   The page never invents a number and never confirms an AI claim. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var document = global.document;
  var STORE_KEY = "u3ve.problem.portfolio.v1";
  var ATLAS_URL = "data/atlas/problem-slice.json";
  var DEMO_URL = "data/atlas/problem-demo-portfolio.json";
  var state = {
    atlas: null, index: null, prepared: null, portfolio: null,
    selectedNodeId: null, selectedInstanceId: null, alignment: null,
    neighbors: null, view: "list", storage: null, candidateId: null
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text != null) x.textContent = String(text);
    return x;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function chip(text, cls) { return el("span", "problem-chip" + (cls ? " " + cls : ""), text); }
  function btn(text, cls, fn) {
    var b = el("button", "problem-btn" + (cls ? " " + cls : ""), text);
    if (fn) b.addEventListener("click", fn);
    return b;
  }
  function note(text) { return el("p", "problem-note", text); }
  function pct(v) { return Math.round(Number(v || 0) * 100) + "%"; }
  function fixed(v, d) { return Number(v || 0).toFixed(d == null ? 1 : d); }
  function toast(text) {
    var t = $("problem-toast"); if (!t) return;
    t.textContent = text; t.classList.add("show");
    clearTimeout(toast._timer); toast._timer = setTimeout(function () { t.classList.remove("show"); }, 3600);
  }
  function save() {
    if (!state.storage || !state.portfolio) return;
    state.storage.setJSON(STORE_KEY, state.portfolio);
    var d = $("digest-line");
    if (d) d.textContent = "digest: " + PS.Export.digest(state.portfolio);
  }
  function loadStored() {
    if (!state.storage) return null;
    var pf = state.storage.getJSON(STORE_KEY, null);
    if (!pf || pf.schema !== PS.Ontology.PORTFOLIO_SCHEMA) return null;
    var v = PS.Ontology.validatePortfolio(pf, state.index);
    return v.ok ? pf : null;
  }
  function newPortfolio() {
    return PS.Ontology.createPortfolio({
      title: "Портфель проблем предприятия", enterprise: "",
      at: new Date().toISOString(),
      atlasId: (state.atlas.source && state.atlas.source.url) || "atlas.emd.energy",
      source: (state.atlas.source && state.atlas.source.url) || ""
    });
  }

  function renderTree() {
    var host = $("atlas-tree"); clear(host);
    var roots = (state.index.roots && state.index.roots.length) ? state.index.roots : state.index.nodes.filter(function (n) { return !n.parent; }).map(function (n) { return n.id; });
    roots.forEach(function (id) { host.appendChild(treeBranch(id, 0)); });
    $("tree-count").textContent = state.index.stats.nodes + " узлов · " + state.index.stats.problems + " проблем";
  }
  function treeBranch(id, depth) {
    var n = state.index.byId[id];
    if (!n) return el("div");
    var kids = state.index.children[id] || [];
    var wrap = el("div");
    if (kids.length) {
      var det = document.createElement("details");
      if (depth < 2) det.open = true;
      var sum = document.createElement("summary");
      sum.textContent = n.title;
      sum.title = n.kind + " · " + n.layer;
      sum.addEventListener("click", function () { openNode(id); });
      det.appendChild(sum);
      var box = el("div");
      kids.forEach(function (kid) { box.appendChild(treeBranch(kid, depth + 1)); });
      det.appendChild(box);
      wrap.appendChild(det);
      var open = el("button", "node-link", "открыть паспорт");
      open.style.marginLeft = "14px"; open.style.fontSize = "10.5px"; open.style.opacity = ".7";
      open.addEventListener("click", function () { openNode(id); });
      wrap.appendChild(open);
    } else {
      var b = el("button", "node-link", n.title);
      if (n.id === state.selectedNodeId) b.classList.add("active");
      var k = el("span", "kind", n.kind === "problem" ? "проблема" : n.kind);
      b.appendChild(k);
      b.addEventListener("click", function () { openNode(n.id); });
      wrap.appendChild(b);
    }
    return wrap;
  }

  function runSearch(query) {
    var host = $("atlas-results"); clear(host);
    if (!query) { toast("Опишите проблему словами: объект, симптом, причина, последствие."); return; }
    var a = PS.Alignment.align(state.index, query, { prepared: state.prepared, portfolio: state.portfolio, topK: 8 });
    state.alignment = a;
    var head = note("Решение: " + a.decision + ". " + (a.best ? "Лучший кандидат: " + a.best.title : "Кандидат не найден."));
    host.appendChild(head);
    a.candidates.forEach(function (c) {
      var b = el("button", "problem-result");
      b.appendChild(el("b", null, c.title));
      b.appendChild(el("span", null, c.kind + " · " + pct(c.score) + " · " + c.layer + " · " + c.state));
      b.addEventListener("click", function () {
        state.candidateId = c.nodeId;
        openNode(c.nodeId);
        if (state.alignment && state.alignment.best && state.alignment.best.nodeId === c.nodeId) renderAlignmentInto($("alignment-result"), state.alignment);
      });
      host.appendChild(b);
    });
    a.diagnostics.forEach(function (d) { host.appendChild(el("div", "problem-note", d.code + " · " + d.message)); });
    if (a.best) openNode(a.best.nodeId);
  }

  function openNode(id) {
    var n = state.index.byId[id];
    if (!n) return;
    state.selectedNodeId = id;
    state.selectedInstanceId = null;
    state.neighbors = null;
    state.candidateId = null;
    if (!state.alignment || !state.alignment.best || state.alignment.best.nodeId !== id) {
      state.alignment = PS.Alignment.align(state.index, [n.title, n.problem].join(" "), { prepared: state.prepared, portfolio: state.portfolio, topK: 8 });
    }
    renderTree();
    renderPassport(n);
    renderPortfolio();
  }

  function section(title, body, open) {
    var d = document.createElement("details");
    if (open) d.open = true;
    var s = document.createElement("summary"); s.textContent = title; d.appendChild(s);
    d.appendChild(body);
    return d;
  }
  function list(items, prefix) {
    if (!items || !items.length) return note(prefix || "—");
    var ul = el("ul");
    items.forEach(function (x) { ul.appendChild(el("li", null, x)); });
    return ul;
  }

  function renderPassport(n) {
    var host = $("passport"); clear(host);
    host.appendChild(el("div", "problem-eyebrow", "02 · Node passport"));
    host.appendChild(el("div", "crumb", (n.path.length ? n.path.join(" / ") : n.title)));
    host.appendChild(el("h1", null, n.title));
    var meta = el("div", "problem-row");
    meta.appendChild(chip(n.kind === "problem" ? "проблема" : n.kind, n.kind === "problem" ? "good" : ""));
    meta.appendChild(chip("слой: " + n.layer));
    if (n.criticality) meta.appendChild(chip("критичность " + n.criticality + "/5", n.criticality >= 4 ? "hot" : ""));
    if (n.trl != null) meta.appendChild(chip("TRL " + n.trl));
    meta.appendChild(chip("состояние: " + n.state, n.state === "open" ? "hot" : n.state === "solved" ? "good" : ""));
    host.appendChild(meta);
    host.appendChild(el("p", "summary", n.problem || "Описание не заполнено."));
    host.appendChild(section("Входы / выходы", list(["Входы: " + (n.inputs.join("; ") || "—"), "Выходы: " + (n.outputs.join("; ") || "—")]), true));
    host.appendChild(section("Ограничения / отказы / метрики", list(["Ограничения: " + (n.constraints.join("; ") || "—"), "Типовые отказы: " + (n.failureModes.join("; ") || "—"), "Метрики: " + (n.metrics.join("; ") || "—")])));
    if (n.math && (n.math.summary || n.math.titles.length)) {
      var mb = el("div");
      if (n.math.summary) mb.appendChild(el("div", "math", n.math.summary));
      if (n.math.titles.length) mb.appendChild(list(n.math.titles));
      host.appendChild(section("Математическая модель (" + n.math.items + ")", mb));
    }
    if (n.evidence.length) host.appendChild(section("Источники и доказательства", list(n.evidence.map(function (e) { return e.title + (e.url ? " — " + e.url : ""); }))));

    host.appendChild(el("div", "problem-sep"));
    host.appendChild(el("div", "problem-eyebrow", "Сопоставление с предприятием"));
    var ta = el("textarea", "problem-textarea");
    ta.id = "align-query";
    ta.value = [n.title, n.problem].filter(Boolean).join(". ");
    ta.setAttribute("aria-label", "Описание проблемы предприятия");
    host.appendChild(ta);
    var row = el("div", "problem-row"); row.style.marginTop = "7px";
    row.appendChild(btn("Рассчитать соответствие", "", function () {
      state.alignment = PS.Alignment.align(state.index, ta.value, { prepared: state.prepared, portfolio: state.portfolio, topK: 8 });
      renderAlignmentInto($("alignment-result"), state.alignment);
      var sim = $("prof-similarity");
      if (sim && state.alignment.best) { sim.value = Math.round(state.alignment.best.score * 100); syncProfiles(); }
    }));
    row.appendChild(btn("Спросить ассистента", "ghost", function () { askAssistant(n, ta.value); }));
    host.appendChild(row);
    var res = el("div", "problem-candidates"); res.id = "alignment-result";
    host.appendChild(res);
    renderAlignmentInto(res, state.alignment);

    host.appendChild(el("div", "problem-sep"));
    host.appendChild(el("div", "problem-eyebrow", "Профиль экземпляра"));
    var prof = el("div", "problem-profile");
    [
      ["similarity", "сходство, %", 0, 100, state.alignment && state.alignment.best ? Math.round(state.alignment.best.score * 100) : 0],
      ["applicability", "применимость", 0, 10, 5], ["importance", "значимость", 0, 10, 5],
      ["impact", "тяжесть", 0, 10, 5], ["urgency", "срочность", 0, 10, 5],
      ["frequency", "частота", 0, 10, 5], ["confidence", "уверенность", 0, 10, 5],
      ["coverage", "полнота", 0, 10, 5]
    ].forEach(function (p) {
      var lab = el("label");
      lab.appendChild(el("span", null, p[1]));
      var input = document.createElement("input"); input.type = "range"; input.min = p[2]; input.max = p[3]; input.step = 1;
      input.value = p[4]; input.id = "prof-" + p[0];
      var out = document.createElement("output"); out.id = "out-" + p[0]; out.textContent = input.value;
      input.addEventListener("input", function () { out.textContent = input.value; });
      lab.appendChild(input); lab.appendChild(out);
      prof.appendChild(lab);
    });
    host.appendChild(prof);

    var form = el("div");
    form.style.marginTop = "8px";
    function field(labelText, id, placeholder, value) {
      var wrap = el("div"); wrap.style.marginTop = "6px";
      wrap.appendChild(el("div", "problem-note", labelText));
      var inp = el("input", "problem-input"); inp.id = id; inp.placeholder = placeholder || ""; inp.value = value || "";
      wrap.appendChild(inp); return wrap;
    }
    form.appendChild(field("Название экземпляра", "inst-title", "как проблема называется у вас", n.title));
    form.appendChild(field("Границы: подразделение, актив, процесс", "inst-scope", "например, распределительная сеть Utrecht, LV"));
    form.appendChild(field("Чем отличается от канонического узла", "inst-deviation", "у нас работает иначе: ..."));
    var layerWrap = el("div"); layerWrap.style.marginTop = "6px";
    layerWrap.appendChild(el("div", "problem-note", "Слой"));
    var sel = document.createElement("select"); sel.className = "problem-select"; sel.id = "inst-layer";
    PS.Ontology.LAYERS.forEach(function (l) { var o = document.createElement("option"); o.value = l; o.textContent = l; if (l === n.layer) o.selected = true; sel.appendChild(o); });
    layerWrap.appendChild(sel); form.appendChild(layerWrap);
    var mrWrap = el("div"); mrWrap.style.marginTop = "6px";
    mrWrap.appendChild(el("div", "problem-note", "Готовность к математизации"));
    var mr = document.createElement("select"); mr.className = "problem-select"; mr.id = "inst-mr";
    ["MR-0", "MR-1", "MR-2", "MR-3"].forEach(function (m) { var o = document.createElement("option"); o.value = m; o.textContent = m; mr.appendChild(o); });
    mrWrap.appendChild(mr); form.appendChild(mrWrap);
    form.appendChild(field("Переменные (через запятую)", "inst-vars", "V, P, Q"));
    form.appendChild(field("Данные (через запятую)", "inst-data", "SCADA, PMU, smart meter"));
    form.appendChild(field("Модели / инструменты", "inst-models", "pandapower, LinDistFlow"));
    form.appendChild(field("Доказательство (одна строка)", "inst-evidence", "инцидент, пилот, измерение"));
    var conf = el("label", "problem-row"); conf.style.marginTop = "8px"; conf.style.fontSize = "12px";
    var cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "inst-confirm";
    conf.appendChild(cb); conf.appendChild(el("span", null, "подтвердить сразу (инженерное решение)")); form.appendChild(conf);
    host.appendChild(form);
    var add = el("div", "problem-row"); add.style.marginTop = "8px";
    add.appendChild(btn("Добавить в портфель", "", function () { addFromPassport(n, ta.value); }));
    add.appendChild(btn("Очистить оценки", "ghost", function () { openNode(n.id); }));
    host.appendChild(add);
    host.appendChild(el("div", "problem-note", "Сходство — качество соответствия узлу, а не актуальность. Актуальность, тяжесть, срочность и уверенность оцениваются отдельно."));
  }

  function renderAlignmentInto(host, a) {
    if (!host) return;
    clear(host);
    if (!a || !a.best) { host.appendChild(note("Кандидаты не рассчитаны.")); return; }
    var top = el("div", "problem-row"); top.style.justifyContent = "space-between";
    var score = el("div", "problem-score", Math.round(a.best.score * 100));
    score.appendChild(el("small", null, "% · " + a.decision));
    top.appendChild(score);
    top.appendChild(chip(a.best.kind, a.decision === "accept" ? "good" : a.decision === "review" ? "hot" : "bad"));
    host.appendChild(top);
    host.appendChild(note("Компоненты: title " + pct(a.best.components.title) + " · body " + pct(a.best.components.body) + " · tags " + pct(a.best.components.tags) + " · io " + pct(a.best.components.io) + " · path " + pct(a.best.components.path) + " · concept " + pct(a.best.components.concept)));
    a.candidates.slice(0, 6).forEach(function (c) {
      var b = el("button", "problem-candidate");
      b.appendChild(el("b", null, c.title));
      b.appendChild(el("span", null, c.kind + " · " + pct(c.score) + " · " + c.layer + " · " + c.state));
      if (c.nodeId === state.candidateId) b.classList.add("active");
      b.addEventListener("click", function () {
        state.candidateId = c.nodeId;
        state.alignment.best = c;
        renderAlignmentInto(host, state.alignment);
        var sim = $("prof-similarity"); if (sim) { sim.value = Math.round(c.score * 100); syncProfiles(); }
      });
      host.appendChild(b);
    });
    a.diagnostics.forEach(function (d) { host.appendChild(el("div", "problem-note", (d.severity === "warning" ? "⚠ " : "ℹ ") + d.code + " · " + d.message)); });
    if (a.proposal) host.appendChild(note("Предложение: новый узел. Ближайшие родители: " + a.proposal.nearestParents.map(function (p) { return p.title; }).join(", ")));
  }
  function syncProfiles() {
    ["similarity", "applicability", "importance", "impact", "urgency", "frequency", "confidence", "coverage"].forEach(function (k) {
      var i = $("prof-" + k), o = $("out-" + k); if (i && o) o.textContent = i.value;
    });
  }
  function chosen() {
    if (state.candidateId && state.alignment) {
      var hit = state.alignment.candidates.filter(function (c) { return c.nodeId === state.candidateId; })[0];
      if (hit) return hit;
    }
    return state.alignment && state.alignment.best;
  }
  function addFromPassport(n, query) {
    var c = chosen();
    if (!c) { toast("Сначала рассчитайте соответствие."); return; }
    var profile = { similarity: Number($("prof-similarity").value) / 100 };
    ["applicability", "importance", "impact", "urgency", "frequency", "confidence", "coverage"].forEach(function (k) { profile[k] = Number($("prof-" + k).value); });
    var evidence = ($("inst-evidence").value || "").split("|").filter(Boolean).map(function (t) { return { title: t.trim() }; });
    if (!evidence.length) evidence = n.evidence.slice(0, 4).map(function (e) { return { title: e.title, url: e.url }; });
    var r = PS.Portfolio.addInstance(state.portfolio, {
      title: $("inst-title").value || n.title,
      statement: query || n.problem,
      scope: $("inst-scope").value,
      deviation: $("inst-deviation").value,
      profile: profile,
      layer: $("inst-layer").value,
      mathReadiness: $("inst-mr").value,
      mathNeeds: {
        variables: ($("inst-vars").value || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
        data: ($("inst-data").value || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
        models: ($("inst-models").value || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean)
      },
      evidence: evidence,
      alignment: { canonicalNodeId: c.nodeId, similarity: c.score, status: $("inst-confirm").checked ? "confirmed" : "proposed", components: c.components, diagnostics: state.alignment.diagnostics },
      canonicalNodeIds: [c.nodeId], confirm: $("inst-confirm").checked
    });
    state.portfolio = r.portfolio;
    state.selectedInstanceId = r.instance.id;
    save();
    toast("Экземпляр добавлен: " + r.instance.title);
    renderPortfolio();
    state.view = "list"; renderPortfolio();
  }

  function askAssistant(n, query) {
    var near = state.selectedInstanceId ? PS.Alignment.neighbors(state.index, state.portfolio, state.selectedInstanceId, { prepared: state.prepared }) : null;
    var r = PS.AI.create().propose({ alignment: state.alignment, node: n, query: query, portfolio: state.portfolio, neighbors: near, instanceId: state.selectedInstanceId });
    var host = $("ai-result");
    if (!host) {
      host = el("div", "problem-ai"); host.id = "ai-result";
      $("passport").appendChild(el("div", "problem-sep"));
      $("passport").appendChild(host);
    }
    clear(host);
    host.appendChild(el("div", "problem-eyebrow", "AI Ontology Assistant"));
    host.appendChild(el("div", "summary", r.proposal.summary));
    host.appendChild(el("div", "problem-note", "модель: " + r.proposal.model + " · confidence " + pct(r.proposal.confidence) + " · " + r.proposal.caveat));
    if (r.proposal.missingFacets.length) host.appendChild(note("Чего не хватает: " + r.proposal.missingFacets.join(", ")));
    if (r.proposal.questions.length) {
      host.appendChild(el("div", "problem-eyebrow", "Уточняющие вопросы"));
      r.proposal.questions.forEach(function (q) { host.appendChild(el("div", "q", "— " + q)); });
    }
    if (r.proposal.hypotheses.length) {
      host.appendChild(el("div", "problem-eyebrow", "Гипотезы для проверки"));
      r.proposal.hypotheses.forEach(function (q) { host.appendChild(el("div", "q hyp", "⚠ " + q)); });
    }
  }

  function selectInstance(id) {
    var x = (state.portfolio.instances || []).filter(function (y) { return y.id === id; })[0];
    if (x && x.canonicalNodeIds && x.canonicalNodeIds.length) {
      openNode(x.canonicalNodeIds[0]);
      state.selectedInstanceId = id;
      state.neighbors = null;
      renderPortfolio();
    } else {
      state.selectedInstanceId = id;
      state.neighbors = null;
      renderPortfolio();
    }
  }

  function decision(id, action, reason) {
    var r = PS.Portfolio.decision(state.portfolio, { instanceId: id, action: action, reason: reason || "" });
    if (!r.ok) { toast(r.error || "Не удалось изменить статус"); return; }
    state.portfolio = r.portfolio; save(); renderPortfolio();
    toast("Статус: " + action);
  }

  function renderPortfolio() {
    var sum = PS.Portfolio.summary(state.portfolio);
    $("portfolio-title").textContent = state.portfolio.title || "Портфель проблем";
    $("portfolio-subtitle").textContent = (state.portfolio.enterprise || "предприятие не задано") + " · " + sum.instances + " экземпляров · " + sum.relations + " связей";
    var kpi = $("portfolio-kpi"); clear(kpi);
    [["экземпляры", sum.instances], ["подтверждено", sum.confirmed], ["связи", sum.relations], ["MR-1+", sum.math["MR-1"] + sum.math["MR-2"] + sum.math["MR-3"]], ["узлы", sum.canonicalNodes], ["отклонено", sum.rejected]].forEach(function (p) {
      var d = el("div"); d.appendChild(el("b", null, p[1])); d.appendChild(el("span", null, p[0])); kpi.appendChild(d);
    });
    var host = $("portfolio-view"); clear(host);
    document.querySelectorAll(".problem-tab").forEach(function (t) {
      t.classList.toggle("active", t.getAttribute("data-view") === state.view);
      t.setAttribute("aria-selected", t.getAttribute("data-view") === state.view ? "true" : "false");
    });
    if (state.view === "list") renderList(host);
    else if (state.view === "graph") renderGraph(host);
    else renderLab(host);
    var d = $("digest-line"); if (d) d.textContent = "digest: " + PS.Export.digest(state.portfolio);
  }

  function renderList(host) {
    var rows = PS.Ensemble.rank(state.portfolio, { stability: false }).rows;
    var rejected = (state.portfolio.instances || []).filter(function (x) { return x.status === "rejected"; }).map(function (x) {
      return { instanceId: x.id, rank: "—", local: 0, systemic: 0, band: ["—", "—"], stable: true };
    });
    rows = rows.concat(rejected);
    if (!rows.length) { host.appendChild(note("Портфель пуст. Откройте узел атласа и добавьте экземпляр.")); return; }
    var box = el("div", "problem-list");
    rows.forEach(function (r) {
      var x = state.portfolio.instances.filter(function (y) { return y.id === r.instanceId; })[0];
      if (!x) return;
      var item = el("div", "problem-item" + (x.id === state.selectedInstanceId ? " active" : ""));
      var b = el("b", null, "#" + r.rank + " " + x.title); item.appendChild(b);
      var meta = el("div", "meta");
      meta.appendChild(chip(x.status, x.status === "confirmed" ? "good" : x.status === "rejected" ? "bad" : x.status === "needs-evidence" ? "hot" : ""));
      meta.appendChild(chip(x.layer));
      meta.appendChild(chip("sim " + pct(x.profile.similarity)));
      meta.appendChild(chip("local " + fixed(r.local)));
      meta.appendChild(chip("syst " + fixed(r.systemic)));
      meta.appendChild(chip(x.mathReadiness));
      item.appendChild(meta);
      var act = el("div", "actions");
      act.appendChild(btn("Выбрать", "ghost small", function () { selectInstance(x.id); }));
      act.appendChild(btn("✓", "small", function () { decision(x.id, "confirm", ""); }));
      act.appendChild(btn("?", "ghost small", function () { decision(x.id, "needs-evidence", "нужны факты"); }));
      act.appendChild(btn("✕", "danger small", function () {
        var reason = global.prompt ? global.prompt("Причина отклонения (сохраняется, чтобы узел не предлагался снова):", "не наш актив") : "rejected";
        if (reason != null) decision(x.id, "reject", reason);
      }));
      act.appendChild(btn("↻", "ghost small", function () { decision(x.id, "reopen", ""); }));
      item.appendChild(act);
      if (state.selectedInstanceId === x.id) {
        var near = state.neighbors || PS.Alignment.neighbors(state.index, state.portfolio, x.id, { prepared: state.prepared });
        state.neighbors = near;
        var nb = el("div"); nb.style.marginTop = "6px";
        nb.appendChild(el("div", "problem-note", "Смежные узлы (навигация, не утверждение):"));
        (near.candidates || []).slice(0, 5).forEach(function (c) {
          var row = el("div", "problem-row"); row.style.margin = "3px 0";
          var t = el("button", "problem-result", null); t.style.flex = "1";
          t.appendChild(el("b", null, c.title)); t.appendChild(el("span", null, pct(c.score) + " · " + c.layer + " · " + c.why.join("; ")));
          t.addEventListener("click", function () { openNode(c.nodeId); });
          row.appendChild(t);
          row.appendChild(btn("+", "small", function () { addNeighbor(x, c); }));
          row.appendChild(btn("✕", "ghost small", function () {
            var reason = global.prompt ? global.prompt("Причина отклонения:", "не относится к нашей инфраструктуре") : "rejected";
            if (reason != null) decisionRejectNode(x, c, reason);
          }));
          nb.appendChild(row);
        });
        item.appendChild(nb);
        item.appendChild(relationEditor(x));
      }
      box.appendChild(item);
    });
    host.appendChild(box);
  }

  function addNeighbor(instance, cand) {
    var r = PS.Portfolio.addInstance(state.portfolio, {
      title: cand.title, statement: cand.title, scope: instance.scope,
      profile: { similarity: cand.score, applicability: 5, importance: 5, impact: 5, urgency: 5, frequency: 5, confidence: 3, coverage: 3 },
      layer: cand.layer, mathReadiness: "MR-0",
      evidence: [], alignment: { canonicalNodeId: cand.nodeId, similarity: cand.score, status: "proposed", method: "neighbor" },
      canonicalNodeIds: [cand.nodeId], confirm: false
    });
    state.portfolio = r.portfolio;
    var linked = PS.Portfolio.addRelation(state.portfolio, {
      source: instance.id, target: r.instance.id, type: cand.suggestedRelationType || "ASSOCIATED_WITH",
      weight: Math.max(0.2, Math.min(1, cand.score)), confidence: 0.35, status: "proposed", origin: "engineer",
      rationale: "добавлено из исследования смежных узлов"
    });
    if (linked.ok) state.portfolio = linked.portfolio;
    state.selectedInstanceId = r.instance.id; state.neighbors = null;
    save(); renderPortfolio(); toast("Смежный узел добавлен как предложение.");
  }
  function decisionRejectNode(instance, cand, reason) {
    var r = PS.Portfolio.decision(state.portfolio, { instanceId: instance.id, action: "defer", canonicalNodeId: cand.nodeId, reason: reason });
    if (r.ok) state.portfolio = r.portfolio;
    state.portfolio.decisions = state.portfolio.decisions || [];
    state.portfolio.decisions.push({ at: new Date().toISOString(), action: "reject", instanceId: instance.id, canonicalNodeId: cand.nodeId, reason: reason, by: "engineer" });
    state.neighbors = null; save(); renderPortfolio();
    toast("Узел отклонён и запомнен.");
  }


  function relationEditor(instance) {
    var d = document.createElement("details");
    d.style.marginTop = "8px";
    var s = document.createElement("summary");
    s.textContent = "Связи и слои";
    d.appendChild(s);
    var rels = (state.portfolio.relations || []).filter(function (r) { return r.source === instance.id || r.target === instance.id; });
    if (rels.length) {
      var listBox = el("div"); listBox.style.marginTop = "5px";
      rels.forEach(function (r) {
        var row = el("div", "problem-row"); row.style.margin = "3px 0";
        var other = r.source === instance.id ? r.target : r.source;
        var dir = r.source === instance.id ? "→" : "←";
        var text = el("span", "problem-note", r.type + " " + dir + " " + other + " · " + r.status + " · w=" + fixed(r.weight, 2));
        text.style.flex = "1";
        row.appendChild(text);
        row.appendChild(btn("✕", "ghost small", function () {
          var rr = PS.Portfolio.removeRelation(state.portfolio, r.id);
          if (rr.ok) { state.portfolio = rr.portfolio; save(); renderPortfolio(); toast("Связь удалена."); }
        }));
        listBox.appendChild(row);
      });
      d.appendChild(listBox);
    }
    var others = (state.portfolio.instances || []).filter(function (y) { return y.id !== instance.id && y.status !== "rejected"; });
    if (!others.length) {
      d.appendChild(note("Пока нет второй проблемы для связи. Добавьте смежный узел."));
      return d;
    }
    var form = el("div"); form.style.marginTop = "6px";
    var target = document.createElement("select"); target.className = "problem-select";
    others.forEach(function (y) { var o = document.createElement("option"); o.value = y.id; o.textContent = y.title; target.appendChild(o); });
    form.appendChild(target);
    var row = el("div", "problem-row"); row.style.marginTop = "5px";
    var type = document.createElement("select"); type.className = "problem-select"; type.style.flex = "1";
    ["IS_A", "PART_OF", "CAUSES", "AMPLIFIES", "MITIGATES", "DEPENDS_ON", "REQUIRES",
      "CONSTRAINS", "CONFLICTS_WITH", "MEASURED_BY", "EVIDENCED_BY", "ADDRESSES",
      "SOLVED_BY", "ASSOCIATED_WITH"].forEach(function (k) {
      var o = document.createElement("option"); o.value = k; o.textContent = k + " · " + PS.Relations.labelOf(k); type.appendChild(o);
    });
    type.value = "CAUSES";
    var status = document.createElement("select"); status.className = "problem-select"; status.style.maxWidth = "120px";
    ["proposed", "confirmed"].forEach(function (st) { var o = document.createElement("option"); o.value = st; o.textContent = st; status.appendChild(o); });
    var weight = document.createElement("input"); weight.type = "range"; weight.min = "0"; weight.max = "1"; weight.step = "0.05"; weight.value = "0.7"; weight.style.flex = "1";
    weight.setAttribute("aria-label", "Вес связи");
    row.appendChild(type); row.appendChild(status); row.appendChild(weight); form.appendChild(row);
    var rationale = el("input", "problem-input"); rationale.placeholder = "Почему эта связь существует"; rationale.style.marginTop = "5px";
    form.appendChild(rationale);
    var add = btn("Связать", "", function () {
      var r = PS.Portfolio.addRelation(state.portfolio, {
        source: instance.id, target: target.value, type: type.value,
        weight: Number(weight.value), confidence: status.value === "confirmed" ? 1 : 0.5,
        status: status.value, origin: "engineer", rationale: rationale.value
      });
      if (!r.ok) { toast(r.error || (r.errors || []).join("; ")); return; }
      state.portfolio = r.portfolio; save(); renderPortfolio(); toast("Связь добавлена: " + type.value);
    });
    add.style.marginTop = "6px";
    form.appendChild(add);
    d.appendChild(form);
    return d;
  }

  function renderGraph(host) {
    var list = (state.portfolio.instances || []).filter(function (x) { return x.status !== "rejected"; });
    if (!list.length) { host.appendChild(note("В портфеле нет активных проблем.")); return; }
    var width = 400, height = 260, pad = 30;
    var pos = {};
    list.forEach(function (x, i) {
      var a = (2 * Math.PI * i) / list.length - Math.PI / 2;
      pos[x.id] = { x: width / 2 + Math.cos(a) * (width / 3), y: height / 2 + Math.sin(a) * (height / 3), vx: 0, vy: 0 };
    });
    var edges = (state.portfolio.relations || []).filter(function (r) { return r.status !== "rejected" && pos[r.source] && pos[r.target]; });
    if (list.length <= 30) {
      for (var it = 0; it < 140; it++) {
        list.forEach(function (a) { list.forEach(function (b) { if (a.id === b.id) return; var pa = pos[a.id], pb = pos[b.id], dx = pa.x - pb.x, dy = pa.y - pb.y, d2 = dx * dx + dy * dy + 0.01, f = 900 / d2; pa.vx += dx / Math.sqrt(d2) * f; pa.vy += dy / Math.sqrt(d2) * f; }); });
        edges.forEach(function (e) {
          var pa = pos[e.source], pb = pos[e.target], dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.sqrt(dx * dx + dy * dy) + 0.01, f = (d - 90) * 0.02;
          pa.vx += dx / d * f; pa.vy += dy / d * f; pb.vx -= dx / d * f; pb.vy -= dy / d * f;
        });
        list.forEach(function (x) { var p = pos[x.id]; p.x += Math.max(-4, Math.min(4, p.vx)); p.y += Math.max(-4, Math.min(4, p.vy)); p.vx *= 0.6; p.vy *= 0.6; p.x = Math.max(pad, Math.min(width - pad, p.x)); p.y = Math.max(pad, Math.min(height - pad, p.y)); });
      }
    }
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "problem-graph"); svg.setAttribute("viewBox", "0 0 " + width + " " + height); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Граф портфеля проблем");
    var defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    var marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
    marker.setAttribute("id", "arrow"); marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "9"); marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "6"); marker.setAttribute("markerHeight", "6");
    marker.setAttribute("orient", "auto-start-reverse");
    var arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
    arrow.setAttribute("d", "M 0 0 L 10 5 L 0 10 z"); arrow.setAttribute("fill", "#4a5b6c");
    marker.appendChild(arrow); defs.appendChild(marker); svg.appendChild(defs);
    edges.forEach(function (e) {
      var a = pos[e.source], b = pos[e.target];
      var line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", a.x); line.setAttribute("y1", a.y); line.setAttribute("x2", b.x); line.setAttribute("y2", b.y);
      line.setAttribute("class", "edge" + (e.status === "proposed" ? " proposed" : ""));
      svg.appendChild(line);
      var tx = document.createElementNS("http://www.w3.org/2000/svg", "text");
      tx.setAttribute("x", (a.x + b.x) / 2); tx.setAttribute("y", (a.y + b.y) / 2 - 3); tx.setAttribute("text-anchor", "middle");
      tx.textContent = e.type.replace(/_/g, " ").toLowerCase();
      svg.appendChild(tx);
    });
    var colors = { physical: "#5ef2ff", technological: "#7fb2ff", information: "#b18cf0", organizational: "#ffb15c", economic: "#f2b53c", regulatory: "#3ddc97", social: "#f08bd0", risk: "#f28b82", meta: "#9fb0c0" };
    list.forEach(function (x) {
      var p = pos[x.id], g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "gnode" + (x.id === state.selectedInstanceId ? " active" : ""));
      var c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); c.setAttribute("r", 7 + Number(x.profile.importance || 0) / 3);
      c.setAttribute("fill", colors[x.layer] || "#9fb0c0"); g.appendChild(c);
      var t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("x", p.x); t.setAttribute("y", p.y + 22); t.setAttribute("text-anchor", "middle");
      t.textContent = x.title.length > 26 ? x.title.slice(0, 25) + "…" : x.title; g.appendChild(t);
      g.addEventListener("click", function () { selectInstance(x.id); });
      svg.appendChild(g);
    });
    host.appendChild(svg);
    host.appendChild(note("Узлы — экземпляры предприятия; рёбра — типизированные связи. Пунктир — предложенная связь, ещё не подтверждённая."));
  }

  function renderLab(host) {
    var rank = PS.Ensemble.rank(state.portfolio, { stability: true });
    var st = PS.Ensemble.structure(state.portfolio);
    var gates = PS.Gates.runAll(state.portfolio, state.index);
    var trace = PS.Gates.traceability(state.portfolio);
    var gaps = PS.Alignment.gaps(state.index, state.portfolio);
    host.appendChild(el("div", "problem-eyebrow", "Ранжирование"));
    if (!rank.rows.length) host.appendChild(note("Нет активных проблем."));
    else {
      var table = el("table", "problem-table");
      var thead = el("thead"), tr = el("tr");
      ["#", "проблема", "local", "syst", "band"].forEach(function (h) { tr.appendChild(el("th", null, h)); });
      thead.appendChild(tr); table.appendChild(thead);
      var tb = el("tbody");
      rank.rows.forEach(function (r) {
        var row = el("tr");
        row.appendChild(el("td", "num", r.rank)); row.appendChild(el("td", null, r.title));
        row.appendChild(el("td", "num", fixed(r.local))); row.appendChild(el("td", "num", fixed(r.systemic)));
        row.appendChild(el("td", null, r.band[0] + "–" + r.band[1] + (r.stable ? "" : " ⚠")));
        tb.appendChild(row);
      });
      table.appendChild(tb); host.appendChild(table);
      host.appendChild(note("Приоритет — профиль, а не одна истина. band — диапазон места при возмущении весов и оценок; ⚠ означает нестабильный ранг."));
    }
    host.appendChild(el("div", "problem-eyebrow", "Структура"));
    host.appendChild(note("Кластеров: " + st.clusterCount + " · типизированных связей: " + st.structuralRelations + " · плотность: " + st.density + " · циклов: " + st.cycles.length + " · противоречий: " + st.conflicts.length));
    if (st.hubs.length) host.appendChild(note("Хабы: " + st.hubs.slice(0, 4).map(function (h) { return h.title + " (" + h.degree + ")"; }).join(", ")));
    if (st.isolated.length) host.appendChild(note("Изолированные: " + st.isolated.length));
    var t = PS.Ensemble.tensor(state.portfolio);
    var byType = {};
    (t.types || []).forEach(function (ty, i) { byType[ty] = 0; });
    for (var ti = 0; ti < t.v.length; ti++) byType[t.types[t.k[ti]]] = (byType[t.types[t.k[ti]]] || 0) + 1;
    var used = Object.keys(byType).filter(function (k) { return byType[k] > 0; }).map(function (k) { return k + " " + byType[k]; });
    host.appendChild(note("Тензор: shape " + t.shape.join("×") + " · nonzeros " + t.nonzeros + (used.length ? " · " + used.join(", ") : "") + ". Это проекция графа, не хранилище."));
    host.appendChild(el("div", "problem-eyebrow", "Engineering gates"));
    var gb = el("div", "problem-gates");
    gates.gates.forEach(function (g) {
      var row = el("div", "problem-gate " + g.status);
      var left = el("div"); left.appendChild(el("b", null, g.label));
      if (g.reasons.length) left.appendChild(el("div", "why", g.reasons.slice(0, 2).join("; ")));
      row.appendChild(left); row.appendChild(el("div", "problem-status " + g.status, g.status));
      gb.appendChild(row);
    });
    host.appendChild(gb);
    host.appendChild(note("Следующий gate: " + (gates.next || "—") + " · готовность к ТЗ: " + (gates.readyForSpec ? "да" : "нет")));
    if (gaps.length) {
      host.appendChild(el("div", "problem-eyebrow", "Пробелы"));
      gaps.slice(0, 6).forEach(function (g) { host.appendChild(note(g.code + " · " + g.message)); });
    }
    host.appendChild(el("div", "problem-eyebrow", "Трассируемость"));
    host.appendChild(note("Требования: " + trace.counts.requirements + " · компоненты: " + trace.counts.components + " · тесты: " + trace.counts.tests + " · модели: " + trace.counts.models));
    if (!trace.counts.requirements) host.appendChild(btn("Сгенерировать черновик требований", "ghost", function () {
      state.portfolio = PS.Gates.skeleton(state.portfolio, { at: new Date().toISOString() });
      save(); renderPortfolio(); toast("Создан черновик требований. Он не пройдёт gate, пока критерии приёмки не подтверждены.");
    }));
    if (trace.diagnostics.length) {
      trace.diagnostics.slice(0, 5).forEach(function (d) { host.appendChild(note(d.code + " · " + d.message)); });
    }
  }

  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function loadDemo() {
    fetch(DEMO_URL).then(function (r) { if (!r.ok) throw new Error("demo " + r.status); return r.json(); }).then(function (pf) {
      var v = PS.Ontology.validatePortfolio(pf, state.index);
      if (!v.ok) throw new Error("demo portfolio does not validate");
      state.portfolio = pf; state.selectedInstanceId = null; state.selectedNodeId = null;
      save(); renderPortfolio(); toast("Демонстрационный портфель загружен. Это пример, а не данные предприятия.");
    }).catch(function (e) { toast("Не удалось загрузить пример: " + e.message); });
  }

  function bind() {
    $("atlas-search-btn").addEventListener("click", function () { runSearch($("atlas-search").value.trim()); });
    $("atlas-search").addEventListener("keydown", function (e) { if (e.key === "Enter") runSearch($("atlas-search").value.trim()); });
    $("atlas-clear-btn").addEventListener("click", function () { $("atlas-search").value = ""; clear($("atlas-results")); });
    document.querySelectorAll(".problem-tab").forEach(function (t) {
      t.addEventListener("click", function () { state.view = t.getAttribute("data-view"); renderPortfolio(); });
    });
    $("new-btn").addEventListener("click", function () {
      if (!global.confirm || global.confirm("Создать новый пустой портфель? Текущий будет заменён.")) {
        state.portfolio = newPortfolio(); state.selectedInstanceId = null; state.selectedNodeId = null; save(); renderPortfolio(); toast("Создан новый портфель.");
      }
    });
    $("demo-btn").addEventListener("click", loadDemo);
    $("export-json").addEventListener("click", function () {
      var art = PS.Export.artifact(state.portfolio, state.index, { at: new Date().toISOString() });
      download("problem-portfolio-" + state.portfolio.id + ".json", JSON.stringify(art, null, 2), "application/json");
      toast("JSON-артефакт выгружен.");
    });
    $("export-md").addEventListener("click", function () {
      download("problem-portfolio-" + state.portfolio.id + ".md", PS.Export.report(state.portfolio, state.index), "text/markdown;charset=utf-8");
      toast("Markdown-отчёт выгружен.");
    });
    $("import-btn").addEventListener("click", function () { $("import-file").click(); });
    $("import-file").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var raw = JSON.parse(String(reader.result));
          var pf = raw.portfolio || raw;
          var v = PS.Ontology.validatePortfolio(pf, state.index);
          if (!v.ok) throw new Error(v.diagnostics.filter(function (d) { return d.severity === "error"; }).map(function (d) { return d.message; }).join("; "));
          state.portfolio = pf; state.selectedInstanceId = null; state.selectedNodeId = null; save(); renderPortfolio(); toast("Портфель импортирован.");
        } catch (err) { toast("Импорт не удался: " + err.message); }
      };
      reader.readAsText(f); e.target.value = "";
    });
  }

  function start() {
    state.storage = U.LocalStoragePort ? U.LocalStoragePort.create() : null;
    $("problem-status").textContent = "загрузка атласа…";
    fetch(ATLAS_URL).then(function (r) { if (!r.ok) throw new Error("atlas " + r.status); return r.json(); }).then(function (atlas) {
      var v = PS.Ontology.validateAtlas(atlas);
      if (!v.ok) throw new Error(v.diagnostics.filter(function (d) { return d.severity === "error"; }).map(function (d) { return d.message; }).join("; "));
      state.atlas = atlas;
      state.index = PS.Ontology.buildIndex(atlas);
      state.prepared = PS.Alignment.prepare(state.index);
      state.portfolio = loadStored() || newPortfolio();
      var pv = PS.Ontology.validatePortfolio(state.portfolio, state.index);
      if (!pv.ok) state.portfolio = newPortfolio();
      bind();
      renderTree();
      renderPortfolio();
      save();
      $("problem-status").textContent = "готово · " + state.index.stats.nodes + " узлов";
    }).catch(function (e) {
      $("problem-status").textContent = "ошибка: " + e.message;
      var host = $("passport"); clear(host);
      host.appendChild(el("h1", null, "Атлас не загрузился"));
      host.appendChild(note("Проверьте, что страница открыта из корня релиза и файл " + ATLAS_URL + " существует. " + e.message));
    });
  }

  PS.UI = { start: start, state: state };
})(typeof window !== "undefined" ? window : globalThis);

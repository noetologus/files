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
    neighbors: null, view: "list", storage: null, candidateId: null, dualInstanceId: null,
    ftp: null, ftpInstanceId: null, ftpLoading: false, ftpPatternId: null,
    portAssembly: null, category: null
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
    var seen = Object.create(null);
    roots.forEach(function (id) { host.appendChild(treeBranch(id, 0, seen)); });
    $("tree-count").textContent = state.index.stats.nodes + " узлов · " + state.index.stats.problems + " проблем";
  }
  function treeBranch(id, depth, seen) {
    var n = state.index.byId[id];
    if (!n || seen[id]) return el("div");
    seen[id] = 1;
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
      kids.forEach(function (kid) { box.appendChild(treeBranch(kid, depth + 1, seen)); });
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
      b.appendChild(el("span", null, c.kind + " · " + pct(c.score) + " · " + c.layer + " · " + c.state + " · " + (c.mappingType || "INSTANCE_OF")));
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
      state.alignment = PS.Alignment.align(state.index, [n.title, n.problem].join(" "), { prepared: state.prepared, portfolio: state.portfolio, topK: 8, kinds: n.kind === "problem" ? ["problem"] : [] });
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
    if (PS.POCS) host.appendChild(pocsPreview(n));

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
    ["MR-0", "MR-1", "MR-2", "MR-3", "MR-BLOCKED"].forEach(function (m) { var o = document.createElement("option"); o.value = m; o.textContent = m; mr.appendChild(o); });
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
    if (a.best.facets) host.appendChild(note("Фасеты: объект " + pct(a.best.facets.object) + " · симптом " + pct(a.best.facets.symptom) + " · причина " + pct(a.best.facets.cause) + " · процесс " + pct(a.best.facets.process) + " · следствие " + pct(a.best.facets.consequence) + " · условия " + pct(a.best.facets.conditions) + " · масштаб " + pct(a.best.facets.scale)));
    host.appendChild(note("Покрытие паспорта: " + pct(a.best.coverage) + " · тип отображения: " + (a.best.mappingType || "INSTANCE_OF") + "."));
    a.candidates.slice(0, 6).forEach(function (c) {
      var b = el("button", "problem-candidate");
      b.appendChild(el("b", null, c.title));
      b.appendChild(el("span", null, c.kind + " · " + pct(c.score) + " · " + c.layer + " · " + c.state + " · " + (c.mappingType || "INSTANCE_OF")));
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
    if (a.proposal) {
      host.appendChild(note("Предложение: " + (a.proposal.mappingType || "NEW_NODE_PROPOSAL") + ". Ближайшие родители: " + (a.proposal.nearestParents || []).map(function (p) { return p.title; }).join(", ")));
      if (a.decision === "new-node") {
        var prow = el("div", "problem-row"); prow.style.marginTop = "5px";
        prow.appendChild(btn("В очередь предложений Atlas", "small", function () {
          var parents = (a.proposal.nearestParents || []).map(function (p) { return { id: p.id, title: p.title }; });
          var r = PS.Portfolio.addProposal(state.portfolio, {
            title: (a.proposal.title || "Новый узел").slice(0, 90), statement: a.proposal.reason || "",
            parent: parents[0] ? parents[0].id : "", parentCandidates: parents,
            nearestParents: parents, reason: a.proposal.reason || "", origin: "engineer", scope: ""
          });
          if (!r.ok) { toast(r.error || "Предложение уже есть"); return; }
          state.portfolio = r.portfolio; save(); renderPortfolio(); toast("Узел поставлен в очередь предложений.");
        }));
        prow.appendChild(note("Куратор Atlas решает, принять ли узел; экземпляр не подменяется похожим."));
        host.appendChild(prow);
      }
    }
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
      node: n,
      alignment: { canonicalNodeId: c.nodeId, similarity: c.score, status: $("inst-confirm").checked ? "confirmed" : "proposed",
        components: c.components, facets: c.facets || {}, mappingType: c.mappingType || "INSTANCE_OF",
        atlasVersion: state.index.version || "", diagnostics: state.alignment.diagnostics },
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

  function renderProfileEditor() {
    var host = $("portfolio-profile");
    if (!host) return;
    clear(host);
    var p = state.portfolio.profile || {};
    var d = document.createElement("details");
    var summary = document.createElement("summary");
    summary.textContent = "Профиль предприятия: " + [p.name, p.domain, p.scale].filter(Boolean).join(" · ") || "не задан";
    d.appendChild(summary);
    function field(label, id, value, placeholder) {
      var wrap = el("div"); wrap.style.marginTop = "5px";
      wrap.appendChild(el("div", "problem-note", label));
      var inp = el("input", "problem-input"); inp.id = id; inp.value = value || ""; inp.placeholder = placeholder || "";
      wrap.appendChild(inp); d.appendChild(wrap); return inp;
    }
    field("Название", "pf-name", p.name, "предприятие или подразделение");
    field("Домен", "pf-domain", p.domain, "например, распределительная сеть");
    field("Масштаб", "pf-scale", p.scale, "активы, клиенты, территория");
    field("Активы (через запятую)", "pf-assets", (p.assets || []).join(", "), "подстанции, кабели, HEMS");
    field("Процессы (через запятую)", "pf-processes", (p.processes || []).join(", "), "планирование, эксплуатация");
    field("Источники данных (через запятую)", "pf-dataSources", (p.dataSources || []).join(", "), "SCADA, P1, CRM");
    var saveB = btn("Сохранить профиль", "ghost small", function () {
      function list(id) { return ($(id).value || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean); }
      var r = PS.Portfolio.updateProfile(state.portfolio, {
        name: $("pf-name").value, domain: $("pf-domain").value, scale: $("pf-scale").value,
        assets: list("pf-assets"), processes: list("pf-processes"), dataSources: list("pf-dataSources")
      });
      if (!r.ok) { toast(r.error || "Не удалось сохранить профиль"); return; }
      state.portfolio = r.portfolio; save(); renderPortfolio(); toast("Профиль предприятия сохранён.");
    });
    saveB.style.marginTop = "5px"; d.appendChild(saveB);
    host.appendChild(d);
  }

  function renderPortfolio() {
    var sum = PS.Portfolio.summary(state.portfolio);
    $("portfolio-title").textContent = state.portfolio.title || "Портфель проблем";
    $("portfolio-subtitle").textContent = (state.portfolio.enterprise || "предприятие не задано") + " · " + sum.instances + " экземпляров · " + sum.relations + " связей";
    var kpi = $("portfolio-kpi"); clear(kpi);
    [["экземпляры", sum.instances], ["подтверждено", sum.confirmed], ["связи", sum.relations], ["MR-1+", sum.math["MR-1"] + sum.math["MR-2"] + sum.math["MR-3"]], ["MR-BLOCKED", sum.math["MR-BLOCKED"] || 0], ["узлы", sum.canonicalNodes], ["предложения", sum.proposals || 0], ["ре-валидация", sum.revalidation || 0], ["отклонено узлов", sum.rejectedNodes || 0], ["отложено", sum.deferredNodes || 0]].forEach(function (p) {
      var d = el("div"); d.appendChild(el("b", null, p[1])); d.appendChild(el("span", null, p[0])); kpi.appendChild(d);
    });
    renderProfileEditor();
    var host = $("portfolio-view"); clear(host);
    document.querySelectorAll(".problem-tab").forEach(function (t) {
      var active = t.getAttribute("data-view") === state.view;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", active ? "true" : "false");
      t.tabIndex = active ? 0 : -1;
    });
    if (state.view === "list") renderList(host);
    else if (state.view === "graph") renderGraph(host);
    else if (state.view === "basis") renderBasis(host);
    else if (state.view === "dual") renderDual(host);
    else if (state.view === "ftp") renderFtp(host);
    else if (state.view === "ports") renderPorts(host);
    else if (state.view === "category") renderCategory(host);
    else renderLab(host);
    var d = $("digest-line"); if (d) d.textContent = "digest: " + PS.Export.digest(state.portfolio);
  }

  function simpleTable(host, headers, rows, cls) {
    var t = el("table", "problem-table" + (cls ? " " + cls : ""));
    var h = el("thead"), hr = el("tr");
    headers.forEach(function (x) { hr.appendChild(el("th", null, x)); });
    h.appendChild(hr); t.appendChild(h);
    var b = el("tbody");
    rows.forEach(function (row) {
      var tr = el("tr");
      row.forEach(function (x) { tr.appendChild(el("td", null, x == null ? "—" : String(x))); });
      b.appendChild(tr);
    });
    t.appendChild(b); host.appendChild(t); return t;
  }
  function portAssembly() {
    if (!state.portfolio || !PS.Ports) return null;
    return PS.Ports.fromPortfolio(state.portfolio, state.index);
  }
  function renderPorts(host) {
    host.appendChild(el("div", "problem-eyebrow", "Типизированные порты · Nexus-дисциплина"));
    var p = portAssembly();
    if (!p) { host.appendChild(note("Модуль портов не загружен.")); return; }
    state.portAssembly = p;
    var a = p.assembly;
    var row = el("div", "problem-row");
    row.appendChild(chip("status " + a.status, a.status === "COMPLETE" ? "ok" : "warn"));
    row.appendChild(chip("components " + p.components.length));
    row.appendChild(chip("connections " + p.connections.length));
    row.appendChild(chip("unresolved " + a.unresolved.length));
    host.appendChild(row);
    host.appendChild(note("Порт — это direction + domain + kind + unit + scope + cardinality. Соединение разрешено только OUT → IN, в одном домене и с совместимой единицей. Шина не соединяется с шиной; цикл требует явной обратной связи."));
    simpleTable(host, ["компонент", "вид", "портов", "ошибки"], p.components.map(function (c) {
      return [c.id, c.kind, c.ports.length, c.diagnostics.filter(function (d) { return d.severity === "error"; }).length];
    }), "ports-components");
    if (p.connections.length) {
      host.appendChild(el("div", "problem-eyebrow", "Соединения"));
      simpleTable(host, ["from", "to", "domain", "kind", "статус"], p.connections.map(function (c) {
        return [c.from.component + "." + c.from.port, c.to.component + "." + c.to.port, c.domain, c.kind, c.status];
      }), "ports-connections");
    }
    if (a.balances.length) {
      host.appendChild(el("div", "problem-eyebrow", "Шины и вклады"));
      simpleTable(host, ["bus", "domain", "operation", "вклады", "статус"], a.balances.map(function (b) {
        return [b.bus, b.domain, b.operation, b.contributions.length, b.status];
      }), "ports-balances");
    }
    if (a.unresolved.length) {
      host.appendChild(el("div", "problem-eyebrow", "Unresolved ledger · не скрывать"));
      simpleTable(host, ["code", "locus", "сообщение", "next"], a.unresolved.slice(0, 40).map(function (d) {
        return [d.code, d.locus, d.message, d.next_action];
      }), "ports-unresolved");
    }
    host.appendChild(note("Сборка не строит математическую модель и не подставляет значения. Она фиксирует, какие интерфейсы совместимы, а какие требуют адаптера или уточнения."));
  }
  function renderCategory(host) {
    host.appendChild(el("div", "problem-eyebrow", "Категория портфеля · объекты, морфизмы, функтор"));
    if (!PS.Category) { host.appendChild(note("Модуль категорий не загружен.")); return; }
    var built = PS.Category.fromPortfolio(state.portfolio, state.index);
    state.category = built;
    var c = built.category, v = built.check;
    var row = el("div", "problem-row");
    row.appendChild(chip("objects " + v.objects));
    row.appendChild(chip("morphisms " + v.morphisms));
    row.appendChild(chip("laws " + (v.ok ? "OK" : "FAIL"), v.ok ? "ok" : "warn"));
    row.appendChild(chip("cycles " + v.cycles));
    host.appendChild(row);
    host.appendChild(note("Морфизмы — только подтверждённые структурные связи портфеля. Причинная связь не становится морфизмом автоматически: для неё нужен отдельный сертификат."));
    simpleTable(host, ["закон", "результат"], [
      ["identity", v.laws.identity ? "выполнен" : "нарушен"],
      ["associativity", v.laws.associativity ? "выполнена" : "нарушена"],
      ["closure", v.laws.closure ? "замкнута" : "не замкнута"]
    ], "category-laws");
    var theories = PS.UFKB ? PS.UFKB.THEORIES : [];
    var formal = PS.Category.fromTheories(theories);
    var rows = PS.PFSAE ? PS.PFSAE.portfolio(state.portfolio, state.index).rows : [];
    var objectMap = {};
    rows.forEach(function (r) {
      var selected = r.alignment && r.alignment.selected && r.alignment.selected[0];
      var theory = selected && selected.theories && selected.theories[0];
      if (theory) objectMap["problem:" + r.problemId] = "theory:" + theory;
    });
    var f = PS.Category.functor({ id: "F.problem-to-formal", source: c, target: formal, objectMap: objectMap, morphismMap: {} });
    var fv = PS.Category.checkFunctor(f);
    host.appendChild(el("div", "problem-eyebrow", "Функтор F: проблема → формальная теория"));
    row = el("div", "problem-row");
    row.appendChild(chip(fv.status, fv.status === "FUNCTOR" ? "ok" : "warn"));
    row.appendChild(chip("object map " + Object.keys(objectMap).length + "/" + c.objects.length));
    row.appendChild(chip("morphism map 0/" + c.morphisms.length));
    host.appendChild(row);
    host.appendChild(note("Морфизмная часть пока не объявлена, поэтому это не функтор, а частичное выравнивание. Так и должно быть до сертификации переходов между теориями."));
    if (fv.missingObjects.length) host.appendChild(note("Нет образа объекта: " + fv.missingObjects.slice(0, 12).join(", ")));
    var objs = c.objects.slice(0, 2);
    if (objs.length === 2) {
      var po = PS.Category.pushout(objs[0], objs[1]);
      host.appendChild(el("div", "problem-eyebrow", "Кандидат pushout · склейка корзины"));
      row = el("div", "problem-row");
      row.appendChild(chip("status " + po.status, "warn"));
      row.appendChild(chip("universal " + (po.universal ? "да" : "не доказано")));
      row.appendChild(chip("портов " + po.ports.length));
      row.appendChild(chip("конфликтов " + po.conflicts.length));
      host.appendChild(row);
      host.appendChild(note(po.note + " " + (po.conflicts.length ? "Конфликты: " + po.conflicts.map(function (x) { return x.key; }).join(", ") : "Общий интерфейс склеен без конфликтов единиц.")));
    }
    host.appendChild(note("Категория не выбирает модель и не доказывает причинность. Она проверяет, сохраняют ли отображения структуру: src/dst, порты, identity и композицию."));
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
      var lchip = chip("L " + fixed(r.local)); lchip.title = "локальная значимость";
      var pchip = chip("P " + fixed(r.systemic)); pchip.title = "системный приоритет с учётом влияния";
      var echip = chip("E " + fixed(r.effect)); echip.title = "эффект устранения";
      var rchip = chip("R " + fixed(r.confidenceRank)); rchip.title = "ранг с учётом уверенности";
      meta.appendChild(lchip); meta.appendChild(pchip); meta.appendChild(echip); meta.appendChild(rchip);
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
          row.appendChild(btn("⏸", "ghost small", function () { decisionDeferNode(x, c); }));
          row.appendChild(btn("✕", "ghost small", function () {
            var reason = global.prompt ? global.prompt("Причина отклонения:", "не относится к нашей инфраструктуре") : "rejected";
            if (reason != null) decisionRejectNode(x, c, reason);
          }));
          nb.appendChild(row);
        });
        item.appendChild(nb);
        item.appendChild(basisEditor(x));
        if (PS.POCS) item.appendChild(pocsEditor(x));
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
      layer: cand.layer, mathReadiness: "MR-0", node: state.index.byId[cand.nodeId],
      evidence: [], alignment: { canonicalNodeId: cand.nodeId, similarity: cand.score, status: "proposed", method: "neighbor", mappingType: cand.mappingType || "PARTIAL_MATCH", facets: cand.facets || {} },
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
    var r = PS.Portfolio.rejectNode(state.portfolio, { node: cand.nodeId, reason: reason, by: "engineer" });
    if (r.ok) state.portfolio = r.portfolio;
    state.neighbors = null; save(); renderPortfolio();
    toast("Узел отклонён и запомнен: больше не предлагается.");
  }
  function decisionDeferNode(instance, cand) {
    var reason = global.prompt ? global.prompt("Почему откладываем узел?", "вернуться после сбора данных") : "";
    if (reason == null) return;
    var r = PS.Portfolio.deferNode(state.portfolio, { node: cand.nodeId, reason: reason, by: "engineer" });
    if (r.ok) state.portfolio = r.portfolio;
    state.neighbors = null; save(); renderPortfolio();
    toast("Узел отложен: " + (reason || "без причины"));
  }



  function basisEditor(instance) {
    var node = (instance.canonicalNodeIds || []).map(function (id) { return state.index.byId[id]; }).filter(Boolean)[0];
    if (!node || !PS.Basis) return el("div");
    var b = PS.Basis.normalizeBasis(instance.basis || PS.Basis.of(node));
    var currentTime = instance.basisTime != null ? instance.basisTime : b.time.r;
    var d = document.createElement("details"); d.style.marginTop = "8px";
    var s = document.createElement("summary"); s.textContent = "Базис и полнота"; d.appendChild(s);
    var table = el("table", "basis-table");
    var tb = el("tbody");
    [["Слой", b.layerLabel], ["Род", b.subtype], ["Время", b.time.label], ["TRL", b.trlLabel],
      ["Масштаб", b.scale], ["Теги", String(b.tags)], ["Инструменты", String(b.tools)],
      ["Протоколы", String(b.protocols)], ["Регулирование", String(b.regulatory)],
      ["Аппарат", b.method], ["Роль", b.role]].forEach(function (pair) {
      var tr = el("tr"); tr.appendChild(el("td", "basis-key", pair[0])); tr.appendChild(el("td", null, pair[1])); tb.appendChild(tr);
    });
    table.appendChild(tb); d.appendChild(table);
    var cov = Math.round(PS.Basis.coverage(node) * 100);
    d.appendChild(el("div", "problem-note", "Полнота паспорта: " + cov + "%. Пустая координата — видимая неопределённость, не значение по умолчанию."));
    var boiler = PS.Basis.boilerplate(node, state.index);
    if (boiler.length) d.appendChild(el("div", "problem-note", "⚠ Поля, совпадающие с родителем (возможно, шаблон): " + boiler.join(", ") + ". Отметьте неприменимое."));

    function basisSelect(label, options, current) {
      var wrap = el("div", "problem-row"); wrap.style.marginTop = "6px";
      wrap.appendChild(el("span", "problem-note", label));
      var sel = document.createElement("select"); sel.className = "problem-select";
      options.forEach(function (o) { var op = document.createElement("option"); op.value = o.value; op.textContent = o.label; if (o.value === current) op.selected = true; sel.appendChild(op); });
      wrap.appendChild(sel); d.appendChild(wrap);
      return sel;
    }
    var layer = basisSelect("Слой у нас:", PS.Basis.LAYER_ORDER.map(function (l) { return { value: l, label: PS.Basis.LAYER_LABEL[l] }; }), b.layer);
    var trlOptions = [{ value: "", label: "не указан" }];
    for (var ti = 0; ti <= 9; ti++) trlOptions.push({ value: String(ti), label: ti + " / 5" });
    var trl = basisSelect("TRL у нас:", trlOptions, b.trl == null ? "" : String(b.trl));

    var timeWrap = el("div", "problem-row"); timeWrap.style.marginTop = "6px";
    timeWrap.appendChild(el("span", "problem-note", "Масштаб времени у нас:"));
    var time = document.createElement("select"); time.className = "problem-select";
    PS.Basis.TIME_RANK.forEach(function (label, i) { var o = document.createElement("option"); o.value = String(i); o.textContent = label; if (i === currentTime) o.selected = true; time.appendChild(o); });
    timeWrap.appendChild(time); d.appendChild(timeWrap);

    var irr = el("div"); irr.style.marginTop = "6px";
    irr.appendChild(el("div", "problem-note", "Неприменимые блоки паспорта (исключаются из выжимки для ТЗ):"));
    var boxes = {};
    [["inputs", "входы"], ["outputs", "выходы"], ["constraints", "ограничения"], ["failureModes", "отказы"], ["metrics", "метрики"]].forEach(function (pair) {
      var lab = el("label", "problem-row"); lab.style.fontSize = "12px";
      var cb = document.createElement("input"); cb.type = "checkbox";
      cb.checked = (instance.irrelevant || []).indexOf(pair[0]) >= 0; boxes[pair[0]] = cb;
      lab.appendChild(cb); lab.appendChild(el("span", null, pair[1])); irr.appendChild(lab);
    });
    d.appendChild(irr);
    var saveB = btn("Сохранить базис", "ghost", function () {
      b.layer = layer.value; b.layerLabel = PS.Basis.LAYER_LABEL[b.layer] || b.layer;
      b.trl = trl.value === "" ? null : Number(trl.value);
      b.trlLabel = b.trl == null ? "не указан" : b.trl + " / 5";
      var r = PS.Portfolio.updateInstance(state.portfolio, instance.id, {
        basis: b, basisTime: Number(time.value), fingerprint: PS.Basis.fingerprint(node),
        irrelevant: Object.keys(boxes).filter(function (k) { return boxes[k].checked; })
      });
      if (!r.ok) { toast(r.error || "Не удалось сохранить базис"); return; }
      state.portfolio = r.portfolio; save(); renderPortfolio(); toast("Базис уточнён. Поправка хранится на экземпляре, не на каноническом узле.");
    });
    saveB.style.marginTop = "6px"; d.appendChild(saveB);
    return d;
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
    ["IS_A", "PART_OF", "INSTANCE_OF", "ALIGNED_TO", "SPECIALIZES", "CAUSES", "CONTRIBUTES_TO",
      "AMPLIFIES", "MITIGATES", "ENABLES", "IMPAIRS", "DEPENDS_ON", "REQUIRES", "CONSTRAINS",
      "CONFLICTS_WITH", "INCOMPATIBLE_WITH", "PRECEDES", "OVERLAPS", "INTERACTS_WITH",
      "MEASURED_BY", "EVIDENCED_BY", "EVIDENCES", "CONTRADICTS", "EXPLAINS", "MODELED_BY",
      "SHARES_VARIABLE", "COUPLED_WITH", "ADDRESSES", "SOLVED_BY", "ASSOCIATED_WITH", "SAME_AS"].forEach(function (k) {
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

  function pocsLabel(axisKey, values, max) {
    if (!values || !values.length) return "—";
    var axis = PS.POCS.AXIS_BY_KEY[axisKey];
    var labels = values.slice(0, max || 3).map(function (id) { var v = axis.valueMap[id]; return v ? v.label : id; });
    return labels.join(" · ") + (values.length > (max || 3) ? " +" + (values.length - (max || 3)) : "");
  }

  function pocsPreview(node) {
    var d = document.createElement("details"); d.style.marginTop = "8px";
    var s = document.createElement("summary"); s.textContent = "POCS-координаты: предпросмотр"; d.appendChild(s);
    var fake = { title: node.title, statement: node.problem, scope: "", profile: {}, canonicalNodeIds: [node.id],
      pocs: null, evidence: [], mathNeeds: {}, mathReadiness: node.math && node.math.items ? "MR-2" : "MR-0" };
    var pos = PS.POCS.position(fake, node, { portfolio: state.portfolio });
    PS.POCS.AXES.forEach(function (a) {
      var row = el("div", "problem-row"); row.style.margin = "2px 0";
      row.appendChild(el("span", "problem-note", a.label + ": "));
      row.appendChild(el("span", null, pocsLabel(a.key, pos.coordinates[a.key].values, 3)));
      d.appendChild(row);
    });
    d.appendChild(el("div", "problem-note", "Это выведенные гипотезы. После добавления в портфель их можно уточнить; поправка хранится на экземпляре."));
    return d;
  }

  function pocsEditor(instance) {
    var node = (instance.canonicalNodeIds || []).map(function (id) { return state.index.byId[id]; }).filter(Boolean)[0] || {};
    var pos = PS.POCS.position(instance, node, { portfolio: state.portfolio });
    var d = document.createElement("details"); d.style.marginTop = "8px";
    var summary = document.createElement("summary"); summary.textContent = "POCS-координаты и наблюдатель"; d.appendChild(summary);
    var selects = {};
    PS.POCS.AXES.forEach(function (axis) {
      var wrap = el("div"); wrap.style.marginTop = "5px";
      wrap.appendChild(el("div", "problem-note", axis.label + " · " + axis.question));
      var sel = document.createElement("select"); sel.className = "problem-select";
      sel.multiple = true; sel.size = Math.min(4, Math.max(2, axis.values.length > 8 ? 3 : 2));
      sel.id = "pocs-" + axis.key;
      var current = pos.coordinates[axis.key] || { values: [] };
      axis.values.forEach(function (v) {
        var o = document.createElement("option"); o.value = v.id; o.textContent = v.label + (v.group ? " [" + v.group + "]" : "");
        if (current.values.indexOf(v.id) >= 0) o.selected = true;
        sel.appendChild(o);
      });
      wrap.appendChild(sel); d.appendChild(wrap); selects[axis.key] = sel;
    });
    var obs = el("div"); obs.style.marginTop = "6px";
    var fields = {};
    function ofield(label, key, value) {
      var w = el("div"); w.style.marginTop = "4px"; w.appendChild(el("div", "problem-note", label));
      var i = el("input", "problem-input"); i.value = value || ""; w.appendChild(i); obs.appendChild(w); fields[key] = i;
    }
    ofield("Роль наблюдателя", "role", pos.observer.role);
    ofield("Дисциплина", "discipline", pos.observer.discipline);
    ofield("Граница наблюдения", "boundary", pos.observer.boundary);
    d.appendChild(obs);
    var saveBtn = btn("Сохранить POCS", "ghost small", function () {
      var coords = {};
      PS.POCS.AXES.forEach(function (axis) {
        var values = Array.prototype.slice.call(selects[axis.key].selectedOptions || []).map(function (o) { return o.value; });
        coords[axis.key] = { values: values, source: "engineer", confidence: Number(instance.profile.confidence || 5) / 10, unknown: values.length === 0,
          facets: (pos.coordinates[axis.key] && pos.coordinates[axis.key].facets) || {} };
      });
      var r = PS.Portfolio.updatePocs(state.portfolio, instance.id, {
        coordinates: coords,
        observer: { role: fields.role.value, discipline: fields.discipline.value, boundary: fields.boundary.value }
      });
      if (!r.ok) { toast((r.errors || [r.error]).join("; ")); return; }
      state.portfolio = r.portfolio; save(); renderPortfolio(); toast("POCS-координаты уточнены. Это поправка экземпляра, не Atlas.");
    });
    saveBtn.style.marginTop = "6px"; d.appendChild(saveBtn);
    d.appendChild(el("div", "problem-note", "Неизвестное — это явная координата, а не ноль. Не выбирайте значение «для полноты»."));
    return d;
  }

  function dualNodeFor(instance) {
    if (!instance || !state.index) return null;
    var ids = instance.canonicalNodeIds || [];
    for (var i = 0; i < ids.length; i++) if (state.index.byId[ids[i]]) return state.index.byId[ids[i]];
    return null;
  }

  function dualPatch(instance, patternId, mode) {
    var current = instance.pfsae && typeof instance.pfsae === "object" ? instance.pfsae : {};
    var rejected = (current.rejectedPatternIds || []).slice();
    var patch = {};
    if (mode === "accept") {
      patch.acceptedPatternId = patternId;
      patch.status = "STRUCTURALLY_MATCHED";
    } else if (mode === "reject") {
      if (rejected.indexOf(patternId) < 0) rejected.push(patternId);
      patch.rejectedPatternIds = rejected;
      if (current.acceptedPatternId === patternId) patch.acceptedPatternId = "";
    }
    var r = PS.Portfolio.updatePfsae(state.portfolio, instance.id, patch);
    if (!r.ok) { toast((r.errors || [r.error]).join("; ")); return; }
    state.portfolio = r.portfolio; save(); renderPortfolio();
    toast(mode === "accept" ? "Позиционирование закреплено за инженером. Это гипотеза, не модель." : "Паттерн отклонён для этого экземпляра.");
  }

  function renderDual(host) {
    if (!PS.PRB || !PS.UFKB || !PS.PFSAE) { host.appendChild(note("Модули PRB / UFKB / PFSAE не загружены.")); return; }
    host.appendChild(el("div", "problem-eyebrow", "PRB × UFKB " + PS.PFSAE.VERSION + " · двойной базис проблемы"));
    host.appendChild(note("PRB описывает проблемную реальность до выбора дисциплины. UFKB описывает формальные средства. PFSAE не угадывает теорию: он строит структурную сигнатуру и проверяет предпосылки. Статус «кандидат» не означает «модель построена»."));

    var active = (state.portfolio.instances || []).filter(function (x) { return x.status !== "rejected"; });
    if (!active.length) { host.appendChild(note("В портфеле нет активных проблем. Сначала добавьте экземпляр из паспорта узла.")); return; }
    var current = active.filter(function (x) { return x.id === state.dualInstanceId; })[0]
      || active.filter(function (x) { return x.id === state.selectedInstanceId; })[0] || active[0];
    state.dualInstanceId = current.id;
    var pickWrap = el("div", "problem-row");
    pickWrap.appendChild(el("span", "problem-note", "Экземпляр:"));
    var sel = document.createElement("select"); sel.className = "problem-select";
    active.forEach(function (x) {
      var o = document.createElement("option"); o.value = x.id; o.textContent = x.title; o.selected = x.id === current.id; sel.appendChild(o);
    });
    sel.addEventListener("change", function () { state.dualInstanceId = sel.value; state.selectedInstanceId = sel.value; state.neighbors = null; renderPortfolio(); });
    pickWrap.appendChild(sel); host.appendChild(pickWrap);

    var pos;
    try { pos = PS.PFSAE.position(current, dualNodeFor(current)); }
    catch (e) { host.appendChild(note("PFSAE: " + e.message)); return; }

    host.appendChild(el("div", "problem-eyebrow", "A · Problem Reality Basis: 16 категорий реальности"));
    var catWrap = el("div", "dual-chips");
    PS.PRB.CATEGORIES.forEach(function (c) {
      var present = (pos.prb.categories || []).indexOf(c.id) >= 0;
      var chipEl = chip(c.label, present ? "good" : "");
      chipEl.title = c.question + (present ? " · обнаружено в тексте" : " · не подтверждено");
      catWrap.appendChild(chipEl);
    });
    host.appendChild(catWrap);
    host.appendChild(note("Категории — не рубрики классификатора: из них собирается конструкция проблемы. Обнаруженные категории подсвечены, остальные не считаются отсутствующими в реальности."));
    var ddd = document.createElement("details"); ddd.style.marginTop = "5px";
    var dddSum = document.createElement("summary"); dddSum.textContent = "DDD · противоречия, переходы и развитие: " + pos.prb.dialectics.length + " гипотез(ы)"; ddd.appendChild(dddSum);
    PS.PRB.DDD.forEach(function (d) {
      var used = pos.prb.dialectics.filter(function (x) { return x.type === d.id; });
      var row = el("div"); row.style.margin = "3px 0";
      row.appendChild(el("b", null, d.label + " — "));
      row.appendChild(el("span", "problem-note", d.question + (used.length ? " · В этой проблеме: " + used.map(function (u) { return u.label; }).join("; ") : "")));
      ddd.appendChild(row);
    });
    host.appendChild(ddd);

    host.appendChild(el("div", "problem-eyebrow", "B · UFKB: 8 уровней формальных средств"));
    var lt = el("table", "problem-table");
    var lh = el("thead"), lr = el("tr"); ["уровень", "что отвечает", "темы"].forEach(function (h) { lr.appendChild(el("th", null, h)); });
    lh.appendChild(lr); lt.appendChild(lh); var lb = el("tbody");
    PS.UFKB.LEVELS.forEach(function (l) { var tr = el("tr"); tr.appendChild(el("td", null, l.id + " · " + l.label)); tr.appendChild(el("td", null, l.question)); tr.appendChild(el("td", null, l.themes.join(", "))); lb.appendChild(tr); });
    lt.appendChild(lb); host.appendChild(lt);

    var ft = document.createElement("details"); ft.style.marginTop = "5px";
    var fts = document.createElement("summary"); fts.textContent = "Formal Theory Passports: " + PS.UFKB.THEORIES.length + " · реестр формальных средств"; ft.appendChild(fts);
    var ftt = el("table", "problem-table dual-signature");
    var fth = el("thead"), ftr = el("tr"); ["уровень", "теория", "объекты", "предпосылки", "ограничение"].forEach(function (h) { ftr.appendChild(el("th", null, h)); });
    fth.appendChild(ftr); ftt.appendChild(fth); var ftb = el("tbody");
    PS.UFKB.THEORIES.forEach(function (t) {
      var tr = el("tr"); tr.appendChild(el("td", null, t.level)); tr.appendChild(el("td", null, t.name));
      tr.appendChild(el("td", null, t.formalObjects.join(", "))); tr.appendChild(el("td", null, t.structuralAssumptions.join(", ")));
      tr.appendChild(el("td", null, t.limitations.join(", "))); ftb.appendChild(tr);
    });
    ftt.appendChild(ftb); ft.appendChild(ftt); host.appendChild(ft);
    var vocab = document.createElement("details"); vocab.style.marginTop = "4px";
    var vs = document.createElement("summary"); vs.textContent = "Universal Formal Vocabulary: " + PS.UFKB.PRIMITIVES.length + " примитивов · " + PS.UFKB.OPERATORS.length + " операторов"; vocab.appendChild(vs);
    var vw = el("div", "dual-chips"); PS.UFKB.PRIMITIVES.forEach(function (p) { var c = chip(p.label); c.title = p.nature; vw.appendChild(c); }); vocab.appendChild(vw);
    var ow = el("div", "dual-chips"); PS.UFKB.OPERATORS.forEach(function (o) { var c = chip(o.label); c.title = "формальная операция"; ow.appendChild(c); }); vocab.appendChild(ow);
    host.appendChild(vocab);
    var reg = document.createElement("details"); reg.style.marginTop = "4px";
    var rs = document.createElement("summary"); rs.textContent = "Шесть реестров: PRB · Grammar · UFKB · Patterns · Alignment · Operators"; reg.appendChild(rs);
    PS.UFKB.REGISTRIES.forEach(function (r) { reg.appendChild(note(r.label + " — " + r.content)); });
    host.appendChild(reg);

    host.appendChild(el("div", "problem-eyebrow", "Реконструкция P = ⟨Sa, Sd, Δ, G, N, C, B, T, E⟩"));
    var pt = el("table", "problem-table");
    var ph = el("thead"), pr = el("tr"); ["компонент", "статус", "значение", "вопрос"].forEach(function (h) { pr.appendChild(el("th", null, h)); });
    ph.appendChild(pr); pt.appendChild(ph); var pb = el("tbody");
    PS.PRB.COMPONENTS.forEach(function (c) {
      var v = pos.prb.components[c.key] || {};
      var tr = el("tr"); tr.appendChild(el("td", null, c.symbol + " · " + c.label));
      tr.appendChild(el("td", null, v.status || "UNKNOWN")); tr.appendChild(el("td", null, v.value || "—")); tr.appendChild(el("td", null, c.question));
      pb.appendChild(tr);
    });
    pt.appendChild(pb); host.appendChild(pt);
    if (pos.prb.diagnostics.length) {
      var dg = document.createElement("details"); dg.style.marginTop = "5px";
      var dgs = document.createElement("summary"); dgs.textContent = "Грамматика PRB: " + pos.prb.diagnostics.length + " диагностик(и)"; dg.appendChild(dgs);
      pos.prb.diagnostics.forEach(function (d) { dg.appendChild(note(d.code + " · " + d.message)); });
      host.appendChild(dg);
    }

    host.appendChild(el("div", "problem-eyebrow", "Структурная сигнатура: 14 групп"));
    var st = el("table", "problem-table dual-signature");
    var sh = el("thead"), sr = el("tr"); ["признак", "есть", "сила", "свидетельство"].forEach(function (h) { sr.appendChild(el("th", null, h)); });
    sh.appendChild(sr); st.appendChild(sh); var sb = el("tbody");
    pos.signature.groups.forEach(function (g) {
      var tr = el("tr"); tr.appendChild(el("td", null, g.label)); tr.appendChild(el("td", null, g.present ? "да" : "нет"));
      var td = el("td", "num"); var bar = el("span", "dual-bar"); var fill = el("span", "dual-bar-fill"); fill.style.width = pct(g.strength); bar.appendChild(fill); td.appendChild(bar); td.appendChild(document.createTextNode(" " + pct(g.strength)));
      tr.appendChild(td); tr.appendChild(el("td", null, g.evidence.join("; ") || "—")); sb.appendChild(tr);
    });
    st.appendChild(sb); host.appendChild(st);
    host.appendChild(note("Наблюдаемость: " + pos.signature.observability + ". Сигнатура — предпосылка модели, не модель."));

    host.appendChild(el("div", "problem-eyebrow", "PFSAE: кандидаты и семь критериев"));
    var at = el("table", "problem-table dual-align");
    var ah = el("thead"), ar = el("tr"); ["паттерн", "оценка", "7 критериев", "теории", "статус", "предпосылки", "инженер"].forEach(function (h) { ar.appendChild(el("th", null, h)); });
    ah.appendChild(ar); at.appendChild(ah); var ab = el("tbody");
    pos.alignment.candidates.slice(0, 10).forEach(function (c) {
      var tr = el("tr");
      tr.appendChild(el("td", null, c.patternLabel + " (" + c.patternId + ")"));
      tr.appendChild(el("td", "num", pct(c.score)));
      tr.appendChild(el("td", "dual-fits", PS.UFKB.FIT_KEYS.map(function (k) { return k.label.slice(0, 4) + " " + pct(c.fits[k.key]); }).join(" · ")));
      tr.appendChild(el("td", null, c.theoryLabels.join(", ")));
      tr.appendChild(el("td", null, c.status));
      tr.appendChild(el("td", null, c.blockers.length ? c.blockers.map(function (b) { return b.key; }).join(", ") : (c.missing.length ? c.missing.join(", ") : "—")));
      var act = el("td");
      if (c.engineerAccepted) act.appendChild(chip("✓ принято", "good"));
      else {
        act.appendChild(btn("Принять", "small", function () { dualPatch(current, c.patternId, "accept"); }));
        act.appendChild(btn("✕", "ghost small", function () { dualPatch(current, c.patternId, "reject"); }));
      }
      tr.appendChild(act); ab.appendChild(tr);
    });
    at.appendChild(ab); host.appendChild(at);
    host.appendChild(note(pos.alignment.caveat));

    if (pos.composition) {
      host.appendChild(el("div", "problem-eyebrow", "Композиция кандидатов"));
      if (!pos.composition.models.length) host.appendChild(note("Нет совместимых моделей: сначала уточните PRB и сигнатуру."));
      else {
        pos.composition.models.forEach(function (m) {
          var row = el("div"); row.style.margin = "3px 0";
          row.appendChild(el("b", null, m.id + " · " + m.label + " — "));
          row.appendChild(el("span", "problem-note", m.theories.join(", ") + " · операции: " + m.operations.join(", ")));
          host.appendChild(row);
        });
        pos.composition.conflicts.forEach(function (c) { host.appendChild(note("⚠ " + c.message)); });
        host.appendChild(note(pos.composition.caveat));
      }
    }

    host.appendChild(el("div", "problem-eyebrow", "Пробелы и обратная связь B → A"));
    if (!pos.gaps.length) host.appendChild(note("Явных пробелов не обнаружено. Это не означает, что проблема полностью формализована."));
    else {
      pos.gaps.slice(0, 16).forEach(function (g) { host.appendChild(note((g.patternId ? g.patternId + " · " : "") + g.message)); });
    }
    pos.feedback.questions.slice(0, 10).forEach(function (q) { host.appendChild(note("→ " + q.question)); });
    host.appendChild(note(pos.caveat));
  }

  function ftpReady() {
    if (!PS.FTP) return false;
    if (PS.FTP.pending()) {
      if (!state.ftpLoading) {
        state.ftpLoading = true;
        PS.FTP.load().then(function () {
          state.ftp = PS.FTP.snapshot();
          state.ftpLoading = false;
          renderPortfolio();
        }).catch(function (e) {
          state.ftpLoading = false;
          toast("FTP: " + (e && e.message ? e.message : "реестр недоступен"));
        });
      }
      return false;
    }
    state.ftp = PS.FTP.snapshot();
    return true;
  }

  function ftpRun(entry, registry) {
    var by = PS.FTP.patternById(registry);
    if (!entry || entry.rejected) return null;
    var pattern = by[entry.pattern];
    if (!pattern) return null;
    return PS.FTP.align(entry, pattern, registry);
  }

  function ftpSummary(entries, registry) {
    var s = { questions: 0, conditional: 0, strict: 0, mr2: 0, rejected: 0, instances: entries.length };
    entries.forEach(function (entry) {
      if (entry.rejected) { s.rejected++; return; }
      var v = ftpRun(entry, registry);
      if (!v) return;
      s.questions += PS.FTP.allQuestions(v).length;
      s.conditional += PS.FTP.allConditional(v).length;
      s.strict += v.violated.length + v.forced.reduce(function (a, x) { return a + x.violated.length; }, 0);
      if (v.mr >= 2) s.mr2++;
    });
    return s;
  }

  function renderFtp(host) {
    host.appendChild(el("div", "problem-eyebrow", "FTP/1.0 · PB/2.0 · сторона B: атомы, паттерны, вето"));
    host.appendChild(note("Паттерн не выбирается по ключевому слову: сначала словарь атомов и core-набор, затем исполнимое вето и только потом вопрос инженеру. Пропуск атома — UNKNOWN, не FALSE. Строгое вето — только TRUE."));
    if (!ftpReady()) { host.appendChild(note("Загрузка FTP-реестра…")); return; }
    var registry = state.ftp.registry, fixture = state.ftp.fixture;
    if (!registry || !fixture) { host.appendChild(note("FTP-данные не загружены.")); return; }
    var live = (state.portfolio && state.portfolio.instances || []).map(function (x) {
      var saved = x.ftp || {};
      return { id: "LIVE:" + x.id, live: true, title: x.title, sourceInstance: x,
        pattern: saved.pattern || state.ftpPatternId || "FP.FORECAST.POINT",
        atoms: saved.atoms || {}, claims: saved.claims || {}, bind: saved.bind || null, node_mr: 0,
        node_has_inp_out: true };
    });
    var entries = (fixture.instances || []).concat(live);
    var summary = ftpSummary(fixture.instances || [], registry);
    var k = el("div", "problem-kpi");
    [["атомы", registry.atoms.length], ["паттерны", registry.patterns.length], ["операторы", registry.operators.length],
     ["вопросы", summary.questions], ["conditional", summary.conditional], ["строгие вето", summary.strict],
     ["MR-2", summary.mr2 + " / " + (summary.instances - summary.rejected)], ["rejected", summary.rejected]].forEach(function (x) {
      var d = el("div"); d.appendChild(el("b", null, x[1])); d.appendChild(el("span", null, x[0])); k.appendChild(d);
    });
    host.appendChild(k);
    host.appendChild(note("Сертификат демо: 40 адресных вопросов, 0 строгих вето, 6 условных, MR-2 = 0/9, EP-010 отсеян по R1: METHOD. Это диагностика бедности стороны A, а не отказ реестра."));

    var current = entries.filter(function (x) { return x.id === state.ftpInstanceId; })[0]
      || entries.filter(function (x) { return x.id === state.selectedInstanceId; })[0] || entries[0];
    state.ftpInstanceId = current.id;
    var pick = el("div", "problem-row");
    pick.appendChild(el("span", "problem-note", "Экземпляр:"));
    var sel = document.createElement("select"); sel.className = "problem-select";
    entries.forEach(function (x) { var o = document.createElement("option"); o.value = x.id; o.textContent = x.id + " · " + x.title; o.selected = x.id === current.id; sel.appendChild(o); });
    sel.addEventListener("change", function () { state.ftpInstanceId = sel.value; renderPortfolio(); });
    pick.appendChild(sel);
    if (current.live) {
      pick.appendChild(el("span", "problem-note", "паттерн:"));
      var psel = document.createElement("select"); psel.className = "problem-select";
      registry.patterns.forEach(function (p) { var o = document.createElement("option"); o.value = p.id; o.textContent = p.id + " · " + p.l; o.selected = p.id === current.pattern; psel.appendChild(o); });
      psel.addEventListener("change", function () {
        current.pattern = psel.value; state.ftpPatternId = psel.value;
        current.sourceInstance.ftp = { pattern: current.pattern, atoms: current.atoms, claims: current.claims };
        save(); renderPortfolio();
      });
      pick.appendChild(psel);
    }
    host.appendChild(pick);

    if (current.rejected) {
      host.appendChild(el("div", "problem-eyebrow", "Вердикт: REJECTED · " + (current.reason || "R1")));
      host.appendChild(note("Экземпляр отсеян на стороне A (метод/граница). FTP не подбирает паттерн задним числом."));
    } else {
      var v = ftpRun(current, registry);
      var pattern = PS.FTP.patternById(registry)[current.pattern];
      var qs = PS.FTP.allQuestions(v), cs = PS.FTP.allConditional(v);
      var head = el("div", "problem-row");
      head.appendChild(chip(v.status, v.status === "MATCHED" ? "good" : v.status === "INCOMPATIBLE" ? "bad" : "hot"));
      head.appendChild(chip("MR " + v.mr));
      head.appendChild(chip("missing " + v.missing.length));
      head.appendChild(chip("conditional " + cs.length));
      (v.forced || []).forEach(function (f) { head.appendChild(chip("+ " + f.patternId)); });
      host.appendChild(head);
      host.appendChild(el("div", "problem-eyebrow", "Паспорт выбранного паттерна: " + pattern.l + " · " + pattern.id));
      var pt = el("table", "problem-table");
      var ph = el("thead"), pr = el("tr"); ["поле", "значение"].forEach(function (h) { pr.appendChild(el("th", null, h)); }); ph.appendChild(pr); pt.appendChild(ph);
      var pb = el("tbody");
      [["core requires", pattern.requires.join(", ")], ["optional", (pattern.optional || []).join(", ") || "—"],
       ["provides", pattern.provides.join(", ")], ["premises", pattern.premises.join("; ")],
       ["operators", pattern.operators.join(" → ")], ["variants", (pattern.variants || []).join(", ") || "—"],
       ["limitations", pattern.limitations || "—"]].forEach(function (x) {
        var tr = el("tr"); tr.appendChild(el("td", null, x[0])); tr.appendChild(el("td", null, x[1])); pb.appendChild(tr);
      });
      pt.appendChild(pb); host.appendChild(pt);

      host.appendChild(el("div", "problem-eyebrow", "Адресные вопросы: " + qs.length));
      if (!qs.length) host.appendChild(note("Core-набор закрыт. Это ещё не MATCHED: проверьте условные вето и данные."));
      else {
        var qt = el("table", "problem-table dual-signature");
        var qh = el("thead"), qr = el("tr"); ["instance", "atom", "unit", "pattern", "вопрос"].forEach(function (h) { qr.appendChild(el("th", null, h)); }); qh.appendChild(qr); qt.appendChild(qh);
        var qb = el("tbody");
        qs.forEach(function (q) { var tr = el("tr"); [q.instance_id, q.atom_id, q.unit, q.pattern_id, q.question].forEach(function (x) { tr.appendChild(el("td", null, x)); }); qb.appendChild(tr); });
        qt.appendChild(qb); host.appendChild(qt);
      }
      if (cs.length) {
        host.appendChild(el("div", "problem-eyebrow", "Условные вето: " + cs.length));
        cs.forEach(function (c) { host.appendChild(note(c.id + " · " + c.when + " · альтернативы: " + (c.alt || []).join(", "))); });
      }
      if (v.missing.length) {
        var mw = el("div", "dual-chips"); v.missing.forEach(function (a) { mw.appendChild(chip(a, "bad")); }); host.appendChild(mw);
      }
      if (v.forced && v.forced.length) {
        host.appendChild(note("Обязательная композиция по эмерджентности: " + v.forced.map(function (f) { return f.patternId; }).join(", ") + ". Без неё перенос через уровень не проверен."));
        v.forced.forEach(function (f) {
          host.appendChild(note(f.patternId + ": " + f.status + " · missing " + f.missing.length + " · MR " + f.mr));
        });
      }
    }

    if (current.live) {
      var pattern0 = PS.FTP.patternById(registry)[current.pattern] || registry.patterns[0];
      current.pattern = pattern0.id;
      host.appendChild(el("div", "problem-eyebrow", "Ручная разметка атомов (сторона A)"));
      host.appendChild(note("Это не ИИ и не оценка: инженер отмечает только подтверждённые входы. Неотмеченный атом остаётся UNKNOWN и порождает вопрос."));
      var bind = current.bind || {};
      if (pattern0.bind && pattern0.bind.target) {
        var bwrap = el("div", "problem-row");
        bwrap.appendChild(el("span", "problem-note", "bind.target:"));
        var bsel = document.createElement("select"); bsel.className = "problem-select";
        var empty = document.createElement("option"); empty.value = ""; empty.textContent = "— не выбран —"; bsel.appendChild(empty);
        pattern0.bind.target.forEach(function (a) { var o = document.createElement("option"); o.value = a; o.textContent = a; o.selected = bind.target === a; bsel.appendChild(o); });
        bsel.addEventListener("change", function () {
          if (bsel.value) current.bind = { target: bsel.value }; else current.bind = null;
          current.sourceInstance.ftp = { pattern: current.pattern, atoms: current.atoms, claims: current.claims, bind: current.bind };
          save(); renderPortfolio();
        });
        bwrap.appendChild(bsel); host.appendChild(bwrap);
      }
      var core = (pattern0.requires || []).filter(function (a) { return a.indexOf("bind.") !== 0; });
      var grid = el("div", "dual-chips");
      core.forEach(function (a) {
        var label = document.createElement("label"); label.className = "problem-chip";
        var cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!current.atoms[a];
        cb.addEventListener("change", function () {
          if (cb.checked) current.atoms[a] = true; else delete current.atoms[a];
          current.sourceInstance.ftp = { pattern: current.pattern, atoms: current.atoms, claims: current.claims, bind: current.bind };
          save(); renderPortfolio();
        });
        label.appendChild(cb); label.appendChild(document.createTextNode(" " + a)); grid.appendChild(label);
      });
      host.appendChild(grid);
    }

    var all = document.createElement("details"); all.style.marginTop = "8px";
    var allSum = document.createElement("summary"); allSum.textContent = "20 паспортов FTP: core, provides, операторы, вето"; all.appendChild(allSum);
    var at = el("table", "problem-table dual-align");
    var ah = el("thead"), ar = el("tr"); ["id", "core requires", "provides", "operators", "vetoes", "variants"].forEach(function (h) { ar.appendChild(el("th", null, h)); }); ah.appendChild(ar); at.appendChild(ah);
    var ab = el("tbody");
    registry.patterns.forEach(function (p) {
      var tr = el("tr"); tr.appendChild(el("td", null, p.id + " · " + p.l)); tr.appendChild(el("td", null, p.requires.join(", ")));
      tr.appendChild(el("td", null, p.provides.join(", "))); tr.appendChild(el("td", null, p.operators.join(" → ")));
      tr.appendChild(el("td", null, p.vetoes.length + " · " + p.vetoes.map(function (x) { return x.id; }).join(", ")));
      tr.appendChild(el("td", null, (p.variants || []).join(", ") || "—")); ab.appendChild(tr);
    });
    at.appendChild(ab); all.appendChild(at); host.appendChild(all);
    var atomsD = document.createElement("details"); atomsD.style.marginTop = "4px";
    var atomsS = document.createElement("summary"); atomsS.textContent = "Словарь входов: " + registry.atoms.length + " атомов"; atomsD.appendChild(atomsS);
    var atomsT = el("table", "problem-table dual-signature");
    var ath = el("thead"), atr = el("tr"); ["atom", "type", "unit", "scale", "вопрос"].forEach(function (h) { atr.appendChild(el("th", null, h)); }); ath.appendChild(atr); atomsT.appendChild(ath);
    var atb = el("tbody");
    registry.atoms.forEach(function (a) { var tr = el("tr"); [a.id, a.type, a.unit, a.scale, a.q].forEach(function (x) { tr.appendChild(el("td", null, x)); }); atb.appendChild(tr); });
    atomsT.appendChild(atb); atomsD.appendChild(atomsT); host.appendChild(atomsD);
    var opsD = document.createElement("details"); opsD.style.marginTop = "4px";
    var opsS = document.createElement("summary"); opsS.textContent = "12 операторов: pre/post"; opsD.appendChild(opsS);
    registry.operators.forEach(function (o) { opsD.appendChild(note(o.id + " · " + o.pre + " → " + o.post)); });
    host.appendChild(opsD);
    host.appendChild(note("Файлы: ftp/atoms.json · ftp/patterns.json · ftp/operators.json · ftp/fixtures/atlas-demo.json · out/certificate.json. Сертификат пересчитывается: python3 ftp/run_checks.py."));
  }

  function renderBasis(host) {
    if (!PS.POCS) { host.appendChild(note("Модуль POCS не загружен.")); return; }
    var q = PS.POCS.quality(state.portfolio, state.index);
    var m = PS.POCS.matrix(state.portfolio, state.index);
    var analogies = PS.POCS.analogies(state.portfolio, state.index, { top: 10 });
    host.appendChild(el("div", "problem-eyebrow", "POCS " + PS.POCS.VERSION + " · координатное пространство проблем"));
    host.appendChild(note("12 осей — не финальная онтология, а минимально достаточный каркас. Координаты типизированы: категории не превращаются в числа, неизвестное не равно нулю."));
    var fd = document.createElement("details"); fd.style.marginTop = "6px";
    var fsum = document.createElement("summary"); fsum.textContent = "Основания базиса: " + PS.POCS.FOUNDATIONS.map(function (f) { return f.label; }).join(" · "); fd.appendChild(fsum);
    PS.POCS.FOUNDATIONS.forEach(function (f) {
      var row = el("div"); row.style.margin = "4px 0";
      row.appendChild(el("b", null, f.label + " — "));
      row.appendChild(el("span", "problem-note", f.question + " · " + f.rule));
      fd.appendChild(row);
    });
    var cd = document.createElement("details"); cd.style.marginTop = "4px";
    var csum = document.createElement("summary"); csum.textContent = "Метафизические категории: " + PS.POCS.CATEGORIES.length; cd.appendChild(csum);
    PS.POCS.CATEGORIES.forEach(function (c) { cd.appendChild(note(c.label + " — " + c.definition)); });
    host.appendChild(fd); host.appendChild(cd);

    host.appendChild(el("div", "problem-eyebrow", "Качество базиса: профиль, не одна оценка"));
    var qt = el("table", "problem-table");
    var qh = el("thead"), qr = el("tr"); ["критерий", "оценка", "статус", "что это"].forEach(function (h) { qr.appendChild(el("th", null, h)); });
    qh.appendChild(qr); qt.appendChild(qh);
    var qb = el("tbody");
    q.profile.forEach(function (c) {
      var tr = el("tr"); tr.appendChild(el("td", null, c.label)); tr.appendChild(el("td", "num", pct(c.score)));
      tr.appendChild(el("td", null, c.status)); tr.appendChild(el("td", null, c.detail)); qb.appendChild(tr);
    });
    qt.appendChild(qb); host.appendChild(qt);
    host.appendChild(note("Слабое: " + q.weak.map(function (c) { return c.label; }).join(", ") + ". Полнота не измеряется числом узлов."));
    if (q.recommendations.length) {
      var rec = el("div"); rec.style.marginTop = "5px";
      q.recommendations.slice(0, 6).forEach(function (r) { rec.appendChild(note("→ " + r.action)); });
      host.appendChild(rec);
    }

    host.appendChild(el("div", "problem-eyebrow", "Координатная матрица"));
    if (!m.rows.length) host.appendChild(note("В портфеле нет активных проблем."));
    else {
      var t = el("table", "problem-table pocs-matrix");
      var thead = el("thead"), headRow = el("tr"); headRow.appendChild(el("th", null, "проблема"));
      PS.POCS.AXES.forEach(function (a) { headRow.appendChild(el("th", null, a.label)); });
      thead.appendChild(headRow); t.appendChild(thead);
      var tb = el("tbody");
      m.rows.forEach(function (row) {
        var rr = el("tr"); rr.appendChild(el("td", null, row.title));
        PS.POCS.AXES.forEach(function (a) { var td = el("td", null, pocsLabel(a.key, row.coordinates[a.key].values, 2)); td.title = pocsLabel(a.key, row.coordinates[a.key].values, 20); rr.appendChild(td); });
        tb.appendChild(rr);
      });
      t.appendChild(tb); host.appendChild(t);
      var emptyAxes = PS.POCS.gaps(state.portfolio, state.index).emptyAxes;
      host.appendChild(note("Пустые оси: " + (emptyAxes.length ? emptyAxes.join(", ") : "нет") + ". Матрица — проекция, не хранилище."));
    }

    host.appendChild(el("div", "problem-eyebrow", "Структурные аналоги"));
    if (!analogies.rows.length) host.appendChild(note("Пока нет пар, прошедших порог механистического или математического сходства."));
    else {
      var at = el("table", "problem-table");
      var ah = el("thead"), ar = el("tr"); ["проблема A", "проблема B", "механизм", "совместимость", "общие структуры"].forEach(function (h) { ar.appendChild(el("th", null, h)); });
      ah.appendChild(ar); at.appendChild(ah);
      var ab = el("tbody");
      analogies.rows.forEach(function (x) {
        var rr = el("tr"); rr.appendChild(el("td", null, x.sourceTitle)); rr.appendChild(el("td", null, x.targetTitle));
        rr.appendChild(el("td", "num", pct(x.mechanistic))); rr.appendChild(el("td", "num", pct(x.compatibility)));
        rr.appendChild(el("td", null, (x.sharedStructures || []).join(", ") || "—")); ab.appendChild(rr);
      });
      at.appendChild(ab); host.appendChild(at);
      host.appendChild(note(analogies.note));
    }

    if (PS.MathStructures) {
      host.appendChild(el("div", "problem-eyebrow", "Математические структуры"));
      var mm = PS.MathStructures.matrix(state.portfolio, state.index);
      var mt = el("table", "problem-table");
      var mh = el("thead"), mr = el("tr"); ["проблема", "кандидаты", "10 координат первой структуры"].forEach(function (h) { mr.appendChild(el("th", null, h)); });
      mh.appendChild(mr); mt.appendChild(mh);
      var mb = el("tbody");
      mm.rows.forEach(function (x) {
        var rr = el("tr"); rr.appendChild(el("td", null, x.title));
        rr.appendChild(el("td", null, x.structures.map(function (id) { return PS.MathStructures.labelOf(id); }).join(", ") || "—"));
        var first = x.structures[0] ? PS.MathStructures.coordinates(x.structures[0]) : {};
        rr.appendChild(el("td", null, PS.MathStructures.DIMENSIONS.map(function (d) { return d.key + ": " + (first[d.key] || "?"); }).join(" · ")));
        mb.appendChild(rr);
      });
      mt.appendChild(mb); host.appendChild(mt);
      host.appendChild(note("Совместимость структур не равна сходству проблем и не доказывает причинность."));
    }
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

  function decideProposal(id, action) {
    var r = PS.Portfolio.decideProposal(state.portfolio, id, action, { by: "engineer" });
    if (!r.ok) { toast(r.error || "Не удалось решить судьбу предложения"); return; }
    state.portfolio = r.portfolio; save(); renderPortfolio();
    toast(action === "accepted" ? "Предложение принято к рассмотрению." : "Предложение отклонено.");
  }

  function renderLab(host) {
    var rank = PS.Ensemble.rank(state.portfolio, { stability: true, index: state.index });
    var st = PS.Ensemble.structure(state.portfolio);
    var gates = PS.Gates.runAll(state.portfolio, state.index);
    var trace = PS.Gates.traceability(state.portfolio);
    var gaps = PS.Alignment.gaps(state.index, state.portfolio);
    host.appendChild(el("div", "problem-eyebrow", "Ранжирование"));
    if (!rank.rows.length) host.appendChild(note("Нет активных проблем."));
    else {
      var table = el("table", "problem-table");
      var thead = el("thead"), tr = el("tr");
      ["#", "проблема", "L", "P", "Lev", "E", "R", "POCS", "band", "MR"].forEach(function (h) { tr.appendChild(el("th", null, h)); });
      thead.appendChild(tr); table.appendChild(thead);
      var tb = el("tbody");
      rank.rows.forEach(function (r) {
        var row = el("tr");
        row.appendChild(el("td", "num", r.rank)); row.appendChild(el("td", null, r.title));
        row.appendChild(el("td", "num", fixed(r.local))); row.appendChild(el("td", "num", fixed(r.systemic)));
        row.appendChild(el("td", "num", fixed(r.leverage))); row.appendChild(el("td", "num", fixed(r.effect))); row.appendChild(el("td", "num", fixed(r.confidenceRank)));
        var pcell = el("td", "num", r.pocsCoverage == null ? "—" : pct(r.pocsCoverage));
        if (r.pocsUnknowns && r.pocsUnknowns.length) pcell.title = "неизвестно: " + r.pocsUnknowns.join(", ");
        row.appendChild(pcell);
        row.appendChild(el("td", null, r.band[0] + "–" + r.band[1] + (r.stable ? "" : " ⚠")));
        row.appendChild(el("td", null, r.mathReadiness));
        tb.appendChild(row);
      });
      table.appendChild(tb); host.appendChild(table);
      host.appendChild(note("P — давление входящих причин; Lev — рычаг исходящего влияния. Приоритет — профиль, а не одна истина. band — диапазон места при возмущении весов и оценок; ⚠ означает нестабильный ранг."));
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

    if (PS.Basis) {
      var bm = PS.Basis.matrix(state.portfolio, state.index);
      var bg = PS.Basis.gaps(state.portfolio, state.index);
      host.appendChild(el("div", "problem-eyebrow", "Базис B: экземпляры × 11 осей"));
      var bt = el("table", "problem-table basis-matrix");
      var bthead = el("thead"), btr = el("tr");
      btr.appendChild(el("th", null, "проблема")); bm.axes.forEach(function (a) { btr.appendChild(el("th", "num", a)); });
      bthead.appendChild(btr); bt.appendChild(bthead);
      var btbody = el("tbody");
      bm.rows.forEach(function (row) {
        var tr = el("tr"); tr.appendChild(el("td", null, row.title));
        row.vector.forEach(function (v) { tr.appendChild(el("td", "num basis-cell", v.toFixed(2))); });
        btbody.appendChild(tr);
      });
      bt.appendChild(btbody); host.appendChild(bt);
      host.appendChild(note("Пустые оси: " + (bg.emptyAxes.length ? bg.emptyAxes.join(", ") : "нет") + " · пустые слои: " + (bg.emptyLayers.length ? bg.emptyLayers.join(", ") : "нет") + ". B — проекция, не хранилище."));
      var bmap = PS.Basis.map(state.portfolio, state.index);
      var mapBox = el("div", "basis-map");
      PS.Basis.LAYER_ORDER.forEach(function (layer) {
        var row = bmap.layers.filter(function (l) { return l.layer === layer; })[0]
          || { layer: layer, label: PS.Basis.LAYER_LABEL[layer], items: [] };
        var line = el("div", "basis-row");
        line.appendChild(el("span", "basis-label", row.label || layer));
        var track = el("span", "basis-track");
        row.items.forEach(function (it) {
          var dot = el("span", "basis-dot");
          dot.style.left = Math.max(0, Math.min(100, it.time / 11 * 100)) + "%";
          dot.style.opacity = String(0.35 + 0.65 * it.similarity);
          dot.title = it.title + " · время: " + it.timeLabel + " · TRL " + (it.trl == null ? "?" : it.trl) + " · sim " + pct(it.similarity);
          track.appendChild(dot);
        });
        line.appendChild(track); mapBox.appendChild(line);
      });
      host.appendChild(mapBox);
      host.appendChild(note("Карта базиса: горизонталь — масштаб времени, вертикаль — слой смысла. Точка — экземпляр; насыщенность — сходство."));
    }
    var eligibility = PS.Gates.prototypeEligibility ? PS.Gates.prototypeEligibility(state.portfolio, state.index) : null;
    if (eligibility) {
      host.appendChild(el("div", "problem-eyebrow", "Допуск прототипа"));
      host.appendChild(note("Вердикт: " + eligibility.verdict + ". Бесплатный прототип ограничен трассированным подграфом; остальное не входит в scope."));
      var pet = el("table", "problem-table");
      var pethead = el("thead"), petr = el("tr");
      petr.appendChild(el("th", null, "проверка")); petr.appendChild(el("th", null, "результат")); petr.appendChild(el("th", null, "подробности"));
      pethead.appendChild(petr); pet.appendChild(pethead);
      var petbody = el("tbody");
      eligibility.checks.forEach(function (c) {
        var tr = el("tr"); tr.appendChild(el("td", null, c.label));
        tr.appendChild(el("td", "num", c.ok ? "pass" : "fail")); tr.appendChild(el("td", null, c.detail));
        petbody.appendChild(tr);
      });
      pet.appendChild(petbody); host.appendChild(pet);
    }
    var proposals = state.portfolio.proposals || [];
    if (proposals.length) {
      host.appendChild(el("div", "problem-eyebrow", "Очередь предложений Atlas"));
      var pt = el("table", "problem-table");
      var pthead = el("thead"), ptr = el("tr");
      ["предложение", "родитель", "статус", "действие"].forEach(function (h) { ptr.appendChild(el("th", null, h)); });
      pthead.appendChild(ptr); pt.appendChild(pthead);
      var ptbody = el("tbody");
      proposals.forEach(function (p) {
        var tr = el("tr"); tr.appendChild(el("td", null, p.title));
        tr.appendChild(el("td", null, p.parent || "—")); tr.appendChild(el("td", null, p.status));
        var td = el("td");
        if (p.status === "proposed" || p.status === "submitted") {
          td.appendChild(btn("✓", "small", function () { decideProposal(p.id, "accepted"); }));
          td.appendChild(btn("✕", "ghost small", function () { decideProposal(p.id, "rejected"); }));
        }
        tr.appendChild(td); ptbody.appendChild(tr);
      });
      pt.appendChild(ptbody); host.appendChild(pt);
      host.appendChild(note("Принятое предложение — заявка куратору Atlas, а не автоматическая правка канонического узла."));
    }
    if ((state.portfolio.revalidation || []).length) {
      host.appendChild(el("div", "problem-eyebrow", "Ре-валидация после изменения Atlas"));
      (state.portfolio.revalidation || []).slice(0, 8).forEach(function (r) {
        host.appendChild(note(r.node + " · " + r.kind + " · " + r.reason + " · " + r.status));
      });
    }
    var readiness = PS.Gates.readiness ? PS.Gates.readiness(state.portfolio, state.index) : null;
    if (readiness) {
      host.appendChild(el("div", "problem-eyebrow", "Готовность G1–G5"));
      var rb = el("div", "problem-gates");
      readiness.gates.forEach(function (g) {
        var row = el("div", "problem-gate " + g.status);
        var left = el("div"); left.appendChild(el("b", null, g.id + " · " + g.label));
        var ul = el("ul"); g.rows.forEach(function (pair) { ul.appendChild(el("li", null, pair[0] + ": " + pair[1])); });
        left.appendChild(ul); row.appendChild(left); row.appendChild(el("div", "problem-status " + g.status, g.status));
        rb.appendChild(row);
      });
      host.appendChild(rb);
      host.appendChild(note("G1–G5 — компактная готовность портфеля; семь engineering gates ниже — контракт стадий. Оба набора вычисляются, не открываются кнопкой."));
    }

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

  function applyDemo(pf) {
    var v = PS.Ontology.validatePortfolio(pf, state.index);
    if (!v.ok) throw new Error("demo portfolio does not validate");
    state.portfolio = pf; state.selectedInstanceId = null; state.selectedNodeId = null;
    save(); renderPortfolio(); toast("Демонстрационный портфель загружен. Это пример, а не данные предприятия.");
  }

  function loadDemo() {
    var embedded = global.U3VE_PROBLEM_EMBED;
    if (embedded && embedded.demo) {
      try { applyDemo(embedded.demo); } catch (e) { toast("Не удалось загрузить пример: " + e.message); }
      return;
    }
    fetch(DEMO_URL + "?v=3").then(function (r) { if (!r.ok) throw new Error("demo " + r.status); return r.json(); }).then(applyDemo)
      .catch(function (e) { toast("Не удалось загрузить пример: " + e.message); });
  }

  function bind() {
    $("atlas-search-btn").addEventListener("click", function () { runSearch($("atlas-search").value.trim()); });
    $("atlas-search").addEventListener("keydown", function (e) { if (e.key === "Enter") runSearch($("atlas-search").value.trim()); });
    $("atlas-clear-btn").addEventListener("click", function () { $("atlas-search").value = ""; clear($("atlas-results")); });
    document.querySelectorAll(".problem-tab").forEach(function (t) {
      t.addEventListener("click", function () { state.view = t.getAttribute("data-view"); renderPortfolio(); });
      t.addEventListener("keydown", function (e) {
        var tabs = Array.prototype.slice.call(document.querySelectorAll(".problem-tab"));
        var i = tabs.indexOf(t), next = -1;
        if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
        if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
        if (e.key === "Home") next = 0;
        if (e.key === "End") next = tabs.length - 1;
        if (next < 0) return;
        e.preventDefault();
        state.view = tabs[next].getAttribute("data-view");
        renderPortfolio();
        tabs[next].focus();
      });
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
          var imported = PS.ImportPortfolio.normalize(raw, state.index);
          var pf = imported.portfolio;
          var v = PS.Ontology.validatePortfolio(pf, state.index);
          if (!v.ok) throw new Error(v.diagnostics.filter(function (d) { return d.severity === "error"; }).map(function (d) { return d.message; }).join("; "));
          state.portfolio = pf; state.selectedInstanceId = null; state.selectedNodeId = null; save(); renderPortfolio();
          toast("Портфель импортирован" + (imported.diagnostics.length ? " · предупреждений: " + imported.diagnostics.length : "") + ".");
        } catch (err) { toast("Импорт не удался: " + err.message); }
      };
      reader.readAsText(f); e.target.value = "";
    });
  }

  function bootAtlas(atlas, params) {
    var v = PS.Ontology.validateAtlas(atlas);
    if (!v.ok) throw new Error(v.diagnostics.filter(function (d) { return d.severity === "error"; }).map(function (d) { return d.message; }).join("; "));
    state.atlas = atlas;
    state.index = PS.Ontology.buildIndex(atlas);
    state.prepared = PS.Alignment.prepare(state.index);
    var deepView = params.get("view");
    if (["list", "graph", "lab", "basis", "dual", "ftp", "ports", "category"].indexOf(deepView) >= 0) state.view = deepView;
    state.portfolio = loadStored() || newPortfolio();
    var pv = PS.Ontology.validatePortfolio(state.portfolio, state.index);
    if (!pv.ok) state.portfolio = newPortfolio();
    bind();
    renderTree();
    renderPortfolio();
    save();
    if (params.get("demo") === "1") loadDemo();
    $("problem-status").textContent = "готово · " + state.index.stats.nodes + " узлов";
  }

  function atlasFailed(e) {
    $("problem-status").textContent = "ошибка: " + e.message;
    var host = $("passport"); clear(host);
    host.appendChild(el("h1", null, "Атлас не загрузился"));
    host.appendChild(note("Проверьте, что страница открыта из корня релиза и файл " + ATLAS_URL + " существует. " + e.message));
  }

  function start() {
    state.storage = U.LocalStoragePort ? U.LocalStoragePort.create() : null;
    $("problem-status").textContent = "загрузка атласа…";
    var params = new URLSearchParams(global.location.search);
    var embedded = global.U3VE_PROBLEM_EMBED;
    if (embedded && embedded.atlas) {
      try { bootAtlas(embedded.atlas, params); } catch (e) { atlasFailed(e); }
      return;
    }
    fetch(ATLAS_URL).then(function (r) { if (!r.ok) throw new Error("atlas " + r.status); return r.json(); })
      .then(function (atlas) { bootAtlas(atlas, params); }).catch(atlasFailed);
  }

  PS.UI = { start: start, state: state };
})(typeof window !== "undefined" ? window : globalThis);

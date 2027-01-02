/* Atlas portfolio intake — the receiving side of the «ДаБазис» handoff.
   It reads atlas.portfolio/1.0 from localStorage or a file, highlights the
   canonical nodes that are present in the tree, and shows the aggregate
   evidence that the basket produced. It never mutates the tree fixture and
   never invents a node that is absent from both the portfolio and the tree. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var P = {};
  var KEY = "u3ve.atlas.portfolio";
  var AGG = "u3ve.atlas.aggregate";
  var EPRP = "u3ve.atlas.eprp";
  var TWIN = "u3ve.atlas.twin";
  var POS = "u3ve.atlas.positions";
  var state = { portfolio: null, aggregate: null, eprp: null, twin: null, positions: null, open: false, host: null, error: "" };

  function str(x) { return x == null ? "" : String(x); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function fmt(v) { return v == null ? "—" : String(v); }
  function pct(v) { return v == null ? "—" : Math.round(v * 100) + "%"; }
  function storeGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }
  function storeSet(k, v) { try { global.localStorage.setItem(k, v); } catch (e) {} }
  function storeDel(k) { try { global.localStorage.removeItem(k); } catch (e) {} }

  P.validate = function (obj) {
    if (!obj || typeof obj !== "object") return { ok: false, code: "E-SCHEMA", message: "Портфель не объект" };
    if (obj.schema !== "atlas.portfolio/1.0") return { ok: false, code: "E-SCHEMA", message: "Ожидается atlas.portfolio/1.0" };
    if (!Array.isArray(obj.items)) return { ok: false, code: "E-SCHEMA", message: "В портфеле нет items" };
    for (var i = 0; i < obj.items.length; i++) {
      if (!obj.items[i] || !str(obj.items[i].nodeId)) return { ok: false, code: "E-SCHEMA", message: "Элемент " + (i + 1) + " без nodeId" };
    }
    return { ok: true };
  };

  P.validateEprp = function (obj) {
    if (!obj || typeof obj !== "object") return { ok: false, code: "E-SCHEMA", message: "EPRP не объект" };
    if (obj.schema !== "u3ve.eprp.handoff/1.0") return { ok: false, code: "E-SCHEMA", message: "Ожидается u3ve.eprp.handoff/1.0" };
    if (!obj.context || typeof obj.context !== "object") return { ok: false, code: "E-SCHEMA", message: "В EPRP нет context" };
    if (!obj.selection || !Array.isArray(obj.selection.selected)) return { ok: false, code: "E-SCHEMA", message: "В EPRP нет selection.selected" };
    var arrays = ["problemInstances", "assertions", "evidence", "relations"];
    for (var i = 0; i < arrays.length; i++) {
      if (!Array.isArray(obj[arrays[i]])) return { ok: false, code: "E-SCHEMA", message: "В EPRP нет массива " + arrays[i] };
    }
    if (!obj.readiness || !obj.readiness.dimensions) return { ok: false, code: "E-SCHEMA", message: "В EPRP нет readiness.dimensions" };
    if (!obj.discovery || !Array.isArray(obj.discovery.items)) return { ok: false, code: "E-SCHEMA", message: "В EPRP нет discovery.items" };
    if (!obj.provenance || !str(obj.provenance.sourceBasisId)) return { ok: false, code: "E-SCHEMA", message: "В EPRP нет provenance.sourceBasisId" };
    return { ok: true };
  };
  P.validateTwin = function (obj) {
    if (!obj || typeof obj !== "object") return { ok: false, code: "E-SCHEMA", message: "Двойник не объект" };
    if (obj.schema !== "u3ve.firm.twin/1.0") return { ok: false, code: "E-SCHEMA", message: "Ожидается u3ve.firm.twin/1.0" };
    if (!obj.identity || !str(obj.identity.id)) return { ok: false, code: "E-SCHEMA", message: "В двойнике нет identity.id" };
    if (!Array.isArray(obj.instances)) return { ok: false, code: "E-SCHEMA", message: "В двойнике нет instances" };
    if (!obj.basis || !obj.basis.general || obj.basis.general.schema !== "u3ve.basis.general/1.0") return { ok: false, code: "E-SCHEMA", message: "В двойнике нет общего базиса" };
    if (!obj.basis.weights || obj.basis.weights.schema !== "u3ve.basis.weights/1.0") return { ok: false, code: "E-SCHEMA", message: "В двойнике нет весов" };
    if (!obj.basis.aggregate || obj.basis.aggregate.schema !== "u3ve.basis.aggregate/1.0") return { ok: false, code: "E-SCHEMA", message: "В двойнике нет агрегата" };
    if (!obj.basis.composition || obj.basis.composition.schema !== "u3ve.basis.composition/1.0") return { ok: false, code: "E-SCHEMA", message: "В двойнике нет композиции" };
    return { ok: true };
  };
  P.validatePositions = function (obj) {
    if (!obj || typeof obj !== "object") return { ok: false, code: "E-SCHEMA", message: "Позиционирование не объект" };
    if (obj.schema !== "u3ve.eprp.positioning/1.0") return { ok: false, code: "E-SCHEMA", message: "Ожидается u3ve.eprp.positioning/1.0" };
    if (!obj.general || !Array.isArray(obj.general.dimensions)) return { ok: false, code: "E-SCHEMA", message: "В позиционировании нет общего базиса" };
    if (!obj.weighted || !Array.isArray(obj.weighted.axes)) return { ok: false, code: "E-SCHEMA", message: "В позиционировании нет взвешенного базиса" };
    if (!obj.created || !Array.isArray(obj.created.bases)) return { ok: false, code: "E-SCHEMA", message: "В позиционировании нет созидаемых базисов" };
    return { ok: true };
  };
  P.acceptPositions = function (obj, opts) {
    opts = opts || {};
    var v = P.validatePositions(obj);
    if (!v.ok) { state.error = v.message; P.render(); return v; }
    state.positions = obj;
    state.error = "";
    storeSet(POS, JSON.stringify(obj));
    if (opts.open !== false) P.open();
    P.render();
    return { ok: true, positions: obj };
  };

  P.acceptTwin = function (obj, opts) {
    opts = opts || {};
    var v = P.validateTwin(obj);
    if (!v.ok) { state.error = v.message; P.render(); return v; }
    state.twin = obj;
    state.error = "";
    storeSet(TWIN, JSON.stringify(obj));
    if (opts.open !== false) P.open();
    P.render();
    return { ok: true, twin: obj };
  };

  P.acceptEprp = function (obj, opts) {
    opts = opts || {};
    var v = P.validateEprp(obj);
    if (!v.ok) { state.error = v.message; P.render(); return v; }
    state.eprp = obj;
    state.error = "";
    storeSet(EPRP, JSON.stringify(obj));
    if (opts.open !== false) P.open();
    P.render();
    return { ok: true, eprp: obj };
  };

  P.accept = function (obj, opts) {
    opts = opts || {};
    var v = P.validate(obj);
    if (!v.ok) { state.error = v.message; P.render(); return v; }
    state.portfolio = obj;
    state.error = "";
    storeSet(KEY, JSON.stringify(obj));
    if (obj.aggregate) { state.aggregate = obj.aggregate; storeSet(AGG, JSON.stringify(obj.aggregate)); }
    if (opts.open !== false) P.open();
    P.render(); P.apply();
    return { ok: true, portfolio: obj };
  };

  P.load = function () {
    var eraw = storeGet(EPRP);
    if (eraw) { try { var eobj = JSON.parse(eraw); if (P.validateEprp(eobj).ok) state.eprp = eobj; } catch (e) {} }
    var traw = storeGet(TWIN);
    if (traw) { try { var tobj = JSON.parse(traw); if (P.validateTwin(tobj).ok) state.twin = tobj; } catch (e) {} }
    var praw = storeGet(POS);
    if (praw) { try { var pobj = JSON.parse(praw); if (P.validatePositions(pobj).ok) state.positions = pobj; } catch (e) {} }
    var raw = storeGet(KEY);
    if (!raw) { state.portfolio = null; state.aggregate = null; P.render(); return { ok: false, code: "E-ATLAS", message: "Портфель ещё не передан" }; }
    try {
      var obj = JSON.parse(raw);
      var v = P.validate(obj);
      if (!v.ok) { state.error = v.message; P.render(); return v; }
      state.portfolio = obj;
      var ar = storeGet(AGG);
      if (ar) { try { state.aggregate = JSON.parse(ar); } catch (e) {} }
      else if (obj.aggregate) state.aggregate = obj.aggregate;
      state.error = "";
      P.render(); P.apply();
      return { ok: true, portfolio: obj };
    } catch (e) { state.error = "Портфель не JSON"; P.render(); return { ok: false, code: "E-SCHEMA", message: state.error }; }
  };

  P.readFile = function (file, cb) {
    if (!file) return cb({ ok: false, message: "Файл не выбран" });
    var r = new FileReader();
    r.onload = function () {
      try {
        var obj = JSON.parse(String(r.result || ""));
        cb(obj && obj.schema === "u3ve.eprp.handoff/1.0" ? P.acceptEprp(obj, { open: true }) : obj && obj.schema === "u3ve.firm.twin/1.0" ? P.acceptTwin(obj, { open: true }) : obj && obj.schema === "u3ve.eprp.positioning/1.0" ? P.acceptPositions(obj, { open: true }) : P.accept(obj, { open: true }));
      } catch (e) { cb({ ok: false, code: "E-SCHEMA", message: "Файл не JSON" }); }
    };
    r.onerror = function () { cb({ ok: false, message: "Файл не прочитан" }); };
    r.readAsText(file);
  };

  P.items = function () { return state.portfolio && state.portfolio.items || []; };
  P.itemFor = function (nodeId) { return P.items().filter(function (x) { return x.nodeId === nodeId; })[0] || null; };
  P.count = function () { return P.items().length; };
  P.aggregate = function () { return state.aggregate; };

  P.summary = function () {
    var items = P.items(), blocks = {}, layers = {}, mr = {}, status = {};
    items.forEach(function (x) {
      blocks[x.block || "—"] = 1; layers[x.layer || "—"] = 1;
      mr[x.maturity || "MR-0"] = (mr[x.maturity || "MR-0"] || 0) + 1;
      status[x.status || "—"] = (status[x.status || "—"] || 0) + 1;
    });
    return { items: items.length, blocks: Object.keys(blocks).length, layers: Object.keys(layers).length, mr: mr, status: status };
  };

  P.apply = function () {
    var nodes = document.querySelectorAll("#tree [data-select]");
    Array.prototype.forEach.call(nodes, function (el) {
      var id = el.getAttribute("data-select");
      if (P.itemFor(id)) { el.classList.add("ap-in-portfolio"); el.setAttribute("data-portfolio-node", "1"); }
      else { el.classList.remove("ap-in-portfolio"); el.removeAttribute("data-portfolio-node"); }
    });
    var badge = $("#portfolio-count"); if (badge) badge.textContent = P.count();
  };

  P.open = function () {
    state.open = true;
    var d = $("#portfolio-drawer"); if (!d) return;
    d.hidden = false; d.classList.add("open");
    document.body.classList.add("portfolio-open");
    P.render();
  };
  P.close = function () {
    state.open = false;
    var d = $("#portfolio-drawer"); if (!d) return;
    d.classList.remove("open"); d.hidden = true;
    document.body.classList.remove("portfolio-open");
  };
  P.toggle = function () { if (state.open) P.close(); else P.open(); };

  P.show = function (nodeId) {
    var item = P.itemFor(nodeId);
    if (!item) return { ok: false, message: "Узла нет в портфеле" };
    if (state.host && state.host.hasNode && state.host.hasNode(nodeId)) {
      state.host.selectNode(nodeId);
    } else if (state.host && state.host.showExternal) {
      state.host.showExternal(item);
    }
    P.close();
    return { ok: true };
  };

  P.openBasis = function () {
    try { global.open("basis.html?from=atlas", "_blank", "noopener"); return { ok: true }; }
    catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  };

  P.clear = function () {
    state.portfolio = null; state.aggregate = null; state.eprp = null; state.twin = null; state.positions = null; state.error = "";
    storeDel(KEY); storeDel(AGG); storeDel(EPRP); storeDel(TWIN); storeDel(POS); P.render(); P.apply();
  };
  P.twin = function () { return state.twin; };

  function eprpPanel() {
    var x = state.eprp;
    if (!x) return "";
    var dims = x.readiness && x.readiness.dimensions || {};
    var ready = Object.keys(dims).filter(function (k) { return dims[k].status === "ready"; }).length;
    var blocked = Object.keys(dims).filter(function (k) { return dims[k].status === "blocked"; }).length;
    var theories = (x.theoryCandidates || []).filter(function (t) { return t.status === "applicable"; }).length;
    var decided = Object.keys(x.discoveryDecisions || {}).length;
    var top = (x.discovery && x.discovery.items || []).slice(0, 4).map(function (d) {
      return '<div class="ap-kv"><span>' + esc(d.type) + '</span><b>' + esc(d.priority) + '</b></div>';
    }).join("");
    return '<div class="ap-card"><div class="ap-eyebrow">ПРИНЯТАЯ РЕАЛЬНОСТЬ · u3ve.eprp.handoff/1.0</div>' +
      '<h3>' + esc(x.context && x.context.enterprise && x.context.enterprise.name || "Контекст не задан") + '</h3>' +
      '<div class="ap-kv"><span>экземпляров</span><b>' + (x.problemInstances || []).length + '</b></div>' +
      '<div class="ap-kv"><span>утверждений / связей</span><b>' + (x.assertions || []).length + ' / ' + (x.relations || []).length + '</b></div>' +
      '<div class="ap-kv"><span>unknowns / противоречий</span><b>' + (x.unknowns || []).length + ' / ' + (x.contradictions || []).length + '</b></div>' +
      '<div class="ap-kv"><span>готовность ready / blocked</span><b>' + ready + ' / ' + blocked + '</b></div>' +
      '<div class="ap-kv"><span>применимых теорий</span><b>' + theories + '</b></div>' +
      '<div class="ap-kv"><span>решений по фронтиру</span><b>' + decided + '</b></div>' +
      '<div class="ap-kv"><span>MR</span><b>' + esc(x.readiness && x.readiness.mr || "MR-0") + '</b></div>' +
      (top ? '<div class="ap-eyebrow" style="margin-top:8px">ФРОНТИР</div>' + top : '') +
      '<p class="ap-note">' + esc(x.provenance && x.provenance.sourceDigest || "") + '</p></div>';
  }

  function twinPanel() {
    var t = state.twin;
    if (!t) return "";
    var b = t.basis || {}, inst = t.instances || [];
    var sel = t.positions && t.positions.selected || {};
    var comp = b.composition && b.composition.summary || {};
    var dims = t.readiness && t.readiness.dimensions || {};
    var gates = { ready: 0, partial: 0, blocked: 0, unknown: 0 };
    Object.keys(dims).forEach(function (k) { var st = dims[k] && dims[k].status; if (gates[st] != null) gates[st]++; });
    var status = Object.keys(sel).sort().map(function (k) { return '<span class="ap-chip">' + esc(k) + ' · ' + sel[k] + '</span>'; }).join("");
    var compRow = '<div class="ap-kv"><span>кандидатов в модель</span><b>' + fmt(comp.modelComponents) + '</b></div>' +
      '<div class="ap-kv"><span>только сосуществуют</span><b>' + fmt(comp.coexistPairs) + '</b></div>' +
      '<div class="ap-kv"><span>конфликты / блокировки</span><b>' + fmt(comp.conflictPairs) + ' / ' + fmt(comp.blockedPairs) + '</b></div>';
    return '<div class="ap-card"><div class="ap-eyebrow">ЦИФРОВОЙ ДВОЙНИК · u3ve.firm.twin/1.0</div>' +
      '<h3>' + esc(t.identity && t.identity.org || "Организация не задана") + '</h3>' +
      '<div class="ap-kv"><span>id</span><b class="ap-mono">' + esc(t.identity && t.identity.id || "—") + '</b></div>' +
      '<div class="ap-kv"><span>экземпляров</span><b>' + inst.length + '</b></div>' +
      '<div class="ap-kv"><span>общий базис</span><b class="ap-mono">' + esc(b.general && b.general.digest || "—") + '</b></div>' +
      '<div class="ap-kv"><span>взвешенный базис</span><b class="ap-mono">' + esc(b.weights && b.weights.digest || "—") + '</b></div>' +
      '<div class="ap-kv"><span>агрегат</span><b class="ap-mono">' + esc(b.aggregate && b.aggregate.digest || "—") + '</b></div>' +
      compRow +
      '<div class="ap-kv"><span>гейты ready / partial / blocked</span><b>' + gates.ready + ' / ' + gates.partial + ' / ' + gates.blocked + '</b></div>' +
      '<div class="ap-kv"><span>готовность</span><b>' + esc(t.readiness && t.readiness.mr || "MR-0") + '</b></div>' +
      '<div class="ap-kv"><span>позиционирование</span><b>' + esc(b.positioning && b.positioning.summary && b.positioning.summary.status || "—") + '</b></div>' +
      '<div class="ap-kv"><span>созидаемых базисов</span><b>' + (b.created ? b.created.total : 0) + '</b></div>' +
      (status ? '<div class="ap-chips" style="margin-top:8px">' + status + '</div>' : '') +
      '<p class="ap-note">Двойник — view над корзиной. Канонические узлы Атласа не изменены.</p></div>';
  }

  function positionsPanel() {
    var p = state.positions;
    if (!p) return "";
    var s = p.summary || {}, g = p.general || {}, w = p.weighted || {}, c = p.created || {};
    var dims = (g.dimensions || []).map(function (d) { return '<span class="ap-chip">' + esc(d.id) + ' · ' + esc(d.status) + '</span>'; }).join("");
    var bases = (c.bases || []).map(function (b) {
      return '<div class="ap-kv"><span>' + esc(b.name) + ' · v' + esc(b.version) + '</span><b>' + esc(b.status) + ' · ' + pct(b.coverage && b.coverage.ratio) + '</b></div>';
    }).join("");
    return '<div class="ap-card"><div class="ap-eyebrow">ПОЗИЦИОНИРОВАНИЕ АНСАМБЛЯ · u3ve.eprp.positioning/1.0</div>' +
      '<div class="ap-metric"><b>' + esc(s.status || "—") + '</b><span>статус ансамбля</span></div>' +
      '<div class="ap-kv"><span>общий базис</span><b>' + (s.general ? s.general.covered + "/" + s.general.total : "—") + '</b></div>' +
      '<div class="ap-kv"><span>взвешенный базис</span><b>' + (s.weighted ? s.weighted.axes + "/" + s.weighted.total : "—") + '</b></div>' +
      '<div class="ap-kv"><span>созидаемых базисов</span><b>' + (c.total || 0) + '</b></div>' +
      '<div class="ap-kv"><span>неизвестных / конфликтов</span><b>' + (s.unknowns || 0) + ' / ' + (s.conflicts || 0) + '</b></div>' +
      (bases || '<div class="ap-note">Созидаемые базисы не переданы.</div>') +
      '<div class="ap-chips" style="margin-top:8px">' + dims + '</div>' +
      '<p class="ap-note">' + esc(p.digest || "") + '</p></div>';
  }

  P.render = function () {
    var host = $("#portfolio-content"); if (!host) return;
    var p = state.portfolio;
    if (!p) {
      host.innerHTML = '<div class="ap-empty"><b>' + (state.eprp ? "EPRP принят, портфель не передан." : state.twin ? "Двойник принят, портфель не передан." : "Портфель ещё не принят.") + '</b><p>Экспортируйте <code>atlas.portfolio/1.0</code>, <code>u3ve.eprp.handoff/1.0</code> или <code>u3ve.firm.twin/1.0</code> из «ДаБазиса» либо загрузите файл. Атлас не меняет канонические узлы.</p><button class="ap-btn ap-btn-accent" data-portfolio-upload type="button">Загрузить портфель</button></div>' + eprpPanel() + twinPanel() + positionsPanel();
      return;
    }
    var s = P.summary();
    var provenance = p.atlasPortfolio || (p.aggregate && p.aggregate.basis) || null;
    var mrRows = Object.keys(s.mr).sort().map(function (k) { return '<span class="ap-chip">' + esc(k) + ' · ' + s.mr[k] + '</span>'; }).join("");
    var items = P.items().map(function (x) {
      var scores = x.scores || {};
      var bars = ["similarity", "applicability", "importance", "consequences", "urgency", "frequency", "confidence", "dataCompleteness"].map(function (k) {
        var v = scores[k];
        return '<span class="ap-bar" title="' + esc(k) + '"><i style="height:' + (v == null ? 0 : Math.max(2, v / 5 * 100)) + '%"></i></span>';
      }).join("");
      return '<button class="ap-item" type="button" data-portfolio-item="' + esc(x.nodeId) + '">' +
        '<div class="ap-item-top"><b>' + esc(x.title || x.nodeId) + '</b><span class="ap-chip">' + esc(x.maturity || "MR-0") + '</span></div>' +
        '<div class="ap-item-sub">' + esc(x.nodeId) + ' · ' + esc(x.block || "—") + ' / ' + esc(x.layer || "—") + ' · ' + esc(x.status || "—") + '</div>' +
        '<div class="ap-bars">' + bars + '</div>' +
        '<div class="ap-item-foot">' + (x.requirements || []).map(function (r) { return '<span class="ap-chip">' + esc(r) + '</span>'; }).join("") + '</div>' +
        '</button>';
    }).join("");
    var agg = state.aggregate;
    var aggHtml = "";
    if (agg) {
      var em = agg.right ? agg.right.emergent : agg.emergent;
      var clusters = agg.structure && agg.structure.clusters ? agg.structure.clusters.length : agg.clusters;
      var left = agg.left && agg.left.coordinates ? agg.left.coordinates.covered + "/" + agg.left.coordinates.total : agg.leftCovered;
      var reach = agg.right ? agg.right.reachable : agg.rightReachable;
      var betti = agg.structure && agg.structure.simplicial ? agg.structure.simplicial.betti.join(" / ") : (agg.betti || []).join(" / ");
      var gs = agg.structure && agg.structure.sheaf ? (agg.structure.sheaf.globalSection ? "есть" : "нет") : (agg.globalSection == null ? "—" : (agg.globalSection ? "есть" : "нет"));
      aggHtml = '<div class="ap-card"><div class="ap-eyebrow">АГРЕГАТ · u3ve.basis.aggregate/1.0</div>' +
        '<div class="ap-metric"><b>' + fmt(em) + '</b><span>эмерджентных теорий</span></div>' +
        '<div class="ap-kv"><span>кластеров</span><b>' + fmt(clusters) + '</b></div>' +
        '<div class="ap-kv"><span>левых координат</span><b>' + fmt(left) + '</b></div>' +
        '<div class="ap-kv"><span>правых теорий</span><b>' + fmt(reach) + '</b></div>' +
        '<div class="ap-kv"><span>Бетти B0/B1/B2</span><b>' + fmt(betti) + '</b></div>' +
        '<div class="ap-kv"><span>глобальное сечение</span><b>' + gs + '</b></div>' +
        '<p class="ap-note">' + esc(agg.digest || "") + '</p></div>';
    }
    host.innerHTML = '<div class="ap-head-card"><div class="ap-eyebrow">ПРИНЯТЫЙ ПОРТФЕЛЬ</div><h2>' + esc(p.title || p.id || "Портфель") + '</h2>' +
      '<div class="ap-kv"><span>id</span><b>' + esc(p.id || "—") + '</b></div>' +
      '<div class="ap-kv"><span>ревизия</span><b>' + esc(p.revision || "—") + '</b></div>' +
      '<div class="ap-kv"><span>элементов</span><b>' + s.items + '</b></div>' +
      '<div class="ap-kv"><span>блоков / слоёв</span><b>' + s.blocks + ' / ' + s.layers + '</b></div>' +
      '<div class="ap-kv"><span>дайджест</span><b class="ap-mono">' + esc(p.digest || "—") + '</b></div>' +
      (provenance ? '<div class="ap-kv"><span>происхождение</span><b>' + esc(provenance.id || "—") + ' · r' + esc(provenance.revision || "—") + '</b></div>' : '') +
      '<div class="ap-chips">' + mrRows + '</div></div>' +
      eprpPanel() +
      twinPanel() +
      positionsPanel() +
      aggHtml +
      '<div class="ap-list">' + items + '</div>' +
      '<div class="ap-actions"><button class="ap-btn ap-btn-accent" data-portfolio-basis type="button">Открыть в корзине</button><button class="ap-btn" data-portfolio-upload type="button">Заменить файлом</button><button class="ap-btn ap-btn-muted" data-portfolio-clear type="button">Очистить</button></div>';
  };

  P.init = function (host) {
    state.host = host || null;
    P.load();
    var file = $("#portfolio-file");
    if (file) file.addEventListener("change", function () {
      var f = file.files && file.files[0];
      if (f) P.readFile(f, function (r) { if (!r.ok) { state.error = r.message || r.code; P.render(); } });
      file.value = "";
    });
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-portfolio-open]")) { e.preventDefault(); P.open(); return; }
      if (e.target.closest("[data-portfolio-close]")) { e.preventDefault(); P.close(); return; }
      var item = e.target.closest("[data-portfolio-item]");
      if (item) { e.preventDefault(); P.show(item.getAttribute("data-portfolio-item")); return; }
      if (e.target.closest("[data-portfolio-upload]")) { e.preventDefault(); var f = $("#portfolio-file"); if (f) f.click(); return; }
      if (e.target.closest("[data-portfolio-basis]")) { e.preventDefault(); P.openBasis(); return; }
      if (e.target.closest("[data-portfolio-clear]")) { e.preventDefault(); P.clear(); return; }
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.open) P.close(); });
    var q = new URLSearchParams(global.location.search || "");
    var h = new URLSearchParams((global.location.hash || "").replace(/^#/, ""));
    if (q.get("portfolio") === "1" || h.get("portfolio") === "1" || q.get("eprp") === "1" || h.get("eprp") === "1" || q.get("twin") === "1" || h.get("twin") === "1") P.open();
    var id = q.get("portfolioNode") || h.get("portfolioNode");
    if (id) P.show(id);
    P.apply();
  };

  U.AtlasPortfolio = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);

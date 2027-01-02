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
  var state = { portfolio: null, aggregate: null, open: false, host: null, error: "" };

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
      try { cb(P.accept(JSON.parse(String(r.result || "")), { open: true })); }
      catch (e) { cb({ ok: false, code: "E-SCHEMA", message: "Файл не JSON" }); }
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
    state.portfolio = null; state.aggregate = null; state.error = "";
    storeDel(KEY); storeDel(AGG); P.render(); P.apply();
  };

  P.render = function () {
    var host = $("#portfolio-content"); if (!host) return;
    var p = state.portfolio;
    if (!p) {
      host.innerHTML = '<div class="ap-empty"><b>Портфель ещё не принят.</b><p>Экспортируйте <code>atlas.portfolio/1.0</code> из «ДаБазиса» или загрузите файл. Атлас не меняет канонические узлы: он только показывает портфель и агрегат.</p><button class="ap-btn ap-btn-accent" data-portfolio-upload type="button">Загрузить портфель</button></div>';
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
    if (q.get("portfolio") === "1" || h.get("portfolio") === "1") P.open();
    var id = q.get("portfolioNode") || h.get("portfolioNode");
    if (id) P.show(id);
    P.apply();
  };

  U.AtlasPortfolio = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);

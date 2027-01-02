/* Atlas interactive tree host.
   The tree is the primary surface. A node owns a model class and a default
   model; the "Мат. модели" action opens U3VE with the node identity preserved. */
(function (global) {
  "use strict";
  var U = global.U3VE || {};
  var D = U.AtlasData;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function T(k, v) { return U.T ? U.T(k, v) : k; }
  function fmt(v, dec) {
    if (typeof v === "string") return v;
    if (!isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a && (a < 0.001 || a >= 100000)) return v.toExponential(2);
    return v.toFixed(dec == null ? 2 : dec);
  }
  function toast(msg) {
    var t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 3200);
  }

  var state = {
    selected: D.defaultNode,
    expanded: { eh3: true, portfolio: true, rotterdam: true, amsterdam: false, rnd: false },
    search: "",
    dataset: null,
    canonical: null,
    datasetNode: null,
    dataStatus: "idle",
    dataError: "",
    standNode: null,
    frameReady: false,
    pendingModel: null,
    autoOpen: false
  };

  function childrenOf(node) { return node.children || []; }
  function isModelNode(node) { return node.type === "node" || node.type === "asset"; }
  function modelNode(node) { return (D.modelNodes.filter(function (m) { return m.id === node.modelNode; })[0]) || { label: node.modelNode || "model", accent: "#5ef2ff" }; }
  function nodeMatches(node, q) {
    if (!q) return true;
    return (node.label + " " + (node.modelNode || "") + " " + (node.subtitle || "") + " " + (node.tags || []).join(" ")).toLowerCase().indexOf(q) >= 0;
  }
  function subtreeMatches(node, q) {
    if (nodeMatches(node, q)) return true;
    return childrenOf(node).some(function (c) { return subtreeMatches(c, q); });
  }

  function renderTree() {
    var host = $("#tree"); if (!host) return;
    var q = state.search.trim().toLowerCase();
    var html = "";
    function walk(node, depth) {
      if (q && !subtreeMatches(node, q)) return "";
      var kids = childrenOf(node), hasKids = kids.length > 0;
      var expanded = q ? true : !!state.expanded[node.id];
      var isNode = isModelNode(node);
      var active = node.id === state.selected;
      var mn = isNode ? modelNode(node) : null;
      var cls = "tree-row" + (isNode ? " node" : " branch") + (active ? " active" : "") + (hasKids ? " has-kids" : "");
      var inner = '<span class="tree-caret">' + (hasKids ? (expanded ? "−" : "+") : "") + "</span>" +
        '<span class="tree-glyph" style="--accent:' + esc(mn ? mn.accent : "#5ef2ff") + '">' + (isNode ? "◆" : "▸") + "</span>" +
        '<span class="tree-label">' + esc(node.label) + (q ? "" : "") + "</span>" +
        (isNode ? '<em class="tree-class">' + esc(mn.label) + "</em>" : '<em class="tree-count">' + kids.length + "</em>");
      var attrs = ' role="treeitem" tabindex="' + (active ? "0" : "-1") + '" aria-selected="' + active + '"';
      if (hasKids && !isNode) attrs += ' data-toggle="' + esc(node.id) + '" aria-expanded="' + expanded + '"';
      else if (hasKids && isNode) attrs += ' data-select="' + esc(node.id) + '" data-toggle="' + esc(node.id) + '" aria-expanded="' + expanded + '"';
      else attrs += ' data-select="' + esc(node.id) + '"';
      var out = '<div class="tree-node" data-id="' + esc(node.id) + '">' +
        '<button class="' + cls + '"' + attrs + '>' + inner + "</button>";
      if (hasKids && expanded) {
        out += '<div class="tree-children" role="group">' + kids.map(function (c) { return walk(c, depth + 1); }).join("") + "</div>";
      }
      return out + "</div>";
    }
    html = walk(D.tree, 0);
    host.innerHTML = html || '<div class="tree-empty">' + esc(T("atlas.nothingFound")) + "</div>";
    var count = $("#tree-count"); if (count) count.textContent = T("atlas.nodes", { n: D.nodes.length });
    if (U.AtlasPortfolio && U.AtlasPortfolio.apply) U.AtlasPortfolio.apply();
  }

  function renderTreeFoot() {
    var foot = $("#tree-foot"); if (!foot) return;
    foot.textContent = T("atlas.treeFoot");
  }

  function statusLabel(node) {
    if (state.dataset && state.datasetNode === node.id) {
      if (state.dataStatus === "loading") return { text: T("atlas.loading"), tone: "warm" };
      if (state.dataStatus === "error") return { text: T("atlas.error"), tone: "warm" };
      return { text: state.dataset.mode === "live" ? T("atlas.liveData") : T("atlas.demoData"), tone: state.dataset.mode === "live" ? "green" : "warm" };
    }
    return { text: node.status === "feed" ? T("atlas.feedReady") : node.status === "sandbox" ? T("atlas.sandbox") : T("atlas.demo"), tone: node.status === "feed" ? "cyan" : "dim" };
  }

  function sparkline(dataset) {
    var s = dataset && dataset.series && dataset.series[0];
    if (!s || !s.points || !s.points.length) return '<div class="data-empty">' + esc(T("atlas.noPoints")) + "</div>";
    var W = 620, H = 120, pad = { l: 8, r: 8, t: 8, b: 14 };
    var vals = s.points.map(function (p) { return p.v; }).filter(isFinite);
    if (!vals.length) return '<div class="data-empty">' + esc(T("atlas.noPoints")) + "</div>";
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var span = max - min || 1;
    var d = "";
    s.points.forEach(function (p, i) {
      var x = pad.l + i / Math.max(1, s.points.length - 1) * (W - pad.l - pad.r);
      var y = H - pad.b - (p.v - min) / span * (H - pad.t - pad.b);
      d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1) + " ";
    });
    return '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" class="spark" role="img" aria-label="data preview">' +
      '<defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ef2ff" stop-opacity=".26"/><stop offset="1" stop-color="#5ef2ff" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + "L" + (W - pad.r) + " " + (H - pad.b) + " L" + pad.l + " " + (H - pad.b) + ' Z" fill="url(#sparkFill)"/>' +
      '<path d="' + d + '" fill="none" stroke="#5ef2ff" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<text x="' + pad.l + '" y="' + (H - 2) + '" class="spark-label">' + esc(dataset.area + " · " + dataset.dataset + " · " + (s.unit || "")) + "</text>" +
      '<text x="' + (W - pad.r) + '" y="' + (pad.t + 8) + '" text-anchor="end" class="spark-label">' + fmt(max, 0) + " " + esc(s.unit || "") + "</text></svg>";
  }

  function dataPanel(node) {
    var binding = (node.dataBindings || [])[0];
    if (!binding) {
      return '<div class="data-card empty"><div class="data-head"><span>ENTSO-E DATA</span><span class="tag dim">' + esc(T("atlas.noFeedTag")) + '</span></div>' +
        '<p class="data-note">' + esc(T("atlas.noFeed")) + "</p></div>";
    }
    var ds = (U.ENTSOE && U.ENTSOE.DATASETS) || {};
    var options = binding.datasets.map(function (id) {
      var d = ds[id] || { label: id, unit: "" };
      return '<option value="' + esc(id) + '">' + esc(d.label) + " · " + esc(d.unit) + "</option>";
    }).join("");
    var configured = U.ENTSOE && U.ENTSOE.configured();
    var loaded = state.dataset && state.datasetNode === node.id;
    var dsMode = state.dataset && (state.dataset.mode || (state.dataset.provenance && state.dataset.provenance.mode) || (state.dataset.source && state.dataset.source.mode)) || "demo";
    var status = loaded ? (dsMode === "live" ? T("atlas.liveData") : dsMode === "snapshot" ? "SNAPSHOT" : T("atlas.demoData")) : (state.dataStatus === "loading" ? T("atlas.loading") : state.dataStatus === "error" ? T("atlas.error") : T("atlas.sandbox"));
    var statusCls = loaded ? (dsMode === "live" ? "green" : "warm") : state.dataStatus === "error" ? "warm" : "dim";
    var summary = loaded ? dataSummary() : null;
    return '<div class="data-card"><div class="data-head"><span>DATA SOURCE</span><span class="tag ' + statusCls + '">' + esc(status) + "</span></div>" +
      '<div class="data-body">' +
      '<div class="data-row"><span class="k">' + esc(T("atlas.provider")) + '</span><span class="v">' + esc(binding.provider) + " · " + esc(binding.area) + " · " + esc(binding.eic) + "</span></div>" +
      '<div class="data-row"><span class="k">' + esc(T("atlas.dataset")) + '</span><select id="dataset-select" aria-label="ENTSO-E dataset">' + options + "</select></div>" +
      '<div class="data-row"><span class="k">' + esc(T("atlas.note")) + '</span><span class="v">' + esc(binding.note || "") + "</span></div>" +
      '<div class="data-actions">' +
      '<button class="btn" data-load="demo">' + esc(T("atlas.demoSet")) + '</button>' +
      '<button class="btn" data-load="live"' + (configured ? "" : ' disabled title="' + esc(T("atlas.proxyHint")) + '"') + ">" + esc(T("atlas.loadEntsoe")) + '</button>' +
      '<label class="btn" data-upload-label>' + esc(T("atlas.upload")) + '<input type="file" id="data-upload" accept=".csv,.tsv,.json,.ndjson,.jsonl,text/csv,application/json" hidden></label>' +
      '<button class="btn primary" data-open-data' + (loaded ? "" : " disabled") + ">" + esc(T("atlas.openWithData")) + "</button>" +
      "</div>" +
      (state.dataError ? '<div class="data-error">' + esc(state.dataError) + "</div>" : "") +
      (summary ? '<div class="data-stats"><span><b>' + summary.points + "</b> " + esc(T("atlas.pointsLabel")) + "</span><span><b>" + fmt(summary.min, 0) + "–" + fmt(summary.max, 0) + "</b> " + esc(summary.unit) + "</span><span><b>" + summary.gaps + "</b> " + esc(T("atlas.gapsLabel")) + "</span><span>Q<b>" + summary.quality + "</b></span><span>UTC · " + esc(dsMode === "live" ? T("atlas.live") : dsMode === "snapshot" ? "snapshot" : T("atlas.demoWord")) + "</span></div>" : "") +
      '<div class="data-preview">' + (loaded ? sparkline(state.dataset) : '<div class="data-empty">' + esc(T("atlas.clickDemo")) + "</div>") + "</div>" +
      "</div></div>";
  }

  function renderDetail() {
    var host = $("#detail"); if (!host) return;
    var node = D.byId[state.selected];
    if (!node) { host.innerHTML = '<div class="detail-empty">' + esc(T("atlas.chooseNode")) + "</div>"; return; }
    var path = D.pathOf(node.id);
    var mn = modelNode(node);
    var st = statusLabel(node);
    var crumb = path.map(function (p) { return '<span>' + esc(p.label) + "</span>"; }).join('<i>/</i>');
    var metrics = (node.metrics || []).map(function (m) {
      return '<div class="metric"><span>' + esc(m.label) + "</span><b>" + fmt(m.value, 2) + "</b><em>" + esc(m.unit || "") + "</em></div>";
    }).join("");
    var tags = (node.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + "</span>"; }).join("");
    var hasModel = !!(node.defaultModelId || node.modelNode);
    host.innerHTML = '<div class="detail">' +
      '<div class="crumb">' + crumb + "</div>" +
      '<div class="detail-hero"><div><div class="eyebrow">' + esc(T("atlas.nodeDossier")) + " · " + esc(mn.label) + "</div>" +
      '<h1>' + esc(node.label) + "</h1>" +
      '<p class="lede">' + esc(node.subtitle || node.note || "") + "</p>" +
      '<div class="detail-tags"><span class="tag ' + st.tone + '">' + esc(st.text) + "</span>" +
      '<span class="tag cyan">' + esc(node.id) + "</span>" +
      '<span class="tag dim">modelNode · ' + esc(node.modelNode || "—") + "</span>" +
      (U.AtlasPortfolio && U.AtlasPortfolio.itemFor(node.id) ? '<span class="tag warm">portfolio · ' + esc(U.AtlasPortfolio.itemFor(node.id).maturity || "MR-0") + "</span>" : "") + tags + "</div></div>" +
      '<div class="hero-orbit" aria-hidden="true"><span></span><span></span><span></span><b>' + esc(node.code || mn.label) + "</b></div></div>" +
      '<div class="metric-grid">' + metrics + "</div>" +
      '<div class="detail-grid"><div class="detail-main">' +
      '<div class="action-card"><div><div class="action-eyebrow">U3VE MODEL STAND</div>' +
      '<h2>' + esc(node.defaultModelId ? T("atlas.executable") : T("atlas.noModelsBound")) + "</h2>" +
      '<p>' + esc(node.note || "") + "</p></div>" +
      '<button class="btn primary big" data-open' + (hasModel ? "" : " disabled") + ">" + esc(T("atlas.openModels")) + "</button></div>" +
      '<div class="ontology-card"><div class="ontology-title">' + esc(T("atlas.whyNode")) + "</div>" +
      '<div class="ontology-flow"><span class="flow-node">treeNode<b>' + esc(node.id) + "</b></span><i>→</i>" +
      '<span class="flow-node">modelNode<b>' + esc(node.modelNode || "—") + "</b></span><i>→</i>" +
      '<span class="flow-node">model<b>' + esc(node.defaultModelId || "—") + "</b></span><i>→</i>" +
      '<span class="flow-node">scenario<b>live</b></span></div>' +
      '<p>' + esc(T("atlas.whyText")) + "</p></div>" +
      "</div><div class=\"detail-side\">" + dataPanel(node) + "</div></div></div>";
    var sel = $("#dataset-select");
    if (sel && loadedDatasetFor(node)) sel.value = loadedDatasetFor(node).dataset || sel.value;
    var up = $("#data-upload");
    if (up) up.onchange = function () {
      var file = up.files && up.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var ds = U.DataCore.fromAny(String(reader.result), { title: file.name, source: { kind: "upload", provider: "Local file", mode: "snapshot" } });
          ds.mode = "snapshot";
          state.dataset = ds; state.canonical = ds; state.datasetNode = node.id; state.dataStatus = "ready"; state.dataError = "";
          renderDetail(); toast(T("atlas.dataLoaded"));
        } catch (err) { state.dataStatus = "error"; state.dataError = err.message; renderDetail(); toast(T("atlas.entsoeError")); }
      };
      reader.readAsText(file);
    };
  }

  function loadedDatasetFor(node) {
    return state.dataset && state.datasetNode === node.id ? state.dataset : null;
  }

  function showExternal(item) {
    var host = $("#detail"); if (!host || !item) return;
    state.selected = item.nodeId;
    var scores = item.scores || {};
    var axes = ["similarity", "applicability", "importance", "consequences", "urgency", "frequency", "confidence", "dataCompleteness"];
    var bars = axes.map(function (a) {
      var v = scores[a];
      return '<div class="ap-kv"><span>' + esc(a) + '</span><b>' + (v == null ? "—" : v + "/5") + '</b></div>';
    }).join("");
    var reqs = (item.requirements || []).map(function (r) { return '<span class="tag cyan">' + esc(r) + '</span>'; }).join(" ");
    host.innerHTML = '<div class="detail">' +
      '<div class="crumb"><span>Принятый портфель</span><i>/</i><span>' + esc(item.block || "—") + '</span><i>/</i><span>' + esc(item.layer || "—") + '</span></div>' +
      '<div class="detail-hero"><div><div class="eyebrow">PORTFOLIO NODE · ' + esc(item.status || "—") + '</div>' +
      '<h1>' + esc(item.title || item.nodeId) + '</h1>' +
      '<p class="lede">' + esc(item.statement || "Узел принят из портфеля ДаБазиса. Он не входит в локальное дерево Атласа, но сохраняет каноническую ссылку.") + '</p>' +
      '<div class="detail-tags"><span class="tag warm">' + esc(item.maturity || "MR-0") + '</span><span class="tag cyan">' + esc(item.nodeId) + '</span>' + reqs + '</div></div>' +
      '<div class="hero-orbit" aria-hidden="true"><span></span><span></span><span></span><b>' + esc((item.nodeId || "?").slice(0, 5)) + '</b></div></div>' +
      '<div class="detail-grid"><div class="detail-main"><div class="action-card"><div><div class="action-eyebrow">ДАБАЗИС · АГРЕГАТ</div>' +
      '<h2>Портфель принят</h2><p>Узел можно открыть в корзине, где он станет экземпляром предприятия. Канонический узел Атласа не изменяется.</p></div>' +
      '<button class="btn primary big" type="button" data-portfolio-basis>Открыть в корзине</button></div>' +
      '<div class="ontology-card"><div class="ontology-title">Почему узел внешний</div><div class="ontology-flow"><span class="flow-node">portfolio<b>' + esc(item.nodeId) + '</b></span><i>→</i><span class="flow-node">instance<b>in-basket</b></span><i>→</i><span class="flow-node">basis<b>aggregate</b></span></div><p>Локальное дерево Атласа содержит 47 узлов. Портфель может ссылаться на любой из 2 274 узлов каталога ДаБазиса, поэтому отсутствие узла в дереве — не ошибка.</p></div>' +
      '</div><div class="detail-side"><div class="data-card"><div class="data-head"><span class="panel-eyebrow">ВЕКТОР ОЦЕНОК</span></div><div class="data-body">' + bars + '</div></div></div></div></div>';
    try { history.replaceState(null, "", "#portfolioNode=" + encodeURIComponent(item.nodeId)); } catch (e) {}
  }

  function selectNode(id, opts) {
    if (!D.byId[id] || !isModelNode(D.byId[id])) return;
    state.selected = id;
    var cur = D.byId[id];
    while (cur) { state.expanded[cur.id] = true; cur = D.parents[cur.id]; }
    renderTree(); renderDetail();
    if (!opts || !opts.silent) {
      try { history.replaceState(null, "", "#node=" + encodeURIComponent(id)); } catch (e) {}
    }
  }

  function toggleNode(id) {
    state.expanded[id] = !state.expanded[id];
    renderTree();
  }

  function standUrl(node) {
    var q = new URLSearchParams({
      embed: "1", treeNode: node.id, node: node.modelNode || "energy",
      model: node.defaultModelId || "", context: node.label, locale: U.I18N ? U.I18N.lang() : "en", v: "84"
    });
    return "u3ve-standalone.html?" + q.toString();
  }

  function openStand(node) {
    var overlay = $("#stand-overlay"), frame = $("#stand-frame");
    if (!overlay || !frame) return;
    state.standNode = node;
    state.frameReady = false;
    state.pendingModel = null;
    $("#stand-context").textContent = node.label + " · " + node.id;
    $("#stand-live").textContent = T("atlas.connecting");
    frame.onload = function () {
      sendPresentation(node);
      if (!state.pendingModel) return;
      setTimeout(function () {
        if (state.pendingModel) { send("u3ve:loadModel", { model: state.pendingModel, presentation: node.presentation || null }); state.pendingModel = null; }
      }, 60);
    };
    frame.src = standUrl(node);
    overlay.classList.add("open");
    document.body.classList.add("stand-open");
  }

  function closeStand() {
    var overlay = $("#stand-overlay"), frame = $("#stand-frame");
    if (!overlay) return;
    if (frame && frame.contentWindow) {
      try { frame.contentWindow.postMessage({ type: "u3ve:pause", payload: {} }, location.origin); } catch (e) {}
    }
    overlay.classList.remove("open");
    document.body.classList.remove("stand-open");
    setTimeout(function () { if (frame && !overlay.classList.contains("open")) frame.src = "about:blank"; }, 320);
  }

  function send(type, payload) {
    var frame = $("#stand-frame");
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ type: type, payload: payload || {} }, location.origin);
  }
  function sendPresentation(node) {
    if (!node) return;
    send("u3ve:setPresentation", {
      treeNode: node.id,
      presentation: node.presentation || null,
      modelIds: node.modelIds || null
    });
  }

  function updateLive(p) {
    var el = $("#stand-live"); if (!el) return;
    if (!p) { el.textContent = T("atlas.waiting"); return; }
    var inds = (p.indicators || []).slice(0, 3).map(function (i) { return i.label + " " + fmt(i.value, i.dec != null ? i.dec : 2) + (i.unit ? " " + i.unit : ""); });
    el.textContent = [p.context || p.treeNode || "", p.model || "", "t=" + fmt(p.cursor, 1), inds.join(" · ")].filter(Boolean).join("  ·  ");
  }

  function dataSummary() {
    var ds = state.canonical || state.dataset;
    if (!ds) return null;
    var q = ds.quality || (U.DataCore ? U.DataCore.quality(ds) : null);
    var vals = [];
    (ds.series || []).forEach(function (s) { (s.points || []).forEach(function (p) { if (isFinite(p.v)) vals.push(p.v); }); });
    return {
      points: q ? q.points : vals.length,
      gaps: q ? q.gaps : 0,
      quality: q ? q.score : null,
      unit: q && q.units ? q.units.join(" / ") : "",
      min: vals.length ? Math.min.apply(null, vals) : NaN,
      max: vals.length ? Math.max.apply(null, vals) : NaN
    };
  }
  function loadDataset(node, mode) {
    var binding = (node.dataBindings || [])[0];
    if (!binding || !U.ENTSOE) return;
    var sel = $("#dataset-select");
    var dataset = sel ? sel.value : binding.datasets[0];
    state.dataStatus = "loading"; state.dataError = ""; renderDetail();
    var p;
    if (mode === "live") {
      if (!U.ENTSOE.configured()) { state.dataStatus = "error"; state.dataError = T("atlas.proxyMissing"); renderDetail(); return; }
      p = U.ENTSOE.fetch({ area: binding.area, dataset: dataset });
    } else {
      p = Promise.resolve(U.ENTSOE.demo({ area: binding.area, dataset: dataset }));
    }
    p.then(function (d) {
      state.dataset = d;
      state.canonical = (U.DataCore && U.ENTSOE && U.ENTSOE.toDataset) ? U.ENTSOE.toDataset(d) : d;
      state.datasetNode = node.id; state.dataStatus = "ready";
      renderDetail(); toast(d.mode === "live" ? T("atlas.dataLoaded") : T("atlas.demoLoaded"));
      if (state.autoOpen) { state.autoOpen = false; openWithData(node); }
    }).catch(function (err) {
      state.dataStatus = "error"; state.dataError = err && err.message ? err.message : String(err);
      state.dataset = null; state.datasetNode = null; renderDetail(); toast(T("atlas.entsoeError"));
    });
  }

  function openWithData(node) {
    if (!state.dataset || state.datasetNode !== node.id) return;
    var model;
    if (state.canonical && U.DataCore) model = U.DataCore.toModel(state.canonical, { title: node.label + " · " + (state.canonical.title || "data") });
    else if (U.ENTSOE) model = U.ENTSOE.toModel(state.dataset, { context: node.label });
    else return;
    if (!$("#stand-overlay").classList.contains("open")) {
      openStand(node);
      state.pendingModel = model;
      // The ready message is the fast path; this timer is a safety net for
      // browsers that throttle the first iframe load.
      setTimeout(function () {
        if (state.pendingModel) { send("u3ve:loadModel", { model: state.pendingModel, presentation: state.standNode && state.standNode.presentation || null }); state.pendingModel = null; }
      }, 1400);
    } else if (state.frameReady) {
      send("u3ve:loadModel", { model: model, presentation: node.presentation || null });
      toast(T("atlas.dataSent"));
    } else {
      state.pendingModel = model;
      toast(T("atlas.standLoading"));
    }
  }

  function bind() {
    document.addEventListener("click", function (e) {
      var caret = e.target.closest(".tree-caret");
      if (caret) {
        var crow = caret.closest("[data-toggle]");
        if (crow) { toggleNode(crow.getAttribute("data-toggle")); return; }
      }
      var t = e.target.closest("[data-toggle]");
      if (t && !e.target.closest("[data-select]")) { toggleNode(t.getAttribute("data-toggle")); return; }
      var s = e.target.closest("[data-select]");
      if (s) { selectNode(s.getAttribute("data-select")); return; }
      if (e.target.closest("[data-open]")) { openStand(D.byId[state.selected]); return; }
      if (e.target.closest("[data-close-stand]")) { closeStand(); return; }
      if (e.target.closest("[data-load]")) { loadDataset(D.byId[state.selected], e.target.closest("[data-load]").getAttribute("data-load")); return; }
      if (e.target.closest("[data-open-data]")) { openWithData(D.byId[state.selected]); return; }
      if (e.target.closest("[data-expand-all]")) {
        (function walk(n) { state.expanded[n.id] = true; childrenOf(n).forEach(walk); })(D.tree); renderTree(); return;
      }
      if (e.target.closest("[data-collapse-all]")) {
        state.expanded = { eh3: true }; renderTree(); return;
      }
    });
    var search = $("#tree-search");
    if (search) search.addEventListener("input", function () { state.search = search.value; renderTree(); });
    window.addEventListener("message", function (e) {
      var frame = $("#stand-frame");
      if (e.origin !== location.origin) return;
      if (!frame || !e.source || e.source !== frame.contentWindow) return;
      var d = e.data || {}; if (!d.type) return;
      if (d.type === "u3ve:ready") {
        state.frameReady = true;
        var live = $("#stand-live"); if (live) live.textContent = T("atlas.readyConnected");
        if (state.pendingModel) { toast(T("atlas.standReadySending")); send("u3ve:loadModel", { model: state.pendingModel }); state.pendingModel = null; }
      } else if (d.type === "u3ve:ack") {
        var liveAck = $("#stand-live");
        if (liveAck) liveAck.textContent = T("atlas.modelLoaded") + " · " + (d.payload && d.payload.title ? d.payload.title : "data");
        toast(T("atlas.modelLoadedToast", { title: d.payload && d.payload.title ? d.payload.title : "data" }));
      } else if (d.type === "u3ve:error") {
        toast(T("atlas.rejected", { message: d.payload && d.payload.message ? d.payload.message : T("demo.unknown") }));
      } else if (d.type === "u3ve:state") updateLive(d.payload);
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("#stand-overlay").classList.contains("open")) closeStand(); });
  }

  function init() {
    if (U.I18N && U.I18N.add) {
      U.I18N.add("en", { "atlas.upload": "Upload data", "atlas.quality": "Quality", "atlas.uploadHint": "CSV, JSON, NDJSON; first time column is detected automatically." });
      U.I18N.add("ru", { "atlas.upload": "Загрузить данные", "atlas.quality": "Качество", "atlas.uploadHint": "CSV, JSON, NDJSON; временная колонка определяется автоматически." });
    }
    if (U.I18N) U.I18N.init({ select: "#locale-select", onChange: function () { renderTreeFoot(); renderTree(); renderDetail(); } });
    renderTreeFoot(); renderTree(); bind();
    var hp = new URLSearchParams(location.hash.replace(/^#/, ""));
    var q = new URLSearchParams(location.search);
    if (q.get("proxy")) {
      global.U3VE_CONFIG = global.U3VE_CONFIG || {};
      global.U3VE_CONFIG.entsoeProxy = q.get("proxy");
    }
    var id = hp.get("node") || q.get("node") || D.defaultNode;
    selectNode(D.byId[id] ? id : D.defaultNode, { silent: true });
    if (U.AtlasPortfolio && U.AtlasPortfolio.init) U.AtlasPortfolio.init({
      selectNode: function (nodeId) { selectNode(nodeId); },
      showExternal: showExternal,
      hasNode: function (nodeId) { return !!D.byId[nodeId] && isModelNode(D.byId[nodeId]); }
    });
    if (q.get("demo") === "1") {
      var node = D.byId[id];
      var sel = $("#dataset-select");
      if (node && (node.dataBindings || []).length && sel) {
        if (q.get("dataset")) sel.value = q.get("dataset");
        state.autoOpen = q.get("openData") === "1";
        loadDataset(node, "demo");
      }
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  U.Atlas = { state: state, selectNode: selectNode, showExternal: showExternal, openStand: openStand, closeStand: closeStand };
})(window);

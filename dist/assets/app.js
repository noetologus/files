/* U3VE application controller: state, catalog, live stand, tabs, experiments. */
(function (global) {
  "use strict";
  var U = global.U3VE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function T(key, vars, fallback) {
    if (typeof vars === "string" && fallback == null) { fallback = vars; vars = null; }
    var v = U.T ? U.T(key, vars) : key;
    return v === key && fallback != null ? fallback : v;
  }
  var LS_CUSTOM = "u3ve.custom.v2", LS_EXP = "u3ve.experiments.v2", LS_CATALOG = "u3ve.catalog.v4";

  function loadJSON(key, fb) { try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  function loadCatalogState() {
    var c = loadJSON(LS_CATALOG, {}) || {};
    return {
      query: typeof c.query === "string" ? c.query : "",
      filter: c.filter || "all",
      openNodes: c.openNodes || {},
      openFamilies: c.openFamilies || {},
      favorites: Array.isArray(c.favorites) ? c.favorites : [],
      recents: Array.isArray(c.recents) ? c.recents : [],
      formulaOpen: null
    };
  }
  function saveCatalogState() {
    var c = State.catalog;
    saveJSON(LS_CATALOG, {
      query: c.query, filter: c.filter, openNodes: c.openNodes,
      openFamilies: c.openFamilies, favorites: c.favorites, recents: c.recents
    });
  }

  var State = {
    modelId: null, nodeId: "energy", params: {}, analysis: null, result: null, validation: null,
    autoRotate: !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches), mode: "solid", tab: "analysis", advancedOpen: false,
    experiments: loadJSON(LS_EXP, []), compareA: null, compareB: null,
    scene3d: null, viewEls: [], timer: null, lastMs: 0, embed: false,
    context: "", treeNode: "", atlasNodeId: "", dataStatus: null, origin: "", bundle: null, bundleError: "",
    dataset: null, binding: null, stream: null, dataWindow: null, axisDomain: null,
    locale: "en", ui: { simCollapsed: false, controlsCollapsed: false, indicatorsCollapsed: false, planCollapsed: false, paramsFirst: false },
    catalog: loadCatalogState(),
    sim: { playing: false, cursor: 0, speed: 1, loop: true, active: {}, sweep: null, dir: 1, phase: 0, motion: {}, surfaceParam: null, compareBaseline: true, basis: null, grid: { nx: 33, ny: 11, chart: 121 } },
    simTimer: null, presentation: null, presentationOverride: null,
    holoStyle: { gridDensity: 72, gridOpacity: 0.22, surfaceOpacity: 0.82 }
  };

  function loadCustom() {
    var arr = loadJSON(LS_CUSTOM, []);
    arr.forEach(function (m) {
      if (!m || !m.id || U.Catalog.byId[m.id]) return;
      if (m.provenance && m.provenance.provider === "ENTSO-E") return;
      m = U.Catalog.normalize ? U.Catalog.normalize(m) : m;
      m.custom = true; m._compiled = null;
      U.Catalog.register(m);
    });
    try {
      var specRaw = localStorage.getItem("u3ve.handoff.spec");
      if (specRaw && U.Handoff && U.BrowserClock) {
        var spec = U.Handoff.read(specRaw, U.BrowserClock.now());
        if (spec.ok && spec.payload && spec.payload.id && !U.Catalog.byId[spec.payload.id]) {
          var adopted = U.Catalog.normalize ? U.Catalog.normalize(spec.payload) : spec.payload;
          adopted.custom = true; adopted.transient = true; adopted._compiled = null;
          adopted.provenance = Object.assign({}, adopted.provenance, { sourcePage: "mathesis", handoffId: spec.envelope.envelopeId });
          U.Catalog.register(adopted);
          localStorage.removeItem("u3ve.handoff.spec");
          var badge = document.getElementById("ix-adopt");
          if (badge) { badge.hidden = false; badge.textContent = "from Mathesis · " + adopted.id; }
        } else if (!spec.ok) {
          localStorage.removeItem("u3ve.handoff.spec");
          if (U.HandoffPanel) U.HandoffPanel.log(spec.code, { channel: "localStorage" });
        }
      }
    } catch (e) { if (U.HandoffPanel) U.HandoffPanel.log("H-10", { channel: "localStorage" }); }
    var pending = loadJSON("u3ve.synth.pending", null);
    if (pending && pending.id && pending.synth && !U.Catalog.byId[pending.id]) {
      pending = U.Catalog.normalize ? U.Catalog.normalize(pending) : pending;
      pending.custom = true; pending.transient = true; pending._compiled = null;
      U.Catalog.register(pending);
      try { localStorage.removeItem("u3ve.synth.pending"); } catch (e) {}
    }
  }
  function persistCustom() {
    var arr = U.Catalog.models.filter(function (m) { return m.custom && !m.transient; }).map(function (m) {
      var c = {}; Object.keys(m).forEach(function (k) { if (k !== "_compiled") c[k] = m[k]; }); return c;
    });
    saveJSON(LS_CUSTOM, arr);
  }
  function addModel(model, opts) {
    model = U.Catalog.normalize ? U.Catalog.normalize(model) : model;
    model.custom = true; model.transient = !!(opts && opts.persist === false);
    model.version = model.version || "1.0"; model._compiled = null;
    U.Catalog.register(model);
    if (!model.transient) persistCustom();
    renderCatalog(); updateStatus();
    return model;
  }

  function nodeModels(id) { return U.Nodes ? U.Nodes.modelsFor(id) : U.Catalog.models; }
  function applyDefaultMotion() {
    var a = State.analysis;
    var src = (a && a.defaultMotion) || {};
    var motion = {};
    (a ? a.parameters : []).forEach(function (p) { if (p.editable) motion[p.id] = !!src[p.id]; });
    State.sim.motion = motion;
    State.sim.surfaceParam = a ? a.surfaceParam : null;
  }
  function applyTheme(theme) {
    if (!theme) return;
    if (theme.theme && U.Theme && U.Theme.valid(theme.theme)) {
      U.Theme.apply(theme.theme, { persist: false });
      return;
    }
    var map = {
      bg: "--bg", bg2: "--bg2", panel: "--panel", panel2: "--panel2",
      line: "--line", line2: "--line2", ink: "--ink", muted: "--muted", dim: "--dim",
      cyan: "--cyan", accent: "--cyan", amber: "--amber", accent2: "--amber",
      green: "--green", pink: "--pink", violet: "--violet",
      serif: "--serif", sans: "--sans", mono: "--mono"
    };
    Object.keys(theme).forEach(function (k) {
      var v = theme[k]; if (v == null || v === "") return;
      var name = k.indexOf("--") === 0 ? k : (map[k] || ("--" + k));
      document.documentElement.style.setProperty(name, String(v));
    });
  }
  function applyBrand(brand) {
    if (!brand) return;
    if (brand.title) {
      var wm = $(".wordmark");
      if (wm) wm.innerHTML = esc(brand.title) + (brand.version ? ' <span>' + esc(brand.version) + "</span>" : "");
    }
    if (brand.tagline) { var tag = $(".tagline"); if (tag) tag.textContent = brand.tagline; }
    if (brand.documentTitle) document.title = brand.documentTitle;
    if (brand.accent || brand.accent2) applyTheme({ cyan: brand.accent, amber: brand.accent2 });
  }
  function localizeData() {
    if (!U.I18N || !U.I18N.data) return;
    function put(obj, key) {
      if (!obj || typeof obj[key] !== "string") return;
      if (!obj.__i18nSrc) obj.__i18nSrc = {};
      if (!(key in obj.__i18nSrc)) obj.__i18nSrc[key] = obj[key];
      obj[key] = U.I18N.data(obj.__i18nSrc[key]);
    }
    function presentation(p) {
      if (!p) return;
      ["title", "caption", "analysis", "context"].forEach(function (k) { put(p, k); });
      Object.keys(p.axes || {}).forEach(function (k) { put(p.axes[k], "label"); });
    }
    if (U.Nodes) U.Nodes.list.forEach(function (n) {
      ["title", "short", "subtitle", "description"].forEach(function (k) { put(n, k); });
      presentation(n.presentation);
    });
    if (U.Catalog) U.Catalog.models.forEach(function (m) {
      ["title", "description"].forEach(function (k) { put(m, k); });
      Object.keys(m.params || {}).forEach(function (k) { put(m.params[k], "label"); put(m.params[k], "group"); });
      if (m.sim && m.sim.series) m.sim.series.forEach(function (x) { put(x, "label"); });
      if (m.fixtures) m.fixtures.forEach(function (x) { put(x, "label"); });
      presentation(m.presentation);
    });
  }
  function setLocale(locale, opts) {
    opts = opts || {};
    var next = U.I18N ? U.I18N.setLang(locale, { persist: opts.persist !== false, url: opts.url !== false }) : "en";
    State.locale = next;
    if (U.I18N) { U.I18N.apply(document); U.I18N.syncLinks(); }
    var sel = $("#locale-select"); if (sel) sel.value = next;
    localizeData();
    if (State.analysis && U.Catalog && U.Catalog.byId[State.modelId]) {
      State.analysis = U.Analysis.analyze(U.Catalog.byId[State.modelId]);
      State.analysis.parameters.forEach(function (p) { if (State.params[p.id] === undefined) State.params[p.id] = p.value; });
    }
    if (State.analysis && U.Catalog && U.Catalog.byId[State.modelId]) {
      renderNodes(); renderHeader(); renderControls(); renderSimPanel(); renderBasisPanel(); renderTab(); updateStatus(); compute();
    }
    if (document.body.classList.contains("stage-focus")) toggleFocus(true);
    if (opts.post !== false) postToHost("u3ve:state", statePayload());
  }
  function toggleFocus(force) {
    var on = force == null ? !document.body.classList.contains("stage-focus") : !!force;
    document.body.classList.toggle("stage-focus", on);
    var btn = $("#btn-focus");
    if (btn) {
      btn.classList.toggle("active", on);
      btn.textContent = on ? "✕" : "⛶";
      btn.setAttribute("aria-label", on ? T("stage.exitFocus") : T("stage.focus"));
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    setTimeout(function () {
      if (State.holo3d) State.holo3d.resize();
      if (State.scene3d) State.scene3d.resize();
    }, 90);
  }
  function applyCardState() {
    var map = { sim: ".sim-card", controls: ".controls-card", indicators: ".indicators-card", plan: ".plan-card" };
    Object.keys(map).forEach(function (k) {
      var card = $(map[k]); if (!card) return;
      var collapsed = !!State.ui[k + "Collapsed"];
      card.classList.toggle("collapsed", collapsed);
      var b = card.querySelector('[data-card-toggle="' + k + '"]');
      if (b) {
        b.textContent = collapsed ? "+" : "−";
        b.setAttribute("aria-expanded", collapsed ? "false" : "true");
        b.setAttribute("aria-label", collapsed ? T("sim.expand") : T("sim.collapse"));
      }
    });
    var insp = $(".inspector");
    if (insp) insp.classList.toggle("params-first", !!State.ui.paramsFirst);
    var pf = $("#btn-params-first");
    if (pf) { pf.classList.toggle("active", !!State.ui.paramsFirst); pf.setAttribute("aria-pressed", State.ui.paramsFirst ? "true" : "false"); }
  }

  function applyFeatures(features) {
    var f = features || {}, body = document.body;
    var classes = {
      catalog: "hide-catalog", simulation: "hide-simulation", experiments: "hide-experiments",
      import: "hide-import", header: "hide-header", footer: "hide-footer", nodebar: "hide-nodebar",
      tabs: "hide-tabs", actions: "hide-actions", stageControls: "hide-stage-controls",
      indicators: "hide-indicators", plan: "hide-plan", catalogSearch: "hide-catalog-search"
    };
    Object.keys(classes).forEach(function (key) {
      if (f[key] === false) body.classList.add(classes[key]);
      else if (f[key] === true) body.classList.remove(classes[key]);
    });
    var allowed = Array.isArray(f.tabs) ? f.tabs.slice() : null;
    $$("#tabs [data-tab]").forEach(function (b) {
      var id = b.getAttribute("data-tab");
      b.style.display = (!allowed || allowed.indexOf(id) >= 0) ? "" : "none";
    });
    var target = f.defaultTab || State.tab;
    if (allowed && allowed.indexOf(target) < 0) target = allowed[0] || "analysis";
    if (target && target !== State.tab) { State.tab = target; renderTab(); }
    if (f.startPlaying === true && !State.sim.playing) startSim();
    if (f.startPlaying === false && State.sim.playing) { stopSim(); syncSimControls(); }
  }
  function applyStart(start) {
    if (!start) return;
    var nodeId = (start.node && U.Nodes && U.Nodes.byId[start.node]) ? start.node : State.nodeId;
    if (U.Nodes && !U.Nodes.byId[nodeId]) nodeId = U.Nodes.defaultNode;
    State.nodeId = nodeId;
    var modelId = (start.model && U.Catalog.byId[start.model]) ? start.model :
      (U.Nodes && U.Nodes.byId[nodeId] ? U.Nodes.byId[nodeId].defaultModel : null);
    if (modelId) selectModel(modelId, { silent: true, node: nodeId });
    else if (nodeId) selectNode(nodeId, { silent: true });
    if (start.params) Object.keys(start.params).forEach(function (k) { if (k in State.params) State.params[k] = start.params[k]; });
    if (start.motion) Object.keys(start.motion).forEach(function (k) { if (k in State.params) State.sim.motion[k] = !!start.motion[k]; });
    if (start.surfaceParam && start.surfaceParam in State.params) State.sim.surfaceParam = start.surfaceParam;
    if (start.basis) State.sim.basis = { x: start.basis.x, y: start.basis.y, z: start.basis.z };
    if (start.grid) Object.keys(State.sim.grid).forEach(function (k) { if (start.grid[k] != null) State.sim.grid[k] = start.grid[k]; });
    if (start.locale) setLocale(start.locale, { persist: false, post: false });
    var atlasNode = start.treeNode && U.AtlasImport ? U.AtlasImport.byId(start.treeNode) : null;
    if (start.treeNode != null) { State.treeNode = start.treeNode; State.atlasNodeId = start.treeNode; }
    if (start.context != null) State.context = start.context;
    else if (atlasNode) State.context = atlasNode.label;
    if (start.presentation) State.presentationOverride = start.presentation;
    else if (atlasNode) State.presentationOverride = atlasNode.presentation || {};
    if (start.compareBaseline != null) State.sim.compareBaseline = !!start.compareBaseline;
    syncControlValues(); renderControls(); renderSimPanel(); renderHeader(); compute();
    if (start.playing === true) startSim();
  }
  function applyConfig(cfg) {
    if (!cfg) return;
    try {
      if (cfg.modelsMode === "replace") {
        var keep = (cfg.include || []).map(function (id) { return U.Catalog.byId[id]; }).filter(Boolean);
        U.Catalog.replace(keep);
      }
      (cfg.models || []).forEach(function (m) {
        if (!m || !m.id) return;
        try { addModel(m, { persist: false }); }
        catch (err) { if (window.console) console.error("MODEL " + m.id, err); }
      });
      if (cfg.nodes && cfg.nodes.length && U.Nodes && U.Nodes.replace) {
        U.Nodes.replace(cfg.nodes, { defaultNode: cfg.defaultNode });
        State.nodeId = U.Nodes.defaultNode;
        State.modelId = null;
      }
      if (cfg.locale) setLocale(cfg.locale, { persist: false, post: false });
      if (cfg.theme) applyTheme(cfg.theme);
      if (cfg.brand) applyBrand(cfg.brand);
      if (cfg.start) applyStart(cfg.start);
      else {
        var nid = cfg.defaultNode || (U.Nodes && U.Nodes.defaultNode);
        if (U.Nodes && U.Nodes.byId[nid]) selectNode(nid, { silent: true });
        else if (U.Nodes && U.Nodes.list[0]) selectNode(U.Nodes.list[0].id, { silent: true });
      }
      if (cfg.features) applyFeatures(cfg.features);
      renderNodes(); renderCatalog(); renderHeader(); renderTab(); updateStatus();
      postToHost("u3ve:ack", { config: true, models: U.Catalog.models.length, nodes: U.Nodes ? U.Nodes.list.length : 0 });
      postToHost("u3ve:state", statePayload());
    } catch (err) {
      postToHost("u3ve:error", { message: err.message });
      if (window.console) console.error("U3VE CONFIG", err);
    }
  }

  function initSim(model) {
    stopSim();
    State.sim.cursor = 0; State.sim.speed = 1; State.sim.loop = true; State.sim.active = {}; State.sim.dir = 1;
    State.sim.phase = 0; State.sim.motion = {};
    if (model && model.sim) {
      State.sim.cursor = model.sim.cursor != null ? model.sim.cursor : 0;
      (model.sim.series || []).forEach(function (d) { State.sim.active[d.id] = d.active !== false; });
    }
    applyDefaultMotion();
    if (U.AxisBasis) {
      var spec = U.AxisBasis.info(State.analysis, null, model);
      State.sim.basis = spec ? U.AxisBasis.normalize(null, spec) : { x: "x", y: "y", z: "z" };
    }
    if (!State.sim.grid) State.sim.grid = { nx: 33, ny: 11, chart: 121 };
    State.sim.sweep = (State.analysis && State.analysis.parameters.length) ? State.analysis.parameters[0].id : null;
  }
  function stopSim() {
    if (State.simTimer) { clearInterval(State.simTimer); State.simTimer = null; }
    State.sim.playing = false;
  }
  function syncSimControls() {
    var btn = $('[data-sim="toggle"]'); if (btn) btn.textContent = State.sim.playing ? T("sim.pause") : T("sim.play");
    var st = $("#sim-state"); if (st) st.textContent = State.sim.playing ? T("inspector.running") : (State.analysis ? T("inspector.ready") : T("inspector.idle"));
    var slider = $('[data-sim="cursor"]'); if (slider) slider.value = State.sim.cursor;
    var tv = $("#sim-time-val"); if (tv) tv.textContent = State.sim.cursor.toFixed(1) + " h";
    if (State.analysis) State.analysis.parameters.forEach(function (p) {
      var b = $("#sim-target-val-" + p.id);
      if (b) b.textContent = fmtVal(State.params[p.id], p) + (p.unit ? " " + p.unit : "");
      var old = $("#sim-axis-" + p.id);
      if (old) old.textContent = fmtVal(State.params[p.id], p) + (p.unit ? " " + p.unit : "");
    });
    var surface = $('[data-sim="surface"]');
    if (surface && State.sim.surfaceParam && document.activeElement !== surface) surface.value = State.sim.surfaceParam;
    ["gridDensity", "gridOpacity", "surfaceOpacity"].forEach(function (k) {
      var v = $("#holo-" + k + "-val"); if (v) v.textContent = State.holoStyle[k];
      var input = $("#holo-" + k); if (input && document.activeElement !== input) input.value = State.holoStyle[k];
    });
    ["nx", "ny", "chart"].forEach(function (k) {
      var v = $("#grid-" + k + "-val"); if (v) v.textContent = State.sim.grid[k];
      var input = $("#grid-" + k); if (input && document.activeElement !== input) input.value = State.sim.grid[k];
    });
  }
  function applyHoloStyle() {
    if (State.holo3d) State.holo3d.setStyle(State.holoStyle);
  }
  function movingTargets() {
    return (State.analysis ? State.analysis.parameters : []).filter(function (p) {
      return p.editable && State.sim.motion[p.id] === true && isFinite(p.min) && isFinite(p.max) && p.max > p.min;
    });
  }
  function applyMotion() {
    var moving = movingTargets();
    if (!moving.length) return;
    var phase = State.sim.phase;
    moving.forEach(function (p, i) {
      var mid = (p.min + p.max) / 2, amp = (p.max - p.min) * 0.36;
      var v = mid + amp * Math.sin(phase + i * 2.1);
      if (p.dataType === "integer") v = Math.round(v);
      State.params[p.id] = Math.max(p.min, Math.min(p.max, v));
    });
  }
  function renderNodes() {
    if (!U.Nodes) return;
    var node = U.Nodes.byId[State.nodeId]; if (!node) return;
    var models = nodeModels(State.nodeId);
    var chips = U.Nodes.list.map(function (n) {
      return '<button class="node-chip' + (n.id === State.nodeId && !State.treeNode ? " active" : "") + '" data-node="' + esc(n.id) + '" style="--node-accent:' + esc(n.accent) + '">' +
        '<i></i>' + esc(n.short) + '<em>' + U.Nodes.count(n.id) + "</em></button>";
    }).join("");
    var baseOpts = U.Nodes.list.map(function (n) {
      return '<option value="base:' + esc(n.id) + '"' + (!State.treeNode && n.id === State.nodeId ? " selected" : "") + ">" + esc(n.title) + "</option>";
    }).join("");
    var atlas = U.AtlasImport ? U.AtlasImport.list() : [];
    var atlasOpts = atlas.map(function (n) {
      var path = (n.path || []).join(" / ");
      return '<option value="atlas:' + esc(n.id) + '"' + (State.treeNode === n.id ? " selected" : "") + ">" + esc(n.label) + (path ? " · " + esc(path) : "") + "</option>";
    }).join("");
    var source = '<div class="node-source"><label for="node-source">' + esc(T("node.source")) + '</label><select id="node-source" data-node-source="1">' +
      '<optgroup label="' + esc(T("node.base")) + '">' + baseOpts + '</optgroup>' +
      (atlasOpts ? '<optgroup label="' + esc(T("node.atlas")) + '">' + atlasOpts + '</optgroup>' : '') + '</select></div>';
    var opts = models.map(function (m) { return '<option value="' + esc(m.id) + '"' + (m.id === State.modelId ? " selected" : "") + ">" + esc(m.title) + "</option>"; }).join("");
    var context = State.treeNode && U.AtlasData && U.AtlasData.byId[State.treeNode] ? U.AtlasData.byId[State.treeNode].label : "";
    $("#nodebar").innerHTML = source + '<div class="node-tabs">' + chips + '</div>' +
      '<div class="node-current"><div class="node-current-title"><span class="node-dot" style="background:' + esc(node.accent) + '"></span><b>' + esc(node.title) + '</b><span>' + esc(context || node.subtitle || "") + '</span></div>' +
      '<select data-node-model="1" aria-label="' + esc(T("node.model")) + '">' + opts + "</select></div>";
  }
  function selectNode(id, opts) {
    if (!U.Nodes || !U.Nodes.byId[id]) return;
    State.nodeId = id;
    State.treeNode = ""; State.atlasNodeId = ""; State.context = "";
    State.presentationOverride = null;
    var models = nodeModels(id);
    var current = currentModel();
    var keep = current && models.some(function (m) { return m.id === current.id; });
    var target = keep ? current.id : (U.Nodes.byId[id].defaultModel || (models[0] && models[0].id));
    renderNodes(); renderCatalog();
    if (target) selectModel(target, { silent: true, node: id });
    else { renderHeader(); renderSimPanel(); }
  }
  function selectAtlasNode(id, opts) {
    if (!U.AtlasImport) return;
    var n = U.AtlasImport.byId(id); if (!n) return;
    opts = opts || {};
    State.treeNode = n.id; State.atlasNodeId = n.id; State.context = n.label;
    State.presentationOverride = n.presentation || {};
    State.nodeId = n.modelNode && U.Nodes.byId[n.modelNode] ? n.modelNode : State.nodeId;
    var modelId = U.AtlasImport.resolveModel(n);
    if (!modelId) {
      renderNodes(); toast(T("atlas.noModels") + ": " + n.label);
      return;
    }
    selectModel(modelId, { silent: true, node: State.nodeId });
    if (opts.tab !== false) { State.tab = "analysis"; renderTab(); }
    renderNodes();
  }
  function openAtlasNode(id) { selectAtlasNode(id); }
  function holoTuneHTML() {
    var st = State.holoStyle, grid = State.sim.grid || { nx: 33, ny: 11, chart: 121 };
    function holoRow(key, label, min, max, step, value) {
      return '<div class="holo-tune-row"><label for="holo-' + key + '">' + esc(T(label)) + '</label>' +
        '<input id="holo-' + key + '" type="range" data-holo="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"/>' +
        '<b id="holo-' + key + '-val">' + value + '</b></div>';
    }
    function gridRow(key, label, min, max, step, value) {
      return '<div class="holo-tune-row"><label for="grid-' + key + '">' + esc(T(label)) + '</label>' +
        '<input id="grid-' + key + '" type="range" data-grid="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"/>' +
        '<b id="grid-' + key + '-val">' + value + '</b></div>';
    }
    return '<div class="holo-tune"><div class="holo-tune-head"><span>' + esc(T("sim.holoTuning")) + '</span><em>live</em></div>' +
      holoRow("gridDensity", "sim.gridFrequency", 8, 96, 1, st.gridDensity) +
      holoRow("gridOpacity", "sim.gridOpacity", 0, 1, 0.01, st.gridOpacity) +
      holoRow("surfaceOpacity", "sim.surfaceAlpha", 0.15, 1, 0.01, st.surfaceOpacity) +
      '<div class="holo-tune-head grid-head"><span>' + esc(T("sim.gridTitle")) + '</span><em>' + grid.nx + '×' + grid.ny + '</em></div>' +
      gridRow("nx", "sim.gridX", 9, 81, 1, grid.nx) +
      gridRow("ny", "sim.gridY", 5, 41, 1, grid.ny) +
      gridRow("chart", "sim.chartSamples", 41, 241, 1, grid.chart) +
      '</div>';
  }
  function simTargetsHTML(a) {
    var editable = a.parameters.filter(function (p) { return p.editable; });
    if (!editable.length) return '<div class="sim-note">' + esc(T("sim.noEditable")) + '</div>';
    var surface = State.sim.surfaceParam;
    var html = '<div class="sim-targets"><div class="sim-targets-head"><span>' + esc(T("sim.targets")) + '</span><em>' +
      '<button class="mini" data-target-mode="all" title="Select every parameter">' + esc(T("sim.all")) + '</button>' +
      '<button class="mini" data-target-mode="none" title="Clear every target">' + esc(T("sim.none")) + '</button>' +
      '<button class="mini" data-target-mode="invert" title="Invert the selection">' + esc(T("sim.invert")) + '</button></em></div>';
    html += editable.map(function (p) {
      var on = State.sim.motion[p.id] === true;
      var isSurface = p.id === surface;
      return '<label class="sim-target' + (on ? " on" : "") + (isSurface ? " surface" : "") + '">' +
        '<input type="checkbox" data-target="' + esc(p.id) + '"' + (on ? " checked" : "") + '/>' +
        '<span class="st-name">' + esc(p.name) + (isSurface ? ' <i class="st-badge">' + esc(T("sim.surface")) + '</i>' : '') + '</span>' +
        '<b class="st-val" id="sim-target-val-' + esc(p.id) + '">' + fmtVal(State.params[p.id], p) + (p.unit ? " " + esc(p.unit) : "") + '</b></label>';
    }).join("");
    var hint = U.SimTargets ? U.SimTargets.explain(a, State.sim.motion, surface) : null;
    if (hint) html += '<div class="sim-warn">' + esc(hint) + '</div>';
    return html + '</div>';
  }
  function simSurfaceHTML(a) {
    var editable = a.parameters.filter(function (p) { return p.editable; });
    if (!editable.length || a.family !== "sim") return "";
    return '<div class="sim-surface"><label for="sim-surface-axis">' + esc(T("sim.surfaceAxis")) + '</label>' +
      '<select id="sim-surface-axis" data-sim="surface">' + editable.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (p.id === State.sim.surfaceParam ? " selected" : "") + ">" + esc(p.name) + (p.unit ? " · " + esc(p.unit) : "") + "</option>";
      }).join("") + '</select></div>';
  }
  function renderSimPanel() {
    var a = State.analysis; if (!a) return;
    var isSim = a.family === "sim" && !!a.simulation;
    var editable = a.parameters.filter(function (p) { return p.editable; });
    var html = "";
    if (isSim) {
      var sim = a.simulation, min = 0, max = sim.duration || 24;
      var step = (max - min) / 240;
      var drivers = a.drivers || [];
      html += '<div class="sim-actions"><button class="btn primary" data-sim="toggle">' + esc(State.sim.playing ? T("sim.pause") : T("sim.play")) + '</button>' +
        '<button class="btn ghost" data-sim="step">' + esc(T("sim.step")) + '</button><button class="btn ghost" data-sim="reset">' + esc(T("sim.reset")) + '</button>' +
        '<select data-sim="speed" aria-label="' + esc(T("sim.speed")) + '">' + [0.5, 1, 2, 4].map(function (s) { return '<option value="' + s + '"' + (State.sim.speed === s ? " selected" : "") + ">" + s + "×</option>"; }).join("") + "</select></div>";
      html += '<div class="sim-cursor"><input type="range" data-sim="cursor" aria-label="' + esc(T("sim.timeCursor")) + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + State.sim.cursor + '"/>' +
        '<div class="sim-cursor-meta"><span>' + esc(T("sim.timeCursor")) + '</span><b id="sim-time-val">' + State.sim.cursor.toFixed(1) + " h</b></div></div>";
      html += '<div class="sim-drivers">' + drivers.map(function (d) {
        var on = State.sim.active[d.id] !== false;
        return '<button class="driver-chip' + (on ? " on" : "") + '" data-driver="' + esc(d.id) + '"><i style="background:' + esc(d.color) + '"></i>' + esc(d.label) + "</button>";
      }).join("") + "</div>";
    } else if (editable.length) {
      html += '<div class="sim-actions"><button class="btn primary" data-sim="toggle">' + esc(State.sim.playing ? T("sim.pause") : T("sim.play")) + '</button>' +
        '<button class="btn ghost" data-sim="step">' + esc(T("sim.step")) + '</button><button class="btn ghost" data-sim="reset">' + esc(T("sim.reset")) + '</button></div>';
    }
    html += simTargetsHTML(a);
    html += simSurfaceHTML(a);
    if (isSim) {
      html += '<label class="sim-baseline"><input type="checkbox" data-sim="baseline"' + (State.sim.compareBaseline !== false ? " checked" : "") + '/> ' + esc(T("sim.baseline")) + '</label>';
      html += '<div class="sim-note">' + esc(T("sim.note")) + '</div>';
      html += holoTuneHTML();
    } else if (editable.length) {
      html += '<div class="sim-note">' + esc(T("sim.noteSimple")) + '</div>';
    }
    $("#sim-panel").innerHTML = html;
    syncSimControls();
  }
  function simTick() {
    if (!State.sim.playing) return;
    var a = State.analysis; if (!a) return;
    if (a.family === "sim" && a.simulation) {
      var sim = a.simulation, min = 0, max = sim.duration || 24;
      var step = (max - min) / 240 * (State.sim.speed || 1);
      State.sim.cursor += step;
      if (State.sim.cursor > max) {
        if (State.sim.loop) State.sim.cursor = min;
        else { State.sim.cursor = max; stopSim(); }
      }
    } else if (!movingTargets().length) {
      stopSim(); syncSimControls(); return;
    }
    State.sim.phase += 0.11 * (State.sim.speed || 1);
    applyMotion();
    syncControlValues(); syncSimControls(); compute();
  }
  function startSim() {
    if (State.sim.playing) return;
    State.sim.playing = true;
    if (State.simTimer) clearInterval(State.simTimer);
    State.simTimer = setInterval(simTick, 90);
    syncSimControls();
  }
  function stepSim() {
    if (State.sim.playing) return;
    State.sim.playing = true;
    simTick();
    State.sim.playing = false;
    syncSimControls();
  }
  function resetSim() {
    stopSim();
    var model = U.Catalog.byId[State.modelId];
    if (State.analysis) {
      State.analysis.parameters.filter(function (p) { return p.editable; }).forEach(function (p) {
        State.params[p.id] = p.defaultValue;
      });
    }
    if (State.analysis && State.analysis.family === "sim" && model && model.sim) {
      State.sim.cursor = model.sim.cursor != null ? model.sim.cursor : 0;
      State.sim.active = {};
      (model.sim.series || []).forEach(function (d) { State.sim.active[d.id] = d.active !== false; });
    }
    State.sim.phase = 0;
    State.sim.dir = 1;
    applyDefaultMotion();
    syncControlValues(); renderSimPanel(); renderControls(); compute();
  }
  function safePresentation(p) {
    if (!p) return null;
    return {
      modelId: p.modelId, modelTitle: p.modelTitle, context: p.context, title: p.title,
      caption: p.caption, analysis: p.analysis, source: p.source, metric: p.metric,
      axes: clone(p.axes || {}), basis: (p.basis || []).slice(),
      modelIds: (p.models || []).map(function (m) { return m.id; })
    };
  }
  function statePayload() {
    return {
      node: State.nodeId, model: State.modelId, params: clone(State.params),
      cursor: State.sim.cursor, active: clone(State.sim.active), axes: clone(State.sim.motion),
      motion: clone(State.sim.motion), surfaceParam: State.sim.surfaceParam,
      phase: State.sim.phase,
      context: State.context, treeNode: State.treeNode, atlasNode: State.atlasNodeId, dataStatus: clone(State.dataStatus),
      data: State.dataset ? {
        id: State.dataset.id, title: State.dataset.title,
        provider: State.dataset.provenance && State.dataset.provenance.provider || State.dataset.source && State.dataset.source.provider || "data",
        mode: State.dataset.provenance && State.dataset.provenance.mode || State.dataset.source && State.dataset.source.mode || "snapshot",
        points: State.dataset.quality && State.dataset.quality.points || 0,
        quality: State.dataset.quality && State.dataset.quality.score,
        units: State.dataset.quality && State.dataset.quality.units || [],
        stream: State.stream ? State.stream.status() : (State.dataset.stream || null),
        binding: State.binding || null
      } : null,
      presentation: safePresentation(State.presentation),
      locale: State.locale, basis: clone(State.sim.basis), grid: clone(State.sim.grid),
      ui: clone(State.ui), holoStyle: clone(State.holoStyle),
      plan: State.analysis ? clone(State.analysis.plan) : null,
      indicators: (State.result && State.result.indicators ? clone(State.result.indicators.slice(0, 6)) : [])
    };
  }
  function safeOrigin(value) {
    var s = String(value == null ? "" : value).trim();
    if (!s || s === "*" || s === "null") return "";
    try { var u = new URL(s); return u.origin && u.origin !== "null" ? u.origin : ""; } catch (e) { return ""; }
  }
  function postToHost(type, payload) {
    if (window.parent === window) return;
    var target = safeOrigin(State.origin);
    if (!target) return;
    try { window.parent.postMessage({ type: type, payload: payload }, target); } catch (e) {}
  }
  function routeState() {
    var q = new URLSearchParams(location.search);
    var hp = new URLSearchParams(location.hash.replace(/^#/, ""));
    return {
      node: hp.get("node") || q.get("node") || (U.Nodes ? U.Nodes.defaultNode : "energy"),
      model: hp.get("model") || q.get("model"),
      context: hp.get("context") || q.get("context") || "",
      treeNode: hp.get("treeNode") || q.get("treeNode") || "",
      embed: q.get("embed") === "1",
      catalog: q.get("catalog") === "1",
      locale: hp.get("locale") || q.get("locale") || "",
      origin: q.get("origin") || "",
      tab: hp.get("tab") || q.get("tab") || ""
    };
  }

  function updateStatus() {
    var n = U.Catalog.models.length, fams = {};
    U.Catalog.models.forEach(function (m) { fams[m.family] = 1; });
    var f = Object.keys(fams).length;
    var node = U.Nodes && U.Nodes.byId[State.nodeId];
    var nc = U.Nodes ? U.Nodes.count(State.nodeId) : n;
    $("#catalog-status").textContent = (node ? node.title : T("app.catalog")) + " · " + nc + " " + T("rail.models");
    $("#stat-models").textContent = n;
    $("#rail-count").textContent = nc;
    var sf = $("#stat-families"); if (sf) sf.textContent = f;
  }

  function fmtNum(v, dec) {
    if (typeof v === "string") return v;
    if (!isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a !== 0 && (a < 0.001 || a >= 100000)) return v.toExponential(2);
    return v.toFixed(dec == null ? 3 : dec);
  }
  function fmtVal(v, p) {
    if (p && p.dataType === "integer") return String(Math.round(v));
    if (!isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a !== 0 && (a < 0.01 || a >= 10000)) return v.toExponential(2);
    var step = p && p.step ? p.step : 0.01;
    var dec = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : step >= 0.001 ? 3 : 4;
    return v.toFixed(dec);
  }

  /* ---------------- catalog ---------------- */
  function renderCatalog() {
    if (!U.CatalogUI) return;
    var c = State.catalog;
    var html = U.CatalogUI.render({
      nodes: U.Nodes ? U.Nodes.list : [],
      families: U.Catalog.families,
      modelsFor: nodeModels,
      currentNode: State.nodeId,
      currentModel: State.modelId,
      query: c.query, filter: c.filter,
      openNodes: c.openNodes, openFamilies: c.openFamilies,
      favorites: c.favorites, recents: c.recents,
      formulaOpen: c.formulaOpen
    });
    var host = $("#catalog"); if (host) host.innerHTML = html;
    var search = $("#catalog-search");
    if (search && document.activeElement !== search) search.value = c.query;
    $$("#catalog-filters [data-filter]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-filter") === c.filter);
      b.setAttribute("aria-pressed", b.getAttribute("data-filter") === c.filter);
    });
  }

  function pushRecent(id) {
    var c = State.catalog;
    c.recents = [id].concat(c.recents.filter(function (x) { return x !== id; })).slice(0, 6);
    saveCatalogState();
  }

  /* ---------------- selection / compute ---------------- */
  function selectModel(id, opts) {
    opts = opts || {};
    var model = U.Catalog.byId[id]; if (!model) return;
    if (model.family !== "data") State.dataStatus = null;
    if (!opts.keepData) { State.binding = null; State.axisDomain = null; }
    var nodeId = opts.node || (U.Nodes ? U.Nodes.nodeOf(id) : State.nodeId) || State.nodeId;
    if (!opts.keepNode) State.nodeId = nodeId;
    State.modelId = id;
    State.analysis = U.Analysis.analyze(model);
    State.params = {};
    State.analysis.parameters.forEach(function (p) { State.params[p.id] = p.value; });
    State.compareA = null; State.compareB = null;
    initSim(model);
    pushRecent(id);
    updateStatus(); renderNodes(); renderHeader(); renderCatalog(); renderControls(); renderSimPanel(); compute(); renderTab();
    if (!opts.silent) {
      var h = "#node=" + State.nodeId + "&model=" + id;
      if (State.treeNode) h += "&treeNode=" + encodeURIComponent(State.treeNode);
      if (State.context) h += "&context=" + encodeURIComponent(State.context);
      try { history.replaceState(null, "", h); } catch (e) {}
    }
    postToHost("u3ve:state", statePayload());
    $(".workspace").scrollTop = 0;
  }

  function compute() {
    var model = U.Catalog.byId[State.modelId]; if (!model || !State.analysis) return;
    try {
      var t0 = performance.now();
      var result = U.Runtime.compute(model, State.analysis, State.params, State.sim);
      State.lastMs = performance.now() - t0;
      if (U.AxisBasis && result.scene) {
        var basisSpec = U.AxisBasis.info(State.analysis, result, model);
        if (basisSpec) {
          State.sim.basis = U.AxisBasis.normalize(State.sim.basis, basisSpec);
          if (basisSpec.kind === "axes") result.scene = U.AxisBasis.permuteScene(result.scene, State.sim.basis, basisSpec);
        }
      }
      if (State.dataset && State.binding && U.Binding) {
        U.Binding.overlay(result, State.dataset, State.binding, model, State.analysis);
      }
      if (State.axisDomain && result.views) {
        result.views.forEach(function (view) {
          if (view.type !== "line") return;
          var dom = view.domain || {};
          if (State.axisDomain.x && State.axisDomain.x.length === 2) dom.x = State.axisDomain.x.slice();
          if (State.axisDomain.y && State.axisDomain.y.length === 2) dom.y = State.axisDomain.y.slice();
          view.domain = dom;
        });
      }
      State.result = result;
      State.validation = U.Validation.validate(model, State.analysis, State.params, result);
      renderIndicators(); renderStage(); renderViews(); renderPlanSummary(); renderBasisPanel();
      if (State.tab === "spec" || State.tab === "validation") renderTab();
      updateHUD(); renderHeader();
      postToHost("u3ve:state", statePayload());
    } catch (e) {
      console.error(e);
      State.result = null; State.validation = null;
      $("#stage-empty").style.display = "flex";
      $("#scene3d").style.display = "none"; $("#holo3d").style.display = "none"; $("#scene2d").style.display = "none"; $("#stage-chart").style.display = "none";
      $("#indicators").innerHTML = '<div class="plan-only">' + esc(e.message) + "</div>";
      toast(T("app.computeError", { message: e.message }));
    }
  }
  function scheduleCompute() {
    clearTimeout(State.timer);
    var f = State.analysis && State.analysis.family;
    var delay = (f === "implicit3d" || f === "ode" || f === "map") ? 140 : 45;
    State.timer = setTimeout(compute, delay);
  }

  function renderHeader() {
    var m = currentModel(), a = State.analysis;
    if (!m || !a) return;
    $("#model-family").textContent = T("meta.model") + " · " + (a.familyLabel || a.family);
    $("#model-title").textContent = m.title;
    var node = U.Nodes && U.Nodes.byId[State.nodeId];
    var meta = [
      '<span class="chip">' + esc(node ? node.short : "lab") + "</span>",
      '<span class="chip">' + esc(a.family) + "</span>",
      '<span class="chip">' + esc(m.id) + "</span>",
      State.context ? '<span class="chip active">' + esc(State.context) + "</span>" : "",
      State.dataStatus && State.dataStatus.provider ? '<span class="chip active">' + esc(State.dataStatus.provider) + " · " + esc(State.dataStatus.mode || "data") + (State.dataStatus.quality != null ? " · Q" + esc(State.dataStatus.quality) : "") + "</span>" : "",
      State.stream ? '<span class="chip ' + (State.stream.state === "live" ? "active" : "") + '">' + esc(State.stream.transport) + " · " + esc(State.stream.state) + "</span>" : "",
      '<span class="chip">' + esc(T("meta.confidence")) + ' ' + Math.round(a.confidence * 100) + "%</span>",
      '<span class="chip">' + (State.result ? State.result.meta.computeMs + " ms" : "—") + "</span>"
    ];
    if (State.result && State.result.meta.grid) meta.push('<span class="chip">grid ' + esc(State.result.meta.grid) + "</span>");
    $("#model-meta").innerHTML = meta.join("");
  }

  /* ---------------- controls ---------------- */
  function controlHTML(c, p) {
    var v = State.params[c.variableId], id = c.variableId;
    var val = fmtVal(v, p), unit = p.unit ? '<span class="unit">' + esc(p.unit) + "</span>" : "";
    var simOn = State.sim.motion[id] === true;
    var simBtn = (p && p.editable !== false) ? '<button class="sim-toggle' + (simOn ? " on" : "") + '" data-sim-toggle="' + esc(id) + '" aria-pressed="' + simOn + '" title="' + esc(T("sim.targets")) + '">SIM</button>' : "";
    var labelId = "ctl-" + id;
    var h = '<div class="control' + (simOn ? " sim-on" : "") + '" data-control="' + esc(id) + '"><div class="control-top"><span class="control-label" id="' + esc(labelId) + '">' + esc(c.label) + '</span><span class="control-right">' + simBtn + '<span class="control-value" id="val-' + esc(id) + '">' + val + unit + "</span></span></div>";
    if (c.type === "select") {
      h += '<select data-id="' + esc(id) + '" aria-labelledby="' + esc(labelId) + '">' + (p.values || []).map(function (o, i) { return '<option value="' + i + '"' + (o === v ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>";
    } else if (c.type === "toggle") {
      h += '<input type="checkbox" data-id="' + esc(id) + '" aria-labelledby="' + esc(labelId) + '"' + (v ? " checked" : "") + "/>";
    } else {
      h += '<input type="range" data-id="' + esc(id) + '" aria-labelledby="' + esc(labelId) + '" data-type="' + esc(c.type) + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '" value="' + v + '"/>';
      h += '<div class="control-range"><span>' + fmtVal(c.min, p) + "</span><span>" + fmtVal(c.max, p) + "</span></div>";
    }
    return h + "</div>";
  }
  function renderControls() {
    var a = State.analysis;
    var groups = [], map = {};
    a.controls.forEach(function (c) { if (!map[c.group]) { map[c.group] = []; groups.push(c.group); } map[c.group].push(c); });
    var primary = "", advanced = "", advCount = 0;
    groups.forEach(function (g) {
      var ph = "", ah = "";
      map[g].slice().sort(function (x, y) { return y.priority - x.priority; }).forEach(function (c) {
        var p = a.parameters.filter(function (q) { return q.id === c.variableId; })[0];
        if (c.visibility === "primary") ph += controlHTML(c, p); else { ah += controlHTML(c, p); advCount++; }
      });
      if (ph) primary += '<div class="control-group"><div class="group-title">' + esc(T("group." + g, g)) + "</div>" + ph + "</div>";
      if (ah) advanced += '<div class="control-group"><div class="group-title">' + esc(T("group." + g, g)) + "</div>" + ah + "</div>";
    });
    var html = primary || (advanced ? '<div class="plan-only">' + esc(T("controls.advancedOnly")) + '</div>' : '<div class="plan-only">' + esc(T("controls.noParams")) + '</div>');
    if (advanced) {
      var open = State.advancedOpen || !primary;
      html += '<button class="advanced-toggle" id="adv-toggle">' + esc(open ? T("controls.hideAdvanced") : T("controls.showAdvanced")) + " (" + advCount + ")</button><div id=\"advanced-controls\" style=\"display:" + (open ? "block" : "none") + '">' + advanced + "</div>";
    }
    $("#controls").innerHTML = html;
  }
  function syncControlValues() {
    State.analysis.controls.forEach(function (c) {
      var p = State.analysis.parameters.filter(function (q) { return q.id === c.variableId; })[0];
      var el = $('[data-id="' + c.variableId + '"]', $("#controls"));
      if (el) { if (el.type === "checkbox") el.checked = !!State.params[c.variableId]; else el.value = State.params[c.variableId]; }
      var span = $("#val-" + c.variableId);
      if (span) span.innerHTML = fmtVal(State.params[c.variableId], p) + (p.unit ? '<span class="unit">' + esc(p.unit) + "</span>" : "");
      var sb = $('[data-sim-toggle="' + c.variableId + '"]', $("#controls"));
      if (sb) {
        var on = State.sim.motion[c.variableId] === true;
        sb.classList.toggle("on", on); sb.setAttribute("aria-pressed", on);
        var row = sb.closest(".control"); if (row) row.classList.toggle("sim-on", on);
      }
    });
  }
  function onControl(e) {
    var el = e.target, id = el.getAttribute("data-id"); if (!id) return;
    var p = State.analysis.parameters.filter(function (q) { return q.id === id; })[0];
    var v;
    if (el.type === "checkbox") v = el.checked ? 1 : 0;
    else if (el.tagName === "SELECT") v = p.values ? p.values[parseInt(el.value, 10)] : parseInt(el.value, 10);
    else v = parseFloat(el.value);
    State.params[id] = v;
    var span = $("#val-" + id); if (span) span.innerHTML = fmtVal(v, p) + (p.unit ? '<span class="unit">' + esc(p.unit) + "</span>" : "");
    scheduleCompute();
  }

  function renderBasisPanel() {
    var host = $("#basis-panel"); if (!host) return;
    var model = U.Catalog.byId[State.modelId];
    var spec = U.AxisBasis ? U.AxisBasis.info(State.analysis, State.result, model) : null;
    if (!spec) {
      host.innerHTML = '<div class="basis-empty">' + esc(T("basis.fixed")) + '</div>';
      return;
    }
    var b = U.AxisBasis.normalize(State.sim.basis, spec);
    State.sim.basis = b;
    function options(list, selected) {
      return list.map(function (d) {
        return '<option value="' + esc(d.id) + '"' + (d.id === selected ? " selected" : "") + ">" + esc(d.label) + (d.unit ? " · " + esc(d.unit) : "") + "</option>";
      }).join("");
    }
    function axisRow(axis, list) {
      return '<label class="basis-axis"><span>' + esc(T("basis." + axis)) + '</span><select data-basis="' + axis + '">' + options(list, b[axis]) + "</select></label>";
    }
    host.innerHTML = '<div class="basis-grid">' +
      axisRow("x", spec.x) + axisRow("y", spec.y) + axisRow("z", spec.z) + '</div>' +
      '<div class="basis-hint">' + esc(T("basis.hint")) + '</div>' +
      '<button class="btn ghost basis-reset" data-basis-reset="1">' + esc(T("basis.reset")) + '</button>';
  }

  /* ---------------- indicators / stage / views ---------------- */
  function renderIndicators() {
    var list = (State.result && State.result.indicators) || [];
    $("#indicators").innerHTML = list.map(function (i) {
      var v = typeof i.value === "number" ? fmtNum(i.value, i.dec) : i.value;
      return '<div class="indicator"><div class="l">' + esc(i.label) + '</div><div class="v ' + (i.tone || "") + '">' + esc(v) + (i.unit ? '<span class="u">' + esc(i.unit) + "</span>" : "") + "</div></div>";
    }).join("");
  }
  function updateHUD() {
    var meta = (State.result && State.result.meta) || {}, parts = [];
    if (meta.grid) parts.push("grid " + meta.grid);
    if (meta.holo) parts.push("holo " + meta.holo.output + " × " + meta.holo.param);
    if (meta.triangles) parts.push(meta.triangles + " triangles");
    if (meta.steps) parts.push(meta.steps + " steps");
    if (meta.points) parts.push(meta.points + " points");
    if (meta.computeMs != null) parts.push(meta.computeMs + " ms");
    $("#stage-hud").innerHTML = parts.map(function (p) { return "<span>" + esc(p) + "</span>"; }).join("");
  }
  function renderStage() {
    var r = State.result; if (!r) return;
    var c3 = $("#scene3d"), hc = $("#holo3d"), c2 = $("#scene2d"), ch = $("#stage-chart"), empty = $("#stage-empty"), ctrls = $("#stage-controls");
    var views = r.views || [];
    var holo = !!(r.scene && r.scene.holo);
    var useHolo = holo && State.holo3d && State.holo3d.ok;
    var stage = $("#stage"); if (stage) stage.classList.toggle("holo", holo);
    var hRead = $("#holo-readout"), hAxes = $("#holo-axes"), hCap = $("#holo-caption"), hSel = $("#holo-model-select");
    var pres = null;
    if (r.scene && U.Presentation) {
      pres = U.Presentation.resolve({
        treeNode: State.treeNode, nodeId: State.nodeId, modelId: State.modelId,
        model: U.Catalog.byId[State.modelId], result: r,
        presentationOverride: State.presentationOverride
      });
      State.presentation = pres;
    } else State.presentation = null;
    if (pres && holo && r.scene && r.scene.holoMeta) {
      var hmA = r.scene.holoMeta;
      pres.axes = {
        x: { label: hmA.xDim ? hmA.xDim.label : "X", unit: hmA.xDim ? hmA.xDim.unit : "" },
        y: { label: hmA.yDim ? hmA.yDim.label : "Y", unit: hmA.yDim ? hmA.yDim.unit : "" },
        z: { label: hmA.zDim ? hmA.zDim.label : "Z", unit: hmA.zDim ? hmA.zDim.unit : "" }
      };
    }
    if (hCap) {
      if (pres && r.scene) {
        hCap.style.display = "block";
        hCap.title = pres.caption + " " + pres.analysis;
        hCap.innerHTML = '<div class="hc-kicker">' + esc(holo ? T("stage.hologram") : T("stage.scene")) + ' · ' + esc(pres.context || State.analysis.familyLabel) + '</div>' +
          '<h2>' + esc(pres.title) + '</h2>' +
          '<p class="hc-caption">' + esc(pres.caption) + '</p>' +
          '<p class="hc-analysis">' + esc(pres.analysis) + '</p>' +
          '<div class="hc-axes"><span><b>X</b> ' + esc(pres.axes.x.label) + (pres.axes.x.unit ? " · " + esc(pres.axes.x.unit) : "") + '</span>' +
          '<span><b>Y</b> ' + esc(pres.axes.y.label) + (pres.axes.y.unit ? " · " + esc(pres.axes.y.unit) : "") + '</span>' +
          '<span><b>Z</b> ' + esc(pres.axes.z.label) + (pres.axes.z.unit ? " · " + esc(pres.axes.z.unit) : "") + '</span></div>' +
          '<div class="hc-source">' + esc(pres.source) + '</div>';
      } else hCap.style.display = "none";
    }
    if (hSel) {
      if (pres && pres.models && pres.models.length > 1) {
        var hasCurrent = pres.models.some(function (m) { return m.id === State.modelId; });
        var opts = pres.models.map(function (m) { return '<option value="' + esc(m.id) + '"' + (m.id === State.modelId ? " selected" : "") + ">" + esc(m.title) + "</option>"; }).join("");
        if (!hasCurrent) opts += '<option value="' + esc(State.modelId) + '" selected>' + esc((U.Catalog.byId[State.modelId] && U.Catalog.byId[State.modelId].title) || (State.analysis ? State.analysis.familyLabel : State.modelId)) + '</option>';
        hSel.innerHTML = opts; hSel.style.display = "inline-block";
      } else { hSel.style.display = "none"; hSel.innerHTML = ""; }
    }
    if (hRead) {
      if (holo && r.scene.holoMeta) {
        var hm = r.scene.holoMeta;
        var axisChips = (hm.axes || []).filter(function (a) { return a.active; }).slice(0, 4).map(function (a) {
          return '<span><b>' + esc(a.label) + '</b> ' + fmtNum(a.value, 2) + ' ' + esc(a.unit) + '</span>';
        }).join("");
        hRead.style.display = "flex";
        hRead.innerHTML = '<span><b>t</b> ' + fmtNum(hm.cursor, 1) + ' h</span>' + axisChips +
          '<span><b>' + esc(hm.outputLabel) + '</b> ' + fmtNum(hm.outputValue, 3) + ' ' + esc(hm.outputUnit) + '</span>';
      } else hRead.style.display = "none";
    }
    if (hAxes) {
      if (holo && pres) {
        hAxes.style.display = "flex";
        hAxes.innerHTML = '<span>X · ' + esc(pres.axes.x.label) + (pres.axes.x.unit ? " / " + esc(pres.axes.x.unit) : "") + '</span>' +
          '<span>Y · ' + esc(pres.axes.y.label) + (pres.axes.y.unit ? " / " + esc(pres.axes.y.unit) : "") + '</span>' +
          '<span>Z · ' + esc(pres.axes.z.label) + (pres.axes.z.unit ? " / " + esc(pres.axes.z.unit) : "") + '</span>';
      } else hAxes.style.display = "none";
    }
    if (r.scene) {
      c2.style.display = "none"; ch.style.display = "none"; empty.style.display = "none";
      ctrls.style.display = "flex";
      $("#stage-label").textContent = r.scene.holo ? T("stage.hologram") : T("stage.scene");
      if (useHolo) {
        c3.style.display = "none"; hc.style.display = "block";
        if (State.scene3d) State.scene3d.stop();
        try {
          State.holo3d.resize(); State.holo3d.setScene(r.scene);
          State.holo3d.setMode(State.mode); State.holo3d.setAuto(State.autoRotate);
          State.holo3d.setStyle(State.holoStyle);
        } catch (holoErr) { if (window.console) console.error("HOLO RENDER", holoErr); }
      } else {
        hc.style.display = "none"; c3.style.display = "block";
        if (State.holo3d) State.holo3d.stop();
        State.scene3d.start(); State.scene3d.resize(); State.scene3d.setScene(r.scene);
        State.scene3d.setMode(State.mode); State.scene3d.setAuto(State.autoRotate);
      }
    } else if (views.length) {
      var v = views[0];
      c3.style.display = "none"; hc.style.display = "none"; c2.style.display = "none"; ch.style.display = "none"; empty.style.display = "none";
      if (State.holo3d) State.holo3d.stop();
      ctrls.style.display = "none";
      $("#stage-label").textContent = T("stage.view") + " · " + v.title;
      if (isSvgView(v)) { ch.style.display = "block"; U.Charts.render(ch, v); }
      else { c2.style.display = "block"; requestAnimationFrame(function () { U.Canvas2D.draw(c2, v); }); }
    } else {
      c3.style.display = "none"; c2.style.display = "none"; ch.style.display = "none"; empty.style.display = "flex";
      ctrls.style.display = "none"; $("#stage-label").textContent = T("stage.noView");
    }
    updateHUD();
  }
  var TYPE_MAP = {
    contour: ["contour2d", "slice2d"], line: ["slice2d", "timeseries", "convergence", "residuals", "density2d", "line2d"],
    bar: ["histogram", "centrality"], heatmap: ["heatmap2d"], field: ["field2d"], phase: ["phase2d"],
    bifurcation: ["bifurcation2d"], cobweb: ["cobweb2d"], graph: ["graph2d"], transform: ["transform2d"],
    spectrum: ["spectrum"], scatter: ["scatter2d", "projection2d", "samples"],
    stacked: ["stacked"], radar: ["radar"], histogram: ["histogram"], area: ["line"],
    parallel: ["parallel"]
  };
  function whyFor(v) {
    var keys = TYPE_MAP[v.type] || [], c = (State.analysis.plan.candidates || []).filter(function (x) { return keys.indexOf(x.type) >= 0; })[0];
    return c ? c.why : T("app.supportingView");
  }
  function isSvgView(v) {
    return !!(U.ChartBasis && U.ChartBasis.supports(v.type) && U.ChartBasis.renderer(v.type) === "svg");
  }
  function renderViews() {
    var r = State.result; if (!r) return;
    var views = (r.views || []).slice(r.scene && r.scene.holo ? 0 : 1);
    if (!views.length) {
      $("#views-grid").innerHTML = '<div class="plan-only">The primary view is in the stage. ' + esc((State.analysis.plan.explanation || []).join(" ")) + "</div>";
      State.viewEls = []; return;
    }
    var vh = $("#views-head");
    if (vh) {
      var types = [], seenT = {};
      views.forEach(function (v) { if (!seenT[v.type]) { seenT[v.type] = 1; types.push(v.type); } });
      vh.innerHTML = '<span>Analytical views · ' + views.length + '</span><div class="basis-chips">' +
        types.map(function (t) { return '<span><b>' + esc(U.ChartBasis ? U.ChartBasis.label(t) : t) + '</b></span>'; }).join("") + '</div>';
    }
    $("#views-grid").innerHTML = views.map(function (v) {
      var svg = isSvgView(v);
      var body = svg ? '<div class="chart-host" data-chart="' + esc(v.id) + '"></div>' : '<canvas data-canvas="' + esc(v.id) + '"></canvas>';
      return '<div class="view-card"><div class="view-head"><span>' + esc(v.title) + '</span><span class="vtype">' + esc(v.type) + '</span></div><div class="view-body">' + body + '</div><div class="view-why"><b>Why</b> · ' + esc(whyFor(v)) + "</div></div>";
    }).join("");
    State.viewEls = [];
    requestAnimationFrame(function () {
      views.forEach(function (v) {
        var host = $('[data-chart="' + v.id + '"]'); if (host) U.Charts.render(host, v);
        var cv = $('[data-canvas="' + v.id + '"]'); if (cv) { U.Canvas2D.draw(cv, v); State.viewEls.push({ canvas: cv, view: v }); }
      });
    });
  }
  function renderPlanSummary() {
    var p = State.analysis.plan;
    $("#confidence").textContent = Math.round(p.confidence * 100) + "%";
    var html = '<div class="plan-line"><span class="k">Primary</span><span class="v"><b>' + esc(p.primary.title) + "</b> · " + esc(p.primary.type) + "</span></div>";
    (p.explanation || []).slice(0, 2).forEach(function (e) { html += '<div class="plan-line"><span class="k">Why</span><span class="v">' + esc(e) + "</span></div>"; });
    if (p.warnings && p.warnings.length) html += '<div class="plan-line"><span class="k">Warn</span><span class="v">' + esc(p.warnings[0]) + "</span></div>";
    $("#plan-summary").innerHTML = html;
  }

  /* ---------------- tabs ---------------- */
  /* Модель выбрана, но её нет в каталоге: легальное состояние, а не ошибка.
     Хост зовёт setModel/setAtlasNode по идентификатору узла атласа, applyConfig
     с nodes.replace обнуляет State.modelId, а State.analysis при этом живёт
     отдельно (он строился в момент загрузки). Прежний код в tabAnalysis читал
     U.Catalog.byId[State.modelId].title напрямую и падал с TypeError: вкладка
     «Анализ» становилась нерабочей сразу после входа из атласа France, причём
     только в браузере — ни один node-гейт этого не проверял.
     Разрешаем здесь же, где анализ уже посчитан: заголовок берём из модели,
     иначе из анализа, иначе из идентификатора. */
  function currentModel() { return U.Catalog.byId[State.modelId] || null; }

  function openSolver() {
    var model = currentModel();
    if (!model) { toast("No model is selected."); return; }
    if (!U.SolverHandoff) { toast("Solver handoff is not loaded."); return; }
    var text = U.SolverHandoff.fromModel(model);
    var isOpt = model.family === "optimization";
    var res = U.SolverHandoff.offer(text, {
      mode: isOpt ? "optimize" : "solve",
      engine: isOpt ? "highs" : "builtin",
      title: model.title || model.id,
      modelId: model.id,
      source: "index"
    });
    if (!res.ok) { toast(res.message || "Could not open Solver."); return; }
    location.href = "solver.html?from=stand";
  }
  function modelLabel(m) {
    if (m && m.title) return m.title;
    if (State.analysis && State.analysis.familyLabel) return State.analysis.familyLabel;
    return State.modelId || "—";
  }
  function hasAnalysis() { return !!(State.analysis && State.analysis.variables); }

  function bundleStatus() {
    if (!U.StandBundle) return null;
    var r = State.bundle ? U.StandBundle.ingest(State.bundle) : null;
    if (!r || !r.ok) { State.bundleError = r ? (r.message || r.code) : ""; return null; }
    State.bundleError = "";
    return { bundle: State.bundle, summary: r.summary };
  }
  function tabBundle() {
    if (!U.StandBundle) return "<h3>Bundle</h3><p class='muted'>Bundle adapter is not loaded.</p>";
    var st = bundleStatus();
    if (!st) {
      return "<h3>Bundle</h3><p class='muted'>Загрузите <code>u3ve.model.bundle/1.0</code> из ДаБазиса. Это карта моделей и черновиков, не готовый bank.</p>" +
        (State.bundleError ? "<p class='muted'>" + esc(State.bundleError) + "</p>" : "") +
        "<div style='display:flex;gap:8px;flex-wrap:wrap'><button class='btn primary' data-act='bundle-load' type='button'>Load bundle JSON</button><input id='bundle-file' type='file' accept='application/json,.json' hidden></div>";
    }
    var b = st.bundle, sum = st.summary;
    var rows = (b.models || []).map(function (m) {
      var gs = U.StandBundle.groupsFor(b, m.id).map(function (g) { return g.id; }).join(", ");
      return "<tr><td><b>" + esc(m.id) + "</b><div class='muted'>" + esc((m.members || []).join(" · ")) + "</div></td>" +
        "<td>" + esc(m.mr) + "</td><td>" + (m.atlasNodeIds || []).length + "</td><td>" + (m.requirementIds || []).length + "</td>" +
        "<td>" + (m.drafts || []).length + "</td><td>" + esc(gs || "—") + "</td>" +
        "<td>" + (U.StandBundle.evidenceFor(b, m.id) ? "<span class='tag'>certificate</span>" : "—") + "</td>" +
        "<td><button class='btn ghost' data-act='bundle-model' data-id='" + esc(m.id) + "' type='button'>Открыть черновик</button></td></tr>";
    }).join("");
    var groups = (b.groups || []).map(function (g) {
      return "<div class='card' style='padding:12px;margin:8px 0'><div class='eyebrow'>" + esc(g.id) + " · " + esc(g.kind) + " · " + esc(g.status) + "</div><div><b>" + esc((g.modelIds || []).join(" · ")) + "</b></div><div class='muted'>" + esc(g.note || "") + "</div><div style='margin-top:8px'><button class='btn ghost' data-act='bundle-assemble' data-id='" + esc(g.id) + "' type='button'>Собрать группу</button></div></div>";
    }).join("");
    return "<h3>Bundle</h3><p class='muted'>" + esc(sum.id) + " · топология " + esc(sum.topologyId || "—") + " · " + sum.models + " моделей · " + sum.drafts + " черновиков · уравнения не построены.</p>" +
      "<div style='display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px'><button class='btn ghost' data-act='bundle-load' type='button'>Load another</button><button class='btn ghost' data-act='bundle-clear' type='button'>Clear</button><button class='btn ghost' data-act='bundle-export' type='button'>Export bundle</button><button class='btn ghost' data-act='bundle-audit' type='button'>Export audit</button><input id='bundle-file' type='file' accept='application/json,.json' hidden></div>" +
      "<div class='card' style='padding:12px'><div class='eyebrow'>МОДЕЛИ</div><table class='table'><thead><tr><th>Модель / члены</th><th>MR</th><th>узлы</th><th>требования</th><th>черновики</th><th>группа</th><th>сертификат</th><th></th></tr></thead><tbody>" + (rows || "<tr><td colspan='8' class='muted'>Моделей нет.</td></tr>") + "</tbody></table></div>" +
      "<div class='card' style='padding:12px;margin-top:10px'><div class='eyebrow'>ГРУППЫ</div>" + (groups || "<div class='muted'>Групп нет.</div>") + "</div>" +
      "<p class='muted' style='margin-top:10px'>Один черновик — один вход в Solver. Модель из нескольких членов не склеивается в один bank автоматически.</p>";
  }
  function consumeBundleEvidence() {
    if (!U.StandBundle || !U.Handoff) return null;
    try {
      var raw = localStorage.getItem("u3ve.handoff.evidence");
      if (!raw) return null;
      var env = U.Handoff.read(raw, Math.floor(Date.now() / 1000));
      if (!env.ok || !env.payload) return null;
      if (env.payload.schema !== "u3ve.solver.report/1.0") return null;
      var saved = U.StandBundle.saveEvidence(env.payload);
      if (!saved.ok) { toast(saved.message || saved.code || "Evidence rejected."); return null; }
      localStorage.removeItem("u3ve.handoff.evidence");
      toast("Solver certificate attached to bundle.");
      return saved.evidence;
    } catch (e) { return null; }
  }
  function loadBundleFile(file) {
    if (!file || !U.StandBundle) return;
    var reader = new FileReader();
    reader.onload = function () {
      var r = U.StandBundle.parse(String(reader.result || ""));
      if (!r.ok) { toast(r.message || r.code || "Bundle rejected."); return; }
      State.bundle = r.bundle;
      var save = U.StandBundle.save(r.bundle);
      if (!save.ok) toast(save.message || save.code || "Bundle is loaded but not saved.");
      else toast("Bundle loaded.");
      State.tab = "bundle"; renderTab();
    };
    reader.onerror = function () { toast("Could not read bundle file."); };
    reader.readAsText(file);
  }
  function openBundleModel(id) {
    var st = bundleStatus(); if (!st) return;
    var m = U.StandBundle.model(st.bundle, id); if (!m) return;
    var groups = U.StandBundle.groupsFor(st.bundle, id);
    var drafts = (m.drafts || []).map(function (d) {
      return "<div class='card' style='padding:10px;margin:8px 0'><div class='eyebrow'>" + esc(d.memberId) + "</div>" +
        "<pre style='white-space:pre-wrap;max-height:220px;overflow:auto'>" + esc(d.text || "") + "</pre>" +
        "<button class='btn primary' data-act='bundle-send' data-id='" + esc(m.id) + "' data-member='" + esc(d.memberId) + "' type='button'>Send draft to Solver</button></div>";
    }).join("");
    var ev = U.StandBundle.evidenceFor(st.bundle, m.id);
    var evHtml = ev ? "<div class='card' style='padding:10px;margin:8px 0'><div class='eyebrow'>EVIDENCE · " + esc(ev.certificate.verdict) + "</div><div class='muted'>digest " + esc(ev.certificate.digest) + " · " + esc(ev.receivedAt) + "</div></div>" : "";
    var meta = "<div class='muted'>model " + esc(m.id) + " · candidate " + esc(m.candidateId) + " · " + esc(m.mr) + "</div>" +
      "<div class='muted'>узлы: " + esc((m.atlasNodeIds || []).join(", ") || "—") + "</div>" +
      "<div class='muted'>требования: " + esc((m.requirementIds || []).join(", ") || "—") + "</div>" +
      "<div class='muted'>группы: " + esc(groups.map(function (g) { return g.id; }).join(", ") || "—") + "</div>";
    openModal("Черновик модели", "BUNDLE · " + (m.mr || "MR-0"), meta + evHtml + (drafts || "<p class='muted'>Черновиков нет.</p>"));
  }
  function openBundleAssembly(groupId) {
    var st = bundleStatus(); if (!st) return;
    if (!U.BasisAssembly) { toast("Assembly contract is not loaded."); return; }
    var r = U.BasisAssembly.build(st.bundle, groupId);
    if (!r.ok) { toast(r.message || r.code || "Assembly rejected."); return; }
    var a = r.assembly;
    var blockers = (a.blockers || []).map(function (x) { return "<li><b>" + esc(x.code) + "</b> · " + esc(x.message) + "</li>"; }).join("");
    var warnings = (a.warnings || []).map(function (x) { return "<li><b>" + esc(x.code) + "</b> · " + esc(x.message) + "</li>"; }).join("");
    var bindings = (a.bindings || []).map(function (x) { return "<li><code>" + esc(x.symbol) + "</code> · " + esc(x.fromModelId) + ":" + esc(x.fromPort) + " → " + esc(x.toModelId) + ":" + esc(x.toPort) + " · " + esc(x.status) + "</li>"; }).join("");
    var html = "<div class='muted'>" + esc(a.identity.id) + " · группа " + esc(a.group.id) + " · " + (a.ready ? "можно отправить как черновик" : "заблокирована") + "</div>" +
      "<div class='card' style='padding:10px;margin:8px 0'><div class='eyebrow'>БЛОКЕРЫ</div><ul>" + (blockers || "<li class='muted'>нет</li>") + "</ul><div class='eyebrow'>ПРЕДУПРЕЖДЕНИЯ</div><ul>" + (warnings || "<li class='muted'>нет</li>") + "</ul></div>" +
      "<div class='card' style='padding:10px;margin:8px 0'><div class='eyebrow'>ИНТЕРФЕЙСЫ</div><ul>" + (bindings || "<li class='muted'>нет</li>") + "</ul></div>" +
      "<pre style='white-space:pre-wrap;max-height:260px;overflow:auto'>" + esc(a.text || "") + "</pre>" +
      "<div style='display:flex;gap:8px;flex-wrap:wrap;margin-top:8px'><button class='btn ghost' data-act='bundle-assembly-export' data-id='" + esc(a.group.id) + "' type='button'>Export plan</button><button class='btn primary' data-act='bundle-assembly-send' data-id='" + esc(a.group.id) + "' type='button'" + (a.ready ? "" : " disabled") + ">Send group draft to Solver</button></div>";
    openModal("Сборка группы", "ASSEMBLY · " + (a.group.kind || "group"), html);
  }
  function sendBundleAssembly(groupId) {
    var st = bundleStatus(); if (!st || !U.BasisAssembly) return;
    var r = U.BasisAssembly.build(st.bundle, groupId);
    if (!r.ok) { toast(r.message || r.code || "Assembly rejected."); return; }
    var a = r.assembly;
    if (!a.ready) { toast("Group assembly is blocked: " + (a.blockers[0] && a.blockers[0].code || "blocked")); return; }
    if (!U.SolverHandoff) { toast("Solver handoff is not loaded."); return; }
    var res = U.SolverHandoff.offer(a.text, {
      source: "index", bundleId: st.bundle.identity && st.bundle.identity.id, topologyId: st.bundle.identity && st.bundle.identity.topologyId,
      groupId: a.group.id, assemblyId: a.identity.id, equations: "not-built",
      atlasNodeIds: a.group.atlasNodeIds || [], requirementIds: a.group.requirementIds || []
    });
    if (!res.ok) { toast(res.message || "Could not open Solver."); return; }
    location.href = "solver.html?from=stand-bundle";
  }
  function sendBundleDraft(id, memberId) {
    var st = bundleStatus(); if (!st) return;
    var m = U.StandBundle.model(st.bundle, id); if (!m) return;
    var d = U.StandBundle.draft(m, memberId);
    var text = d && d.text || "";
    if (!text.trim()) { toast("Draft is empty."); return; }
    if (!U.SolverHandoff) { toast("Solver handoff is not loaded."); return; }
    var res = U.SolverHandoff.offer(text, U.StandBundle.solverMeta(st.bundle, m, d));
    if (!res.ok) { toast(res.message || "Could not open Solver."); return; }
    location.href = "solver.html?from=stand-bundle";
  }
  function renderTab() {
    $$("#tabs [data-tab]").forEach(function (b) {
      var on = b.dataset.tab === State.tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
    var html = "";
    if (State.tab === "analysis") html = tabAnalysis();
    else if (State.tab === "plan") html = tabPlan();
    else if (State.tab === "spec") html = tabSpec();
    else if (State.tab === "validation") html = tabValidation();
    else if (State.tab === "dependencies") html = tabDependencies();
    else if (State.tab === "experiments") html = tabExperiments();
    else if (State.tab === "atlas") html = tabAtlas();
    else if (State.tab === "bundle") html = tabBundle();
    $("#tab-panel").innerHTML = html;
    if (State.tab === "spec") { var pre = $("#spec-pre"); if (pre) pre.textContent = JSON.stringify(buildSpec(), null, 2); }
  }
  function tabAnalysis() {
    var a = State.analysis, m = currentModel();
    if (!hasAnalysis()) {
      /* fallback-форма T(): ключа нет ни в одной из 29 локалей, и заводить его
         ради одного сообщения — значит раздувать DICT; T подставляет текст сам. */
      return "<h3>" + esc(modelLabel(m)) + "</h3><p class='muted'>" + esc(
        State.modelId
          ? T("app.noAnalysisYet", "Analysis is not ready for this model yet.")
          : T("app.noModelSelected", "No model is selected. Open a node from the atlas.")) + "</p>";
    }
    var rows = a.variables.map(function (v) {
      var range = v.domain ? fmtNum(v.domain.min, 2) + " … " + fmtNum(v.domain.max, 2) : (v.min != null ? fmtNum(v.min, 2) + " … " + fmtNum(v.max, 2) : "—");
      return "<tr><td class=\"mono\">" + esc(v.symbol) + "</td><td>" + esc((v.roles || []).join(", ")) + "</td><td>" + esc(v.dataType) + "</td><td class=\"mono\">" + esc(range) + "</td><td>" + esc(v.unit || "—") + "</td><td>" + esc(v.source) + "</td></tr>";
    }).join("");
    var exprs = a.expressions.map(function (e) { return '<div class="mono" style="margin:3px 0"><span class="pill cyan">' + esc(e.id) + "</span> " + esc(e.source) + "</div>"; }).join("");
    var warns = (a.warnings || []).map(function (w) { return '<div class="warnbox"><b>Warning</b> · ' + esc(w) + "</div>"; }).join("");
    var ass = (a.assumptions || []).map(function (w) { return '<div class="okbox">' + esc(w) + "</div>"; }).join("");
    return "<h3>" + esc(modelLabel(m)) + "</h3><p>" + esc((m && m.description) || "") + "</p>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 14px"><span class="pill cyan">' + esc(a.familyLabel) + '</span><span class="pill green">confidence ' + Math.round(a.confidence * 100) + '%</span><span class="pill">' + a.variables.length + ' variables</span><span class="pill">' + a.controls.length + ' controls</span></div>' +
      "<h4>Expressions</h4>" + (exprs || '<p class="mono">No expressions (data-driven model).</p>') +
      "<h4>Variables and roles</h4><table class=\"data-table\"><thead><tr><th>symbol</th><th>role</th><th>type</th><th>range</th><th>unit</th><th>source</th></tr></thead><tbody>" + rows + "</tbody></table>" +
      warns + ass;
  }
  function tabPlan() {
    var p = State.analysis.plan;
    function card(c, primary) {
      return '<div class="contract" style="margin-bottom:8px"><b>' + (primary ? T("app.primary") + " · " : T("app.secondary") + " · ") + esc(c.type) + "</b><div style=\"font-size:12px;color:var(--ink);margin-bottom:4px\">" + esc(c.title) + '</div><span>' + esc(c.why) + "</span></div>";
    }
    return "<h3>Visualization plan</h3><p>The planner selects a composition, not a single chart. It explains every choice from the model structure.</p>" +
      card(p.primary, true) + (p.secondary || []).map(function (c) { return card(c, false); }).join("") +
      "<h4>Explanation</h4>" + (p.explanation || []).map(function (e) { return "<p>· " + esc(e) + "</p>"; }).join("") +
      "<h4>Assumptions</h4>" + ((p.assumptions || []).length ? p.assumptions.map(function (e) { return '<div class="okbox">' + esc(e) + "</div>"; }).join("") : "<p>No extra assumptions.</p>") +
      "<h4>Warnings</h4>" + ((p.warnings || []).length ? p.warnings.map(function (e) { return '<div class="warnbox"><b>Warning</b> · ' + esc(e) + "</div>"; }).join("") : "<p>No warnings.</p>");
  }
  function tabSpec() {
    return '<h3>Scene specification</h3><p>The compiled specification is the contract between analysis, planner, compiler and renderer. It is exportable and reproducible.</p><div class="spec-actions"><button class="btn ghost" data-act="copy-spec">Copy JSON</button><button class="btn ghost" data-act="download-spec">Download .json</button></div><pre class="spec" id="spec-pre"></pre>';
  }
  function tabValidation() {
    var v = State.validation; if (!v) return "<h3>Validation</h3><p>No result.</p>";
    var checks = v.checks.map(function (c) { return '<div class="check ' + c.status + '"><span class="dot"></span><div><div class="ct">' + esc(c.label) + '</div><div class="cd">' + esc(c.detail) + "</div></div></div>"; }).join("");
    var samples = (State.result.samples || []).map(function (s) { return "<tr><td>" + esc(s.label) + "</td><td class=\"mono\">" + fmtNum(s.expected, 5) + "</td><td class=\"mono\">" + fmtNum(s.actual, 5) + "</td><td class=\"mono\">" + fmtNum(s.tolerance, 5) + "</td></tr>"; }).join("");
    var meta = State.result.meta || {};
    return '<h3>Validation</h3><div class="score-row"><div class="score-ring ' + v.status + '">' + Math.round(v.score * 100) + '%</div><div><div style="font-size:14px;color:var(--ink)">' + esc(v.summary) + '</div><div class="mono" style="font-size:9px;color:var(--dim);margin-top:4px">compute ' + (meta.computeMs || 0) + " ms · " + esc(State.analysis.family) + "</div></div></div>" + checks +
      "<h4>Reference samples</h4>" + (samples ? '<table class="data-table"><thead><tr><th>check</th><th>expected</th><th>actual</th><th>tolerance</th></tr></thead><tbody>' + samples + "</tbody></table>" : "<p>No reference samples declared.</p>");
  }
  function depGraphSVG() {
    var g = State.analysis.dependencyGraph, cols = { left: [], mid: [], right: [] };
    g.nodes.forEach(function (n) { if (n.type === "expression") cols.mid.push(n); else if (n.type === "output") cols.right.push(n); else cols.left.push(n); });
    var W = 760, rowH = 32, maxRows = Math.max(cols.left.length, cols.mid.length, cols.right.length), H = Math.max(180, maxRows * rowH + 30);
    var pos = {}, xs = { left: 20, mid: 300, right: 590 }, widths = { left: 180, mid: 180, right: 150 };
    ["left", "mid", "right"].forEach(function (k) {
      cols[k].forEach(function (n, i) { pos[n.id] = { x: xs[k], y: 18 + i * rowH, w: widths[k], h: 22, n: n }; });
    });
    var edges = g.edges.map(function (e) {
      var a = pos[e.from], b = pos[e.to]; if (!a || !b) return "";
      var x1 = a.x + a.w, y1 = a.y + 11, x2 = b.x, y2 = b.y + 11, mx = (x1 + x2) / 2;
      return '<path class="dep-edge ' + esc(e.kind) + '" d="M' + x1 + " " + y1 + " C" + mx + " " + y1 + " " + mx + " " + y2 + " " + x2 + " " + y2 + '"/>';
    }).join("");
    var nodes = Object.keys(pos).map(function (k) {
      var p = pos[k], n = p.n;
      return '<rect class="dep-node ' + esc(n.type) + '" x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" rx="3"/><text class="dep-label" x="' + (p.x + 7) + '" y="' + (p.y + 14) + '">' + esc(n.label) + "</text>";
    }).join("");
    return '<div class="dep-wrap"><svg class="dep-svg" viewBox="0 0 ' + W + " " + H + '">' + edges + nodes + "</svg></div>";
  }
  function tabDependencies() {
    return "<h3>Dependency graph</h3><p>Variables feed expressions; expressions produce outputs. The graph is extracted from the AST, not guessed.</p>" + depGraphSVG();
  }
  function tabExperiments() {
    var list = State.experiments.length ? State.experiments.map(function (e) {
      var m = U.Catalog.byId[e.modelId];
      var ps = Object.keys(e.params || {}).slice(0, 4).map(function (k) { return k + "=" + fmtNum(e.params[k], 2); }).join(" · ");
      return '<div class="exp-row"><div><div class="exp-name">' + esc(e.name) + '</div><div class="exp-meta">' + esc(m ? m.title : e.modelId) + " · " + esc(new Date(e.createdAt).toLocaleString()) + " · " + esc(ps) + '</div></div><div class="exp-actions"><button class="btn ghost" data-act="load-exp" data-id="' + esc(e.id) + '">Load</button><button class="btn ghost" data-act="set-a" data-id="' + esc(e.id) + '">A</button><button class="btn ghost" data-act="set-b" data-id="' + esc(e.id) + '">B</button><button class="btn ghost" data-act="del-exp" data-id="' + esc(e.id) + '">Delete</button></div></div>';
    }).join("") : '<div class="plan-only">No experiments yet. Move a slider, then save the current state.</div>';
    var compare = "";
    var A = findExp(State.compareA), B = findExp(State.compareB);
    if (A && B) {
      var keys = {}; Object.keys(A.params || {}).forEach(function (k) { keys[k] = 1; }); Object.keys(B.params || {}).forEach(function (k) { keys[k] = 1; });
      var rows = Object.keys(keys).map(function (k) { var a = A.params[k], b = B.params[k], d = (b - a); return "<tr><td class=\"mono\">" + esc(k) + "</td><td class=\"mono\">" + fmtNum(a, 4) + "</td><td class=\"mono\">" + fmtNum(b, 4) + "</td><td class=\"mono diff\">" + (isFinite(d) ? (d >= 0 ? "+" : "") + fmtNum(d, 4) : "—") + "</td></tr>"; }).join("");
      var ind = {};
      (A.indicators || []).forEach(function (x) { ind[x.label] = { a: x.value, unit: x.unit }; });
      (B.indicators || []).forEach(function (x) { ind[x.label] = Object.assign({}, ind[x.label] || {}, { b: x.value, unit: x.unit }); });
      var outRows = Object.keys(ind).map(function (k) {
        var x = ind[k], a = x.a, b = x.b, d = (isFinite(a) && isFinite(b)) ? b - a : null;
        var rel = d != null && a !== 0 ? (d / Math.abs(a) * 100) : null;
        return "<tr><td class=\"mono\">" + esc(k) + (x.unit ? " <span class=\"atlas-sub\">" + esc(x.unit) + "</span>" : "") + "</td><td class=\"mono\">" + fmtNum(a, 4) + "</td><td class=\"mono\">" + fmtNum(b, 4) + "</td><td class=\"mono diff\">" + (d == null ? "—" : (d >= 0 ? "+" : "") + fmtNum(d, 4)) + "</td><td class=\"mono diff\">" + (rel == null ? "—" : (rel >= 0 ? "+" : "") + rel.toFixed(1) + "%") + "</td></tr>";
      }).join("");
      var changed = Object.keys(keys).filter(function (k) { return isFinite(A.params[k]) && isFinite(B.params[k]) && Math.abs(B.params[k] - A.params[k]) > 1e-12; }).length;
      var mismatch = A.modelId !== B.modelId ? '<div class="plan-only">A and B are different models; compare outputs as hypotheses, not as a controlled experiment.</div>' : "";
      compare = '<h4>Compare A / B</h4>' + mismatch + '<div class="compare-grid"><div class="compare-card"><h4>A · ' + esc(A.name) + '</h4><div class="mono" style="font-size:10px;color:var(--dim)">' + esc(A.modelId) + ' · ' + changed + ' parameter(s) changed</div></div><div class="compare-card"><h4>B · ' + esc(B.name) + '</h4><div class="mono" style="font-size:10px;color:var(--dim)">' + esc(B.modelId) + (B.validation ? ' · validation ' + esc(B.validation.status) : "") + '</div></div></div>' +
        '<table class="data-table"><thead><tr><th>parameter</th><th>A</th><th>B</th><th>Δ</th></tr></thead><tbody>' + rows + "</tbody></table>" +
        (outRows ? '<h4>Outputs</h4><table class="data-table"><thead><tr><th>indicator</th><th>A</th><th>B</th><th>Δ</th><th>Δ%</th></tr></thead><tbody>' + outRows + "</tbody></table>" : "");
    }
    return '<h3>' + esc(T("experiments.title")) + '</h3><p>' + esc(T("experiments.lead")) + '</p><div class="exp-form"><input id="exp-name" placeholder="' + esc(T("experiments.name")) + '"/><button class="btn primary" data-act="save-exp">' + esc(T("experiments.save")) + '</button><button class="btn ghost" data-act="download-exp">' + esc(T("experiments.export")) + '</button><button class="btn ghost" data-act="download-audit">Audit package</button></div>' + list + compare;
  }
  function tabAtlas() {
    if (!U.AtlasImport) return "<h3>" + esc(T("atlas.title")) + "</h3><p>" + esc(T("atlas.lead")) + "</p>";
    var nodes = U.AtlasImport.list();
    var rows = nodes.map(function (n) {
      var modelId = U.AtlasImport.resolveModel(n);
      var model = modelId ? U.Catalog.byId[modelId] : null;
      var metrics = (n.metrics || []).slice(0, 3).map(function (m) { return m.label + " " + m.value + (m.unit ? " " + m.unit : ""); }).join(" · ");
      return '<tr><td><b>' + esc(n.label) + '</b><div class="atlas-sub">' + esc(n.subtitle || "") + '</div></td>' +
        '<td class="mono">' + esc((n.path || []).join(" / ")) + '</td>' +
        '<td>' + (model ? esc(model.title) : '<span class="pill warn">' + esc(T("atlas.noModels")) + '</span>') + '</td>' +
        '<td><span class="pill">' + esc(n.status || "demo") + '</span></td>' +
        '<td class="mono">' + esc(metrics) + '</td>' +
        '<td><button class="btn ghost" data-act="open-atlas" data-id="' + esc(n.id) + '">' + esc(T("atlas.open")) + '</button></td></tr>';
    }).join("");
    return "<h3>" + esc(T("atlas.title")) + "</h3><p>" + esc(T("atlas.lead")) + "</p>" +
      '<table class="data-table atlas-table"><thead><tr><th>' + esc(T("atlas.node")) + '</th><th>' + esc(T("atlas.path")) + '</th><th>' + esc(T("atlas.model")) + '</th><th>' + esc(T("atlas.status")) + '</th><th>' + esc(T("atlas.metrics")) + '</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function findExp(id) { return State.experiments.filter(function (e) { return e.id === id; })[0]; }

  /* ---------------- spec ---------------- */
  function buildBundleAudit() {
    if (!State.bundle || !U.StandBundle) return null;
    var st = bundleStatus();
    if (!st) return null;
    var assemblies = [];
    if (U.BasisAssembly) {
      (State.bundle.groups || []).forEach(function (g) {
        var a = U.BasisAssembly.build(State.bundle, g.id);
        if (a.ok) assemblies.push(U.BasisAssembly.summary(a.assembly));
        else assemblies.push({ groupId: g.id, ok: false, code: a.code, message: a.message });
      });
    }
    return {
      schema: "u3ve.stand.bundle-audit/1.0",
      bundle: { id: st.summary.id, digest: st.summary.digest, topologyId: st.summary.topologyId, models: st.summary.models, drafts: st.summary.drafts, groups: st.summary.groups, equations: st.summary.equations },
      evidence: U.StandBundle.readEvidence(),
      assemblies: assemblies
    };
  }
  function buildAuditPackage() {
    var m = currentModel();
    return {
      schema: "u3ve.stand.audit/1.0",
      generatedAt: new Date().toISOString(),
      product: "U3VE v26.0",
      model: { id: (m && m.id) || State.modelId, title: modelLabel(m), family: State.analysis ? State.analysis.family : null },
      params: clone(State.params),
      indicators: State.result ? State.result.indicators : [],
      validation: State.validation ? { score: State.validation.score, status: State.validation.status, checks: State.validation.checks } : null,
      spec: buildSpec(),
      experiments: clone(State.experiments),
      bundle: buildBundleAudit()
    };
  }

  function buildSpec() {
    var m = currentModel(), a = State.analysis, r = State.result, v = State.validation;
    /* Модель могла уйти из каталога (applyConfig.nodes.replace обнуляет modelId),
       а спецификация — контракт экспорта — обязана собираться и молчать честно:
       id берём из модели, иначе из State.modelId, иначе "unknown". Прошлый прямой
       чтение m.id падал с «Cannot read properties of undefined (reading 'id')» —
       его поймал только браузерный проб, см. tools/e2e.py V17.1. */
    var mid = (m && m.id) || State.modelId || "unknown";
    var mtitle = modelLabel(m);
    var geom = null;
    if (r && r.scene) {
      geom = {
        meshes: (r.scene.meshes || []).map(function (x) { return { vertices: x.vertices.length, faces: x.faces.length, colorMode: x.colorMode, opacity: x.opacity }; }),
        lines: (r.scene.lines || []).length, points: (r.scene.points || []).length, arrows: (r.scene.arrows || []).length,
        bounds: r.scene.bounds
      };
    }
    return {
      schemaVersion: "7.0", sceneId: "scene-" + mid, metadata: { title: mtitle, family: a.family, locale: State.locale, createdAt: new Date().toISOString() },
      sourceModel: { modelId: mid, version: (m && m.version) || "1.0" },
      mathematicalModel: {
        modelId: mid, family: a.family, expressions: a.expressions,
        variables: a.variables.map(function (x) { return { id: x.id, symbol: x.symbol, roles: x.roles, dataType: x.dataType, min: x.min, max: x.max, unit: x.unit, source: x.source }; }),
        dependencyGraph: a.dependencyGraph, assumptions: a.assumptions
      },
      visualizationPlan: a.plan, geometry: geom,
      presentation: State.presentation || null,
      chartBasis: U.ChartBasis ? U.ChartBasis.definitions : null,
      holoStyle: clone(State.holoStyle),
      axisBasis: clone(State.sim.basis), grid: clone(State.sim.grid),
      materials: [{ id: "hologram", type: "hologram", opacity: State.holoStyle.surfaceOpacity }, { id: "neon-wire", type: "wire" }],
      controls: a.controls, interactions: [{ type: "orbit" }, { type: "zoom" }, { type: "parameter-binding" }],
      camera: a.plan.camera, axes: r && r.scene ? r.scene.axes : null,
      legends: (r ? r.views : []).map(function (x) { return { view: x.id, title: x.title, type: x.type }; }),
      panels: (r ? r.views : []).map(function (x) { return { id: x.id, title: x.title, type: x.type }; }),
      animations: [{ type: "auto-rotate", enabled: State.autoRotate }],
      performance: r ? r.meta : {}, validation: v ? { score: v.score, status: v.status, checks: v.checks } : null,
      provenance: { generatedBy: "U3VE v26.0", runtime: "u3ve/26.0", timestamp: new Date().toISOString() }
    };
  }

  /* ---------------- experiments ---------------- */
  function saveExperiment() {
    var input = $("#exp-name"), name = (input && input.value.trim()) || T("experiments.defaultName", { n: State.experiments.length + 1 });
    var e = {
      id: "exp-" + Date.now().toString(36), name: name, modelId: State.modelId, params: clone(State.params),
      sim: State.analysis ? {
        cursor: State.sim.cursor, active: clone(State.sim.active),
        motion: clone(State.sim.motion), surfaceParam: State.sim.surfaceParam
      } : null,
      indicators: (State.result ? State.result.indicators.slice(0, 12) : []),
      family: State.analysis ? State.analysis.family : null,
      modelTitle: modelLabel(currentModel()),
      validation: State.validation ? { score: State.validation.score, status: State.validation.status } : null,
      createdAt: Date.now()
    };
    State.experiments.push(e); saveJSON(LS_EXP, State.experiments); renderTab(); toast(T("experiments.saved"));
  }
  function loadExperiment(id) {
    var e = findExp(id); if (!e) return;
    if (!U.Catalog.byId[e.modelId]) { toast(T("experiments.missing")); return; }
    selectModel(e.modelId, { silent: true });
    State.params = clone(e.params);
    if (e.sim) {
      if (e.sim.cursor != null) State.sim.cursor = e.sim.cursor;
      State.sim.active = clone(e.sim.active || {});
      State.sim.motion = clone(e.sim.motion || e.sim.axes || State.analysis.defaultMotion || {});
      State.sim.surfaceParam = e.sim.surfaceParam || State.analysis.surfaceParam;
      renderSimPanel(); renderControls();
    }
    syncControlValues(); compute(); toast(T("experiments.loaded", { name: e.name }));
  }
  function deleteExperiment(id) {
    State.experiments = State.experiments.filter(function (e) { return e.id !== id; });
    if (State.compareA === id) State.compareA = null; if (State.compareB === id) State.compareB = null;
    saveJSON(LS_EXP, State.experiments); renderTab();
  }

  /* ---------------- modal / toast ---------------- */
  function openModal(title, eyebrow, body) {
    $("#modal-title").textContent = title; $("#modal-eyebrow").textContent = eyebrow; $("#modal-body").innerHTML = body;
    $("#modal").classList.add("open"); $("#modal").setAttribute("aria-hidden", "false"); $("#modal-body").scrollTop = 0;
    if (U.A11y) U.A11y.trap($("#modal"), { onClose: closeModal });
  }
  function closeModal() {
    if (U.A11y) U.A11y.release($("#modal"));
    $("#modal").classList.remove("open"); $("#modal").setAttribute("aria-hidden", "true");
  }
  var toastTimer = null;
  function toast(msg) { var t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600); }

  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  /* ---------------- events ---------------- */
  /* ---------------- data fabric ---------------- */
  function normalizeDataset(input) {
    if (!input) throw new Error("Dataset is empty");
    var ds;
    if (typeof input === "string") ds = U.DataCore.fromAny(input);
    else if (input.schema === U.DataCore.SCHEMA) ds = U.DataCore.normalizeDataset(input);
    else if (input.dataset && input.dataset.schema === U.DataCore.SCHEMA) ds = U.DataCore.normalizeDataset(input.dataset);
    else if (input.model) ds = U.DataCore.fromAny(input.model);
    else ds = U.DataCore.fromJSON(input);
    if (ds && U.DataCore.validate) {
      ds.validation = U.DataCore.validate(ds);
      if (!ds.validation.ok) throw new Error("Dataset validation failed: " + ds.validation.errors[0].message);
    }
    return ds;
  }
  function datasetStatus(ds, extra) {
    var q = ds.quality || (U.DataCore ? U.DataCore.quality(ds) : null);
    var prov = ds.provenance || {};
    return Object.assign({
      provider: prov.provider || ds.source && ds.source.provider || "data",
      mode: prov.mode || ds.source && ds.source.mode || "snapshot",
      dataset: ds.id, title: ds.title,
      quality: q ? q.score : null, points: q ? q.points : 0,
      units: q ? q.units : [], fetchedAt: prov.fetchedAt || null
    }, extra || {});
  }
  function loadDataset(input, opts) {
    opts = opts || {};
    var ds = normalizeDataset(input);
    if (opts.mode === "bind" || opts.bind || opts.mapping) return bindDataset(ds, opts.mapping || opts.bind, opts);
    var modelId = opts.modelId || ("data-" + (ds.id || Date.now().toString(36)));
    var model = U.DataCore.toModel(ds, { id: modelId, node: opts.node || State.nodeId, title: opts.title || ds.title });
    model.datasetId = ds.id;
    addModel(model, { persist: false });
    State.dataset = ds;
    State.binding = opts.mapping || null;
    State.axisDomain = opts.axisDomain || null;
    selectModel(model.id, { silent: true, keepNode: true, keepData: true });
    State.dataset = ds;
    State.binding = opts.mapping || null;
    State.dataStatus = datasetStatus(ds);
    renderHeader();
    postToHost("u3ve:ack", { dataset: ds.id, model: model.id, title: ds.title, quality: State.dataStatus.quality });
    postToHost("u3ve:state", statePayload());
    return model;
  }
  function bindDataset(input, mapping, opts) {
    opts = opts || {};
    var ds = normalizeDataset(input);
    mapping = Object.assign({ mode: "overlay", series: null, target: null, timeMode: State.analysis && State.analysis.family === "sim" ? "hours" : "native" }, mapping || {});
    State.dataset = ds;
    State.binding = mapping;
    State.axisDomain = opts.axisDomain || State.axisDomain || null;
    if (mapping.params && U.Binding) {
      var calibrated = U.Binding.calibrate(U.Catalog.byId[State.modelId], ds, mapping);
      Object.keys(calibrated).forEach(function (id) { if (id in State.params) State.params[id] = calibrated[id]; });
      syncControlValues();
    }
    State.dataStatus = datasetStatus(ds, { binding: mapping });
    renderHeader();
    compute();
    postToHost("u3ve:ack", { dataset: ds.id, bound: true, model: State.modelId, quality: State.dataStatus.quality });
    postToHost("u3ve:state", statePayload());
    return ds;
  }
  function updateDatasetModel(ds, opts) {
    opts = opts || {};
    var model = U.Catalog.byId[opts.modelId || State.modelId];
    if (!model || model.family !== "data") return loadDataset(ds, opts);
    var next = U.DataCore.toModel(ds, { id: model.id, node: opts.node || State.nodeId, title: opts.title || ds.title });
    model.data = next.data;
    model.domain = next.domain;
    model.provenance = next.provenance;
    model.dataset = ds;
    model.datasetId = ds.id;
    model.title = opts.title || ds.title || model.title;
    State.dataset = ds;
    State.dataStatus = datasetStatus(ds);
    renderHeader();
    compute();
    return model;
  }
  function connectStream(config) {
    config = config || {};
    if (!U.Streams) throw new Error("U.Streams is not loaded");
    if (State.stream) { try { State.stream.stop(); } catch (e) {} State.stream = null; }
    var stream = U.Streams.create(Object.assign({}, config, { dataset: config.dataset || null }));
    State.stream = stream;
    stream.on("data", function (ds) {
      try {
        if (config.bind || config.mapping) bindDataset(ds, config.mapping || config.bind, { axisDomain: config.axisDomain });
        else updateDatasetModel(ds, { modelId: config.modelId });
      } catch (e) { postToHost("u3ve:error", { message: "Stream data: " + e.message }); }
    });
    stream.on("status", function (st) {
      if (State.dataset) State.dataset.stream = st;
      State.dataStatus = State.dataStatus || {};
      State.dataStatus.stream = st;
      renderHeader();
      postToHost("u3ve:dataStatus", { stream: st, dataset: State.dataset && State.dataset.id });
      postToHost("u3ve:state", statePayload());
    });
    stream.on("error", function (e) { postToHost("u3ve:error", { message: "Stream: " + (e && e.message ? e.message : e) }); });
    stream.start();
    renderHeader();
    return stream;
  }
  function disconnectStream() {
    if (State.stream) { try { State.stream.stop(); } catch (e) {} }
    State.stream = null;
    renderHeader();
    postToHost("u3ve:ack", { stream: "closed" });
    postToHost("u3ve:state", statePayload());
  }
  function setDataWindow(opts) {
    State.dataWindow = opts || null;
    if (State.dataset && U.DataCore) {
      State.dataset = U.DataCore.windowDataset(State.dataset, opts || {});
      if (State.binding) bindDataset(State.dataset, State.binding, {});
      else updateDatasetModel(State.dataset, { modelId: State.modelId });
    }
    return State.dataset;
  }
  function setAxisDomain(domain) {
    State.axisDomain = domain || null;
    compute();
    postToHost("u3ve:ack", { axisDomain: State.axisDomain });
    return State.axisDomain;
  }

  function bindGlobal() {
    $("#nodebar").addEventListener("click", function (e) {
      var b = e.target.closest("[data-node]"); if (b) selectNode(b.getAttribute("data-node"));
    });
    $("#nodebar").addEventListener("change", function (e) {
      var src = e.target.closest("[data-node-source]");
      if (src) {
        var v = src.value || "";
        if (v.indexOf("atlas:") === 0) selectAtlasNode(v.slice(6));
        else if (v.indexOf("base:") === 0) selectNode(v.slice(5));
        return;
      }
      var sel = e.target.closest("[data-node-model]"); if (sel) selectModel(sel.value, { keepNode: true });
    });
    $("#sim-panel").addEventListener("click", function (e) {
      var b = e.target.closest("[data-sim]");
      if (b) {
        var act = b.getAttribute("data-sim");
        if (act === "toggle") { if (State.sim.playing) { stopSim(); syncSimControls(); } else startSim(); }
        else if (act === "step") stepSim();
        else if (act === "reset") resetSim();
        return;
      }
      var d = e.target.closest("[data-driver]");
      if (d) {
        var id = d.getAttribute("data-driver");
        State.sim.active[id] = !(State.sim.active[id] !== false);
        renderSimPanel(); compute();
        return;
      }
      var tm = e.target.closest("[data-target-mode]");
      if (tm) {
        var ids = U.SimTargets ? U.SimTargets.ids(State.analysis) : [];
        var mode = tm.getAttribute("data-target-mode");
        if (mode === "all") State.sim.motion = U.SimTargets.setAll(State.sim.motion, ids, true);
        else if (mode === "none") State.sim.motion = U.SimTargets.setAll(State.sim.motion, ids, false);
        else State.sim.motion = U.SimTargets.invert(State.sim.motion, ids);
        renderSimPanel(); renderControls(); compute();
      }
    });
    $("#sim-panel").addEventListener("input", function (e) {
      var el = e.target;
      var hk = el.getAttribute("data-holo");
      if (hk) {
        State.holoStyle[hk] = parseFloat(el.value);
        applyHoloStyle();
        var hv = $("#holo-" + hk + "-val"); if (hv) hv.textContent = State.holoStyle[hk];
        return;
      }
      var gk = el.getAttribute("data-grid");
      if (gk) {
        State.sim.grid[gk] = parseInt(el.value, 10);
        var gv = $("#grid-" + gk + "-val"); if (gv) gv.textContent = State.sim.grid[gk];
        scheduleCompute();
        return;
      }
      if (el.getAttribute("data-sim") === "cursor") { State.sim.cursor = parseFloat(el.value); syncSimControls(); compute(); }
    });
    $("#sim-panel").addEventListener("change", function (e) {
      var el = e.target;
      var target = el.getAttribute("data-target");
      if (target) {
        State.sim.motion[target] = !!el.checked;
        renderSimPanel(); renderControls(); compute();
        return;
      }
      if (el.getAttribute("data-sim") === "speed") State.sim.speed = parseFloat(el.value);
      if (el.getAttribute("data-sim") === "sweep") { State.sim.sweep = el.value; State.sim.dir = 1; }
      if (el.getAttribute("data-sim") === "surface") { State.sim.surfaceParam = el.value; renderSimPanel(); compute(); }
      if (el.getAttribute("data-sim") === "baseline") { State.sim.compareBaseline = !!el.checked; compute(); }
    });
    $("#catalog").addEventListener("click", function (e) {
      var model = e.target.closest("[data-model]");
      if (model) { selectModel(model.getAttribute("data-model")); return; }
      var node = e.target.closest("[data-cat-node]");
      if (node) {
        var id = node.getAttribute("data-cat-node");
        var open = node.getAttribute("aria-expanded") === "true";
        State.catalog.openNodes[id] = !open;
        saveCatalogState(); renderCatalog(); return;
      }
      var fam = e.target.closest("[data-cat-family]");
      if (fam) {
        var key = fam.getAttribute("data-cat-family");
        var fOpen = fam.getAttribute("aria-expanded") === "true";
        State.catalog.openFamilies[key] = !fOpen;
        saveCatalogState(); renderCatalog(); return;
      }
      var fav = e.target.closest("[data-fav]");
      if (fav) {
        var fid = fav.getAttribute("data-fav"), list = State.catalog.favorites;
        var at = list.indexOf(fid);
        if (at >= 0) list.splice(at, 1); else list.push(fid);
        saveCatalogState(); renderCatalog(); return;
      }
      var formula = e.target.closest("[data-formula]");
      if (formula) {
        var mid = formula.getAttribute("data-formula");
        State.catalog.formulaOpen = State.catalog.formulaOpen === mid ? null : mid;
        renderCatalog();
      }
    });
    var catSearch = $("#catalog-search");
    if (catSearch) catSearch.addEventListener("input", function () {
      State.catalog.query = this.value; saveCatalogState(); renderCatalog();
    });
    var catFilters = $("#catalog-filters");
    if (catFilters) catFilters.addEventListener("click", function (e) {
      var b = e.target.closest("[data-filter]"); if (!b) return;
      State.catalog.filter = b.getAttribute("data-filter");
      saveCatalogState(); renderCatalog();
    });
    $("#controls").addEventListener("input", onControl);
    $("#controls").addEventListener("change", onControl);
    $("#controls").addEventListener("click", function (e) {
      var st = e.target.closest("[data-sim-toggle]");
      if (st) {
        var sid = st.getAttribute("data-sim-toggle");
        State.sim.motion[sid] = !(State.sim.motion[sid] === true);
        renderControls(); renderSimPanel(); compute();
        return;
      }
      if (e.target.id === "adv-toggle") { State.advancedOpen = !State.advancedOpen; renderControls(); }
    });
    var basisHost = $("#basis-panel");
    if (basisHost) basisHost.addEventListener("change", function (e) {
      var b = e.target.closest("[data-basis]"); if (!b) return;
      State.sim.basis = State.sim.basis || {};
      State.sim.basis[b.getAttribute("data-basis")] = b.value;
      renderBasisPanel(); compute();
    });
    if (basisHost) basisHost.addEventListener("click", function (e) {
      if (e.target.closest("[data-basis-reset]")) { State.sim.basis = null; renderBasisPanel(); compute(); }
    });
    var localeSel = $("#locale-select");
    if (localeSel) localeSel.addEventListener("change", function () { setLocale(localeSel.value); });
    var focusBtn = $("#btn-focus");
    if (focusBtn) focusBtn.addEventListener("click", function () { toggleFocus(); });
    var inspector = $(".inspector");
    if (inspector) inspector.addEventListener("click", function (e) {
      var ct = e.target.closest("[data-card-toggle]");
      if (ct) {
        var k = ct.getAttribute("data-card-toggle");
        State.ui[k + "Collapsed"] = !State.ui[k + "Collapsed"];
        applyCardState();
        return;
      }
      var co = e.target.closest("[data-card-order]");
      if (co) { State.ui.paramsFirst = !State.ui.paramsFirst; applyCardState(); }
    });
    var ws = $(".workspace");
    if (ws) ws.addEventListener("scroll", debounce(function () {
      if (State.embed || document.body.classList.contains("stage-focus")) return;
      document.body.classList.toggle("sim-compact", ws.scrollTop > 220);
    }, 80));
    $("#tabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-tab]");
      if (!b) return;
      State.tab = b.getAttribute("data-tab"); renderTab();
      var panel = $("#tab-panel");
      if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#tabs").addEventListener("keydown", function (e) {
      var tabs = $$("#tabs [data-tab]").filter(function (b) { return b.style.display !== "none"; });
      var at = tabs.indexOf(document.activeElement);
      if (at < 0) return;
      var next = null;
      if (e.key === "ArrowRight") next = tabs[(at + 1) % tabs.length];
      else if (e.key === "ArrowLeft") next = tabs[(at - 1 + tabs.length) % tabs.length];
      else if (e.key === "Home") next = tabs[0];
      else if (e.key === "End") next = tabs[tabs.length - 1];
      if (!next) return;
      e.preventDefault();
      next.focus();
      State.tab = next.getAttribute("data-tab");
      renderTab();
    });
    $("#tab-panel").addEventListener("change", function (e) {
      if (e.target && e.target.id === "bundle-file") loadBundleFile(e.target.files && e.target.files[0]);
    });
    $("#tab-panel").addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return;
      var act = b.getAttribute("data-act"), id = b.getAttribute("data-id");
      if (act === "save-exp") saveExperiment();
      else if (act === "load-exp") loadExperiment(id);
      else if (act === "del-exp") deleteExperiment(id);
      else if (act === "set-a") { State.compareA = id; renderTab(); }
      else if (act === "set-b") { State.compareB = id; renderTab(); }
      else if (act === "download-exp") download("u3ve-experiments.json", JSON.stringify(State.experiments, null, 2));
      else if (act === "download-audit") download("u3ve-stand-audit.json", JSON.stringify(buildAuditPackage(), null, 2));
      else if (act === "copy-spec") { navigator.clipboard && navigator.clipboard.writeText($("#spec-pre").textContent); toast(T("experiments.copied")); }
      else if (act === "download-spec") download("u3ve-scene-" + State.modelId + ".json", JSON.stringify(buildSpec(), null, 2));
      else if (act === "open-atlas") openAtlasNode(id);
      else if (act === "bundle-load") { var bf = $("#bundle-file"); if (bf) bf.click(); }
      else if (act === "bundle-clear") { if (U.StandBundle) U.StandBundle.clear(); State.bundle = null; renderTab(); }
      else if (act === "bundle-export") { var bs = bundleStatus(); if (bs) download("u3ve-model-bundle.json", JSON.stringify(bs.bundle, null, 2)); }
      else if (act === "bundle-audit") download("u3ve-stand-audit.json", JSON.stringify(buildAuditPackage(), null, 2));
      else if (act === "bundle-model") openBundleModel(id);
      else if (act === "bundle-assemble") openBundleAssembly(id);
      else if (act === "bundle-assembly-send") sendBundleAssembly(id);
      else if (act === "bundle-assembly-export") { var as = bundleStatus(); var ar = as && U.BasisAssembly ? U.BasisAssembly.build(as.bundle, id) : null; if (ar && ar.ok) download("u3ve-model-assembly.json", JSON.stringify(ar.assembly, null, 2)); else if (ar) toast(ar.message || ar.code || "Assembly rejected."); }
      else if (act === "bundle-send") sendBundleDraft(id, b.getAttribute("data-member"));
    });
    $$("#stage-controls [data-mode]").forEach(function (b) {
      b.addEventListener("click", function () {
        State.mode = b.getAttribute("data-mode");
        $$("#stage-controls [data-mode]").forEach(function (x) { x.classList.toggle("active", x === b); });
        if (State.scene3d) State.scene3d.setMode(State.mode);
        if (State.holo3d) State.holo3d.setMode(State.mode);
      });
    });
    var holoSelect = $("#holo-model-select");
    if (holoSelect) holoSelect.addEventListener("change", function () {
      if (holoSelect.value && holoSelect.value !== State.modelId) selectModel(holoSelect.value, { keepNode: true });
    });
    $("#btn-auto").classList.toggle("active", State.autoRotate);
    $("#btn-auto").setAttribute("aria-pressed", State.autoRotate ? "true" : "false");
    $("#btn-auto").addEventListener("click", function () { State.autoRotate = !State.autoRotate; $("#btn-auto").classList.toggle("active", State.autoRotate); $("#btn-auto").setAttribute("aria-pressed", State.autoRotate ? "true" : "false"); if (State.scene3d) State.scene3d.setAuto(State.autoRotate); if (State.holo3d) State.holo3d.setAuto(State.autoRotate); });
    $("#btn-reset-cam").addEventListener("click", function () { if (State.scene3d) State.scene3d.reset(); if (State.holo3d) State.holo3d.reset(); });
    $("#btn-reset").addEventListener("click", function () {
      State.analysis.parameters.forEach(function (p) { State.params[p.id] = p.defaultValue; });
      initSim(U.Catalog.byId[State.modelId]); renderSimPanel(); syncControlValues(); compute(); toast(T("experiments.reset"));
    });
    $("#btn-save").addEventListener("click", function () { State.tab = "experiments"; renderTab(); var i = $("#exp-name"); if (i) i.focus(); });
    $("#btn-export").addEventListener("click", function () { download("u3ve-scene-" + State.modelId + ".json", JSON.stringify(buildSpec(), null, 2)); });
    if ($("#btn-solver")) $("#btn-solver").addEventListener("click", openSolver);
    if ($("#nav-solver")) $("#nav-solver").addEventListener("click", function (e) { e.preventDefault(); openSolver(); });
    $("#btn-compose").addEventListener("click", function () { if (U.Composer) U.Composer.open(); });
    $("#btn-support").addEventListener("click", function () { if (U.Composer) U.Composer.support(); });
    $("#btn-arch").addEventListener("click", function () { if (U.Composer) U.Composer.architecture(); });
    $("#modal").addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) { closeModal(); return; }
      var b = e.target.closest("[data-act]");
      if (b && b.getAttribute("data-act") === "bundle-send") sendBundleDraft(b.getAttribute("data-id"), b.getAttribute("data-member"));
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (document.body.classList.contains("stage-focus")) { toggleFocus(false); return; }
        closeModal();
      }
      var tag = (e.target.tagName || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable;
      if ((e.key === "f" || e.key === "F") && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); toggleFocus();
      }
    });
    document.addEventListener("keydown", function (e) {
      var tag = (e.target.tagName || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        var search = $("#catalog-search");
        if (search) { search.focus(); search.select(); }
        return;
      }
      if (e.key === "Escape" && (e.target.id === "catalog-search" || State.catalog.query)) {
        State.catalog.query = ""; saveCatalogState(); renderCatalog(); return;
      }
      var items = $$("#catalog .catalog-item");
      if (!items.length) return;
      var idx = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(items.length - 1, idx + 1)].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); items[Math.max(0, idx - 1)].focus(); }
      else if (e.key === "Home" && idx >= 0) { e.preventDefault(); items[0].focus(); }
      else if (e.key === "End" && idx >= 0) { e.preventDefault(); items[items.length - 1].focus(); }
    });
    window.addEventListener("resize", debounce(function () {
      if (State.result) { renderStage(); renderViews(); }
    }, 160));
    window.addEventListener("hashchange", function () {
      var r = routeState();
      if (r.node && r.node !== State.nodeId) selectNode(r.node);
      else if (r.model && r.model !== State.modelId && U.Catalog.byId[r.model]) selectModel(r.model, { silent: true, keepNode: true });
    });
    window.addEventListener("message", function (e) {
      if (window.parent === window) return;
      if (e.source !== window.parent) return;
      var expected = safeOrigin(State.origin);
      if (!expected || e.origin !== expected) return;
      var d = e.data || {}; if (!d.type) return;
      var p = d.payload || {};
      if (d.type === "u3ve:applyConfig") applyConfig(p);
      else if (d.type === "u3ve:setModels" && p.models) applyConfig({ models: p.models, modelsMode: p.mode, include: p.include });
      else if (d.type === "u3ve:setRegistry" && p.nodes) {
        U.Nodes.replace(p.nodes, { defaultNode: p.defaultNode });
        State.nodeId = U.Nodes.defaultNode; State.modelId = null;
        renderNodes(); renderCatalog();
        if (U.Nodes.byId[State.nodeId]) selectNode(State.nodeId, { silent: true });
        else { renderHeader(); renderSimPanel(); }
        postToHost("u3ve:ack", { registry: true, nodes: U.Nodes.list.length });
        postToHost("u3ve:state", statePayload());
      } else if (d.type === "u3ve:setLocale") {
        setLocale(p.locale || p.lang || "en", { persist: false });
        postToHost("u3ve:ack", { locale: State.locale });
      } else if (d.type === "u3ve:setBasis" && p.basis) {
        State.sim.basis = { x: p.basis.x, y: p.basis.y, z: p.basis.z };
        renderBasisPanel(); compute();
      } else if (d.type === "u3ve:setGrid" && p.grid) {
        Object.keys(State.sim.grid).forEach(function (k) { if (p.grid[k] != null) State.sim.grid[k] = p.grid[k]; });
        renderSimPanel(); compute();
      } else if (d.type === "u3ve:setFocus") {
        toggleFocus(!!p.on);
        postToHost("u3ve:ack", { focus: document.body.classList.contains("stage-focus") });
      } else if (d.type === "u3ve:setUi" && p.ui) {
        Object.keys(State.ui).forEach(function (k) { if (p.ui[k] != null) State.ui[k] = !!p.ui[k]; });
        applyCardState(); postToHost("u3ve:ack", { ui: clone(State.ui) });
      } else if (d.type === "u3ve:setFeatures") {
        applyFeatures(p); renderTab(); postToHost("u3ve:ack", { features: true }); postToHost("u3ve:state", statePayload());
      } else if (d.type === "u3ve:setTheme") {
        applyTheme(p); postToHost("u3ve:ack", { theme: true });
      } else if (d.type === "u3ve:setBrand") {
        applyBrand(p); postToHost("u3ve:ack", { brand: true });
      } else if (d.type === "u3ve:setStart") {
        applyStart(p); postToHost("u3ve:state", statePayload());
      } else if (d.type === "u3ve:setNode" && p.node) selectNode(p.node);
      else if (d.type === "u3ve:setAtlasNode" && p.id) selectAtlasNode(p.id);
      else if (d.type === "u3ve:setModel" && p.model) {
        if (p.node && U.Nodes.byId[p.node]) State.nodeId = p.node;
        selectModel(p.model, { silent: true, keepNode: true });
      } else if (d.type === "u3ve:setParams" && p.params) {
        Object.keys(p.params).forEach(function (k) { if (k in State.params) State.params[k] = p.params[k]; });
        syncControlValues(); compute();
      } else if (d.type === "u3ve:setParam" && p.id && p.id in State.params) {
        State.params[p.id] = p.value; syncControlValues(); compute();
      } else if (d.type === "u3ve:setMotion" && p.motion) {
        Object.keys(p.motion).forEach(function (k) { if (k in State.params) State.sim.motion[k] = !!p.motion[k]; });
        renderControls(); renderSimPanel(); compute();
      } else if (d.type === "u3ve:setSurfaceParam" && p.id && p.id in State.params) {
        State.sim.surfaceParam = p.id; renderSimPanel(); compute();
      } else if (d.type === "u3ve:setDriver" && p.id) {
        State.sim.active[p.id] = !!p.active; renderSimPanel(); compute();
      } else if (d.type === "u3ve:ingest") {
        try {
          if (!U.Ingest) throw new Error(T("app.ingestMissing"));
          var ing = U.Ingest.analyze(p.text || "", { name: p.name || "", title: p.title || "" });
          var ingModels = (ing.candidates || []).map(function (c) { return U.Ingest.toModel(c); });
          if (p.create !== false) ingModels.forEach(function (m) { addModel(m, { persist: false }); });
          postToHost("u3ve:ingested", {
            ok: ing.ok, format: ing.format, confidence: ing.confidence,
            assumptions: ing.assumptions || [], needsReview: !!ing.needsReview,
            diagnostics: ing.diagnostics,
            candidates: ingModels.map(function (m) {
              return { id: m.id, title: m.title, family: m.family, confidence: m.ingest && m.ingest.confidence };
            })
          });
          if (p.create !== false && ingModels[0]) selectModel(ingModels[0].id, { silent: true, keepNode: true });
        } catch (err) { postToHost("u3ve:error", { message: T("app.ingestPrefix", { message: err.message }) }); }
      } else if (d.type === "u3ve:loadModel" && p.model) {
        try {
          if (p.model.provenance) {
            var prov = p.model.provenance;
            State.dataStatus = Object.assign({}, prov, {
              quality: prov.quality && prov.quality.score != null ? prov.quality.score : prov.quality
            });
          }
          if (p.presentation) State.presentationOverride = p.presentation;
          addModel(p.model, { persist: false });
          selectModel(p.model.id, { silent: true, keepNode: true });
          if (p.node && U.Nodes.byId[p.node]) {
            State.nodeId = p.node; updateStatus(); renderCatalog(); renderNodes();
          }
          renderHeader();
          postToHost("u3ve:state", statePayload());
          postToHost("u3ve:ack", { model: p.model.id, title: p.model.title });
        } catch (err) { postToHost("u3ve:error", { message: err.message }); toast(T("app.modelRejected", { message: err.message })); }
      } else if (d.type === "u3ve:loadDataset") {
        try { loadDataset(p.dataset || p, p); }
        catch (err) { postToHost("u3ve:error", { message: "Dataset: " + err.message }); }
      } else if (d.type === "u3ve:updateDataset") {
        try { updateDatasetModel(p.dataset || p, p); postToHost("u3ve:ack", { dataset: State.dataset && State.dataset.id, updated: true }); }
        catch (err) { postToHost("u3ve:error", { message: "Dataset update: " + err.message }); }
      } else if (d.type === "u3ve:bindDataset") {
        try { bindDataset(p.dataset || p, p.mapping || p.bind, p); }
        catch (err) { postToHost("u3ve:error", { message: "Binding: " + err.message }); }
      } else if (d.type === "u3ve:connectStream") {
        try { connectStream(p); }
        catch (err) { postToHost("u3ve:error", { message: "Stream: " + err.message }); }
      } else if (d.type === "u3ve:disconnectStream") {
        disconnectStream();
      } else if (d.type === "u3ve:setDataWindow") {
        setDataWindow(p.window || p);
        postToHost("u3ve:ack", { dataWindow: State.dataWindow });
      } else if (d.type === "u3ve:setAxisDomain") {
        setAxisDomain(p.domain || p.axisDomain || p);
      } else if (d.type === "u3ve:setContext") {
        State.context = p.context || ""; State.treeNode = p.treeNode || ""; renderHeader(); renderStage(); postToHost("u3ve:state", statePayload());
      } else if (d.type === "u3ve:setPresentation") {
        State.presentationOverride = p.presentation || {};
        if (p.modelIds) State.presentationOverride.modelIds = p.modelIds;
        if (p.treeNode) State.treeNode = p.treeNode;
        renderStage(); postToHost("u3ve:state", statePayload());
      } else if (d.type === "u3ve:setDataStatus") {
        State.dataStatus = p; renderHeader(); postToHost("u3ve:state", statePayload());
      } else if (d.type === "u3ve:requestState") {
        postToHost("u3ve:state", statePayload());
      } else if (d.type === "u3ve:play") startSim();
      else if (d.type === "u3ve:pause") { stopSim(); syncSimControls(); }
      else if (d.type === "u3ve:reset") resetSim();
    });
  }
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }

  /* ---------------- init ---------------- */
  function init() {
    loadCustom();
    var route = routeState();
    State.embed = route.embed;
    /* An embedded stand is normally same-origin; defaulting to the page origin
       keeps host messages from every other window out. Cross-origin hosts pass
       `origin=` explicitly, as INTEGRATION.md already requires. There is no
       wildcard fallback: without a concrete origin the host channel stays closed. */
    State.origin = safeOrigin(route.origin) || safeOrigin(window.U3VE_CONFIG && window.U3VE_CONFIG.origin) ||
      safeOrigin(window.location && window.location.origin);
    var savedLocale = U.I18N ? U.I18N.detect("en") : "en";
    try { savedLocale = U.I18N ? U.I18N.detect("en") : (localStorage.getItem("u3ve.locale") || "en"); } catch (e) {}
    if (U.I18N) U.I18N.populateSelect($("#locale-select"));
    setLocale(route.locale || (window.U3VE_CONFIG && window.U3VE_CONFIG.locale) || savedLocale, { persist: true, post: false });
    if (U.I18N) U.I18N.watchStorage(function (code) { setLocale(code, { persist: false, url: false }); });
    if (State.embed) document.body.classList.add("embed");
    if (route.catalog) document.body.classList.add("show-catalog");
    if (route.tab && ["analysis", "plan", "spec", "validation", "dependencies", "experiments", "atlas", "bundle"].indexOf(route.tab) >= 0) State.tab = route.tab;
    if (U.Nodes && U.Nodes.byId[route.node]) State.nodeId = route.node;
    State.scene3d = new Scene3D($("#scene3d"), { auto: true });
    try { State.holo3d = window.Holo3D ? new Holo3D($("#holo3d"), { auto: true }) : null; }
    catch (e) { State.holo3d = null; if (window.console) console.error("HOLO INIT", e); }
    bindGlobal(); applyCardState(); updateStatus(); renderCatalog(); renderNodes();
    var models = nodeModels(State.nodeId);
    var node = U.Nodes && U.Nodes.byId[State.nodeId];
    var id = route.model && U.Catalog.byId[route.model] ? route.model : ((node && node.defaultModel) || (models[0] && models[0].id));
    $("#btn-auto").classList.add("active");
    $$("#stage-controls [data-mode]").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-mode") === "solid"); });
    State.treeNode = route.treeNode || "";
    State.atlasNodeId = route.treeNode || "";
    var routeAtlas = State.treeNode && U.AtlasImport ? U.AtlasImport.byId(State.treeNode) : null;
    State.context = route.context || (routeAtlas ? routeAtlas.label : "");
    postToHost("u3ve:ready", {
      version: "26.0", schemaVersion: "13.0", locale: State.locale,
      context: State.context, treeNode: State.treeNode, node: State.nodeId,
      nodes: U.Nodes ? U.Nodes.list.map(function (n) {
        var list = nodeModels(n.id);
        return { id: n.id, title: n.title, models: list.length, modelIds: list.map(function (m) { return m.id; }) };
      }) : [],
      atlas: U.AtlasImport ? U.AtlasImport.list().map(function (n) {
        return { id: n.id, label: n.label, modelNode: n.modelNode, model: U.AtlasImport.resolveModel(n), status: n.status };
      }) : []
    });
    if (U.StandBundle) {
      var br = U.StandBundle.read();
      if (br.ok) State.bundle = br.bundle;
    }
    consumeBundleEvidence();
    selectModel(id, { silent: true, node: State.nodeId });
    applyCardState(); renderBasisPanel();
  }

  U.App = {
    state: State, selectModel: selectModel, selectNode: selectNode, compute: compute,
    renderAll: function () { renderNodes(); renderHeader(); renderControls(); renderSimPanel(); compute(); },
    addModel: addModel, persistCustom: persistCustom, openModal: openModal, closeModal: closeModal, toast: toast,
    fmtNum: fmtNum, fmtVal: fmtVal, esc: esc, clone: clone, download: download, renderCatalog: renderCatalog,
    updateStatus: updateStatus, renderSimPanel: renderSimPanel, startSim: startSim, stopSim: stopSim,
    statePayload: statePayload, postToHost: postToHost,
    applyConfig: applyConfig, applyFeatures: applyFeatures, applyTheme: applyTheme,
    applyBrand: applyBrand, applyStart: applyStart, setLocale: setLocale, toggleFocus: toggleFocus,
    selectAtlasNode: selectAtlasNode, openAtlasNode: openAtlasNode, renderBasisPanel: renderBasisPanel,
    applyCardState: applyCardState,
    loadDataset: loadDataset, bindDataset: bindDataset, connectStream: connectStream,
    disconnectStream: disconnectStream, setDataWindow: setDataWindow, setAxisDomain: setAxisDomain,
    updateDatasetModel: updateDatasetModel
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(window);

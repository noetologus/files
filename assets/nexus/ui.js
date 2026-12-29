/* U3VE Nexus UI. The UI is a thin controller: assembly, structure, DAE,
   provenance and uncertainty live in the modules. */
(function (global) {
  "use strict";
  var U = global.U3VE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(v, d) {
    if (typeof v !== "number" || !isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return (v / 1e3).toFixed(1) + "k";
    if (a !== 0 && a < 0.01) return v.toExponential(2);
    return v.toFixed(d == null ? 2 : d);
  }
  /* One equation renderer for every surface (INV-TEX). TeX from the fragment bank wins;
     otherwise the shared AST printer produces TeX; if neither works the raw text is shown,
     escaped. An equation must never disappear because rendering failed. */
  function eqHtml(lhs, rel, rhs, tex, opts) {
    var Tex = U && U.Tex;
    var o = opts || {};
    if (Tex && typeof Tex.formula === "function") {
      try {
        var out = Tex.formula(lhs, rel, rhs, { tex: tex || "", display: !!o.display, plain: false });
        if (out && out.trim()) return out;
      } catch (e) { /* fall through to text */ }
    }
    var raw = [lhs, rel, rhs].filter(function (v) { return v !== "" && v != null; }).join(" ").replace(/\s+/g, " ").trim();
    return "<code class=\"tex-raw\">" + esc(raw) + "</code>";
  }
  function toast(msg) {
    var t = $("#nexus-toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._timer); t._timer = setTimeout(function () { t.classList.remove("show"); }, 2800);
  }
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }
  var state = {
    model: null, system: null, structure: null, result: null, conflicts: null,
    selected: null, pending: null, tab: "model", extraction: null, sensitivity: null, uncertainty: null,
    drag: null, timer: null
  };

  function init() {
    var preset = $("#nexus-preset");
    preset.innerHTML = U.NexusPresets.list().map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.label) + "</option>"; }).join("");
    renderPalette();
    bind();
    var requested = new URLSearchParams(global.location.search).get("preset");
    loadPreset(requested || "nl-2030");
  }
  function bind() {
    $("#nexus-load").addEventListener("click", function () { loadPreset($("#nexus-preset").value); });
    $("#nexus-solve").addEventListener("click", function () {
      solve(); renderAll();
      /* The user's report was "Solve does not work". It did: residual came back ~1e-7.
         What failed was that 06 · RESULT sat below the fold of a clipped page, so the
         action produced no visible consequence (INV-SCROLL-3: an action shows its result). */
      var ok = !!(state.result && state.result.ok);
      var host = $("#nexus-result-panel") || document.querySelector('[aria-labelledby="nexus-result-title"]');
      if (host && host.scrollIntoView) host.scrollIntoView({ block: "nearest", behavior: "smooth" });
      toast(ok ? ("solved · " + state.system.equations.length + " equations · residual " + state.result.maxResidual.toExponential(2))
               : (state.result && state.result.error) || "not solved — see status");
    });
    var wb = $("#nexus-workbench");
    if (wb) wb.addEventListener("click", sendToWorkbench);
    /* v32.5 §5: data-action hooks that the delegated shell/crawl can see */
    document.addEventListener("click", function (ev) {
      var ta = ev.target && ev.target.closest ? ev.target.closest("[data-action]") : null;
      if (!ta) return;
      var act = ta.getAttribute("data-action");
      if (act === "solve-nexus") { var b = $("#nexus-solve"); if (b) b.click(); return; }
      if (act === "tidy-graph") { var c = $("#nexus-tidy"); if (c) c.click(); return; }
    });
    $("#nexus-export").addEventListener("click", exportJSON);
    $("#nexus-delete").addEventListener("click", deleteSelected);
    var tidy = $("#nexus-tidy");
    if (tidy) tidy.addEventListener("click", function () { autoLayout(state.model); renderGraph(); toast("Graph laid out by dependency depth"); });
    $("#nexus-extract").addEventListener("click", extractText);
    $("#nexus-clear-text").addEventListener("click", function () { $("#nexus-text").value = ""; $("#nexus-extract-result").innerHTML = ""; state.extraction = null; });
    $$(".nexus-tab").forEach(function (b) {
      b.addEventListener("click", function () { selectTab(b); });
    });
    bindTabKeys();
    ["t0", "t1", "dt", "tol"].forEach(function (k) {
      var el = $("#nexus-" + k);
      el.addEventListener("change", function () {
        var v = parseFloat(el.value);
        if (!isFinite(v)) return;
        if (k === "t0") state.model.options.t0 = v;
        if (k === "t1") state.model.options.t1 = v;
        if (k === "dt") state.model.options.dt = Math.max(0.01, v);
        if (k === "tol") state.model.options.tolerance = Math.max(1e-12, v);
        solve(); renderAll();
      });
    });
    global.addEventListener("resize", function () { drawEdges(); });
  }

  /* v32.4 §3.1: the graph travels to the Workbench, not an empty page. The seed
     is the whole typed model; the Workbench turns it into a new project once. */
  function sendToWorkbench(ev) {
    if (!state.model) return;
    if (ev) ev.preventDefault();
    try {
      global.localStorage.setItem("u3ve.workbench.seed", JSON.stringify({
        schema: "u3ve.workbench-seed/1.0", source: "nexus", at: Date.now(),
        title: (state.model && state.model.title) || "Nexus model",
        snapshot: JSON.parse(U.NexusIR.toJSON(state.model))
      }));
    } catch (e) { /* navigation still happens below */ }
    global.location.href = "workbench.html?from=nexus&seed=1";
  }

  function loadPreset(id) {
    state.model = U.NexusPresets.get(id);
    autoLayout(state.model);
    $("#nexus-preset").value = state.model.id;
    state.selected = null; state.pending = null; state.sensitivity = null; state.uncertainty = null; state.extraction = null;
    var er = $("#nexus-extract-result"); if (er) er.innerHTML = "";
    $("#nexus-t0").value = state.model.options.t0;
    $("#nexus-t1").value = state.model.options.t1;
    $("#nexus-dt").value = state.model.options.dt;
    $("#nexus-tol").value = state.model.options.tolerance;
    solve();
    renderAll();
  }
  function solve() {
    if (!state.model) return;
    state.system = U.NexusAssembler.assemble(state.model);
    state.structure = U.NexusStructure.analyze(state.system);
    state.conflicts = U.NexusConflicts.detect(state.system, state.structure);
    var errors = state.system.diagnostics.filter(function (d) { return d.severity === "error"; });
    if (errors.length || !state.structure.square) {
      state.result = null;
      setStatus(errors.length ? errors.length + " assembly error(s)" : "structure is not square", errors.length ? "bad" : "warn");
      return;
    }
    state.result = U.NexusDAE.solve(state.system, {});
    if (state.result.ok) setStatus("solved · " + state.system.equations.length + " eq · residual " + fmt(state.result.maxResidual, 8), "good");
    else setStatus("solver: " + state.result.error, "bad");
  }
  function setStatus(text, kind) {
    var el = $("#nexus-status"); el.textContent = text;
    el.className = kind === "good" ? "nexus-tag good" : kind === "warn" ? "nexus-tag warn" : kind === "bad" ? "nexus-tag bad" : "nexus-tag";
  }
  function renderAll() {
    renderPresetDesc();
    renderGraph();
    renderDatasets();
    renderTabs();
    renderInspector();
    renderResults();
  }
  function renderPresetDesc() {
    var p = U.NexusPresets.presets.filter(function (x) { return x.id === state.model.id; })[0];
    $("#nexus-preset-desc").innerHTML = p ? "<b>" + esc(p.label) + "</b> · " + esc(p.description) : "";
  }
  /* One owner for the inspector tab selection: class, ARIA and roving tabindex
     move together (L3, R-5.6). */
  function selectTab(button) {
    if (!button) return;
    state.tab = button.getAttribute("data-tab");
    renderTabs();
    renderInspector();
  }

  /* L3 (R-5.6): arrows/Home/End walk the tablist, moving focus and selection. */
  function bindTabKeys() {
    var bar = document.querySelector(".nexus-tabs");
    if (!bar) return;
    bar.addEventListener("keydown", function (ev) {
      var list = Array.prototype.slice.call(bar.querySelectorAll("[data-tab]"));
      var at = list.indexOf(document.activeElement);
      if (at < 0) return;
      var next = null;
      if (ev.key === "ArrowRight") next = list[(at + 1) % list.length];
      else if (ev.key === "ArrowLeft") next = list[(at - 1 + list.length) % list.length];
      else if (ev.key === "Home") next = list[0];
      else if (ev.key === "End") next = list[list.length - 1];
      if (!next) return;
      ev.preventDefault();
      selectTab(next);
      next.focus();
    });
  }

  function renderTabs() {
    $$(".nexus-tab").forEach(function (b) {
      var on = b.getAttribute("data-tab") === state.tab;
      b.classList.toggle("active", on); b.setAttribute("aria-selected", on ? "true" : "false");
      /* roving tabindex (L3, R-5.6): one Tab stop per tablist, arrows move inside */
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
  }

  function renderPalette() {
    var groups = U.NexusOntology.groups();
    var html = "";
    Object.keys(groups).forEach(function (g) {
      html += '<div class="nexus-palette-group"><div class="nexus-palette-group-title">' + esc(g) + '</div><div class="nexus-palette">';
      groups[g].forEach(function (t) {
        html += '<button data-add-type="' + esc(t.id) + '" title="' + esc(t.description) + '"><b>' + esc(t.label) + '</b><span>' + esc(t.id) + "</span></button>";
      });
      html += "</div></div>";
    });
    $("#nexus-palette").innerHTML = html;
    $$("[data-add-type]").forEach(function (b) {
      b.addEventListener("click", function () { addComponent(b.getAttribute("data-add-type")); });
    });
  }
  function addComponent(type) {
    var n = state.model.components.length;
    var c = U.NexusIR.addComponent(state.model, type, { x: 60 + (n % 4) * 210, y: 60 + Math.floor(n / 4) * 145 });
    state.selected = c.id; state.pending = null;
    solve(); renderAll();
    toast("Added " + c.label);
  }
  function deleteSelected() {
    if (!state.selected) { toast("Select a component first"); return; }
    var id = state.selected;
    U.NexusIR.removeComponent(state.model, id);
    state.selected = null; state.pending = null;
    solve(); renderAll();
    toast("Removed " + id);
  }
  function exportJSON() {
    download("u3ve-nexus-" + (state.model.id || "model") + ".json", U.NexusIR.toJSON(state.model));
  }

  /* Auto-layout (fixes the "Model graph" defect).
   Presets store hand-placed coordinates that ignore the node box (174×84+) and the canvas
   viewport: measured on nl-2030 — 17 nodes, content 836×764 inside a 630×466 canvas, 12 nodes
   partly outside, 2 overlapping. A graph whose nodes are hidden under each other cannot be
   read, and the graph *is* the model here. So on load we re-place nodes by dependency depth
   (longest path from a source) into a grid sized to the live canvas: every node lands inside
   the visible area, no two cells collide, order follows the physics (sources left, loads right),
   and the result is deterministic — same model, same picture. */
  /* Auto-layout (v32.4 rewrite). The old one grew a new column per dependency
     layer, so a 17-node model landed at x=1004..1598 on a 630px canvas: the
     click looked like it did nothing because every node stayed off-screen.
     Now the width is bounded by the canvas: layers still go left to right by
     depth, but a node that would leave the canvas wraps to the next row band
     and the canvas scrolls DOWN (its own overflow:auto), never sideways. */
  function autoLayout(model) {
    if (!model || !model.components || !model.components.length) return;
    var canvas = $("#nexus-canvas");
    var W = canvas ? canvas.clientWidth : 620, H = canvas ? canvas.clientHeight : 460;
    var nw = 174, nh = 108, gx = 24, gy = 18, pad = 14;
    var byId = {};
    model.components.forEach(function (c) { byId[c.id] = c; });
    var depth = {};
    model.components.forEach(function (c) { depth[c.id] = 0; });
    for (var pass = 0; pass < model.components.length; pass++) {
      var changed = false;
      (model.connections || []).forEach(function (e) {
        if (!byId[e.from.component] || !byId[e.to.component]) return;
        var d = depth[e.from.component] + 1;
        if (d > depth[e.to.component]) { depth[e.to.component] = d; changed = true; }
      });
      if (!changed) break;
    }
    var layers = {};
    model.components.forEach(function (c) { var d = depth[c.id] || 0; (layers[d] = layers[d] || []).push(c); });
    var keys = Object.keys(layers).map(Number).sort(function (a, b) { return a - b; });
    var cols = Math.max(1, Math.floor((W - pad * 2 + gx) / (nw + gx)));
    /* One cell per node, filled in depth order: a cell grid cannot overlap, and
       bounding it by the canvas width means every node lands inside the visible
       area (the canvas scrolls vertically, never sideways). */
    var k = 0;
    keys.forEach(function (d) {
      layers[d].forEach(function (c) {
        var cc = k % cols, rr = Math.floor(k / cols);
        c.x = Math.round(pad + cc * (nw + gx));
        c.y = Math.round(pad + rr * (nh + gy));
        k++;
      });
    });
    model.meta = model.meta || {};
    model.meta.layout = { rows: Math.ceil(k / cols), columns: cols, contentWidth: W };
  }

  function renderGraph() {
    var host = $("#nexus-nodes");
    host.innerHTML = state.model.components.map(nodeHtml).join("");
    $$(".nexus-node", host).forEach(function (el) {
      var id = el.getAttribute("data-id");
      el.addEventListener("click", function (e) { e.stopPropagation(); state.selected = id; renderGraph(); renderInspector(); });
      var head = $(".nexus-node-head", el);
      head.addEventListener("pointerdown", function (e) { startDrag(e, id, el); });
    });
    $$(".nexus-port", host).forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        var c = el.getAttribute("data-component"), p = el.getAttribute("data-port");
        if (state.pending && state.pending.component === c && state.pending.port === p) { state.pending = null; renderGraph(); return; }
        if (!state.pending) { state.pending = { component: c, port: p }; renderGraph(); return; }
        try {
          U.NexusIR.connect(state.model, state.pending.component, state.pending.port, c, p);
          state.pending = null; solve(); renderAll(); toast("Connection added");
        } catch (err) { toast(err.message); state.pending = null; renderGraph(); }
      });
    });
    requestAnimationFrame(drawEdges);
  }
  function nodeHtml(c) {
    var type = U.NexusOntology.types[c.type];
    var params = Object.keys(type.params || {}).slice(0, 3).map(function (k) {
      var p = type.params[k], v = c.params[k];
      if (p.unit === "text" || v === "" || v == null) return "";
      return '<span class="k">' + esc(p.label || k) + '</span> <span class="v">' + esc(v) + (p.unit && p.unit !== "p.u." ? " " + esc(p.unit) : "") + "</span>";
    }).filter(Boolean).join("<br>");
    var ports = U.NexusOntology.portsOf(c).map(function (p) {
      var pending = state.pending && state.pending.component === c.id && state.pending.port === p.id;
      return '<button class="nexus-port ' + esc(p.domain) + (pending ? " pending" : "") + '" data-component="' + esc(c.id) + '" data-port="' + esc(p.id) + '" title="' + esc(p.label + " · " + p.domain) + '">' + esc(p.label || p.id) + "</button>";
    }).join("");
    return '<div class="nexus-node' + (state.selected === c.id ? " selected" : "") + '" data-id="' + esc(c.id) + '" style="left:' + c.x + "px;top:" + c.y + "px;border-top-color:" + esc(type.color) + '">' +
      '<div class="nexus-node-head"><b>' + esc(c.label) + '</b><small>' + esc(c.type) + "</small></div>" +
      '<div class="nexus-node-body">' + (params || '<span class="k">' + esc(type.description || "") + "</span>") + "</div>" +
      '<div class="nexus-ports">' + ports + "</div></div>";
  }
  function startDrag(e, id, el) {
    if (e.button != null && e.button !== 0) return;
    var c = state.model.components.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var canvas = $("#nexus-canvas").getBoundingClientRect();
    state.drag = { id: id, el: el, dx: e.clientX - (canvas.left + c.x), dy: e.clientY - (canvas.top + c.y) };
    el.classList.add("dragging");
    e.preventDefault();
    function move(ev) {
      if (!state.drag) return;
      var cc = state.model.components.filter(function (x) { return x.id === state.drag.id; })[0];
      if (!cc) return;
      cc.x = Math.max(4, ev.clientX - canvas.left - state.drag.dx);
      cc.y = Math.max(4, ev.clientY - canvas.top - state.drag.dy);
      state.drag.el.style.left = cc.x + "px"; state.drag.el.style.top = cc.y + "px";
      drawEdges();
    }
    function up() {
      if (state.drag) state.drag.el.classList.remove("dragging");
      state.drag = null;
      global.removeEventListener("pointermove", move);
      global.removeEventListener("pointerup", up);
    }
    global.addEventListener("pointermove", move);
    global.addEventListener("pointerup", up);
  }
  function drawEdges() {
    if (!state.model) return;
    var canvas = $("#nexus-canvas"), svg = $("#nexus-edges");
    if (!canvas || !svg) return;
    var cr = canvas.getBoundingClientRect();
    var w = Math.max(canvas.scrollWidth, canvas.clientWidth), h = Math.max(canvas.scrollHeight, canvas.clientHeight);
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    var out = "";
    (state.model.connections || []).forEach(function (e) {
      var a = $('[data-component="' + cssEsc(e.from.component) + '"][data-port="' + cssEsc(e.from.port) + '"]', canvas);
      var b = $('[data-component="' + cssEsc(e.to.component) + '"][data-port="' + cssEsc(e.to.port) + '"]', canvas);
      if (!a || !b) return;
      var ar = a.getBoundingClientRect(), br = b.getBoundingClientRect();
      var x1 = ar.left - cr.left + canvas.scrollLeft + ar.width / 2;
      var y1 = ar.top - cr.top + canvas.scrollTop + ar.height / 2;
      var x2 = br.left - cr.left + canvas.scrollLeft + br.width / 2;
      var y2 = br.top - cr.top + canvas.scrollTop + br.height / 2;
      var mx = (x1 + x2) / 2;
      out += '<path class="nexus-edge ' + esc(e.domain) + '" d="M' + x1.toFixed(1) + " " + y1.toFixed(1) + " C" + mx.toFixed(1) + " " + y1.toFixed(1) + " " + mx.toFixed(1) + " " + y2.toFixed(1) + " " + x2.toFixed(1) + " " + y2.toFixed(1) + '"/>';
    });
    svg.innerHTML = out;
  }
  function cssEsc(s) { return String(s).replace(/["\\]/g, "\\$&"); }

  function renderDatasets() {
    var host = $("#nexus-datasets");
    if (!state.model.datasets.length) { host.innerHTML = '<div class="nexus-note">No datasets. Add one in the JSON model or use a scenario.</div>'; return; }
    host.innerHTML = state.model.datasets.map(function (d) {
      var n = (d.series && d.series[0] && d.series[0].data || []).length;
      return '<div class="nexus-dataset"><b>' + esc(d.title) + '</b><span>' + esc(d.id) + " · " + n + " points · " + esc(d.unit || "—") + "</span><br><span>" + esc(d.source || "") + "</span></div>";
    }).join("");
  }

  function renderResults() {
    var r = state.result, host = $("#nexus-metrics"), status = $("#nexus-result-status");
    if (!r || !r.ok) {
      status.textContent = r ? "failed" : "not solved"; status.className = "nexus-tag bad";
      host.innerHTML = '<div class="nexus-empty">' + esc(r && r.error || "No solution yet.") + "</div>";
      ["supply", "soc", "lines", "import"].forEach(function (k) { $("#nexus-chart-" + k).textContent = ""; });
      return;
    }
    status.textContent = "solved"; status.className = "nexus-tag good";
    var m = r.metrics;
    var cards = [
      ["cost", "€" + fmt(m.cost, 0), m.cost < 0 ? "bad" : ""],
      ["CO₂", fmt(m.co2, 0) + " t", ""],
      ["import over cap", fmt(m.unserved, 1) + " MWh", m.unserved > 0 ? "bad" : ""],
      ["max line", m.maxLine == null ? "—" : fmt(m.maxLine, 0) + " MW", ""],
      ["SOC min", fmt(m.socMin, 3), m.socMin < 0.05 ? "bad" : ""],
      ["SOC max", fmt(m.socMax, 3), ""],
      ["iterations", r.iterations, ""],
      ["residual", fmt(r.maxResidual, 8), r.maxResidual > 1e-6 ? "warn" : ""]
    ];
    host.innerHTML = cards.map(function (c) { return '<div class="nexus-metric ' + c[2] + '">' + esc(c[0]) + "<b>" + esc(c[1]) + "</b></div>"; }).join("");
    var t = r.series.t || [];
    var connectedComponents = Object.create(null);
    state.model.connections.forEach(function (e) { connectedComponents[e.from.component] = 1; connectedComponents[e.to.component] = 1; });
    var by = function (type, quantity) {
      return Object.keys(r.series).filter(function (id) {
        var s = state.system.symbols[id];
        var c = s && state.system.componentMap[s.component] && state.system.componentMap[s.component].component;
        return s && s.quantity === quantity && c && c.type === type && connectedComponents[s.component];
      }).map(function (id) {
        var s = state.system.symbols[id];
        var c = state.system.componentMap[s.component] && state.system.componentMap[s.component].component;
        return { id: id, data: r.series[id], label: (c ? c.label : type) + (s.label ? " · " + s.label : "") };
      });
    };
    var supply = by("Wind", "activePower").concat(by("Solar", "activePower")).concat(by("Gas", "activePower")).concat(by("Battery", "activePower")).concat(by("Interconnector", "activePower"));
    var demand = by("Load", "activePower").concat(by("HeatPump", "activePower"));
    if (demand.length) supply.push({ id: "demand", label: "Demand + HP", data: t.map(function (_, i) { return demand.reduce(function (a, s) { return a + (isFinite(s.data[i]) ? s.data[i] : 0); }, 0); }), color: "#ff7aa2", dashed: true });
    U.NexusCharts.render($("#nexus-chart-supply"), { title: "Supply and demand · MW", x: t, xLabel: "t", yLabel: "MW", series: supply });
    var soc = by("Battery", "stateOfCharge");
    U.NexusCharts.render($("#nexus-chart-soc"), { title: "Battery state of charge", x: t, xLabel: "t", yLabel: "p.u.", series: soc });
    var lines = [];
    Object.keys(r.series).forEach(function (id) {
      var s = state.system.symbols[id], c = s && state.system.componentMap[s.component] && state.system.componentMap[s.component].component;
      if (c && c.type === "Line" && s.quantity === "activePower" && s.label.indexOf("A→B") >= 0 && connectedComponents[s.component]) lines.push({ id: id, data: r.series[id], label: c.label });
    });
    U.NexusCharts.render($("#nexus-chart-lines"), { title: "Line flows · MW", x: t, xLabel: "t", yLabel: "MW", series: lines });
    var imp = by("Interconnector", "activePower").concat(by("Gas", "activePower"));
    U.NexusCharts.render($("#nexus-chart-import"), { title: "Import and gas · MW", x: t, xLabel: "t", yLabel: "MW", series: imp });
  }

  function renderInspector() {
    var host = $("#nexus-tab-content");
    if (state.tab === "model") return renderModelTab(host);
    if (state.tab === "equations") return renderEquationsTab(host);
    if (state.tab === "units") return renderUnitsTab(host);
    if (state.tab === "structure") return renderStructureTab(host);
    if (state.tab === "provenance") return renderProvenanceTab(host);
    if (state.tab === "uncertainty") return renderUncertaintyTab(host);
  }
  function diagnosticsHtml() {
    if (!state.system) return "";
    var errors = state.system.diagnostics.filter(function (d) { return d.severity === "error"; });
    if (!errors.length) return "";
    return '<h3>Diagnostics</h3>' + errors.map(function (d) { return '<div class="nexus-conflict"><b>' + esc(d.code) + '</b> · ' + esc(d.message) + "</div>"; }).join("");
  }
  function renderModelTab(host) {
    var c = state.model.components.filter(function (x) { return x.id === state.selected; })[0];
    if (!c) {
      host.innerHTML = '<div class="nexus-note">Select a component on the canvas. The inspector shows its typed parameters, provenance and connections.</div>' +
        '<div class="nexus-kv"><div>components</div><div>' + String(state.model.components.length) + '</div><div>connections</div><div>' + String(state.model.connections.length) + '</div><div>datasets</div><div>' + String(state.model.datasets.length) + '</div><div>equations</div><div>' + String(state.system ? state.system.equations.length : "—") + '</div></div>' + diagnosticsHtml();
      return;
    }
    var type = U.NexusOntology.types[c.type];
    var rows = Object.keys(type.params || {}).map(function (k) {
      var p = type.params[k], v = c.params[k];
      var isText = p.unit === "text";
      return '<div class="nexus-param"><label for="np-' + esc(k) + '"><span>' + esc(p.label || k) + '</span><small>' + esc(p.unit || "") + (p.description ? " · " + esc(p.description) : "") + '</small></label>' +
        (isText ? '<input id="np-' + esc(k) + '" data-param="' + esc(k) + '" type="text" value="' + esc(v) + '"/>' : '<input id="np-' + esc(k) + '" data-param="' + esc(k) + '" type="number" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' + esc(v) + '"/>') + "</div>";
    }).join("");
    var conns = U.NexusIR.connectionsFor(state.model, c.id).map(function (e) {
      var other = U.NexusIR.otherEnd(e, c.id, e.from.component === c.id ? e.from.port : e.to.port);
      var oc = other && state.model.components.filter(function (x) { return x.id === other.component; })[0];
      return '<div class="nexus-block"><b>' + esc(e.domain) + '</b> · ' + esc(e.from.component + "." + e.from.port) + " → " + esc(e.to.component + "." + e.to.port) + (oc ? " · " + esc(oc.label) : "") + ' <button class="btn ghost" data-disconnect="' + esc(e.id) + '" style="float:right;min-height:20px;padding:1px 5px">×</button></div>';
    }).join("");
    host.innerHTML = '<h3>' + esc(c.label) + " · " + esc(c.type) + '</h3><div class="nexus-small">' + esc(type.description) + "</div>" + rows +
      '<h3>Connections</h3>' + (conns || '<div class="nexus-note">No connections. Click a port, then a bus port.</div>') +
      '<h3>Provenance</h3><div class="nexus-kv"><div>source</div><div>' + esc(c.provenance && c.provenance.source) + '</div><div>ref</div><div>' + esc(c.provenance && c.provenance.ref) + '</div><div>id</div><div class="nexus-mono">' + esc(c.id) + "</div></div>";
    $$("[data-param]", host).forEach(function (input) {
      input.addEventListener("change", function () {
        var k = input.getAttribute("data-param"), v = input.type === "number" ? parseFloat(input.value) : input.value;
        if (input.type === "number" && !isFinite(v)) return;
        c.params[k] = v; solve(); renderAll();
      });
    });
    $$("[data-disconnect]", host).forEach(function (b) {
      b.addEventListener("click", function () { U.NexusIR.disconnect(state.model, b.getAttribute("data-disconnect")); solve(); renderAll(); });
    });
  }
  function renderEquationsTab(host) {
    if (!state.system) { host.innerHTML = '<div class="nexus-empty">No system.</div>'; return; }
    var rows = state.system.equations.map(function (e) {
      var u = e.unitCheck || {};
      return '<tr><td class="mono">' + esc(e.id) + '</td><td class="tex-cell">' + eqHtml(e.lhs, "=", e.rhs, e.tex || (e.provenance && e.provenance.tex)) + '</td><td>' + esc(e.kind) + '</td><td class="' + (u.ok ? "ok" : "bad") + '">' + (u.ok ? (u.unknown ? "data" : "ok") : esc(u.reason)) + '</td><td>' + esc(e.provenance && e.provenance.source || "") + '</td></tr>';
    }).join("");
    host.innerHTML = '<div class="nexus-small">' + String(state.system.equations.length) + " equations · " + String(state.system.stats.symbols) + " symbols · " + String(state.system.stats.states) + " state(s)</div>" + diagnosticsHtml() +
      '<div class="nexus-table-wrap"><table class="nexus-table"><thead><tr><th>id</th><th>equation</th><th>kind</th><th>unit</th><th>source</th></tr></thead><tbody>' + rows + "</tbody></table></div>";
  }
  function renderUnitsTab(host) {
    if (!state.system) { host.innerHTML = '<div class="nexus-empty">No system.</div>'; return; }
    /* Severity is the contract: `info` means "cannot be decided statically, will be
       re-checked when data arrives" — a deferred check is NOT a mismatch. Counting it as
       an issue made a clean model look broken. */
    var issues = state.system.diagnostics.filter(function (d) {
      return (["unit.mismatch","unit.unknown","expr.unknown"].includes(d.code)) && d.severity !== "info";
    });
    var deferred = state.system.diagnostics.filter(function (d) { return d.code === "unit.unknown" && d.severity === "info"; });
    var symbols = Object.keys(state.system.symbols).filter(function (id) { return state.system.symbols[id].unit; }).slice(0, 80).map(function (id) {
      var s = state.system.symbols[id], p = U.NexusUnits.parse(s.unit);
      return '<tr><td class="mono">' + esc(id) + '</td><td>' + esc(s.role) + '</td><td class="mono">' + esc(s.unit) + '</td><td class="mono">' + esc(p.ok ? U.NexusUnits.dimText(p.unit.dim) : p.error) + '</td></tr>';
    }).join("");
    var verdict = issues.length
      ? '<span class="bad">' + issues.length + " unit/type issue(s)</span>"
      : '<span class="ok">all equations are dimensionally consistent</span>' + (deferred.length ? ' <span class="nexus-warn-inline" style="color:var(--muted)">· ' + deferred.length + " checked at runtime</span>" : "");
    host.innerHTML = '<div class="nexus-small">' + String(verdict) + "</div>" +
      '<div class="nexus-table-wrap"><table class="nexus-table"><thead><tr><th>symbol</th><th>role</th><th>unit</th><th>dimension</th></tr></thead><tbody>' + symbols + "</tbody></table></div>";
  }
  function renderStructureTab(host) {
    if (!state.system || !state.structure) { host.innerHTML = '<div class="nexus-empty">No structure.</div>'; return; }
    var s = state.structure;
    var blocks = s.blocks.map(function (b) { return '<div class="nexus-block"><b>' + esc(b.id) + '</b> · ' + b.size + " eq · " + esc(b.equations.slice(0, 3).join(", ")) + (b.equations.length > 3 ? "…" : "") + "</div>"; }).join("");
    host.innerHTML = '<div class="nexus-kv"><div>square</div><div class="' + (s.square ? "ok" : "bad") + '">' + (s.square ? "yes" : "no") + '</div><div>equations</div><div>' + s.equations + '</div><div>unknowns</div><div>' + s.unknowns + '</div><div>unmatched eq</div><div>' + (s.unmatchedEquations.length || "0") + '</div><div>unmatched var</div><div>' + (s.unmatchedVariables.length || "0") + '</div><div>Pantelides index</div><div>' + s.pantelides.index + (s.pantelides.highIndex ? " · high" : "") + '</div><div>BLT blocks</div><div>' + s.blocks.length + '</div></div>' +
      '<h3>Dulmage–Mendelsohn</h3><div class="nexus-small">over: ' + esc(s.dm.over.join(", ") || "—") + "<br>under: " + esc(s.dm.under.join(", ") || "—") + "</div>" +
      '<h3>Pantelides</h3><div class="nexus-small">differentiated: ' + esc(s.pantelides.differentiated.join(", ") || "none") + " · derivative equations: " + s.pantelides.derivativeEquations + "</div>" +
      '<h3>BLT / SCC blocks</h3>' + blocks +
      (s.diagnostics.length ? '<h3>Diagnostics</h3>' + s.diagnostics.map(function (d) { return '<div class="nexus-conflict"><b>' + esc(d.code) + '</b> · ' + esc(d.message) + "</div>"; }).join("") : "");
  }
  function renderProvenanceTab(host) {
    if (!state.system) { host.innerHTML = '<div class="nexus-empty">No system.</div>'; return; }
    var conflicts = state.conflicts && state.conflicts.items || [];
    var cHtml = conflicts.length ? conflicts.map(function (c) {
      return '<div class="nexus-conflict"><b>' + esc(c.code) + '</b> · ' + esc(c.message) + "<br>" + c.provenance.map(function (p) { return '<span class="prov">' + esc(p.id) + " · " + esc(p.source) + " · " + esc(p.expression || "") + "</span>"; }).join("<br>") + "</div>";
    }).join("") : '<div class="nexus-small ok">No conflicts: duplicate definitions, units and structural rank are clean.</div>';
    var rows = U.NexusConflicts.table(state.system).map(function (e) {
      return '<tr><td class="mono">' + esc(e.id) + '</td><td>' + esc(e.kind) + '</td><td>' + esc(e.source) + '</td><td class="mono">' + esc(e.ref) + '</td><td>' + esc(e.assumptions.join("; ") || "—") + '</td></tr>';
    }).join("");
    host.innerHTML = '<h3>Conflicts</h3>' + String(cHtml) + '<h3>Equation provenance</h3><div class="nexus-table-wrap"><table class="nexus-table"><thead><tr><th>id</th><th>kind</th><th>source</th><th>ref</th><th>assumptions</th></tr></thead><tbody>' + rows + "</tbody></table></div>";
  }
  function renderUncertaintyTab(host) {
    if (!state.system) { host.innerHTML = '<div class="nexus-empty">No system.</div>'; return; }
    var s = state.sensitivity;
    var rows = s && s.ok ? s.rows.map(function (r) { return '<tr><td class="mono">' + esc(r.id) + '</td><td>' + esc(r.unit) + '</td><td class="mono">' + fmt(r.sensitivity, 4) + '</td><td class="' + (r.status === "identifiable" ? "ok" : r.status === "weak" ? "warn" : "bad") + '">' + esc(r.status) + '</td></tr>'; }).join("") : "";
    host.innerHTML = '<div class="nexus-small">Sensitivity is a local finite-difference probe. Rank is a numerical rank of the sensitivity matrix; it is not a proof of global identifiability.</div>' +
      '<div class="nexus-actions"><button class="btn ghost" id="nexus-run-sensitivity">Run sensitivity</button><button class="btn ghost" id="nexus-run-uncertainty">Run Monte Carlo</button></div>' +
      (s && s.ok ? '<h3>Identifiability · rank ' + String(s.rank) + " / " + String(s.params.length) + '</h3><div class="nexus-table-wrap"><table class="nexus-table"><thead><tr><th>parameter</th><th>unit</th><th>sensitivity</th><th>status</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : "") +
      '<div id="nexus-uncertainty-chart" class="nexus-chart" style="margin-top:8px"></div>';
    var bs = $("#nexus-run-sensitivity"); if (bs) bs.addEventListener("click", runSensitivity);
    var bu = $("#nexus-run-uncertainty"); if (bu) bu.addEventListener("click", runUncertainty);
    if (state.uncertainty && state.uncertainty.ok) renderUncertaintyChart();
  }
  function runSensitivity() {
    toast("Running local sensitivity…");
    setTimeout(function () {
      state.sensitivity = U.NexusAnalysis.sensitivity(state.system, { maxParams: 8 });
      renderInspector();
      toast(state.sensitivity.ok ? "Sensitivity ready" : "Sensitivity failed");
    }, 20);
  }
  function runUncertainty() {
    toast("Running Monte Carlo…");
    setTimeout(function () {
      state.uncertainty = U.NexusAnalysis.uncertainty(state.system, { samples: 24, maxParams: 4 });
      renderInspector();
      toast(state.uncertainty.ok ? "Monte Carlo ready" : "Monte Carlo failed");
    }, 20);
  }
  function renderUncertaintyChart() {
    var u = state.uncertainty; if (!u || !u.ok) return;
    var prefer = ["gas_c_p", "wind_n_p", "batt_n_soc", "load_c_p", "ic_n_p", "batt_p"];
    var id = prefer.filter(function (k) { return u.outputs[k] && u.outputs[k].mean.some(isFinite); })[0] ||
      Object.keys(u.outputs).filter(function (k) { return u.outputs[k].mean.some(isFinite); })[0];
    if (!id) return;
    var o = u.outputs[id], s = state.system.symbols[id];
    U.NexusCharts.render($("#nexus-uncertainty-chart"), { title: "Uncertainty · " + (s && s.label || id), x: u.t, xLabel: "t", yLabel: s && s.unit || "", series: [{ id: id, label: "mean", data: o.mean, color: "#5ef2ff" }, { id: id + "-p05", label: "p05", data: o.p05, color: "#ffb15c", dashed: true }, { id: id + "-p95", label: "p95", data: o.p95, color: "#3ddc97", dashed: true }] });
  }

  function extractText() {
    var text = $("#nexus-text").value;
    if (!text.trim()) { toast("Paste a problem statement first"); return; }
    state.extraction = U.NexusExtract.extract(text);
    renderExtraction();
  }
  function renderExtraction() {
    var e = state.extraction, host = $("#nexus-extract-result");
    if (!e) { host.innerHTML = ""; return; }
    var html = '<div class="nexus-small">' + e.counts.equations + " equations · " + e.counts.numbers + " quantities · " + e.counts.components + " component hints · " + e.counts.assumptions + " assumptions</div>";
    if (e.equations.length) {
      html += '<div class="nexus-candidate"><b>equations</b><br>' + e.equations.slice(0, 8).map(function (x) { return eqHtml(x.lhs, "=", x.rhs, x.tex) + " <span class=\"nexus-small\">line " + x.line + "</span>"; }).join("<br>") + '<div class="nexus-actions"><button class="btn ghost" id="nexus-apply-extract">Apply equations</button></div></div>';
    }
    e.components.forEach(function (c) {
      html += '<div class="nexus-candidate"><b>' + esc(c.type) + '</b> · ' + esc(c.words.join(", ")) + '<div class="nexus-actions"><button class="btn ghost" data-add-extracted="' + esc(c.type) + '">Add component</button></div></div>';
    });
    if (e.numbers.length) {
      /* A negative capacity and a kW value in a MW node are shown, not hidden:
         the reader sees the bound error and the normalised value next to the
         number they wrote. */
      html += '<div class="nexus-candidate"><b>quantities</b><br>' + e.numbers.slice(0, 8).map(function (n) {
        var line = esc(n.name + " = " + n.value + (n.unit ? " " + n.unit : ""));
        if (n.normalized) line += ' <span class="nexus-small">→ ' + esc(String(Math.round(n.normalized.value * 1e6) / 1e6) + " " + n.normalized.unit) + "</span>";
        if (n.invalid) line += ' <span class="nexus-small" style="color:#c33">non-negative required</span>';
        return line;
      }).join("<br>") + "</div>";
    }
    if (e.warnings.length) html += e.warnings.map(function (w) { return '<div class="nexus-candidate">' + esc(w.message) + "</div>"; }).join("");
    host.innerHTML = html;
    var apply = $("#nexus-apply-extract"); if (apply) apply.addEventListener("click", function () { var a = U.NexusExtract.apply(state.model, e); solve(); renderAll(); renderExtraction(); toast("Applied " + a.fragments + " fragment(s)"); });
    $$("[data-add-extracted]", host).forEach(function (b) { b.addEventListener("click", function () { addComponent(b.getAttribute("data-add-extracted")); }); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(window);

/* v30 workbench shell: projects, layers, gates, history and export.

   This is the only new module that touches the DOM. The pipeline modules stay
   pure so the same operations run in Node gates and in the browser worker. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var doc = global.document;

  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function opt(value, label, selected) {
    var o = doc.createElement("option");
    o.value = value; o.textContent = label; o.selected = !!selected;
    return o;
  }

  function mount(root) {
    if (!root || root.getAttribute("data-mounted") === "1") return;
    root.setAttribute("data-mounted", "1");
    var S = { store: null, project: null, gate: null, status: "ready", busy: false, selected: null,
      pins: { A: null, B: null }, diffRows: null, undo: [] };
    var ui = {};

    function store() {
      if (!S.store) {
        S.store = U.ProjectStore.create(global.indexedDB ? U.ProjectStore.idbAdapter("u3ve") : U.ProjectStore.memoryAdapter());
      }
      return S.store;
    }
    function status(text, bad) {
      S.status = text;
      if (ui.status) { ui.status.textContent = text; ui.status.className = "wb-status" + (bad ? " bad" : ""); }
    }
    function projectRef() { return { projectId: S.project.id, branch: S.project.head.branch, commit: S.project.head.commit }; }
    function refresh() {
      return store().getProject(S.project.id).then(function (p) {
        S.project = p || S.project;
        S.gate = U.Gates.run(S.project);
        render();
      });
    }
    function remember() {
      S.undo.push(JSON.parse(JSON.stringify(S.project)));
      if (S.undo.length > 20) S.undo.shift();
    }
    function undo() {
      var prev = S.undo.pop();
      if (!prev) { status("nothing to undo", true); return; }
      store().putProject(prev).then(function (p) { S.project = p; S.selected = null; status("undo · journal restored"); return refresh(); });
    }
    function apply(op) {
      if (S.project.head.mode === "history") { status("history mode is read-only", true); return Promise.resolve(); }
      remember();
      return store().appendOp(S.project.id, op).then(function (r) {
        if (!r.op) { status((r.diagnostics[0] || {}).code || "operation refused", true); return; }
        status("saved · " + r.op.id);
        return refresh();
      });
    }
    function download(name, text, type) {
      var blob = new Blob([text], { type: type || "application/json" });
      var a = doc.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    }
    function parseCsv(text) {
      var lines = String(text || "").split(/\r?\n/).filter(function (x) { return x.trim(); });
      if (!lines.length) return null;
      var head = lines[0].split(/[,;]/).map(function (x) { return x.trim(); });
      var rows = lines.slice(1).map(function (line) { return line.split(/[,;]/).map(function (x) { return Number(x); }); });
      var x = rows.map(function (r) { return r[0]; });
      var y = rows.map(function (r) { return r[1]; });
      return { head: head, x: x, series: [{ name: head[1] || "value", unit: "", data: y }] };
    }

    function commitProject() {
      var title = global.prompt("Commit title", "Checkpoint " + new Date().toISOString().slice(0, 16));
      if (!title) return;
      store().commit(S.project.id, title).then(function (r) {
        S.project = r.project; S.gate = U.Gates.run(S.project); status("commit " + r.commit.id); render();
      });
    }
    function exportProject() {
      store().exportPack(S.project).then(function (pack) {
        download(S.project.id + ".u3ve.json", JSON.stringify(pack, null, 2)); status("export ready");
      }).catch(function (e) { status(e.message, true); });
    }
    function onKey(ev) {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      if (ev.key === "s" || ev.key === "S") { ev.preventDefault(); commitProject(); }
      else if (ev.key === "e" || ev.key === "E") { ev.preventDefault(); exportProject(); }
      else if (ev.key === "z" || ev.key === "Z") { ev.preventDefault(); undo(); }
    }

    function build() {
      clear(root);
      var wrap = el("div", "wb");
      var head = el("header", "wb-head");
      var brand = el("div", "wb-brand");
      brand.appendChild(el("strong", null, "U3VE · WORKBENCH"));
      brand.appendChild(el("span", "wb-version", "v30 · M1"));
      head.appendChild(brand);

      var themeWrap = el("label", "wb-field");
      themeWrap.appendChild(el("span", null, "Theme"));
      ui.theme = doc.createElement("select"); ui.theme.id = "wb-theme"; ui.theme.setAttribute("data-theme-select", ""); ui.theme.setAttribute("aria-label", "Theme");
      ["midnight", "neon-cyan", "neon-magenta", "neon-emerald", "neon-solar", "graphite", "paper", "arctic", "sand", "lilac"].forEach(function (name) {
        ui.theme.appendChild(opt(name, name, name === doc.documentElement.getAttribute("data-theme")));
      });
      themeWrap.appendChild(ui.theme); head.appendChild(themeWrap);

      var projectWrap = el("label", "wb-field");
      projectWrap.appendChild(el("span", null, "Project"));
      ui.project = doc.createElement("select"); ui.project.id = "wb-project"; ui.project.setAttribute("aria-label", "Project");
      projectWrap.appendChild(ui.project); head.appendChild(projectWrap);

      var branchWrap = el("label", "wb-field");
      branchWrap.appendChild(el("span", null, "Branch"));
      ui.branch = doc.createElement("select"); ui.branch.id = "wb-branch"; ui.branch.setAttribute("aria-label", "Branch");
      branchWrap.appendChild(ui.branch); head.appendChild(branchWrap);

      ui.commit = el("span", "wb-commit", "no commit");
      ui.status = el("span", "wb-status", "ready");
      head.appendChild(ui.commit); head.appendChild(ui.status);

      function button(label, action, cls) {
        var b = el("button", "wb-btn " + (cls || ""), label);
        b.type = "button"; b.setAttribute("data-action", action);
        return b;
      }
      head.appendChild(button("Commit", "commit", "primary"));
      head.appendChild(button("Export", "export"));
      head.appendChild(button("Report", "report"));
      head.appendChild(button("Certificate", "certificate"));
      head.appendChild(button("Fork", "fork-open"));
      head.appendChild(button("Pin A", "pin-a"));
      head.appendChild(button("Pin B", "pin-b"));
      head.appendChild(button("Diff", "diff-open"));
      head.appendChild(button("Interface", "iface-open"));
      head.appendChild(button("New", "new"));
      head.appendChild(button("VPP / Aggregate", "aggregate-open"));
      var importWrap = el("label", "wb-btn file");
      importWrap.appendChild(doc.createTextNode("Import"));
      ui.import = doc.createElement("input"); ui.import.type = "file"; ui.import.accept = ".json,.u3ve.json";
      ui.import.setAttribute("data-action", "import");
      importWrap.appendChild(ui.import); head.appendChild(importWrap);
      wrap.appendChild(head);

      var grid = el("div", "wb-grid");
      ui.layers = el("section", "wb-panel wb-layers"); ui.layers.setAttribute("aria-label", "Layers");
      ui.canvas = el("section", "wb-panel wb-canvas"); ui.canvas.setAttribute("aria-label", "Model canvas");
      ui.inspector = el("section", "wb-panel wb-inspector"); ui.inspector.setAttribute("aria-label", "Inspector");
      grid.appendChild(ui.layers); grid.appendChild(ui.canvas); grid.appendChild(ui.inspector);
      wrap.appendChild(grid);

      ui.gates = el("section", "wb-panel wb-gates"); ui.gates.setAttribute("aria-label", "Gates");
      ui.history = el("section", "wb-panel wb-history"); ui.history.setAttribute("aria-label", "History");
      wrap.appendChild(ui.gates); wrap.appendChild(ui.history);

      ui.add = el("section", "wb-panel wb-add");
      ui.add.hidden = true;
      wrap.appendChild(ui.add);
      ui.agg = el("section", "wb-panel wb-add wb-aggregate");
      ui.agg.hidden = true;
      wrap.appendChild(ui.agg);
      ui.fork = el("section", "wb-panel wb-add wb-fork");
      ui.fork.hidden = true;
      wrap.appendChild(ui.fork);
      ui.iface = el("section", "wb-panel wb-add wb-iface");
      ui.iface.hidden = true;
      wrap.appendChild(ui.iface);
      ui.diff = el("section", "wb-panel wb-add wb-diff");
      ui.diff.hidden = true;
      wrap.appendChild(ui.diff);
      root.appendChild(wrap);

      root.addEventListener("click", onClick);
      root.addEventListener("change", onChange);
      ui.import.addEventListener("change", onImport);
    }

    function render() {
      var p = S.project, gate = S.gate;
      clear(ui.project); clear(ui.branch);
      store().listProjects().then(function (list) {
        if (!list.some(function (x) { return x.id === p.id; })) list.push({ id: p.id, title: p.title });
        list.forEach(function (x) { ui.project.appendChild(opt(x.id, x.title || x.id, x.id === p.id)); });
        Object.keys(p.branches || {}).forEach(function (b) { ui.branch.appendChild(opt(b, b, b === p.head.branch)); });
      });
      ui.commit.textContent = p.head.commit || "no commit";
      ui.commit.title = p.head.commit || "";
      renderLayers();
      renderCanvas();
      renderInspector();
      renderGates();
      renderHistory();
      renderAdd();
      renderAggregate();
      renderFork();
      renderInterface();
      renderDiff();
      if (p.head.mode === "history") status("history mode · read-only", true);
    }

    function layerRow(id, layer) {
      var row = el("div", "wb-layer");
      var cb = doc.createElement("input"); cb.type = "checkbox"; cb.checked = !!S.gate.materialized.enabled[id];
      cb.setAttribute("data-action", "toggle"); cb.setAttribute("data-layer", id); cb.setAttribute("aria-label", "Enable " + id);
      row.appendChild(cb);
      var main = el("div", "wb-layer-main");
      main.appendChild(el("strong", null, id + " · " + (layer.title || id)));
      var meta = el("div", "wb-meta");
      meta.appendChild(el("span", "wb-badge", layer.fidelity || "L1"));
      meta.appendChild(el("span", "wb-kind", layer.kind || "equations"));
      meta.appendChild(el("span", "wb-state " + (layer.status || "active"), layer.status || "active"));
      main.appendChild(meta); row.appendChild(main);
      if (layer.status === "draft") {
        var ok = el("button", "wb-btn", "Confirm");
        ok.type = "button"; ok.setAttribute("data-action", "confirm"); ok.setAttribute("data-layer", id);
        row.appendChild(ok);
      }
      if (id !== "L0") {
        var cherry = el("button", "wb-btn ghost", "Cherry");
        cherry.type = "button"; cherry.setAttribute("data-action", "cherry"); cherry.setAttribute("data-layer", id);
        row.appendChild(cherry);
        var arch = el("button", "wb-btn ghost", "Archive");
        arch.type = "button"; arch.setAttribute("data-action", "archive"); arch.setAttribute("data-layer", id);
        row.appendChild(arch);
      }
      return row;
    }
    function renderLayers() {
      clear(ui.layers);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "01 · LAYERS"));
      var add = el("button", "wb-btn", "+ Add layer"); add.type = "button"; add.setAttribute("data-action", "add-layer");
      h.appendChild(add); ui.layers.appendChild(h);
      var layers = S.gate.materialized.layers;
      Object.keys(layers).sort().forEach(function (id) { ui.layers.appendChild(layerRow(id, layers[id])); });
      var draft = Object.keys(layers).filter(function (id) { return layers[id].status === "draft"; });
      if (draft.length) ui.layers.appendChild(el("p", "wb-note", "Draft layers are visible but block solve until a human confirms them."));
    }

    function svgEl(tag, attrs) {
      var n = doc.createElementNS("http://www.w3.org/2000/svg", tag);
      Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      return n;
    }
    function renderXray() {
      if (!ui.xray) return;
      clear(ui.xray);
      if (!S.gate.system || !S.gate.structure) { ui.xray.appendChild(el("p", "wb-note", "No structure to draw.")); return; }
      var layout = U.Xray.layout(S.gate.system, S.gate.structure, { materialized: S.gate.materialized, seed: S.gate.stateHash });
      var rows = layout.nodes.map(function (n) { return n.row; });
      var minRow = rows.length ? Math.min.apply(null, rows) : 0;
      var maxRow = rows.length ? Math.max.apply(null, rows) : 0;
      var height = Math.max(220, (maxRow - minRow + 1) * 22 + 24);
      var width = Math.max(320, layout.columns * 180 + 40);
      var svg = svgEl("svg", { viewBox: "0 0 " + width + " " + height, role: "img", "aria-label": "X-RAY bipartite graph" });
      svg.setAttribute("class", "wb-xray-svg");
      var pos = {};
      layout.nodes.forEach(function (n) {
        pos[n.id] = { x: 100 + n.column * 180, y: 16 + (n.row - minRow) * 22 };
      });
      layout.edges.forEach(function (e) {
        var a = pos[e[0]], b = pos[e[1]];
        if (!a || !b) return;
        svg.appendChild(svgEl("line", { x1: a.x + 58, y1: a.y, x2: b.x - 6, y2: b.y, "class": "xr-edge" }));
      });
      layout.nodes.forEach(function (n) {
        var pt = pos[n.id];
        var g = svgEl("g", { "class": "xr-node xr-" + n.kind + " xr-" + (n.status || "matched"), "data-action": "select", "data-target": n.kind === "eq" ? "eq:" + n.key : "comp:" + n.key });
        g.setAttribute("tabindex", "0");
        if (n.kind === "eq") {
          g.appendChild(svgEl("rect", { x: pt.x - 58, y: pt.y - 8, width: 116, height: 16, rx: 3 }));
          var t = svgEl("text", { x: pt.x - 52, y: pt.y + 4, "class": "xr-label" });
          t.textContent = String(n.label).slice(0, 22);
          g.appendChild(t);
        } else {
          g.appendChild(svgEl("circle", { cx: pt.x, cy: pt.y, r: 5 }));
          var t2 = svgEl("text", { x: pt.x + 9, y: pt.y + 4, "class": "xr-label" });
          t2.textContent = String(n.label || n.key).slice(0, 18);
          g.appendChild(t2);
        }
        var title = svgEl("title", {});
        title.textContent = n.kind + " · " + n.key + (n.unit ? " [" + n.unit + "]" : "") + " · " + n.status;
        g.appendChild(title);
        svg.appendChild(g);
      });
      ui.xray.appendChild(svg);
      var legend = el("div", "wb-xray-legend");
      [["xr-matched", "matched"], ["xr-over", "over"], ["xr-under", "under"], ["xr-known", "known"]].forEach(function (x) {
        var s = el("span", "wb-xray-key " + x[0]); s.appendChild(el("i", null, "")); s.appendChild(doc.createTextNode(x[1])); legend.appendChild(s);
      });
      legend.appendChild(el("span", "wb-meta", layout.counts.equations + " eq · " + layout.counts.symbols + " sym · " + layout.counts.blocks + " blocks"));
      ui.xray.appendChild(legend);
    }

    function renderCanvas() {
      clear(ui.canvas);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "02 · X-RAY"));
      h.appendChild(el("span", "wb-meta", S.gate.route.id + " · " + (S.gate.structure ? (S.gate.structure.square ? "square" : "not square") : "no structure")));
      var type = doc.createElement("select"); type.setAttribute("aria-label", "Component type"); type.id = "wb-comp-type";
      var types = U.NexusOntology ? Object.keys(U.NexusOntology.types).sort() : [];
      types.forEach(function (t) { type.appendChild(opt(t, t)); });
      h.appendChild(type);
      var addComp = el("button", "wb-btn", "+ Component"); addComp.type = "button"; addComp.setAttribute("data-action", "add-component");
      h.appendChild(addComp);
      ui.canvas.appendChild(h);
      ui.xray = el("div", "wb-xray"); ui.xray.setAttribute("aria-label", "X-RAY graph"); ui.canvas.appendChild(ui.xray);
      var m = S.gate.materialized;
      var stats = el("div", "wb-stats");
      [["components", m.ir.components.length], ["connections", m.ir.connections.length],
       ["fragments", m.ir.fragments.length], ["unknowns", S.gate.structure ? S.gate.structure.unknowns : 0],
       ["equations", S.gate.structure ? S.gate.structure.equations : 0], ["SCC blocks", S.gate.structure ? S.gate.structure.blocks.length : 0]]
        .forEach(function (x) { var c = el("div", "wb-stat"); c.appendChild(el("b", null, x[1])); c.appendChild(el("span", null, x[0])); stats.appendChild(c); });
      ui.canvas.appendChild(stats);
      renderXray();
      var list = el("div", "wb-fragments");
      m.ir.fragments.forEach(function (f) {
        var row = el("button", "wb-frag" + (S.selected === "eq:" + f.id ? " selected" : ""), f.id + " · " + f.lhs + " = " + f.rhs);
        row.type = "button"; row.setAttribute("data-action", "select"); row.setAttribute("data-target", "eq:" + f.id);
        list.appendChild(row);
      });
      if (!m.ir.fragments.length) list.appendChild(el("p", "wb-note", "No fragments in the enabled layers."));
      ui.canvas.appendChild(list);
    }

    function renderInspector() {
      clear(ui.inspector);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "03 · INSPECTOR"));
      ui.inspector.appendChild(h);
      if (!S.selected) { ui.inspector.appendChild(el("p", "wb-note", "Select a fragment in X-RAY to inspect its provenance.")); return; }
      ui.inspector.appendChild(el("code", "wb-address", S.selected));
      var chain = U.Refine.chain(S.gate.materialized, S.selected);
      if (!chain.length) ui.inspector.appendChild(el("p", "wb-note", "No refine stack; the definition comes from the snapshot."));
      chain.forEach(function (x) {
        var row = el("div", "wb-chain");
        row.appendChild(el("span", "wb-badge", x.badge));
        row.appendChild(el("span", null, "L" + x.seq + " · " + x.layer));
        if (x.evidence) row.appendChild(el("span", "wb-evidence", x.evidence.datasetHash || x.evidence.fileHash || "evidence"));
        ui.inspector.appendChild(row);
      });
      var layers = Object.keys(S.gate.materialized.layers).filter(function (id) { return S.gate.materialized.layers[id].status === "draft"; });
      if (layers.length) ui.inspector.appendChild(el("p", "wb-note", "Draft: " + layers.join(", ")));
    }

    function renderGates() {
      clear(ui.gates);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "04 · GATES"));
      var verdict = el("span", "wb-verdict " + (S.gate.ok ? "ok" : "bad"), S.gate.ok ? "SOLVE READY" : "BLOCKED");
      h.appendChild(verdict);
      h.appendChild(el("span", "wb-meta", "units " + S.gate.units + " · " + S.gate.route.id));
      ui.gates.appendChild(h);
      var all = (S.gate.refusals || []).concat(S.gate.warnings || []);
      if (!all.length) { ui.gates.appendChild(el("p", "wb-note", "No refusals. The gate set is clean.")); return; }
      all.forEach(function (r) {
        var card = el("div", "wb-refusal " + (r.severity || "BLOCK"));
        card.appendChild(el("strong", null, r.code + " · " + r.construct));
        card.appendChild(el("p", null, r.why));
        if (r.unlock) card.appendChild(el("p", "wb-unlock", "→ " + r.unlock));
        ui.gates.appendChild(card);
      });
    }

    function renderHistory() {
      clear(ui.history);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "05 · HISTORY"));
      var verify = el("button", "wb-btn", "Verify chain"); verify.type = "button"; verify.setAttribute("data-action", "verify-chain");
      h.appendChild(verify);
      var b = el("button", "wb-btn", "Branch from here"); b.type = "button"; b.setAttribute("data-action", "branch");
      h.appendChild(b); ui.history.appendChild(h);
      var commits = (S.project.commits || []).slice().reverse();
      if (!commits.length) { ui.history.appendChild(el("p", "wb-note", "No commits yet. Ctrl+S or Commit snapshots the enabled-layer map.")); return; }
      commits.forEach(function (c) {
        var row = el("button", "wb-commit-row" + (S.project.head.commit === c.id ? " current" : ""));
        row.type = "button"; row.setAttribute("data-action", "checkout"); row.setAttribute("data-commit", c.id);
        row.appendChild(el("b", null, c.title));
        row.appendChild(el("span", null, c.branch + " · " + c.id + " · " + (c.stateHash || "").slice(0, 19)));
        ui.history.appendChild(row);
      });
    }

    function renderAdd() {
      clear(ui.add);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "＋ ADD LAYER"));
      var close = el("button", "wb-btn ghost", "Close"); close.type = "button"; close.setAttribute("data-action", "close-add");
      h.appendChild(close); ui.add.appendChild(h);
      var form = el("div", "wb-form");
      var title = doc.createElement("input"); title.placeholder = "Layer title"; title.id = "wb-add-title";
      var kind = doc.createElement("select"); kind.id = "wb-add-kind";
      [["text", "from text"], ["equations", "formulas"], ["data", "CSV / JSON"]].forEach(function (x) { kind.appendChild(opt(x[0], x[1])); });
      var area = doc.createElement("textarea"); area.id = "wb-add-text"; area.rows = 6;
      area.placeholder = "One equation per line: lhs = rhs\nFor CSV, choose a file below.";
      var file = doc.createElement("input"); file.type = "file"; file.id = "wb-add-file"; file.accept = ".csv,.json";
      var go = el("button", "wb-btn primary", "Add"); go.type = "button"; go.setAttribute("data-action", "add-submit");
      form.appendChild(title); form.appendChild(kind); form.appendChild(area); form.appendChild(file); form.appendChild(go);
      ui.add.appendChild(form);
    }

    function renderAggregate() {
      if (!ui.agg || ui.agg.hidden) return;
      clear(ui.agg);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "⊕ AGGREGATE · CHILD PROJECTS"));
      var close = el("button", "wb-btn ghost", "Close"); close.type = "button"; close.setAttribute("data-action", "close-agg");
      h.appendChild(close);
      var check = el("button", "wb-btn", "Refresh pins"); check.type = "button"; check.setAttribute("data-action", "check-pins");
      h.appendChild(check); ui.agg.appendChild(h);
      ui.agg.appendChild(el("p", "wb-note", "Each child is materialized at its current commit and namespaced by alias. Pins are recorded in the parent; the child itself is never edited."));
      var pinCount = Object.keys(S.project.pins || {}).length;
      ui.agg.appendChild(el("p", "wb-note", pinCount ? "Pinned sub-nodes: " + Object.keys(S.project.pins).join(", ") : "No pinned sub-nodes yet."));
      var list = el("div", "wb-agg-list");
      store().listProjects().then(function (projects) {
        projects.filter(function (x) { return x.id !== S.project.id; }).forEach(function (x, i) {
          var row = el("label", "wb-agg-row");
          var cb = doc.createElement("input"); cb.type = "checkbox"; cb.checked = false; cb.setAttribute("data-agg-project", x.id);
          var alias = doc.createElement("input"); alias.type = "text"; alias.value = "p" + (i + 1); alias.setAttribute("data-agg-alias", x.id); alias.setAttribute("aria-label", "Alias for " + x.title);
          row.appendChild(cb); row.appendChild(alias); row.appendChild(el("span", null, x.title || x.id));
          list.appendChild(row);
        });
        if (!list.children.length) list.appendChild(el("p", "wb-note", "Create or import a second project first."));
        ui.agg.appendChild(list);
        var go = el("button", "wb-btn primary", "Compile aggregate"); go.type = "button"; go.setAttribute("data-action", "aggregate-submit");
        ui.agg.appendChild(go);
      });
    }

    function compileAggregate() {
      var picked = Array.prototype.slice.call(ui.agg.querySelectorAll("[data-agg-project]:checked")).map(function (cb) {
        var id = cb.getAttribute("data-agg-project");
        var input = ui.agg.querySelector('[data-agg-alias="' + id + '"]');
        return { id: id, alias: input && input.value.trim() || "p1" };
      });
      if (!picked.length) { status("aggregate needs at least one child", true); return; }
      Promise.all(picked.map(function (x) { return store().getProject(x.id).then(function (project) { return { alias: x.alias, project: project, branch: project.head.branch, commit: project.head.commit }; }); }))
        .then(function (children) {
          var out = U.Aggregate.compile(children, { title: "Aggregate " + new Date().toISOString().slice(0, 10) });
          if (!out.ok) { status((out.diagnostics[0] || {}).code || "aggregate refused", true); return; }
          return store().putProject(out.project).then(function () { S.project = out.project; ui.agg.hidden = true; status("aggregate · " + Object.keys(out.pins).length + " child pin(s)"); return refresh(); });
        }).catch(function (e) { status(e.message, true); });
    }

    function renderFork() {
      if (!ui.fork || ui.fork.hidden) return;
      clear(ui.fork);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "⑂ FORK · NEW PROJECT"));
      var close = el("button", "wb-btn ghost", "Close"); close.type = "button"; close.setAttribute("data-action", "close-fork");
      h.appendChild(close); ui.fork.appendChild(h);
      var form = el("div", "wb-form");
      var title = doc.createElement("input"); title.id = "wb-fork-title"; title.placeholder = "Project title"; title.value = "Fork " + new Date().toISOString().slice(0, 10);
      var area = doc.createElement("textarea"); area.id = "wb-fork-json"; area.rows = 5; area.placeholder = "Optional JSON: a Nexus snapshot, or an export pack with project/snapshot.";
      var row = el("div", "wb-row");
      [["fork-microgrid", "From microgrid"], ["fork-blank", "Blank"], ["fork-json", "From JSON"]].forEach(function (x) {
        var b = el("button", "wb-btn" + (x[0] === "fork-microgrid" ? " primary" : ""), x[1]);
        b.type = "button"; b.setAttribute("data-action", x[0]); row.appendChild(b);
      });
      form.appendChild(title); form.appendChild(area); form.appendChild(row);
      ui.fork.appendChild(form);
    }

    function doFork(kind) {
      var titleEl = doc.getElementById("wb-fork-title"), area = doc.getElementById("wb-fork-json");
      var title = (titleEl && titleEl.value.trim()) || "Fork " + new Date().toISOString().slice(0, 10);
      var snapshot = null;
      if (kind === "fork-json") {
        try {
          var parsed = JSON.parse((area && area.value) || "{}");
          snapshot = parsed.snapshot || (parsed.project && parsed.project.prototype && parsed.project.prototype.snapshot) || parsed;
        } catch (e) { status("LLM-CONFIG · fork JSON does not parse: " + e.message, true); return; }
      } else if (kind === "fork-microgrid") {
        snapshot = U.NexusPresets ? U.NexusPresets.get("microgrid") : U.NexusIR.empty({});
      }
      var p = snapshot
        ? store().forkFromAtlas({ snapshot: snapshot, title: title }, { title: title })
        : Promise.resolve(U.Journal.blank({ title: title })).then(function (project) { return store().putProject(project); });
      p.then(function (project) {
        S.project = project; S.selected = null; ui.fork.hidden = true; status("forked · " + project.id);
        return refresh();
      }).catch(function (e) { status(e.message, true); });
    }

    function renderInterface() {
      if (!ui.iface || ui.iface.hidden) return;
      clear(ui.iface);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "⇄ INTERFACE · PORT"));
      var close = el("button", "wb-btn ghost", "Close"); close.type = "button"; close.setAttribute("data-action", "close-iface");
      h.appendChild(close); ui.iface.appendChild(h);
      ui.iface.appendChild(el("p", "wb-note", "A port is the stable boundary of the model. It has a domain, a role and a unit; mapsTo links it to a symbol or component parameter."));
      var form = el("div", "wb-form");
      [["wb-iface-id", "port id", "P_grid"], ["wb-iface-domain", "domain", "electrical"], ["wb-iface-role", "role", "input"], ["wb-iface-unit", "unit", "MW"], ["wb-iface-map", "mapsTo", "comp:grid.p"]].forEach(function (x) {
        var i = doc.createElement("input"); i.id = x[0]; i.placeholder = x[1]; i.value = x[2] || "";
        form.appendChild(i);
      });
      var go = el("button", "wb-btn primary", "Set port"); go.type = "button"; go.setAttribute("data-action", "iface-submit");
      form.appendChild(go); ui.iface.appendChild(form);
    }

    function addInterface() {
      var id = doc.getElementById("wb-iface-id").value.trim();
      if (!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(id)) { status("MAPS-TO-NOT-FOUND · port id must be a simple name", true); return; }
      var active = Object.keys(S.gate.materialized.layers).filter(function (x) { return S.gate.materialized.layers[x].status === "active"; })[0] || "L0";
      apply({ op: "iface", action: "set", layer: active, payload: {
        id: id,
        domain: doc.getElementById("wb-iface-domain").value.trim(),
        role: doc.getElementById("wb-iface-role").value.trim(),
        unit: doc.getElementById("wb-iface-unit").value.trim(),
        mapsTo: doc.getElementById("wb-iface-map").value.trim()
      }, source: { module: "workbench", actor: "human" } }).then(function () { ui.iface.hidden = true; });
    }

    function renderDiff() {
      if (!ui.diff || ui.diff.hidden) return;
      clear(ui.diff);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "Δ DIFF · PIN A / PIN B"));
      var close = el("button", "wb-btn ghost", "Close"); close.type = "button"; close.setAttribute("data-action", "close-diff");
      h.appendChild(close); ui.diff.appendChild(h);
      if (!S.pins.A || !S.pins.B) { ui.diff.appendChild(el("p", "wb-note", "Pin A and Pin B first; a pin is a read-only snapshot of the current project.")); return; }
      var rows = S.diffRows || U.Journal.diff(S.pins.A, S.pins.B);
      ui.diff.appendChild(el("p", "wb-note", "A " + (S.pins.A.head.commit || "working") + " → B " + (S.pins.B.head.commit || "working") + " · " + rows.length + " row(s)"));
      if (!rows.length) { ui.diff.appendChild(el("p", "wb-note", "No difference between the pins.")); return; }
      var table = el("div", "wb-diff-table");
      rows.forEach(function (r) {
        var row = el("div", "wb-diff-row " + r.kind);
        row.appendChild(el("span", "wb-badge", r.kind));
        row.appendChild(el("code", null, r.address));
        table.appendChild(row);
      });
      ui.diff.appendChild(table);
    }

    function addLayer() {
      var title = doc.getElementById("wb-add-title").value.trim() || "Layer";
      var kind = doc.getElementById("wb-add-kind").value;
      var text = doc.getElementById("wb-add-text").value;
      var file = doc.getElementById("wb-add-file").files[0];
      var next = "L" + (S.project.layers.filter(function (l) { return /^L\d+$/.test(l.id); }).length);
      var status = kind === "text" ? "draft" : "active";
      apply({ op: "layer", action: "create", layerId: next, layer: next,
        payload: { title: title, kind: kind, status: status, fidelity: kind === "data" ? "L2" : "L1" },
        source: { module: "workbench", actor: "human" } }).then(function () {
        if (kind === "equations") {
          var lines = text.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
          return lines.reduce(function (chain, line, i) {
            return chain.then(function () {
              var k = line.indexOf("=");
              if (k < 0) return null;
              return apply({ op: "add", kind: "fragment", layer: next,
                payload: { id: "eq-" + next + "-" + (i + 1), kind: "equation", lhs: line.slice(0, k).trim(), rhs: line.slice(k + 1).trim() } });
            });
          }, Promise.resolve());
        }
        if (kind === "data" && file) {
          return file.text().then(function (raw) {
            var parsed = parseCsv(raw);
            if (!parsed) { status("CSV is empty", true); return; }
            var hash = "sha256:" + U.Hash.sha256Hex(raw);
            return store().saveDataset(hash, { meta: { name: file.name, columns: parsed.head }, rows: parsed.x.map(function (x, i) { return [x, parsed.series[0].data[i]]; }) }).then(function () {
              return apply({ op: "add", kind: "dataset", layer: next, payload: { id: "ds-" + next, title: file.name, x: parsed.x, series: parsed.series, source: "file", hash: hash } });
            }).then(function () {
              return apply({ op: "bind", target: "series:ds-" + next, layer: next, payload: { datasetHash: hash, column: parsed.head[1] || "value" }, evidence: { datasetHash: hash } });
            });
          });
        }
        return null;
      }).then(function () { ui.add.hidden = true; });
    }

    function onClick(ev) {
      var t = ev.target.closest("[data-action]");
      if (!t) return;
      var action = t.getAttribute("data-action");
      if (action === "commit") {
        commitProject();
      } else if (action === "export") {
        exportProject();
      } else if (action === "report") {
        download(S.project.id + ".report.md", U.Report.markdown(S.project, S.gate), "text/markdown");
        status("report ready");
      } else if (action === "certificate") {
        download(S.project.id + ".certificate.json", U.Report.json(S.project, S.gate));
        status("certificate ready");
      } else if (action === "aggregate-open") { ui.agg.hidden = false; renderAggregate(); }
      else if (action === "close-agg") { ui.agg.hidden = true; }
      else if (action === "aggregate-submit") { compileAggregate(); }
      else if (action === "check-pins") {
        U.Aggregate.checkPins(S.project, store()).then(function (r) {
          status(r.ok ? "pins verified · " + Object.keys(S.project.pins || {}).length + " child(ren)" : (r.diagnostics[0].code + " · " + r.diagnostics[0].why), !r.ok);
        });
      }
      else if (action === "fork-open") { ui.fork.hidden = false; renderFork(); }
      else if (action === "close-fork") { ui.fork.hidden = true; }
      else if (/^fork-(microgrid|blank|json)$/.test(action)) { doFork(action); }
      else if (action === "iface-open") { ui.iface.hidden = false; renderInterface(); }
      else if (action === "close-iface") { ui.iface.hidden = true; }
      else if (action === "iface-submit") { addInterface(); }
      else if (action === "pin-a" || action === "pin-b") {
        S.pins[action === "pin-a" ? "A" : "B"] = JSON.parse(JSON.stringify(S.project));
        S.diffRows = null;
        status("pin " + (action === "pin-a" ? "A" : "B") + " · " + (S.project.head.commit || "working copy"));
      }
      else if (action === "diff-open") {
        if (S.pins.A && S.pins.B) S.diffRows = U.Journal.diff(S.pins.A, S.pins.B);
        ui.diff.hidden = false; renderDiff();
      }
      else if (action === "close-diff") { ui.diff.hidden = true; }
      else if (action === "cherry") {
        var cherryId = t.getAttribute("data-layer");
        var other = Object.keys(S.project.branches || {}).filter(function (b) { return b !== S.project.head.branch; })[0];
        var from = global.prompt("Cherry-pick layer from branch", other || S.project.head.branch);
        if (!from) return;
        var picked = U.Journal.cherryPickLayer(S.project, from, cherryId, cherryId + "-copy");
        if (!picked.op && picked.diagnostics && picked.diagnostics.length) { status(picked.diagnostics[0].code + " · " + picked.diagnostics[0].why, true); return; }
        remember();
        store().putProject(picked.project).then(function (p) { S.project = p; status("cherry-picked " + cherryId + " from " + from); return refresh(); });
      }
      else if (action === "new") {
        var snap = U.NexusPresets ? U.NexusPresets.get("microgrid") : U.NexusIR.empty({});
        store().forkFromAtlas({ snapshot: snap, title: "Microgrid" }, { title: "Microgrid " + new Date().toISOString().slice(0, 10) }).then(function (p) { S.project = p; return refresh(); });
      } else if (action === "toggle") {
        store().setLayerEnabled(S.project.id, t.getAttribute("data-layer"), t.checked).then(refresh);
      } else if (action === "confirm") {
        var lid = t.getAttribute("data-layer");
        apply({ op: "layer", action: "confirm", layerId: lid, layer: lid, payload: { title: lid }, source: { module: "workbench", actor: "human" } });
      } else if (action === "archive") {
        var aid = t.getAttribute("data-layer");
        apply({ op: "layer", action: "archive", layerId: aid, layer: aid, payload: { title: aid } });
      } else if (action === "add-layer") { ui.add.hidden = false; renderAdd(); }
      else if (action === "close-add") { ui.add.hidden = true; }
      else if (action === "add-submit") { addLayer(); }
      else if (action === "add-component") {
        var pick = doc.getElementById("wb-comp-type");
        var compType = pick ? pick.value : "Bus";
        var prefix = compType.replace(/[^A-Za-z0-9]/g, "") + "-";
        var used = {};
        S.gate.materialized.ir.components.forEach(function (c) { used[c.id] = 1; });
        var n = 1; while (used[prefix + n]) n++;
        var activeLayer = Object.keys(S.gate.materialized.layers).filter(function (id) { return S.gate.materialized.layers[id].status === "active"; })[0] || "L0";
        apply({ op: "add", kind: "component", layer: activeLayer, payload: { id: prefix + n, type: compType } });
      }
      else if (action === "select") { S.selected = t.getAttribute("data-target"); renderCanvas(); renderInspector(); }
      else if (action === "verify-chain") {
        var v = U.Journal.verify(S.project);
        status(v.ok ? "chain verified · " + v.commits + " commit(s)" : v.problems[0].code + " · " + v.problems[0].construct, !v.ok);
      }
      else if (action === "branch") {
        var name = global.prompt("Branch name", "scenario-" + (Object.keys(S.project.branches).length + 1));
        if (!name) return;
        store().createBranch(S.project.id, name, S.project.head.branch, S.project.journal.length).then(function (r) { S.project = r.project; return refresh(); });
      } else if (action === "checkout") {
        var cid = t.getAttribute("data-commit");
        store().checkout(S.project.id, S.project.head.branch, cid).then(function (r) { S.project = r.project; return refresh(); });
      }
    }
    function onChange(ev) {
      if (ev.target === ui.theme) {
        var theme = ev.target.value;
        doc.documentElement.setAttribute("data-theme", theme);
        doc.documentElement.setAttribute("data-theme-mode", /^(paper|arctic|sand|lilac)$/.test(theme) ? "light" : "dark");
        try { global.localStorage.setItem("u3ve.theme", theme); } catch (e) {}
        return;
      }
      if (ev.target === ui.project) {
        store().getProject(ev.target.value).then(function (p) { if (p) { S.project = p; S.selected = null; return refresh(); } });
      } else if (ev.target === ui.branch) {
        store().checkout(S.project.id, ev.target.value, null).then(function (r) { S.project = r.project; return refresh(); });
      }
    }
    function onImport(ev) {
      var file = ev.target.files[0];
      if (!file) return;
      file.text().then(function (raw) { return store().importPack(raw); }).then(function (r) { S.project = r.project; status("imported"); return refresh(); })
        .catch(function (e) { status(e.message, true); });
    }

    build();
    doc.addEventListener("keydown", onKey);
    return store().listProjects().then(function (list) {
      if (list.length) return store().getProject(list[0].id);
      var snap = U.NexusPresets ? U.NexusPresets.get("microgrid") : U.NexusIR.empty({});
      return store().forkFromAtlas({ snapshot: snap, title: "Microgrid" }, { title: "Microgrid" });
    }).then(function (p) {
      S.project = p;
      return refresh();
    }).catch(function (e) { status("store error: " + e.message, true); });
  }

  U.Shell = { mount: mount };
  if (doc) {
    doc.addEventListener("DOMContentLoaded", function () {
      var root = doc.getElementById("u3ve-workbench");
      if (root) mount(root);
    });
  }
})(typeof window !== "undefined" ? window : globalThis);

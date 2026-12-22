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
    var S = { store: null, project: null, gate: null, status: "ready", busy: false, selected: null };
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
    function apply(op) {
      if (S.project.head.mode === "history") { status("history mode is read-only", true); return Promise.resolve(); }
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
      head.appendChild(button("New", "new"));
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

    function renderCanvas() {
      clear(ui.canvas);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "02 · X-RAY"));
      h.appendChild(el("span", "wb-meta", S.gate.route.id + " · " + (S.gate.structure ? (S.gate.structure.square ? "square" : "not square") : "no structure")));
      ui.canvas.appendChild(h);
      var m = S.gate.materialized;
      var stats = el("div", "wb-stats");
      [["components", m.ir.components.length], ["connections", m.ir.connections.length],
       ["fragments", m.ir.fragments.length], ["unknowns", S.gate.structure ? S.gate.structure.unknowns : 0],
       ["equations", S.gate.structure ? S.gate.structure.equations : 0], ["SCC blocks", S.gate.structure ? S.gate.structure.blocks.length : 0]]
        .forEach(function (x) { var c = el("div", "wb-stat"); c.appendChild(el("b", null, x[1])); c.appendChild(el("span", null, x[0])); stats.appendChild(c); });
      ui.canvas.appendChild(stats);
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
      } else if (action === "new") {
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

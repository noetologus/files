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
    var S = { store: null, project: null, gate: null, status: "ready", busy: false, selected: null, nexusSelected: null,
      pins: { A: null, B: null }, diffRows: null, undo: [], view: null, viewProject: null, drag: null,
      aggRows: null, aggObjective: { preset: "min_total_cost", custom: "" },
      tab: "xray", nexus: null, qualityOn: true, findings: null };
    // Tabs share one journal: switching a tab never resets project, branch, commit
    // or the selected layer (§2.1). Only the centre panel changes.
    var TABS = [
      { id: "xray", label: "X-RAY" },
      { id: "nexus", label: "Nexus Editor" },
      { id: "quality", label: "Quality Analyzer" },
      { id: "gates", label: "Gates & History" },
      { id: "llm", label: "LLM Connections" }
    ];
    var ui = {};

    function store() {
      if (!S.store) {
        /* v32.3 R-7.2: debounced auto-commit — a burst of edits becomes one
           commit after a pause, so a closed tab still leaves a checkpoint. */
        S.store = U.ProjectStore.create(
          global.indexedDB ? U.ProjectStore.idbAdapter("u3ve") : U.ProjectStore.memoryAdapter(),
          { autoCommitMs: 1200 }
        );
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
        if (U.FirmNodes) { U.FirmNodes.upsert(S.project); U.FirmNodes.select(S.project.id); }
        takeSolverReturn();
        render();
      });
    }
    /* v32.5 §2.1: the Solver's solution paints the Netcongestie overlay. */
    function takeSolverReturn() {
      if (!U.SolverReturn || !U.SolverReturn.peek) return;
      var doc = U.SolverReturn.peek();
      if (!doc) return;
      /* a solution for another project is not this project's overlay */
      if (doc.projectId && doc.projectId !== S.project.id) return;
      var res = U.SolverReturn.consume();
      if (!res) return;
      var mapped = U.SolverReturn.loads(S.gate.materialized.ir, res.values || {});
      S.loads = mapped.loads || {};
      if (S.nexus && S.nexus.setLoads) S.nexus.setLoads(S.loads);
      var ids = Object.keys(S.loads);
      var over = ids.filter(function (id) { return S.loads[id] > 0.95; }).length;
      if (ids.length) status("solution overlay · " + ids.length + " edge(s)" + (over ? " · " + over + " over 95%" : ""), !!over);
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
    function panelList() { return [ui.add, ui.agg, ui.fork, ui.iface, ui.diff, ui.atlas, ui.report].filter(Boolean); }
    function openModal(panel) {
      panelList().forEach(function (p) { p.hidden = p !== panel; });
      if (ui.modal) ui.modal.hidden = false;
      if (panel) {
        var first = panel.querySelector("input:not([type=file]), select, textarea") || panel.querySelector("button");
        if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 0);
        if (panel.scrollIntoView) setTimeout(function () { try { panel.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {} }, 0);
      }
    }
    function closeModal() {
      panelList().forEach(function (p) { p.hidden = true; });
      if (ui.modal) ui.modal.hidden = true;
    }
    function activeLayer() {
      var ids = Object.keys(S.gate.materialized.layers || {}).filter(function (id) {
        var l = S.gate.materialized.layers[id];
        return id !== "L0" && l.status === "active";
      });
      return ids.length ? ids[0] : "L0";
    }
    function uniqueProjectTitle(base) {
      return store().listProjects().then(function (list) { return U.WorkbenchM2.uniqueTitle(list, base); });
    }
    function loadProject(project) {
      if (!project) return Promise.resolve();
      S.project = project; S.selected = null; S.view = null; S.viewProject = null;
      if (U.FirmNodes) { U.FirmNodes.upsert(project); U.FirmNodes.select(project.id); }
      return refresh();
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
      if (ev.key === "Escape" && ui.modal && !ui.modal.hidden) { ev.preventDefault(); closeModal(); return; }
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
      /* The wordmark is the runtime version, not a hand-typed release label:
         the old literal stayed "v30 · M3" through five releases because it was
         not a carrier anyone swept. */
      brand.appendChild(el("span", "wb-version", "v" + ((U.VERSION && U.VERSION.text) || "—")));
      head.appendChild(brand);

      var themeWrap = el("label", "wb-field");
      themeWrap.appendChild(el("span", null, "Theme"));
      ui.theme = doc.createElement("select"); ui.theme.id = "wb-theme"; ui.theme.setAttribute("data-theme-select", ""); ui.theme.setAttribute("aria-label", "Theme");
      ["midnight", "neon-cyan", "neon-magenta", "neon-emerald", "neon-solar", "graphite", "paper", "arctic", "sand", "lilac"].forEach(function (name) {
        ui.theme.appendChild(opt(name, name, name === doc.documentElement.getAttribute("data-theme")));
      });
      themeWrap.appendChild(ui.theme); head.appendChild(themeWrap);

      var projectWrap = el("label", "wb-field");
      ui.projectLabel = el("span", null, "Project");
      projectWrap.appendChild(ui.projectLabel);
      ui.project = doc.createElement("select"); ui.project.id = "wb-project"; ui.project.setAttribute("aria-label", "Project");
      projectWrap.appendChild(ui.project); head.appendChild(projectWrap);
      head.appendChild(button("Load from Atlas", "atlas-open"));
      head.appendChild(button("Rename", "rename-project"));
      /* v32.5 §4.3 (WB-UX-01): the label names the object it deletes. */
      var del = button("Delete project", "delete-project", "ghost");
      del.setAttribute("data-testid", "delete-project");
      head.appendChild(del);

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
      head.appendChild(button("Export CIM JSON-LD", "export-cim"));
      head.appendChild(button("Report", "report"));
      head.appendChild(button("Certificate", "certificate"));
      head.appendChild(button("Fork", "fork-open"));
      head.appendChild(button("Pin A", "pin-a"));
      head.appendChild(button("Pin B", "pin-b"));
      head.appendChild(button("Diff", "diff-open"));
      head.appendChild(button("Interface", "iface-open"));
      head.appendChild(button("New", "new"));
      head.appendChild(button("Open in Solver", "open-solver", "primary"));
      head.appendChild(button("Open in Stand", "open-stand"));
      head.appendChild(button("VPP / Aggregate", "aggregate-open"));
      var importWrap = el("label", "wb-btn file");
      importWrap.appendChild(doc.createTextNode("Import"));
      ui.import = doc.createElement("input"); ui.import.type = "file"; ui.import.accept = ".json,.u3ve.json";
      ui.import.setAttribute("data-action", "import");
      importWrap.appendChild(ui.import); head.appendChild(importWrap);
      wrap.appendChild(head);

      var grid = el("div", "wb-grid");
      ui.layers = el("section", "wb-panel wb-layers"); ui.layers.setAttribute("aria-label", "Layers");
      ui.inspector = el("section", "wb-panel wb-inspector"); ui.inspector.setAttribute("aria-label", "Inspector");
      ui.center = el("div", "wb-center");
      ui.tabbar = el("div", "wb-tabs");
      ui.tabbar.setAttribute("role", "tablist");
      ui.tabbar.setAttribute("aria-label", "Workbench views");
      TABS.forEach(function (tab) {
        var b = el("button", "wb-tab", tab.label);
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("data-action", "tab");
        b.setAttribute("data-tab", tab.id);
        b.setAttribute("aria-selected", tab.id === S.tab ? "true" : "false");
        ui.tabbar.appendChild(b);
      });
      ui.center.appendChild(ui.tabbar);
      ui.canvas = el("section", "wb-panel wb-canvas"); ui.canvas.setAttribute("aria-label", "Model canvas");
      ui.canvas.setAttribute("data-tab-panel", "xray");
      ui.nexus = el("section", "wb-panel wb-nexus"); ui.nexus.setAttribute("aria-label", "Nexus editor");
      ui.nexus.setAttribute("data-tab-panel", "nexus");
      ui.nexusBody = el("div", "wb-nexus-body");
      ui.nexus.appendChild(ui.nexusBody);
      ui.quality = el("section", "wb-panel wb-quality"); ui.quality.setAttribute("aria-label", "Quality analyzer");
      ui.quality.setAttribute("data-tab-panel", "quality");
      ui.llm = el("section", "wb-panel wb-llm"); ui.llm.setAttribute("aria-label", "LLM connections");
      ui.llm.setAttribute("data-tab-panel", "llm");
      ui.center.appendChild(ui.canvas); ui.center.appendChild(ui.nexus); ui.center.appendChild(ui.quality);
      ui.center.appendChild(ui.llm);
      grid.appendChild(ui.layers); grid.appendChild(ui.center); grid.appendChild(ui.inspector);
      wrap.appendChild(grid);

      ui.gates = el("section", "wb-panel wb-gates"); ui.gates.setAttribute("aria-label", "Gates");
      ui.history = el("section", "wb-panel wb-history"); ui.history.setAttribute("aria-label", "History");
      wrap.appendChild(ui.gates); wrap.appendChild(ui.history);

      ui.modal = el("div", "wb-modal");
      ui.modal.hidden = true;
      ui.modalBody = el("div", "wb-modal-body");
      ui.modal.appendChild(ui.modalBody);
      wrap.appendChild(ui.modal);
      ui.add = el("section", "wb-panel wb-add");
      ui.add.hidden = true;
      ui.modalBody.appendChild(ui.add);
      ui.agg = el("section", "wb-panel wb-add wb-aggregate");
      ui.agg.hidden = true;
      ui.modalBody.appendChild(ui.agg);
      ui.fork = el("section", "wb-panel wb-add wb-fork");
      ui.fork.hidden = true;
      ui.modalBody.appendChild(ui.fork);
      ui.iface = el("section", "wb-panel wb-add wb-iface");
      ui.iface.hidden = true;
      ui.modalBody.appendChild(ui.iface);
      ui.diff = el("section", "wb-panel wb-add wb-diff");
      ui.diff.hidden = true;
      ui.modalBody.appendChild(ui.diff);
      ui.atlas = el("section", "wb-panel wb-add wb-atlas");
      ui.atlas.hidden = true;
      ui.modalBody.appendChild(ui.atlas);
      /* v32.5 §4.3: Report previews instead of silently downloading. */
      ui.report = el("section", "wb-panel wb-add wb-report");
      ui.report.hidden = true;
      ui.modalBody.appendChild(ui.report);
      root.appendChild(wrap);

      root.addEventListener("click", onClick);
      root.addEventListener("change", onChange);
      ui.import.addEventListener("change", onImport);
      ui.modal.addEventListener("click", function (ev) { if (ev.target === ui.modal) closeModal(); });
    }

    function render() {
      var p = S.project, gate = S.gate;
      if (S.viewProject !== p.id) { S.view = null; S.viewProject = p.id; }
      clear(ui.project); clear(ui.branch);
      store().listProjects().then(function (list) {
        var merged = U.FirmNodes ? U.FirmNodes.merge(list) : list;
        if (!merged.some(function (x) { return x.id === p.id; })) merged.push({ id: p.id, title: p.title });
        merged.forEach(function (x) { ui.project.appendChild(opt(x.id, x.title || x.id, x.id === p.id)); });
        if (ui.projectLabel) ui.projectLabel.textContent = "Project (" + merged.length + ")";
        Object.keys(p.branches || {}).forEach(function (b) { ui.branch.appendChild(opt(b, b, b === p.head.branch)); });
      });
      ui.commit.textContent = p.head.commit || "no commit";
      ui.commit.title = p.head.commit || "";
      renderLayers();
      setTab(S.tab);
      renderNexus();
      renderQuality();
      renderLLM();
      renderCanvas();
      renderInspector();
      renderGates();
      renderHistory();
      renderAdd();
      renderAggregate();
      renderFork();
      renderInterface();
      renderDiff();
      renderAtlas();
      if (p.head.mode === "history") status("history mode · read-only", true);
    }

    function setTab(id) {
      if (!TABS.some(function (t) { return t.id === id; })) id = "xray";
      S.tab = id;
      [ui.canvas, ui.nexus, ui.quality, ui.llm].forEach(function (panel) {
        if (panel) panel.hidden = panel.getAttribute("data-tab-panel") !== id;
      });
      if (ui.tabbar) {
        Array.prototype.forEach.call(ui.tabbar.children, function (b) {
          b.setAttribute("aria-selected", b.getAttribute("data-tab") === id ? "true" : "false");
        });
      }
      if (id === "gates" && ui.gates && ui.gates.scrollIntoView) {
        try { ui.gates.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {}
      }
      if (id === "nexus" && S.nexus) S.nexus.setSelected(S.nexusSelected);
      renderInspector();
    }

    /* §3.4: Layer 0 is the locked atlas prototype. An edit there must land in a
       new editable layer instead of being refused. */
    function editableLayer() {
      return new Promise(function (resolve) {
        var current = activeLayer();
        if (current !== "L0") return resolve(current);
        var id = "L-T";
        if (S.gate.materialized.layers && S.gate.materialized.layers[id]) return resolve(id);
        store().appendOp(S.project.id, { op: "layer", action: "create", layerId: id, layer: id,
          payload: { title: "Topology edits", kind: "topology", status: "active", fidelity: "L1" },
          source: { module: "nexus-editor", actor: "human" } }).then(function (r) {
          S.project = r.project; S.gate = U.Gates.run(S.project);
          resolve(id);
        });
      });
    }

    function onNexusEdit(event) {
      if (S.project.head.mode === "history") { status("history mode is read-only", true); return; }
      editableLayer().then(function (layer) {
        var mapped = U.NexusEditMap.toOp(event, { model: S.gate.materialized.ir, layer: layer });
        if (!mapped.op) {
          var d = mapped.diagnostics[0] || { code: "IMPORT-INVALID", why: "edit refused" };
          status(d.code + " · " + d.why, true);
          return;
        }
        return apply(mapped.op).then(function () {
          if (mapped.op.op === "presentation") status("layout saved (presentation, not model)");
          /* The removed component is no longer in the model: drop the selection
             instead of leaving the inspector on "the selected component is no
             longer in the model" forever. */
          if (event.kind === "remove-component" && S.nexusSelected === event.id) {
            S.nexusSelected = null;
            if (S.nexus && S.nexus.setSelected) S.nexus.setSelected(null);
            renderInspector();
          }
        });
      });
    }

    function renderNexus() {
      if (!ui.nexusBody || !U.NexusEditor) return;
      var readOnly = S.project.head.mode === "history";
      var palette = U.NexusOntology ? U.NexusOntology.palette().map(function (t) { return t.id; }) : [];
      if (!S.nexus) {
        S.nexus = U.NexusEditor.mount(ui.nexusBody, {
          getModel: function () { return S.gate.materialized.ir; },
          onEdit: onNexusEdit,
          /* Without this the inspector never learned what was clicked on the
             canvas, so the passport stayed empty. */
          onSelect: function (id) { S.nexusSelected = id; renderInspector(); },
          readOnly: readOnly,
          palette: palette,
          presentation: S.gate.materialized.presentation || {},
          loads: S.loads || {}
        });
      } else {
        S.nexus.setReadOnly(readOnly);
        /* Every materialization rebuilds presentation, so hand the live map over:
           a snapshot taken at mount is what made a dragged node snap back. */
        S.nexus.setModel(S.gate.materialized.ir, S.gate.materialized.presentation || {});
        if (S.nexus.setLoads) S.nexus.setLoads(S.loads || {});
      }
    }

    function qualityFindings() {
      if (!S.qualityOn || !U.Quality) return null;
      var mat = S.gate.materialized;
      var structure = null;
      try {
        if (U.NexusAssembler && U.NexusStructure) structure = U.NexusStructure.analyze(U.NexusAssembler.assemble(mat.ir));
      } catch (e) { structure = null; }
      return U.Quality.analyze(mat.ir, { interface: mat.interface, datasets: mat.datasets, structure: structure });
    }

    /* v32 §6–§9: the adequacy certificate is computed from the same compiled
       system the panels use, so what the panel shows and what a reader verifies
       cannot drift apart. `at` comes from the project, never from the clock. */
    function adequacyCertificate() {
      if (!S.gate || !S.gate.system || !U.Adequacy) return null;
      if (S.adequacy && S.adequacy.stateHash === S.gate.stateHash) return S.adequacy.certificate;
      var result = U.Adequacy.analyze(S.gate.system, { at: S.project.updatedAt || null });
      S.adequacy = { stateHash: S.gate.stateHash, certificate: result.ok ? result.certificate : null, error: result.ok ? null : result.code };
      return S.adequacy.certificate;
    }

    function renderAdequacy() {
      var box = el("div", "wb-adequacy");
      var head = el("div", "wb-finding-head");
      head.appendChild(el("strong", null, "ADEQUACY · §6–§9"));
      box.appendChild(head);
      var cert = adequacyCertificate();
      if (!cert) {
        box.appendChild(el("p", "wb-note", (S.adequacy && S.adequacy.error) || "No compiled system, no certificate."));
        return box;
      }
      var badge = el("span", "wb-badge", cert.verdict + " · score " + cert.score);
      head.appendChild(badge);
      box.appendChild(el("p", "wb-meta",
        "conservation " + cert.sections.conservation.length +
        " · fidelity " + cert.sections.fidelity.length +
        " · identifiability " + cert.sections.identifiability.length +
        " · loops " + cert.sections.loops.length +
        " · digest " + cert.digest));
      cert.checks.filter(function (c) { return c.status !== "pass"; }).slice(0, 6).forEach(function (c) {
        var card = el("div", "wb-finding " + (c.status === "fail" ? "error" : c.status === "warn" ? "warn" : "info"));
        card.appendChild(el("strong", null, c.id));
        card.appendChild(el("p", "wb-note", c.detail));
        /* v32.5 §4.2 (WB-QUAL-01): a balance that closes only through an
           undefined slack term gets a one-click close: declare that term as an
           input parameter (a journalled op). */
        var free = c.evidence && Array.isArray(c.evidence.freeTerms) ? c.evidence.freeTerms : [];
        if (/^ADEQ-CONSERVATION/.test(String(c.id)) && free.length) {
          free.slice(0, 4).forEach(function (term) {
            var b = el("button", "wb-btn", "→ Auto-close conservation balance (" + term + ")");
            b.type = "button"; b.setAttribute("data-action", "conservation-close"); b.setAttribute("data-term", term);
            card.appendChild(b);
          });
        }
        box.appendChild(card);
      });
      var b = el("button", "wb-btn", "Verify certificate");
      b.type = "button"; b.setAttribute("data-action", "adequacy-verify");
      box.appendChild(b);
      return box;
    }

    /* §10–§11: the LLM proposes, the repository proves. The panel drafts the task
       (closed schema + per-module inventory), validates the pasted answer through
       the sandbox and the monotone rule, and applies it only after a named human
       confirmation. */
    function llmTask() {
      if (!U.LLMQuality || !S.project) return null;
      if (!S.llm) S.llm = {};
      if (!S.llm.task || S.llm.stateHash !== S.gate.stateHash) {
        S.llm.task = U.LLMQuality.request(S.project, { findings: (S.findings && S.findings.findings) || [] });
        S.llm.stateHash = S.gate.stateHash;
        S.llm.result = null;
      }
      return S.llm.task;
    }

    function qualityTail() {
      if (!ui.quality) return;
      ui.quality.appendChild(renderAdequacy());
      ui.quality.appendChild(renderLLMTask());
    }

    function renderLLMTask() {
      var box = el("div", "wb-llm");
      var head = el("div", "wb-finding-head");
      head.appendChild(el("strong", null, "LLM QUALITY TASK · §10–§11"));
      head.appendChild(el("span", "wb-badge", U.LLMQuality ? U.LLMQuality.SCHEMA : "unavailable"));
      box.appendChild(head);
      var task = llmTask();
      if (!task) { box.appendChild(el("p", "wb-note", "No project, no task.")); return box; }
      box.appendChild(el("p", "wb-meta", "task " + task.taskId + " · " + task.modules.length + " module(s) in the inventory"));
      var draft = el("button", "wb-btn", "Draft task");
      draft.type = "button"; draft.setAttribute("data-action", "llm-task");
      box.appendChild(draft);
      if (S.llm.draft) {
        var pre = el("pre", "wb-llm-json", JSON.stringify(task, null, 1).slice(0, 4000));
        box.appendChild(pre);
      }
      var area = doc.createElement("textarea");
      area.className = "wb-llm-answer"; area.setAttribute("data-role", "llm-answer");
      area.setAttribute("placeholder", "paste the answer sealed against " + task.taskId);
      area.rows = 4; area.value = (S.llm && S.llm.answer) || "";
      area.addEventListener("input", function () { S.llm.answer = area.value; });
      box.appendChild(area);
      var by = doc.createElement("input");
      by.className = "wb-llm-by"; by.setAttribute("data-role", "llm-by");
      by.setAttribute("placeholder", "your name (required to confirm)");
      by.value = (S.llm && S.llm.by) || "";
      by.addEventListener("input", function () { S.llm.by = by.value; });
      box.appendChild(by);
      var validate = el("button", "wb-btn", "Validate answer");
      validate.type = "button"; validate.setAttribute("data-action", "llm-validate");
      box.appendChild(validate);
      if (S.llm.result) {
        var r = S.llm.result;
        var line = el("p", "wb-note", r.ok
          ? "sandbox OK · " + r.sandbox.applied.length + " op(s) · delta " + JSON.stringify(r.delta) + " · awaiting confirmation"
          : "refused · " + r.code + (r.reason ? " · " + r.reason : "") + (r.dropped && r.dropped.length ? " · dropped " + r.dropped.length : ""));
        box.appendChild(line);
        if (r.ok) {
          var confirm = el("button", "wb-btn", "Confirm and apply");
          confirm.type = "button"; confirm.setAttribute("data-action", "llm-confirm");
          box.appendChild(confirm);
        }
      }
      return box;
    }

    function validateLLMAnswer() {
      var task = llmTask();
      if (!task) return;
      var raw = (S.llm && S.llm.answer) || "";
      var answer = null;
      /* v32.5 §3.1: repair a fenced/truncated LLM answer before refusing it. */
      ensureJsonRepair().then(function (ok) {
        if (ok && U.sanitizeAndRepairJson && String(raw).trim()) {
          try { answer = U.sanitizeAndRepairJson(raw); } catch (e) { answer = null; }
        } else {
          try { answer = JSON.parse(raw); } catch (e) { answer = null; }
        }
        if (!answer) { status("LQ-SCHEMA · the answer is not JSON", true); return; }
        S.llm.result = U.LLMQuality.pipeline(answer, S.project, { taskId: task.taskId });
        var r = S.llm.result;
        status(r.ok ? "LQ-SANDBOX · " + r.sandbox.applied.length + " op(s) proven in the sandbox" : "LQ-REFUSED · " + r.code, !r.ok);
        render();
      });
    }

    function confirmLLM() {
      var r = S.llm && S.llm.result;
      if (!r || !r.ok) { status("LQ-NO-RESULT · validate an answer first", true); return; }
      var sealed = U.LLMQuality.confirm(r, { by: (S.llm.by || "").trim(), at: S.project.updatedAt || "", projectId: S.project.id });
      if (!sealed.ok) { status(sealed.code + " · " + (sealed.why || "confirmation refused"), true); return; }
      var chain = Promise.resolve(), applied = 0;
      sealed.receipt.ops.forEach(function (op) {
        chain = chain.then(function () {
          return store().appendOp(S.project.id, Object.assign({}, op)).then(function (res) {
            if (res.op) { S.project = res.project; applied++; }
          });
        });
      });
      return chain.then(function () {
        S.gate = U.Gates.run(S.project);
        S.llm.result = null; S.llm.answer = "";
        status("LLM proposal applied · " + applied + " op(s) · receipt " + sealed.receipt.digest);
        render();
      });
    }

    /* Each module may point at its own profile: Mathesis can run one model while
       the Workbench runs another. A binding stores the profile id only. */
    function llmStatus(text) {
      var node = ui.llm && ui.llm.querySelector("[data-llm-status]");
      if (node) node.textContent = text;
    }

    function importBindings(input) {
      var file = input && input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var parsed;
        try {
          parsed = (U.sanitizeAndRepairJson || (ensureJsonRepair(), null))
            ? U.sanitizeAndRepairJson(String(reader.result)) : JSON.parse(String(reader.result));
        } catch (e) { llmStatus("import: not JSON"); return; }
        var result = U.LLMConnections.importDoc(parsed, global.localStorage);
        llmStatus(result.ok ? "imported " + result.applied.join(", ") : "import refused: " + result.code);
        renderLLM();
      };
      reader.readAsText(file);
    }

    function testLLM(moduleId) {
      var resolved = U.LLMConnections.resolve(moduleId, global.localStorage);
      if (!resolved.ok) { llmStatus(moduleId + ": " + resolved.code); return; }
      var client = U.MathesisLLM;
      if (!client || typeof client.testConnection !== "function") {
        llmStatus(moduleId + ": profile saved; no test client on this page");
        return;
      }
      llmStatus(moduleId + ": testing " + (resolved.profile.model || resolved.profile.provider || "") + "…");
      Promise.resolve()
        .then(function () { return client.testConnection(resolved.profile, {}); })
        .then(function (res) { llmStatus(moduleId + ": " + (res && res.ok ? "ok" : ((res && res.code) || "failed"))); },
              function (err) { llmStatus(moduleId + ": " + (err && err.message ? err.message : "failed")); });
    }

    /* v32.5: two small modules load on their gesture, not on first paint. */
    function loadScriptOnce(url, probe) {
      if (probe()) return Promise.resolve(true);
      return new Promise(function (resolve) {
        var s = doc.createElement("script");
        s.src = url;
        s.onload = function () { resolve(!!probe()); };
        s.onerror = function () { resolve(false); };
        doc.head.appendChild(s);
      });
    }
    function ensureJsonRepair() { return loadScriptOnce("assets/json-repair.js", function () { return !!U.sanitizeAndRepairJson; }); }
    function ensureSolverHandoff() { return loadScriptOnce("assets/solver/solver-handoff.js", function () { return !!U.SolverHandoff; }); }
    function ensureNexusCim() { return loadScriptOnce("assets/nexus-cim.js", function () { return !!U.NexusCim; }); }

    /* Load the BYOK client on demand; resolve with the module or an error string. */
    function loadLLMClient() {
      if (U.MathesisLLM) return Promise.resolve(U.MathesisLLM);
      return new Promise(function (resolve) {
        var s = doc.createElement("script");
        s.src = "assets/mathesis/llm-client.js?v=eff36d80fe";
        s.onload = function () { resolve(U.MathesisLLM || null); };
        s.onerror = function () { resolve(null); };
        doc.head.appendChild(s);
      });
    }
    /* The key/profile form: provider, endpoint, model, key. The key is stored by
       the client in its own slot; this form never writes it into a binding. */
    function renderLLMSetup() {
      var box = el("div", "wb-llm-setup");
      box.setAttribute("data-llm-setup", "1");
      var LLM = U.MathesisLLM;
      if (!LLM) {
        box.appendChild(el("p", "wb-note", "Loading the LLM client…"));
        return box;
      }
      var provs = LLM.providers ? LLM.providers() : [];
      var sel = doc.createElement("select"); sel.id = "wb-llm-provider"; sel.setAttribute("aria-label", "LLM provider");
      provs.forEach(function (p) { sel.appendChild(opt(p.id, p.label || p.id, p.id === "openai")); });
      var base = doc.createElement("input"); base.id = "wb-llm-base"; base.placeholder = "Base URL"; base.value = "https://api.openai.com/v1";
      var model = doc.createElement("input"); model.id = "wb-llm-model"; model.placeholder = "Model"; model.value = "gpt-4o-mini";
      var key = doc.createElement("input"); key.id = "wb-llm-key"; key.type = "password"; key.placeholder = "API key (kept in this tab)";
      var name = doc.createElement("input"); name.id = "wb-llm-name"; name.placeholder = "Profile name";
      var remember = doc.createElement("input"); remember.type = "checkbox"; remember.id = "wb-llm-remember";
      var row = el("div", "wb-form");
      [sel, base, model, key, name].forEach(function (f) { row.appendChild(f); });
      var rem = el("label", "wb-toggle"); rem.appendChild(remember); rem.appendChild(el("span", null, "Remember the key on this device"));
      row.appendChild(rem);
      box.appendChild(row);
      sel.addEventListener("change", function () {
        var p = LLM.provider ? LLM.provider(sel.value) : null;
        if (!p) return;
        base.value = p.baseUrl || ""; model.value = (p.models && p.models[0]) || "";
      });
      var save = el("button", "wb-btn primary", "Save profile");
      save.type = "button"; save.setAttribute("data-action", "llm-setup-save");
      box.appendChild(save);
      return box;
    }
    function saveLLMSetup() {
      var LLM = U.MathesisLLM;
      if (!LLM) { status("LLM client is not loaded", true); return; }
      var pick = function (id) { return doc.getElementById(id) ? doc.getElementById(id).value : ""; };
      var cfg = LLM.normalizeConfig({ provider: pick("wb-llm-provider"), baseUrl: pick("wb-llm-base"),
        model: pick("wb-llm-model"), key: pick("wb-llm-key"), name: pick("wb-llm-name"),
        remember: !!(doc.getElementById("wb-llm-remember") && doc.getElementById("wb-llm-remember").checked) });
      if (!cfg.baseUrl) { status("the endpoint is empty", true); return; }
      LLM.saveConfig(global.localStorage, cfg);
      if (cfg.key) cfg.keyRef = LLM.saveKey(global.localStorage, global.sessionStorage, cfg);
      var saved = LLM.saveProfile(global.localStorage, cfg);
      doc.getElementById("wb-llm-key").value = "";
      status("LLM profile saved · " + saved.name + (cfg.key ? " · key set" : " · no key"));
      S.llmSetupOpen = false;
      renderLLM();
    }
    function openLLMSetup() {
      S.llmSetupOpen = true;
      renderLLM();
      loadLLMClient().then(function (mod) {
        if (!mod) { status("LLM client could not be loaded", true); return; }
        if (S.llmSetupOpen) renderLLM();
      });
    }

    function renderLLM() {
      if (!ui.llm) return;
      clear(ui.llm);
      var head = el("div", "wb-panel-head");
      head.appendChild(el("span", "wb-eyebrow", "05 · LLM CONNECTIONS"));
      ui.llm.appendChild(head);
      if (!U.LLMConnections) { ui.llm.appendChild(el("p", "wb-note", "The bindings module is not loaded.")); return; }
      ui.llm.appendChild(el("p", "wb-note",
        "Bind a saved profile to each studio. The key stays in its own slot and never enters a binding, an export or a handoff."));
      var table = el("div", "wb-table");
      var names = U.LLMConnections.profiles(global.localStorage).map(function (p) { return p.name; });
      U.LLMConnections.describe(global.localStorage).forEach(function (row) {
        var line = el("div", "wb-row");
        line.appendChild(el("span", "wb-cell wb-cell-name", row.label));
        var select = doc.createElement("select");
        select.setAttribute("data-llm-module", row.module);
        select.setAttribute("aria-label", row.label + " profile");
        var none = doc.createElement("option");
        none.value = ""; none.textContent = "active profile";
        select.appendChild(none);
        names.forEach(function (name) {
          var option = doc.createElement("option");
          option.value = name; option.textContent = name;
          if (name === row.profileId) option.selected = true;
          select.appendChild(option);
        });
        line.appendChild(select);
        var state = row.profileId ? (row.model || row.provider || "bound") : "falls back to active";
        line.appendChild(el("span", "wb-cell", state + (row.keyPresent ? " · key set" : " · no key")));
        var test = el("button", "wb-mini", "Test");
        test.type = "button";
        test.setAttribute("data-action", "llm-test");
        test.setAttribute("data-llm-test", row.module);
        line.appendChild(test);
        table.appendChild(line);
      });
      ui.llm.appendChild(table);
      var actions = el("div", "wb-actions");
      /* v32.4 §4.3: configure the key and the profile from this tab. The client
         (llm-client.js, 98 KB) is not a static script on this page — the page
         budget is a ceiling — so it is pulled on first use. */
      var setupBtn = el("button", "wb-mini", "Настроить API-ключ и профиль");
      setupBtn.type = "button"; setupBtn.setAttribute("data-action", "llm-setup");
      actions.appendChild(setupBtn);
      if (S.llmSetupOpen) ui.llm.appendChild(renderLLMSetup());
      var exportBtn = el("button", "wb-mini", "Export bindings");
      exportBtn.type = "button"; exportBtn.setAttribute("data-action", "llm-export");
      var importInput = doc.createElement("input");
      importInput.type = "file"; importInput.accept = "application/json,.json";
      importInput.setAttribute("data-action", "llm-import"); importInput.hidden = true;
      var importLabel = el("label", "wb-mini", "Import bindings");
      importLabel.appendChild(importInput);
      actions.appendChild(exportBtn); actions.appendChild(importLabel);
      ui.llm.appendChild(actions);
      var out = el("div", "wb-note");
      out.setAttribute("data-llm-status", "1");
      ui.llm.appendChild(out);
    }

    function renderQuality() {
      if (!ui.quality) return;
      clear(ui.quality);
      var head = el("div", "wb-panel-head");
      head.appendChild(el("span", "wb-eyebrow", "04 · QUALITY ANALYZER"));
      ui.quality.appendChild(head);
      var toggle = el("label", "wb-toggle");
      var box = doc.createElement("input");
      box.type = "checkbox"; box.checked = !!S.qualityOn; box.setAttribute("data-action", "quality-toggle");
      toggle.appendChild(box);
      toggle.appendChild(el("span", null, "Deterministic analyzer"));
      ui.quality.appendChild(toggle);
      if (!S.qualityOn) {
        ui.quality.appendChild(el("p", "wb-note", "Analyzer is off. Workbench behaves as before v31."));
        qualityTail();
        return;
      }
      var result = qualityFindings();
      S.findings = result;
      if (!result || !result.findings.length) {
        // A clean model still deserves its certificate; returning here used to
        // hide the adequacy block exactly when everything was in order.
        ui.quality.appendChild(el("p", "wb-note", "No findings: the model passes every deterministic rule."));
        qualityTail();
        return;
      }
      ui.quality.appendChild(el("p", "wb-meta", result.summary.total + " finding(s) · " + result.summary.actionable + " actionable · " + result.summary.blocking + " blocking"));
      result.findings.forEach(function (f, i) {
        var card = el("div", "wb-finding " + f.severity);
        var title = el("div", "wb-finding-head");
        title.appendChild(el("strong", null, f.code + " · " + f.class));
        title.appendChild(el("span", "wb-badge", f.target));
        card.appendChild(title);
        card.appendChild(el("p", "wb-note", f.why + " → " + f.unlock));
        if (f.suggestedOps.length) {
          var b = el("button", "wb-btn", "Apply " + f.suggestedOps.length + " op(s)");
          b.type = "button"; b.setAttribute("data-action", "quality-apply"); b.setAttribute("data-finding", String(i));
          card.appendChild(b);
        }
        ui.quality.appendChild(card);
      });
      qualityTail();
    }

    /* §4.4: sandbox first, then append. A finding that would regress the model is
       refused with a code, never applied silently. */
    function applyFinding(index) {
      var result = S.findings;
      var f = result && result.findings[index];
      if (!f) return;
      editableLayer().then(function (layer) {
        var draft = JSON.parse(JSON.stringify(S.project));
        var ops = f.suggestedOps.map(function (op) { return Object.assign({ layer: layer }, op); });
        for (var i = 0; i < ops.length; i++) {
          var r = U.Journal.append(draft, ops[i]);
          if (!r.op) {
            var d = r.diagnostics[0] || {};
            status("QUALITY-REGRESSION · " + (d.code || "refused") + " · " + (d.why || "op rejected"), true);
            return;
          }
          draft = r.project;
        }
        var layerId = "Q-" + f.code;
        return store().appendOp(S.project.id, { op: "layer", action: "create", layerId: layerId, layer: layerId,
          payload: { title: "Quality: " + f.code, kind: "quality", status: "active", fidelity: "L1" },
          source: { module: "quality", actor: "human" } }).then(function (r0) {
          S.project = r0.project;
          var chain = Promise.resolve();
          ops.forEach(function (op) {
            chain = chain.then(function () {
              return store().appendOp(S.project.id, Object.assign({}, op, { layer: layerId })).then(function (r) {
                if (r.op) S.project = r.project;
              });
            });
          });
          return chain.then(function () {
            S.gate = U.Gates.run(S.project);
            status("applied " + f.code + " · " + ops.length + " op(s) in " + layerId);
            render();
          });
        });
      });
    }

    function layerRow(id, layer) {
      var row = el("div", "wb-layer");
      var cb = doc.createElement("input"); cb.type = "checkbox"; cb.checked = !!S.gate.materialized.enabled[id];
      cb.setAttribute("data-action", "toggle"); cb.setAttribute("data-layer", id); cb.setAttribute("aria-label", "Enable " + id);
      row.appendChild(cb);
      var main = el("div", "wb-layer-main");
      main.appendChild(el("strong", null, id + " · " + (layer.title || id)));
      var meta = el("div", "wb-meta");
      meta.appendChild(el("span", "wb-badge", U.WorkbenchM2.layerBadge(id, layer)));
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
      add.disabled = S.project.head.mode === "history";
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
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function fitView(contentW, contentH, vw, vh) {
      var scale = clamp(Math.min((vw - 36) / Math.max(1, contentW), (vh - 30) / Math.max(1, contentH)), 0.25, 1.25);
      return { scale: scale, x: (vw - contentW * scale) / 2, y: (vh - contentH * scale) / 2, vw: vw, vh: vh, contentW: contentW, contentH: contentH };
    }
    function applyView() {
      if (!ui.world || !S.view) return;
      ui.world.setAttribute("transform", "translate(" + S.view.x + "," + S.view.y + ") scale(" + S.view.scale + ")");
      if (ui.zoomLabel) ui.zoomLabel.textContent = Math.round(S.view.scale * 100) + "%";
    }
    function zoomAt(factor, px, py) {
      if (!S.view) return;
      var v = S.view, next = clamp(v.scale * factor, 0.25, 3);
      var k = next / v.scale;
      v.x = px - (px - v.x) * k;
      v.y = py - (py - v.y) * k;
      v.scale = next;
      applyView();
    }
    function pointInView(ev) {
      var rect = ui.xray.getBoundingClientRect();
      var v = S.view || { vw: rect.width || 1, vh: rect.height || 1 };
      return { x: (ev.clientX - rect.left) * (v.vw / (rect.width || v.vw)), y: (ev.clientY - rect.top) * (v.vh / (rect.height || v.vh)) };
    }
    function bindXray() {
      if (!ui.xray) return;
      ui.xray.addEventListener("wheel", function (ev) {
        if (!S.view) return;
        ev.preventDefault();
        var p = pointInView(ev);
        zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
      }, { passive: false });
      ui.xray.addEventListener("pointerdown", function (ev) {
        if (!S.view || ev.button !== 0 || ev.target.closest("[data-action]")) return;
        var p = pointInView(ev);
        S.drag = { x: p.x, y: p.y, vx: S.view.x, vy: S.view.y, moved: false };
        try { ui.xray.setPointerCapture(ev.pointerId); } catch (e) {}
      });
      ui.xray.addEventListener("pointermove", function (ev) {
        if (!S.drag || !S.view) return;
        var p = pointInView(ev);
        var dx = p.x - S.drag.x, dy = p.y - S.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) S.drag.moved = true;
        S.view.x = S.drag.vx + dx;
        S.view.y = S.drag.vy + dy;
        applyView();
      });
      ui.xray.addEventListener("pointerup", function () { S.drag = null; });
      ui.xray.addEventListener("pointercancel", function () { S.drag = null; });
    }

    /* One X-RAY node; a search hit is emphasised, a miss dimmed. */
    function xrayNode(n, pt, q) {
      var hay = (String(n.key || "") + " " + String(n.label || "") + " " + (n.target || "")).toLowerCase();
      var miss = q && hay.indexOf(q) < 0;
      var g = svgEl("g", { "class": "xr-node xr-" + n.kind + " xr-" + (n.status || "matched") + (miss ? " xr-dim" : (q ? " xr-hit" : "")), "data-action": "select", "data-target": n.target || (n.kind === "eq" ? "eq:" + n.key : "sym:" + n.key) });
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
      return g;
    }
    function renderXray() {
      if (!ui.xray) return;
      clear(ui.xray);
      if (!S.gate.system || !S.gate.structure) { ui.xray.appendChild(el("p", "wb-note", "No structure to draw.")); return; }
      var layout = U.Xray.layout(S.gate.system, S.gate.structure, { materialized: S.gate.materialized, seed: S.gate.stateHash });
      var rows = layout.nodes.map(function (n) { return n.row; });
      var minRow = rows.length ? Math.min.apply(null, rows) : 0;
      var maxRow = rows.length ? Math.max.apply(null, rows) : 0;
      var contentH = Math.max(220, (maxRow - minRow + 1) * 22 + 30);
      var contentW = Math.max(320, layout.columns * 180 + 140);
      var vw = Math.max(360, Math.round(ui.xray.clientWidth || 900));
      var vh = 460;
      if (!S.view || S.view.vw !== vw) S.view = fitView(contentW, contentH, vw, vh);
      var svg = svgEl("svg", { viewBox: "0 0 " + vw + " " + vh, width: "100%", height: "100%", preserveAspectRatio: "none", role: "img", "aria-label": "X-RAY bipartite graph" });
      svg.setAttribute("class", "wb-xray-svg");
      var world = svgEl("g", { "class": "wb-xray-world" });
      ui.world = world;
      svg.appendChild(world);
      var pos = U.Xray.positions(layout);
      var searchQ = String(S.xraySearch || "").trim().toLowerCase();
      layout.edges.forEach(function (e) {
        var a = pos[e[0]], b = pos[e[1]];
        if (!a || !b) return;
        world.appendChild(svgEl("line", { x1: a.x + 58, y1: a.y, x2: b.x - 6, y2: b.y, "class": "xr-edge" }));
      });
      var q = String(S.xraySearch || "").trim().toLowerCase();
      layout.nodes.forEach(function (n) { world.appendChild(xrayNode(n, pos[n.id], q)); });
      ui.xray.appendChild(svg);
      var tools = el("div", "wb-xray-tools");
      [["zoom-in", "+", "Zoom in"], ["zoom-out", "−", "Zoom out"], ["zoom-reset", "100%", "Reset zoom"], ["zoom-fit", "Fit to screen", "Fit to screen"]].forEach(function (x) {
        var b = el("button", "wb-btn", x[1]); b.type = "button"; b.setAttribute("data-action", x[0]); b.title = x[2]; b.setAttribute("aria-label", x[2]);
        tools.appendChild(b);
      });
      ui.zoomLabel = el("span", "wb-zoom-label", Math.round(S.view.scale * 100) + "%");
      tools.appendChild(ui.zoomLabel);
      ui.xray.appendChild(tools);
      applyView();
      bindXray();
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
      /* v32.5 §4.3 (WB-XRAY-01): quick search over the X-RAY graph. */
      var search = doc.createElement("input");
      search.type = "search"; search.id = "wb-xray-search"; search.className = "wb-xray-search";
      search.setAttribute("aria-label", "Search X-RAY nodes, variables, equations");
      search.setAttribute("placeholder", "Search nodes, variables, equations…");
      search.value = S.xraySearch || "";
      search.addEventListener("input", function () { S.xraySearch = search.value; renderXray(); });
      h.appendChild(search);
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

    function symbolForAddress(addr) {
      var symbols = S.gate.system && S.gate.system.symbols || {};
      var m = /^sym:([A-Za-z_][A-Za-z0-9_]*)$/.exec(addr || "");
      if (m) return { id: m[1], symbol: symbols[m[1]] || null };
      m = /^comp:([^.]+)(?:\.param:([^.]*))?$/.exec(addr || "");
      if (!m) return null;
      var found = Object.keys(symbols).map(function (k) {
        var x = symbols[k] || {};
        return { id: k, symbol: x };
      }).filter(function (row) {
        return row.symbol.component === m[1] && (!m[2] || row.symbol.quantity === m[2] || row.id === m[1] + "_" + m[2]);
      })[0];
      return found || null;
    }
    function currentEquation(id) {
      var rows = (S.gate.system && S.gate.system.equations || []).concat((S.gate.materialized && S.gate.materialized.ir && S.gate.materialized.ir.fragments) || []);
      return rows.filter(function (e) { return e && e.id === id; })[0] || null;
    }
    function inspectorRow(label, value) {
      var row = el("div", "wb-meta");
      row.appendChild(el("span", "wb-kind", label));
      row.appendChild(el("code", "wb-address", value == null || value === "" ? "—" : String(value)));
      return row;
    }
    function renderInspector() {
      clear(ui.inspector);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "03 · INSPECTOR"));
      ui.inspector.appendChild(h);
      /* v32.4 §2.2: a commit checkout is a read-only view. The banner names the
         mode and every edit control below is disabled. */
      if (S.project.head.mode === "history") {
        var b = el("p", "wb-history-banner", "History view mode (read-only) — pick a branch head to edit.");
        b.setAttribute("data-history-banner", "1");
        ui.inspector.appendChild(b);
      }
      if (S.tab === "nexus" && S.nexusSelected) { renderNexusInspector(); return; }
      if (S.tab === "nexus") { ui.inspector.appendChild(el("p", "wb-note", "Select a component on the Nexus canvas to see its passport.")); return; }
      if (!S.selected) { ui.inspector.appendChild(el("p", "wb-note", "Select a fragment in X-RAY to inspect its provenance.")); return; }
      var addr = S.selected, isEq = /^eq:/.test(addr), eq = isEq ? currentEquation(addr.slice(3)) : null;
      var hit = isEq ? null : symbolForAddress(addr);
      var identity = isEq ? addr.slice(3) : (hit ? hit.id : addr);
      var sourceAddr = addr, defining = null;
      if (!isEq) {
        defining = (S.gate.system && S.gate.system.equations || []).filter(function (e) { return e && e.lhs === identity; })[0];
        if (defining) sourceAddr = "eq:" + defining.id;
      }
      var layer = "L0";
      var active = U.Refine.active(S.gate.materialized, sourceAddr);
      if (active) layer = active.layer;
      ui.inspector.appendChild(el("code", "wb-address", addr));
      ui.inspector.appendChild(inspectorRow("id", identity));
      ui.inspector.appendChild(inspectorRow("source layer", layer));
      if (isEq && eq) {
        ui.inspector.appendChild(inspectorRow("formula", eq.lhs + " = " + eq.rhs));
        ui.inspector.appendChild(inspectorRow("kind", eq.kind || "equation"));
        ui.inspector.appendChild(inspectorRow("unit", eq.unit || "—"));
      } else if (hit && hit.symbol) {
        var sym = hit.symbol;
        if (defining) ui.inspector.appendChild(inspectorRow("formula", defining.lhs + " = " + defining.rhs));
        ui.inspector.appendChild(inspectorRow("role", sym.role || "—"));
        ui.inspector.appendChild(inspectorRow("value", sym.value != null ? sym.value : (sym.initial != null ? sym.initial : "—")));
        ui.inspector.appendChild(inspectorRow("unit", sym.unit || "—"));
        ui.inspector.appendChild(inspectorRow("quantity", sym.quantity || "—"));
        ui.inspector.appendChild(inspectorRow("component", sym.component || "—"));
      } else {
        ui.inspector.appendChild(el("p", "wb-note", "This address is not present in the enabled model."));
      }
      var chain = U.Refine.chain(S.gate.materialized, sourceAddr);
      var history = el("div", "wb-inspector-history");
      history.appendChild(el("strong", null, "Override history"));
      if (!chain.length) history.appendChild(el("p", "wb-note", "No refine stack; the definition comes from the snapshot."));
      chain.forEach(function (x) {
        var row = el("div", "wb-chain");
        row.appendChild(el("span", "wb-badge", x.badge));
        row.appendChild(el("span", null, "L" + x.seq + " · " + x.layer));
        if (x.evidence) row.appendChild(el("span", "wb-evidence", x.evidence.datasetHash || x.evidence.fileHash || "evidence"));
        history.appendChild(row);
      });
      ui.inspector.appendChild(history);
      var edit = el("button", "wb-btn", "Edit in layer");
      edit.type = "button"; edit.setAttribute("data-action", "edit-selected");
      edit.disabled = S.project.head.mode === "history";
      ui.inspector.appendChild(edit);
      var layers = Object.keys(S.gate.materialized.layers).filter(function (id) { return S.gate.materialized.layers[id].status === "draft"; });
      if (layers.length) ui.inspector.appendChild(el("p", "wb-note", "Draft: " + layers.join(", ")));
    }

    /* v32.4 §2.2: the passport edits. A parameter is a number (with bounds from
       the ontology when it has them) or free text — the `p.u.` unit is a ratio,
       not a label, so it never reaches the field suffix. */
    /* Bounds/step from the ontology go on a numeric field; text stays text. */
    function nexusParamInput(c, k, prm, v, readOnly) {
      var input = doc.createElement("input");
      input.className = "wb-param-input";
      input.setAttribute("data-nexus-param", c.id);
      input.setAttribute("data-param", k);
      input.setAttribute("aria-label", (prm.label || k) + (prm.unit ? " (" + prm.unit + ")" : ""));
      var isText = prm.unit === "text" || typeof v !== "number";
      input.type = isText ? "text" : "number";
      ["min", "max", "step"].forEach(function (b) {
        if (!isText && typeof prm[b] === "number") input[b] = String(prm[b]);
      });
      if (!isText && !input.step) input.step = "any";
      input.value = String(v);
      input.disabled = !!readOnly;
      return input;
    }
    function nexusParamRows(c, type, readOnly) {
      var rows = [];
      Object.keys(type.params || {}).forEach(function (k) {
        var prm = type.params[k], v = c.params ? c.params[k] : null;
        if (v == null || v === "") return;
        var row = el("div", "wb-meta");
        row.appendChild(el("span", "wb-kind", prm.label || k));
        row.appendChild(nexusParamInput(c, k, prm, v, readOnly));
        if (prm.unit && prm.unit !== "p.u.") row.appendChild(el("span", "wb-param-unit", prm.unit));
        rows.push(row);
      });
      return rows;
    }

    function nexusPortsText(c) {
      var ports = U.NexusOntology && U.NexusOntology.portsOf ? U.NexusOntology.portsOf(c) : [];
      if (!ports.length) return null;
      return ports.map(function (x) { return x.id + " · " + x.domain; }).join(", ");
    }

    function nexusConnectionBox(c, ir, readOnly) {
      var conns = (ir.connections || []).filter(function (e) {
        return e && e.from && e.to && (e.from.component === c.id || e.to.component === c.id);
      });
      var box = el("div", "wb-inspector-history");
      box.appendChild(el("strong", null, "Connections"));
      if (!conns.length) box.appendChild(el("p", "wb-note", "No connections yet: click a port, then a target port."));
      conns.forEach(function (e) {
        var line = el("div", "wb-chain");
        line.appendChild(el("span", null, e.from.component + "." + e.from.port + " → " + e.to.component + "." + e.to.port + (e.domain ? " · " + e.domain : "")));
        var x = el("button", "wb-btn ghost wb-conn-remove", "×");
        x.type = "button";
        x.setAttribute("data-action", "remove-connection");
        x.setAttribute("data-conn", e.id);
        x.setAttribute("aria-label", "Remove connection " + e.from.component + "." + e.from.port + " → " + e.to.component + "." + e.to.port);
        x.disabled = !!readOnly;
        line.appendChild(x);
        box.appendChild(line);
      });
      return box;
    }

    /* The passport of a typed component: what it is, what it carries, and where
       it came from. The Nexus canvas is the model, so a node that cannot be
       inspected is a node the reader has to guess about. */
    function renderNexusInspector() {
      var ir = (S.gate.materialized && S.gate.materialized.ir) || {};
      var readOnly = S.project.head.mode === "history";
      var c = (ir.components || []).filter(function (x) { return x && x.id === S.nexusSelected; })[0];
      if (!c) { ui.inspector.appendChild(el("p", "wb-note", "The selected component is no longer in the model.")); return; }
      var type = (U.NexusOntology && U.NexusOntology.types && U.NexusOntology.types[c.type]) || { params: {} };
      ui.inspector.appendChild(el("code", "wb-address", c.id));
      ui.inspector.appendChild(inspectorRow("label", c.label || c.id));
      ui.inspector.appendChild(inspectorRow("type", c.type));
      nexusParamRows(c, type, readOnly).forEach(function (row) { ui.inspector.appendChild(row); });
      var portsText = nexusPortsText(c);
      if (portsText) ui.inspector.appendChild(inspectorRow("ports", portsText));
      ui.inspector.appendChild(nexusConnectionBox(c, ir, readOnly));
      var prov = c.provenance || {};
      ui.inspector.appendChild(inspectorRow("source", prov.source));
      ui.inspector.appendChild(inspectorRow("ref", prov.ref));
    }

    /* v32.4 §4.3: the gate speaks plain language. The machine code stays in the
       small print (a reader comparing with a report still finds it), while the
       headline names the problem and the button names the action. */
    var GATE_PLAIN = {
      "STRUCT-UNDER": "Fewer equations than unknowns — a variable is not defined yet",
      "STRUCT-OVER": "More equations than unknowns — one equation is redundant",
      "DANGLING-CONNECTION": "A connection points at a component that is gone",
      "ALGEBRAIC-CYCLE": "An algebraic loop has no integrator to close it",
      "UNIT-CONFLICT": "Units on the two sides do not match",
      "UNIT-SCALE-MISMATCH": "Same unit in two scales (for example MW and kW)",
      "SYMBOL-CONFLICT": "Two definitions share one name",
      "TARGET-NOT-FOUND": "An operation names something that does not exist",
      "DRAFT-LLM": "A draft layer is enabled but not confirmed",
      "IMPORT-INVALID": "The text cannot be read as an equation"
    };
    function gatePlain(code) { return GATE_PLAIN[code] || ""; }
    function gateFix(r, card) {
      if (r.code === "STRUCT-UNDER" && r.construct) {
        String(r.construct).split(",").filter(Boolean).slice(0, 6).forEach(function (name) {
          var b = el("button", "wb-btn wb-unlock", "Declare " + name.trim() + " as an input parameter");
          b.type = "button"; b.setAttribute("data-action", "declare-missing"); b.setAttribute("data-var", name.trim());
          card.appendChild(b);
        });
        return;
      }
      if (r.code === "DANGLING-CONNECTION") {
        var id = String(r.construct || "").replace(/^conn:/, "");
        var rm = el("button", "wb-btn wb-unlock", "Remove the dangling connection");
        rm.type = "button"; rm.setAttribute("data-action", "remove-connection"); rm.setAttribute("data-conn", id);
        card.appendChild(rm);
        return;
      }
      if (r.unlock) card.appendChild(el("p", "wb-unlock", "→ " + r.unlock));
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
        var plain = gatePlain(r.code);
        card.appendChild(el("strong", null, plain || (r.code + " · " + r.construct)));
        card.appendChild(el("p", "wb-gate-code", r.code + " · " + r.construct));
        card.appendChild(el("p", null, r.why));
        gateFix(r, card);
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
      area.placeholder = "One equation per line, for example: P_total = P_solar + P_wind\nFor CSV, choose a file below.";
      var hint = el("p", "wb-hint", "Left of '=' is the new variable, right is its formula. 'x + y = z' becomes 'z = x + y'.");
      hint.setAttribute("data-add-hint", "1");
      var file = doc.createElement("input"); file.type = "file"; file.id = "wb-add-file"; file.accept = ".csv,.json";
      var go = el("button", "wb-btn primary", "Add"); go.type = "button"; go.setAttribute("data-action", "add-submit");
      function sync() {
        var hasText = !!area.value.trim();
        var hasFile = !!(file.files && file.files[0]);
        go.disabled = kind.value === "data" ? !hasFile : !hasText;
      }
      area.addEventListener("input", sync); file.addEventListener("change", sync); kind.addEventListener("change", sync);
      form.appendChild(title); form.appendChild(kind); form.appendChild(area); form.appendChild(hint); form.appendChild(file); form.appendChild(go);
      ui.add.appendChild(form);
      sync();
    }

    function seedAggregateRows(projects) {
      if (S.aggRows) return;
      var pins = Object.keys(S.project.pins || {});
      if (pins.length) {
        S.aggRows = pins.map(function (alias) { return { id: S.project.pins[alias].projectId, alias: alias, checked: true }; });
      } else {
        S.aggRows = projects.slice(0, 2).map(function (p, i) { return { id: p.id, alias: "p" + (i + 1), checked: false }; });
      }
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
      store().listProjects().then(function (projects) {
        var available = projects.filter(function (x) { return x.id !== S.project.id; });
        seedAggregateRows(available);
        var list = el("div", "wb-agg-list");
        S.aggRows.forEach(function (rowState, i) {
          var row = el("label", "wb-agg-row");
          var cb = doc.createElement("input"); cb.type = "checkbox"; cb.checked = !!rowState.checked; cb.setAttribute("data-agg-project", rowState.id || "");
          var pick = doc.createElement("select"); pick.setAttribute("data-agg-select", String(i)); pick.setAttribute("aria-label", "Child project " + (i + 1));
          available.forEach(function (x) { pick.appendChild(opt(x.id, x.title || x.id, x.id === rowState.id)); });
          var alias = doc.createElement("input"); alias.type = "text"; alias.value = rowState.alias || "p" + (i + 1); alias.setAttribute("data-agg-alias", String(i)); alias.setAttribute("aria-label", "Alias " + (i + 1));
          var rm = el("button", "wb-btn ghost", "Remove"); rm.type = "button"; rm.setAttribute("data-action", "agg-remove"); rm.setAttribute("data-agg-index", String(i));
          row.appendChild(cb); row.appendChild(pick); row.appendChild(alias); row.appendChild(rm);
          list.appendChild(row);
        });
        if (!list.children.length) list.appendChild(el("p", "wb-note", "Create or import a second project first."));
        ui.agg.appendChild(list);
        var add = el("button", "wb-btn", "+ Add child node"); add.type = "button"; add.setAttribute("data-action", "agg-add-child");
        ui.agg.appendChild(add);
        var objective = el("div", "wb-form");
        var objLabel = el("label", "wb-field"); objLabel.appendChild(el("span", null, "Aggregate Objective"));
        var obj = doc.createElement("select"); obj.id = "wb-agg-objective";
        [["min_total_cost", "Minimize total cost"], ["min_total_co2", "Minimize total CO2"], ["min_grid_import", "Minimize grid import"], ["custom", "Custom formula"]].forEach(function (x) { obj.appendChild(opt(x[0], x[1], x[0] === S.aggObjective.preset)); });
        objLabel.appendChild(obj); objective.appendChild(objLabel);
        var custom = doc.createElement("input"); custom.id = "wb-agg-objective-custom"; custom.placeholder = "p1__gas_p * p1__gas_cost + ..."; custom.value = S.aggObjective.custom || "";
        custom.hidden = S.aggObjective.preset !== "custom"; objective.appendChild(custom);
        obj.addEventListener("change", function () { S.aggObjective.preset = obj.value; custom.hidden = obj.value !== "custom"; });
        custom.addEventListener("input", function () { S.aggObjective.custom = custom.value; });
        ui.agg.appendChild(objective);
        var go = el("button", "wb-btn primary", "Compile aggregate"); go.type = "button"; go.setAttribute("data-action", "aggregate-submit");
        ui.agg.appendChild(go);
      });
    }

    function compileAggregate() {
      var picked = Array.prototype.slice.call(ui.agg.querySelectorAll("[data-agg-project]")).map(function (cb, i) {
        if (!cb.checked) return null;
        var select = ui.agg.querySelector('[data-agg-select="' + i + '"]');
        var input = ui.agg.querySelector('[data-agg-alias="' + i + '"]');
        return { id: select && select.value || cb.getAttribute("data-agg-project"), alias: input && input.value.trim() || ("p" + (i + 1)) };
      }).filter(Boolean);
      if (!picked.length) { status("aggregate needs at least one child", true); return; }
      var objectivePreset = doc.getElementById("wb-agg-objective") ? doc.getElementById("wb-agg-objective").value : "min_total_cost";
      var custom = doc.getElementById("wb-agg-objective-custom") ? doc.getElementById("wb-agg-objective-custom").value : "";
      Promise.all(picked.map(function (x) { return store().getProject(x.id).then(function (project) { return { alias: x.alias, project: project, branch: project.head.branch, commit: project.head.commit }; }); }))
        .then(function (children) {
          var title = "Aggregate " + new Date().toISOString().slice(0, 10);
          var probe = U.Aggregate.compile(children, { title: title, problem: false });
          if (!probe.ok) { status((probe.diagnostics[0] || {}).code || "aggregate refused", true); return; }
          var objective = U.WorkbenchM2.aggregateObjective(probe.ir, objectivePreset, custom);
          var out = U.Aggregate.compile(children, { title: title, objective: objective.expression, objectiveLabel: objective.label });
          if (!out.ok) { status((out.diagnostics[0] || {}).code || "aggregate refused", true); return; }
          return store().putProject(out.project).then(function () { S.project = out.project; closeModal(); status("aggregate · " + Object.keys(out.pins).length + " child pin(s) · " + objective.label); return refresh(); });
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
      uniqueProjectTitle(title).then(function (unique) {
        return snapshot
          ? store().forkFromAtlas({ snapshot: snapshot, title: unique }, { title: unique })
          : Promise.resolve(U.Journal.blank({ title: unique })).then(function (project) { return store().putProject(project); });
      }).then(function (project) {
        closeModal(); status("forked · " + project.title);
        return loadProject(project);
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
      }, source: { module: "workbench", actor: "human" } }).then(function () { closeModal(); });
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

    function renderAtlas() {
      if (!ui.atlas || ui.atlas.hidden) return;
      clear(ui.atlas);
      var h = el("div", "wb-panel-head");
      h.appendChild(el("span", "wb-eyebrow", "LOAD FROM ATLAS · FIRM NODE"));
      var close = el("button", "wb-btn ghost", "Close"); close.type = "button"; close.setAttribute("data-action", "close-atlas");
      h.appendChild(close); ui.atlas.appendChild(h);
      ui.atlas.appendChild(el("p", "wb-note", "Atlas is read-only. Loading a node forks an immutable L0 snapshot into a new firm project; all later layers belong to the company."));
      var nodes = U.WorkbenchM2.atlasNodes();
      if (!nodes.length) { ui.atlas.appendChild(el("p", "wb-note", "Atlas data is not loaded; use New or Import.")); return; }
      var search = doc.createElement("input"); search.id = "wb-atlas-search"; search.placeholder = "Filter nodes, classes, tags"; search.setAttribute("aria-label", "Filter Atlas nodes");
      ui.atlas.appendChild(search);
      var pick = doc.createElement("select"); pick.id = "wb-atlas-node"; pick.size = 12; pick.setAttribute("aria-label", "Atlas node");
      function fill() {
        var q = search.value.trim().toLowerCase();
        clear(pick);
        nodes.filter(function (n) { return !q || (n.label + " " + n.id + " " + n.path.join(" ")).toLowerCase().indexOf(q) >= 0; }).forEach(function (n) {
          var label = (n.path.length ? n.path.join(" / ") + " / " : "") + n.label + " · " + n.id;
          pick.appendChild(opt(n.id, label));
        });
      }
      search.addEventListener("input", fill); fill();
      ui.atlas.appendChild(pick);
      var row = el("div", "wb-row");
      var go = el("button", "wb-btn primary", "Fork Atlas Node"); go.type = "button"; go.setAttribute("data-action", "atlas-submit");
      row.appendChild(go); ui.atlas.appendChild(row);
    }

    function forkAtlasNode() {
      var pick = doc.getElementById("wb-atlas-node");
      if (!pick || !pick.value) { status("choose an Atlas node", true); return; }
      var item = U.WorkbenchM2.atlasNodes().filter(function (n) { return n.id === pick.value; })[0];
      if (!item) { status("ATLAS-NODE-NOT-FOUND · " + pick.value, true); return; }
      var snapshot = U.WorkbenchM2.atlasSnapshot(item.node);
      if (!snapshot) { status("Atlas snapshot is unavailable", true); return; }
      uniqueProjectTitle(U.WorkbenchM2.atlasTitle(item.node)).then(function (title) {
        return store().forkFromAtlas({ snapshot: snapshot, title: title, atlasNodeId: item.id, atlasVersion: "EH3" }, { title: title, atlasNodeId: item.id, atlasVersion: "EH3" });
      }).then(function (project) {
        closeModal(); status("forked from Atlas · " + item.label + " · " + project.title);
        return loadProject(project);
      }).catch(function (e) { status(e.message, true); });
    }

    function addLayer() {
      var titleEl = doc.getElementById("wb-add-title"), kindEl = doc.getElementById("wb-add-kind");
      var textEl = doc.getElementById("wb-add-text"), fileEl = doc.getElementById("wb-add-file");
      var title = titleEl.value.trim() || "Layer";
      var kind = kindEl.value;
      var text = textEl.value;
      var file = fileEl.files[0];
      if (kind === "data" && !file) { status("choose a CSV or JSON file", true); return; }
      if (kind !== "data" && !text.trim()) { status("enter at least one equation", true); return; }
      var next = U.WorkbenchM2.nextLayerId(S.project);
      var parsed = kind === "data" ? null : U.WorkbenchM2.parseFragments(text, next, 0);
      if (parsed && !parsed.fragments.length) {
        status("IMPORT-INVALID · " + (parsed.errors[0] && parsed.errors[0].why || "no equations found"), true);
        return;
      }
      var skipped = parsed && parsed.errors.length ? " · " + parsed.errors.length + " line(s) skipped" : "";
      apply({ op: "layer", action: "create", layerId: next, layer: next,
        payload: { title: title, kind: kind, status: "active", fidelity: next },
        source: { module: "workbench", actor: "human" } }).then(function () {
        if (parsed) {
          return parsed.fragments.reduce(function (chain, fragment) {
            return chain.then(function () {
              return apply({ op: "add", kind: "fragment", layer: next, payload: fragment,
                source: { module: "workbench", actor: "human" } });
            });
          }, Promise.resolve());
        }
        if (kind === "data" && file) {
          return file.text().then(function (raw) {
            var csv = parseCsv(raw);
            if (!csv) { status("CSV is empty", true); return; }
            var hash = "sha256:" + U.Hash.sha256Hex(raw);
            return store().saveDataset(hash, { meta: { name: file.name, columns: csv.head }, rows: csv.x.map(function (x, i) { return [x, csv.series[0].data[i]]; }) }).then(function () {
              return apply({ op: "add", kind: "dataset", layer: next, payload: { id: "ds-" + next, title: file.name, x: csv.x, series: csv.series, source: "file", hash: hash } });
            }).then(function () {
              return apply({ op: "bind", target: "series:ds-" + next, layer: next, payload: { datasetHash: hash, column: csv.head[1] || "value" }, evidence: { datasetHash: hash } });
            });
          });
        }
        return null;
      }).then(function () {
        closeModal();
        status("layer " + next + " added" + skipped);
      }).catch(function (e) { status(e.message, true); });
    }

    function editSelected() {
      var addr = S.selected;
      if (!addr) { status("select an X-RAY node first", true); return; }
      if (/^eq:/.test(addr)) {
        var eq = currentEquation(addr.slice(3));
        if (!eq) { status("the selected equation is not in the enabled layers", true); return; }
        var owned = (S.gate.materialized.ir.fragments || []).filter(function (f) { return f.id === eq.id; })[0];
        if (!owned) { status("this equation is generated by a component template; edit its parameters instead", true); return; }
        var text = global.prompt("Edit " + eq.id, eq.lhs + " = " + eq.rhs);
        if (text == null || !text.trim()) return;
        apply({ op: "set", target: addr, layer: activeLayer(), fidelity: "L1", value: text.trim(), source: { module: "workbench", actor: "human" } })
          .then(function () { status("edited " + addr); });
        return;
      }
      var hit = symbolForAddress(addr), sym = hit && hit.symbol;
      if (!sym) { status("the selected symbol is not in the enabled model", true); return; }
      var current = sym.value != null ? sym.value : (sym.initial != null ? sym.initial : "");
      var value = global.prompt("Set " + hit.id, String(current));
      if (value == null || !value.trim()) return;
      var n = Number(value);
      var target = addr;
      if (sym.role !== "parameter" && sym.role !== "state") {
        var defining = (S.gate.system.equations || []).filter(function (e) { return e && e.lhs === hit.id; })[0];
        if (defining) target = "eq:" + defining.id;
      }
      apply({ op: "set", target: target, layer: activeLayer(), fidelity: "L1", value: isFinite(n) ? n : value.trim(), source: { module: "workbench", actor: "human" } })
        .then(function () { status("edited " + target); });
    }

    function openSolver() {
      if (!S.gate || !S.gate.system) { status("no compiled system for the solver", true); return; }
      ensureSolverHandoff().then(function (ok) {
        if (!ok || !U.SolverHandoff) { status("solver handoff module could not be loaded", true); return; }
        offerSolverHandoff();
      });
    }
    function offerSolverHandoff() {
      var bank = U.WorkbenchM2.bankFromGate(S.gate);
      var text = U.SolverHandoff.fromBank(bank);
      if (!text) { status("the compiled model has no solver text", true); return; }
      var mode = bank && bank.meta && bank.meta.mode || "solve";
      var offered = U.SolverHandoff.offer(text, {
        source: "workbench", projectId: S.project.id, project: S.project.title, node: "workbench",
        layers: Object.keys(S.gate.materialized.layers || {}), stateHash: S.gate.stateHash || null, mode: mode,
        ports: (S.gate.materialized.interface || []).map(function (p) { return p.id; })
      });
      if (!offered.ok) { status(offered.message || "handoff refused", true); return; }
      global.open("solver.html", "_blank");
      status("solver handoff ready · " + mode + " · " + text.split(/\n/).length + " line(s)");
    }

    function openStand() {
      // v32: the stand must plot *this* model. The spec is sealed with the same
      // envelope the Mathesis handoff uses, so the stand adopts it identically.
      var spec = null;
      if (S.gate && S.gate.system && U.WorkbenchStand && U.WorkbenchM2) {
        var bank = U.WorkbenchM2.bankFromGate(S.gate);
        spec = U.WorkbenchStand.toStandSpec(bank, {
          title: S.project.title, projectId: S.project.id, stateHash: S.gate.stateHash,
          branch: S.project.head.branch, commit: S.project.head.commit, at: new Date().toISOString()
        });
      }
      if (!spec) { status("stand needs a compiled model with at least three equations", true); return; }
      if (U.Handoff && U.TransferLocal && U.BrowserClock) {
        var sealed = U.Handoff.seal("model-spec", spec, {
          origin: { page: "workbench", action: "open-in-stand" },
          appVersion: (U.VERSION && U.VERSION.text) || "unknown", clock: U.BrowserClock
        });
        if (!sealed.ok) { status("stand handoff refused · " + (sealed.code || "seal"), true); return; }
        var channel = U.TransferLocal.create({ storage: global.localStorage, key: "u3ve.handoff.spec", clock: U.BrowserClock });
        var offered = channel.offer(sealed.envelope);
        if (!offered.ok) { status("stand handoff refused · " + (offered.code || "offer"), true); return; }
        /* v32.6 §1: a mirror key survives the one-shot slot being consumed, so the
           stand finds the model in a new tab, after F5 and after ?locale=. */
        mirrorStandHandoff(sealed.envelope, spec.id);
      }
      var url = "index.html?from=workbench&model=" + encodeURIComponent(spec.id) +
        "&context=" + encodeURIComponent(S.project.title) + "&v=" + Date.now();
      global.open(url, "_blank");
      status("stand opened · " + Object.keys(spec.exprs).length + " series from " + S.project.title);
    }

    /* v32.6 §1.1: the sealed model-spec under a per-model and a latest key.
       The stand reads them when the one-shot slot is gone (new tab, reload). */
    function mirrorStandHandoff(env, id) {
      try {
        var raw = JSON.stringify(env);
        global.localStorage.setItem("u3ve.workbench.stand." + id, raw);
        global.localStorage.setItem("u3ve.workbench.stand.latest", raw);
        return true;
      } catch (e) { return false; }
    }

    /* v32.5 §4.3: the engineering dossier as a preview with three actions. */
    function reportMarkdown() {
      return U.Report ? U.Report.markdown(S.project, S.gate) : "";
    }
    function renderReport() {
      if (!ui.report) return;
      clear(ui.report);
      var head = el("div", "wb-panel-head");
      head.appendChild(el("span", "wb-eyebrow", "ENGINEERING DOSSIER"));
      var close = el("button", "wb-btn ghost", "Close"); close.type = "button"; close.setAttribute("data-action", "close-report");
      head.appendChild(close);
      ui.report.appendChild(head);
      var md = reportMarkdown();
      var digest = U.Hash ? U.Hash.sha256Hex(md) : "";
      ui.report.appendChild(el("p", "wb-meta", "sha256:" + digest + " · " + md.split(/\n/).length + " line(s)"));
      var pre = el("pre", "wb-report-body"); pre.textContent = md;
      ui.report.appendChild(pre);
      var bar = el("div", "wb-actions");
      var copy = el("button", "wb-btn", "Copy Markdown"); copy.type = "button"; copy.setAttribute("data-action", "copy-report");
      var print = el("button", "wb-btn", "Print / Save PDF"); print.type = "button"; print.setAttribute("data-action", "print-report");
      var dl = el("button", "wb-btn primary", "Download .md"); dl.type = "button"; dl.setAttribute("data-action", "download-report");
      bar.appendChild(copy); bar.appendChild(print); bar.appendChild(dl);
      ui.report.appendChild(bar);
    }
    function openReportModal() { renderReport(); openModal(ui.report); }
    function copyReportMarkdown() {
      var md = reportMarkdown();
      if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
        global.navigator.clipboard.writeText(md).then(function () { status("report copied"); },
          function () { status("clipboard refused", true); });
      } else { status("clipboard is unavailable", true); }
    }
    /* v32.5 §4.3: print the dossier via a blob URL, not document.write
       (SEC-DOCWRITE is a hard rule; a text node in a new document is enough). */
    function printReport() {
      if (!global.open || !ui.report) { status("printing is unavailable", true); return; }
      var pre = ui.report.querySelector(".wb-report-body");
      if (!pre) return;
      var body = String(pre.textContent).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; });
      var html = "<!doctype html><meta charset='utf-8'><title>U3VE report</title>" +
        "<pre style='font:12px/1.5 monospace;white-space:pre-wrap'>" + body + "</pre>";
      var url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      var w = global.open(url, "_blank");
      if (!w) { status("popup blocked", true); return; }
      w.focus();
      setTimeout(function () { try { w.print(); } catch (e) { /* printing is optional */ } }, 300);
    }

    function renameProject() {
      var next = global.prompt("Rename firm node", S.project.title);
      if (next == null) return;
      next = next.trim();
      if (!next || next === S.project.title) return;
      store().listProjects().then(function (list) {
        var others = list.filter(function (x) { return x.id !== S.project.id; });
        var title = U.WorkbenchM2.uniqueTitle(others, next);
        var p = JSON.parse(JSON.stringify(S.project));
        p.title = title; p.updatedAt = new Date().toISOString(); p.rev = (p.rev || 0) + 1;
        return store().putProject(p).then(function (saved) {
          if (U.FirmNodes) U.FirmNodes.rename(saved.id, saved.title);
          S.project = saved;
          status("renamed · " + title);
          return refresh();
        });
      }).catch(function (e) { status(e.message, true); });
    }

    function deleteProject() {
      if (!global.confirm("Delete firm node \"" + S.project.title + "\"? The journal and datasets stay only in this browser.")) return;
      var id = S.project.id;
      store().deleteProject(id).then(function () {
        if (U.FirmNodes) U.FirmNodes.remove(id);
        return store().listProjects();
      }).then(function (list) {
        if (list.length) return store().getProject(list[0].id);
        var snap = U.NexusPresets ? U.NexusPresets.get("microgrid") : U.NexusIR.empty({});
        return store().forkFromAtlas({ snapshot: snap, title: "Microgrid" }, { title: "Microgrid" });
      }).then(function (p) { status("project deleted"); return loadProject(p); })
        .catch(function (e) { status(e.message, true); });
    }

    function ensureComponentLayer() {
      var id = activeLayer();
      if (id !== "L0") return Promise.resolve(id);
      var next = U.WorkbenchM2.nextLayerId(S.project);
      return apply({ op: "layer", action: "create", layerId: next, layer: next,
        payload: { title: "Firm components", kind: "components", status: "active", fidelity: next },
        source: { module: "workbench", actor: "human" } }).then(function () { return next; });
    }

    function addComponent() {
      var pick = doc.getElementById("wb-comp-type");
      var compType = pick ? pick.value : "Bus";
      var prefix = compType.replace(/[^A-Za-z0-9]/g, "") + "-";
      var used = {};
      S.gate.materialized.ir.components.forEach(function (c) { used[c.id] = 1; });
      var n = 1; while (used[prefix + n]) n++;
      var compId = prefix + n;
      ensureComponentLayer().then(function (layer) {
        var template = U.WorkbenchM2.componentTemplate(compType, S.gate.materialized.ir, compId);
        return apply({ op: "add", kind: "component", layer: layer, payload: { id: compId, type: compType } }).then(function () {
          return template.ops.reduce(function (chain, op) {
            return chain.then(function () { op.layer = layer; op.source = { module: "workbench", actor: "human" }; return apply(op); });
          }, Promise.resolve());
        }).then(function () { return template; });
      }).then(function (template) {
        status("component " + compId + " added" + (template.notes.length ? " · " + template.notes.join(" ") : ""));
      }).catch(function (e) { status(e.message, true); });
    }

    /* v32.5 §4.2: one click declares the slack term of a balance as an input
       parameter (default 0), with a parameter and a definition fragment so the
       gate stops reporting an undefined term. */
    function closeConservationTerm(term) {
      if (!term) return;
      var layer = activeLayer();
      var sym = S.gate && S.gate.system && S.gate.system.symbols && S.gate.system.symbols[term];
      var unit = sym && sym.unit || "";
      var param = "decl_" + String(term).replace(/[^A-Za-z0-9_]/g, "_");
      var stamp = U.Hash.sha256Hex("close-" + term).slice(0, 12);
      var source = { module: "workbench", actor: "human" };
      apply({ op: "add", kind: "fragment", layer: layer,
        payload: { id: "close-p-" + stamp, kind: "parameter", lhs: param, rhs: "0", unit: unit, label: term + " slack" },
        source: source }).then(function () {
        return apply({ op: "add", kind: "fragment", layer: layer,
          payload: { id: "close-e-" + stamp, kind: "definition", lhs: term, rhs: param, unit: unit },
          source: source });
      }).then(function () { status("balance closed · " + term + " = 0 (parameter " + param + ")"); });
    }
    function declareMissing(name) {
      if (!name) return;
      var value = global.prompt("Declare " + name + " as an external input (a number)", "1");
      if (value == null) return;
      value = value.trim();
      if (!value) return;
      var layer = activeLayer();
      var sym = S.gate && S.gate.system && S.gate.system.symbols && S.gate.system.symbols[name];
      var unit = sym && sym.unit || "";
      var num = Number(value);
      var source = { module: "workbench", actor: "human" };
      if (!isFinite(num)) {
        apply({ op: "add", kind: "fragment", layer: layer,
          payload: { id: "decl-" + U.Hash.sha256Hex(name + "=" + value).slice(0, 12), kind: "constraint", lhs: name, rhs: value, unit: unit },
          source: source }).then(function () { status("declared " + name + " = " + value); });
        return;
      }
      var param = "decl_" + name.replace(/[^A-Za-z0-9_]/g, "_");
      var stamp = U.Hash.sha256Hex(name + "=" + value).slice(0, 12);
      apply({ op: "add", kind: "fragment", layer: layer,
        payload: { id: "decl-p-" + stamp, kind: "parameter", lhs: param, rhs: String(num), unit: unit, label: name + " input" },
        source: source }).then(function () {
        return apply({ op: "add", kind: "fragment", layer: layer,
          payload: { id: "decl-e-" + stamp, kind: "definition", lhs: name, rhs: param, unit: unit },
          source: source });
      }).then(function () { status("declared " + name + " = " + num + (unit ? " " + unit : "")); });
    }

    /* onClick group: report. Split out of the dispatcher so each function
       stays under the 15-decision cap; the branch order is the original. */
    function actionReport(action, t) {
      if (action === "commit") {
        commitProject();
      }
      else if (action === "export") {
        exportProject();
      }
      else if (action === "report") {
        openReportModal();
      }
      else if (action === "export-cim") {
        ensureNexusCim().then(function (ok) {
          if (!ok || !U.NexusCim) { status("CIM exporter could not be loaded", true); return; }
          download(S.project.id + ".cim.jsonld", U.NexusCim.toText(S.gate.materialized.ir, {
            projectId: S.project.id, title: S.project.title }), "application/ld+json");
          status("CIM JSON-LD exported · " + (S.gate.materialized.ir.components || []).length + " nodes");
        });
        return true;
      }
      else if (action === "certificate") {
        download(S.project.id + ".certificate.json", U.Report.json(S.project, S.gate));
        status("certificate ready");
      }
      else if (action === "adequacy-verify") {
        var cert = adequacyCertificate();
        if (!cert || !U.Adequacy) { status("no certificate to verify", true); return; }
        var verdict = U.Adequacy.verify(cert, S.gate.system, { at: S.project.updatedAt || null });
        status(verdict.ok ? "certificate verified · replay matches · digest " + cert.digest
                          : "certificate rejected · " + (verdict.code || "ADEQ"), !verdict.ok);
        return;
      }
      else if (action === "check-pins") {
        U.Aggregate.checkPins(S.project, store()).then(function (r) {
          status(r.ok ? "pins verified · " + Object.keys(S.project.pins || {}).length + " child(ren)" : (r.diagnostics[0].code + " · " + r.diagnostics[0].why), !r.ok);
        });
      }
      else return false;
      return true;
    }

    /* onClick group: modal. Split out of the dispatcher so each function
       stays under the 15-decision cap; the branch order is the original. */
    function actionModal(action, t) {
      if (action === "atlas-open") { openModal(ui.atlas); renderAtlas(); }
      else if (action === "aggregate-open") { openModal(ui.agg); renderAggregate(); }
      else if (action === "fork-open") { openModal(ui.fork); renderFork(); }
      else if (action === "iface-open") { openModal(ui.iface); renderInterface(); }
      else if (action === "diff-open") {
        if (S.pins.A && S.pins.B) S.diffRows = U.Journal.diff(S.pins.A, S.pins.B);
        openModal(ui.diff); renderDiff();
      }
      else if (/^(atlas|aggregate|iface)-submit$/.test(action)) return modalSubmit(action);
      else if (/^fork-(microgrid|blank|json)$/.test(action)) { doFork(action); }
      else if (action === "close-atlas" || action === "close-agg" || action === "close-fork"
        || action === "close-iface" || action === "close-diff") closeModal();
      else return false;
      return true;
    }
    function modalSubmit(action) {
      if (action === "atlas-submit") forkAtlasNode();
      else if (action === "aggregate-submit") compileAggregate();
      else if (action === "iface-submit") addInterface();
      return true;
    }

    function actionProject(action, t) {
      if (action === "rename-project") { renameProject(); }
      else if (action === "delete-project") { deleteProject(); }
      else if (action === "open-solver") { openSolver(); }
      else if (action === "open-stand") { openStand(); }
      else if (action === "new") {
        var snap = U.NexusPresets ? U.NexusPresets.get("microgrid") : U.NexusIR.empty({});
        uniqueProjectTitle("Microgrid " + new Date().toISOString().slice(0, 10)).then(function (title) {
          return store().forkFromAtlas({ snapshot: snap, title: title }, { title: title });
        }).then(function (p) { status("new firm node · " + p.title); return loadProject(p); });
      }
      else if (action === "verify-chain") {
        var v = U.Journal.verify(S.project);
        status(v.ok ? "chain verified · " + v.commits + " commit(s)" : v.problems[0].code + " · " + v.problems[0].construct, !v.ok);
      }
      else if (action === "branch") {
        var name = global.prompt("Branch name", "scenario-" + (Object.keys(S.project.branches).length + 1));
        if (!name) return;
        store().createBranch(S.project.id, name, S.project.head.branch, S.project.journal.length).then(function (r) { S.project = r.project; return refresh(); });
      }
      else if (action === "checkout") {
        var cid = t.getAttribute("data-commit");
        store().checkout(S.project.id, S.project.head.branch, cid).then(function (r) { S.project = r.project; return refresh(); });
      }
      else return false;
      return true;
    }

    /* onClick group: layer. Split out of the dispatcher so each function
       stays under the 15-decision cap; the branch order is the original. */
    function actionLayer(action, t) {
      if (action === "toggle") {
        store().setLayerEnabled(S.project.id, t.getAttribute("data-layer"), t.checked).then(refresh);
      }
      else if (action === "confirm") {
        var lid = t.getAttribute("data-layer");
        apply({ op: "layer", action: "confirm", layerId: lid, layer: lid, payload: { title: lid }, source: { module: "workbench", actor: "human" } });
      }
      else if (action === "archive") {
        var aid = t.getAttribute("data-layer");
        apply({ op: "layer", action: "archive", layerId: aid, layer: aid, payload: { title: aid } });
      }
      else if (action === "add-layer") { openModal(ui.add); renderAdd(); }
      else if (action === "close-add") { closeModal(); }
      else if (action === "add-submit") { addLayer(); }
      else if (action === "add-component") { addComponent(); }
      else if (action === "declare-missing") { declareMissing(t.getAttribute("data-var")); }
      else if (action === "conservation-close") { closeConservationTerm(t.getAttribute("data-term")); }
      else if (action === "remove-connection") { onNexusEdit({ kind: "remove-connection", id: t.getAttribute("data-conn") }); }
      else if (action === "edit-selected") { editSelected(); }
      else return false;
      return true;
    }

    /* onClick group: aggregate + finding apply (part of the old nexus group). */
    function actionAgg(action, t) {
      if (action === "quality-apply") { applyFinding(Number(t.getAttribute("data-finding"))); return true; }
      else if (action === "agg-add-child") {
        store().listProjects().then(function (projects) {
          var available = projects.filter(function (x) { return x.id !== S.project.id; });
          var used = {};
          (S.aggRows || []).forEach(function (r) { used[r.id] = 1; });
          var next = available.filter(function (x) { return !used[x.id]; })[0] || available[0];
          if (!S.aggRows) S.aggRows = [];
          S.aggRows.push({ id: next && next.id || "", alias: "p" + (S.aggRows.length + 1), checked: true });
          renderAggregate();
        });
        return true;
      }
      else if (action === "agg-remove") {
        var ri = Number(t.getAttribute("data-agg-index"));
        if (S.aggRows && isFinite(ri)) { S.aggRows.splice(ri, 1); renderAggregate(); }
        return true;
      }
      return false;
    }

    /* onClick group: pins, cherry-pick, zoom and selection. */
    function actionView(action, t) {
      if (action === "pin-a" || action === "pin-b") return pinProject(action);
      else if (action === "cherry") return cherryLayer(t);
      else if (action === "zoom-in") { zoomCenter(1.2); return true; }
      else if (action === "zoom-out") { zoomCenter(1 / 1.2); return true; }
      else if (action === "zoom-reset") return zoomReset();
      else if (action === "zoom-fit") return zoomFit();
      else if (action === "tidy-graph") { if (S.nexus && S.nexus.tidy) S.nexus.tidy(); return true; }
      else if (action === "select") { S.selected = t.getAttribute("data-target"); renderCanvas(); renderInspector(); return true; }
      return false;
    }

    function cherryLayer(t) {
      var cherryId = t.getAttribute("data-layer");
      var other = Object.keys(S.project.branches || {}).filter(function (b) { return b !== S.project.head.branch; })[0];
      var from = global.prompt("Cherry-pick layer from branch", other || S.project.head.branch);
      if (!from) return true;
      var picked = U.Journal.cherryPickLayer(S.project, from, cherryId, cherryId + "-copy");
      if (!picked.op && picked.diagnostics && picked.diagnostics.length) { status(picked.diagnostics[0].code + " · " + picked.diagnostics[0].why, true); return true; }
      remember();
      store().putProject(picked.project).then(function (p) { S.project = p; status("cherry-picked " + cherryId + " from " + from); return refresh(); });
      return true;
    }
    function pinProject(action) {
      var slot = action === "pin-a" ? "A" : "B";
      S.pins[slot] = JSON.parse(JSON.stringify(S.project));
      S.diffRows = null;
      status("pin " + slot + " · " + (S.project.head.commit || "working copy"));
      return true;
    }
    function zoomCenter(k) { zoomAt(k, (S.view && S.view.vw || 900) / 2, (S.view && S.view.vh || 460) / 2); }
    function zoomReset() {
      if (S.view) { S.view.scale = 1; S.view.x = (S.view.vw - (S.view.contentW || S.view.vw)) / 2; S.view.y = (S.view.vh - (S.view.contentH || S.view.vh)) / 2; applyView(); }
      return true;
    }
    function zoomFit() {
      if (S.view) { var f = fitView(S.view.contentW, S.view.contentH, S.view.vw, S.view.vh); S.view = f; applyView(); }
      return true;
    }

    /* onClick group: llm. Split out of the dispatcher so each function
       stays under the 15-decision cap; the branch order is the original. */
    function actionLlm(action, t) {
      if (action === "close-report") { closeModal(); return; }
      if (action === "copy-report") { copyReportMarkdown(); return; }
      if (action === "print-report") { printReport(); return; }
      if (action === "download-report") {
        download(S.project.id + ".report.md", reportMarkdown(), "text/markdown");
        status("report downloaded");
        return;
      }
      if (action === "llm-test") { testLLM(t.getAttribute("data-llm-test")); return; }
      else if (action === "llm-setup") { openLLMSetup(); return; }
      else if (action === "llm-setup-save") { saveLLMSetup(); return; }
      else if (action === "llm-import") { importBindings(t); return; }
      else if (action === "llm-export") {
        download("u3ve-llm-bindings.json", JSON.stringify(U.LLMConnections.exportDoc(global.localStorage), null, 2), "application/json");
        return;
      }
      else if (action === "llm-task") { S.llm = S.llm || {}; S.llm.draft = true; status("LLM task drafted for " + llmTask().taskId); render(); return; }
      else if (action === "llm-validate") { validateLLMAnswer(); return; }
      else if (action === "llm-confirm") { confirmLLM(); return; }
      else return false;
      return true;
    }

    function onClick(ev) {
      var t = ev.target.closest("[data-action]");
      if (!t) return;
      var action = t.getAttribute("data-action");
      if (action === "tab") { setTab(t.getAttribute("data-tab")); return; }
      if (actionReport(action, t)) return;
      if (actionModal(action, t)) return;
      if (actionProject(action, t)) return;
      if (actionLayer(action, t)) return;
      if (actionAgg(action, t)) return;
      if (actionView(action, t)) return;
      if (actionLlm(action, t)) return;
    }

    function onChange(ev) {
      var prm = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-nexus-param");
      if (prm) {
        var comp = prm, key = ev.target.getAttribute("data-param");
        var raw = ev.target.value;
        var num = Number(raw);
        var value = raw !== "" && isFinite(num) ? num : raw;
        onNexusEdit({ kind: "set-param", component: comp, param: key, value: value });
        return;
      }
      var moduleSelect = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-llm-module");
      if (moduleSelect) {
        var bound = U.LLMConnections.bind(moduleSelect, ev.target.value, global.localStorage);
        if (!bound.ok) status(bound.code, true);
        renderLLM();
        return;
      }
      if (ev.target && ev.target.getAttribute("data-action") === "quality-toggle") {
        S.qualityOn = !!ev.target.checked;
        renderQuality();
        return;
      }
      if (ev.target === ui.theme) {
        var theme = ev.target.value;
        doc.documentElement.setAttribute("data-theme", theme);
        doc.documentElement.setAttribute("data-theme-mode", /^(paper|arctic|sand|lilac)$/.test(theme) ? "light" : "dark");
        try { global.localStorage.setItem("u3ve.theme", theme); } catch (e) {}
        return;
      }
      var aggSelect = ev.target.getAttribute && ev.target.getAttribute("data-agg-select");
      if (aggSelect != null && S.aggRows) { S.aggRows[Number(aggSelect)].id = ev.target.value; return; }
      var aggAlias = ev.target.getAttribute && ev.target.getAttribute("data-agg-alias");
      if (aggAlias != null && S.aggRows) { S.aggRows[Number(aggAlias)].alias = ev.target.value; return; }
      var aggCheck = ev.target.getAttribute && ev.target.getAttribute("data-agg-project");
      if (aggCheck != null && S.aggRows) {
        var rowIndex = Array.prototype.indexOf.call(ui.agg.querySelectorAll("[data-agg-project]"), ev.target);
        if (rowIndex >= 0) S.aggRows[rowIndex].checked = ev.target.checked;
        return;
      }
      if (ev.target === ui.project) {
        store().getProject(ev.target.value).then(function (p) { if (p) return loadProject(p); });
      } else if (ev.target === ui.branch) {
        store().checkout(S.project.id, ev.target.value, null).then(function (r) { S.project = r.project; return refresh(); });
      }
    }
    function onImport(ev) {
      var file = ev.target.files[0];
      if (!file) return;
      file.text().then(function (raw) { return store().importPack(raw); }).then(function (r) { status("imported"); return loadProject(r.project); })
        .catch(function (e) { status(e.message, true); });
    }

    build();
    doc.addEventListener("keydown", onKey);
    function defaultProject() {
      var snap = U.NexusPresets ? U.NexusPresets.get("microgrid") : U.NexusIR.empty({});
      return store().forkFromAtlas({ snapshot: snap, title: "Microgrid" }, { title: "Microgrid" });
    }
    /* v32.4 §3.1: a model handed over by the stand (fragments) or by nexus.html
       (a whole typed graph) becomes a NEW project once. The seed is cleared
       before the project is built, so a reload never duplicates it. */
    function takeSeed() {
      var raw = null;
      try { raw = global.localStorage.getItem("u3ve.workbench.seed"); global.localStorage.removeItem("u3ve.workbench.seed"); } catch (e) { return null; }
      if (!raw) return null;
      try { return JSON.parse(raw); } catch (e) { return null; }
    }
    function projectFromSeed(seed) {
      if (!seed || !seed.schema) return Promise.resolve(null);
      var title = seed.title || (seed.modelId || "Imported model");
      if (seed.source === "nexus" && seed.snapshot) {
        return uniqueProjectTitle(title).then(function (t) {
          return store().forkFromAtlas({ snapshot: seed.snapshot, title: t }, { title: t });
        });
      }
      var frags = Array.isArray(seed.fragments) ? seed.fragments : [];
      /* v32.5 §2.2: a Mathesis/Synthesis bank seed carries the whole bank */
      if (!frags.length && seed.bank && U.WorkbenchM2 && U.WorkbenchM2.fragmentsFromBank) {
        frags = U.WorkbenchM2.fragmentsFromBank(seed.bank);
      }
      if (!frags.length) return Promise.resolve(null);
      return uniqueProjectTitle(title).then(function (t) {
        return store().createProject({ title: t, snapshot: U.NexusIR ? U.NexusIR.empty({ title: t }) : undefined });
      }).then(function (p) {
        return store().appendOp(p.id, { op: "layer", action: "create", layerId: "L1", layer: "L1",
          payload: { title: "From " + (seed.source || "stand"), kind: "equations", status: "active", fidelity: "L1" },
          source: { module: "workbench", actor: "human" } }).then(function (r) {
          return frags.reduce(function (chain, f, i) {
            return chain.then(function () {
              return store().appendOp(p.id, { op: "add", kind: "fragment", layer: "L1",
                payload: { id: "seed-" + i + "-" + String(f.lhs || "eq").replace(/[^A-Za-z0-9_]/g, "_"), kind: f.kind || "equation",
                  lhs: f.lhs, rhs: f.rhs, unit: f.unit || "" }, source: { module: "workbench", actor: "human" } });
            });
          }, Promise.resolve());
        }).then(function () { return store().getProject(p.id); });
      });
    }
    var seeded = takeSeed();
    if (seeded) {
      return projectFromSeed(seeded).then(function (p) {
        if (!p) return null;
        if (U.FirmNodes) { U.FirmNodes.upsert(p); U.FirmNodes.select(p.id); }
        return p;
      }).catch(function () { return null; }).then(function (p) {
        if (p) { S.project = p; status("opened from " + (seeded.source || "handoff")); return refresh(); }
        return bootDefault();
      });
    }
    return bootDefault();
    function bootDefault() {
      return store().listProjects().then(function (list) {
      var preferred = U.FirmNodes && U.FirmNodes.current();
      var job = preferred ? store().getProject(preferred) : Promise.resolve(null);
      return job.then(function (p) {
        if (p) return p;
        if (list.length) return store().getProject(list[0].id);
        return defaultProject();
      });
    }).then(function (p) {
      if (!p) return defaultProject();
      S.project = p;
      return refresh();
    }).catch(function (e) { status("store error: " + e.message, true); });
    }
  }

  U.Shell = { mount: mount };
  if (doc) {
    doc.addEventListener("DOMContentLoaded", function () {
      var root = doc.getElementById("u3ve-workbench");
      if (root) mount(root);
    });
  }
})(typeof window !== "undefined" ? window : globalThis);

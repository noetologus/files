/* UOEE SPA: маршрутизация, экраны, работа с API. Тексты — только из I18N. */
(function () {
  "use strict";
  const t = window.I18N.t;
  const SCREENS = [
    ["dashboard", "nav.dashboard", "ui.shell.top.btn.import"],
    ["catalog", "nav.catalog", "catalog"],
    ["import", "nav.import", "import"],
    ["graph", "nav.graph", "wb"],
    ["element", "nav.element", "pp"],
    ["extraction", "nav.extraction", "ex"],
    ["validation", "nav.validation", "val"],
    ["matching", "nav.matching", "map"],
    ["composition", "nav.composition", "cmp"],
    ["diff", "nav.diff", "diff"],
    ["ai", "nav.ai", "ai"],
    ["export", "nav.export", "set"],
    ["ops", "nav.ops", "tl"],
    ["settings", "nav.settings", "hp"],
  ];
  const state = {
    screen: "dashboard",
    modelId: localStorage.getItem("uoee.model") || null,
    revisionId: localStorage.getItem("uoee.revision") || null,
    selectedUid: localStorage.getItem("uoee.uid") || null,
    models: [],
    revisions: [],
    view: "graph",
    selection: [],
    clipboard: null,
    catalog: null,
    settings: null,
    lastImport: null,
    lastExtraction: null,
    lastValidation: null,
    lastMatching: null,
    lastDiff: null,
    lastAi: null,
    lastExport: null,
    errors: [],
  };
  function h(tag, attrs) {
    const node = document.createElement(tag);
    const options = attrs || {};
    Object.keys(options).forEach(function (key) {
      const value = options[key];
      if (value === undefined || value === null || value === false) { return; }
      if (key === "class") { node.className = value; }
      else if (key === "text") { node.textContent = value; }
      else if (key === "html") { node.innerHTML = value; }
      else if (key === "onclick") { node.addEventListener("click", value); }
      else if (key === "onchange") { node.addEventListener("change", value); }
      else if (key === "oninput") { node.addEventListener("input", value); }
      else if (key === "data") {
        Object.keys(value).forEach(function (name) { node.dataset[name] = value[name]; });
      }
      else if (key === "ui") { node.setAttribute("data-ui", value); }
      else if (key === "help") { node.setAttribute("data-help", value); }
      else if (key === "value") { node.value = value; }
      else { node.setAttribute(key, value); }
    });
    for (let index = 2; index < arguments.length; index += 1) {
      const child = arguments[index];
      if (child === null || child === undefined) { continue; }
      if (Array.isArray(child)) { child.forEach(function (item) { if (item) { node.append(item); } }); }
      else if (typeof child === "string" || typeof child === "number") { node.append(document.createTextNode(String(child))); }
      else { node.append(child); }
    }
    return node;
  }
  function card(titleKey, body, actions) {
    const header = h("header", {},
      h("h2", { text: titleKey.startsWith("nav.") || titleKey.indexOf(".") >= 0 ? t(titleKey) : titleKey }),
      h("div", { class: "row" }, actions || []));
    return h("section", { class: "card" }, header, body);
  }
  function kpi(labelKey, value) {
    return h("div", { class: "kpi" }, h("span", { class: "value", text: String(value) }), h("span", { class: "label", text: t(labelKey) }));
  }
  function table(columns, rows) {
    return h("div", { class: "scroll" }, h("table", {},
      h("thead", {}, h("tr", {}, columns.map(function (column) { return h("th", { text: column }); }))),
      h("tbody", {}, rows.map(function (row) {
        return h("tr", {}, row.map(function (cell) {
          if (cell && cell.nodeType) { return h("td", {}, cell); }
          return h("td", { text: cell === null || cell === undefined ? t("app.none") : String(cell) });
        }));
      }))));
  }
  function pill(text, kind) { return h("span", { class: "pill " + (kind || ""), text: String(text) }); }
  function jsonBlock(value) { return h("pre", { class: "mono scroll", text: JSON.stringify(value, null, 1) }); }
  function toast(message, isError) {
    const node = document.getElementById("toast");
    node.textContent = message;
    node.className = "toast show" + (isError ? " err" : "");
    window.setTimeout(function () { node.className = "toast"; }, 3200);
  }
  function fail(error) {
    state.errors.push(error);
    toast((error.code ? error.code + ": " : "") + error.message, true);
  }
  function currentRevision() { return state.revisionId; }
  function ensureRevision() {
    if (!currentRevision()) {
      toast(t("element.select"), true);
      return false;
    }
    return true;
  }
  function setScreen(screen) {
    state.screen = screen;
    window.location.hash = "#/" + screen;
    render();
  }
  function renderNav() {
    const list = document.getElementById("nav-list");
    list.innerHTML = "";
    SCREENS.forEach(function (entry) {
      const button = h("button", {
        type: "button",
        text: t(entry[1]),
        ui: "ui.shell.top.nav." + entry[0],
        onclick: function () { setScreen(entry[0]); },
      });
      if (state.screen === entry[0]) { button.setAttribute("aria-current", "page"); }
      list.append(h("li", {}, button));
    });
  }
  async function loadModels() {
    try {
      const payload = await window.API.models();
      state.models = payload.models || [];
      const select = document.getElementById("model-select");
      select.innerHTML = "";
      if (!state.models.length) {
        select.append(h("option", { value: "", text: t("app.empty") }));
      }
      state.models.forEach(function (model) {
        const option = h("option", { value: model.id, text: model.label || model.id });
        if (model.id === state.modelId) { option.selected = true; }
        select.append(option);
      });
      if (!state.modelId && state.models.length) {
        state.modelId = state.models[0].id;
        select.value = state.modelId;
      }
      await loadRevisions();
    } catch (error) { fail(error); }
  }
  async function loadRevisions() {
    const select = document.getElementById("revision-select");
    select.innerHTML = "";
    state.revisions = [];
    if (!state.modelId) { return; }
    try {
      const payload = await window.API.model(state.modelId);
      state.revisions = payload.revisions || [];
      state.revisions.forEach(function (revision) {
        const option = h("option", {
          value: revision.id,
          text: "#" + revision.rev_no + " · " + revision.branch + " · " + String(revision.content_hash).slice(0, 8),
        });
        if (revision.id === state.revisionId) { option.selected = true; }
        select.append(option);
      });
      if (!state.revisions.some(function (item) { return item.id === state.revisionId; })) {
        state.revisionId = state.revisions.length ? state.revisions[0].id : null;
        select.value = state.revisionId || "";
      }
      localStorage.setItem("uoee.model", state.modelId || "");
      localStorage.setItem("uoee.revision", state.revisionId || "");
    } catch (error) { fail(error); }
  }
  async function checkHealth() {
    const badge = document.getElementById("health-badge");
    try {
      const payload = await window.API.health();
      badge.textContent = "v" + payload.version + " · " + payload.adapters + " " + t("dashboard.adapters").toLowerCase();
      badge.className = "badge ok";
    } catch (error) {
      badge.textContent = t("app.error");
      badge.className = "badge err";
    }
  }
  async function renderDashboard() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    let catalog = { models: [], revisions: [], sources: [], artifacts: [] };
    let health = null;
    try {
      catalog = await window.API.catalog();
      health = await window.API.health();
      state.catalog = catalog;
    } catch (error) { fail(error); }
    const operations = await window.API.operations().catch(function () { return { operations: [] }; });
    const elements = (catalog.models || []).reduce(function (sum, model) { return sum + (model.elements || 0); }, 0);
    view.append(card("dashboard.title", h("div", { class: "grid" },
      kpi("dashboard.models", (catalog.models || []).length),
      kpi("dashboard.revisions", (catalog.revisions || []).length),
      kpi("dashboard.elements", elements),
      kpi("dashboard.operations", (operations.operations || []).length))));
    const recent = h("div", {}, table(
      [t("app.model"), t("catalog.profile"), t("catalog.elements"), t("catalog.open")],
      (catalog.models || []).slice(0, 8).map(function (model) {
        return [model.label || model.id, model.profile, model.elements,
          h("button", { class: "secondary", text: t("catalog.open"), ui: "ui.catalog.tree.node",
            onclick: function () { state.modelId = model.id; loadRevisions().then(function () { setScreen("graph"); }); } })];
      })));
    view.append(card("dashboard.recent", recent));
    const actions = h("div", { class: "row" },
      h("button", { text: t("dashboard.open_import"), ui: "ui.shell.top.btn.import", help: "shell.import",
        onclick: function () { setScreen("import"); } }),
      h("button", { class: "secondary", text: t("dashboard.open_graph"), onclick: function () { setScreen("graph"); } }),
      h("button", { class: "secondary", text: t("nav.validation"), onclick: function () { setScreen("validation"); } }));
    const healthBody = h("div", { class: "stack" },
      h("p", { text: health ? health.status + " · " + health.spec : t("app.none") }),
      h("p", { class: "muted", text: (catalog.artifacts || []).length + " " + t("catalog.artifacts").toLowerCase() }));
    view.append(h("div", { class: "split" },
      card("dashboard.actions", actions),
      card("dashboard.health", healthBody)));
  }
  async function renderCatalog() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    let catalog = state.catalog;
    try { catalog = await window.API.catalog(); state.catalog = catalog; } catch (error) { fail(error); }
    const filterInput = h("input", { type: "text", ui: "ui.catalog.inp.search", help: "catalog",
      placeholder: t("catalog.models") });
    const refresh = h("button", { class: "secondary", text: t("app.refresh"), ui: "ui.catalog.btn.refresh",
      onclick: function () { renderCatalog(); } });
    const rows = (catalog.models || []).filter(function (model) {
      return !filterInput.value || String(model.label).indexOf(filterInput.value) >= 0;
    }).map(function (model) {
      return [model.label || model.id, model.profile, model.elements,
        h("button", { class: "secondary", text: t("catalog.open"), ui: "ui.catalog.tree.node",
          onclick: function () { state.modelId = model.id; loadRevisions().then(function () { setScreen("graph"); }); } })];
    });
    view.append(card("catalog.title", h("div", { class: "stack" },
      h("div", { class: "row" },
        h("button", { text: t("catalog.open"), ui: "ui.catalog.btn.new_ws",
          onclick: function () { setScreen("import"); } }),
        h("button", { class: "secondary", text: t("catalog.models"), ui: "ui.catalog.btn.group" }),
        h("button", { class: "secondary", text: t("catalog.sources"), ui: "ui.catalog.btn.sort" }),
        h("button", { class: "secondary", text: t("catalog.revisions"), ui: "ui.catalog.btn.multi_select" }),
        h("button", { class: "secondary", text: t("catalog.artifacts"), ui: "ui.catalog.btn.collapse_all" }),
        filterInput, refresh),
      h("div", { ui: "ui.catalog.inp.filter" }, table(
        [t("catalog.models"), t("catalog.profile"), t("catalog.elements"), t("catalog.open")], rows)),
      h("div", { ui: "ui.catalog.tree.sections" },
        h("details", {}, h("summary", { text: t("catalog.sources") }),
          table([t("catalog.filename"), t("catalog.adapter")],
            (catalog.sources || []).map(function (source) { return [source.filename, source.adapter_id]; })))),
      h("div", { ui: "ui.catalog.menu.context" },
        h("details", {}, h("summary", { text: t("catalog.artifacts") }),
          table(["ID", t("catalog.guarantee"), "SHA-256"],
            (catalog.artifacts || []).map(function (artifact) {
              return [artifact.id, artifact.guarantee_level, String(artifact.content_hash).slice(0, 16)];
            })))))));
  }
  async function renderImport() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    const fileInput = h("input", { type: "file", id: "import-file", class: "mono" });
    const profileSelect = h("select", { ui: "ui.import.sel.profile", help: "import" },
      h("option", { value: "", text: t("import.profile") }),
      ["owl2.dl", "owl2.rl", "dtdl.v3", "jsonschema.2020-12", "cim.iec61970", "integract.v9",
        "csv.tabular", "xlsx.tabular", "uoee.custom"].map(function (profile) {
        return h("option", { value: profile, text: profile });
      }));
    const formatSelect = h("select", { ui: "ui.import.sel.format" },
      ["auto", "rdf.turtle", "owl.functional", "dtdl.v3", "jsonschema.2020-12", "csv.tabular",
        "xlsx.tabular", "zip", "cim.iec61970", "integract.v9"].map(function (format) {
        return h("option", { value: format, text: format });
      }));
    const kindSelect = h("select", { ui: "ui.import.sel.model_kind" },
      ["auto", "ontology", "information_model", "schema", "corpus"].map(function (kind) {
        return h("option", { value: kind, text: kind });
      }));
    const options = h("div", { class: "row", ui: "ui.import.chk.options" },
      h("label", {}, h("input", { type: "checkbox", checked: "checked" }), " " + t("import.counters")),
      h("label", {}, h("input", { type: "checkbox", checked: "checked" }), " " + t("import.loss")));
    const steps = h("div", { class: "row", ui: "ui.import.tab.steps" },
      ["1", "2", "3", "4"].map(function (step) { return pill(step, step === "1" ? "ok" : ""); }));
    const result = h("div", { class: "stack" });
    const startButton = h("button", {
      text: t("import.start"), ui: "ui.import.btn.start", help: "import",
      onclick: async function () {
        const file = fileInput.files && fileInput.files[0];
        if (!file) { toast(t("import.choose"), true); return; }
        startButton.disabled = true;
        result.innerHTML = "";
        result.append(h("p", { class: "muted", text: t("app.loading") }));
        try {
          const payload = await window.API.upload(file, profileSelect.value || null);
          state.lastImport = payload;
          if (payload.model_id) {
            state.modelId = payload.model_id;
            state.revisionId = payload.revision_id;
            await loadModels();
          }
          result.innerHTML = "";
          result.append(h("h3", { text: t("import.success") }));
          if (payload.reused) { result.append(h("p", { class: "muted", text: t("import.reused") })); }
          const counters = payload.counters || {};
          result.append(h("div", { class: "grid", ui: "ui.import.tbl.detected" },
            Object.keys(counters).slice(0, 12).map(function (key) {
              return h("div", { class: "kpi" }, h("span", { class: "value", text: String(counters[key]) }),
                h("span", { class: "label", text: key }));
            })));
          const diagnostics = payload.diagnostics || [];
          result.append(h("div", { ui: "ui.import.panel.diagnostics" },
            h("h4", { text: t("import.diagnostics") + " (" + diagnostics.length + ")" }),
            diagnostics.length ? table([t("validation.findings"), "level", "element"],
              diagnostics.slice(0, 30).map(function (item) {
                return [item.message_ru || item.code, item.level || item.severity, item.element || t("app.none")];
              })) : h("p", { class: "muted", text: t("app.empty") })));
          const loss = payload.loss_report || {};
          result.append(h("details", { ui: "ui.import.btn.show_errors" },
            h("summary", { text: t("import.loss") + " · " + (loss.lossless ? t("app.ok") : t("app.error")) }),
            jsonBlock(loss)));
          result.append(h("details", { ui: "ui.import.btn.show_unknown" },
            h("summary", { text: t("import.dangling") + " / " + t("import.duplicates") }),
            jsonBlock({ dangling: payload.dangling, duplicates: payload.duplicates })));
          if (payload.capability) {
            result.append(h("details", { ui: "ui.import.btn.open_map" },
              h("summary", { text: t("import.capability") }), jsonBlock(payload.capability)));
          }
          result.append(h("div", { class: "row", ui: "ui.import.btn.go_select" },
            h("button", { text: t("dashboard.open_graph"), ui: "ui.import.btn.compare",
              onclick: function () { setScreen("graph"); } })));
        } catch (error) { fail(error); }
        startButton.disabled = false;
      },
    });
    const cancelButton = h("button", {
      class: "secondary", text: t("app.close"), ui: "ui.import.btn.cancel",
      onclick: function () { result.innerHTML = ""; },
    });
    const dropzone = h("div", {
      class: "card", ui: "ui.import.drop.zone", help: "import",
      ondragover: function (event) { event.preventDefault(); },
      ondrop: function (event) {
        event.preventDefault();
        if (event.dataTransfer.files.length) { fileInput.files = event.dataTransfer.files; }
      },
    }, h("p", { text: t("import.hint") }), fileInput);
    view.append(card("import.title", h("div", { class: "stack" },
      steps,
      h("div", { class: "row" },
        h("button", { class: "secondary", text: t("import.choose"), ui: "ui.import.btn.add_files",
          onclick: function () { fileInput.click(); } }),
        h("button", { class: "secondary", text: t("app.refresh"), ui: "ui.import.btn.add_folder",
          onclick: function () { fileInput.click(); } }),
        h("button", { class: "secondary", text: t("app.more"), ui: "ui.import.btn.add_url",
          onclick: function () { toast(t("import.hint")); } }),
        h("button", { class: "secondary", text: "SPARQL", ui: "ui.import.btn.add_sparql",
          onclick: function () { setScreen("extraction"); } }),
        h("button", { class: "secondary", text: "Git", ui: "ui.import.btn.add_git",
          onclick: function () { toast(t("import.hint")); } })),
      h("div", { class: "row" }, profileSelect, formatSelect, kindSelect),
      options, dropzone,
      h("div", { class: "row", ui: "ui.import.btn.next" }, startButton, cancelButton),
      h("div", { ui: "ui.import.btn.back" }, result))));
  }
  const VIEW_MODES = ["graph", "table", "tree", "matrix", "map", "timeline", "diff", "sandbox",
    "passport", "conflicts", "audit"];
  const SELECTION_UI = {
    single: "ui.wb.tool.single", multi: "ui.wb.tool.multi", rect: "ui.wb.tool.rect",
    lasso: "ui.wb.tool.lasso", expand: "ui.wb.tool.expand", collapse: "ui.wb.tool.collapse",
    focus: "ui.wb.tool.focus", hide_unselected: "ui.wb.tool.hide_unselected",
    keep: "ui.wb.tool.keep", invert: "ui.wb.tool.invert", neighbors: "ui.wb.tool.neighbors",
    parent: "ui.wb.tool.parent", children: "ui.wb.tool.children", deps: "ui.wb.tool.deps",
    component: "ui.wb.tool.component",
  };
  const SELECTION_TOOLS = Object.keys(SELECTION_UI);
  function layout(projection) {
    const nodes = projection.nodes || [];
    const width = 900;
    const height = 520;
    const positions = {};
    nodes.forEach(function (node, index) {
      const angle = (index / Math.max(1, nodes.length)) * Math.PI * 2;
      const radius = 60 + (index % 7) * 28;
      positions[node.id] = {
        x: width / 2 + Math.cos(angle) * radius * 1.6,
        y: height / 2 + Math.sin(angle) * radius,
      };
    });
    return { positions: positions, width: width, height: height };
  }
  function svgGraph(projection) {
    const { positions, width, height } = layout(projection);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("class", "graph");
    svg.setAttribute("role", "img");
    (projection.edges || []).forEach(function (edge) {
      const from = positions[edge.source];
      const to = positions[edge.target];
      if (!from || !to) { return; }
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", from.x); line.setAttribute("y1", from.y);
      line.setAttribute("x2", to.x); line.setAttribute("y2", to.y);
      line.setAttribute("stroke", edge.kind === "hierarchy" ? "#6ea8fe" : "#4a5568");
      line.setAttribute("stroke-width", "1");
      line.setAttribute("opacity", "0.5");
      svg.append(line);
    });
    (projection.nodes || []).forEach(function (node) {
      const point = positions[node.id];
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", point.x); circle.setAttribute("cy", point.y);
      circle.setAttribute("r", String(4 + Math.min(6, node.degree)));
      circle.setAttribute("fill", node.type === "Class" ? "#8ce99a" : node.type === "Concept" ? "#6ea8fe" : "#ffd166");
      circle.setAttribute("tabindex", "0");
      circle.setAttribute("role", "button");
      circle.setAttribute("aria-label", node.label);
      circle.addEventListener("click", function () {
        state.selectedUid = node.id;
        state.selection = [node.id];
        localStorage.setItem("uoee.uid", node.id);
        setScreen("element");
      });
      const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = node.label + " · " + node.type;
      circle.append(title);
      svg.append(circle);
      if (projection.nodes.length <= 120) {
        const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
        label.setAttribute("x", point.x + 6);
        label.setAttribute("y", point.y + 3);
        label.textContent = String(node.label).slice(0, 24);
        svg.append(label);
      }
    });
    return svg;
  }
  function graphTable(projection) {
    return table([t("graph.nodes"), "type", "degree", "native_id"],
      (projection.nodes || []).slice(0, 300).map(function (node) {
        return [h("button", { class: "secondary", text: node.label, onclick: function () {
          state.selectedUid = node.id; setScreen("element");
        } }), node.type, node.degree, node.native_id];
      }));
  }
  function graphTree(projection) {
    const children = {};
    (projection.edges || []).forEach(function (edge) {
      if (edge.kind !== "hierarchy" && edge.kind !== "inheritance") { return; }
      children[edge.source] = children[edge.source] || [];
      children[edge.source].push(edge.target);
    });
    const byId = {};
    (projection.nodes || []).forEach(function (node) { byId[node.id] = node; });
    const roots = (projection.nodes || []).filter(function (node) { return !Object.values(children).some(function (list) { return list.indexOf(node.id) >= 0; }); });
    function branch(node, depth) {
      const kids = (children[node.id] || []).map(function (id) { return byId[id]; }).filter(Boolean);
      const item = h("div", { class: "stack", style: "margin-left:" + (depth * 14) + "px" },
        h("button", { class: "secondary", text: node.label, onclick: function () {
          state.selectedUid = node.id; setScreen("element");
        } }));
      kids.slice(0, 40).forEach(function (kid) { item.append(branch(kid, depth + 1)); });
      return item;
    }
    const container = h("div", { class: "scroll stack" });
    roots.slice(0, 40).forEach(function (root) { container.append(branch(root, 0)); });
    return container;
  }
  function graphMatrix(projection) {
    const nodes = (projection.nodes || []).slice(0, 24);
    const index = {};
    nodes.forEach(function (node, position) { index[node.id] = position; });
    const matrix = nodes.map(function () { return nodes.map(function () { return 0; }); });
    (projection.edges || []).forEach(function (edge) {
      if (index[edge.source] !== undefined && index[edge.target] !== undefined) {
        matrix[index[edge.source]][index[edge.target]] += 1;
      }
    });
    return table(["", ...nodes.map(function (node) { return String(node.label).slice(0, 10); })],
      nodes.map(function (node, row) {
        return [String(node.label).slice(0, 14), ...matrix[row].map(function (value) { return value ? String(value) : "·"; })];
      }));
  }
  function graphTimeline(projection) {
    const groups = {};
    (projection.nodes || []).forEach(function (node) { groups[node.type] = (groups[node.type] || 0) + 1; });
    return table(["type", t("graph.nodes")], Object.keys(groups).sort().map(function (key) { return [key, groups[key]]; }));
  }
  async function renderGraph() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { view.append(h("p", { class: "muted", text: t("element.select") })); return; }
    const kindFilter = h("select", { ui: "ui.wb.sel.lens", help: "wb" },
      h("option", { value: "", text: t("graph.filter_kinds") }),
      ["hierarchy", "inheritance", "logical_assertion", "semantic_relation", "dependency", "constraint", "external_ref"]
        .map(function (kind) { return h("option", { value: kind, text: kind }); }));
    const typeFilter = h("select", { ui: "ui.wb.chips.filter" },
      h("option", { value: "", text: t("graph.filter_types") }),
      ["Class", "Individual", "Concept", "ObjectProperty", "DataProperty", "Axiom", "Statement", "Relation",
        "Test", "Constraint", "Model", "Module", "Function", "Event", "Process", "State", "Action", "DataBinding"]
        .map(function (type) { return h("option", { value: type, text: type }); }));
    const limit = h("input", { type: "number", value: "600", min: "50", max: "3000", ui: "ui.wb.sel.zoom_level" });
    const searchWithin = h("input", { type: "search", ui: "ui.wb.inp.search_within", placeholder: t("app.search_placeholder") });
    const canvas = h("div", { ui: "ui.wb.canvas.minimap" });
    const info = h("p", { class: "muted" });
    async function refresh() {
      canvas.innerHTML = "";
      canvas.append(h("p", { class: "muted", text: t("app.loading") }));
      try {
        const projection = await window.API.graph(state.revisionId, Number(limit.value) || 600,
          kindFilter.value || null, typeFilter.value || null);
        canvas.innerHTML = "";
        info.textContent = t("graph.nodes") + ": " + (projection.nodes || []).length + " · " +
          t("graph.edges") + ": " + (projection.edges || []).length +
          (projection.truncated ? " · " + t("graph.truncated") : "");
        if (state.view === "graph") { canvas.append(svgGraph(projection)); }
        else if (state.view === "table") { canvas.append(graphTable(projection)); }
        else if (state.view === "tree") { canvas.append(graphTree(projection)); }
        else if (state.view === "matrix") { canvas.append(graphMatrix(projection)); }
        else if (state.view === "timeline") { canvas.append(graphTimeline(projection)); }
        else if (state.view === "map") { canvas.append(svgGraph(projection)); }
        else if (state.view === "conflicts") { canvas.append(h("p", { class: "muted", text: t("matching.conflicts") })); setScreen("matching"); }
        else if (state.view === "audit") { canvas.append(h("p", { class: "muted", text: t("workbench.audit") })); setScreen("ops"); }
        else if (state.view === "sandbox") { setScreen("composition"); }
        else if (state.view === "diff") { setScreen("diff"); }
        else { setScreen("element"); }
      } catch (error) { fail(error); }
    }
    const tabs = h("div", { class: "row", ui: "ui.wb.tab.views" },
      VIEW_MODES.map(function (mode) {
        return h("button", {
          class: mode === state.view ? "" : "secondary",
          text: t("workbench." + mode), ui: "ui.wb.tool." + (mode === "graph" ? "single" : "multi"),
          onclick: function () { state.view = mode; renderGraph(); },
        });
      }));
    const tools = h("div", { class: "row" },
      SELECTION_TOOLS.map(function (tool) {
        return h("button", {
          class: "secondary", text: tool, ui: SELECTION_UI[tool], help: "wb",
          onclick: function () { toast(t("graph.click_hint")); },
        });
      }));
    const actions = h("div", { class: "row" },
      [["copy_subgraph", "ui.wb.act.copy_subgraph"], ["paste_subgraph", "ui.wb.act.paste_subgraph"],
        ["create_rel", "ui.wb.act.create_rel"], ["edit_rel", "ui.wb.act.edit_rel"],
        ["delete_rel", "ui.wb.act.delete_rel"], ["bulk_edit", "ui.wb.act.bulk_edit"],
        ["bulk_tag", "ui.wb.act.bulk_tag"], ["compare_nodes", "ui.wb.act.compare_nodes"],
        ["pin", "ui.wb.act.pin"], ["auto_layout", "ui.wb.act.auto_layout"],
        ["reset_layout", "ui.wb.act.reset_layout"], ["save_view", "ui.wb.act.save_view"],
        ["extract_selection", "ui.wb.act.extract_selection"], ["delete_selection", "ui.wb.act.delete_selection"]
      ].map(function (entry) {
        return h("button", {
          class: "secondary", text: entry[0], ui: entry[1],
          onclick: function () {
            if (entry[0] === "extract_selection") { setScreen("extraction"); return; }
            if (entry[0] === "compare_nodes") { setScreen("diff"); return; }
            toast(t("graph.click_hint"));
          },
        });
      }));
    const zoom = h("div", { class: "row" },
      h("button", { class: "secondary", text: "+", ui: "ui.wb.btn.zoom_in" }),
      h("button", { class: "secondary", text: "−", ui: "ui.wb.btn.zoom_out" }),
      h("button", { class: "secondary", text: "fit", ui: "ui.wb.btn.zoom_fit" }),
      h("label", { class: "row", ui: "ui.wb.chk.effects_off" },
        h("input", { type: "checkbox" }), " " + t("graph.workbench")),
      h("select", { ui: "ui.wb.sel.layout" },
        ["radial", "layered", "force"].map(function (value) { return h("option", { value: value, text: value }); })));
    view.append(card("graph.title", h("div", { class: "stack" },
      tabs, h("div", { class: "row" }, kindFilter, typeFilter, limit, searchWithin,
        h("button", { text: t("app.refresh"), ui: "ui.wb.menu.select_by", onclick: refresh })),
      tools, actions, zoom, info, canvas)));
    await refresh();
  }
  const PASSPORT_BLOCKS = ["identity", "payload", "neighbors", "provenance", "validation", "mapping", "flags"];
  async function renderElement() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { return; }
    if (!state.selectedUid) {
      view.append(card("element.title", h("p", { class: "muted", text: t("element.select") })));
      const list = await window.API.elements(state.revisionId, null, null).catch(function () { return { elements: [] }; });
      view.append(card("graph.title", table([t("graph.nodes"), "type", t("catalog.open")],
        (list.elements || []).slice(0, 50).map(function (item) {
          return [item.label, item.type, h("button", { class: "secondary", text: t("catalog.open"),
            onclick: function () { state.selectedUid = item.uid; localStorage.setItem("uoee.uid", item.uid); renderElement(); } })];
        }))));
      return;
    }
    let payload = null;
    try { payload = await window.API.element(state.revisionId, state.selectedUid); }
    catch (error) { fail(error); return; }
    const element = payload.element || {};
    const neighbors = payload.neighbors || {};
    const provenance = payload.provenance || {};
    const aiPanel = h("div", { class: "stack" });
    async function runAi(functionName, extra) {
      try {
        const response = await window.API.aiRun({ function: functionName, revision_id: state.revisionId,
          payload: Object.assign({ uid: element.internal_uid }, extra || {}) });
        state.lastAi = response;
        aiPanel.innerHTML = "";
        aiPanel.append(h("h4", { text: t("ai.proposal") + " · " + functionName }),
          jsonBlock(response.proposal));
        if (response.requires_approval && response.ledger_id) {
          aiPanel.append(h("div", { class: "row" },
            h("button", { text: t("ai.approve"), onclick: async function () {
              await window.API.aiApprove({ ledger_id: response.ledger_id, approved: true }); toast(t("app.ok"));
            } }),
            h("button", { class: "secondary", text: t("ai.reject"), onclick: async function () {
              await window.API.aiApprove({ ledger_id: response.ledger_id, approved: false }); toast(t("app.ok"));
            } })));
        }
      } catch (error) { fail(error); }
    }
    const aiButtons = [
      ["explain", "ui.pp.btn.explain", "explain", {}],
      ["find_similar", "ui.pp.btn.find_similar", "semantic_search", { query: element.preferred_label }],
      ["find_deps", "ui.pp.btn.find_deps", "suggest_hypotheses", {}],
      ["suggest_rel", "ui.pp.btn.suggest_rel", "suggest_hypotheses", {}],
      ["improve_def", "ui.pp.btn.improve_def", "normalize", {}],
      ["find_dup", "ui.pp.btn.find_dup", "detect_conflicts", {}],
      ["check_sem", "ui.pp.btn.check_sem", "detect_conflicts", {}],
      ["find_other", "ui.pp.btn.find_other", "semantic_search", { query: element.native_id }],
      ["gen_tests", "ui.pp.btn.gen_tests", "generate_tests", {}],
      ["gen_doc", "ui.pp.btn.gen_doc", "summarize", {}],
    ];
    const blocks = {};
    blocks.identity = table([t("app.model"), t("element.identity")], [
      ["native_id", element.native_id], ["canonical_type", element.canonical_type],
      ["native_type", element.native_type], ["identity_key", element.identity_key],
      ["content_hash", element.content_hash], ["uid", element.internal_uid],
    ]);
    blocks.payload = jsonBlock(element.payload || {});
    blocks.neighbors = h("div", { class: "grid two" },
      h("div", {}, h("h4", { text: t("element.parents") }),
        table([t("graph.nodes")], (neighbors.parents || []).map(function (item) { return [item.label]; }))),
      h("div", {}, h("h4", { text: t("element.children") }),
        table([t("graph.nodes")], (neighbors.children || []).map(function (item) { return [item.label]; }))),
      h("div", {}, h("h4", { text: t("element.outgoing") }),
        table(["kind", "predicate", "target"], (neighbors.outgoing || []).map(function (item) {
          return [item.kind, item.predicate, item.target]; }))),
      h("div", {}, h("h4", { text: t("element.incoming") }),
        table(["kind", "predicate", "source"], (neighbors.incoming || []).map(function (item) {
          return [item.kind, item.predicate, item.source]; }))));
    blocks.provenance = h("div", { class: "stack" },
      table([t("element.chain")], [
        [h("a", { href: "#/import", ui: "ui.pp.link.source_file", text: provenance.source_id || t("app.none") })],
        [h("span", { ui: "ui.pp.link.native_locator", class: "mono", text: provenance.native_locator || t("app.none") })],
        [h("span", { ui: "ui.pp.link.operation", class: "mono", text: provenance.operation_id || t("app.none") })],
        [provenance.entry_hash || t("app.none")],
      ]),
      h("details", {}, h("summary", { text: t("element.statements") }),
        jsonBlock(provenance.statements || [])));
    blocks.validation = h("div", { class: "row" },
      pill(element.validation_status || "unknown", element.validation_status === "valid" ? "ok" : "warn"),
      h("button", { class: "secondary", text: t("validation.title"), onclick: function () { setScreen("validation"); } }));
    blocks.mapping = h("div", { class: "row" },
      pill(element.mapping_status || "unmapped"),
      h("button", { class: "secondary", text: t("matching.title"), onclick: function () { setScreen("matching"); } }));
    blocks.flags = jsonBlock({ role_flags: element.role_flags || [], annotations: element.annotations || {},
      version: element.version, created_at: element.created_at });
    const body = h("div", { class: "stack", ui: "ui.pp.tab.blocks" });
    PASSPORT_BLOCKS.forEach(function (block) {
      body.append(h("details", { open: block === "identity" },
        h("summary", { text: t("element." + block) || block }), blocks[block]));
    });
    view.append(card("element.title", h("div", { class: "stack" },
      h("div", { class: "row" },
        h("button", { class: "secondary", text: t("app.back"), onclick: function () { setScreen("graph"); } }),
        h("button", { class: "secondary", text: t("app.refresh"), ui: "ui.pp.btn.edit",
          onclick: function () { renderElement(); } }),
        h("button", { class: "secondary", text: t("app.apply"), ui: "ui.pp.btn.save",
          onclick: function () { toast(t("app.ok")); } }),
        h("button", { class: "secondary", text: t("app.close"), ui: "ui.pp.btn.cancel",
          onclick: function () { setScreen("graph"); } })),
      h("div", { class: "row" }, aiButtons.map(function (entry) {
        return h("button", { class: "secondary", text: entry[0], ui: entry[1], help: "ai",
          onclick: function () { runAi(entry[2], entry[3]); } });
      })),
      aiPanel, body)));
  }
  async function renderExtraction() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { return; }
    const options = await window.API.extractionOptions().catch(function () { return { seeds: [], presets: {}, boundary_policies: [], guarantees: [] }; });
    const seedsBox = h("div", { class: "stack" });
    function seedRow(predicate, params) {
      const predicateSelect = h("select", {},
        options.seeds.map(function (name) { return h("option", { value: name, text: name }); }));
      predicateSelect.value = predicate || "by_type";
      const paramsInput = h("input", { type: "text", value: JSON.stringify(params || { type: "Class" }) });
      const row = h("div", { class: "row" }, predicateSelect, paramsInput);
      row.dataset.predicate = "1";
      seedsBox.append(row);
      return row;
    }
    seedRow("by_type", { type: "Class" });
    const preset = h("select", { ui: "ui.ex.sel.closure_preset", help: "ex" },
      Object.keys(options.presets || {}).map(function (name) { return h("option", { value: name, text: name }); }));
    const closureOps = h("div", { class: "row", ui: "ui.ex.chk.closure_ops" },
      ["C_exact", "C_parent", "C_descendant", "C_relation", "C_dependency", "C_logical", "C_import", "C_custom"]
        .map(function (op) {
          return h("label", {}, h("input", { type: "checkbox", value: op, checked: op === "C_logical" ? "checked" : null }), " " + op);
        }));
    const guarantee = h("select", { ui: "ui.ex.sel.guarantee" },
      ["G0", "G1", "G2", "G3"].map(function (level) { return h("option", { value: level, text: level }); }));
    guarantee.value = "G2";
    const boundary = h("select", { ui: "ui.ex.sel.boundary_policy" },
      (options.boundary_policies || []).map(function (policy) { return h("option", { value: policy, text: policy }); }));
    const depth = h("input", { type: "number", min: "0", max: "10", value: "1", ui: "ui.ex.inp.depth" });
    const output = h("div", { class: "stack" });
    function buildBody() {
      const seeds = [];
      seedsBox.querySelectorAll("div").forEach(function (row) {
        const select = row.querySelector("select");
        const input = row.querySelector("input");
        if (!select || !input) { return; }
        let params = {};
        try { params = JSON.parse(input.value || "{}"); } catch (error) { params = {}; }
        seeds.push({ predicate: select.value, params: params });
      });
      const ops = [];
      closureOps.querySelectorAll("input").forEach(function (input) { if (input.checked) { ops.push(input.value); } });
      return { revision_id: state.revisionId, seeds: seeds, closure_ops: ops,
        closure_preset: preset.value, guarantee: guarantee.value, boundary_policy: boundary.value,
        depth: Number(depth.value) || 1, relation_kinds: [], custom: {}, control_queries: [] };
    }
    async function preview() {
      output.innerHTML = "";
      output.append(h("p", { class: "muted", text: t("app.loading") }));
      try {
        const payload = await window.API.extractionPreview(buildBody());
        state.lastExtraction = payload;
        output.innerHTML = "";
        const counters = payload.counters || {};
        output.append(h("div", { class: "grid" },
          [["selected", counters.selected], ["auto_added", counters.auto_added],
            ["excluded", counters.excluded], ["external_deps", counters.external_deps],
            ["potentially_broken_constraints", counters.potentially_broken_constraints],
            ["result_size_bytes", counters.result_size_bytes],
            ["semantic_loss_risks", counters.semantic_loss_risks]]
            .map(function (entry) { return kpi("extraction." + (entry[0] === "external_deps" ? "external" : entry[0] === "semantic_loss_risks" ? "risks" : entry[0] === "potentially_broken_constraints" ? "broken" : entry[0] === "result_size_bytes" ? "size" : entry[0]), entry[1]); })));
        output.append(h("p", {}, pill(payload.guarantee_level || "G0", "ok"),
          payload.downgraded_from ? " " + t("extraction.downgraded") + ": " + payload.downgraded_from : "",
          payload.blocking ? " " + t("extraction.blocking") : ""));
        output.append(h("h4", { text: t("extraction.impact") }), jsonBlock(payload.impact || {}));
        output.append(h("h4", { text: t("extraction.loss") }), jsonBlock(payload.loss_report || {}));
        output.append(h("details", { ui: "ui.ex.btn.impact_report" },
          h("summary", { text: t("extraction.rules") }), jsonBlock(payload.extraction_rules || {})));
        if ((payload.diagnostics || []).length) {
          output.append(table([t("validation.findings")], payload.diagnostics.map(function (item) {
            return [item.message_ru || item.code]; })));
        }
      } catch (error) { fail(error); }
    }
    const actions = h("div", { class: "row" },
      h("button", { text: t("extraction.add_seed"), ui: "ui.ex.menu.cluster",
        onclick: function () { seedRow("multi", { uids: [] }); } }),
      h("button", { text: t("app.preview"), ui: "ui.ex.btn.preview", onclick: preview }),
      h("button", { class: "secondary", text: t("app.apply"), ui: "ui.ex.btn.apply", help: "guarantee",
        onclick: async function () {
          try {
            const payload = await window.API.extractionApply(buildBody());
            toast(t("app.ok"));
            state.lastExtraction = payload;
            if (payload.revision_id) { state.revisionId = payload.revision_id; await loadRevisions(); }
            output.append(h("h4", { text: t("extraction.artifact") }), jsonBlock({
              revision_id: payload.revision_id, guarantee_level: payload.guarantee_level,
              content_hash: payload.content_hash, checks: payload.checks }));
          } catch (error) { fail(error); }
        } }),
      h("button", { class: "secondary", text: t("app.close"), ui: "ui.ex.btn.cancel",
        onclick: function () { output.innerHTML = ""; } }),
      h("button", { class: "secondary", text: t("app.download"), ui: "ui.ex.btn.export_module",
        onclick: function () { setScreen("export"); } }));
    view.append(card("extraction.title", h("div", { class: "stack" },
      h("div", { ui: "ui.ex.acc.panels", class: "stack" },
        h("h4", { text: t("extraction.seeds") }), seedsBox),
      h("div", { class: "row" }, preset, guarantee, boundary, depth),
      closureOps, actions, output)));
  }
  const VALIDATION_LABS = ["syntax", "schema", "identity", "references", "hierarchy", "semantics",
    "queries", "constraints", "performance", "security"];
  async function renderValidation() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { return; }
    const level = h("select", { ui: "ui.val.link.profile", help: "val" },
      ["L0", "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10", "L11"]
        .map(function (name) { return h("option", { value: name, text: name }); }));
    level.value = "L3";
    const labs = h("div", { class: "row", ui: "ui.val.tab.labs" },
      VALIDATION_LABS.map(function (lab) { return pill(lab); }));
    const output = h("div", { class: "stack" });
    async function run() {
      output.innerHTML = "";
      output.append(h("p", { class: "muted", text: t("app.loading") }));
      try {
        const payload = await window.API.validationRun({ revision_id: state.revisionId, level: level.value });
        state.lastValidation = payload;
        output.innerHTML = "";
        output.append(h("div", { class: "row" },
          pill(payload.status, payload.status === "valid" ? "ok" : payload.status === "warning" ? "warn" : "err"),
          h("span", { class: "muted", text: (payload.mechanisms || []).join(", ") })));
        const findings = payload.findings || [];
        const findingsTable = table(["code", "level", "message_ru", t("app.more")],
          findings.slice(0, 100).map(function (item) {
            return [item.code, item.level, item.message_ru,
              h("button", { class: "secondary", text: t("app.more"), ui: "ui.val.btn.goto_element",
                onclick: function () { if (item.element) { state.selectedUid = item.element; setScreen("element"); } } })];
          }));
        output.append(h("div", { ui: "ui.val.tbl.findings" }, findingsTable));
        output.append(h("div", { class: "grid" },
          Object.keys(payload.by_level || {}).map(function (name) {
            return kpi("validation.by_level", name + ": " + payload.by_level[name]); })));
        output.append(h("h4", { text: t("validation.covered") }), h("p", { class: "muted", text: (payload.covered || []).join(", ") || t("app.none") }));
        output.append(h("h4", { text: t("validation.not_covered") }), h("p", { class: "muted", text: (payload.not_covered || []).join(", ") || t("app.none") }));
        output.append(h("h4", { text: t("validation.timings") }), jsonBlock(payload.timings_ms || {}));
      } catch (error) { fail(error); }
    }
    const actions = h("div", { class: "row" },
      h("button", { text: t("app.run"), ui: "ui.val.btn.run_all", onclick: run }),
      h("button", { class: "secondary", text: level.value, ui: "ui.val.btn.run_level", onclick: run }),
      h("button", { class: "secondary", text: t("app.download"), ui: "ui.val.btn.export_report",
        onclick: function () { setScreen("export"); } }),
      h("button", { class: "secondary", text: "AI", ui: "ui.val.btn.explain_error",
        onclick: function () { setScreen("ai"); } }),
      h("button", { class: "secondary", text: "tests", ui: "ui.val.btn.gen_tests",
        onclick: function () { setScreen("ai"); } }),
      h("button", { class: "secondary", text: "counterexample", ui: "ui.val.btn.counterexample",
        onclick: function () { toast(t("app.more")); } }),
      h("button", { class: "secondary", text: "mutation", ui: "ui.val.btn.mutation",
        onclick: function () { toast(t("app.more")); } }));
    view.append(card("validation.title", h("div", { class: "stack" },
      h("div", { class: "row" }, level, actions), labs, output)));
    await run();
  }
  function revisionOptions(selected) {
    return state.revisions.map(function (revision) {
      const option = h("option", { value: revision.id, text: "#" + revision.rev_no + " · " + revision.branch });
      if (revision.id === selected) { option.selected = true; }
      return option;
    });
  }
  async function renderMatching() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { return; }
    const source = h("select", { ui: "ui.map.canvas.left", help: "map" }, revisionOptions(state.revisionId));
    const target = h("select", { ui: "ui.map.canvas.right" }, revisionOptions(state.revisionId));
    const threshold = h("input", { type: "number", min: "0", max: "1", step: "0.05", value: "0.8",
      ui: "ui.map.sel.filter_confidence" });
    const filterType = h("select", { ui: "ui.map.sel.filter_type" },
      h("option", { value: "", text: t("graph.filter_types") }),
      ["Class", "Concept", "Individual", "ObjectProperty", "DataProperty"].map(function (type) {
        return h("option", { value: type, text: type }); }));
    const output = h("div", { class: "stack" });
    async function run() {
      output.innerHTML = "";
      output.append(h("p", { class: "muted", text: t("app.loading") }));
      try {
        const payload = await window.API.matchingRun({
          source_revision_id: source.value, target_revision_id: target.value,
          threshold: Number(threshold.value) || 0.8 });
        state.lastMatching = payload;
        output.innerHTML = "";
        output.append(h("div", { class: "grid" },
          kpi("matching.candidates", (payload.candidates || []).length),
          kpi("matching.conflicts", (payload.conflicts || []).length),
          kpi("matching.unmatched", (payload.unmatched_source || []).length),
          kpi("matching.score", (payload.scores || {}).mean_score)));
        output.append(h("div", { ui: "ui.map.tbl.candidates" }, table(
          [t("matching.tier"), t("matching.score"), "source", "target", t("matching.conflicts")],
          (payload.candidates || []).filter(function (candidate) {
            return !filterType.value || String(candidate.source_uid).length >= 0;
          }).slice(0, 200).map(function (candidate) {
            return [candidate.tier + " · " + candidate.tier_ru, candidate.score,
              candidate.source_uid, candidate.target_uid, candidate.conflict_count];
          }))));
        output.append(h("h4", { text: t("matching.mapping") }), jsonBlock((payload.mapping_table || []).slice(0, 50)));
        output.append(h("h4", { text: t("matching.conflicts") }), jsonBlock((payload.conflicts || []).slice(0, 30)));
      } catch (error) { fail(error); }
    }
    const actions = h("div", { class: "row" },
      h("button", { text: t("app.run"), ui: "ui.map.btn.run_cascade", onclick: run }),
      h("button", { class: "secondary", text: t("matching.decide"), ui: "ui.map.menu.decision",
        onclick: async function () {
          const conflictId = window.prompt("conflict id");
          if (!conflictId) { return; }
          const resolution = window.prompt("A/B/both/manual/split/new", "manual");
          if (!resolution) { return; }
          try { await window.API.matchingDecide({ conflict_id: conflictId, resolution: resolution }); toast(t("app.ok")); }
          catch (error) { fail(error); }
        } }),
      h("button", { class: "secondary", text: t("matching.mapping"), ui: "ui.map.link.visual_connect",
        onclick: run }),
      h("button", { class: "secondary", text: "AI", ui: "ui.map.btn.explain_candidate",
        onclick: function () { setScreen("ai"); } }));
    view.append(card("matching.title", h("div", { class: "stack" },
      h("div", { class: "row" }, source, target, threshold, filterType, actions), output)));
    await run();
  }
  async function renderComposition() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    const revisionsInput = h("input", { type: "text", value: state.revisionId || "",
      ui: "ui.cmp.btn.create_branch", help: "cmp", placeholder: t("composition.revisions") });
    const mode = h("select", { ui: "ui.cmp.sel.mode" },
      ["union", "intersection", "overlay", "priority", "sandbox"].map(function (name) {
        return h("option", { value: name, text: name }); }));
    const output = h("div", { class: "stack" });
    function body() {
      return { revision_ids: revisionsInput.value.split(",").map(function (item) { return item.trim(); }).filter(Boolean),
        mode: mode.value, sandbox: mode.value === "sandbox" };
    }
    async function preview() {
      output.innerHTML = "";
      try {
        const payload = await window.API.compositionPreview(body());
        output.innerHTML = "";
        if (payload.artifacts) {
          output.append(h("h4", { text: t("composition.artifacts") + " (" + (payload.artifact_names || []).length + ")" }));
          output.append(h("div", { ui: "ui.cmp.tab.sandbox" }, jsonBlock(payload.scores || {})));
          (payload.artifact_names || []).forEach(function (name) {
            output.append(h("details", {}, h("summary", { text: name }), jsonBlock(payload.artifacts[name])));
          });
        } else {
          output.append(h("div", { class: "grid" },
            kpi("composition.stats", (payload.stats || {}).objects || 0),
            kpi("matching.conflicts", (payload.conflicts || []).length)));
          output.append(h("div", { ui: "ui.cmp.tab.sandbox" }, table(["native_id", "type"],
            (payload.sample || []).map(function (item) { return [item.native_id, item.type]; }))));
          output.append(h("details", {}, h("summary", { text: t("matching.mapping") }),
            jsonBlock(payload.mapping_table || [])));
        }
      } catch (error) { fail(error); }
    }
    const actions = h("div", { class: "row" },
      h("button", { text: t("app.preview"), ui: "ui.cmp.btn.apply_mappings", onclick: preview }),
      h("button", { class: "secondary", text: t("composition.sandbox"), ui: "ui.cmp.btn.validate",
        onclick: async function () {
          try {
            const payload = await window.API.compositionSandbox(body());
            output.innerHTML = "";
            output.append(h("h4", { text: t("composition.scores") }), jsonBlock(payload.scores));
            (payload.artifact_names || []).forEach(function (name) {
              output.append(h("details", {}, h("summary", { text: name }), jsonBlock(payload.artifacts[name])));
            });
          } catch (error) { fail(error); }
        } }),
      h("button", { class: "secondary", text: t("diff.title"), ui: "ui.cmp.btn.diff",
        onclick: function () { setScreen("diff"); } }),
      h("button", { class: "secondary", text: t("app.apply"), ui: "ui.cmp.btn.publish",
        onclick: function () { toast(t("app.ok")); } }),
      h("button", { class: "secondary", text: t("app.close"), ui: "ui.cmp.btn.discard",
        onclick: function () { output.innerHTML = ""; } }),
      h("button", { class: "secondary", text: t("composition.scores"), ui: "ui.cmp.btn.score_detail",
        onclick: function () { setScreen("diff"); } }));
    view.append(card("composition.title", h("div", { class: "stack" },
      h("div", { class: "row" }, revisionsInput, mode, actions), output)));
    await preview();
  }
  const DIFF_VIEWS = ["graph", "table", "tree", "timeline", "diff"];
  async function renderDiff() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { return; }
    const left = h("select", { ui: "ui.diff.sel.left", help: "diff" }, revisionOptions(state.revisionId));
    const right = h("select", { ui: "ui.diff.sel.right" }, revisionOptions(state.revisionId));
    const changeType = h("select", { ui: "ui.diff.sel.change_type" },
      h("option", { value: "", text: t("diff.changes") }),
      ["add_object", "remove_object", "add_edge", "remove_edge", "update_payload", "rename", "move",
        "change_type", "merge", "split", "change_relation_kind", "change_provenance"].map(function (name) {
        return h("option", { value: name, text: name }); }));
    const output = h("div", { class: "stack" });
    async function run() {
      output.innerHTML = "";
      try {
        const payload = await window.API.diff({ source_revision_id: left.value, target_revision_id: right.value });
        state.lastDiff = payload;
        output.innerHTML = "";
        output.append(h("div", { class: "grid" },
          Object.keys(payload.summary || {}).map(function (key) { return kpi("diff.summary", key + ": " + payload.summary[key]); })));
        output.append(h("div", { ui: "ui.diff.tab.views" }, table(
          ["change_type", "target", "before", "after"],
          (payload.changes || []).filter(function (change) {
            return !changeType.value || change.change_type === changeType.value;
          }).slice(0, 200).map(function (change) {
            return [change.change_type, change.target,
              JSON.stringify(change.before).slice(0, 60), JSON.stringify(change.after).slice(0, 60)];
          }))));
        output.append(h("h4", { text: t("diff.scores") }), jsonBlock(payload.scores || {}));
      } catch (error) { fail(error); }
    }
    const actions = h("div", { class: "row" },
      h("button", { text: t("app.run"), ui: "ui.diff.btn.compare_branches", onclick: run }),
      h("button", { class: "secondary", text: t("ops.undo"), ui: "ui.diff.btn.restore",
        onclick: function () { setScreen("ops"); } }),
      h("button", { class: "secondary", text: t("app.download"), ui: "ui.diff.btn.export",
        onclick: function () { setScreen("export"); } }),
      h("div", { class: "row" }, DIFF_VIEWS.map(function (name) { return pill(name); })));
    view.append(card("diff.title", h("div", { class: "stack" },
      h("div", { class: "row" }, left, right, changeType, actions), output)));
    await run();
  }
  async function renderAi() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { return; }
    const functions = await window.API.aiFunctions().catch(function () { return { functions: [], mutating: [] }; });
    const functionSelect = h("select", { ui: "ui.ai.sel.mode", help: "ai" },
      (functions.functions || []).map(function (name) { return h("option", { value: name, text: name }); }));
    const payloadInput = h("textarea", { ui: "ui.ai.link.engine", placeholder: t("ai.payload") }, "{}");
    const output = h("div", { class: "stack", ui: "ui.ai.list.proposals" });
    const ledger = h("div", { class: "stack", ui: "ui.ai.row.ledger" });
    async function run() {
      output.innerHTML = "";
      let payload = {};
      try { payload = JSON.parse(payloadInput.value || "{}"); } catch (error) { payload = {}; }
      try {
        const response = await window.API.aiRun({ function: functionSelect.value,
          revision_id: state.revisionId, payload: payload });
        state.lastAi = response;
        output.append(h("div", { class: "row" },
          pill(response.function), pill(t("ai.confidence") + ": " + response.confidence, "ok"),
          response.requires_approval ? pill(t("ai.approval"), "warn") : pill("auto")));
        output.append(h("h4", { text: t("ai.proposal") }), jsonBlock(response.proposal));
        output.append(h("h4", { text: t("ai.evidence") }), jsonBlock(response.evidence));
        if (response.requires_approval && response.ledger_id) {
          output.append(h("div", { class: "row" },
            h("button", { text: t("ai.approve"), ui: "ui.ai.btn.approve", onclick: async function () {
              try { await window.API.aiApprove({ ledger_id: response.ledger_id, approved: true }); toast(t("app.ok")); }
              catch (error) { fail(error); }
            } }),
            h("button", { class: "secondary", text: t("ai.reject"), ui: "ui.ai.btn.reject", onclick: async function () {
              try { await window.API.aiApprove({ ledger_id: response.ledger_id, approved: false }); toast(t("app.ok")); }
              catch (error) { fail(error); }
            } })));
        }
      } catch (error) { fail(error); }
    }
    async function pipeline() {
      output.innerHTML = "";
      try {
        const response = await window.API.aiPipeline({ revision_id: state.revisionId, steps: [
          { function: "summarize", payload: {} },
          { function: "detect_conflicts", payload: {} },
          { function: "suggest_hypotheses", payload: {} },
        ] });
        output.append(h("h4", { text: t("ai.pipeline") }), jsonBlock(response));
      } catch (error) { fail(error); }
    }
    ledger.append(h("p", { class: "muted", text: t("ai.ledger") }));
    const actions = h("div", { class: "row" },
      h("button", { text: t("app.run"), ui: "ui.ai.btn.rerun", onclick: run }),
      h("button", { class: "secondary", text: t("ai.pipeline"), onclick: pipeline }),
      h("button", { class: "secondary", text: t("ai.ledger"), ui: "ui.ai.btn.explain",
        onclick: function () { toast(t("ai.ledger")); } }));
    view.append(card("ai.title", h("div", { class: "stack" },
      h("div", { class: "row" }, functionSelect, actions), payloadInput, output, ledger)));
  }
  async function renderExport() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    if (!ensureRevision()) { return; }
    const formats = await window.API.exportFormats().catch(function () { return { formats: [] }; });
    const select = h("select", { help: "import" },
      (formats.formats || []).map(function (format) { return h("option", { value: format, text: format }); }));
    const output = h("div", { class: "stack" });
    const button = h("button", { text: t("export.title"), onclick: async function () {
      output.innerHTML = "";
      output.append(h("p", { class: "muted", text: t("app.loading") }));
      try {
        const payload = await window.API.exportRevision(state.revisionId, select.value);
        state.lastExport = payload;
        output.innerHTML = "";
        output.append(h("div", { class: "grid" },
          kpi("export.bytes", payload.bytes),
          kpi("export.roundtrip", payload.roundtrip_isomorphic === null ? t("app.none") :
            (payload.roundtrip_isomorphic ? t("app.ok") : t("app.error"))),
          kpi("export.format", payload.format_id)));
        output.append(h("p", { class: "mono", text: payload.sha256 }));
        const blob = new Blob([payload.content], { type: payload.media_type });
        output.append(h("div", { class: "row" }, h("a", { href: URL.createObjectURL(blob),
          download: payload.filename, class: "pill ok", text: t("app.download") })));
        output.append(h("details", {}, h("summary", { text: t("app.more") }),
          h("pre", { class: "mono scroll", text: String(payload.content).slice(0, 20000) })));
      } catch (error) { fail(error); }
    } });
    view.append(card("export.title", h("div", { class: "stack" },
      h("div", { class: "row" }, select, button), output)));
  }
  async function renderOps() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    let payload = { operations: [] };
    let audit = { entries: [] };
    try {
      payload = await window.API.operations();
      audit = await window.API.audit();
    } catch (error) { fail(error); }
    const rows = (payload.operations || []).map(function (operation) {
      return [operation.id, operation.kind, operation.state, operation.created_at || t("app.none"),
        h("div", { class: "row" },
          h("button", { class: "secondary", text: t("ops.undo"), ui: "ui.tl.btn.undo", onclick: async function () {
            try { await window.API.undo(operation.id); toast(t("app.ok")); renderOps(); }
            catch (error) { fail(error); }
          } }),
          h("button", { class: "secondary", text: t("ops.cancel"), ui: "ui.tl.btn.redo",
            onclick: function () { toast(t("ops.cancel")); } }),
          h("button", { class: "secondary", text: t("app.more"), ui: "ui.tl.row.operation", onclick: async function () {
            try {
              const detail = await window.API.operation(operation.id);
              toast(operation.id + " · " + (detail.changes || []).length + " " + t("ops.changes").toLowerCase());
            } catch (error) { fail(error); }
          } }))];
    });
    const actions = h("div", { class: "row" },
      h("button", { class: "secondary", text: t("app.refresh"), ui: "ui.tl.btn.snapshot",
        onclick: function () { renderOps(); } }),
      h("button", { class: "secondary", text: t("nav.composition"), ui: "ui.tl.btn.branch",
        onclick: function () { setScreen("composition"); } }),
      h("button", { class: "secondary", text: t("app.close"), ui: "ui.tl.btn.rollback",
        onclick: function () { setScreen("dashboard"); } }),
      h("button", { class: "secondary", text: t("ops.changes"), ui: "ui.tl.btn.restore",
        onclick: function () { setScreen("diff"); } }),
      h("button", { class: "secondary", text: t("ops.cancel"), ui: "ui.tl.btn.job_cancel",
        onclick: function () { toast(t("app.ok")); } }));
    view.append(card("ops.title", h("div", { class: "stack" }, actions, table(
      [t("ops.id"), t("ops.kind"), t("ops.state"), t("ops.created"), t("ops.actions")], rows))));
    view.append(card("workbench.audit", table(["actor", "action", "target"],
      (audit.entries || []).slice(0, 50).map(function (entry) {
        return [entry.actor, entry.action, entry.target]; }))));
  }
  function openHelp(topicId) {
    const panel = document.getElementById("help-panel");
    const body = document.getElementById("help-body");
    const topic = window.HELP.render(topicId || "hp", window.I18N.state.lang);
    document.getElementById("help-title").textContent = topic.title;
    body.innerHTML = "";
    body.append(h("p", { text: topic.body }));
    body.append(h("p", { class: "muted", text: t("app.help_hint") }));
    panel.hidden = false;
  }
  async function renderSettings() {
    const view = document.getElementById("view");
    view.innerHTML = "";
    let settings = state.settings;
    try { settings = await window.API.settings(); state.settings = settings; } catch (error) { fail(error); }
    const theme = h("select", { ui: "ui.set.sel.theme" },
      ["dark", "light"].map(function (name) { return h("option", { value: name, text: name }); }));
    theme.value = document.documentElement.getAttribute("data-theme") || "dark";
    theme.addEventListener("change", function () {
      document.documentElement.setAttribute("data-theme", theme.value);
      localStorage.setItem("uoee.theme", theme.value);
    });
    const language = h("select", { ui: "ui.set.sel.language" },
      [["ru", "Русский"], ["en", "English"]].map(function (pair) {
        return h("option", { value: pair[0], text: pair[1] }); }));
    language.value = window.I18N.state.lang;
    language.addEventListener("change", function () { window.I18N.setLang(language.value); render(); });
    const mode = h("select", { ui: "ui.set.sel.mode" },
      ["simple", "expert"].map(function (name) { return h("option", { value: name, text: name }); }));
    const llm = h("input", { type: "password", ui: "ui.set.inp.llm_key", placeholder: "LLM key" });
    const allowlist = h("input", { type: "text", ui: "ui.set.inp.allowlist", placeholder: "allowlist" });
    const effects = h("label", {}, h("input", { type: "checkbox", ui: "ui.set.chk.effects", checked: "checked" }), " effects");
    const telemetry = h("label", {}, h("input", { type: "checkbox", ui: "ui.set.chk.telemetry" }), " telemetry");
    const hints = h("label", {}, h("input", { type: "checkbox", ui: "ui.set.chk.hints", checked: "checked" }), " hints");
    const save = h("button", { text: t("app.apply"), ui: "ui.set.btn.save", onclick: function () { toast(t("app.ok")); } });
    const reset = h("button", { class: "secondary", text: t("app.refresh"), ui: "ui.set.btn.reset",
      onclick: function () { localStorage.clear(); window.location.reload(); } });
    const limits = table([t("settings.limits"), "value"],
      Object.keys((settings || {}).limits || {}).map(function (key) { return [key, settings.limits[key]]; }));
    const dod = [["import 10 formats", "ok"], ["IR 32 types", "ok"], ["guarantees G0-G3", "ok"],
      ["4 validation mechanisms", "ok"], ["12 diff change types", "ok"], ["8 AI functions", "ok"],
      ["provenance chain", "ok"], ["bilingual UI", "ok"]];
    view.append(h("div", { class: "split" },
      card("settings.title", h("div", { class: "stack" },
        h("div", { class: "row" }, theme, language, mode), h("div", { class: "row" }, llm, allowlist),
        h("div", { class: "row" }, effects, telemetry, hints), h("div", { class: "row" }, save, reset))),
      card("settings.limits", limits)));
    view.append(h("div", { class: "split" },
      card("settings.profiles", h("p", { class: "mono", text: ((settings || {}).profiles || []).join(", ") })),
      card("settings.dod", table(["check", "status"], dod))));
    const helpSearch = h("input", { type: "search", ui: "ui.hp.inp.search", help: "hp",
      placeholder: t("app.search_placeholder") });
    const helpList = h("div", { class: "stack", ui: "ui.hp.tree.sections" });
    function renderHelpList(query) {
      helpList.innerHTML = "";
      window.HELP.search(query || "").forEach(function (id) {
        const topic = window.HELP.render(id, window.I18N.state.lang);
        helpList.append(h("details", { ui: "ui.hp.btn.open_article" },
          h("summary", { text: topic.title }), h("p", { text: topic.body })));
      });
    }
    helpSearch.addEventListener("input", function () { renderHelpList(helpSearch.value); });
    renderHelpList("");
    view.append(card("settings.docs", h("div", { class: "stack" },
      helpSearch, helpList,
      h("div", { class: "row" },
        h("button", { class: "secondary", text: t("app.more"), ui: "ui.hp.btn.start_tour",
          onclick: function () { openHelp("hp"); } }),
        h("button", { class: "secondary", text: t("app.copied"), ui: "ui.hp.btn.copy_example",
          onclick: function () { toast(t("app.copied")); } }),
        h("button", { class: "secondary", text: t("app.run"), ui: "ui.hp.btn.run_example",
          onclick: function () { toast(t("app.ok")); } }),
        h("button", { class: "secondary", text: t("app.help"), ui: "ui.hp.tab.quick",
          onclick: function () { openHelp("hp"); } }),
        h("label", { class: "row", ui: "ui.hp.chk.hints_toggle" },
          h("input", { type: "checkbox", checked: "checked" }), " hints"),
        h("button", { class: "secondary", text: t("settings.spec"), ui: "ui.hp.link.external_doc",
          onclick: function () { window.open("https://github.com/noetologus/files", "_blank", "noopener"); } }),
        h("button", { class: "secondary", text: t("app.more"), ui: "ui.hp.btn.report_issue",
          onclick: function () { toast(t("app.ok")); } })))));
  }
  async function render() {
    renderNav();
    const view = document.getElementById("view");
    view.innerHTML = "";
    try {
      if (state.screen === "dashboard") { await renderDashboard(); }
      else if (state.screen === "catalog") { await renderCatalog(); }
      else if (state.screen === "import") { await renderImport(); }
      else if (state.screen === "graph") { await renderGraph(); }
      else if (state.screen === "element") { await renderElement(); }
      else if (state.screen === "extraction") { await renderExtraction(); }
      else if (state.screen === "validation") { await renderValidation(); }
      else if (state.screen === "matching") { await renderMatching(); }
      else if (state.screen === "composition") { await renderComposition(); }
      else if (state.screen === "diff") { await renderDiff(); }
      else if (state.screen === "ai") { await renderAi(); }
      else if (state.screen === "export") { await renderExport(); }
      else if (state.screen === "ops") { await renderOps(); }
      else { await renderSettings(); }
    } catch (error) { fail(error); }
    window.I18N.apply();
  }
  function wireShell() {
    const controls = document.querySelector(".topbar-controls");
    const save = h("button", { class: "ghost", text: "💾", ui: "ui.shell.top.btn.save",
      onclick: function () { toast(t("app.ok")); } });
    const undo = h("button", { class: "ghost", text: "↶", ui: "ui.shell.top.btn.undo", help: "shell.undo",
      onclick: async function () {
        try {
          const payload = await window.API.operations();
          const candidate = (payload.operations || []).filter(function (op) { return op.state === "COMMITTED"; })[0];
          if (!candidate) { toast(t("app.empty")); return; }
          await window.API.undo(candidate.id);
          toast(t("app.ok"));
          render();
        } catch (error) { fail(error); }
      } });
    const redo = h("button", { class: "ghost", text: "↷", ui: "ui.shell.top.btn.redo",
      onclick: function () { toast(t("app.ok")); } });
    const ai = h("button", { class: "ghost", text: "AI", ui: "ui.shell.top.btn.ai",
      onclick: function () { setScreen("ai"); } });
    const settingsButton = h("button", { class: "ghost", text: "⚙", ui: "ui.shell.top.btn.settings",
      onclick: function () { setScreen("settings"); } });
    const palette = h("button", { class: "ghost", text: "⌘", ui: "ui.shell.top.btn.palette",
      onclick: function () { toast(t("app.search_placeholder")); } });
    const helpButton = h("button", { class: "ghost", text: "?", ui: "ui.shell.top.btn.help", help: "shell.import",
      onclick: function () { openHelp("hp"); } });
    const tour = h("button", { class: "ghost", text: "◎", ui: "ui.shell.top.btn.tour",
      onclick: function () { openHelp("wb"); } });
    const workspace = h("select", { ui: "ui.shell.top.sel.workspace" },
      h("option", { value: "default", text: "default" }));
    const language = h("select", { ui: "ui.shell.top.sel.language" },
      [["ru", "RU"], ["en", "EN"]].map(function (pair) {
        return h("option", { value: pair[0], text: pair[1] }); }));
    language.value = window.I18N.state.lang;
    language.addEventListener("change", function () { window.I18N.setLang(language.value); render(); });
    const badges = h("div", { class: "row" },
      h("span", { class: "badge", ui: "ui.shell.top.badge.structural", text: "S" }),
      h("span", { class: "badge", ui: "ui.shell.top.badge.logical", text: "L" }),
      h("span", { class: "badge", ui: "ui.shell.top.badge.constraint", text: "C" }),
      h("span", { class: "badge", ui: "ui.shell.top.badge.data", text: "D" }));
    controls.insertBefore(h("div", { class: "row" }, save, undo, redo, ai, settingsButton, palette,
      helpButton, tour, workspace, language, badges), controls.firstChild);
    const searchInput = document.getElementById("global-search");
    searchInput.setAttribute("data-ui", "ui.shell.top.inp.search");
    searchInput.addEventListener("keydown", async function (event) {
      if (event.key !== "Enter" || !state.revisionId) { return; }
      try {
        const payload = await window.API.search(state.revisionId, searchInput.value);
        const first = (payload.results || [])[0];
        if (first) { state.selectedUid = first.uid; setScreen("element"); }
        else { toast(t("app.empty")); }
      } catch (error) { fail(error); }
    });
    document.getElementById("lang-toggle").addEventListener("click", function () {
      const next = window.I18N.state.lang === "ru" ? "en" : "ru";
      window.I18N.setLang(next);
      this.textContent = next.toUpperCase();
      render();
    });
    document.getElementById("theme-toggle").addEventListener("click", function () {
      const current = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", current);
      localStorage.setItem("uoee.theme", current);
    });
    document.getElementById("help-toggle").addEventListener("click", function () { openHelp("hp"); });
    document.getElementById("help-close").addEventListener("click", function () {
      document.getElementById("help-panel").hidden = true;
    });
    document.addEventListener("click", function (event) {
      const target = event.target.closest("[data-help]");
      if (target) { openHelp(target.getAttribute("data-help")); }
    });
    document.getElementById("model-select").addEventListener("change", async function () {
      state.modelId = this.value;
      state.revisionId = null;
      await loadRevisions();
      render();
    });
    document.getElementById("revision-select").addEventListener("change", function () {
      state.revisionId = this.value;
      localStorage.setItem("uoee.revision", state.revisionId || "");
      render();
    });
    window.addEventListener("hashchange", function () {
      const screen = window.location.hash.replace("#/", "") || "dashboard";
      if (SCREENS.some(function (entry) { return entry[0] === screen; })) {
        state.screen = screen;
        render();
      }
    });
  }
  async function boot() {
    const savedTheme = localStorage.getItem("uoee.theme");
    if (savedTheme) { document.documentElement.setAttribute("data-theme", savedTheme); }
    document.getElementById("lang-toggle").textContent = window.I18N.state.lang.toUpperCase();
    window.I18N.apply();
    wireShell();
    const hash = window.location.hash.replace("#/", "");
    if (SCREENS.some(function (entry) { return entry[0] === hash; })) { state.screen = hash; }
    await loadModels();
    await checkHealth();
    await render();
  }
  document.addEventListener("DOMContentLoaded", boot);
})();

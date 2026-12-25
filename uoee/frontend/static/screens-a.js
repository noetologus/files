/* Экраны A: обзор, каталог, импорт, рабочая область графа (§13). */
(function () {
  "use strict";
  const U = window.UOEE;
  const t = U.t;
  const h = U.h;
  const api = window.API;
  const state = U.state;

  function card(titleKey, body, actions) {
    return h("section", { class: "card" },
      h("header", {}, h("h2", { text: t(titleKey) }), h("div", { class: "row" }, actions || [])),
      body);
  }

  function kpi(labelKey, value) {
    return h("div", { class: "kpi" },
      h("span", { class: "value", text: String(value === undefined || value === null ? t("app.none") : value) }),
      h("span", { class: "label", text: t(labelKey) }));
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

  async function dashboard() {
    let catalog = { models: [], revisions: [], sources: [], artifacts: [] };
    let health = null;
    let operations = { operations: [] };
    try {
      catalog = await api.catalog();
      health = await api.health();
      operations = await api.operations();
      state.catalog = catalog;
    } catch (error) { U.fail(error); }
    const elements = (catalog.models || []).reduce(function (sum, model) { return sum + (model.elements || 0); }, 0);
    const body = h("div", { class: "stack" },
      h("div", { class: "grid" },
        kpi("dashboard.models", (catalog.models || []).length),
        kpi("dashboard.revisions", (catalog.revisions || []).length),
        kpi("dashboard.elements", elements),
        kpi("dashboard.operations", (operations.operations || []).length)),
      h("div", { class: "row" },
        h("button", { i18n: "dashboard.open_import", ui: "ui.shell.top.btn.import", act: "import.open", help: "import" }),
        h("button", { class: "secondary", i18n: "dashboard.open_graph", act: "catalog.open",
          data: { model: state.modelId || "" } }),
        h("button", { class: "secondary", i18n: "nav.validation", act: "validation.open.structural" })),
      h("div", { class: "split" },
        card("dashboard.recent", table(
          [t("app.model"), t("catalog.profile"), t("catalog.elements"), t("catalog.open")],
          (catalog.models || []).slice(0, 8).map(function (model) {
            return [model.label || model.id, model.profile, model.elements,
              h("button", { class: "secondary", text: t("catalog.open"), ui: "ui.catalog.tree.node",
                act: "catalog.open", data: { model: model.id } })];
          }))),
        card("dashboard.health", h("div", { class: "stack" },
          h("p", { text: health ? health.status + " · " + health.spec + " · v" + health.version : t("app.none") }),
          h("p", { class: "muted", text: (catalog.artifacts || []).length + " " + t("catalog.artifacts").toLowerCase() })))),
      recoveryCard());
    return body;
  }

  function recoveryCard() {
    const payload = state.lastRecovery;
    return card("recovery.title", h("div", { class: "stack", ui: "ui.wb.panel.recovery", help: "dash" },
      h("p", { class: "muted", i18n: "recovery.hint" }),
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.recovery.scan", ui: "ui.wb.btn.recovery_scan",
          act: "recovery.scan" }),
        h("button", { i18n: "act.recovery.resume", ui: "ui.wb.btn.recovery_resume",
          act: "recovery.resume" })),
      payload
        ? h("div", { class: "stack" },
          h("p", { text: t("recovery.found") + ": " + payload.count }),
          table([t("recovery.workspace"), t("recovery.head"), t("recovery.pending")],
            payload.workspaces.map(function (item) {
              return [item.title, item.head_revision_id || t("app.none"),
                String(item.unfinished_operations.length)];
            })))
        : h("p", { class: "muted", i18n: "recovery.idle" })));
  }

  const SECTIONS = ["sources", "imported", "revisions", "native", "modules", "integrated", "user",
    "queries", "views", "favorites", "recent", "reports", "ai"];
  const SECTION_KEYS = {
    sources: "catalog.sources", imported: "import.title", revisions: "catalog.revisions",
    native: "import.title", modules: "catalog.artifacts", integrated: "composition.title",
    user: "nav.settings", queries: "extraction.title", views: "graph.title",
    favorites: "catalog.title", recent: "dashboard.recent", reports: "validation.title",
    ai: "ai.title",
  };
  const CTX_ACTIONS = ["open", "compare", "rename", "delete", "export", "duplicate", "validate",
    "diff", "favorite", "add_to_module"];

  async function catalog() {
    let payload = state.catalog;
    try {
      payload = await api.catalog();
      state.catalog = payload;
    } catch (error) { U.fail(error); }
    const models = (payload.models || []).slice();
    const searchInput = h("input", { type: "search", ui: "ui.catalog.inp.search", act: "catalog.search",
      placeholder: t("catalog.models") });
    const filterInput = h("input", { type: "search", ui: "ui.catalog.inp.filter", act: "catalog.filter",
      placeholder: t("catalog.profile") });
    const query = (state.catalogQuery || "").toLowerCase();
    const profile = (state.catalogProfile || "").toLowerCase();
    const filtered = models.filter(function (model) {
      const label = String(model.label || model.id).toLowerCase();
      const prof = String(model.profile || "").toLowerCase();
      return (!query || label.indexOf(query) >= 0) && (!profile || prof.indexOf(profile) >= 0);
    });
    if (state.catalogSort) {
      filtered.sort(function (a, b) { return (b.elements || 0) - (a.elements || 0); });
    }
    const groups = {};
    filtered.forEach(function (model) {
      const key = state.catalogGroup ? String(model.profile || t("app.none")) : "all";
      (groups[key] = groups[key] || []).push(model);
    });
    const tree = h("ul", { class: "tree", ui: "ui.catalog.tree.sections", help: "catalog" },
      SECTIONS.map(function (section) {
        const active = state.catalogSection === section;
        return h("li", {}, h("button", {
          class: active ? "" : "ghost", text: t(SECTION_KEYS[section]), act: "catalog.section",
          data: { value: section }, "aria-current": active ? "true" : null,
        }));
      }));
    const rows = [];
    Object.keys(groups).forEach(function (group) {
      if (state.catalogGroup) { rows.push([h("strong", { text: group }), "", "", ""]); }
      groups[group].forEach(function (model) {
        const picked = state.catalogMulti.indexOf(model.id) >= 0;
        const context = h("select", { ui: "ui.catalog.menu.context", act: "catalog.ctx",
          data: { model: model.id } },
        h("option", { value: "", text: t("act.catalog.ctx") }),
        CTX_ACTIONS.map(function (name) { return h("option", { value: name, text: name }); }));
        rows.push([
          h("span", { ui: "ui.catalog.tree.node", data: { model: model.id } },
            (picked ? "◉ " : "○ ") + (model.label || model.id)),
          model.profile,
          model.elements,
          h("div", { class: "row" },
            h("button", { class: "secondary", text: t("catalog.open"), act: "catalog.open",
              data: { model: model.id } }),
            h("button", { class: "ghost", text: "⋯", ui: "ui.catalog.btn.multi_select",
              act: "catalog.multi_select", data: { uid: model.id } }),
            context),
        ]);
      });
    });
    const body = h("div", { class: "stack" },
      h("div", { class: "row" },
        h("button", { i18n: "act.catalog.new_ws", ui: "ui.catalog.btn.new_ws", act: "catalog.new_ws" }),
        h("button", { class: "secondary", i18n: "act.catalog.refresh", ui: "ui.catalog.btn.refresh", act: "catalog.refresh" }),
        h("button", { class: "secondary", i18n: "act.catalog.group", ui: "ui.catalog.btn.group", act: "catalog.group" }),
        h("button", { class: "secondary", i18n: "act.catalog.sort", ui: "ui.catalog.btn.sort", act: "catalog.sort" }),
        h("button", { class: "secondary", i18n: "act.catalog.collapse_all", ui: "ui.catalog.btn.collapse_all",
          act: "catalog.collapse_all" }),
        searchInput, filterInput),
      h("div", { class: "split" },
        h("div", { class: "stack" }, h("h3", { i18n: "catalog.title" }), tree),
        h("div", { class: "stack" },
          table([t("catalog.models"), t("catalog.profile"), t("catalog.elements"), t("app.more")], rows),
          await namespacePanel())),
      h("div", { class: "split" },
        card("catalog.sources", table([t("catalog.filename"), t("catalog.adapter")],
          (payload.sources || []).map(function (source) { return [source.filename, source.adapter_id]; }))),
        card("catalog.artifacts", table(["ID", t("catalog.guarantee"), "SHA-256"],
          (payload.artifacts || []).map(function (artifact) {
            return [artifact.id, artifact.guarantee_level, String(artifact.content_hash).slice(0, 16)];
          })))));
    searchInput.value = state.catalogQuery || "";
    searchInput.oninput = function () { state.catalogQuery = searchInput.value; };
    filterInput.value = state.catalogProfile || "";
    filterInput.oninput = function () { state.catalogProfile = filterInput.value; };
    return body;
  }

  async function namespacePanel() {
    if (!state.revisionId) { return null; }
    let payload = state.lastNamespaces;
    if (!payload) {
      payload = await api.namespaces(state.revisionId).catch(function () { return null; });
      state.lastNamespaces = payload;
    }
    if (!payload) { return null; }
    const target = h("input", { type: "text", ui: "ui.catalog.inp.ns_target", act: "namespace.target",
      placeholder: t("ns.target") });
    target.value = state.namespaceTarget || "";
    target.oninput = function () { state.namespaceTarget = target.value; };
    const select = h("select", { ui: "ui.catalog.sel.ns_source", act: "namespace.select" },
      h("option", { value: "", text: t("ns.source") }),
      payload.namespaces.map(function (item) {
        return h("option", { value: item.prefix, text: item.prefix + " · " + item.objects });
      }));
    select.value = state.namespaceSource || "";
    return h("div", { class: "card", ui: "ui.catalog.panel.namespaces", help: "catalog" },
      h("div", { class: "row" },
        h("strong", { i18n: "ns.title" }),
        pill(t("ns.count") + ": " + payload.count),
        payload.collision_count ? pill(t("ns.collisions") + ": " + payload.collision_count) : null),
      table([t("ns.prefix"), t("ns.objects"), t("ns.types"), t("ns.duplicates")],
        payload.namespaces.map(function (item) {
          return [item.prefix, String(item.objects), Object.keys(item.types).join(", "),
            item.duplicates.join(", ") || "—"];
        })),
      h("div", { class: "row" }, select, target,
        h("button", { class: "secondary", i18n: "act.namespace.rename",
          ui: "ui.catalog.btn.ns_rename", act: "namespace.rename" })),
      state.lastNamespacePreview
        ? h("p", { class: "muted", text: t("ns.preview") + ": " + state.lastNamespacePreview.affected +
          " · " + (state.lastNamespacePreview.safe ? t("ns.safe") : t("ns.unsafe")) })
        : null);
  }

  const IMPORT_OPTIONS = ["keep_originals", "resolve_deps", "extract_all", "premap", "loss_report"];
  const PROFILES = ["owl2.dl", "dtdl.v3", "jsonschema.2020-12", "csv.tabular",
    "cim.iec61970", "integract.v9", "uoee.custom"];
  const FORMATS = ["auto", "rdf.xml", "turtle", "nt", "nq", "trig", "jsonld", "owl.ofn",
    "json", "zip"];
  const KINDS = ["ontology", "schema", "vocabulary", "information_model", "document", "corpus"];

  async function importScreen() {
    const fileInput = h("input", { type: "file", id: "import-file", class: "mono" });
    const profile = h("select", { id: "import-profile", ui: "ui.import.sel.profile", act: "import.profile", help: "import" },
      h("option", { value: "", text: t("import.profile") }),
      PROFILES.map(function (name) { return h("option", { value: name, text: name }); }));
    const format = h("select", { ui: "ui.import.sel.format", act: "import.format" },
      FORMATS.map(function (name) { return h("option", { value: name, text: name }); }));
    const kind = h("select", { ui: "ui.import.sel.model_kind", act: "import.kind" },
      KINDS.map(function (name) { return h("option", { value: name, text: name }); }));
    const options = h("div", { class: "row", ui: "ui.import.chk.options", help: "import" },
      IMPORT_OPTIONS.map(function (name) {
        const box = h("input", { type: "checkbox", checked: state.importOptions[name] ? "checked" : null,
          data: { option: name } });
        box.addEventListener("change", function () {
          state.importOptions[name] = box.checked;
        });
        return h("label", {}, box, " " + t("import." + (name === "keep_originals" ? "choose" : "options")) + ": " + name);
      }));
    const steps = h("div", { class: "row", ui: "ui.import.tab.steps", help: "import" },
      ["1", "2", "3", "4", "5", "6"].map(function (step) {
        return h("button", {
          class: Number(step) === state.importStep ? "" : "secondary", text: step,
          act: "import.step", data: { value: step },
        });
      }));
    const result = h("div", { class: "stack" });
    const payload = state.lastImport;
    if (payload) {
      const counters = payload.counters || {};
      result.append(U.trainer("import"));
      result.append(U.trainer("profile"));
      result.append(h("h3", { i18n: "import.success" }));
      if (payload.reused) { result.append(h("p", { class: "muted", i18n: "import.reused" })); }
      result.append(h("div", { class: "grid", ui: "ui.import.tbl.detected", help: "import" },
        Object.keys(counters).slice(0, 12).map(function (key) {
          const label = "import.counter." + key;
          return kpi(t(label) === label ? "app.count" : label, counters[key]);
        })));
      const diagnostics = payload.diagnostics || [];
      result.append(h("div", { class: "stack", ui: "ui.import.panel.diagnostics", help: "import" },
        h("h4", { text: t("import.diagnostics") + " (" + diagnostics.length + ")" }),
        diagnostics.length ? table([t("validation.findings"), "level", "element"],
          diagnostics.slice(0, 30).map(function (item) {
            return [item.message_ru || item.code, item.level || item.severity, item.element || t("app.none")];
          })) : h("p", { class: "muted", i18n: "app.empty" })));
      result.append(h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.import.show_errors", ui: "ui.import.btn.show_errors", act: "import.show_errors" }),
        h("button", { class: "secondary", i18n: "act.import.show_unknown", ui: "ui.import.btn.show_unknown", act: "import.show_unknown" }),
        h("button", { class: "secondary", i18n: "act.import.open_map", ui: "ui.import.btn.open_map", act: "import.open_map" }),
        h("button", { class: "secondary", i18n: "act.import.compare", ui: "ui.import.btn.compare", act: "import.compare" }),
        h("button", { class: "secondary", i18n: "act.import.go_select", ui: "ui.import.btn.go_select", act: "import.go_select" })));
      result.append(h("details", {}, h("summary", { i18n: "import.loss" }), jsonBlock(payload.loss_report || {})));
      result.append(h("details", {}, h("summary", { i18n: "import.capability" }), jsonBlock(payload.capability || {})));
    }
    const dropzone = h("div", { class: "card dropzone", ui: "ui.import.drop.zone", act: "import.add", help: "import",
      ondragover: function (event) { event.preventDefault(); },
      ondrop: function (event) {
        event.preventDefault();
        if (event.dataTransfer.files.length) {
          fileInput.files = event.dataTransfer.files;
          U.toast(t("app.ok"));
        }
      } },
    h("p", { i18n: "import.hint" }), fileInput);
    return h("div", { class: "stack" },
      steps,
      h("div", { class: "row" },
        h("button", { i18n: "act.import.add_files", ui: "ui.import.btn.add_files", act: "import.add_files" }),
        h("button", { class: "secondary", i18n: "act.import.add_folder", ui: "ui.import.btn.add_folder", act: "import.add_folder" }),
        h("button", { class: "secondary", i18n: "act.import.add_url", ui: "ui.import.btn.add_url", act: "import.add_url" }),
        h("button", { class: "secondary", i18n: "act.import.add_git", ui: "ui.import.btn.add_git", act: "import.add_git" }),
        h("button", { class: "secondary", i18n: "act.import.add_sparql", ui: "ui.import.btn.add_sparql", act: "import.add_sparql" })),
      h("div", { class: "row" }, profile, format, kind),
      options, dropzone,
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.import.back", ui: "ui.import.btn.back", act: "import.back" }),
        h("button", { class: "secondary", i18n: "act.import.next", ui: "ui.import.btn.next", act: "import.next" }),
        h("button", { i18n: "act.import.start", ui: "ui.import.btn.start", act: "import.start", help: "import" }),
        h("button", { class: "secondary", i18n: "act.import.cancel", ui: "ui.import.btn.cancel", act: "import.cancel" })),
      result);
  }

  const VIEWS = ["graph", "tree", "table", "matrix", "dual", "module", "dependency",
    "provenance", "validation", "mapping", "diff"];
  const VIEW_KEYS = {
    graph: "workbench.graph", tree: "workbench.tree", table: "workbench.table",
    matrix: "workbench.matrix", dual: "graph.workbench", module: "catalog.artifacts",
    dependency: "element.incoming", provenance: "element.provenance",
    validation: "validation.title", mapping: "matching.title", diff: "diff.title",
  };
  const TOOL_UI = {
    single: "ui.wb.tool.single", multi: "ui.wb.tool.multi", rect: "ui.wb.tool.rect",
    lasso: "ui.wb.tool.lasso", expand: "ui.wb.tool.expand", collapse: "ui.wb.tool.collapse",
    focus: "ui.wb.tool.focus", hide_unselected: "ui.wb.tool.hide_unselected",
    keep: "ui.wb.tool.keep", invert: "ui.wb.tool.invert", neighbors: "ui.wb.tool.neighbors",
    parent: "ui.wb.tool.parent", children: "ui.wb.tool.children", deps: "ui.wb.tool.deps",
    component: "ui.wb.tool.component",
  };
  const WB_ACT_UI = {
    copy_subgraph: "ui.wb.act.copy_subgraph", paste_subgraph: "ui.wb.act.paste_subgraph",
    create_rel: "ui.wb.act.create_rel", edit_rel: "ui.wb.act.edit_rel",
    delete_rel: "ui.wb.act.delete_rel", bulk_edit: "ui.wb.act.bulk_edit",
    bulk_tag: "ui.wb.act.bulk_tag", compare_nodes: "ui.wb.act.compare_nodes",
    pin: "ui.wb.act.pin", auto_layout: "ui.wb.act.auto_layout",
    reset_layout: "ui.wb.act.reset_layout", save_view: "ui.wb.act.save_view",
    extract_selection: "ui.wb.act.extract_selection",
    reduce: "ui.wb.act.reduce",
    delete_selection: "ui.wb.act.delete_selection",
  };
  const TOOLS = Object.keys(TOOL_UI);
  const WB_ACTS = Object.keys(WB_ACT_UI);
  const SELECT_BY = ["by_type", "by_namespace", "by_relation", "by_property", "by_query", "path", "community"];
  const ZOOM_LEVELS = ["global", "domain", "cluster", "entity", "property", "axiom"];
  const LENSES = ["ontological", "logical", "data", "dependency", "provenance", "temporal",
    "integration", "operational", "mathematical"];
  const LAYOUTS = ["hierarchical", "radial", "force", "circular", "grid", "layered",
    "clustered", "dependency", "timeline", "manual"];

  // Порт GraphRenderer: визуализация отделена от графового ядра (§9.7, S1-0121).
  const RENDERERS = {};

  function registerRenderer(id, renderer) { RENDERERS[id] = renderer; }

  function activeRenderer() { return RENDERERS[state.renderer] || RENDERERS.svg; }

  function nodeLabelLimit() { return state.zoom === "entity" || state.zoom === "property" ? 240 : 0; }

  function positionsFor(nodes) {
    const width = 960;
    const height = 560;
    const positions = {};
    nodes.forEach(function (node, index) {
      const saved = state.coords[node.id];
      if (saved) { positions[node.id] = { x: saved.x, y: saved.y }; return; }
      const angle = (index / Math.max(1, nodes.length)) * Math.PI * 2;
      const radius = state.layout === "radial" ? 220 : 160 + (index % 7) * 26;
      positions[node.id] = {
        x: width / 2 + Math.cos(angle) * radius * state.zoomFactor,
        y: height / 2 + Math.sin(angle) * radius * state.zoomFactor,
      };
    });
    return positions;
  }

  registerRenderer("svg", function (projection) {
    const nodes = (projection.nodes || []).filter(function (node) {
      return state.hidden.indexOf(node.id) < 0;
    });
    const width = 960;
    const height = 560;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("class", "graph-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", t("graph.title"));
    const positions = positionsFor(nodes);
    (projection.edges || []).forEach(function (edge) {
      const from = positions[edge.source];
      const to = positions[edge.target];
      if (!from || !to) { return; }
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", from.x); line.setAttribute("y1", from.y);
      line.setAttribute("x2", to.x); line.setAttribute("y2", to.y);
      line.setAttribute("stroke", "var(--line)");
      line.setAttribute("stroke-opacity", edge.emphasis === false ? "0.25" : "0.9");
      line.setAttribute("stroke-width", String(Math.min(4, 1 + (edge.count || 1) - 1)));
      const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = (edge.predicate || edge.kind) + (edge.count > 1 ? " ×" + edge.count : "");
      line.append(title);
      svg.append(line);
    });
    const labelsShown = nodeLabelLimit();
    nodes.forEach(function (node, index) {
      const position = positions[node.id];
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      const picked = state.selection.indexOf(node.id) >= 0;
      const group = !!node.group;
      const base = group ? 10 + Math.min(14, Math.log2(1 + (node.count || 1)) * 3) : 8;
      circle.setAttribute("cx", position.x); circle.setAttribute("cy", position.y);
      circle.setAttribute("r", picked ? base + 4 : base);
      circle.setAttribute("fill", picked ? "var(--accent)" : (group ? "var(--accent-soft, var(--muted))" : "var(--muted)"));
      circle.setAttribute("fill-opacity", node.emphasis === false ? "0.35" : "1");
      circle.setAttribute("data-uid", node.id);
      circle.setAttribute("data-ui", "ui.wb.canvas.minimap");
      circle.addEventListener("click", function () { U.act("selection.multi", { node: circle }); });
      circle.addEventListener("dblclick", function () {
        if (group) { state.zoom = "entity"; U.setScreen("workbench"); return; }
        state.selectedUid = node.id;
        U.persist();
        U.setScreen("passport");
      });
      const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = (node.label || node.id) + " · " + node.type +
        (group ? " · " + t("graph.nodes") + ": " + node.count : "");
      circle.append(title);
      svg.append(circle);
      if (labelsShown && index < labelsShown && !group) {
        const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
        label.setAttribute("x", position.x + 12);
        label.setAttribute("y", position.y + 4);
        label.setAttribute("font-size", "11");
        label.setAttribute("fill", "var(--fg)");
        label.setAttribute("fill-opacity", node.emphasis === false ? "0.4" : "0.9");
        label.textContent = node.label || node.id;
        svg.append(label);
      }
    });
    return svg;
  });

  function svgGraph(projection) {
    return activeRenderer()(projection);
  }

  function graphTable(projection) {
    return table([t("graph.nodes"), "type", t("app.more")],
      (projection.nodes || []).map(function (node) {
        return [node.label || node.id, node.type,
          h("div", { class: "row" },
            h("button", { class: "secondary", text: t("selection.single"), act: "selection.single", data: { uid: node.id } }),
            h("button", { class: "secondary", text: t("selection.multi"), act: "selection.multi", data: { uid: node.id } }),
            h("button", { class: "ghost", text: t("catalog.open"), act: "minimap.navigate", data: { uid: node.id } }))];
      }));
  }

  function graphTree(projection) {
    const nodes = projection.nodes || [];
    const edges = projection.edges || [];
    const children = {};
    edges.filter(function (edge) { return edge.kind === "hierarchy" || edge.kind === "inheritance"; })
      .forEach(function (edge) { (children[edge.source] = children[edge.source] || []).push(edge.target); });
    const byId = {};
    nodes.forEach(function (node) { byId[node.id] = node; });
    const roots = nodes.filter(function (node) { return !edges.some(function (edge) { return edge.target === node.id; }); });
    function branch(node, depth) {
      if (depth > 6) { return null; }
      const kids = (children[node.id] || []).map(function (uid) {
        return byId[uid] ? branch(byId[uid], depth + 1) : null;
      }).filter(Boolean);
      return h("li", {}, h("button", {
        class: "ghost", text: (node.label || node.id), act: "minimap.navigate", data: { uid: node.id },
      }), kids.length ? h("ul", {}, kids) : null);
    }
    return h("ul", { class: "tree" }, roots.slice(0, 40).map(function (node) { return branch(node, 0); }));
  }

  function graphMatrix(projection) {
    const nodes = (projection.nodes || []).slice(0, 12);
    const index = {};
    nodes.forEach(function (node, position) { index[node.id] = position; });
    const matrix = nodes.map(function () { return nodes.map(function () { return 0; }); });
    (projection.edges || []).forEach(function (edge) {
      if (index[edge.source] !== undefined && index[edge.target] !== undefined) {
        matrix[index[edge.source]][index[edge.target]] = 1;
      }
    });
    return table([""].concat(nodes.map(function (node) { return (node.label || node.id).slice(0, 12); })),
      nodes.map(function (node, row) {
        return [node.label || node.id].concat(matrix[row].map(function (value) { return value ? "•" : "·"; }));
      }));
  }

  function dualView(projection) {
    return h("div", { class: "split" }, svgGraph(projection), graphTable(projection));
  }

  async function moduleView() {
    const payload = await api.catalog().catch(function () { return { artifacts: [] }; });
    return table(["ID", t("catalog.guarantee"), "SHA-256"],
      (payload.artifacts || []).map(function (artifact) {
        return [artifact.id, artifact.guarantee_level, String(artifact.content_hash).slice(0, 16)];
      }));
  }

  async function dependencyView(projection) {
    const payload = state.revisionId
      ? await api.dependencies(state.revisionId).catch(function () { return null; })
      : null;
    state.lastDependencies = payload;
    if (payload) {
      return h("div", { class: "stack" },
        h("div", { class: "row" },
          pill(t("dep.nodes") + ": " + payload.nodes.length),
          pill(t("dep.edges") + ": " + payload.edges.length),
          pill(t("dep.cycles") + ": " + payload.cycle_count),
          pill(t("dep.unresolved") + ": " + payload.unresolved_count)),
        table([t("dep.source"), t("dep.target"), t("dep.kind"), t("dep.predicate")],
          payload.edges.slice(0, 200).map(function (edge) {
            return [edge.source, edge.target, edge.kind, edge.predicate];
          })),
        payload.cycle_count
          ? table([t("dep.cycles")], payload.cycles.map(function (cycle) { return [cycle.join(" → ")]; }))
          : null,
        payload.unresolved_count
          ? h("div", { class: "card", ui: "ui.wb.panel.dep_unresolved" },
            h("strong", { i18n: "dep.unresolved" }),
            table([t("dep.source"), t("dep.target"), t("dep.reason")],
              payload.unresolved.slice(0, 100).map(function (item) {
                return [item.from, item.to, item.reason_ru || ""];
              })))
          : null);
    }
    const edges = (projection.edges || []).filter(function (edge) {
      return ["dependency", "external_ref", "constraint"].indexOf(edge.kind) >= 0;
    });
    return table(["kind", "predicate", "source", "target"], edges.map(function (edge) {
      return [edge.kind, edge.predicate, edge.source, edge.target];
    }));
  }

  async function provenanceView() {
    if (!state.selectedUid || !state.revisionId) { return h("p", { class: "muted", i18n: "element.select" }); }
    const payload = await api.get("/elements/" + state.selectedUid + "/provenance").catch(function () { return {}; });
    state.lastProvenance = payload;
    return h("div", { class: "stack" },
      table([t("element.chain")], [
        [payload.source_id || t("app.none")],
        [payload.native_locator || t("app.none")],
        [payload.operation_id || t("app.none")],
        [payload.entry_hash || t("app.none")],
      ]),
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.provenance.source_file", act: "provenance.source_file" }),
        h("button", { class: "secondary", i18n: "act.provenance.native_locator", act: "provenance.native_locator" }),
        h("button", { class: "secondary", i18n: "act.provenance.operation", act: "provenance.operation" })),
      jsonBlock(payload.statements || []));
  }

  async function validationView() {
    if (!state.revisionId) { return h("p", { class: "muted", i18n: "element.select" }); }
    const payload = state.lastValidation || await api.validationRun({ revision_id: state.revisionId, level: "L11" })
      .catch(function () { return { findings: [] }; });
    return table([t("validation.findings"), t("validation.level")],
      (payload.findings || []).slice(0, 40).map(function (finding) {
        return [finding.message_ru || finding.code, finding.level || ""];
      }));
  }

  async function mappingView() {
    if (!state.revisionId) { return h("p", { class: "muted", i18n: "element.select" }); }
    const payload = state.lastMatching || await api.matchingRun({
      source_revision_id: state.revisionId, target_revision_id: state.revisionId, threshold: 0.5,
    }).catch(function () { return { mapping_table: [] }; });
    return h("div", { class: "stack" }, U.trainer("matching"),
      table(["source", "target", "tier", "score"],
        (payload.mapping_table || []).slice(0, 40).map(function (row) {
          return [row.source, row.target, row.tier, row.score];
        })));
  }

  async function graph() {
    if (!U.needRevision()) { return h("p", { class: "muted", i18n: "element.select" }); }
    const kindFilter = h("select", { ui: "ui.wb.sel.edge_kinds", act: "filter.kind", help: "wb" },
      h("option", { value: "", text: t("graph.filter_kinds") }),
      ["hierarchy", "inheritance", "logical_assertion", "semantic_relation", "dependency",
        "constraint", "external_ref"].map(function (name) { return h("option", { value: name, text: name }); }));
    kindFilter.value = state.edgeKind || "";
    const lensSelect = h("select", { ui: "ui.wb.sel.lens", act: "lens.switch", help: "wb" },
      LENSES.map(function (name) { return h("option", { value: name, text: t("lens." + name) }); }));
    lensSelect.value = state.lens;
    const typeFilter = h("select", { ui: "ui.wb.chips.filter", act: "filter.chip" },
      h("option", { value: "", text: t("graph.filter_types") }),
      ["Class", "Individual", "Concept", "ObjectProperty", "DataProperty", "Axiom", "Statement",
        "Relation", "Test", "Constraint", "Model", "Module", "Function", "Event", "Process",
        "State", "Action", "DataBinding"].map(function (name) { return h("option", { value: name, text: name }); }));
    const zoomLevel = h("select", { ui: "ui.wb.sel.zoom_level", act: "zoom.level" },
      ZOOM_LEVELS.map(function (name) { return h("option", { value: name, text: name }); }));
    zoomLevel.value = state.zoom;
    const layoutSelect = h("select", { ui: "ui.wb.sel.layout", act: "layout.switch" },
      LAYOUTS.map(function (name) { return h("option", { value: name, text: name }); }));
    layoutSelect.value = state.layout;
    const searchWithin = h("input", { type: "search", ui: "ui.wb.inp.search_within", act: "search.within",
      placeholder: t("app.search_placeholder") });
    const effects = h("label", { class: "row", ui: "ui.wb.chk.effects_off", help: "wb" },
      h("input", { type: "checkbox", checked: state.effectsOff ? "checked" : null, act: "effects.off" }),
      " " + t("act.effects.off"));
    const selectBy = h("select", { ui: "ui.wb.menu.select_by", act: "selection.by" },
      SELECT_BY.map(function (name) { return h("option", { value: name, text: name }); }));
    let projection = { nodes: [], edges: [] };
    try {
      projection = await api.graph(state.revisionId, 800,
        kindFilter.value || null, typeFilter.value || null, state.zoom, state.lens);
    } catch (error) { U.fail(error); }
    state.graphNodes = projection.nodes || [];
    state.graphEdges = projection.edges || [];
    const canvas = h("div", { class: "canvas", ui: "ui.wb.canvas.minimap", help: "wb" });
    if (state.view === "graph" || state.view === "map") { canvas.append(svgGraph(projection)); }
    else if (state.view === "table") { canvas.append(graphTable(projection)); }
    else if (state.view === "tree") { canvas.append(graphTree(projection)); }
    else if (state.view === "matrix") { canvas.append(graphMatrix(projection)); }
    else if (state.view === "dual") { canvas.append(dualView(projection)); }
    else if (state.view === "module") { canvas.append(await moduleView()); }
    else if (state.view === "dependency") { canvas.append(await dependencyView(projection)); }
    else if (state.view === "provenance") { canvas.append(await provenanceView()); }
    else if (state.view === "validation") { canvas.append(await validationView()); }
    else if (state.view === "mapping") { canvas.append(await mappingView()); }
    else if (state.view === "diff") { canvas.append(h("button", { text: t("diff.title"), act: "diff.view" })); }
    const info = h("p", { class: "muted" },
      t("graph.nodes") + ": " + (projection.nodes || []).length + " · " +
      t("graph.edges") + ": " + (projection.edges || []).length +
      " · " + t("extraction.selected") + ": " + state.selection.length +
      (projection.truncated ? " · " + t("graph.truncated") : ""));
    return h("div", { class: "stack" },
      h("div", { class: "row", ui: "ui.wb.tab.views", help: "wb" },
        VIEWS.map(function (name) {
          return h("button", {
            class: state.view === name ? "" : "secondary", text: t(VIEW_KEYS[name]),
            act: "view.switch", data: { value: name },
          });
        })),
      h("div", { class: "row" },
        kindFilter, typeFilter, lensSelect, zoomLevel, layoutSelect, searchWithin, selectBy,
        h("button", { class: "secondary", text: "+", ui: "ui.wb.btn.zoom_in", act: "zoom.in" }),
        h("button", { class: "secondary", text: "−", ui: "ui.wb.btn.zoom_out", act: "zoom.out" }),
        h("button", { class: "secondary", i18n: "act.zoom.fit", ui: "ui.wb.btn.zoom_fit", act: "zoom.fit" })),
      h("div", { class: "row" },
        TOOLS.map(function (name) {
          return h("button", { class: "secondary", text: t("act.selection." + name),
            ui: TOOL_UI[name], act: "selection." + name, help: "wb" });
        })),
      h("div", { class: "row" },
        WB_ACTS.map(function (name) {
          return h("button", { class: "secondary", text: t("act.graph." + name),
            ui: WB_ACT_UI[name], act: "graph." + name, help: "wb" });
        })),
      effects, info, reductionPanel(), canvas);
  }

  function reductionPanel() {
    const payload = state.lastReduction;
    if (!payload) { return null; }
    return h("div", { class: "card", ui: "ui.wb.panel.reduction", help: "wb" },
      h("div", { class: "row" },
        h("strong", { i18n: "reduction.title" }),
        pill(t("reduction.count") + ": " + payload.count),
        pill(t("reduction.ratio") + ": " + Math.round(payload.reduction_ratio * 100) + "%")),
      h("p", { class: "muted", i18n: "reduction.note" }),
      table([t("reduction.category"), t("reduction.element"), t("reduction.reason"),
        t("reduction.risk"), t("reduction.action")],
        payload.items.slice(0, 60).map(function (item) {
          return [item.category, item.label, item.reason_ru, item.risk, item.action_ru];
        })),
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.graph.reduce_apply",
          ui: "ui.wb.btn.reduce_apply", act: "graph.reduce_apply" })));
  }

  U.screens.dashboard = dashboard;
  U.screens.catalog = catalog;
  U.screens.import = importScreen;
  U.screens.workbench = graph;
  U.helpers = { card: card, kpi: kpi, table: table, pill: pill, jsonBlock: jsonBlock };
  U.GraphRenderers = RENDERERS;
  U.registerRenderer = registerRenderer;
  U.activeRenderer = activeRenderer;
})();

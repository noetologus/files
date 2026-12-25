/* UOEE SPA: маршрутизация, оболочка (shell), загрузка настроек и данных. */
(function () {
  "use strict";
  const U = window.UOEE;
  const t = U.t;
  const h = U.h;
  const api = window.API;
  const state = U.state;

  const SCREENS = [
    ["dashboard", "nav.dashboard"],
    ["catalog", "nav.catalog"],
    ["import", "nav.import"],
    ["workbench", "nav.graph"],
    ["passport", "nav.element"],
    ["extraction", "nav.extraction"],
    ["validation", "nav.validation"],
    ["mapping", "nav.matching"],
    ["composition", "nav.composition"],
    ["diff", "nav.diff"],
    ["ai", "nav.ai"],
    ["export", "nav.export"],
    ["timeline", "nav.ops"],
    ["settings", "nav.settings"],
    ["help", "nav.help"],
  ];

  const EMPTY_NEEDS = {
    dashboard: "models", catalog: "models", import: "sources", workbench: "revision",
    passport: "revision", extraction: "revision", validation: "revision",
    mapping: "revision", composition: "revision", diff: "revision",
    ai: "revision", export: "revision", timeline: "operations", settings: "settings",
    help: "help",
  };

  const EMPTY_ALIAS = { workbench: "graph", passport: "element", mapping: "matching", timeline: "ops" };
  const SCREEN_ALIAS = { graph: "workbench", element: "passport", matching: "mapping", ops: "timeline" };

  function screenId(name) {
    return SCREEN_ALIAS[name] || name;
  }

  function isEmptyState(screen) {
    const need = EMPTY_NEEDS[screen];
    if (need === "revision") { return !state.revisionId; }
    if (need === "models") { return !(state.models || []).length; }
    if (need === "sources") { return !(state.sources || []).length; }
    if (need === "operations") { return !(state.operations || []).length; }
    if (need === "settings") { return !state.settings || !Object.keys(state.settings).length; }
    return false;
  }

  function emptyCard(screen) {
    const key = EMPTY_ALIAS[screen] || screen;
    const target = screen === "settings" ? "settings" : (EMPTY_NEEDS[screen] === "revision"
      ? "catalog" : (screen === "timeline" || screen === "import" ? "import" : screen));
    return h("div", { class: "card empty-state", "data-empty": key },
      h("h3", { i18n: "empty." + key + ".title" }),
      h("p", { class: "muted", i18n: "empty." + key + ".hint" }),
      h("button", { class: "secondary", i18n: "nav." + target,
        onclick: function () { U.setScreen(target); } }));
  }

  function renderNav() {
    const list = document.getElementById("nav-list");
    if (!list) { return; }
    list.innerHTML = "";
    SCREENS.forEach(function (entry) {
      const button = h("button", {
        type: "button", text: t(entry[1]),
        onclick: function () { U.setScreen(entry[0]); },
      });
      if (state.screen === entry[0]) { button.setAttribute("aria-current", "page"); }
      list.append(h("li", {}, button));
    });
  }

  function fillSelect(node, items, selected) {
    if (!node) { return; }
    node.innerHTML = "";
    items.forEach(function (item) {
      const option = h("option", { value: item.value, text: item.label });
      if (item.value === selected) { option.selected = true; }
      node.append(option);
    });
  }

  const BADGE_STATUS = {
    valid: "app.ok", warning: "validation.status.warning", invalid: "validation.status.invalid",
    not_run: "validation.status.not_run",
  };

  function paintBadges() {
    const badges = (state.lastValidation || {}).badges || {};
    const map = {
      structural: "badge-structural", logical_open_world: "badge-logical",
      constraint_closed_world: "badge-constraint", data: "badge-data",
    };
    Object.keys(map).forEach(function (mechanism) {
      const node = document.getElementById(map[mechanism]);
      if (!node) { return; }
      const badge = badges[mechanism];
      const status = badge ? badge.status : "not_run";
      node.dataset.status = status;
      node.setAttribute("data-badge-status", status);
      const label = badge ? badge.label : mechanism;
      const detail = badge ? (t(BADGE_STATUS[status]) || status) : t("validation.status.not_run");
      node.setAttribute("aria-label", label + ": " + detail);
      node.title = badge && badge.reason ? label + " — " + detail + " · " + badge.reason
        : label + " — " + detail;
    });
  }

  async function refreshShell() {
    const models = (state.models || []).map(function (model) {
      return { value: model.id, label: model.label || model.id };
    });
    fillSelect(document.getElementById("model-select"), models, state.modelId);
    const revisions = (state.revisions || []).map(function (revision) {
      return { value: revision.id, label: "#" + revision.rev_no + " · " + revision.branch };
    });
    fillSelect(document.getElementById("revision-select"), revisions, state.revisionId);
    paintBadges();
    const badge = document.getElementById("health-badge");
    if (badge) {
      try {
        const payload = await api.health();
        badge.textContent = "v" + payload.version + " · " + payload.adapters + " " +
          t("dashboard.adapters").toLowerCase();
        badge.className = "badge ok";
      } catch (error) {
        badge.textContent = t("app.error");
        badge.className = "badge err";
      }
    }
  }

  async function loadWorkspaces() {
    const select = document.getElementById("workspace-select");
    try {
      const payload = await api.get("/workspaces");
      const items = (payload.workspaces || []).map(function (item) {
        return { value: item.id, label: item.name || item.id };
      });
      fillSelect(select, items, state.workspaceId);
    } catch (error) { U.fail(error); }
  }

  async function loadSettings() {
    try {
      const payload = await api.get("/settings/ui?workspace_id=" + encodeURIComponent(state.workspaceId));
      state.settings = payload.values || {};
      U.applySettings();
    } catch (error) { state.settings = {}; }
  }

  async function loadModels() {
    try {
      const payload = await api.models();
      state.models = payload.models || [];
      if (!state.modelId && state.models.length) { state.modelId = state.models[0].id; }
      await U.refreshRevisions(state.revisionId);
      await refreshShell();
    } catch (error) { U.fail(error); }
  }

  function wireShell() {
    document.querySelectorAll("[data-ui]").forEach(function (node) {
      if (!node.getAttribute("data-testid")) {
        node.setAttribute("data-testid", node.getAttribute("data-ui"));
      }
    });
    const map = {
      "ui.shell.top.btn.import": "import.open",
      "ui.shell.top.btn.save": "snapshot.create",
      "ui.shell.top.btn.undo": "operation.undo",
      "ui.shell.top.btn.redo": "operation.redo",
      "ui.shell.top.btn.ai": "ai.toggle",
      "ui.shell.top.btn.settings": "settings.open",
      "ui.shell.top.btn.preview": "preview.run",
      "ui.shell.top.btn.palette": "palette.open",
      "ui.shell.top.btn.help": "help.context",
      "ui.shell.top.btn.tour": "help.tour",
      "ui.shell.top.badge.structural": "validation.open.structural",
      "ui.shell.top.badge.logical": "validation.open.logical",
      "ui.shell.top.badge.constraint": "validation.open.constraint",
      "ui.shell.top.badge.data": "validation.open.data",
    };
    Object.keys(map).forEach(function (uiId) {
      const node = document.querySelector('[data-ui="' + uiId + '"]');
      if (node) { node.addEventListener("click", function () { U.act(map[uiId]); }); }
    });
    const workspace = document.getElementById("workspace-select");
    if (workspace) {
      workspace.setAttribute("data-ui", "ui.shell.top.sel.workspace");
      workspace.setAttribute("data-testid", "ui.shell.top.sel.workspace");
      workspace.addEventListener("change", function () { U.act("workspace.switch", { node: workspace }); });
    }
    const language = document.getElementById("lang-select");
    if (language) {
      language.setAttribute("data-ui", "ui.shell.top.sel.language");
      language.setAttribute("data-testid", "ui.shell.top.sel.language");
      language.value = window.I18N.state.lang;
      language.addEventListener("change", function () { U.act("locale.switch", { node: language }); });
    }
    const search = document.getElementById("global-search");
    if (search) {
      search.setAttribute("data-ui", "ui.shell.top.inp.search");
      search.setAttribute("data-testid", "ui.shell.top.inp.search");
      search.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { U.act("search.global", { node: search }); }
      });
    }
    const model = document.getElementById("model-select");
    if (model) {
      model.addEventListener("change", function () {
        state.modelId = model.value;
        state.revisionId = null;
        U.refreshRevisions().then(function () { U.render(); });
      });
    }
    const revision = document.getElementById("revision-select");
    if (revision) {
      revision.addEventListener("change", function () {
        state.revisionId = revision.value;
        U.persist();
        U.render();
      });
    }
    const theme = document.getElementById("theme-toggle");
    if (theme) {
      theme.addEventListener("click", function () {
        const next = (state.settings.theme === "light") ? "dark" : "light";
        U.act("settings.theme", { node: { value: next } });
        U.render();
      });
    }
    const helpClose = document.getElementById("help-close");
    if (helpClose) {
      helpClose.addEventListener("click", function () {
        const panel = document.getElementById("help-panel");
        if (panel) { panel.hidden = true; }
      });
    }
    const palette = document.getElementById("palette");
    if (palette) {
      const close = document.getElementById("palette-close");
      if (close) { close.addEventListener("click", function () { palette.close(); }); }
    }
    document.addEventListener("keydown", function (event) {
      if (window.KEYMAP) { window.KEYMAP.handle(event, U.act); }
    });
  }

  const EXTRA = {
    export: async function () {
      if (!U.needRevision()) { return h("p", { class: "muted", i18n: "element.select" }); }
      const formats = await api.exportFormats().catch(function () { return { formats: [] }; });
      const select = h("select", {}, (formats.formats || []).map(function (item) {
        const id = item.id || item.format_id || item;
        return h("option", { value: id, text: id });
      }));
      const output = h("div", { class: "stack" });
      return h("div", { class: "stack" },
        U.trainer("export"),
        h("div", { class: "row" }, select,
          h("button", { text: t("app.download"), onclick: async function () {
            try {
              const payload = await api.exportRevision(state.revisionId, select.value);
              state.lastExport = payload;
              U.downloadJson("uoee-export-" + select.value + ".json", payload);
              output.innerHTML = "";
              output.append(U.helpers.jsonBlock({ format: payload.format_id, sha256: payload.sha256,
                lossless: payload.lossless, bytes: (payload.content || "").length }));
            } catch (error) { U.fail(error); }
          } })),
        output);
    },
  };

  async function render() {
    const view = document.getElementById("view");
    if (!view) { return; }
    const seq = (state.renderSeq || 0) + 1;
    state.renderSeq = seq;
    renderNav();
    view.innerHTML = "";
    view.append(h("p", { class: "muted", i18n: "app.loading" }));
    state.screen = screenId(state.screen);
    const screen = state.screen;
    const empty = isEmptyState(screen);
    const factory = U.screens[screen] || EXTRA[screen] || U.screens.dashboard;
    let body = null;
    try {
      body = empty && EMPTY_NEEDS[screen] === "revision" ? null : await factory();
    } catch (error) { U.fail(error); }
    if (state.renderSeq !== seq) { return; }
    view.innerHTML = "";
    const title = h("h2", { text: t("nav." + state.screen) || state.screen });
    view.append(h("div", { class: "stack" }, title,
      empty ? emptyCard(state.screen) : null,
      body || (empty ? null : h("p", { class: "muted", i18n: "app.empty" }))));
    window.I18N.apply();
    if (U.applyTooltips) { U.applyTooltips(document); }
    if (U.installTooltips) { U.installTooltips(); }
  }

  function fromHash() {
    const hash = String(window.location.hash || "").replace(/^#\/?/, "");
    const name = hash.split("?")[0];
    if (SCREENS.some(function (entry) { return entry[0] === name; }) || EXTRA[name]) { state.screen = name; }
  }

  async function boot() {
    if (U.restoreGraphPreferences) { U.restoreGraphPreferences(); }
    const tourState = U.restoreTour ? U.restoreTour() : "none";
    window.I18N.apply();
    wireShell();
    await loadWorkspaces();
    await loadSettings();
    fromHash();
    await loadModels();
    await refreshShell();
    window.addEventListener("hashchange", function () { fromHash(); render(); });
    await render();
    if (tourState === "resume") {
      if (U.tour && U.tour.goto) { U.tour.goto(state.tour.index); }
      U.toast(t("tour.resumed"));
    } else if (tourState === "offer" && U.tour && U.tour.card) {
      U.tour.card();
    }
  }

  U.render = render;
  U.refreshShell = refreshShell;
  U.paintBadges = paintBadges;
  U.boot = boot;
  document.addEventListener("DOMContentLoaded", function () { boot(); });
})();

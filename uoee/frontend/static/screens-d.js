/* Экран «Библиотека онтологий»: каталог реальных онтологий, загрузка, установка в конструктор (§25). */
(function () {
  "use strict";
  const U = window.UOEE;
  const t = U.t;
  const h = U.h;
  const api = window.API;
  const state = U.state;

  function ensureDefaults() {
    if (!Array.isArray(state.packs)) { state.packs = []; }
    if (!state.packSummary) { state.packSummary = {}; }
    if (typeof state.packFilter !== "string") { state.packFilter = ""; }
  }

  async function load() {
    const payload = await api.get("/ontology-packs");
    state.packs = payload.packs || [];
    state.packSummary = payload.summary || {};
    return payload;
  }

  function packStateKey(pack) {
    if (pack.installed && pack.installed.model_id) { return "library.state.installed"; }
    if (pack.available) { return "library.state.ready"; }
    if (pack.tier === "extended") { return "library.state.remote"; }
    return "library.state.missing";
  }

  function matches(pack, needle) {
    if (!needle) { return true; }
    const haystack = [pack.id, pack.title, pack.domain, pack.licence, (pack.tags || []).join(" ")]
      .join(" ").toLowerCase();
    return haystack.indexOf(needle.toLowerCase()) >= 0;
  }

  function megabytes(value) {
    if (!value) { return t("app.none"); }
    if (value < 1e6) { return Math.round(value / 1e3) + " " + t("library.kb"); }
    return (value / 1e6).toFixed(1) + " " + t("library.mb");
  }

  function row(pack) {
    const installed = pack.installed && pack.installed.model_id;
    const buttons = [];
    if (!installed && (pack.available || pack.tier === "extended")) {
      buttons.push(h("button", {
        class: "secondary", i18n: "library.install", ui: "ui.library.btn.install",
        act: "pack.install", help: "library", data: { pack: pack.id, tier: pack.tier },
      }));
    }
    if (!pack.available && pack.tier === "extended") {
      buttons.push(h("button", {
        class: "secondary", i18n: "library.fetch", ui: "ui.library.btn.fetch",
        act: "pack.fetch", help: "library", data: { pack: pack.id },
      }));
    }
    buttons.push(h("button", {
      class: "secondary", i18n: "library.open", ui: "ui.library.btn.open",
      act: "pack.open", help: "library", data: { model: installed ? installed.model_id : "" },
      disabled: installed ? null : "disabled",
    }));
    return [
      pack.domain || t("app.none"),
      h("div", { class: "stack" },
        h("strong", { text: pack.title }),
        h("span", { class: "muted", text: pack.summary || "" }),
        h("span", { class: "muted", text: (pack.licence || "") + " · " + (pack.homepage || "") })),
      pack.format,
      megabytes(pack.bytes || pack.size_on_disk),
      t(packStateKey(pack)),
      h("div", { class: "row" }, buttons),
    ];
  }

  async function library() {
    ensureDefaults();
    try { await load(); } catch (error) { U.fail(error); }
    const summary = state.packSummary || {};
    const installed = (state.packs || []).filter(function (pack) {
      return pack.installed && pack.installed.model_id;
    });
    const elements = installed.reduce(function (sum, pack) {
      return sum + (pack.installed.elements || 0);
    }, 0);
    const visible = (state.packs || []).filter(function (pack) {
      return matches(pack, state.packFilter);
    });
    const filter = h("input", {
      type: "search", i18n: "library.filter", ui: "ui.library.input.filter",
      act: "pack.filter", help: "library", value: state.packFilter,
    });
    filter.setAttribute("placeholder", t("library.filter"));
    const table = U.table(
      [t("library.domain"), t("library.ontology"), t("library.format"), t("library.size"),
        t("library.state"), t("library.actions")],
      visible.map(row));
    table.setAttribute("data-ui", "ui.library.list.packs");
    table.setAttribute("data-testid", "ui.library.list.packs");
    const panel = h("section", { class: "card", ui: "ui.library.panel.catalog", help: "library" },
      h("header", {},
        h("h2", { i18n: "library.title" }),
        h("div", { class: "row" },
          h("button", { i18n: "library.installall", ui: "ui.library.btn.installall",
            act: "pack.installall", help: "library" }),
          h("button", { class: "secondary", i18n: "library.refresh", ui: "ui.library.btn.refresh",
            act: "pack.refresh", help: "library" }))),
      h("div", { class: "row" }, filter),
      h("p", { class: "muted", ui: "ui.library.status.installed", i18n: "library.status" }),
      h("p", { class: "muted", text: t("library.summary")
        .replace("{packs}", String(summary.packs || 0))
        .replace("{seed}", String(summary.seed || 0))
        .replace("{extended}", String(summary.extended || 0))
        .replace("{elements}", String(elements)) }),
      table);
    return h("div", { class: "stack" }, panel);
  }

  U.screens.library = library;
  U.libraryReload = load;
})();

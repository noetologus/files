/* Ядро SPA UOEE: состояние, DOM-хелперы, диспетчер действий §13, загрузки, палитра. */
(function () {
  "use strict";
  const t = window.I18N.t;
  const api = window.API;

  const state = {
    screen: "dashboard",
    workspaceId: localStorage.getItem("uoee.workspace") || "ws-default",
    modelId: localStorage.getItem("uoee.model") || null,
    revisionId: localStorage.getItem("uoee.revision") || null,
    selectedUid: localStorage.getItem("uoee.uid") || null,
    models: [],
    revisions: [],
    selection: [],
    edges: [],
    clipboard: null,
    catalog: null,
    tour: { active: false, index: 0, done: false },
    errorArticle: null,
    settings: {},
    lastImport: null,
    lastExtraction: null,
    lastValidation: null,
    lastMatching: null,
    lastComposition: null,
    lastDiff: null,
    lastAi: null,
    lastExport: null,
    lastOperation: null,
    lastUndo: null,
    errors: [],
    view: "graph",
    lens: "ontological",
    layout: "layered",
    zoom: "entity",
    zoomFactor: 1,
    renderer: "svg",
    coords: {},
    edgeKind: "",
    namespaceSource: "",
    namespaceTarget: "",
    lastReduction: null,
    lastRecovery: null,
    lastRecoveryPlan: null,
    lastDependencies: null,
    lastNamespacePreview: null,
    lastNamespaceRename: null,
    lastNamespaces: null,
    capabilities: null,
    catalogSection: "models",
    catalogGroup: false,
    catalogSort: false,
    catalogMulti: [],
    importStep: 1,
    importOptions: { keep_originals: true, resolve_deps: true, extract_all: false, premap: false, loss_report: true },
    passportTab: "identity",
    valLab: "syntax",
    diffView: "table",
    diffFilter: "all",
    aiMode: "advisory",
    helpTab: "glossary",
    cmpTab: "snapshot",
    hidden: [],
    pinned: {},
    hints: true,
  };

  function persist() {
    localStorage.setItem("uoee.workspace", state.workspaceId || "ws-default");
    localStorage.setItem("uoee.model", state.modelId || "");
    localStorage.setItem("uoee.revision", state.revisionId || "");
    localStorage.setItem("uoee.uid", state.selectedUid || "");
    localStorage.setItem("uoee.tour", JSON.stringify(state.tour || {}));
    localStorage.setItem("uoee.coords", JSON.stringify(state.coords || {}));
    localStorage.setItem("uoee.renderer", state.renderer || "svg");
  }

  function restoreGraphPreferences() {
    try { state.coords = JSON.parse(localStorage.getItem("uoee.coords") || "{}") || {}; }
    catch (error) { state.coords = {}; }
    state.renderer = localStorage.getItem("uoee.renderer") || "svg";
  }

  function restoreTour() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("uoee.tour") || "null"); } catch (error) { saved = null; }
    const seen = localStorage.getItem("uoee.tour.seen") === "1";
    if (saved && saved.active) {
      state.tour = { active: true, index: Math.max(0, Number(saved.index) || 0), done: false };
      return "resume";
    }
    state.tour = { active: false, index: 0, done: !!(saved && saved.done), offer: !seen };
    return state.tour.offer ? "offer" : "none";
  }


  function tooltipText(elementId) {
    const lang = state.lang === "en" ? "en" : "ru";
    const record = window.HELP_MANIFEST ? window.HELP_MANIFEST[elementId] : null;
    if (record) {
      const parts = [record["title_" + lang] || record.title_ru,
        record["what_" + lang] || record.what_ru];
      if (record.hotkey) { parts.push(record.hotkey); }
      if (record["warning_" + lang]) { parts.push("⚠ " + record["warning_" + lang]); }
      return parts.filter(Boolean).join(" — ");
    }
    const entry = (window.UI_MAP || {})[elementId];
    if (!entry || !entry.act) { return ""; }
    const info = window.ACT_HELP ? window.ACT_HELP[entry.act] : null;
    if (!info) { return ""; }
    const text = info["help_" + lang] || info.help_ru || "";
    return text ? (info[lang] || entry.act) + " — " + text : "";
  }

  const TOOLTIP_DELAY_MS = 400;
  let tooltipTimer = null;
  let tooltipNode = null;

  function tooltipRecord(elementId) {
    const lang = state.lang === "en" ? "en" : "ru";
    const record = window.HELP_MANIFEST ? window.HELP_MANIFEST[elementId] : null;
    if (record) {
      return {
        title: record["title_" + lang] || record.title_ru || "",
        what: record["what_" + lang] || record.what_ru || "",
        hotkey: record.hotkey || "",
        warning: record["warning_" + lang] || record.warning_ru || "",
      };
    }
    const entry = (window.UI_MAP || {})[elementId];
    const info = entry && entry.act && window.ACT_HELP ? window.ACT_HELP[entry.act] : null;
    if (!info) { return null; }
    return { title: info[lang] || entry.act, what: info["help_" + lang] || info.help_ru || "",
      hotkey: "", warning: "" };
  }

  function hideTooltip() {
    if (tooltipTimer) { window.clearTimeout(tooltipTimer); tooltipTimer = null; }
    if (tooltipNode && tooltipNode.parentNode) { tooltipNode.parentNode.removeChild(tooltipNode); }
    tooltipNode = null;
    const hovered = document.querySelector("[data-tip-live]");
    if (hovered) {
      hovered.setAttribute("title", hovered.getAttribute("data-tip-live") || "");
      hovered.removeAttribute("data-tip-live");
    }
  }

  function showTooltip(target) {
    const id = target.getAttribute("data-ui");
    const record = id ? tooltipRecord(id) : null;
    if (!record || !(record.title || record.what)) { return; }
    hideTooltip();
    const box = h("div", { class: "uoee-tip", id: "uoee-tip", role: "tooltip" });
    box.appendChild(h("strong", { text: record.title }));
    if (record.what) { box.appendChild(h("div", { class: "uoee-tip-what", text: record.what })); }
    if (record.hotkey) { box.appendChild(h("div", { class: "uoee-tip-key", text: record.hotkey })); }
    if (record.warning) {
      box.appendChild(h("div", { class: "uoee-tip-warn", text: "⚠ " + record.warning }));
    }
    document.body.appendChild(box);
    const rect = target.getBoundingClientRect();
    const width = box.offsetWidth;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = rect.bottom + 6;
    const top = below + box.offsetHeight > window.innerHeight ? Math.max(8, rect.top - box.offsetHeight - 6) : below;
    box.style.left = left + "px";
    box.style.top = top + "px";
    tooltipNode = box;
  }

  function scheduleTooltip(target, immediate) {
    const native = target.getAttribute("title");
    if (native) {
      target.setAttribute("data-tip-live", native);
      target.setAttribute("title", "");
    }
    if (tooltipTimer) { window.clearTimeout(tooltipTimer); }
    if (immediate) { showTooltip(target); return; }
    tooltipTimer = window.setTimeout(function () { showTooltip(target); }, TOOLTIP_DELAY_MS);
  }

  function installTooltips() {
    if (window.__uoeeTipsInstalled) { return; }
    window.__uoeeTipsInstalled = true;
    document.addEventListener("mouseover", function (event) {
      const target = event.target.closest ? event.target.closest("[data-ui]") : null;
      if (target && !target.contains(event.relatedTarget)) { scheduleTooltip(target, false); }
    });
    document.addEventListener("mouseout", function (event) {
      const target = event.target.closest ? event.target.closest("[data-ui]") : null;
      if (target && !target.contains(event.relatedTarget)) { hideTooltip(); }
    });
    document.addEventListener("focusin", function (event) {
      const target = event.target.closest ? event.target.closest("[data-ui]") : null;
      if (target) { scheduleTooltip(target, true); }
    });
    document.addEventListener("focusout", hideTooltip);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") { hideTooltip(); }
    });
    window.addEventListener("scroll", hideTooltip, true);
  }

  function applyTooltips(root) {
    const scope = root || document;
    Array.prototype.forEach.call(scope.querySelectorAll("[data-ui]"), function (node) {
      if ((node.getAttribute("title") || "").trim()) { return; }
      let text = tooltipText(node.getAttribute("data-ui"));
      if (!text) {
        const label = (node.textContent || "").trim() || node.getAttribute("aria-label") || "";
        text = label ? label + " — " + t("app.help_title") : t("app.help_title");
      }
      node.setAttribute("title", text);
    });
  }

  function applyTooltip(node, options) {
    if (node.getAttribute("title")) { return; }
    const act = options.act;
    const info = act && window.ACT_HELP ? window.ACT_HELP[act] : null;
    if (!info) { return; }
    const lang = state.lang === "en" ? "en" : "ru";
    const text = info["help_" + lang] || info.help_ru || info[lang] || "";
    if (!text) { return; }
    const label = info[lang] || act;
    node.setAttribute("title", label + " — " + text);
  }

  const GUARDED_APPLY = ["extraction.apply", "composition.publish", "mapping.decide"];

  function applyGuards() {
    const contract = window.TRAINER || { operations: [] };
    const map = {};
    (contract.operations || []).forEach(function (entry) {
      if (entry.apply_act && GUARDED_APPLY.indexOf(entry.apply_act) >= 0) {
        map[entry.apply_act] = entry.key;
      }
    });
    return map;
  }

  function trainerRendered(key) {
    return !!document.querySelector('[data-trainer="' + key + '"]');
  }

  function syncApplyGuards() {
    const map = applyGuards();
    document.querySelectorAll("[data-apply-guard]").forEach(function (node) {
      node.disabled = !trainerRendered(node.getAttribute("data-apply-guard"));
    });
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

  function h(tag, attrs) {
    const node = document.createElement(tag);
    const options = attrs || {};
    Object.keys(options).forEach(function (key) {
      const value = options[key];
      if (value === undefined || value === null || value === false) { return; }
      if (key === "class") { node.className = value; }
      else if (key === "text") { node.textContent = value; }
      else if (key === "i18n") { node.textContent = t(value); }
      else if (key === "onclick") { node.addEventListener("click", value); }
      else if (key === "onchange") { node.addEventListener("change", value); }
      else if (key === "oninput") { node.addEventListener("input", value); }
      else if (key === "ondragover") { node.addEventListener("dragover", value); }
      else if (key === "ondrop") { node.addEventListener("drop", value); }
      else if (key === "onkeydown") { node.addEventListener("keydown", value); }
      else if (key === "data") {
        Object.keys(value).forEach(function (name) { node.dataset[name] = value[name]; });
      }
      else if (key === "ui") {
        node.setAttribute("data-ui", value);
        node.setAttribute("data-testid", value);
      }
      else if (key === "help") { node.setAttribute("data-help", value); }
      else if (key === "act") {
        const guardKey = applyGuards()[value];
        if (guardKey && node.tagName === "BUTTON") {
          node.setAttribute("data-apply-guard", guardKey);
          node.disabled = !trainerRendered(guardKey);
          window.setTimeout(syncApplyGuards, 0);
        }
        if (node.tagName === "SELECT") {
          node.addEventListener("change", function (event) { run(value, { node: node, event: event }); });
        } else {
          node.addEventListener("click", function (event) { run(value, { node: node, event: event }); });
        }
      }
      else if (key === "value") { node.value = value; }
      else { node.setAttribute(key, value); }
    });
    applyTooltip(node, options);
    for (let index = 2; index < arguments.length; index += 1) {
      const child = arguments[index];
      if (child === null || child === undefined || child === false) { continue; }
      if (Array.isArray(child)) {
        child.forEach(function (item) { if (item !== null && item !== undefined && item !== false) { node.append(item); } });
      } else if (typeof child === "string" || typeof child === "number") {
        node.append(document.createTextNode(String(child)));
      } else { node.append(child); }
    }
    return node;
  }

  function button(actName, extra) {
    const options = Object.assign({ class: "secondary", text: t("act." + actName), act: actName }, extra || {});
    return h("button", options);
  }

  function toast(message, isError) {
    const node = document.getElementById("toast");
    if (!node) { return; }
    node.textContent = message;
    node.className = "toast show" + (isError ? " err" : "");
    window.setTimeout(function () { node.className = "toast"; }, 3200);
  }

  function fail(error) {
    state.errors.push(error);
    const code = error && error.code ? error.code + ": " : "";
    toast(code + (error && error.message ? error.message : String(error)), true);
    if (!code && window.console && window.console.error) { window.console.error("action:", error); }
  }

  function download(filename, text, mime, bytes) {
    const part = bytes || [text];
    const blob = new Blob(part, { type: mime || "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = h("a", { href: url, download: filename });
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function downloadJson(filename, value) {
    download(filename, JSON.stringify(value, null, 1), "application/json;charset=utf-8");
  }

  function downloadArtifact(payload) {
    if (!payload) { return false; }
    if (payload.content_b64) {
      const binary = window.atob(payload.content_b64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) { bytes[index] = binary.charCodeAt(index); }
      download(payload.filename || "uoee-export.bin", null, payload.media_type, [bytes]);
      return true;
    }
    if (typeof payload.content === "string") {
      download(payload.filename || "uoee-export.txt", payload.content, payload.media_type);
      return true;
    }
    return false;
  }

  function ask(messageKey, defaultValue) {
    const value = window.prompt(t(messageKey), defaultValue === undefined ? "" : String(defaultValue));
    return value === null ? null : value.trim();
  }

  function currentRevision() { return state.revisionId; }

  function rerender() {
    if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
  }

  function needRevision() {
    if (!state.revisionId) { toast(t("element.select"), true); return false; }
    return true;
  }

  function selected() { return state.selection.slice(); }

  const SCREEN_ALIAS = { graph: "workbench", element: "passport", matching: "mapping", ops: "timeline" };

  function setScreen(name) {
    const screen = SCREEN_ALIAS[name] || name;
    state.screen = screen;
    window.location.hash = "#/" + screen;
    if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
  }

  async function refreshRevisions(preferRevision) {
    if (!state.modelId) { return; }
    const payload = await api.model(state.modelId);
    state.revisions = payload.revisions || [];
    if (preferRevision) { state.revisionId = preferRevision; }
    if (!state.revisions.some(function (item) { return item.id === state.revisionId; })) {
      state.revisionId = state.revisions.length ? state.revisions[0].id : null;
    }
    persist();
    if (window.UOEE && window.UOEE.refreshShell) { window.UOEE.refreshShell(); }
  }

  async function applyMutation(payload) {
    state.lastOperation = payload;
    if (payload && payload.revision_id) {
      state.revisionId = payload.revision_id;
      if (payload.uid_map && state.selectedUid && payload.uid_map[state.selectedUid]) {
        state.selectedUid = payload.uid_map[state.selectedUid];
      }
      state.selection = state.selection.map(function (uid) {
        return payload.uid_map && payload.uid_map[uid] ? payload.uid_map[uid] : uid;
      });
    }
    await refreshRevisions(state.revisionId);
    persist();
    if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
    return payload;
  }

  async function ensureModel() {
    if (state.modelId) { return true; }
    const payload = await api.models();
    state.models = payload.models || [];
    if (state.models.length) {
      state.modelId = state.models[0].id;
      await refreshRevisions();
      return true;
    }
    toast(t("app.empty"), true);
    return false;
  }

  async function toggleSelection(uid) {
    if (!uid) { return; }
    const index = state.selection.indexOf(uid);
    if (index >= 0) { state.selection.splice(index, 1); } else { state.selection.push(uid); }
    state.selectedUid = uid;
    persist();
  }

  function currentGraphNodes() { return state.graphNodes || []; }
  function currentGraphEdges() { return state.graphEdges || []; }

  const AI_FUNCTION = {
    "ai.explain": "explain",
    "ai.find_similar": "semantic_search",
    "ai.find_deps": "suggest_hypotheses",
    "ai.suggest_rel": "suggest_hypotheses",
    "ai.improve_def": "normalize",
    "ai.find_dup": "detect_conflicts",
    "ai.check_sem": "detect_conflicts",
    "ai.find_other": "semantic_search",
    "ai.gen_tests": "generate_tests",
    "ai.gen_doc": "summarize",
    "ai.explain_mapping": "explain",
  };

  async function runAi(actName, extra) {
    if (!needRevision()) { return; }
    const functionName = AI_FUNCTION[actName] || "explain";
    const payload = Object.assign({ uid: state.selectedUid }, extra || {});
    try {
      const response = await api.aiRun({ function: functionName, revision_id: state.revisionId, payload: payload });
      state.lastAi = response;
      toast(t("ai.proposal") + ": " + response.function);
      if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
    } catch (error) { fail(error); }
  }

  const ROUTE = {
    "import.open": "import",
    "settings.open": "settings",
    "ai.toggle": "ai",
    "help.context": "settings",
    "help.tour": "settings",
    "catalog.open": "workbench",
    "graph.extract_selection": "extraction",
    "graph.compare_nodes": "diff",
    "validation.open.structural": "validation",
    "validation.open.logical": "validation",
    "validation.open.constraint": "validation",
    "validation.open.data": "validation",
    "import.open_map": "mapping",
    "import.go_select": "workbench",
    "help.external": "settings",
  };

  const LAB_BY_ACT = {
    "validation.open.structural": "structure",
    "validation.open.logical": "logic",
    "validation.open.constraint": "constraint",
    "validation.open.data": "data",
  };

  const NAV_SCREENS = ["dashboard", "catalog", "import", "library", "workbench", "passport", "extraction",
    "validation", "mapping", "composition", "diff", "ai", "export", "timeline", "settings", "help"];

  function focusSearch() {
    const node = document.querySelector('[data-ui$="inp.search"]') || document.getElementById("search");
    if (node) { node.focus(); }
  }

  const actions = {
    "pack.refresh": async function () {
      try {
        if (window.UOEE.libraryReload) { await window.UOEE.libraryReload(); }
        setScreen("library");
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "pack.filter": function (ctx) {
      const node = ctx && ctx.node ? ctx.node : null;
      state.packFilter = node ? node.value : "";
      setScreen("library");
    },
    "pack.install": async function (ctx) {
      const packId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.pack : null;
      if (!packId) { return; }
      try {
        toast(t("library.installing"));
        const payload = await api.post("/ontology-packs/" + encodeURIComponent(packId) + "/install", {});
        await applyMutation(payload);
        if (window.UOEE.libraryReload) { await window.UOEE.libraryReload(); }
        setScreen("library");
        toast(t("library.installed") + ": " + ((payload.counters || {}).elements || ""));
      } catch (error) { fail(error); }
    },
    "pack.fetch": async function (ctx) {
      const packId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.pack : null;
      if (!packId) { return; }
      try {
        toast(t("library.fetching"));
        const payload = await api.post("/ontology-packs/" + encodeURIComponent(packId) + "/fetch", {});
        if (window.UOEE.libraryReload) { await window.UOEE.libraryReload(); }
        setScreen("library");
        toast(t("library.fetched") + ": " + (payload.bytes || 0));
      } catch (error) { fail(error); }
    },
    "pack.installall": async function () {
      try {
        toast(t("library.installing"));
        const payload = await api.post("/ontology-packs/install?tier=seed", {});
        await applyMutation({});
        if (window.UOEE.libraryReload) { await window.UOEE.libraryReload(); }
        setScreen("library");
        toast(t("library.installed") + ": " + (payload.installed || 0) + "/" + (payload.requested || 0));
      } catch (error) { fail(error); }
    },
    "pack.open": function (ctx) {
      actions["catalog.open"](ctx);
    },
    "import.open": function () { setScreen("import"); },
    "snapshot.create": async function () {
      if (!needRevision()) { return; }
      const label = ask("settings.title", t("act.snapshot.create"));
      if (label === null) { return; }
      try {
        const payload = await api.post("/revisions/" + state.revisionId + "/snapshot", { label: label });
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "operation.undo": async function () {
      try {
        const payload = await api.operations();
        const list = (payload.operations || []).filter(function (item) {
          return ["COMMITTED", "VERIFIED", "APPLIED"].indexOf(item.state) >= 0;
        });
        if (!list.length) { toast(t("app.empty"), true); return; }
        const target = list[0];
        const result = await api.undo(target.id);
        state.lastUndo = { operation: target.id, revision: state.revisionId, model: state.modelId };
        await refreshRevisions();
        toast(t("app.ok") + ": " + result.state);
        if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
      } catch (error) { fail(error); }
    },
    "operation.redo": async function () {
      if (!state.lastUndo) { toast(t("app.empty"), true); return; }
      try {
        const payload = await api.post("/operations/" + state.lastUndo.operation + "/redo?revision_id=" + state.lastUndo.revision, {});
        await applyMutation(payload);
        state.lastUndo = null;
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "ai.toggle": function () { setScreen("ai"); },
    "settings.open": function () { setScreen("settings"); },
    "palette.open": function () { openPalette(); },
    "help.context": function () { openHelp(state.screen); },
    "help.tour": function () { startTour(); },
    "help.tour_demo": function () { return startTourDemo(); },
    "help.tour_later": function () {
      localStorage.setItem("uoee.tour.seen", "1");
      state.tour.offer = false;
      persist();
      tourCard();
    },
    "help.tour_next": function () {
      if (!state.tour.active) { startTour(); return; }
      if (state.tour.index + 1 >= TOUR_STEPS.length) { endTour(true); return; }
      tourGoto(state.tour.index + 1);
    },
    "help.tour_prev": function () {
      if (!state.tour.active) { return; }
      tourGoto(state.tour.index - 1);
    },
    "help.tour_skip": function () { endTour(false); },
    "workspace.switch": async function (ctx) {
      const value = ctx && ctx.node && ctx.node.value ? ctx.node.value : null;
      if (!value) { return; }
      state.workspaceId = value;
      persist();
      const settings = await api.get("/settings/ui?workspace_id=" + encodeURIComponent(value)).catch(function () { return { values: {} }; });
      state.settings = settings.values || {};
      applySettings();
      toast(t("app.ok"));
    },
    "locale.switch": function (ctx) {
      const value = ctx && ctx.node ? ctx.node.value : null;
      window.I18N.setLang(value || (window.I18N.state.lang === "ru" ? "en" : "ru"));
      if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
    },
    "search.global": async function (ctx) {
      const query = ctx && ctx.node ? String(ctx.node.value || "").trim() : "";
      if (!query) { return; }
      if (!needRevision()) { return; }
      try {
        const payload = await api.search(state.revisionId, query);
        const items = payload.elements || [];
        if (!items.length) { toast(t("app.empty"), true); return; }
        state.selectedUid = items[0].uid;
        persist();
        setScreen("passport");
      } catch (error) { fail(error); }
    },
    "validation.open.structural": function () { state.valLab = "structure"; setScreen("validation"); },
    "validation.open.logical": function () { state.valLab = "logic"; setScreen("validation"); },
    "validation.open.constraint": function () { state.valLab = "constraint"; setScreen("validation"); },
    "validation.open.data": function () { state.valLab = "data"; setScreen("validation"); },
    "catalog.new_ws": async function () {
      const name = ask("act.catalog.new_ws", "");
      if (!name) { return; }
      try {
        const payload = await api.post("/workspaces", { name: name });
        state.workspaceId = payload.id;
        persist();
        toast(t("app.ok"));
        setScreen("catalog");
      } catch (error) { fail(error); }
    },
    "catalog.refresh": function () { setScreen("catalog"); },
    "catalog.group": function () { state.catalogGroup = !state.catalogGroup; setScreen("catalog"); },
    "catalog.sort": function () { state.catalogSort = !state.catalogSort; setScreen("catalog"); },
    "catalog.multi_select": function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      if (!uid) { toast(t("act.catalog.multi_select")); return; }
      const index = state.catalogMulti.indexOf(uid);
      if (index >= 0) { state.catalogMulti.splice(index, 1); } else { state.catalogMulti.push(uid); }
      toast(t("app.count") + ": " + state.catalogMulti.length);
      setScreen("catalog");
    },
    "catalog.collapse_all": function () {
      document.querySelectorAll("#view details[open]").forEach(function (node) { node.open = false; });
    },
    "catalog.search": function () { setScreen("catalog"); },
    "catalog.filter": function () { setScreen("catalog"); },
    "catalog.section": function (ctx) {
      const value = ctx && ctx.node ? ctx.node.value : "models";
      state.catalogSection = value;
      setScreen("catalog");
    },
    "catalog.open": function (ctx) {
      const modelId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.model : null;
      if (!modelId) { return; }
      state.modelId = modelId;
      refreshRevisions().then(function () { setScreen("workbench"); });
    },
    "catalog.ctx": async function (ctx) {
      const modelId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.model : null;
      if (!modelId) { return; }
      const choice = ask("act.catalog.ctx", "open|compare|rename|delete|export|duplicate|validate|diff|favorite|add_to_module");
      if (!choice) { return; }
      try {
        if (choice === "open") { state.modelId = modelId; await refreshRevisions(); setScreen("workbench"); return; }
        if (choice === "compare" || choice === "diff") { setScreen("diff"); return; }
        if (choice === "validate") { setScreen("validation"); return; }
        if (choice === "export") { setScreen("export"); return; }
        if (choice === "rename") {
          const label = ask("catalog.models", modelId);
          if (label) { toast(t("app.ok")); }
          return;
        }
        const operation = await api.operationRun(choice === "delete" ? "remove" : "replace", {
          revision_id: state.revisionId, uids: state.catalogMulti.slice(),
        });
        state.lastOperation = operation;
        toast(t("app.ok"));
        if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
      } catch (error) { fail(error); }
    },
    "import.add": function (ctx) {
      if (ctx && ctx.event && ctx.event.dataTransfer && ctx.event.dataTransfer.files.length) {
        const input = document.getElementById("import-file");
        if (input) { input.files = ctx.event.dataTransfer.files; toast(t("app.ok")); }
      }
    },
    "import.add_files": function () { const input = document.getElementById("import-file"); if (input) { input.click(); } },
    "import.add_folder": function () { const input = document.getElementById("import-file"); if (input) { input.setAttribute("webkitdirectory", ""); input.click(); } },
    "import.add_url": async function () {
      const url = ask("act.import.add_url", "https://");
      if (!url) { return; }
      toast(t("import.hint"));
    },
    "import.add_git": function () { toast(t("import.hint")); },
    "import.add_sparql": async function () {
      if (!needRevision()) { return; }
      const body = ask("act.import.add_sparql", "SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 50");
      if (!body) { return; }
      try {
        const payload = await api.post("/query/run", { revision_id: state.revisionId, body: body });
        state.lastImport = payload;
        toast(t("app.count") + ": " + ((payload.rows || []).length));
        setScreen("import");
      } catch (error) { fail(error); }
    },
    "import.next": function () { state.importStep = Math.min(6, state.importStep + 1); setScreen("import"); },
    "import.back": function () { state.importStep = Math.max(1, state.importStep - 1); setScreen("import"); },
    "import.cancel": function () {
      state.lastImport = null;
      state.importStep = 1;
      setScreen("import");
    },
    "import.start": async function () {
      const input = document.getElementById("import-file");
      const file = input && input.files && input.files[0];
      if (!file) { toast(t("import.choose"), true); return; }
      const profile = document.getElementById("import-profile");
      try {
        const payload = await api.upload(file, profile && profile.value ? profile.value : null);
        state.lastImport = payload;
        state.importStep = 6;
        if (payload.model_id) {
          state.modelId = payload.model_id;
          state.revisionId = payload.revision_id;
          await refreshRevisions(payload.revision_id);
        }
        toast(t("import.success"));
        setScreen("import");
      } catch (error) { fail(error); }
    },
    "import.show_errors": function () {
      if (!state.lastImport) { toast(t("app.empty"), true); return; }
      downloadJson("uoee-import-loss.json", state.lastImport.loss_report || {});
    },
    "import.show_unknown": function () {
      if (!state.lastImport) { toast(t("app.empty"), true); return; }
      downloadJson("uoee-import-unknown.json", {
        dangling: state.lastImport.dangling || [], duplicates: state.lastImport.duplicates || [],
      });
    },
    "import.open_map": function () { setScreen("mapping"); },
    "import.compare": function () { setScreen("diff"); },
    "import.go_select": function () { setScreen("workbench"); },
    "import.step": function (ctx) {
      state.importStep = Number(ctx && ctx.node ? ctx.node.value : 1) || 1;
      setScreen("import");
    },
    "import.profile": function () { toast(t("app.ok")); },
    "import.format": function () { toast(t("app.ok")); },
    "import.kind": function () { toast(t("app.ok")); },
    "import.options": function (ctx) {
      const key = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.option : null;
      if (!key) { return; }
      state.importOptions[key] = !state.importOptions[key];
      toast(t("act.import.options") + ": " + (state.importOptions[key] ? t("app.ok") : t("app.none")));
    },
    "import.inspect": function () { setScreen("import"); },
    "import.diagnostics": function () { setScreen("import"); },
    "view.switch": function (ctx) {
      state.view = ctx && ctx.node ? ctx.node.value : "graph";
      setScreen("workbench");
    },
    "selection.single": function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      state.selection = uid ? [uid] : [];
      if (uid) { state.selectedUid = uid; }
      persist();
      setScreen("workbench");
    },
    "selection.multi": function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      toggleSelection(uid).then(function () { setScreen("workbench"); });
    },
    "selection.rect": function () { toast(t("act.selection.rect") + ": " + t("graph.click_hint")); },
    "selection.lasso": function () { toast(t("act.selection.lasso") + ": " + t("graph.click_hint")); },
    "selection.expand": function () { expandSelection(1); },
    "selection.collapse": function () {
      const edges = currentGraphEdges();
      const neighbours = {};
      edges.forEach(function (edge) {
        if (state.selection.indexOf(edge.source) >= 0 && state.selection.indexOf(edge.target) >= 0) {
          neighbours[edge.source] = true;
          neighbours[edge.target] = true;
        }
      });
      state.selection = state.selection.filter(function (uid) { return !neighbours[uid]; });
      setScreen("workbench");
    },
    "selection.focus": function () {
      state.hidden = currentGraphNodes().map(function (node) { return node.id; })
        .filter(function (uid) { return state.selection.indexOf(uid) < 0; });
      setScreen("workbench");
    },
    "selection.hide_unselected": function () {
      state.hidden = currentGraphNodes().map(function (node) { return node.id; })
        .filter(function (uid) { return state.selection.indexOf(uid) < 0; });
      setScreen("workbench");
    },
    "selection.keep": function () { setScreen("workbench"); },
    "selection.invert": function () {
      const all = currentGraphNodes().map(function (node) { return node.id; });
      state.selection = all.filter(function (uid) { return state.selection.indexOf(uid) < 0; });
      setScreen("workbench");
    },
    "selection.neighbors": function () { expandSelection(1); },
    "selection.parent": function () { expandSelection(1, ["hierarchy", "inheritance"]); },
    "selection.children": function () { expandSelection(1, ["hierarchy", "inheritance"], true); },
    "selection.deps": function () { expandSelection(1, ["dependency", "external_ref"]); },
    "selection.component": function () {
      const edges = currentGraphEdges();
      const seen = {};
      const queue = state.selection.slice();
      while (queue.length) {
        const uid = queue.pop();
        if (seen[uid]) { continue; }
        seen[uid] = true;
        edges.forEach(function (edge) {
          if (edge.source === uid && !seen[edge.target]) { queue.push(edge.target); }
          if (edge.target === uid && !seen[edge.source]) { queue.push(edge.source); }
        });
      }
      state.selection = Object.keys(seen);
      setScreen("workbench");
    },
    "selection.by": async function (ctx) {
      const mode = ctx && ctx.node ? ctx.node.value : "by_type";
      const nodes = currentGraphNodes();
      if (mode === "by_type" || mode === "by_namespace") {
        const key = mode === "by_type" ? "type" : "namespace";
        const value = ask("act.selection.by", nodes.length ? String(nodes[0][key] || "") : "");
        if (!value) { return; }
        state.selection = nodes.filter(function (node) { return String(node[key] || "") === value; })
          .map(function (node) { return node.id; });
      } else if (mode === "path") {
        state.selection = nodes.slice(0, 2).map(function (node) { return node.id; });
      } else {
        const type = ask("act.selection.by", "Class");
        state.selection = nodes.filter(function (node) { return node.type === type; })
          .map(function (node) { return node.id; });
      }
      toast(t("app.count") + ": " + state.selection.length);
      setScreen("workbench");
    },
    "graph.copy_subgraph": function () {
      const nodes = currentGraphNodes().filter(function (node) { return state.selection.indexOf(node.id) >= 0; });
      const edges = currentGraphEdges().filter(function (edge) {
        return state.selection.indexOf(edge.source) >= 0 && state.selection.indexOf(edge.target) >= 0;
      });
      state.clipboard = { nodes: nodes, edges: edges };
      toast(t("app.copied") + ": " + nodes.length);
    },
    "graph.paste_subgraph": function () {
      if (!state.clipboard || !state.clipboard.nodes.length) { toast(t("app.empty"), true); return; }
      toast(t("act.graph.paste_subgraph") + ": " + state.clipboard.nodes.length);
    },
    "graph.create_rel": async function () {
      if (!needRevision()) { return; }
      if (state.selection.length < 2) { toast(t("act.graph.create_rel"), true); return; }
      const predicate = ask("extraction.predicate", "ex:related");
      if (!predicate) { return; }
      try {
        const payload = await api.post("/revisions/" + state.revisionId + "/relations", {
          src: state.selection[0], dst: state.selection[1], predicate: predicate,
        });
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "graph.edit_rel": async function (ctx) {
      if (!needRevision()) { return; }
      const edgeId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.edge : null;
      if (!edgeId) { toast(t("element.select"), true); return; }
      const predicate = ask("extraction.predicate", "ex:related");
      if (!predicate) { return; }
      try {
        const payload = await api.patch("/revisions/" + state.revisionId + "/relations/" + edgeId,
          { predicate: predicate });
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "graph.delete_rel": async function (ctx) {
      if (!needRevision()) { return; }
      const edgeId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.edge : null;
      if (!edgeId) { toast(t("element.select"), true); return; }
      try {
        const payload = await api.del("/revisions/" + state.revisionId + "/relations/" + edgeId);
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "graph.bulk_edit": async function () {
      if (!needRevision()) { return; }
      if (!state.selection.length) { toast(t("element.select"), true); return; }
      const label = ask("element.identity", "");
      if (!label) { return; }
      try {
        const payload = await api.post("/revisions/" + state.revisionId + "/bulk",
          { uids: state.selection, fields: { preferred_label: label } });
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "graph.bulk_tag": async function () {
      if (!needRevision()) { return; }
      if (!state.selection.length) { toast(t("element.select"), true); return; }
      const tag = ask("act.graph.bulk_tag", "review");
      if (!tag) { return; }
      try {
        const payload = await api.post("/revisions/" + state.revisionId + "/bulk",
          { uids: state.selection, tag: tag });
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "graph.compare_nodes": function () {
      if (state.selection.length < 2) { toast(t("act.graph.compare_nodes"), true); return; }
      const nodes = currentGraphNodes().filter(function (node) { return state.selection.indexOf(node.id) >= 0; });
      downloadJson("uoee-compare-nodes.json", nodes.slice(0, 2));
      setScreen("diff");
    },
    "graph.pin": function () {
      state.selection.forEach(function (uid) { state.pinned[uid] = true; });
      toast(t("act.graph.pin") + ": " + state.selection.length);
    },
    "graph.auto_layout": function () {
      state.layout = state.layout === "layered" ? "radial" : "layered";
      setScreen("workbench");
    },
    "graph.reset_layout": function () { state.layout = "layered"; state.pinned = {}; setScreen("workbench"); },
    "graph.save_view": function () {
      const view = { screen: state.screen, view: state.view, lens: state.lens, layout: state.layout,
        zoom: state.zoom, selection: state.selection };
      localStorage.setItem("uoee.view." + state.workspaceId, JSON.stringify(view));
      toast(t("app.ok"));
    },
    "graph.extract_selection": function () { setScreen("extraction"); },
    "graph.reduce": async function () {
      if (!needRevision()) { return; }
      try {
        state.lastReduction = await api.reduction(state.revisionId, 200);
        toast(t("reduction.count") + ": " + state.lastReduction.count);
        setScreen("workbench");
      } catch (error) { fail(error); }
    },
    "graph.reduce_apply": async function () {
      if (!needRevision()) { return; }
      const uids = (state.lastReduction && state.lastReduction.removable_uids) || [];
      if (!uids.length) { toast(t("reduction.empty"), true); return; }
      try {
        const payload = await api.operationRun("remove",
          { revision_id: state.revisionId, uids: uids.slice(0, 500) });
        state.lastOperation = payload;
        state.lastReduction = null;
        toast(t("app.ok"));
        if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
      } catch (error) { fail(error); }
    },
    "namespace.rename": async function (ctx) {
      if (!needRevision()) { return; }
      const source = state.namespaceSource;
      const target = state.namespaceTarget;
      if (!source || !target) { toast(t("ns.need_target"), true); return; }
      try {
        const preview = await api.namespacePreview(state.revisionId, source, target);
        state.lastNamespacePreview = preview;
        if (preview.collisions.length) { toast(t("ns.collisions") + ": " + preview.collision_count, true); return; }
        const applied = await api.namespaceRename(state.revisionId, source, target, "main");
        state.lastNamespaceRename = applied;
        toast(t("ns.renamed") + ": " + applied.renamed);
        setScreen("catalog");
      } catch (error) { fail(error); }
    },
    "namespace.target": function (ctx) {
      state.namespaceTarget = ctx && ctx.node ? ctx.node.value : "";
    },
    "namespace.select": function (ctx) {
      state.namespaceSource = ctx && ctx.node ? ctx.node.value : "";
      setScreen("catalog");
    },
    "capabilities.refresh": async function () {
      state.capabilities = null;
      try {
        state.capabilities = await api.get("/capabilities");
        toast(t("capabilities.title") + ": " + state.capabilities.count);
        setScreen("settings");
      } catch (error) { fail(error); }
    },
    "recovery.scan": async function () {
      try {
        state.lastRecovery = await api.recovery();
        toast(t("recovery.found") + ": " + state.lastRecovery.count);
        setScreen("dashboard");
      } catch (error) { fail(error); }
    },
    "recovery.resume": async function (ctx) {
      const workspaceId = (ctx && ctx.node && ctx.node.dataset && ctx.node.dataset.value)
        || (state.lastRecovery && state.lastRecovery.workspaces.length
          ? state.lastRecovery.workspaces[0].workspace_id : null);
      if (!workspaceId) { toast(t("recovery.none"), true); return; }
      try {
        state.lastRecoveryPlan = await api.recoveryPlan(workspaceId);
        const head = state.lastRecoveryPlan.head_revision_id;
        if (head) {
          state.revisionId = head;
          state.modelId = state.lastRecoveryPlan.model_id || state.modelId;
          persist();
          toast(t("recovery.resumed"));
          setScreen("workbench");
          return;
        }
        toast(t("recovery.no_head"), true);
        setScreen("dashboard");
      } catch (error) { fail(error); }
    },
    "graph.delete_selection": async function () {
      if (!needRevision()) { return; }
      if (!state.selection.length) { toast(t("element.select"), true); return; }
      try {
        const payload = await api.operationRun("remove", { revision_id: state.revisionId, uids: state.selection });
        state.lastOperation = payload;
        toast(t("app.ok"));
        if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
      } catch (error) { fail(error); }
    },
    "zoom.in": function () { state.zoomFactor = Math.min(3, state.zoomFactor + 0.2); setScreen("workbench"); },
    "zoom.out": function () { state.zoomFactor = Math.max(0.4, state.zoomFactor - 0.2); setScreen("workbench"); },
    "zoom.fit": function () { state.zoomFactor = 1; setScreen("workbench"); },
    "zoom.level": function (ctx) { state.zoom = ctx && ctx.node ? ctx.node.value : "entity"; setScreen("workbench"); },
    "filter.kind": function (ctx) {
      state.edgeKind = ctx && ctx.node ? ctx.node.value : "";
      setScreen("workbench");
    },
    "lens.switch": function (ctx) { state.lens = ctx && ctx.node ? ctx.node.value : "ontological"; setScreen("workbench"); },
    "layout.switch": function (ctx) { state.layout = ctx && ctx.node ? ctx.node.value : "layered"; setScreen("workbench"); },
    "minimap.navigate": function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      if (!uid) { return; }
      state.selectedUid = uid;
      persist();
      setScreen("passport");
    },
    "effects.off": function () {
      state.effectsOff = !state.effectsOff;
      document.documentElement.classList.toggle("no-effects", !!state.effectsOff);
      toast(t("act.effects.off") + ": " + (state.effectsOff ? t("app.ok") : t("app.none")));
    },
    "filter.chip": function (ctx) {
      const value = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.value : null;
      state.filterType = value || null;
      setScreen("workbench");
    },
    "search.within": function (ctx) {
      state.withinQuery = ctx && ctx.node ? String(ctx.node.value || "") : "";
      setScreen("workbench");
    },
    "passport.tab": function (ctx) { state.passportTab = ctx && ctx.node ? ctx.node.value : "identity"; setScreen("passport"); },
    "ai.explain": function () { runAi("ai.explain"); },
    "ai.function": function (ctx) {
      state.aiFunction = ctx && ctx.node ? String(ctx.node.value || "") : "";
    },
    "ai.run": async function () {
      if (!needRevision()) { return; }
      const name = state.aiFunction || "summarize";
      const payload = { uid: state.selectedUid || "" };
      if (name === "semantic_search") { payload.query = state.aiQuery || state.selectedUid || ""; }
      try {
        const response = await api.aiRun({ function: name, revision_id: state.revisionId, payload: payload });
        state.lastAi = response;
        toast(t("ai.proposal") + ": " + response.function);
        rerender();
      } catch (error) { fail(error); }
    },
    "ai.find_similar": function () { runAi("ai.find_similar", { query: state.selectedLabel || "" }); },
    "ai.find_deps": function () { runAi("ai.find_deps"); },
    "ai.suggest_rel": function () { runAi("ai.suggest_rel"); },
    "ai.improve_def": function () { runAi("ai.improve_def"); },
    "ai.find_dup": function () { runAi("ai.find_dup"); },
    "ai.check_sem": function () { runAi("ai.check_sem"); },
    "ai.find_other": function () { runAi("ai.find_other", { query: state.selectedLabel || "" }); },
    "ai.gen_tests": function () { runAi("ai.gen_tests"); },
    "ai.gen_doc": function () { runAi("ai.gen_doc"); },
    "passport.edit": function () { state.passportEdit = true; setScreen("passport"); },
    "passport.save": async function () {
      if (!needRevision() || !state.selectedUid) { return; }
      const label = document.getElementById("pp-label");
      const definition = document.getElementById("pp-definition");
      const fields = {};
      if (label && label.value) { fields.preferred_label = label.value; }
      if (definition && definition.value) { fields.definition = definition.value; }
      if (!Object.keys(fields).length) { toast(t("app.empty"), true); return; }
      try {
        const payload = await api.patch("/revisions/" + state.revisionId + "/elements/" + state.selectedUid, fields);
        state.passportEdit = false;
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "passport.cancel": function () { state.passportEdit = false; setScreen("passport"); },
    "provenance.source_file": function () {
      downloadJson("uoee-provenance.json", state.lastProvenance || {});
    },
    "provenance.native_locator": function () {
      const locator = state.lastProvenance && state.lastProvenance.native_locator;
      if (locator) { window.prompt(t("act.provenance.native_locator"), locator); }
    },
    "provenance.operation": function () { setScreen("timeline"); },
    "extraction.panel": function () { setScreen("extraction"); },
    "extraction.preset": function (ctx) {
      const preset = ctx && ctx.node ? ctx.node.value : null;
      state.extractionPreset = preset;
      toast(t("act.extraction.preset") + ": " + preset);
    },
    "extraction.guarantee": function (ctx) { state.extractionGuarantee = ctx && ctx.node ? ctx.node.value : "G2"; },
    "extraction.boundary": function (ctx) { state.extractionBoundary = ctx && ctx.node ? ctx.node.value : "reference"; },
    "extraction.ops": function (ctx) {
      const op = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.op : null;
      if (!op) { return; }
      state.extractionOps = state.extractionOps || [];
      const index = state.extractionOps.indexOf(op);
      if (index >= 0) { state.extractionOps.splice(index, 1); } else { state.extractionOps.push(op); }
    },
    "extraction.depth": function (ctx) { state.extractionDepth = Number(ctx && ctx.node ? ctx.node.value : 1) || 1; },
    "extraction.seed": function (ctx) {
      const node = ctx && ctx.node;
      if (node) { state.extractionSeed = node.value; }
    },
    "extraction.preview": function () { window.UOEE.extractionPreview && window.UOEE.extractionPreview(); },
    "extraction.apply": function () { window.UOEE.extractionApply && window.UOEE.extractionApply(); },
    "extraction.cancel": function () { state.lastExtraction = null; setScreen("extraction"); },
    "extraction.export_module": async function () {
      const artifactId = state.lastExtraction && state.lastExtraction.artifact_id;
      if (!artifactId) { toast(t("app.empty"), true); return; }
      try {
        const payload = await api.get("/artifacts/" + artifactId + "/export");
        downloadJson("uoee-module-" + artifactId + ".json", payload);
      } catch (error) { fail(error); }
    },
    "extraction.impact_report": function () {
      downloadJson("uoee-extraction-impact.json", {
        impact: (state.lastExtraction || {}).impact || {},
        loss_report: (state.lastExtraction || {}).loss_report || {},
        rules: (state.lastExtraction || {}).extraction_rules || {},
      });
    },
    "cluster.op": async function (ctx) {
      if (!needRevision()) { return; }
      const op = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.op : null;
      if (!op) { return; }
      try {
        const payload = await api.post("/extraction/cluster", {
          revision_id: state.revisionId, op: op, uids: state.selection,
        });
        state.lastCluster = payload;
        toast(t("app.ok") + ": " + op);
        if (payload.revision_id && op !== "hide") { await applyMutation(payload); }
        else if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
      } catch (error) { fail(error); }
    },
    "mapping.left": function () { state.mappingSide = "left"; setScreen("mapping"); },
    "mapping.right": function () { state.mappingSide = "right"; setScreen("mapping"); },
    "mapping.cascade": async function () {
      if (!needRevision()) { return; }
      try {
        const payload = await api.matchingRun({ source_revision_id: state.revisionId,
          target_revision_id: state.matchTarget || state.revisionId, threshold: 0.5 });
        state.lastMatching = payload;
        toast(t("app.ok"));
        setScreen("mapping");
      } catch (error) { fail(error); }
    },
    "ai.explain_mapping": async function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      await runAi("ai.explain_mapping", uid ? { uid: uid } : {});
    },
    "mapping.decide": async function (ctx) {
      const mappingId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.mapping : null;
      const decision = ctx && ctx.node ? ctx.node.value : null;
      if (!mappingId || !decision) { toast(t("app.empty"), true); return; }
      try {
        await api.post("/mappings/" + mappingId + "/decision", { decision: decision });
        toast(t("app.ok"));
        setScreen("mapping");
      } catch (error) { fail(error); }
    },
    "mapping.select": function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      if (uid) { state.selectedUid = uid; persist(); }
      setScreen("mapping");
    },
    "mapping.filter_type": function (ctx) { state.mappingType = ctx && ctx.node ? ctx.node.value : null; setScreen("mapping"); },
    "mapping.filter_conf": function (ctx) { state.mappingConf = ctx && ctx.node ? ctx.node.value : "all"; setScreen("mapping"); },
    "mapping.connect": function () {
      toast(t("act.mapping.connect") + ": " + state.selection.length);
    },
    "composition.mode": function (ctx) { state.compositionMode = ctx && ctx.node ? ctx.node.value : "union"; setScreen("composition"); },
    "composition.create_branch": async function () {
      if (!needRevision()) { return; }
      const branch = ask("act.composition.create_branch", "compose");
      if (!branch) { return; }
      try {
        const payload = await api.post("/revisions/" + state.revisionId + "/branch", { branch: branch });
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "composition.apply_mappings": function () {
      toast(t("app.ok") + ": " + ((state.lastMatching && state.lastMatching.scores)
        ? JSON.stringify(state.lastMatching.scores) : t("app.none")));
    },
    "composition.validate": async function () {
      if (!needRevision()) { return; }
      try {
        const payload = await api.validationRun({ revision_id: state.revisionId, level: "all" });
        state.lastValidation = payload;
        if (window.UOEE && window.UOEE.paintBadges) { window.UOEE.paintBadges(); }
        toast(t("app.ok"));
        setScreen("validation");
      } catch (error) { fail(error); }
    },
    "composition.diff": function () { setScreen("diff"); },
    "composition.publish": function () { toast(t("act.composition.publish")); setScreen("composition"); },
    "composition.discard": function () { state.lastComposition = null; setScreen("composition"); },
    "composition.score": function () {
      downloadJson("uoee-composition-scores.json", (state.lastComposition || {}).scores || {});
    },
    "composition.artifact": function (ctx) { state.cmpTab = ctx && ctx.node ? ctx.node.value : "snapshot"; setScreen("composition"); },
    "validation.run_all": async function () {
      if (!needRevision()) { return; }
      toast(t("validation.running"));
      try {
        const payload = await api.validationRun({ revision_id: state.revisionId, level: "all" });
        state.lastValidation = payload;
        toast(t("app.ok"));
        setScreen("validation");
      } catch (error) { fail(error); }
    },
    "validation.run_level": async function () {
      if (!needRevision()) { return; }
      const level = state.valLevel || "L3";
      try {
        const payload = await api.validationRun({ revision_id: state.revisionId, level: level });
        state.lastValidation = payload;
        if (window.UOEE && window.UOEE.paintBadges) { window.UOEE.paintBadges(); }
        toast(t("app.ok"));
        setScreen("validation");
      } catch (error) { fail(error); }
    },
    "validation.export_report": function () {
      if (!needRevision()) { return; }
      window.open("/api/v1/validation/" + state.revisionId + "/report?level=" + encodeURIComponent(state.valLevel || "L11"), "_blank");
    },
    "validation.goto_element": function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      if (!uid) { return; }
      state.selectedUid = uid;
      persist();
      setScreen("passport");
    },
    "validation.explain_error": async function (ctx) {
      const code = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.code : null;
      if (!code) { toast(t("app.empty"), true); return; }
      try {
        state.errorArticle = await api.get("/help/errors?code=" + encodeURIComponent(code));
        setScreen("validation");
      } catch (error) { fail(error); }
    },
    "preview.run": function () {
      const node = document.querySelector('[data-ui$=".preview"]');
      if (node) { node.click(); return; }
      toast(t("app.empty"), true);
    },
    "validation.explain_close": function () {
      state.errorArticle = null;
      setScreen("validation");
    },
    "validation.gen_tests": async function () {
      await runAi("ai.gen_tests", { findings: ((state.lastValidation || {}).findings || []).slice(0, 20) });
    },
    "validation.counterexample": async function () {
      await runAi("ai.check_sem", { mode: "counterexample" });
    },
    "validation.mutation": function () {
      downloadJson("uoee-mutation.json", {
        findings: ((state.lastValidation || {}).findings || []).length,
        levels: (state.lastValidation || {}).by_level || {},
      });
    },
    "validation.lab": function (ctx) { state.valLab = ctx && ctx.node ? ctx.node.value : "syntax"; setScreen("validation"); },
    "validation.select": function (ctx) {
      const uid = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.uid : null;
      state.selectedFinding = uid;
      setScreen("validation");
    },
    "validation.profile": async function () {
      if (!state.revisionId) { toast(t("element.select"), true); return; }
      try {
        state.ontologyProfile = await api.get("/revisions/" + state.revisionId + "/profile");
        state.profileRevision = state.revisionId;
        rerender();
        toast(t("profile.title") + ": " + (state.ontologyProfile.expressivity || {}).profile);
      } catch (error) { toast(error.message, true); }
    },
    "validation.unsupported": async function () {
      if (!needRevision()) { return; }
      try {
        state.unsupported = await api.unsupported(state.revisionId, 200);
        rerender();
        toast(t("validation.unsupported") + ": " + state.unsupported.count);
      } catch (error) { fail(error); }
    },
    "diff.left": function (ctx) { state.diffLeft = ctx && ctx.node ? ctx.node.value : null; setScreen("diff"); },
    "diff.right": function (ctx) { state.diffRight = ctx && ctx.node ? ctx.node.value : null; setScreen("diff"); },
    "diff.filter": function (ctx) { state.diffFilter = ctx && ctx.node ? ctx.node.value : "all"; setScreen("diff"); },
    "diff.view": function (ctx) { state.diffView = ctx && ctx.node ? ctx.node.value : "table"; setScreen("diff"); },
    "diff.restore": async function () {
      if (!state.diffLeft) { toast(t("app.empty"), true); return; }
      try {
        const payload = await api.post("/revisions/" + state.diffLeft + "/restore", {});
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "diff.compare_branches": async function () {
      if (!state.modelId) { return; }
      try {
        const payload = await api.get("/models/" + state.modelId + "/branches");
        const heads = (payload.branches || []).map(function (item) { return item.head_revision_id; });
        if (heads.length >= 2) { state.diffLeft = heads[1]; state.diffRight = heads[0]; }
        toast(t("app.count") + ": " + heads.length);
        setScreen("diff");
      } catch (error) { fail(error); }
    },
    "diff.export": function () {
      if (!state.diffLeft || !state.diffRight) { toast(t("app.empty"), true); return; }
      window.open("/api/v1/diff/report?source_revision_id=" + state.diffLeft +
        "&target_revision_id=" + state.diffRight, "_blank");
    },
    "ai.select": function (ctx) {
      const ledger = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.ledger : null;
      state.selectedLedger = ledger;
      setScreen("ai");
    },
    "ai.approve": async function () {
      const ledgerId = state.selectedLedger || (state.lastAi && state.lastAi.ledger_id);
      if (!ledgerId) { toast(t("app.empty"), true); return; }
      try {
        await api.aiApprove({ ledger_id: ledgerId, approved: true });
        toast(t("app.ok"));
        setScreen("ai");
      } catch (error) { fail(error); }
    },
    "ai.reject": async function () {
      const ledgerId = state.selectedLedger || (state.lastAi && state.lastAi.ledger_id);
      if (!ledgerId) { toast(t("app.empty"), true); return; }
      try {
        await api.aiApprove({ ledger_id: ledgerId, approved: false });
        toast(t("app.ok"));
        setScreen("ai");
      } catch (error) { fail(error); }
    },
    "ai.rerun": async function () {
      if (!state.lastAi) { toast(t("app.empty"), true); return; }
      await runAi("ai.explain", {});
    },
    "ai.ledger": function () {
      downloadJson("uoee-ai-ledger.json", state.lastAi || {});
    },
    "ai.mode": function (ctx) { state.aiMode = ctx && ctx.node ? ctx.node.value : "advisory"; setScreen("ai"); },
    "ai.engine": async function () {
      try {
        const payload = await api.aiFunctions();
        downloadJson("uoee-ai-engine.json", payload);
      } catch (error) { fail(error); }
    },
    "operation.open": function (ctx) {
      const opId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.op : null;
      if (!opId) { return; }
      api.operation(opId).then(function (payload) {
        downloadJson("uoee-operation-" + opId + ".json", payload);
      }).catch(fail);
    },
    "operation.rollback": async function (ctx) {
      const opId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.op : null;
      if (!opId) { toast(t("app.empty"), true); return; }
      try {
        await api.undo(opId);
        await refreshRevisions();
        toast(t("app.ok"));
        setScreen("timeline");
      } catch (error) { fail(error); }
    },
    "operation.branch": async function () {
      if (!needRevision()) { return; }
      const branch = ask("act.operation.branch", "experiment");
      if (!branch) { return; }
      try {
        const payload = await api.post("/revisions/" + state.revisionId + "/branch", { branch: branch });
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "operation.restore": async function (ctx) {
      const revisionId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.revision : state.revisionId;
      if (!revisionId) { toast(t("app.empty"), true); return; }
      try {
        const payload = await api.post("/revisions/" + revisionId + "/restore", {});
        await applyMutation(payload);
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "job.cancel": async function (ctx) {
      const jobId = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.job : null;
      if (!jobId) { toast(t("app.empty"), true); return; }
      try {
        await api.post("/jobs/" + jobId + "/cancel", {});
        toast(t("app.ok"));
        setScreen("timeline");
      } catch (error) { fail(error); }
    },
    "settings.theme": function (ctx) { applyTheme(ctx && ctx.node ? ctx.node.value : "dark"); setScreen("settings"); },
    "settings.mode": function (ctx) { applyMode(ctx && ctx.node ? ctx.node.value : "compact"); setScreen("settings"); },
    "settings.language": function (ctx) { window.I18N.setLang(ctx && ctx.node ? ctx.node.value : "ru"); setScreen("settings"); },
    "settings.llm": function (ctx) {
      state.llmKey = ctx && ctx.node ? String(ctx.node.value || "") : "";
      state.settings.llm_configured = !!state.llmKey;
      toast(t("act.settings.llm") + ": " + (state.llmKey ? t("app.ok") : t("app.none")));
    },
    "settings.allowlist": function (ctx) { state.settings.allowlist = ctx && ctx.node ? ctx.node.value : ""; },
    "settings.effects": function (ctx) { state.settings.effects = !!(ctx && ctx.node ? ctx.node.checked : !state.settings.effects); },
    "settings.telemetry": function (ctx) { state.settings.telemetry = !!(ctx && ctx.node ? ctx.node.checked : !state.settings.telemetry); },
    "settings.hints": function (ctx) {
      state.hints = !!(ctx && ctx.node ? ctx.node.checked : !state.hints);
      state.settings.hints = state.hints;
    },
    "settings.save": async function () {
      try {
        const payload = await api.put("/settings/ui", {
          workspace_id: state.workspaceId, values: state.settings,
        });
        state.settings = payload.values || {};
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "settings.reset": async function () {
      state.settings = {};
      try {
        await api.put("/settings/ui", { workspace_id: state.workspaceId, values: {} });
      } catch (error) { fail(error); }
      applySettings();
      setScreen("settings");
    },
    "help.search": function (ctx) { state.helpQuery = ctx && ctx.node ? String(ctx.node.value || "") : ""; setScreen("settings"); },
    "help.section": function (ctx) { state.helpSection = ctx && ctx.node ? ctx.node.value : "screens"; setScreen("settings"); },
    "help.article": function (ctx) {
      const topic = ctx && ctx.node && ctx.node.dataset ? ctx.node.dataset.topic : state.screen;
      openHelp(topic);
    },
    "help.copy": function () {
      const text = state.helpExample || "";
      if (!text) { toast(t("app.empty"), true); return; }
      navigator.clipboard.writeText(text).then(function () { toast(t("app.copied")); });
    },
    "help.run_example": async function () {
      try {
        const catalog = state.helpExamples || (await api.get("/help/examples")).examples || [];
        const exampleId = state.helpExampleId || (catalog[0] && catalog[0].id);
        if (!exampleId) { toast(t("app.empty"), true); return; }
        state.helpExampleResult = await api.post("/help/examples/" + encodeURIComponent(exampleId) + "/run", {});
        state.helpExamples = catalog;
        toast(state.helpExampleResult.passed ? t("example.passed") : t("example.failed"),
          !state.helpExampleResult.passed);
        setScreen("settings");
      } catch (error) { fail(error); }
    },
    "help.example_select": function (ctx) {
      state.helpExampleId = ctx && ctx.node ? ctx.node.value : "";
      setScreen("settings");
    },
    "help.feedback": async function () {
      const message = ask("act.help.feedback", "");
      if (!message) { return; }
      try {
        await api.post("/help/feedback", { topic: state.helpTopic || state.screen, message: message });
        toast(t("app.ok"));
      } catch (error) { fail(error); }
    },
    "help.quick": function (ctx) { state.helpTab = ctx && ctx.node ? ctx.node.value : "glossary"; setScreen("settings"); },
    "help.hints": function (ctx) {
      state.hints = !!(ctx && ctx.node ? ctx.node.checked : !state.hints);
      state.settings.hints = state.hints;
      setScreen("settings");
    },
    "help.external": function () { window.open("/docs", "_blank"); },
    "palette.close": function () {
      const dialog = document.getElementById("palette");
      if (dialog && dialog.open) { dialog.close(); }
    },
    "shell.skip": function () {
      const main = document.getElementById("main");
      if (main) { main.focus(); }
    },
    "shell.model": function (ctx) {
      const value = ctx && ctx.node ? String(ctx.node.value || "") : "";
      if (!value) { return; }
      state.modelId = value;
      state.revisionId = null;
      persist();
      return refreshRevisions().then(rerender);
    },
    "shell.revision": function (ctx) {
      state.revisionId = (ctx && ctx.node ? String(ctx.node.value || "") : "") || null;
      persist();
      rerender();
    },
    "help.close": function () {
      const panel = document.getElementById("help-panel");
      if (panel) { panel.hidden = true; }
    },
    "palette.search": function (ctx) {
      state.paletteQuery = ctx && ctx.node ? String(ctx.node.value || "") : "";
      if (paletteFilter) { paletteFilter(state.paletteQuery); }
    },
    "export.format": function (ctx) {
      state.exportFormat = ctx && ctx.node ? String(ctx.node.value || "") : "";
      persist();
    },
    "export.download": async function () {
      const format = state.exportFormat || "";
      if (!format) { toast(t("app.error") + ": export.format", true); return; }
      const payload = await api.exportRevision(state.revisionId, format);
      state.lastExport = payload;
      rerender();
      downloadArtifact(payload);
      toast(t("export.bytes") + ": " + (payload.bytes || 0) + " · " + (payload.sha256 || "").slice(0, 12)
        + (payload.roundtrip_isomorphic === true ? " · isomorphic" : ""));
    }

  };

  actions["operation.snapshot"] = actions["snapshot.create"];

  function expandSelection(depth, kinds, reverse) {
    const edges = currentGraphEdges();
    let frontier = state.selection.slice();
    const seen = {};
    state.selection.forEach(function (uid) { seen[uid] = true; });
    for (let step = 0; step < depth; step += 1) {
      const next = [];
      frontier.forEach(function (uid) {
        edges.forEach(function (edge) {
          const matches = !kinds || kinds.indexOf(edge.kind) >= 0;
          if (!matches) { return; }
          const other = reverse ? (edge.target === uid ? edge.source : null)
            : (edge.source === uid ? edge.target : edge.target === uid ? edge.source : null);
          if (other && !seen[other]) { seen[other] = true; next.push(other); }
        });
      });
      frontier = next;
    }
    state.selection = Object.keys(seen);
    setScreen("workbench");
  }

  const THEMES = ["dark", "dawn", "paper", "contrast"];

  function applyTheme(theme) {
    const value = THEMES.indexOf(theme) >= 0 ? theme : "dark";
    document.documentElement.setAttribute("data-theme", value);
    state.settings.theme = value;
    localStorage.setItem("uoee.theme", value);
  }

  function applyMode(mode) {
    document.documentElement.setAttribute("data-mode", mode === "spatial" ? "spatial" : "compact");
    state.settings.ui_mode = mode;
  }

  function applySettings() {
    if (state.settings.theme) { applyTheme(state.settings.theme); }
    if (state.settings.ui_mode) { applyMode(state.settings.ui_mode); }
    if (state.settings.language) { window.I18N.setLang(state.settings.language); }
    if (state.settings.hints !== undefined) { state.hints = !!state.settings.hints; }
  }

  NAV_SCREENS.forEach(function (name) {
    actions["screen." + name] = function () { setScreen(name); };
  });
  actions["search.focus"] = focusSearch;
  actions["history.back"] = function () { window.history.back(); };
  actions["history.forward"] = function () { window.history.forward(); };
  function run(actName, ctx) {
    const guardKey = applyGuards()[actName];
    if (guardKey && !trainerRendered(guardKey)) {
      toast(t("trainer.not_ready"), true);
      return Promise.resolve(null);
    }
    const handler = actions[actName];
    if (!handler) {
      toast(t("app.error") + ": " + actName, true);
      return Promise.resolve(null);
    }
    try {
      const result = handler(ctx || {});
      if (result && typeof result.then === "function") { return result.catch(fail); }
      return Promise.resolve(result);
    } catch (error) { fail(error); return Promise.resolve(null); }
  }

  function openHelp(topic) {
    const panel = document.getElementById("help-panel");
    if (!panel) { return; }
    const key = "help." + (topic || state.screen);
    const body = document.getElementById("help-body");
    const title = document.getElementById("help-title");
    if (title) { title.textContent = t("app.help_title"); }
    if (body) {
      body.innerHTML = "";
      const topicText = window.HELP && window.HELP.topic ? window.HELP.topic(topic || state.screen) : null;
      if (topicText) {
        body.append(h("h3", { text: topicText.title }),
          h("p", { text: topicText.body }));
        if (topicText.example) {
          state.helpExample = topicText.example;
          body.append(h("pre", { class: "mono scroll", text: topicText.example }),
            h("div", { class: "row" },
              button("help.copy"), button("help.run_example")));
        }
      } else {
        body.append(h("p", { text: t(key) }));
      }
      body.append(h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.help.feedback", act: "help.feedback" }),
        h("button", { class: "secondary", i18n: "act.help.tour", act: "help.tour" })));
    }
    panel.hidden = false;
    state.helpTopic = topic || state.screen;
  }

  const TOUR_STEPS = (window.TOUR && window.TOUR.steps) || [];

  function tourCard() {
    const box = document.getElementById("tour-card");
    if (!box) { return null; }
    const step = TOUR_STEPS[state.tour.index];
    const lang = state.lang === "en" ? "en" : "ru";
    box.innerHTML = "";
    if (!state.tour.active && state.tour.offer) {
      box.hidden = false;
      box.removeAttribute("data-tour-step");
      box.append(h("strong", { text: t("tour.offer_title") }),
        h("p", { text: t("tour.offer_body") }),
        h("div", { class: "row" },
          h("button", { text: t("tour.start"), act: "help.tour", ui: "ui.hp.btn.tour_start",
            help: "hp" }),
          h("button", { class: "secondary", text: t("tour.offer_later"), act: "help.tour_later",
            ui: "ui.hp.btn.tour_later", help: "hp" })));
      return box;
    }
    if (!state.tour.active || !step) { box.hidden = true; return box; }
    box.hidden = false;
    box.setAttribute("data-tour-step", step.id);
    box.append(h("div", { class: "row" },
      h("strong", { text: (state.tour.index + 1) + "/" + TOUR_STEPS.length + " · "
        + (step["title_" + lang] || step.title_ru) }),
      h("button", { class: "ghost", text: t("tour.skip"), act: "help.tour_skip",
        ui: "ui.hp.btn.tour_skip", help: "hp" })));
    box.append(h("p", { text: step["body_" + lang] || step.body_ru }));
    box.append(h("div", { class: "row" },
      h("button", { class: "ghost", i18n: "act.help.tour_demo", act: "help.tour_demo",
        ui: "ui.hp.btn.tour_demo", help: "hp" })));
    box.append(h("div", { class: "row" },
      h("button", { class: "secondary", text: t("tour.prev"), act: "help.tour_prev",
        ui: "ui.hp.btn.tour_prev", help: "hp" }),
      h("button", { text: state.tour.index + 1 >= TOUR_STEPS.length ? t("tour.done") : t("tour.next"),
        act: "help.tour_next", ui: "ui.hp.btn.tour_next", help: "hp" })));
    return box;
  }

  function highlightTarget(targetId, attempt) {
    if (!targetId || attempt > 150) { return; }
    const target = document.querySelector('[data-ui="' + targetId + '"]');
    if (!target) {
      window.setTimeout(function () { highlightTarget(targetId, attempt + 1); }, 100);
      return;
    }
    target.setAttribute("data-tour", "active");
    if (target.scrollIntoView) { target.scrollIntoView({ block: "center" }); }
  }

  async function tourGoto(index) {
    if (!TOUR_STEPS.length) { return; }
    const bounded = Math.max(0, Math.min(index, TOUR_STEPS.length - 1));
    state.tour.index = bounded;
    state.tour.active = true;
    persist();
    const step = TOUR_STEPS[bounded];
    document.querySelectorAll("[data-tour='active']").forEach(function (node) {
      node.removeAttribute("data-tour");
    });
    if (step.prepare === "select_first") { await selectFirstNode(); }
    if (step.screen) { setScreen(step.screen); }
    if (step.act) { run(step.act); }
    persist();
    window.setTimeout(tourCard, 60);
    highlightTarget(step.target, 0);
  }

  async function selectFirstNode() {
    if (state.selectedUid || !state.revisionId) { return; }
    try {
      const projection = await api.graph(state.revisionId, 50, null, null);
      const node = (projection.nodes || [])[0];
      if (node) {
        state.selectedUid = node.id || node.uid;
        persist();
        if (window.UOEE && window.UOEE.refreshShell) { window.UOEE.refreshShell(); }
      }
    } catch (error) { /* тур не должен падать из-за пустой проекции */ }
  }

  async function startTourDemo() {
    const payload = await api.post("/help/demo", {});
    state.workspaceId = payload.workspace_id || state.workspaceId;
    state.modelId = payload.model_id;
    state.revisionId = payload.revision_id;
    const models = await api.models();
    state.models = models.models || state.models;
    await refreshRevisions(payload.revision_id);
    persist();
    if (window.UOEE && window.UOEE.render) { window.UOEE.render(); }
    toast(t("tour.demo_ready") + ": " + (payload.model_name || ""));
    startTour();
    return payload;
  }

  function startTour() {
    if (!TOUR_STEPS.length) { toast(t("app.empty"), true); return; }
    localStorage.setItem("uoee.tour.seen", "1");
    state.tour = { active: true, index: 0, done: false };
    tourGoto(0);
  }

  function endTour(completed) {
    localStorage.setItem("uoee.tour.seen", "1");
    state.tour = { active: false, index: 0, done: !!completed };
    document.querySelectorAll("[data-tour='active']").forEach(function (node) {
      node.removeAttribute("data-tour");
    });
    persist();
    tourCard();
    toast(completed ? t("tour.finished") : t("app.ok"));
  }

  let paletteFilter = null;

  function openPalette() {
    const dialog = document.getElementById("palette");
    const input = document.getElementById("palette-input");
    const list = document.getElementById("palette-list");
    if (!dialog || !input || !list) { return; }
    function fill(explicit) {
      const query = String(explicit === undefined ? input.value : explicit).toLowerCase();
      list.innerHTML = "";
      Object.keys(actions).filter(function (actName) {
        return !query || actName.indexOf(query) >= 0 || t("act." + actName).toLowerCase().indexOf(query) >= 0;
      }).slice(0, 40).forEach(function (actName) {
        list.append(h("li", {}, h("button", {
          class: "ghost", text: t("act." + actName), act: actName,
          onclick: function () { dialog.close(); run(actName); },
        })));
      });
    }
    paletteFilter = fill;
    input.value = "";
    input.oninput = function () { run("palette.search", { node: input }); };
    fill();
    dialog.showModal();
    input.focus();
  }


  const TRAINER_BLOCK_UI = {
    happens: "ui.trainer.block.happens",
    lost: "ui.trainer.block.lost",
    undo: "ui.trainer.block.undo",
  };

  function trainer(key) {
    const contract = window.TRAINER || { operations: [] };
    const entry = (contract.operations || []).filter(function (item) { return item.key === key; })[0];
    if (!entry) { return null; }
    const block = function (titleKey, text, extra) {
      return h("div", { class: "stack", ui: TRAINER_BLOCK_UI[titleKey], help: "trainer" },
        h("h4", { text: t("trainer." + titleKey) }),
        h("p", { text: text }),
        extra || null);
    };
    const undoButton = entry.undo_act
      ? h("button", { class: "secondary", text: t("act." + entry.undo_act), act: entry.undo_act,
        ui: "ui.trainer.btn.undo", help: "trainer" })
      : null;
    window.setTimeout(syncApplyGuards, 0);
    return h("div", { class: "card", ui: "ui.trainer.panel", help: "trainer", "data-trainer": key },
      h("h3", { text: t("trainer.title") + ": " + entry.title_ru }),
      block("happens", entry.happens_ru),
      block("lost", entry.lost_ru),
      block("undo", entry.undo_ru, undoButton));
  }

  window.UOEE = {
    state: state, h: h, t: t, act: run, actions: actions, button: button,
    table: table, pill: pill, jsonBlock: jsonBlock,
    toast: toast, fail: fail, download: download, downloadJson: downloadJson, ask: ask,
    setScreen: setScreen, refreshRevisions: refreshRevisions, applyMutation: applyMutation,
    needRevision: needRevision, persist: persist, applyTheme: applyTheme, applySettings: applySettings,
    runAi: runAi, screens: {}, openHelp: openHelp, openPalette: openPalette,
    currentGraphNodes: currentGraphNodes, currentGraphEdges: currentGraphEdges,
    ensureModel: ensureModel, selected: selected,
    element: function (id) { return (window.UI_MAP || {})[id] || null; },
    keymap: window.KEYMAP, applyTooltips: applyTooltips, installTooltips: installTooltips,
    hideTooltip: hideTooltip, trainer: trainer, syncApplyGuards: syncApplyGuards,
    restoreTour: restoreTour,
    restoreGraphPreferences: restoreGraphPreferences,
    tour: { start: startTour, demo: startTourDemo, goto: tourGoto, end: endTour, card: tourCard,
      steps: TOUR_STEPS },
  };
})();

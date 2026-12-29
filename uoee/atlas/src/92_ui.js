/* UOEE Atlas v2.0 — обработчики, палитра, тур, тосты, модальные окна. */
import { App } from "./90_shell.js";
import { esc, fmtNum, norm, similarity } from "./10_core.js";
import { cmdUpdateEntity, entitiesOf, fromTriples as _fromTriples, labelOf, stats } from "./30_model.js";
import { parseRdf } from "./20_rdf.js";
import { extractTerms, searchIndex, searchLibrary } from "./75_search.js";
import { diffModels, integrationScore } from "./70_diff.js";
import { validate } from "./60_validate.js";
import { TOUR, THEMES } from "./80_i18n.js";
import { SCREENS } from "./85_screens.js";
import { KNOW_ACTS, SCREENS_KNOW } from "./87_know.js";
import { knowSearch } from "./86_knowledge.js";

const ACTS = {};
Object.assign(SCREENS, SCREENS_KNOW);
Object.assign(ACTS, KNOW_ACTS);

App.prototype.acts = ACTS;

App.prototype.bindEvents = function bindEvents() {
  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-act]");
    if (!target || target.disabled) return;
    const act = target.dataset.act;
    const handler = ACTS[act];
    if (!handler) return;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return;
    event.preventDefault();
    handler.call(this, event, target);
  });
  document.addEventListener("input", (event) => {
    const target = event.target.closest("[data-act]");
    if (!target) return;
    const handler = ACTS[target.dataset.act];
    if (handler) handler.call(this, event, target);
  });
  document.addEventListener("change", (event) => {
    const target = event.target.closest("[data-act]");
    if (!target) return;
    const handler = ACTS[target.dataset.act];
    if (handler) handler.call(this, event, target);
  });
  document.addEventListener("keydown", (event) => this.handleKey(event));
};

App.prototype.handleKey = function handleKey(event) {
  const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  const key = event.key;
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "k") { event.preventDefault(); this.openPalette(); return; }
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "s") { event.preventDefault(); this.takeSnapshot(); return; }
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "z") { event.preventDefault(); this.store && this.store.undo(); return; }
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "y") { event.preventDefault(); this.store && this.store.redo(); return; }
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "f") { event.preventDefault(); document.getElementById("global-search")?.focus(); return; }
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "b") { event.preventDefault(); document.getElementById("catalog")?.classList.toggle("hidden"); return; }
  if (document.getElementById("palette") && !document.getElementById("palette").hidden) {
    if (key === "Escape") { this.closePalette(); return; }
    if (key === "ArrowDown") { this.paletteMove(1); event.preventDefault(); return; }
    if (key === "ArrowUp") { this.paletteMove(-1); event.preventDefault(); return; }
    if (key === "Enter") { this.paletteRun(); event.preventDefault(); return; }
  }
  if (document.activeElement?.dataset?.act === "pp.inline_input") {
    if (key === "Enter") { event.preventDefault(); ACTS["pp.inline_commit"].call(this); return; }
    if (key === "Escape") { event.preventDefault(); this.state.ppEdit = null; this.renderPassport(); return; }
  }
  if (inField) return;
  if (key === "?") { event.preventDefault(); this.go("help"); return; }
  if (key === "Escape") {
    this.state.ppOpen = false;
    if (this.graph) this.graph.toggleLasso(false);
    this.state.lasso = false;
    this.renderPassport();
    return;
  }
  if (this.state.screen !== "workbench") return;
  if (key === "Delete" || key === "Backspace") { event.preventDefault(); ACTS["pp.delete"].call(this); return; }
  if (key === "l" || key === "д") { ACTS["wb.lasso"].call(this); return; }
  if (key === "0") { ACTS["wb.fit"].call(this); return; }
  if (key === "+" || key === "=") { this.graph && this.graph.zoomBy(1.2); return; }
  if (key === "-") { this.graph && this.graph.zoomBy(1 / 1.2); return; }
  if (key === " " && this.graph) { event.preventDefault(); this.graph.fit(); return; }
  if (key === "Enter" && this.state.selection.length) { this.openPassport(this.state.selection[0]); return; }
  if ((key === "ArrowRight" || key === "ArrowLeft" || key === "ArrowUp" || key === "ArrowDown") && this.graph) {
    const list = this.currentLayout().nodes;
    if (!list.length) return;
    event.preventDefault();
    const current = this.state.selection[0];
    const index = Math.max(0, list.indexOf(current));
    const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
    const next = list[(index + step + list.length) % list.length];
    this.graph.setSelection([next]);
    this.graph.centerOn(next);
  }
};

App.prototype.toast = function toast(text, kind, options) {
  const host = document.getElementById("toasts");
  if (!host) return;
  const box = document.createElement("div");
  box.className = `toast ${kind === "warn" ? "warn" : kind === "err" ? "err" : ""}`;
  box.innerHTML = `<span>${esc(text)}</span>`;
  if (options && options.action) {
    const button = document.createElement("button");
    button.textContent = options.action;
    button.dataset.act = "toast.undo";
    button.addEventListener("click", () => { options.run(); box.remove(); });
    box.appendChild(button);
    setTimeout(() => box.remove(), options.timeout || 6000);
  } else {
    setTimeout(() => box.remove(), 3200);
  }
  host.appendChild(box);
  this.announce(text);
};

App.prototype.announce = function announce(text) {
  const status = document.getElementById("status");
  if (status) status.setAttribute("data-announce", text);
};

App.prototype.openModal = function openModal(html) {
  const host = document.getElementById("modal");
  host.hidden = false;
  host.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`;
  const input = host.querySelector("input,select,textarea");
  if (input) setTimeout(() => input.focus(), 20);
  return host;
};

App.prototype.closeModal = function closeModal() {
  const host = document.getElementById("modal");
  host.hidden = true;
  host.innerHTML = "";
};

App.prototype.askText = function askText(title, placeholder, callback) {
  const host = this.openModal(`<h4>${esc(title)}</h4>
    <input id="modal-text" value="" placeholder="${esc(placeholder || "")}" aria-label="${esc(title)}">
    <div class="row"><button data-act="modal.cancel">${esc(this.t("action.cancel"))}</button>
    <button class="primary" data-act="modal.ok">${esc(this.t("action.apply"))}</button></div>`);
  const input = host.querySelector("#modal-text");
  const submit = () => { const value = input.value.trim(); this.closeModal(); callback(value); };
  host.querySelector('[data-act="modal.ok"]').addEventListener("click", submit);
  host.querySelector('[data-act="modal.cancel"]').addEventListener("click", () => this.closeModal());
  input.addEventListener("keydown", (event) => { if (event.key === "Enter") submit(); if (event.key === "Escape") this.closeModal(); });
};

App.prototype.askChoice = function askChoice(title, options, callback) {
  const host = this.openModal(`<h4>${esc(title)}</h4>
    <select id="modal-choice">${options.map((item) => `<option value="${esc(item.value)}">${esc(item.label)}</option>`).join("")}</select>
    <div class="row"><button data-act="modal.cancel">${esc(this.t("action.cancel"))}</button>
    <button class="primary" data-act="modal.ok">${esc(this.t("action.apply"))}</button></div>`);
  const select = host.querySelector("#modal-choice");
  host.querySelector('[data-act="modal.ok"]').addEventListener("click", () => { const value = select.value; this.closeModal(); callback(value); });
  host.querySelector('[data-act="modal.cancel"]').addEventListener("click", () => this.closeModal());
};

/* ---------- палитра ---------- */

App.prototype.paletteCommands = function paletteCommands() {
  const list = [];
  for (const [screen, def] of Object.entries(this.SCREENS || {})) {
    list.push({ id: `go:${screen}`, title: this.t(def.title), kind: this.t("screen." + screen), run: () => this.go(screen) });
  }
  for (const pack of this.library) {
    list.push({ id: `lib:${pack.id}`, title: `${this.t("action.install")}: ${pack.title}`, kind: this.t("library.title"), run: () => this.installPack(pack.id) });
  }
  list.push({ id: "act:snapshot", title: this.t("action.snapshot"), kind: this.t("label.operations"), run: () => this.takeSnapshot() });
  list.push({ id: "act:undo", title: this.t("action.undo"), kind: this.t("label.operations"), run: () => this.store && this.store.undo() });
  list.push({ id: "act:redo", title: this.t("action.redo"), kind: this.t("label.operations"), run: () => this.store && this.store.redo() });
  list.push({ id: "act:export", title: this.t("action.download") + ": Turtle", kind: this.t("screen.export"), run: () => { this.download(`${norm(this.model?.label || "model")}.ttl`, this.exportText("turtle")); } });
  list.push({ id: "act:tour", title: this.t("nav.tour"), kind: this.t("screen.help"), run: () => this.startTour() });
  return list;
};

App.prototype.openPalette = function openPalette() {
  const host = document.getElementById("palette");
  host.hidden = false;
  this.paletteItems = this.paletteCommands();
  this.paletteIndex = 0;
  const input = document.getElementById("palette-input");
  input.value = "";
  input.oninput = () => this.renderPalette(input.value);
  this.renderPalette("");
  setTimeout(() => input.focus(), 20);
};

App.prototype.closePalette = function closePalette() {
  document.getElementById("palette").hidden = true;
};

App.prototype.renderPalette = function renderPalette(query) {
  const q = norm(query);
  const items = this.paletteItems
    .filter((item) => !q || norm(item.title).includes(q) || norm(item.kind).includes(q))
    .slice(0, 30);
  this.paletteVisible = items;
  this.paletteIndex = 0;
  const host = document.getElementById("palette-list");
  host.innerHTML = items.length ? items.map((item, index) => `<div class="item ${index === 0 ? "on" : ""}" data-act="palette.item" data-index="${index}">
    <span>${esc(item.title)}</span><small>${esc(item.kind)}</small></div>`).join("")
    : `<div class="item">${esc(this.t("palette.no_result"))}</div>`;
  host.querySelectorAll("[data-act]").forEach((element) => {
    element.addEventListener("click", () => {
      const item = this.paletteVisible[Number(element.dataset.index)];
      this.closePalette();
      if (item) item.run();
    });
  });
};

App.prototype.paletteMove = function paletteMove(step) {
  if (!this.paletteVisible?.length) return;
  this.paletteIndex = (this.paletteIndex + step + this.paletteVisible.length) % this.paletteVisible.length;
  document.querySelectorAll("#palette-list .item").forEach((item, index) => item.classList.toggle("on", index === this.paletteIndex));
};

App.prototype.paletteRun = function paletteRun() {
  const item = this.paletteVisible?.[this.paletteIndex];
  this.closePalette();
  if (item) item.run();
};

/* ---------- тур ---------- */

App.prototype.startTour = function startTour() {
  this.state.tourStep = 0;
  this.renderTour();
};

App.prototype.renderTour = function renderTour() {
  const host = document.getElementById("tour");
  const step = this.state.tourStep;
  if (step == null) { host.hidden = true; return; }
  const item = TOUR[step];
  host.hidden = false;
  host.innerHTML = `<h4>${esc(this.t("nav.tour"))} ${step + 1}/${TOUR.length} · ${esc(this.t("screen." + item.screen))}</h4>
    <p>${esc(item[this.lang])}</p>
    <div class="row">
      <span><button data-act="tour.skip">${esc(this.t("tour.skip"))}</button></span>
      <span style="display:flex;gap:6px">
        <button data-act="tour.back" ${step === 0 ? "disabled" : ""}>${esc(this.t("tour.back"))}</button>
        <button class="primary" data-act="tour.next">${esc(step === TOUR.length - 1 ? this.t("tour.done") : this.t("tour.next"))}</button>
      </span></div>`;
  if (this.state.screen !== item.screen) this.go(item.screen);
};

/* ---------- обработчики ---------- */

ACTS["nav.catalog"] = function () { document.getElementById("catalog").classList.toggle("hidden"); };
ACTS["nav.palette"] = function () { this.openPalette(); };
ACTS["nav.import"] = function () { this.go("import"); };
ACTS["nav.library"] = function () { this.go("library"); };
ACTS["nav.know"] = function () { this.go("know"); };
ACTS["nav.registry"] = function () { this.go("registry"); };
ACTS["nav.help"] = function () { this.go("help"); };
ACTS["nav.settings"] = function () { this.go("settings"); };
ACTS["nav.passport"] = function () {
  this.state.ppOpen = !this.state.ppOpen;
  this.renderPassport();
};
ACTS["app.lang"] = function () {
  this.setLang(this.lang === "ru" ? "en" : "ru");
  this.toast(this.t("app.lang.done"), "info");
};
ACTS["nav.theme"] = function () {
  const index = THEMES.indexOf(this.state.theme);
  this.state.theme = THEMES[(index + 1) % THEMES.length];
  this.applyTheme();
  if (this.graph) { this.graph.colors = this.graph.colors; this.graph.draw(); }
  this.render();
  this.scheduleSave();
};
ACTS["nav.tour"] = function () { this.startTour(); };
ACTS["search.global"] = function (event, element) {
  const query = element.value.trim();
  if (query.length < 2) return;
  const index = this.currentIndex();
  const hits = searchIndex(index, query, 5);
  if (hits.length) {
    this.state.screen = "workbench";
    this.state.selection = [hits[0].iri];
    this.state.ppOpen = true;
    this.render();
    if (this.graph) { this.graph.centerOn(hits[0].iri); this.graph.setSelection([hits[0].iri]); }
  } else {
    const packs = searchLibrary(this.library, query, this.lang, 3);
    if (packs.length) { this.state.screen = "library"; this.state.libraryQuery = query; this.render(); return; }
    const kb = this.knowledge();
    const atlasHits = kb ? knowSearch(kb, query, 1) : [];
    if (atlasHits.length) {
      this.state.knowQuery = query;
      this.state.knowId = atlasHits[0].id;
      this.state.knowExpanded = [kb.root.id];
      this.go("know");
    }
  }
};
ACTS["crumb.go"] = function (event, element) { this.go(element.dataset.screen); };
ACTS["catalog.search"] = function () { this.renderCatalog(); };
ACTS["library.search"] = function (event, element) {
  this.state.libraryQuery = element.value;
  this.renderScreen();
  document.querySelector('[data-act="library.search"]')?.focus();
};
ACTS["hp.search"] = function (event, element) {
  this.state.helpQuery = element.value;
  this.renderScreen();
  document.querySelector('[data-act="hp.search"]')?.focus();
};
ACTS["import.text"] = function (event, element) { this.state.importText = element.value; };
ACTS["import.file"] = function (event, element) {
  const file = element.files && element.files[0];
  if (!file) return;
  file.text().then((text) => {
    this.state.importText = text;
    ACTS["import.apply"].call(this);
  });
};
ACTS["ex.text"] = function (event, element) { this.state.exText = element.value; };
ACTS["pp.inline_input"] = function (event, element) { this.state.ppDraft = element.value; };
ACTS["map.threshold"] = function (event, element) { this.state.mapThreshold = Number(element.value); };
ACTS["map.left"] = function (event, element) { this.state.mapLeft = element.value; ACTS["map.suggest"].call(this); };
ACTS["map.right"] = function (event, element) { this.state.mapRight = element.value; ACTS["map.suggest"].call(this); };
ACTS["diff.base"] = function (event, element) { this.state.diffBase = element.value; };
ACTS["diff.target"] = function (event, element) { this.state.diffTarget = element.value; };
ACTS["catalog.add_class"] = function () { this.addEntity("class"); };
ACTS["home.model.open"] = function (event, element) { this.selectModel(element.dataset.iri); this.go("workbench"); };
ACTS["model.snapshot"] = function () { this.takeSnapshot(); };
ACTS["model.undo"] = function () { if (this.store) { const result = this.store.undo(); if (!result.ok) this.toast(this.t("U-STATE") || "нечего отменять", "warn"); } };
ACTS["model.redo"] = function () { if (this.store) this.store.redo(); };
ACTS["bottom.tab"] = function (event, element) { this.state.bottomTab = element.dataset.tab; this.state.bottomCollapsed = false; this.renderBottom(); };
ACTS["bottom.toggle"] = function () { this.state.bottomCollapsed = !this.state.bottomCollapsed; this.renderBottom(); };
ACTS["library.btn.install"] = function (event, element) { this.installPack(element.dataset.pack); };
ACTS["library.btn.install_all"] = function () {
  const packs = this.library.slice(0, 20);
  let merged = this.model;
  if (!merged) {
    merged = this.constructor ? null : null;
  }
  for (const pack of packs) this.installPack(pack.id);
  this.toast(`${this.t("toast.installed")}: ${packs.length}`, "info");
};
ACTS["library.card.open"] = function (event, element) {
  const pack = this.library.find((item) => item.id === element.dataset.pack);
  if (!pack) return;
  this.openModal(`<h4>${esc(pack.title)}</h4><p>${esc(pack.summary)}</p>
    <div class="pp-row"><span class="k">${esc(this.t("label.terms"))}</span><span class="v">${fmtNum(pack.terms.length)}</span></div>
    <div class="pp-row"><span class="k">${esc(this.t("label.domain") || "Домен")}</span><span class="v">${esc(pack.domain)}</span></div>
    <div class="pp-row"><span class="k">Лицензия</span><span class="v">${esc(pack.licence)}</span></div>
    <div class="row"><button data-act="modal.cancel">${esc(this.t("action.close"))}</button>
    <button class="primary" data-act="modal.install" data-pack="${esc(pack.id)}">${esc(this.t("action.install"))}</button></div>`);
  document.querySelector('[data-act="modal.install"]')?.addEventListener("click", () => { this.closeModal(); this.installPack(pack.id); });
  document.querySelector('[data-act="modal.cancel"]')?.addEventListener("click", () => this.closeModal());
};
ACTS["import.example"] = function () { this.state.importText = window.__SAMPLE__ || ""; this.renderScreen(); };
ACTS["import.apply"] = function () {
  const text = this.state.importText || "";
  const parsed = parseRdf(text);
  const model = this.uniqueModel(fromTriples(parsed.triples, parsed.ns, { label: `Импорт ${new Date().toISOString().slice(0, 16)}`, source: "import" }));
  const info = stats(model);
  this.state.lastImport = { triples: parsed.triples.length, entities: info.total, format: parsed.format, loss: { ...parsed.loss, syntax: parsed.errors.filter((item) => item.code === "P-SYNTAX").length }, errors: parsed.errors };
  if (!parsed.triples.length) { this.toast(this.t("P-EMPTY") || "P-EMPTY", "err"); this.renderBottom(); return; }
  this.models = [...this.models, model];
  this.state.modelId = model.id;
  this.setStore();
  this.state.screen = "workbench";
  this.render();
  this.scheduleSave();
};
ACTS["wb.view"] = function (event, element) {
  this.state.viewMode = element.dataset.mode;
  this.renderScreen();
  this.scheduleSave();
};
ACTS["wb.search"] = function (event, element) {
  this.state.wbQuery = element.value;
  const hits = searchIndex(this.currentIndex(), this.state.wbQuery, 1);
  if (hits.length && this.graph) { this.graph.centerOn(hits[0].iri); this.graph.setSelection([hits[0].iri]); }
};
ACTS["wb.filter"] = function (event, element) {
  const kind = element.dataset.kind;
  this.state.filters = this.state.filters || { kinds: {}, focus: false };
  this.state.filters.kinds[kind] = element.checked;
  this.layoutCache = { key: "", layout: null };
  this.renderScreen();
};
ACTS["wb.focus"] = function (event, element) {
  this.state.filters = this.state.filters || { kinds: {}, focus: false };
  this.state.filters.focus = element.checked;
  this.layoutCache = { key: "", layout: null };
  this.renderScreen();
};
ACTS["wb.neighbors"] = function () {
  if (!this.state.selection.length) { this.toast(this.t("wb.no_selection"), "warn"); return; }
  const neighbours = this.neighbourhood(this.state.selection);
  this.state.selection = [...this.state.selection, ...neighbours];
  this.render();
  this.toast(`${this.t("wb.hud_sel")}: ${this.state.selection.length}`, "info");
};
ACTS["wb.delete_selection"] = function () {
  const selection = [...this.state.selection];
  if (!selection.length) { this.toast(this.t("wb.no_selection"), "warn"); return; }
  for (const iri of selection) this.runCommand(cmdRemoveEntity(iri));
  this.state.selection = [];
  this.state.ppOpen = false;
  this.toast(`${this.t("toast.deleted")}: ${selection.length}`, "info", { action: this.t("toast.undo"), run: () => { for (let i = 0; i < selection.length; i += 1) this.store.undo(); } });
  this.render();
};
ACTS["wb.fit"] = function () { if (this.graph) this.graph.fit(); };
ACTS["wb.lasso"] = function () {
  this.state.lasso = !this.state.lasso;
  if (this.graph) this.graph.toggleLasso(this.state.lasso);
  this.renderScreen();
};
ACTS["wb.add_menu"] = function () {
  this.askChoice(this.t("action.add"), [
    { value: "class", label: this.t("wb.add_class") },
    { value: "objectProperty", label: this.t("wb.add_property") },
    { value: "individual", label: this.t("wb.add_individual") },
  ], (kind) => this.addEntity(kind));
};
ACTS["wb.add_class"] = function () { this.addEntity("class"); };
ACTS["wb.add_property"] = function () { this.addEntity("objectProperty"); };
ACTS["wb.add_individual"] = function () { this.addEntity("individual"); };
ACTS["model.new"] = function () {
  const model = emptyModel({ label: `Модель ${this.models.length + 1}`, source: "user", createdAt: new Date().toISOString() });
  this.models = [...this.models, model];
  this.state.modelId = model.id;
  this.state.selection = [];
  this.state.ppOpen = false;
  this.setStore();
  this.render();
  this.scheduleSave();
};
ACTS["wb.trunc_found"] = function () {
  const hits = searchIndex(this.currentIndex(), this.state.wbQuery || "", 200);
  this.state.selection = hits.slice(0, 30).map((item) => item.iri);
  this.render();
};
ACTS["wb.trunc_filter"] = function () { document.getElementById("wb-search")?.focus(); };
ACTS["wb.trunc_all"] = function () {
  const model = this.model;
  if (!model) return;
  const count = Object.keys(model.entities).length;
  this.state.maxNodes = Math.max(6000, count + 10);
  this.layoutCache = { key: "", layout: null };
  this.toast(`${this.t("wb.trunc_warn")}: ${fmtNum(count)}`, "warn");
  this.renderScreen();
};
ACTS["wb.node.open"] = function (event, element) {
  this.state.selection = [element.dataset.iri];
  this.openPassport(element.dataset.iri);
};
ACTS["wb.row.open"] = function (event, element) { this.openPassport(element.dataset.iri); };
ACTS["ex.run"] = function () {
  this.state.extraction = extractTerms(this.library, this.state.exText || "", this.lang);
  this.renderScreen();
};
ACTS["ex.accept"] = function (event, element) {
  this.addEntity("class", element.dataset.label);
};
ACTS["map.suggest"] = function () {
  const left = this.models.find((model) => model.id === (this.state.mapLeft || this.models[0]?.id));
  const right = this.models.find((model) => model.id === (this.state.mapRight || this.models[1]?.id));
  if (!left || !right || left.id === right.id) { this.toast(this.t("msg.need_two_models"), "warn"); return; }
  const rightIndex = buildRightIndex(right, this.lang);
  const threshold = this.state.mapThreshold == null ? 0.5 : this.state.mapThreshold;
  const pairs = [];
  for (const entity of entitiesOf(left)) {
    const label = labelOf(left, entity.iri, this.lang);
    let best = null;
    for (const candidate of rightIndex) {
      if (candidate.kind !== entity.kind) continue;
      const score = similarity(label, candidate.label);
      if (score >= threshold && (!best || score > best.score)) best = { ...candidate, score };
    }
    if (best && !(entity.same || []).includes(best.iri)) {
      pairs.push({ left: entity.iri, leftLabel: label, right: best.iri, rightLabel: best.label, score: best.score });
    }
    if (pairs.length >= 80) break;
  }
  this.state.mapping = pairs;
  this.renderScreen();
};
function buildRightIndex(model, lang) {
  return entitiesOf(model).map((entity) => ({ iri: entity.iri, kind: entity.kind, label: labelOf(model, entity.iri, lang) }));
}
ACTS["map.accept"] = function (event, element) {
  const left = element.dataset.left;
  const right = element.dataset.right;
  const entity = this.model?.entities[left];
  if (!entity) return;
  this.runCommand(cmdUpdateEntity(left, { same: [...new Set([...(entity.same || []), right])] }));
  this.state.mapping = (this.state.mapping || []).filter((pair) => pair.left !== left);
  this.toast(this.t("action.accept"), "info");
  this.renderScreen();
};
ACTS["val.group"] = function (event, element) { this.state.valGroup = element.dataset.group; this.renderScreen(); };
ACTS["val.goto"] = function (event, element) {
  const iri = element.dataset.iri;
  this.state.screen = "workbench";
  this.state.selection = [iri];
  this.state.ppOpen = true;
  this.render();
  if (this.graph) { this.graph.centerOn(iri); this.graph.setSelection([iri]); }
};
ACTS["diff.run"] = function () {
  const baseId = this.state.diffBase;
  const targetId = this.state.diffTarget;
  const base = this.snapshots.find((item) => item.id === baseId);
  const target = targetId === "ephemeral" ? { model: this.model } : this.snapshots.find((item) => item.id === targetId);
  if (!base || !target || !target.model) { this.toast(this.t("diff.empty"), "warn"); return; }
  this.state.diff = diffModels(base.model, target.model, { lang: this.lang });
  this.renderScreen();
};
ACTS["exp.format"] = function (event, element) {
  this.state.expFormat = element.dataset.format;
  this.state.expPreview = "";
  this.renderScreen();
};
ACTS["exp.preview"] = function () {
  this.state.expPreview = this.exportText(this.state.expFormat).slice(0, 40000);
  this.renderScreen();
};
ACTS["exp.download"] = function () {
  const format = this.state.expFormat;
  const text = this.exportText(format);
  const ext = { turtle: "ttl", nt: "nt", jsonld: "jsonld", csv: "csv", md: "md", project: "json" }[format] || "txt";
  const mime = { turtle: "text/turtle", nt: "application/n-triples", jsonld: "application/ld+json", csv: "text/csv", md: "text/markdown", project: "application/json" }[format];
  this.download(`${norm(this.model.label).replace(/\s+/g, "-")}.${ext}`, text, mime);
  this.toast(this.t("action.download"), "info");
};
ACTS["exp.roundtrip"] = function () {
  const text = this.exportText("turtle");
  const parsed = parseRdf(text);
  const back = fromTriples(parsed.triples, parsed.ns, { label: this.model.label });
  const before = Object.keys(this.model.entities);
  const after = Object.keys(back.entities);
  const missing = before.filter((iri) => !after.includes(iri));
  const lostLabels = before.filter((iri) => Object.keys(this.model.entities[iri].label || {}).length && !Object.keys(back.entities[iri]?.label || {}).length);
  this.state.roundtrip = { clean: !missing.length && !lostLabels.length, missing: missing.length, lostLabels: lostLabels.length, triples: parsed.triples.length };
  this.renderScreen();
};
ACTS["set.theme"] = function (event, element) { this.state.theme = element.dataset.theme; this.applyTheme(); this.render(); this.scheduleSave(); };
ACTS["set.lang"] = function (event, element) {
  this.state.lang = element.dataset.lang;
  this.lang = element.dataset.lang;
  this.render();
  this.scheduleSave();
};
ACTS["set.project"] = function () {
  if (!this.model) return;
  this.download(`${norm(this.model.label)}-project.json`, this.exportText("project"), "application/json");
};
ACTS["set.wipe"] = function () {
  this.storage.clear().then(() => {
    this.models = [];
    this.snapshots = [];
    this.state.modelId = null;
    this.store = null;
    this.layoutCache = { key: "", layout: null };
    this.toast(this.t("set.wipe"), "info");
    this.render();
  });
};
ACTS["hp.context"] = function () {
  this.state.helpQuery = "";
  this.renderScreen();
  const topics = this.HELP.filter((topic) => topic.screen === this.state.screen);
  if (topics.length) this.toast(topics[0][this.lang].title, "info");
};
ACTS["hp.topic"] = function () { /* карточка справки — статический текст */ };
ACTS["pp.tab"] = function (event, element) { this.state.ppTab = element.dataset.tab; this.state.ppEdit = null; this.renderPassport(); };
ACTS["pp.close"] = function () { this.state.ppOpen = false; this.renderPassport(); };
ACTS["pp.edit_label"] = function () {
  const iri = this.state.selection[this.state.selection.length - 1];
  if (!iri) return;
  this.state.ppEdit = "label";
  this.state.ppDraft = labelOf(this.model, iri, this.lang);
  this.renderPassport();
  setTimeout(() => document.querySelector('[data-act="pp.inline_input"]')?.focus(), 30);
};
ACTS["pp.inline_commit"] = function () {
  const iri = this.state.selection[this.state.selection.length - 1];
  const draft = this.state.ppDraft;
  if (!iri || !draft) return;
  const entity = this.model.entities[iri];
  const label = { ...(entity.label || {}), [this.lang]: draft };
  this.state.ppEdit = null;
  this.runCommand(cmdUpdateEntity(iri, { label }));
  this.renderPassport();
};
ACTS["pp.edit_comment"] = function () {
  const iri = this.state.selection[this.state.selection.length - 1];
  if (!iri) return;
  const entity = this.model.entities[iri];
  this.askText(this.t("label.comment"), loc(entity.comment, this.lang), (text) => {
    this.runCommand(cmdUpdateEntity(iri, { comment: { ...(entity.comment || {}), [this.lang]: text } }));
  });
};
ACTS["pp.delete"] = function () {
  const iri = this.state.selection[this.state.selection.length - 1];
  if (!iri) return;
  const result = this.runCommand(cmdRemoveEntity(iri));
  if (result.ok) {
    this.state.selection = this.state.selection.filter((item) => item !== iri);
    this.state.ppOpen = false;
    this.toast(this.t("toast.deleted"), "info", { action: this.t("toast.undo"), run: () => { this.store.undo(); } });
  }
};
ACTS["test.run"] = function () { if (this.runSelfCheck) this.runSelfCheck(); };
ACTS["modal.install"] = function (event, element) { this.closeModal(); this.installPack(element.dataset.pack); };
ACTS["modal.ok"] = function () { if (this.modalCommit) this.modalCommit(); };
ACTS["modal.cancel"] = function () { this.closeModal(); };
ACTS["palette.item"] = function () { /* клики обрабатываются в renderPalette */ };
ACTS["toast.undo"] = function () { /* обработчик навешивается при создании тоста */ };
ACTS["tour.next"] = function () {
  if (this.state.tourStep == null) return;
  if (this.state.tourStep >= TOUR.length - 1) { this.state.tourStep = null; this.renderTour(); return; }
  this.state.tourStep += 1;
  this.renderTour();
};
ACTS["tour.back"] = function () {
  this.state.tourStep = Math.max(0, (this.state.tourStep || 0) - 1);
  this.renderTour();
};
ACTS["tour.skip"] = function () { this.state.tourStep = null; this.renderTour(); };

export { ACTS };

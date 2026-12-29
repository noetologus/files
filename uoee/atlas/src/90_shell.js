/* UOEE Atlas v2.0 — оболочка: состояние, обработчики, персистентность, запуск. */
import {
  VERSION, clone, esc, fmtNum, hash32, loc, norm, shortIri,
} from "./10_core.js";
import {
  Store, cmdAddEntity, cmdLink, cmdMergeModel, cmdRemoveEntity, cmdRemoveRelation,
  cmdUpdateEntity, emptyModel, entitiesOf, integrity, labelOf, modelFromPack, snapshot, stats,
  wouldCycle,
} from "./30_model.js";
import { fitView, layoutModel } from "./40_layout.js";
import { GraphView } from "./50_graph.js";
import { validate } from "./60_validate.js";
import { diffModels, integrationScore } from "./70_diff.js";
import { buildIndex, extractTerms, searchIndex, searchLibrary } from "./75_search.js";
import { toCsv, toJsonLd, toNTriples, toTurtle, fromTriples, parseRdf } from "./20_rdf.js";
import { DICT, HELP, LANGS, THEMES, TOUR, missingKeys, t } from "./80_i18n.js";
import { SCREENS, passportHtml } from "./85_screens.js";
import { buildKnow } from "./86_knowledge.js";

const tFn = t;
const STORAGE_KEY = "uoee-atlas-2.0";
const BUDGETS = {
  "boot, ms": 2000, "hydrate, ms": 2000, "layout 2000, ms": 400,
  "search p95 5000, ms": 120, "frame 1000, ms": 16, "build, MB": 6,
};
const SAMPLE_TURTLE = `@prefix ex: <http://example.org/library#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .

ex:Publication a owl:Class ; rdfs:label "Публикация"@ru , "Publication"@en .
ex:Book a owl:Class ; rdfs:label "Книга"@ru , "Book"@en ; rdfs:subClassOf ex:Publication .
ex:Journal a owl:Class ; rdfs:label "Журнал"@ru , "Journal"@en ; rdfs:subClassOf ex:Publication .
ex:Reader a owl:Class ; rdfs:label "Читатель"@ru .
ex:hasAuthor a owl:ObjectProperty ; rdfs:label "имеет автора"@ru ;
  rdfs:domain ex:Publication ; rdfs:range ex:Reader .
ex:Book a owl:Class ; owl:disjointWith ex:Journal .
`;

function storageFallback() {
  const memory = new Map();
  return {
    mode: "memory",
    async get(key) { return memory.has(key) ? JSON.parse(memory.get(key)) : null; },
    async set(key, value) { memory.set(key, JSON.stringify(value)); return true; },
    async clear() { memory.clear(); },
  };
}

function openStorage() {
  if (typeof indexedDB === "undefined") return Promise.resolve(storageFallback());
  return new Promise((resolve) => {
    let request;
    try {
      request = indexedDB.open("uoee-atlas", 1);
    } catch (error) {
      resolve(storageFallback());
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    request.onerror = () => resolve(storageFallback());
    request.onsuccess = () => {
      const db = request.result;
      resolve({
        mode: "indexeddb",
        get(key) {
          return new Promise((done) => {
            const tx = db.transaction("kv", "readonly");
            const req = tx.objectStore("kv").get(key);
            req.onsuccess = () => done(req.result ?? null);
            req.onerror = () => done(null);
          });
        },
        set(key, value) {
          return new Promise((done) => {
            try {
              const tx = db.transaction("kv", "readwrite");
              tx.objectStore("kv").put(value, key);
              tx.oncomplete = () => done(true);
              tx.onerror = () => done(false);
            } catch (error) {
              done(false);
            }
          });
        },
        clear() {
          return new Promise((done) => {
            const tx = db.transaction("kv", "readwrite");
            tx.objectStore("kv").clear();
            tx.oncomplete = () => done(true);
            tx.onerror = () => done(false);
          });
        },
      });
    };
  });
}

export class App {
  constructor(root) {
    this.root = root;
    this.version = VERSION;
    this.library = [];
    this.models = [];
    this.snapshots = [];
    this.store = null;
    this.graph = null;
    this.acts = this.constructor.prototype.acts || {};
    this.brokenActs = [];
    this.budgets = BUDGETS;
    this.selfCheck = null;
    this.HELP = HELP;
    this.lang = "ru";
    this.state = {
      screen: "home", theme: "dawn", lang: "ru", modelId: null, selection: [], ppTab: "ident",
      ppOpen: false, viewMode: "graph", view: null, lasso: false,
      bottomTab: "diag", bottomCollapsed: false, libraryQuery: "", wbQuery: "", helpQuery: "",
      importText: "", lastImport: null, valGroup: "all", expFormat: "turtle", expPreview: "",
      roundtrip: null, mapping: null, mapThreshold: 0.5, extraction: null, exText: "",
      tourStep: null, diag: { boot: null, hydrate: null, layout: null, frame: null, search: null, know: null },
      knowId: null, knowExpanded: [], knowQuery: "", knowType: "", knowGroup: "", knowLimit: 300,
      quizOpen: false, quiz: { id: null, answer: "", feedback: "", done: {} },
      libraryTab: "packs", srcQuery: "",
      regQuery: "", regClause: "", regModel: "", regLimit: 200,
    };
    this.layoutCache = { key: "", layout: null };
    this.debounceTimer = null;
  }

  t(key, params) { return tFn(key, this.lang, params); }

  /** Данные атласа знаний читаются из inline-JSON при первом обращении. */
  knowledge() {
    if (this._know !== undefined) return this._know;
    const host = document.getElementById("know-data");
    if (!host) { this._know = null; return null; }
    const started = performance.now();
    try {
      this._know = buildKnow(JSON.parse(host.textContent || "{}"));
    } catch (error) {
      this._know = null;
      this.toast(String(error && error.message ? error.message : error), "warn");
    }
    this.state.diag.know = Math.round(performance.now() - started);
    if (this._know && (!this.state.knowExpanded || !this.state.knowExpanded.length)) {
      this.state.knowExpanded = [this._know.root.id];
    }
    return this._know;
  }

  sources() {
    return window.__SOURCES || { sources: [] };
  }

  registry() {
    return window.__REGISTRY || { items: [] };
  }

  get model() {
    return this.models.find((model) => model.id === this.state.modelId) || null;
  }

  storageInfo() {
    return { models: this.models.length, snapshots: this.snapshots.length, mode: this.storage ? this.storage.mode : "memory" };
  }

  async boot() {
    const started = performance.now();
    this.storage = await openStorage();
    const saved = await this.storage.get(STORAGE_KEY);
    if (saved && saved.state) {
      this.state = { ...this.state, ...saved.state, tourStep: null };
      this.models = Array.isArray(saved.models) ? saved.models : [];
      this.snapshots = Array.isArray(saved.snapshots) ? saved.snapshots : [];
    }
    this.library = (window.__LIBRARY && window.__LIBRARY.packs) || [];
    this.lang = this.state.lang || "ru";
    this.applyTheme();
    let firstRun = false;
    if (!this.models.length) {
      const sample = fromTriples(parseRdf(SAMPLE_TURTLE).triples, parseRdf(SAMPLE_TURTLE).ns, { label: "Пример: библиотека", source: "sample" });
      this.models = [sample];
      this.state.modelId = sample.id;
      this.state.screen = "home";
      firstRun = true;
    }
    this.setStore();
    if (firstRun && this.library.some((pack) => pack.id === "skos")) this.installPack("skos", { silent: true });
    this.state.diag.hydrate = Math.round(performance.now() - started);
    this.bindEvents();
    this.render();
    this.state.diag.boot = Math.round(performance.now() - started);
    this.renderBottom();
    window.__atlas = this;
    return this;
  }

  setStore() {
    const model = this.model;
    this.store = model ? new Store(model) : null;
    if (this.store) this.store.subscribe(() => this.afterMutation());
  }

  afterMutation() {
    this.state.expPreview = "";
    this.state.roundtrip = null;
    this.render();
    this.scheduleSave();
  }

  pluralT(count, base) {
    const value = Math.abs(Number(count) || 0);
    let form = "5";
    if (this.lang === "en") form = value === 1 ? "1" : "5";
    else {
      const tail = value % 100;
      const digit = tail % 10;
      if (tail > 10 && tail < 20) form = "5";
      else if (digit > 1 && digit < 5) form = "2";
      else if (digit === 1) form = "1";
    }
    return this.t(`${base}.${form}`);
  }

  applyLang() {
    document.documentElement.lang = this.lang;
    const button = document.getElementById("lang-btn");
    if (button) button.textContent = this.lang.toUpperCase();
  }

  setLang(lang) {
    this.lang = lang === "en" ? "en" : "ru";
    this.state.lang = this.lang;
    this.applyLang();
    this.render();
    this.scheduleSave();
  }

  applyTheme() {
    document.documentElement.dataset.theme = this.state.theme;
    document.documentElement.lang = this.lang;
  }

  scheduleSave() {
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.save().catch(() => {}), 250);
  }

  async save() {
    if (!this.storage) return false;
    const payload = {
      state: { ...this.state, view: this.state.view, expPreview: "", roundtrip: null },
      models: this.models,
      snapshots: this.snapshots,
    };
    const ok = await this.storage.set(STORAGE_KEY, payload);
    this.setStatus(ok ? "saved" : "quota");
    return ok;
  }

  setStatus(kind) {
    const element = document.getElementById("status");
    if (!element) return;
    const model = this.model;
    const parts = [];
    parts.push(`<span>UOEE Atlas ${esc(this.version)}</span>`);
    parts.push(`<span>${esc(this.t("status." + (kind === "saving" ? "saving" : kind === "saved" ? "saved" : "ready")))}</span>`);
    parts.push(`<span>${esc(model ? model.label : this.t("status.no_model"))}</span>`);
    if (model) {
      const info = stats(model);
      parts.push(`<span>${fmtNum(info.total)} ${esc(this.t("status.terms"))}</span>`);
      parts.push(`<span>${esc(this.t("status.revision"))} ${model.revision}</span>`);
    }
    parts.push(`<span>${esc(this.t("diag.boot"))}: ${this.state.diag.boot || 0} ms</span>`);
    if (this.state.diag.frame) parts.push(`<span>${esc(this.t("status.frame"))}: ${this.state.diag.frame} ms</span>`);
    elements(parts.join(""), element);
  }

  render() {
    this.applyTheme();
    this.renderCrumbs();
    this.renderCatalog();
    this.renderScreen();
    this.renderPassport();
    this.renderBottom();
    this.setStatus("ready");
    this.checkActs();
  }

  renderCrumbs() {
    const host = document.getElementById("crumbs");
    if (!host) return;
    const model = this.model;
    const chain = [["UOEE", "home"], [this.t("screen." + this.state.screen), this.state.screen]];
    if (model) chain.push([model.label, "workbench"]);
    elements(chain.map(([title, target], index) => `<span class="crumb" data-act="crumb.go" data-screen="${esc(target)}">${esc(title)}</span>${index < chain.length - 1 ? '<span class="sep">›</span>' : ""}`).join(""), host);
  }

  renderCatalog() {
    const host = document.getElementById("catalog-body");
    if (!host) return;
    const model = this.model;
    const query = norm(document.getElementById("catalog-search")?.value || "");
    if (!model) {
      elements(`<div class="empty">${esc(this.t("wb.empty"))}</div>`, host);
      return;
    }
    const groups = entitiesOf(model);
    const byKind = {};
    for (const entity of groups) (byKind[entity.kind] ||= []).push(entity);
    const block = (kind) => {
      const items = (byKind[kind] || [])
        .filter((entity) => !query || norm(labelOf(model, entity.iri, this.lang)).includes(query))
        .sort((a, b) => labelOf(model, a.iri, this.lang).localeCompare(labelOf(model, b.iri, this.lang)))
        .slice(0, 200);
      if (!items.length) return "";
      return `<div class="sec">${esc(this.t("kind." + kind))} · ${fmtNum((byKind[kind] || []).length)}</div>
        ${items.map((entity) => `<div class="node-row ${this.state.selection.includes(entity.iri) ? "sel" : ""}" data-act="wb.node.open" data-iri="${esc(entity.iri)}">
          <span class="dot" style="background:var(--c-${entity.kind})"></span>
          <span class="nm">${esc(labelOf(model, entity.iri, this.lang))}</span></div>`).join("")}`;
    };
    elements(["class", "objectProperty", "datatypeProperty", "annotationProperty", "individual", "datatype"].map(block).join("")
      || `<div class="empty">${esc(this.t("empty.model"))}</div>`, host);
  }

  renderScreen() {
    const host = document.getElementById("screen");
    if (!host) return;
    const screen = SCREENS[this.state.screen] || SCREENS.home;
    host.innerHTML = screen.render(this);
    this.bindScreen();
  }

  bindScreen() {
    if (this.graph) { this.graph.destroy(); this.graph = null; }
    if (this.state.screen !== "workbench") return;
    if (!["graph", "dual"].includes(this.state.viewMode)) return;
    const canvas = document.getElementById("graphcanvas");
    if (!canvas) return;
    const layout = this.currentLayout();
    const minimap = document.getElementById("minimap");
    this.graph = new GraphView(canvas, {
      minimap,
      onSelect: (selection) => {
        this.state.selection = selection;
        this.renderCatalog();
        this.renderPassport();
        this.setHud();
        this.scheduleSave();
      },
      onOpen: (iri) => this.openPassport(iri, true),
      onRelation: (from, to) => this.createRelation(from, to),
      onView: (view) => { this.state.view = view; this.scheduleSave(); },
      onLasso: (count) => {
        const box = document.getElementById("hud-lasso");
        if (box) { box.hidden = false; box.textContent = `${this.t("wb.hud_sel")}: ${count}`; }
      },
      onFrame: (info) => {
        this.state.diag.frame = Math.round(info.ms * 10) / 10;
        this.state.diag.labels = info.labels;
        const box = document.getElementById("hud-counts");
        if (box) box.innerHTML = `<b>${fmtNum(info.nodesInFrame)}</b> ${esc(this.t("wb.hud_nodes"))} · <b>${fmtNum(info.edges)}</b> ${esc(this.t("wb.hud_edges"))}`;
      },
    });
    this.graph.setModel(this.model, this.lang);
    this.graph.setLayout(layout);
    const rect = canvas.getBoundingClientRect();
    const view = this.state.view && this.state.view.k ? this.state.view : fitView(layout, rect.width || 900, rect.height || 600);
    if (!this.state.view || !this.state.view.k) this.state.view = view;
    this.graph.setView(view);
    this.graph.selection = this.state.selection;
    this.graph.draw();
    if (this.state.lasso) this.graph.toggleLasso(true);
    this.setHud();
  }

  setHud() {
    const box = document.getElementById("hud-counts");
    if (!box) return;
    const layout = this.currentLayout();
    box.innerHTML = `<b>${fmtNum(layout.nodes.length)}</b> ${esc(this.t("wb.hud_nodes"))} · <b>${fmtNum(layout.edges.length)}</b> ${esc(this.t("wb.hud_edges"))} · <b>${fmtNum(this.state.selection.length)}</b> ${esc(this.t("wb.hud_sel"))}`;
  }

  renderPassport() {
    const host = document.getElementById("passport");
    if (!host) return;
    this.state.selection = this.state.selection.filter((iri) => this.model && this.model.entities[iri]);
    const open = this.state.ppOpen && this.state.selection.length > 0;
    host.classList.toggle("hidden", !open);
    if (!open) { host.innerHTML = ""; return; }
    host.innerHTML = passportHtml(this, this.state.selection[this.state.selection.length - 1]);
  }

  renderBottom() {
    const host = document.getElementById("bottom-body");
    if (!host) return;
    const tab = this.state.bottomTab;
    document.querySelectorAll("#bottom .tabs button[data-tab]").forEach((button) => {
      button.classList.toggle("on", button.dataset.tab === tab);
    });
    document.getElementById("bottom").classList.toggle("collapsed", Boolean(this.state.bottomCollapsed));
    let html = "";
    if (tab === "diag") {
      const model = this.model;
      const issues = model ? integrity(model) : [];
      const diag = this.state.diag;
      html = `<div style="display:flex;gap:16px;flex-wrap:wrap">
        <span>${esc(this.t("diag.boot"))}: <b>${diag.boot || 0} ms</b></span>
        <span>${esc(this.t("diag.hydrate"))}: <b>${diag.hydrate || 0} ms</b></span>
        <span>${esc(this.t("diag.layout"))}: <b>${diag.layout || 0} ms</b></span>
        <span>${esc(this.t("diag.frame"))}: <b>${diag.frame || 0} ms</b></span>
        <span>${esc(this.t("diag.search"))}: <b>${diag.search || 0} ms</b></span>
        <span class="badge ${issues.length ? "warn" : "ok"}">${issues.length} ${esc(this.t("label.warnings"))}</span>
        <span class="pill">${esc(this.storageInfo().mode)}</span>
      </div>`;
    } else if (tab === "val") {
      const result = this.model ? validate(this.model, { lang: this.lang }) : null;
      const rows = result ? result.problems.slice(0, 40).map((item) => `<tr><td class="mono">${esc(item.code)}</td><td>${esc(item.message)}</td>
        <td><button data-act="val.goto" data-iri="${esc(item.iri)}">${esc(this.t("action.goto"))}</button></td></tr>`).join("") : "";
      html = `<table><tbody>${rows || `<tr><td class="empty">${esc(this.t("val.ok"))}</td></tr>`}</tbody></table>`;
    } else if (tab === "ops") {
      const rows = this.store ? this.store.history.slice(-30).reverse().map((item) => `<tr><td>#${item.seq}</td><td>${esc(item.name)}</td></tr>`).join("") : "";
      html = `<table><tbody>${rows || `<tr><td class="empty">—</td></tr>`}</tbody></table>`;
    } else if (tab === "import") {
      const last = this.state.lastImport;
      html = last ? `<div>${esc(this.t("import.parsed"))}: <b>${fmtNum(last.triples)}</b> · ${esc(this.t("import.entities"))}: <b>${fmtNum(last.entities)}</b> · ${esc(last.format)}</div>
        <pre class="mono">${esc(JSON.stringify(last.loss, null, 2))}</pre>` : `<div class="empty">${esc(this.t("import.intro"))}</div>`;
    } else if (tab === "tests") {
      html = this.selfCheckHtml();
    }
    host.innerHTML = html;
  }

  selfCheckHtml() {
    const result = this.selfCheck;
    if (!result) {
      return `<div style="display:flex;gap:8px;align-items:center"><button class="primary" data-act="test.run">${esc(this.t("test.run"))}</button>
        <span class="hint">${esc(this.t("test.self"))}</span></div>`;
    }
    const rows = result.items.map((item) => `<tr><td>${item.ok ? '<span class="badge ok">✓</span>' : '<span class="badge err">✕</span>'}</td>
      <td>${esc(item.name)}</td><td class="hint">${esc(item.detail || "")}</td></tr>`).join("");
    return `<div style="display:flex;gap:10px;align-items:center;margin-bottom:4px">
      <b>${esc(this.t("test.self"))}</b>
      <span class="badge ${result.failed ? "err" : "ok"}">${result.passed} ${esc(this.t("test.pass"))} / ${result.failed} ${esc(this.t("test.fail"))}</span>
      <button data-act="test.run">${esc(this.t("test.run"))}</button></div>
      <table><tbody>${rows}</tbody></table>`;
  }

  /** Фильтры вида: скрытые виды и режим фокуса на выделении с соседями. */
  allowedNode(iri) {
    const model = this.model;
    if (!model) return false;
    const entity = model.entities[iri];
    if (!entity) return false;
    const filters = this.state.filters || {};
    if (filters.kinds && filters.kinds[entity.kind] === false) return false;
    if (!filters.focus) return true;
    const selection = this.state.selection || [];
    if (!selection.length) return true;
    if (selection.includes(iri)) return true;
    const neighbours = this.neighbourhood(selection);
    return neighbours.has(iri);
  }

  neighbourhood(selection) {
    const model = this.model;
    const result = new Set();
    if (!model) return result;
    for (const iri of selection) {
      const entity = model.entities[iri];
      if (!entity) continue;
      for (const target of [...(entity.sub || []), ...(entity.domain || []), ...(entity.range || []), ...(entity.same || [])]) result.add(target);
      for (const relation of model.relations || []) {
        if (relation.s === iri) result.add(relation.o);
        if (relation.o === iri) result.add(relation.s);
      }
      for (const other of Object.values(model.entities)) {
        if ((other.sub || []).includes(iri) || (other.same || []).includes(iri)) result.add(other.iri);
      }
    }
    for (const iri of selection) result.delete(iri);
    return result;
  }

  currentLayout() {
    const model = this.model;
    if (!model) return { positions: {}, nodes: [], edges: [], hidden: 0 };
    const key = `${model.id}:${model.revision}:${Object.keys(model.entities).length}`;
    if (this.layoutCache.key === key) return this.layoutCache.layout;
    const canvas = document.getElementById("graphcanvas");
    const rect = canvas ? canvas.getBoundingClientRect() : { width: 1000, height: 640 };
    const started = performance.now();
    const layout = layoutModel(model, {
      width: Math.max(640, rect.width || 1000), height: Math.max(420, rect.height || 640),
      maxNodes: this.state.maxNodes || 2000, clock: () => performance.now(), budgetMs: 400,
      allow: (iri) => this.allowedNode(iri),
    });
    this.state.diag.layout = Math.round(performance.now() - started);
    this.layoutCache = { key, layout };
    return layout;
  }

  currentIndex() {
    const model = this.model;
    if (!model) return { entries: [] };
    const key = `${model.id}:${model.revision}:${this.lang}`;
    if (this.indexCache && this.indexCache.key === key) return this.indexCache.index;
    const started = performance.now();
    const index = buildIndex(model, { lang: this.lang });
    const elapsed = performance.now() - started;
    this.state.diag.search = Math.round(elapsed * 10) / 10;
    this.indexCache = { key, index };
    return index;
  }

  go(screen) {
    this.state.screen = screen;
    if (screen === "library") this.state.libraryQuery = this.state.libraryQuery || "";
    this.render();
    this.scheduleSave();
    const main = document.getElementById("screen");
    if (main) main.focus({ preventScroll: true });
  }

  openPassport(iri, edit) {
    this.state.ppOpen = true;
    this.state.selection = iri ? [iri] : this.state.selection;
    if (edit) {
      const target = this.state.selection[this.state.selection.length - 1];
      this.state.ppEdit = "label";
      this.state.ppDraft = target ? labelOf(this.model, target, this.lang) : "";
    }
    this.renderPassport();
    this.renderCatalog();
    if (edit) setTimeout(() => document.querySelector('[data-act="pp.inline_input"]')?.focus(), 30);
    this.scheduleSave();
  }

  selectModel(id) {
    this.state.modelId = id;
    this.state.selection = [];
    this.state.ppOpen = false;
    this.state.view = null;
    this.layoutCache = { key: "", layout: null };
    this.indexCache = null;
    this.setStore();
    this.render();
    this.scheduleSave();
  }

  runCommand(cmd) {
    if (!this.store) return { ok: false, code: "U-STATE" };
    const result = this.store.run(cmd);
    if (result && result.ok === false) this.toast(this.t("msg." + (result.code === "M-CYCLE" ? "cycle" : "dup")), "warn");
    return result;
  }

  createRelation(from, to) {
    const model = this.model;
    if (!model) return;
    const properties = entitiesOf(model, "objectProperty");
    if (!properties.length) { this.toast(this.t("msg.need_model"), "warn"); return; }
    const options = properties.slice(0, 80).map((entity) => ({ value: entity.iri, label: labelOf(model, entity.iri, this.lang) }));
    this.askChoice(this.t("wb.relations"), options, (predicate) => {
      const relation = { s: from, p: predicate, o: to };
      const result = this.runCommand(cmdAddRelation(relation));
      if (result.ok) this.toast(this.t("wb.relations"), "info");
    });
  }

  addEntity(kind, preset) {
    const model = this.model;
    if (!model) { this.toast(this.t("msg.need_model"), "warn"); return; }
    const commit = (label) => {
      if (!label) return;
      const ns = Object.entries(model.ns).find(([name]) => name === "ex") || Object.entries(model.ns)[0];
      const base = ns ? ns[1] : "http://example.org/atlas#";
      const local = norm(label).replace(/[^a-z0-9а-я]+/g, "_").replace(/^_+|_+$/g, "") || `term_${Object.keys(model.entities).length + 1}`;
      const iri = base + local;
      if (model.entities[iri]) { this.toast(this.t("msg.dup"), "warn"); return; }
      const entity = {
        iri, kind, label: { [this.lang]: label }, comment: {}, domain: [], range: [], sub: [],
        disjoint: [], inverse: null, same: [], individualTypes: [], deprecated: false,
        provenance: { source: model.source },
      };
      this.runCommand(cmdAddEntity({ entity }));
      this.state.selection = [iri];
      this.openPassport(iri);
    };
    if (preset) commit(preset);
    else this.askText(this.t("action.add"), kind === "class" ? this.t("wb.add_class") : this.t("action.add"), commit);
  }

  deleteSelection() {
    const model = this.model;
    if (!model || !this.state.selection.length) return;
    const iri = this.state.selection[0];
    const result = this.runCommand(cmdRemoveEntity(iri));
    if (result.ok) {
      this.state.selection = this.state.selection.filter((item) => item !== iri);
      this.toast(this.t("toast.deleted"), "info", { action: this.t("toast.undo"), run: () => this.store.undo() });
      this.render();
    }
  }

  installPack(packId, opts = {}) {
    const pack = this.library.find((item) => item.id === packId);
    if (!pack) return;
    const model = this.model || this.uniqueModel(modelFromPack(pack, { lang: this.lang }));
    if (!this.model) {
      this.models = [...this.models, model];
      this.state.modelId = model.id;
      this.setStore();
      if (opts.silent) return;
      this.toast(`${this.t("toast.installed")}: ${pack.title}`, "info");
      this.go("workbench");
      return;
    }
    const merged = modelFromPack(pack, { lang: this.lang });
    this.runCommand(cmdMergeModel(merged, `${pack.id}-${this.state.diag.boot || 0}-${pack.terms.length}`));
    if (opts.silent) return;
    this.toast(`${this.t("toast.installed")}: ${pack.title} · ${fmtNum(pack.terms.length)}`, "info");
    this.go("workbench");
  }

  uniqueModel(model) {
    if (!this.models.some((item) => item.id === model.id)) return model;
    let counter = 2;
    const base = model.id;
    let candidate = `${base}-${counter}`;
    while (this.models.some((item) => item.id === candidate)) {
      counter += 1;
      candidate = `${base}-${counter}`;
    }
    model.id = candidate;
    return model;
  }

  takeSnapshot() {
    const model = this.model;
    if (!model) return;
    const snap = snapshot(model, new Date().toISOString());
    this.snapshots = [...this.snapshots, snap].slice(-40);
    this.toast(this.t("toast.snapshot"), "info");
    this.render();
    this.scheduleSave();
  }

  exportText(format) {
    const model = this.model;
    if (!model) return "";
    if (format === "turtle") return toTurtle(model);
    if (format === "nt") return toNTriples(model);
    if (format === "jsonld") return toJsonLd(model);
    if (format === "csv") return toCsv(model);
    if (format === "project") return JSON.stringify({ schema: "uoee.atlas.project/2.0", model }, null, 2);
    if (format === "md") {
      const result = validate(model, { lang: this.lang });
      const score = integrationScore(model, result);
      const info = stats(model);
      return ["# " + model.label, "",
        `- версия схемы: uoee.atlas/2.0`,
        `- терминов: ${info.total}, связей: ${info.relations || 0}`,
        `- ошибок: ${result.counts.error || 0}, предупреждений: ${result.counts.warn || 0}`,
        `- интеграционный счёт: ${score.total}/100`, "",
        "## Нарушения", "",
        ...result.problems.slice(0, 100).map((item) => `- ${item.code} ${item.message} (${item.iri})`)].join("\n");
    }
    return "";
  }

  download(name, text, mime) {
    const blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  checkActs() {
    this.brokenActs = [];
    for (const element of document.querySelectorAll("[data-act]")) {
      const act = element.dataset.act;
      if (act && !this.acts[act]) this.brokenActs.push(act);
    }
    if (this.brokenActs.length) console.warn("нет обработчиков:", [...new Set(this.brokenActs)]);
  }
}

export function elements(html, host) {
  if (host) host.innerHTML = html;
}

export { norm };

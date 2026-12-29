/* UOEE Atlas v2.0 — экраны: разметка и привязка. */
import { esc, fmtNum, loc, norm, shortIri, similarity } from "./10_core.js";
import { kindTitle, labelOf, stats } from "./30_model.js";
import { toCsv, toJsonLd, toNTriples, toTurtle, parseRdf, fromTriples } from "./20_rdf.js";
import { validate, lossReport } from "./60_validate.js";
import { diffModels, integrationScore } from "./70_diff.js";
import { buildIndex, extractTerms, searchIndex, searchLibrary } from "./75_search.js";
import { THEMES } from "./80_i18n.js";
import { sourcesPanel } from "./87_know.js";

const KIND_ORDER = ["class", "objectProperty", "datatypeProperty", "annotationProperty", "individual", "datatype"];

function pill(kind, app) {
  return `<span class="pill" style="border-color:var(--c-${kind})"><span class="dot" style="width:7px;height:7px;border-radius:50%;background:var(--c-${kind})"></span>${esc(app.t("kind." + kind))}</span>`;
}

function table(headers, rows, options) {
  const opts = options || {};
  const head = headers.map((header) => `<th>${esc(header)}</th>`).join("");
  const body = rows.length
    ? rows.join("")
    : `<tr><td colspan="${headers.length}" class="empty">${esc(opts.empty || "")}</td></tr>`;
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

export const SCREENS = {
  home: {
    title: "screen.home",
    render(app) {
      const models = app.models;
      const current = app.model;
      const counts = current ? stats(current) : { total: 0, relations: 0 };
      const check = current ? validate(current, { lang: app.lang }) : { counts: { error: 0, warn: 0 } };
      const score = current ? integrationScore(current, check) : { total: 0 };
      const rows = models.slice(0, 8).map((model) => {
        const info = stats(model);
        return `<tr data-act="home.model.open" data-iri="${esc(model.id)}"><td>${esc(model.label)}</td>
          <td class="mono">${esc(model.source)}</td><td>${fmtNum(info.total)}</td>
          <td>${esc(app.t("action.open"))}</td></tr>`;
      });
      const storage = app.storageInfo();
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("home.title"))}</h3><p>${esc(app.t("home.intro"))}</p>
          <div class="grid">
            <div class="kpi"><b>${fmtNum(models.length)}</b><span>${esc(app.pluralT(models.length, "kpi.models"))}</span></div>
            <div class="kpi"><b>${fmtNum(counts.total)}</b><span>${esc(app.pluralT(counts.total, "kpi.elements"))}</span></div>
            <div class="kpi"><b>${fmtNum(counts.relations || 0)}</b><span>${esc(app.pluralT(counts.relations || 0, "kpi.relations"))}</span></div>
            <div class="kpi"><b>${fmtNum(check.counts.error || 0)}</b><span>${esc(app.pluralT(check.counts.error || 0, "kpi.errors"))}</span></div>
            <div class="kpi"><b>${fmtNum(score.total)}</b><span>${esc(app.t("kpi.score"))}</span></div>
          </div>
        </div>
        <div class="grid">
          <div class="card"><h3>${esc(app.t("home.quick"))}</h3>
            <p>${esc(current ? app.t("home.tour_hint") : app.t("home.no_models_hint"))}</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="primary" data-act="nav.library">${esc(app.t("library.title"))}</button>
              <button data-act="nav.import">${esc(app.t("import.title"))}</button>
              <button data-act="model.new">${esc(app.t("label.model"))} +</button>
              <button data-act="nav.tour">${esc(app.t("nav.tour"))}</button>
            </div>
          </div>
          <div class="card"><h3>${esc(app.t("home.status"))}</h3>
            <div class="pp-row"><span class="k">${esc(app.t("label.model"))}</span><span class="v">${esc(current ? current.label : app.t("status.no_model"))}</span></div>
            <div class="pp-row"><span class="k">${esc(app.t("label.revision"))}</span><span class="v">${current ? current.revision : "—"}</span></div>
            <div class="pp-row"><span class="k">${esc(app.t("home.recent"))}</span><span class="v">${fmtNum(storage.models)} ${esc(app.pluralT(storage.models, "kpi.models"))} / ${fmtNum(storage.snapshots)} ${esc(app.pluralT(storage.snapshots, "kpi.snapshot"))}</span></div>
            <div class="pp-row"><span class="k">${esc(app.t("label.library") || "Библиотека")}</span><span class="v">${fmtNum(app.library.length)} / ${fmtNum(app.library.reduce((sum, pack) => sum + pack.terms.length, 0))}</span></div>
          </div>
        </div>
        <div class="card"><h3>${esc(app.t("home.recent"))}</h3>
          ${table([app.t("label.model"), app.t("label.source"), app.t("label.elements"), ""], rows, { empty: app.t("home.no_models") })}
        </div>
      </div>`;
    },
  },

  library: {
    title: "screen.library",
    render(app) {
      const tab = app.state.libraryTab || "packs";
      const tabs = `<div class="tabs2"><button class="${tab === "packs" ? "on" : ""}" data-act="library.tab" data-tab="packs">${esc(app.t("library.tab.packs"))}</button><button class="${tab === "sources" ? "on" : ""}" data-act="library.tab" data-tab="sources">${esc(app.t("library.tab.sources"))}</button></div>`;
      if (tab === "sources") return `<div class="wrap">${tabs}${sourcesPanel(app)}</div>`;
      const query = app.state.libraryQuery || "";
      const results = searchLibrary(app.library, query, app.lang, 40);
      const cards = results.map(({ pack, termHits, examples }) => `
        <div class="card" data-act="library.card.open" data-pack="${esc(pack.id)}" tabindex="0">
          <h3>${esc(pack.title)}</h3>
          <p>${esc(pack.summary)}</p>
          <div class="pp-row"><span class="k">${esc(app.t("label.terms"))}</span><span class="v">${fmtNum(pack.terms.length)}${termHits ? ` · ${esc(app.t("label.search"))}: ${termHits}` : ""}</span></div>
          ${examples && examples.length ? `<div class="hint">${esc(examples.join(" · "))}</div>` : ""}
          <div class="pp-row"><span class="k">${esc(app.t("label.domain") || "Домен")}</span><span class="v">${esc(pack.domain)} · ${esc(pack.licence)}</span></div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
            <button class="primary" data-act="library.btn.install" data-pack="${esc(pack.id)}">${esc(app.t("action.install"))}</button>
            <a href="${esc(pack.homepage)}" target="_blank" rel="noopener" class="pill">${esc(pack.homepage.replace(/^https?:\/\//, ""))}</a>
          </div>
        </div>`).join("");
      return `<div class="wrap">${tabs}
        <div class="card"><h3>${esc(app.t("library.title"))}</h3><p>${esc(app.t("library.intro"))}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input data-act="library.search" value="${esc(query)}" placeholder="${esc(app.t("library.search_ph"))}" aria-label="${esc(app.t("library.search_ph"))}" style="min-width:280px">
            <button data-act="library.btn.install_all">${esc(app.t("action.install_all"))}</button>
            <span class="hint">${esc(app.model ? app.t("library.install_hint") : app.t("library.no_model"))}</span>
          </div>
        </div>
        <div class="grid">${cards || `<div class="empty">${esc(app.t("hp.no_result"))}</div>`}</div>
      </div>`;
    },
  },

  import: {
    title: "screen.import",
    render(app) {
      const last = app.state.lastImport;
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("import.title"))}</h3><p>${esc(app.t("import.intro"))}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <input type="file" data-act="import.file" accept=".ttl,.nt,.jsonld,.json,.owl,.rdf,.trig" aria-label="${esc(app.t("import.file"))}">
            <button data-act="import.example">${esc(app.t("import.examples"))}</button>
            <button class="primary" data-act="import.apply">${esc(app.t("import.apply"))}</button>
          </div>
          <textarea data-act="import.text" rows="14" style="width:100%;font-family:ui-monospace,monospace;font-size:12px"
            placeholder="${esc(app.t("import.paste"))}" aria-label="${esc(app.t("import.paste"))}">${esc(app.state.importText || "")}</textarea>
        </div>
        ${last ? `<div class="card"><h3>${esc(app.t("import.loss"))}</h3>
          <div class="pp-row"><span class="k">${esc(app.t("import.parsed"))}</span><span class="v">${fmtNum(last.triples)}</span></div>
          <div class="pp-row"><span class="k">${esc(app.t("import.entities"))}</span><span class="v">${fmtNum(last.entities)}</span></div>
          <div class="pp-row"><span class="k">${esc(app.t("label.format"))}</span><span class="v">${esc(last.format)}</span></div>
          <div class="pp-row"><span class="k">unsupported</span><span class="v">${fmtNum(last.loss.unsupported || 0)}</span></div>
          <div class="pp-row"><span class="k">literals</span><span class="v">${fmtNum(last.loss.literals || 0)}</span></div>
          ${last.errors.length ? `<pre class="mono" style="white-space:pre-wrap">${esc(last.errors.slice(0, 6).map((item) => `${item.line}: ${item.code} ${item.message}`).join("\n"))}</pre>` : ""}
        </div>` : ""}
      </div>`;
    },
  },

  workbench: {
    title: "screen.workbench",
    render(app) {
      const model = app.model;
      if (!model) {
        return `<div class="wrap"><div class="card"><h3>${esc(app.t("wb.title"))}</h3>
          <p>${esc(app.t("wb.empty"))}</p>
          <div style="display:flex;gap:8px"><button class="primary" data-act="nav.library">${esc(app.t("library.title"))}</button>
          <button data-act="nav.import">${esc(app.t("import.title"))}</button></div></div></div>`;
      }
      const mode = app.state.viewMode;
      const layout = app.currentLayout();
      const selection = app.state.selection;
      const body = mode === "graph" ? this.graphBody(app, layout)
        : mode === "tree" ? this.treeBody(app)
        : mode === "matrix" ? this.matrixBody(app)
        : mode === "dual" ? `<div style="display:flex;height:100%"><div style="flex:1;position:relative">${this.graphBody(app, layout)}</div><div style="width:46%;overflow:auto;border-left:1px solid var(--line)">${this.tableBody(app)}</div></div>`
        : this.tableBody(app);
      return `<div style="height:100%;display:flex;flex-direction:column">
        <div id="viewbar-inner" style="display:flex;gap:6px;align-items:center;padding:6px 10px;flex-wrap:wrap;border-bottom:1px solid var(--line)">
          ${["graph", "tree", "table", "matrix", "dual"].map((item) => `<button data-act="wb.view" data-mode="${item}" class="${mode === item ? "on" : ""}">${esc(app.t("view." + item))}</button>`).join("")}
          <span class="sp" style="flex:1"></span>
          <input data-act="wb.search" id="wb-search" value="${esc(app.state.wbQuery || "")}" placeholder="${esc(app.t("wb.search_ph"))}" aria-label="${esc(app.t("wb.search_ph"))}" style="min-width:240px">
          <button data-act="wb.fit" title="${esc(app.t("wb.fit"))}" aria-label="${esc(app.t("wb.fit"))}">⤢</button>
          <button data-act="wb.lasso" class="${app.state.lasso ? "on" : ""}" title="${esc(app.t("wb.lasso"))}" aria-label="${esc(app.t("wb.lasso"))}">◌</button>
          <button data-act="wb.add_menu" title="${esc(app.t("action.add"))}" aria-label="${esc(app.t("action.add"))}">＋</button>
          <details id="filters"><summary>${esc(app.t("wb.filters"))}</summary>
            <div class="fbox">
              ${KIND_ORDER.map((kind) => `<label class="chk"><input type="checkbox" data-act="wb.filter" data-kind="${kind}" ${app.state.filters && app.state.filters.kinds && app.state.filters.kinds[kind] === false ? "" : "checked"}> ${esc(app.t("kind." + kind))}</label>`).join("")}
              <label class="chk"><input type="checkbox" data-act="wb.focus" ${app.state.filters && app.state.filters.focus ? "checked" : ""}> ${esc(app.t("wb.focus"))}</label>
              <div class="row" style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
                <button data-act="wb.neighbors">${esc(app.t("wb.neighbors"))}</button>
                <button data-act="wb.delete_selection" class="danger">${esc(app.t("wb.delete_selection"))}</button>
              </div>
            </div>
          </details>
        </div>
        <div style="flex:1;position:relative;min-height:0" id="wb-stage">${body}</div>
      </div>`;
    },
    graphBody(app, layout) {
      const trunc = layout.hidden > 0;
      return `<div id="graphwrap">
        <canvas id="graphcanvas" tabindex="0" role="application" aria-label="${esc(app.t("view.graph"))}: ${esc(app.t("wb.hint"))}"></canvas>
        ${trunc ? `<div id="trunc"><b>${esc(app.t("wb.trunc"))}</b>
            <span class="hint">${fmtNum(layout.nodes.length)} / ${fmtNum(layout.nodes.length + layout.hidden)}${layout.degraded ? " · degraded" : ""}</span>
            <button data-act="wb.trunc_found">${esc(app.t("wb.trunc_show_found"))}</button>
            <button data-act="wb.trunc_filter">${esc(app.t("wb.trunc_filter"))}</button>
            <button data-act="wb.trunc_all">${esc(app.t("wb.trunc_all"))}</button>
          </div>` : ""}
        <details id="legend" open><summary><b>${esc(app.t("wb.legend"))}</b></summary>
          ${KIND_ORDER.map((kind) => `<div class="row"><span class="sw" style="background:var(--c-${kind})"></span>${esc(app.t("kind." + kind))}</div>`).join("")}
        </details>
        <canvas id="minimap" width="180" height="120" aria-hidden="true"></canvas>
        <div id="hud"><div class="hudbox" id="hud-counts">—</div><div class="hudbox" id="hud-lasso" hidden></div>
          <div class="hudbox hint">${esc(app.t("wb.hint"))}</div></div>
      </div>`;
    },
    treeBody(app) {
      const model = app.model;
      const roots = Object.values(model.entities).filter((entity) => entity.kind === "class" && !(entity.sub || []).length);
      const childrenOf = (iri) => Object.values(model.entities).filter((entity) => (entity.sub || []).includes(iri));
      const branch = (entity, depth) => {
        const children = childrenOf(entity.iri);
        const own = depth > 8 ? "" : children.map((child) => branch(child, depth + 1)).join("");
        return `<div class="node-row" data-act="wb.node.open" data-iri="${esc(entity.iri)}" style="padding-left:${6 + depth * 14}px">
          <span class="dot" style="background:var(--c-${entity.kind})"></span><span class="nm">${esc(labelOf(model, entity.iri, app.lang))}</span></div>${own}`;
      };
      const body = roots.slice(0, 400).map((entity) => branch(entity, 0)).join("");
      return `<div style="overflow:auto;height:100%;padding:8px">${body || `<div class="empty">${esc(app.t("empty.model"))}</div>`}</div>`;
    },
    tableBody(app) {
      const model = app.model;
      const query = norm(app.state.wbQuery || "");
      const index = app.currentIndex();
      const hits = query ? new Set(searchIndex(index, query, 500).map((item) => item.iri)) : null;
      const rows = Object.values(model.entities)
        .filter((entity) => !hits || hits.has(entity.iri))
        .slice(0, query ? 500 : 1500)
        .map((entity) => `<tr data-act="wb.row.open" data-iri="${esc(entity.iri)}" tabindex="0">
          <td>${pill(entity.kind, app)}</td>
          <td>${esc(labelOf(model, entity.iri, app.lang))}</td>
          <td class="mono">${esc(shortIri(entity.iri))}</td>
          <td>${esc((entity.sub || []).map((iri) => labelOf(model, iri, app.lang)).join(", "))}</td>
          <td>${esc((entity.domain || []).map((iri) => labelOf(model, iri, app.lang)).join(", "))}</td>
          <td>${esc((entity.range || []).map((iri) => labelOf(model, iri, app.lang)).join(", "))}</td>
        </tr>`).join("");
      return `<div style="overflow:auto;height:100%;padding:6px 10px">
        ${table([app.t("label.kind"), app.t("label.label"), "IRI", app.t("label.parents"), app.t("label.domain"), app.t("label.range")], [rows], { empty: app.t("empty.model") })}
        <div class="hint" style="margin-top:6px">${esc(app.t("wb.table_hint"))}</div>
      </div>`;
    },
    matrixBody(app) {
      const model = app.model;
      const classes = Object.values(model.entities).filter((entity) => entity.kind === "class").slice(0, 22);
      const propertyOf = Object.values(model.entities).filter((entity) => entity.kind === "objectProperty");
      const cell = (from, to) => {
        const hits = propertyOf.filter((property) => (property.domain || []).includes(from.iri) && (property.range || []).includes(to.iri));
        return hits.length ? esc(hits.map((property) => labelOf(model, property.iri, app.lang)).join(", ").slice(0, 24)) : "";
      };
      const head = `<tr><th></th>${classes.map((entity) => `<th title="${esc(entity.iri)}">${esc(labelOf(model, entity.iri, app.lang))}</th>`).join("")}</tr>`;
      const rows = classes.map((from) => `<tr><th title="${esc(from.iri)}">${esc(labelOf(model, from.iri, app.lang))}</th>${classes.map((to) => `<td>${cell(from, to)}</td>`).join("")}</tr>`).join("");
      return `<div style="overflow:auto;height:100%;padding:8px"><table class="matrix"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
    },
  },

  extraction: {
    title: "screen.extraction",
    render(app) {
      const result = app.state.extraction;
      const text = app.state.exText || "";
      const found = result ? result.found : [];
      const candidates = result ? result.candidates : [];
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("ex.title"))}</h3><p>${esc(app.t("ex.intro"))}</p>
          <textarea data-act="ex.text" rows="8" style="width:100%" placeholder="${esc(app.t("ex.text"))}" aria-label="${esc(app.t("ex.text"))}">${esc(text)}</textarea>
          <div style="display:flex;gap:8px;margin-top:8px"><button class="primary" data-act="ex.run">${esc(app.t("action.run"))}</button>
          <span class="hint">${esc(app.t("ex.accept_hint"))}</span></div>
        </div>
        ${result ? `<div class="grid">
          <div class="card"><h3>${esc(app.t("ex.found_library"))} — ${fmtNum(found.length)}</h3>
            ${table([app.t("label.label"), app.t("label.kind"), app.t("label.pack")], found.slice(0, 40).map((item) => `<tr><td>${esc(item.label)}</td><td>${pill(item.kind, app)}</td><td>${esc(item.pack)}</td></tr>`), { empty: "—" })}
          </div>
          <div class="card"><h3>${esc(app.t("ex.candidates"))} — ${fmtNum(candidates.length)}</h3>
            ${table([app.t("label.label"), app.t("label.time"), ""], candidates.map((item) => `<tr><td>${esc(item.label)}</td><td>${item.count}</td>
              <td><button data-act="ex.accept" data-label="${esc(item.label)}">${esc(app.t("action.accept"))}</button></td></tr>`), { empty: "—" })}
          </div>
        </div>` : ""}
      </div>`;
    },
  },

  mapping: {
    title: "screen.mapping",
    render(app) {
      const pairs = app.state.mapping || [];
      const options = app.models.map((model) => `<option value="${esc(model.id)}">${esc(model.label)}</option>`).join("");
      const left = app.state.mapLeft || (app.models[0] && app.models[0].id) || "";
      const right = app.state.mapRight || (app.models[1] && app.models[1].id) || "";
      const threshold = app.state.mapThreshold == null ? 0.5 : app.state.mapThreshold;
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("map.title"))}</h3><p>${esc(app.t("map.intro"))}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <label>${esc(app.t("map.left"))} <select data-act="map.left">${options.replace(`value="${left}"`, `value="${left}" selected`)}</select></label>
            <label>${esc(app.t("map.right"))} <select data-act="map.right">${options.replace(`value="${right}"`, `value="${right}" selected`)}</select></label>
            <label>${esc(app.t("map.threshold"))} <input type="range" min="0.3" max="0.9" step="0.05" value="${threshold}" data-act="map.threshold"></label>
            <button class="primary" data-act="map.suggest">${esc(app.t("action.suggest"))}</button>
          </div>
        </div>
        <div class="card"><h3>${esc(app.t("map.pairs"))} — ${fmtNum(pairs.length)}</h3>
          ${table([app.t("map.left"), app.t("map.right"), app.t("label.score"), ""], pairs.map((pair) => `<tr>
            <td>${esc(pair.leftLabel)}</td><td>${esc(pair.rightLabel)}</td><td>${pair.score.toFixed(2)}</td>
            <td><button data-act="map.accept" data-left="${esc(pair.left)}" data-right="${esc(pair.right)}">${esc(app.t("action.accept"))}</button></td>
          </tr>`), { empty: app.t("msg.need_two_models") })}
        </div>
      </div>`;
    },
  },

  validation: {
    title: "screen.validation",
    render(app) {
      if (!app.model) return `<div class="wrap"><div class="card"><p>${esc(app.t("msg.need_model"))}</p></div></div>`;
      const result = validate(app.model, { lang: app.lang });
      const group = app.state.valGroup || "all";
      const list = result.problems.filter((item) => group === "all" || item.group === group);
      const tabs = ["all", "structural", "logical", "constraint", "data"].map((item) => `<button data-act="val.group" data-group="${item}" class="${group === item ? "on" : ""}">${esc(item === "all" ? app.t("label.group") : app.t("val.group." + item))}</button>`).join("");
      const rows = list.map((item) => `<tr><td><span class="badge ${item.severity === "error" ? "err" : "warn"}">${esc(app.t("severity." + item.severity))}</span></td>
        <td class="mono">${esc(item.code)}</td><td>${esc(item.message)}</td>
        <td>${esc(app.model.entities[item.iri] ? labelOf(app.model, item.iri, app.lang) : shortIri(item.iri))}</td>
        <td><button data-act="val.goto" data-iri="${esc(item.iri)}">${esc(app.t("action.goto"))}</button></td></tr>`).join("");
      const score = integrationScore(app.model, result);
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("val.title"))}</h3><p>${esc(app.t("val.intro"))}</p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${tabs}</div>
          <div style="display:flex;gap:16px;flex-wrap:wrap">
            <span class="badge err">${fmtNum(result.counts.error || 0)} ${esc(app.t("label.errors"))}</span>
            <span class="badge warn">${fmtNum(result.counts.warn || 0)} ${esc(app.t("label.warnings"))}</span>
            <span class="badge ok">${esc(app.t("label.score"))}: ${fmtNum(score.total)}/100</span>
          </div>
        </div>
        <div class="card">${table([app.t("label.severity"), app.t("label.code"), app.t("label.message"), app.t("label.elements"), ""], [rows], { empty: app.t("val.ok") })}</div>
      </div>`;
    },
  },

  diff: {
    title: "screen.diff",
    render(app) {
      const snapshots = app.snapshots;
      const base = app.state.diffBase || (snapshots[0] && snapshots[0].id) || "";
      const target = app.state.diffTarget || (snapshots[snapshots.length - 1] && snapshots[snapshots.length - 1].id) || "";
      const options = snapshots.map((item) => `<option value="${esc(item.id)}">${esc(item.at)} · ${esc(item.model.label)}</option>`).join("");
      const result = app.state.diff;
      const rows = result ? [
        ...result.added.map((item) => `<tr><td><span class="badge ok">+</span></td><td>${esc(item.label)}</td><td class="mono">${esc(shortIri(item.iri))}</td><td>—</td></tr>`),
        ...result.removed.map((item) => `<tr><td><span class="badge err">−</span></td><td>${esc(item.label)}</td><td class="mono">${esc(shortIri(item.iri))}</td><td>—</td></tr>`),
        ...result.changed.map((item) => `<tr><td><span class="badge warn">~</span></td><td>${esc(labelOf(app.model || { entities: {} }, item.iri, app.lang))}</td><td class="mono">${esc(shortIri(item.iri))}</td><td>${esc(item.fields.join(", "))}</td></tr>`),
      ].join("") : "";
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("diff.title"))}</h3><p>${esc(app.t("diff.intro"))}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <label>${esc(app.t("diff.base"))} <select data-act="diff.base"><option value="">—</option>${options}<option value="ephemeral" ${base === "ephemeral" ? "selected" : ""}>${esc(app.t("label.model"))}</option></select></label>
            <label>${esc(app.t("diff.target"))} <select data-act="diff.target"><option value="">—</option>${options}<option value="ephemeral" ${target === "ephemeral" ? "selected" : ""}>${esc(app.t("label.model"))}</option></select></label>
            <button class="primary" data-act="diff.run">${esc(app.t("action.run"))}</button>
          </div>
          ${snapshots.length ? "" : `<div class="hint">${esc(app.t("diff.empty"))}</div>`}
        </div>
        ${result ? `<div class="card"><h3>${esc(app.t("label.changes"))}</h3>
          <div style="display:flex;gap:12px;margin-bottom:8px">
            <span class="badge ok">+${result.counts.added}</span><span class="badge err">−${result.counts.removed}</span>
            <span class="badge warn">~${result.counts.changed}</span>
            <span class="pill">${esc(app.t("label.relations"))}: +${result.counts.relationsAdded} / −${result.counts.relationsRemoved}</span>
          </div>
          ${table(["", app.t("label.label"), "IRI", app.t("label.group")], [rows], { empty: "—" })}
        </div>` : ""}
      </div>`;
    },
  },

  export: {
    title: "screen.export",
    render(app) {
      if (!app.model) return `<div class="wrap"><div class="card"><p>${esc(app.t("msg.need_model"))}</p></div></div>`;
      const format = app.state.expFormat || "turtle";
      const formats = ["turtle", "nt", "jsonld", "csv", "md", "project"];
      const preview = app.state.expPreview || "";
      const roundtrip = app.state.roundtrip;
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("exp.title"))}</h3><p>${esc(app.t("exp.intro"))}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            ${formats.map((item) => `<button data-act="exp.format" data-format="${item}" class="${format === item ? "on" : ""}">${esc(app.t("exp.format." + item))}</button>`).join("")}
          </div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
            <button data-act="exp.preview">${esc(app.t("action.preview"))}</button>
            <button class="primary" data-act="exp.download">${esc(app.t("action.download"))}</button>
            <button data-act="exp.roundtrip">${esc(app.t("action.verify"))}</button>
            ${roundtrip ? `<span class="badge ${roundtrip.clean ? "ok" : "err"}">${esc(roundtrip.clean ? app.t("exp.roundtrip_ok") : app.t("exp.roundtrip_loss"))}</span>` : ""}
          </div>
        </div>
        <div class="card"><h3>${esc(app.t("action.preview"))}</h3>
          <pre class="mono" style="max-height:42vh;overflow:auto;white-space:pre-wrap">${esc(preview || "—")}</pre>
        </div>
      </div>`;
    },
  },

  settings: {
    title: "screen.settings",
    render(app) {
      const storage = app.storageInfo();
      const budgets = app.budgets;
      const rows = Object.entries(budgets).map(([name, value]) => `<tr><td>${esc(name)}</td><td>${esc(String(value))}</td></tr>`).join("");
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("set.title"))}</h3>
          <div class="pp-row"><span class="k">${esc(app.t("set.theme"))}</span><span class="v">
            ${THEMES.map((theme) => `<button data-act="set.theme" data-theme="${theme}" class="${app.state.theme === theme ? "on" : ""}">${esc(theme)}</button>`).join(" ")}
          </span></div>
          <div class="pp-row"><span class="k">${esc(app.t("set.lang"))}</span><span class="v">
            <button data-act="set.lang" data-lang="ru" class="${app.lang === "ru" ? "on" : ""}">Русский</button>
            <button data-act="set.lang" data-lang="en" class="${app.lang === "en" ? "on" : ""}">English</button>
          </span></div>
          <div class="pp-row"><span class="k">${esc(app.t("set.storage"))}</span><span class="v">${fmtNum(storage.models)} ${esc(app.t("label.models").toLowerCase())} · ${fmtNum(storage.snapshots)} ${esc(app.t("action.snapshot").toLowerCase())} · ${esc(storage.mode)}</span></div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <button data-act="set.project">${esc(app.t("exp.format.project"))}</button>
            <button class="danger" data-act="set.wipe">${esc(app.t("set.wipe"))}</button>
            <span class="hint">${esc(app.t("set.wipe_hint"))}</span>
          </div>
        </div>
        <div class="card"><h3>${esc(app.t("set.budgets"))}</h3>${table([app.t("label.state"), app.t("label.time")], [rows])}</div>
        <div class="card"><h3>${esc(app.t("set.about"))}</h3>
          <p>UOEE Atlas ${esc(app.version)} · ${esc(app.t("app.title"))}</p>
          <p class="hint">Статическая сборка: ядро исполняется в браузере, данные — в IndexedDB, сеть не используется.</p>
        </div>
      </div>`;
    },
  },

  help: {
    title: "screen.help",
    render(app) {
      const query = norm(app.state.helpQuery || "");
      const topics = app.HELP.filter((topic) => {
        if (!query) return true;
        const text = `${topic.ru.title} ${topic.ru.body} ${topic.en.title} ${topic.en.body}`;
        return norm(text).includes(query);
      });
      const body = topics.map((topic) => `<div class="card" data-act="hp.topic" data-id="${esc(topic.id)}">
        <h3>${esc(topic[app.lang].title)}</h3><p>${esc(topic[app.lang].body)}</p>
        <div class="hint mono">${esc(topic.id)} · ${esc(topic.screen)}</div></div>`).join("");
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("hp.title"))}</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input data-act="hp.search" value="${esc(app.state.helpQuery || "")}" placeholder="${esc(app.t("hp.search_ph"))}" aria-label="${esc(app.t("hp.search_ph"))}" style="min-width:280px">
            <button data-act="hp.context">${esc(app.t("hp.context"))}</button>
            <span class="hint">${fmtNum(topics.length)} / ${fmtNum(app.HELP.length)}</span>
          </div>
        </div>
        ${body || `<div class="empty">${esc(app.t("hp.no_result"))}</div>`}
      </div>`;
    },
  },
};

export function passportHtml(app, iri) {
  const model = app.model;
  if (!model || !iri || !model.entities[iri]) return `<div class="wrap"><div class="empty">${esc(app.t("pp.empty"))}</div></div>`;
  const entity = model.entities[iri];
  const tab = app.state.ppTab || "ident";
  const tabs = ["ident", "definition", "props", "links", "logic", "deps", "provenance", "integration", "validation", "history"];
  const rows = [];
  const row = (label, value) => `<div class="pp-row"><span class="k">${esc(label)}</span><span class="v">${value}</span></div>`;
  if (tab === "ident") {
    rows.push(row("IRI", `<span class="mono">${esc(entity.iri)}</span>`));
    rows.push(row(app.t("label.kind"), pill(entity.kind, app)));
    rows.push(app.state.ppEdit === "label"
      ? `<div class="pp-row"><span class="k">${esc(app.t("label.label"))}</span><span class="v"><input class="inline-edit" data-act="pp.inline_input" value="${esc(app.state.ppDraft ?? labelOf(model, iri, app.lang))}" aria-label="${esc(app.t("label.label"))}"></span></div>`
      : row(app.t("label.label"), esc(labelOf(model, iri, app.lang))));
    rows.push(row(app.t("label.revision"), String(model.revision)));
  } else if (tab === "definition") {
    const ru = loc(entity.comment, "ru");
    const en = loc(entity.comment, "en");
    rows.push(row("RU", esc(ru || "—")));
    rows.push(row("EN", esc(en || "—")));
    rows.push(`<div style="margin-top:6px"><button data-act="pp.edit_comment">✎ ${esc(app.t("action.apply"))}</button></div>`);
  } else if (tab === "props") {
    rows.push(row(app.t("label.domain"), esc((entity.domain || []).map((item) => labelOf(model, item, app.lang)).join(", ") || "—")));
    rows.push(row(app.t("label.range"), esc((entity.range || []).map((item) => labelOf(model, item, app.lang)).join(", ") || "—")));
    rows.push(row(app.t("label.inverse"), esc(entity.inverse ? labelOf(model, entity.inverse, app.lang) : "—")));
  } else if (tab === "links") {
    const relations = model.relations.filter((relation) => relation.s === iri || relation.o === iri).slice(0, 40);
    rows.push(relations.length ? relations.map((relation) => `<div class="pp-row"><span class="k mono">${esc(shortIri(relation.p))}</span>
      <span class="v">${esc(labelOf(model, relation.s, app.lang))} → ${esc(labelOf(model, relation.o, app.lang))}</span></div>`).join("") : row(app.t("label.relations"), "—"));
  } else if (tab === "logic") {
    rows.push(row(app.t("label.parents"), esc((entity.sub || []).map((item) => labelOf(model, item, app.lang)).join(", ") || "—")));
    rows.push(row(app.t("label.disjoint"), esc((entity.disjoint || []).map((item) => labelOf(model, item, app.lang)).join(", ") || "—")));
    const children = Object.values(model.entities).filter((item) => (item.sub || []).includes(iri));
    rows.push(row(app.t("label.children"), esc(children.map((item) => labelOf(model, item.iri, app.lang)).join(", ") || "—")));
  } else if (tab === "deps") {
    const parents = (entity.sub || []).map((item) => labelOf(model, item, app.lang));
    rows.push(row(app.t("label.parents"), esc(parents.join(" → ") || "—")));
    rows.push(row(app.t("label.domain"), esc((entity.domain || []).map((item) => labelOf(model, item, app.lang)).join(", ") || "—")));
  } else if (tab === "provenance") {
    rows.push(row(app.t("label.source"), esc(entity.provenance?.source || model.source)));
    rows.push(row(app.t("label.pack"), esc(entity.provenance?.pack || "—")));
    rows.push(row(app.t("label.model"), esc(model.label)));
  } else if (tab === "integration") {
    const score = integrationScore(model, validate(model, { lang: app.lang }));
    rows.push(row(app.t("label.score"), `${fmtNum(score.total)}/100`));
    rows.push(row(app.t("label.same"), esc((entity.same || []).map((item) => labelOf(model, item, app.lang)).join(", ") || "—")));
  } else if (tab === "validation") {
    const result = validate(model, { lang: app.lang });
    const mine = result.problems.filter((item) => item.iri === iri);
    rows.push(mine.length ? mine.map((item) => `<div class="pp-row"><span class="k mono">${esc(item.code)}</span><span class="v">${esc(item.message)}</span></div>`).join("") : row(app.t("val.ok"), "—"));
  } else if (tab === "history") {
    const history = app.store.history.slice(-12).reverse();
    rows.push(history.length ? history.map((item) => `<div class="pp-row"><span class="k">#${item.seq}</span><span class="v">${esc(item.name)}</span></div>`).join("") : row(app.t("pp.history"), "—"));
  }
  return `<div style="display:flex;flex-direction:column;height:100%">
    <div style="display:flex;align-items:center;gap:6px;padding:8px;border-bottom:1px solid var(--line)">
      <b style="flex:1">${esc(app.t("pp.title"))}</b>
      <button data-act="pp.edit_label" title="${esc(app.t("pp.inline_hint"))}">✎</button>
      <button data-act="pp.delete" class="danger" title="${esc(app.t("action.delete"))}">✕</button>
      <button data-act="pp.close">✕</button>
    </div>
    <div class="tabs" style="display:flex;gap:4px;padding:6px;flex-wrap:wrap;border-bottom:1px solid var(--line)">
      ${tabs.map((item) => `<button data-act="pp.tab" data-tab="${item}" class="${tab === item ? "on" : ""}" style="font-size:11.6px;min-height:26px;padding:2px 8px">${esc(app.t("pp." + item))}</button>`).join("")}
    </div>
    <div style="overflow:auto;padding:8px">${rows.join("")}</div>
  </div>`;
}

export function diffSnapshots(app, base, target) {
  return diffModels(base, target, { lang: app.lang });
}

export { toCsv, toJsonLd, toNTriples, toTurtle, parseRdf, fromTriples, lossReport, buildIndex, extractTerms, validate, integrationScore, similarity };

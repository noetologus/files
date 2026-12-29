/* UOEE Atlas 3.0 — экраны «Атлас знаний» и «Реестр», вкладка «Источники».
   Данные атласа читаются из JSON-блока с id «know-data»
   при первом открытии экрана, поэтому загрузка продукта не ждёт 12 МБ. */
import { esc, fmtNum } from "./10_core.js";
import { buildKnow, knowMarkdown, knowJson, knowPath, knowRows, knowSearch, knowStats, quizAnswerIsRight, quizProgress, sanitizeHtml } from "./86_knowledge.js";
import { parseRdf } from "./20_rdf.js";

const ROW_LIMIT_STEP = 300;

function kindPill(type, app) {
  return `<span class="pill know-type" data-type="${esc(type)}">${esc(app.t("know.type." + type) || type)}</span>`;
}

function knowTree(app, kb) {
  const query = app.state.knowQuery || "";
  const matches = query.trim().length >= 2 ? knowSearch(kb, query, 60) : null;
  const expanded = new Set(app.state.knowExpanded || [kb.root.id]);
  const rows = knowRows(kb, {
    expanded,
    type: app.state.knowType || "",
    group: app.state.knowGroup || "",
    matches: matches ? matches.map((hit) => hit.id) : null,
    limit: matches ? 60 : (app.state.knowLimit || ROW_LIMIT_STEP),
    autoDepth: 0,
  });
  const selected = app.state.knowId || (kb.root && kb.root.id);
  const items = rows.map(({ node, depth, path }) => {
    const kids = kb.children.get(node.id) || [];
    const open = expanded.has(node.id);
    const caret = kids.length
      ? `<button class="know-caret" data-act="know.toggle" data-id="${esc(node.id)}" aria-label="${esc(open ? app.t("know.collapse") : app.t("know.expand"))}">${open ? "▾" : "▸"}</button>`
      : `<span class="know-caret ghost"></span>`;
    const cls = node.id === selected ? "know-row sel" : "know-row";
    return `<div class="${cls}" role="treeitem" aria-selected="${node.id === selected}" tabindex="0" data-act="know.row" data-id="${esc(node.id)}" style="padding-left:${8 + depth * 14}px">
      ${caret}<span class="know-badge" data-type="${esc(node.type)}" title="${esc(app.t("know.type." + node.type) || node.type)}">${esc(node.type)}</span>
      <span class="know-label">${esc(node.label)}</span>${kids.length ? `<span class="know-kids">${kids.length}</span>` : ""}
      ${path ? `<span class="know-path">${esc(path)}</span>` : ""}</div>`;
  }).join("");
  const total = kb.nodes.length;
  const more = !matches && rows.length >= (app.state.knowLimit || ROW_LIMIT_STEP)
    ? `<button data-act="know.more" style="margin:8px 0">${esc(app.t("know.more"))}</button>` : "";
  return `<div class="know-tree" id="know-tree" role="tree" aria-label="${esc(app.t("know.tree"))}">${items || `<div class="empty">${esc(app.t("hp.no_result"))}</div>`}${more}</div>
    <div class="know-count">${esc(app.t("know.shown"))}: ${fmtNum(rows.length)} / ${fmtNum(total)}</div>`;
}

function knowCard(app, kb, id) {
  const node = kb.byId.get(id) || kb.root;
  if (!node) return "";
  const chain = knowPath(kb, node.id);
  const crumbs = chain.map((item, index) => `<span class="crumb" data-act="know.crumb" data-id="${esc(item.id)}">${esc(item.label)}</span>${index < chain.length - 1 ? '<span class="sep">›</span>' : ""}`).join("");
  const kids = kb.children.get(node.id) || [];
  const out = (kb.outLinks.get(node.id) || []).slice(0, 40);
  const incoming = (kb.inLinks.get(node.id) || []).slice(0, 40);
  const linkRow = (link, dir) => {
    const other = dir === "out" ? link.to : link.from;
    const target = kb.byId.get(other);
    const cooc = link.kind === "cooc";
    return `<li><span class="pill ${cooc ? "cooc" : ""}" data-kind="${esc(link.kind)}">${esc(app.t("know.kind." + link.kind) || link.kind)}</span>
      <button class="linkbtn" data-act="know.row" data-id="${esc(other)}">${esc(target ? target.label : other)}</button>
      ${link.weight ? `<span class="hint">${fmtNum(link.weight)}</span>` : ""}</li>`;
  };
  const quizItems = kb.quizByNode.get(node.id) || [];
  const meta = [
    ["know.field.type", app.t("know.type." + node.type) || node.type],
    ["know.field.group", node.group ? (app.t("know.group." + node.group) || node.group) : "—"],
    ["know.field.doc", node.doc || "—"],
    ["know.field.zone", node.zone === 0 || node.zone ? (typeof node.zone === "number" ? `Z-${node.zone}` : node.zone) : "—"],
    ["know.field.time", node.time ? app.t("know.time." + (TIME_CODE[node.time] || node.time)) : "—"],
  ].map(([key, value]) => `<div class="pp-row"><span class="k">${esc(app.t(key))}</span><span class="v">${esc(value)}</span></div>`).join("");
  return `<div class="know-card" data-node="${esc(node.id)}">
    <div class="crumbs" id="know-crumbs">${crumbs}</div>
    <h3 id="know-title">${esc(node.label)}</h3>
    <div class="know-meta">${kindPill(node.type, app)}<span class="hint">${esc(node.id)}</span>${node.nq ? `<span class="pill">${esc(app.t("know.quiz.badge"))}: ${fmtNum(node.nq)}</span>` : ""}</div>
    ${node.html ? `<div class="know-body">${sanitizeHtml(node.html)}</div>` : `<p class="hint">${esc(app.t("know.no_body"))}</p>`}
    <div class="pp-row"><span class="k">${esc(app.t("know.children"))}</span><span class="v">${fmtNum(kids.length)}</span></div>
    <div class="pp-row"><span class="k">${esc(app.t("know.links"))}</span><span class="v">${fmtNum(out.length + incoming.length)}</span></div>
    <details class="know-meta-block"><summary>${esc(app.t("know.passport"))}</summary>${meta}</details>
    ${kids.length ? `<h4>${esc(app.t("know.children"))}</h4><ul class="know-list">${kids.slice(0, 40).map((kid) => `<li><span class="know-badge" data-type="${esc(kid.type)}">${esc(kid.type)}</span><button class="linkbtn" data-act="know.row" data-id="${esc(kid.id)}">${esc(kid.label)}</button>${kb.children.get(kid.id) ? `<span class="hint">${kb.children.get(kid.id).length}</span>` : ""}</li>`).join("")}</ul>` : ""}
    ${out.length ? `<h4>${esc(app.t("know.out_links"))}</h4><ul class="know-list">${out.map((link) => linkRow(link, "out")).join("")}</ul>` : ""}
    ${incoming.length ? `<h4>${esc(app.t("know.in_links"))}</h4><ul class="know-list">${incoming.map((link) => linkRow(link, "in")).join("")}</ul>` : ""}
    ${quizItems.length ? `<div class="know-quiz-teaser"><button class="primary" data-act="know.quiz.start" data-node="${esc(node.id)}">${esc(app.t("know.quiz.from_node"))} · ${fmtNum(quizItems.length)}</button></div>` : ""}
    <div class="know-actions">
      <button data-act="know.export.md" data-id="${esc(node.id)}">${esc(app.t("know.export.md"))}</button>
      <button data-act="know.export.json" data-id="${esc(node.id)}">${esc(app.t("know.export.json"))}</button>
      <button data-act="know.expand_all" data-id="${esc(node.id)}">${esc(app.t("know.expand"))}</button>
    </div>
  </div>`;
}

function knowQuizPanel(app, kb) {
  const quiz = app.state.quiz || {};
  const done = quiz.done || {};
  const progress = quizProgress(kb, done);
  const item = quiz.id ? kb.quiz.find((q) => q.id === quiz.id) : null;
  const head = `<div class="know-quiz-head"><h3>${esc(app.t("know.quiz.title"))}</h3>
    <span class="hint">${fmtNum(progress.answered)} / ${fmtNum(progress.total)} · ${progress.percent}%</span>
    <button data-act="know.quiz.reset">${esc(app.t("know.quiz.reset"))}</button></div>
    <div class="progbar"><i style="width:${progress.percent}%"></i></div>`;
  if (!item) {
    return `<div class="know-card">${head}<p>${esc(app.t("know.quiz.intro"))}</p>
      <button class="primary" data-act="know.quiz.next">${esc(app.t("know.quiz.start"))}</button></div>`;
  }
  const options = (item.options || []).map((option, index) => {
    const picked = quiz.answer === option;
    const right = quiz.feedback && option === item.answer;
    const wrong = quiz.feedback && picked && option !== item.answer;
    const cls = right ? "ok" : wrong ? "bad" : picked ? "picked" : "";
    return `<button class="quiz-option ${cls}" data-act="know.quiz.answer" data-value="${esc(option)}">${index + 1}. ${esc(option)}</button>`;
  }).join("");
  const open = item.kind !== "choice"
    ? `<textarea data-act="know.quiz.text" rows="3" style="width:100%" placeholder="${esc(app.t("know.quiz.answer_ph"))}">${esc(quiz.answer || "")}</textarea>
       <button data-act="know.quiz.check">${esc(app.t("know.quiz.check"))}</button>` : "";
  return `<div class="know-card" id="quiz-card" data-question="${esc(item.id)}">${head}
    <p class="quiz-q"><b>${esc(item.id)}</b> · ${esc(item.q)}</p>
    <div class="quiz-options">${options}${open}</div>
    ${quiz.feedback ? `<div class="quiz-feedback ${quiz.feedback === "right" ? "ok" : "bad"}">${esc(quiz.feedback === "right" ? app.t("know.quiz.right") : app.t("know.quiz.wrong"))}
      ${item.answer ? ` · ${esc(app.t("know.quiz.answer"))}: <b>${esc(item.answer)}</b>` : ""}
      ${item.explanation ? `<div class="hint">${esc(item.explanation)}</div>` : ""}</div>` : ""}
    <div class="know-actions"><button class="primary" data-act="know.quiz.next">${esc(app.t("know.quiz.next"))}</button>
      <button data-act="know.quiz.close">${esc(app.t("know.close"))}</button></div>
  </div>`;
}

const TIME_CODE = { l: "timeless", p: "periodic", s: "stage", e: "event" };

export const SCREENS_KNOW = {
  know: {
    title: "screen.know",
    render(app) {
      const kb = app.knowledge();
      if (!kb) return `<div class="wrap"><div class="card"><h3>${esc(app.t("know.title"))}</h3><p>${esc(app.t("know.loading"))}</p></div></div>`;
      const stats = knowStats(kb);
      const types = Object.keys(stats.byType).sort((a, b) => stats.byType[b] - stats.byType[a]);
      const groups = ["head", "fact", "quote", "row", "atom", "quiz", "serv", "method"];
      const typeOptions = [`<option value="">${esc(app.t("know.all_types"))}</option>`]
        .concat(types.map((type) => `<option value="${esc(type)}" ${app.state.knowType === type ? "selected" : ""}>${esc(app.t("know.type." + type) || type)} · ${fmtNum(stats.byType[type])}</option>`)).join("");
      const groupOptions = [`<option value="">${esc(app.t("know.all_groups"))}</option>`]
        .concat(groups.map((group) => `<option value="${esc(group)}" ${app.state.knowGroup === group ? "selected" : ""}>${esc(app.t("know.group." + group) || group)}</option>`)).join("");
      const card = app.state.quizOpen ? knowQuizPanel(app, kb) : knowCard(app, kb, app.state.knowId || (kb.root && kb.root.id));
      return `<div class="know-wrap">
        <aside class="know-side">
          <div class="know-tools">
            <input data-act="know.search" value="${esc(app.state.knowQuery || "")}" placeholder="${esc(app.t("know.search_ph"))}" aria-label="${esc(app.t("know.search_ph"))}">
            <div class="know-filters">
              <select data-act="know.filter" data-field="type" aria-label="${esc(app.t("know.field.type"))}">${typeOptions}</select>
              <select data-act="know.filter" data-field="group" aria-label="${esc(app.t("know.field.group"))}">${groupOptions}</select>
            </div>
            <div class="know-filters"><button data-act="know.quiz.next" class="primary">${esc(app.t("know.quiz.title"))}</button>
              <button data-act="know.quiz.start">${esc(app.t("know.quiz.from_node"))}</button></div>
            <div class="know-stats hint" title="${esc(app.t("know.links_total"))}: ${fmtNum(stats.links)}">${fmtNum(stats.nodes)} ${esc(app.t("know.nodes"))} · ${fmtNum(stats.semantic)} ${esc(app.t("know.links_sem"))} · ${fmtNum(stats.leaves)} ${esc(app.t("know.leaves"))}</div>
          </div>
          ${knowTree(app, kb)}
        </aside>
        <section class="know-main">${card}</section>
      </div>`;
    },
  },
  registry: {
    title: "screen.registry",
    render(app) {
      const data = app.registry();
      const items = (data && data.items) || [];
      const clause = app.state.regClause || "";
      const model = app.state.regModel || "";
      const query = (app.state.regQuery || "").toLowerCase();
      const clauses = [...new Set(items.map((item) => item.clause).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
      const models = [...new Set(items.map((item) => item.model).filter(Boolean))].sort();
      const filtered = items.filter((item) => (!clause || item.clause === clause) && (!model || item.model === model) && (!query || item.text.toLowerCase().includes(query) || item.id.toLowerCase().includes(query)));
      const limit = app.state.regLimit || 200;
      const rows = filtered.slice(0, limit).map((item) => `<tr><td class="mono">${esc(item.id)}</td><td>${esc(item.clause || "—")}</td><td>${esc(item.model || "—")}</td><td>${esc(item.text)}</td></tr>`).join("");
      const byClause = {};
      for (const item of items) byClause[item.clause || "—"] = (byClause[item.clause || "—"] || 0) + 1;
      const top = Object.entries(byClause).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const summary = top.map(([key, count]) => `<tr><td>${esc(key)}</td><td>${fmtNum(count)}</td><td><button class="linkbtn" data-act="registry.clause" data-clause="${esc(key)}">${esc(app.t("registry.filter"))}</button></td></tr>`).join("");
      return `<div class="wrap">
        <div class="card"><h3>${esc(app.t("registry.title"))}</h3><p>${esc(app.t("registry.intro"))}</p>
          <div class="know-filters">
            <input data-act="registry.search" value="${esc(app.state.regQuery || "")}" placeholder="${esc(app.t("registry.search_ph"))}" aria-label="${esc(app.t("registry.search_ph"))}">
            <select data-act="registry.filter" data-field="clause" aria-label="${esc(app.t("registry.clause"))}"><option value="">${esc(app.t("registry.all_clauses"))}</option>${clauses.map((item) => `<option value="${esc(item)}" ${item === clause ? "selected" : ""}>${esc(item)}</option>`).join("")}</select>
            <select data-act="registry.filter" data-field="model" aria-label="${esc(app.t("registry.model"))}"><option value="">${esc(app.t("registry.all_models"))}</option>${models.map((item) => `<option value="${esc(item)}" ${item === model ? "selected" : ""}>${esc(item)}</option>`).join("")}</select>
            <span class="hint">${esc(app.t("registry.shown"))}: ${fmtNum(Math.min(limit, filtered.length))} / ${fmtNum(filtered.length)}</span>
          </div>
        </div>
        <div class="grid">
          <div class="card"><h3>${esc(app.t("registry.summary"))}</h3>
            <table><thead><tr><th>${esc(app.t("registry.clause"))}</th><th>${esc(app.t("registry.count"))}</th><th></th></tr></thead><tbody>${summary}</tbody></table>
          </div>
          <div class="card"><h3>${esc(app.t("registry.findings"))}</h3>
            <table><thead><tr><th>ID</th><th>${esc(app.t("registry.clause"))}</th><th>${esc(app.t("registry.model"))}</th><th>${esc(app.t("registry.text"))}</th></tr></thead><tbody>${rows}</tbody></table>
            ${filtered.length > limit ? `<button data-act="registry.more" style="margin-top:8px">${esc(app.t("know.more"))}</button>` : ""}
          </div>
        </div>
      </div>`;
    },
  },
};

export function sourcesPanel(app) {
  const data = app.sources();
  const list = (data && data.sources) || [];
  const query = (app.state.srcQuery || "").toLowerCase();
  const filtered = list.filter((item) => !query || item.name.toLowerCase().includes(query) || item.id.includes(query) || (item.desc || "").toLowerCase().includes(query));
  const cards = filtered.map((item) => {
    const files = item.files.map((file) => `<li><span class="mono">${esc(file.name)}</span>
      <span class="pill">${esc(file.fmt)}</span><span class="hint">${fmtNum(file.content.length)} ${esc(app.t("src.chars"))}</span>
      <button class="linkbtn" data-act="sources.download" data-source="${esc(item.id)}" data-file="${esc(file.name)}">${esc(app.t("src.download"))}</button>
      <button class="linkbtn" data-act="sources.open" data-source="${esc(item.id)}" data-file="${esc(file.name)}">${esc(app.t("src.open"))}</button></li>`).join("");
    return `<div class="card"><h3>${esc(item.name)}</h3><p>${esc(item.desc)}</p>
      <div class="pp-row"><span class="k">${esc(app.t("src.family"))}</span><span class="v">${esc(item.family)}</span></div>
      <div class="pp-row"><span class="k">${esc(app.t("src.license"))}</span><span class="v">${esc(item.license)}</span></div>
      <div class="pp-row"><span class="k">${esc(app.t("src.domain"))}</span><span class="v">${esc(item.domain)}</span></div>
      <ul class="know-list">${files}</ul></div>`;
  }).join("");
  return `<div class="card"><h3>${esc(app.t("src.title"))}</h3><p>${esc(app.t("src.intro"))}</p>
      <div class="know-filters"><input data-act="sources.search" value="${esc(app.state.srcQuery || "")}" placeholder="${esc(app.t("src.search_ph"))}" aria-label="${esc(app.t("src.search_ph"))}">
      <span class="hint">${fmtNum(list.length)} ${esc(app.t("src.count"))} · ${fmtNum(list.reduce((sum, item) => sum + item.files.length, 0))} ${esc(app.t("src.files"))}</span></div></div>
    <div class="grid">${cards || `<div class="empty">${esc(app.t("hp.no_result"))}</div>`}</div>`;
}

function fileOf(app, sourceId, fileName) {
  const data = app.sources();
  const source = ((data && data.sources) || []).find((item) => item.id === sourceId);
  if (!source) return null;
  const file = source.files.find((entry) => entry.name === fileName);
  return file ? { source, file } : null;
}

export const KNOW_ACTS = {
  "know.search"(event, element) {
    const caret = element.selectionStart;
    this.state.knowQuery = element.value;
    this.state.knowLimit = ROW_LIMIT_STEP;
    this.renderScreen();
    const next = document.querySelector('[data-act="know.search"]');
    if (next) { next.focus(); try { next.setSelectionRange(caret, caret); } catch (error) { /* поле без выделения */ } }
  },
  "know.filter"(event, element) {
    if (element.dataset.field === "type") this.state.knowType = element.value;
    else this.state.knowGroup = element.value;
    this.state.knowLimit = ROW_LIMIT_STEP;
    this.render();
  },
  "know.toggle"(event, element) {
    event.stopPropagation();
    const id = element.dataset.id;
    const expanded = new Set(this.state.knowExpanded || []);
    if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
    this.state.knowExpanded = [...expanded];
    this.render();
  },
  "know.row"(event, element) {
    event.stopPropagation();
    this.state.knowId = element.dataset.id;
    this.state.quizOpen = false;
    this.render();
    this.scheduleSave();
  },
  "know.crumb"(event, element) {
    this.state.knowId = element.dataset.id;
    this.state.quizOpen = false;
    this.render();
  },
  "know.more"() {
    this.state.knowLimit = (this.state.knowLimit || ROW_LIMIT_STEP) + ROW_LIMIT_STEP;
    this.render();
  },
  "know.expand_all"(event, element) {
    const expanded = new Set(this.state.knowExpanded || []);
    expanded.add(element.dataset.id);
    this.state.knowExpanded = [...expanded];
    this.state.knowLimit = (this.state.knowLimit || ROW_LIMIT_STEP) + ROW_LIMIT_STEP;
    this.render();
  },
  "know.export.md"(event, element) {
    const kb = this.knowledge();
    if (!kb) return;
    const id = element.dataset.id;
    this.download(`atlas-branch-${id}.md`, knowMarkdown(kb, id), "text/markdown");
    this.toast(this.t("know.export.done"), "info");
  },
  "know.export.json"(event, element) {
    const kb = this.knowledge();
    if (!kb) return;
    const id = element.dataset.id;
    this.download(`atlas-branch-${id}.json`, JSON.stringify(knowJson(kb, id), null, 2), "application/json");
    this.toast(this.t("know.export.done"), "info");
  },
  "know.quiz.start"(event, element) {
    const kb = this.knowledge();
    if (!kb) return;
    const nodeId = element.dataset.node;
    const item = nodeId ? (kb.quizByNode.get(nodeId) || [])[0] : null;
    this.state.quiz = { ...(this.state.quiz || {}), id: item ? item.id : null, answer: "", feedback: "", done: (this.state.quiz || {}).done || {} };
    this.state.quizOpen = true;
    if (!item) KNOW_ACTS["know.quiz.next"].call(this);
    else this.render();
  },
  "know.quiz.next"() {
    const kb = this.knowledge();
    if (!kb) return;
    const done = (this.state.quiz && this.state.quiz.done) || {};
    const item = kb.quiz.find((q) => !done[q.id]) || kb.quiz[0];
    this.state.quiz = { ...(this.state.quiz || {}), id: item ? item.id : null, answer: "", feedback: "", done };
    this.state.quizOpen = true;
    this.render();
    this.scheduleSave();
  },
  "know.quiz.answer"(event, element) {
    this.state.quiz = { ...(this.state.quiz || {}), answer: element.dataset.value };
    KNOW_ACTS["know.quiz.check"].call(this);
  },
  "know.quiz.check"() {
    const kb = this.knowledge();
    if (!kb) return;
    const quiz = this.state.quiz || {};
    const item = kb.quiz.find((q) => q.id === quiz.id);
    if (!item) return;
    const right = quizAnswerIsRight(item, quiz.answer);
    const done = { ...(quiz.done || {}) };
    if (right) done[item.id] = true;
    this.state.quiz = { ...quiz, feedback: right ? "right" : "wrong", done };
    this.render();
    this.scheduleSave();
  },
  "know.quiz.text"(event, element) {
    this.state.quiz = { ...(this.state.quiz || {}), answer: element.value };
  },
  "know.quiz.reset"() {
    this.state.quiz = { id: null, answer: "", feedback: "", done: {} };
    this.state.quizOpen = true;
    this.render();
    this.scheduleSave();
  },
  "know.quiz.close"() {
    this.state.quizOpen = false;
    this.render();
  },
};

Object.assign(KNOW_ACTS, {
  "registry.search"(event, element) {
    const caret = element.selectionStart;
    this.state.regQuery = element.value;
    this.state.regLimit = 200;
    this.renderScreen();
    const next = document.querySelector('[data-act="registry.search"]');
    if (next) { next.focus(); try { next.setSelectionRange(caret, caret); } catch (error) { /* поле без выделения */ } }
  },
  "registry.filter"(event, element) {
    if (element.dataset.field === "clause") this.state.regClause = element.value;
    else this.state.regModel = element.value;
    this.state.regLimit = 200;
    this.render();
  },
  "registry.clause"(event, element) {
    this.state.regClause = element.dataset.clause;
    this.state.regLimit = 200;
    this.render();
  },
  "registry.more"() {
    this.state.regLimit = (this.state.regLimit || 200) + 200;
    this.render();
  },
  "library.tab"(event, element) {
    this.state.libraryTab = element.dataset.tab || "packs";
    this.render();
  },
  "sources.search"(event, element) {
    const caret = element.selectionStart;
    this.state.srcQuery = element.value;
    this.renderScreen();
    const next = document.querySelector('[data-act="sources.search"]');
    if (next) { next.focus(); try { next.setSelectionRange(caret, caret); } catch (error) { /* поле без выделения */ } }
  },
  "sources.download"(event, element) {
    const found = fileOf(this, element.dataset.source, element.dataset.file);
    if (!found) return;
    this.download(found.file.name, found.file.content, "text/plain");
    this.toast(this.t("src.downloaded"), "info");
  },
  "sources.open"(event, element) {
    const found = fileOf(this, element.dataset.source, element.dataset.file);
    if (!found) return;
    const fmt = String(found.file.fmt || "").toLowerCase();
    const supported = ["turtle", "ttl", "ntriples", "nt", "jsonld"].includes(fmt);
    if (!supported) {
      this.state.lastSourceError = { code: "E-FORMAT", fmt, file: found.file.name };
      this.toast(`${this.t("src.unsupported")}: ${fmt}`, "warn");
      return;
    }
    const parsed = parseRdf(found.file.content, { format: fmt === "jsonld" ? "jsonld" : "turtle" });
    this.state.importText = found.file.content;
    this.state.lastImport = { triples: parsed.triples.length, entities: new Set(parsed.triples.map((t) => t.s)).size, format: parsed.format, loss: parsed.loss || {}, errors: parsed.errors || [] };
    this.toast(`${this.t("src.opened")}: ${parsed.triples.length}`, "info");
    this.go("import");
  },
});

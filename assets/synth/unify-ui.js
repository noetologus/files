/* U3VE v21 · unifier panel (TZ V20 §3) — «Единая система из банка формул».
   Presentation only: U3VE.Unify owns every number in the tables below, U3VE.Problem owns
   every solution. This file never assembles a system and never solves one — a second copy of
   either rule is what INV-3 forbids. No fetch, no clock, no eval, no random: the panel is a
   pure function of (payload, index sets, value bank), so the node gate can reproduce, line by
   line, everything the browser shows. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var S = function (id) { return document.getElementById(id); };
  var STR = {
    en: {
      lead: "The bank holds an objective here, a row there, and a number somewhere else. The unifier glues the scattered records into ONE system per connected cluster and solves it with the same engine — it never merges two unrelated problems and never averages two objectives.",
      empty: "No atlas payload is loaded in this page.",
      nolayer: "unifier module is not loaded",
      nosys: "No system could be assembled: every form is refused below, with its cause named.",
      system: "System", dir: "Dir", status: "Status", objective: "Objective", rows: "Rows",
      cols: "Cols", comp: "Comp", shared: "Shared", tight: "Tight shadows", needs: "Needs",
      head: "Unified systems from the formula bank", statusWord: "systems",
      copied: "system report copied", copyFail: "clipboard unavailable",
      coverage: "rows read + refused + orphan + contradiction + value = rows total",
      cov: ["rows", "read", "refused", "orphan", "contradictions", "values"],
      refusedHead: "Refused (named, never dropped)", orphanHead: "Orphan rows (no goal shares their symbols)",
      contradictionHead: "Contradictions (both rows left the system)",
      cause: "Cause", why: "Why", tex: "Text",
      solveNote: "Solved only by U3VE.Problem.solveProblem; the layer owns no solver and no name canon.",
      overflow: "systems beyond the cap — listed, not swallowed"
    },
    ru: {
      lead: "В банке цель лежит здесь, строка там, число — в третьем месте. Унификатор склеивает разрозненные записи в ОДНУ систему на связный кластер и решает её тем же движком: несвязные задачи не сливаются, две цели не усредняются.",
      empty: "В этой странице нет payload атласа.",
      nolayer: "модуль унификатора не загружен",
      nosys: "Ни одна система не собралась: каждая форма отказана ниже с названной причиной.",
      system: "Система", dir: "Напр.", status: "Статус", objective: "Цель", rows: "Строки",
      cols: "Столбцы", comp: "Компон.", shared: "Общие", tight: "Активные тени", needs: "Нужно",
      head: "Единые системы из банка формул", statusWord: "систем",
      copied: "отчёт о системах скопирован", copyFail: "буфер недоступен",
      coverage: "прочитано + отказ + сироты + противоречия + числа = все строки",
      cov: ["строк", "прочитано", "отказ", "сирот", "противоречий", "чисел"],
      refusedHead: "Отказы (названы, ничего не выброшено молча)", orphanHead: "Строки-сироты (цель не делит с ними символы)",
      contradictionHead: "Противоречия (обе строки вне системы)",
      cause: "Причина", why: "Почему", tex: "Текст",
      solveNote: "Решает только U3VE.Problem.solveProblem: у слоя нет ни своего решателя, ни своей канонизации имён.",
      overflow: "систем сверх лимита — перечислены, а не проглочены"
    }
  };
  function lang() { var l = (document.documentElement && document.documentElement.lang || "").slice(0, 2).toLowerCase(); return STR[l] ? l : "en"; }
  function T() { return STR[lang()]; }
  function esc(x) { return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var clip = function (s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, clip.n); };
  clip.n = 110;

  /* Источник данных — тот же, что у соседней панели problem-ui: payload атласа.
     Индексные множества и банк чисел берутся из payload, если он их несёт
     (payload.index_sets / payload.value_bank); ничего не выдумывается (INV-1):
     пустой список множеств — честное «без размерностей», и система откажется
     с названным индексом, а не молча сократится. */
  function payload() {
    if (global.U3VE_ATLAS && global.U3VE_ATLAS.payload) return global.U3VE_ATLAS.payload;
    if (U.AtlasPayload && U.AtlasPayload.get) { try { return U.AtlasPayload.clone(); } catch (e) { return U.AtlasPayload.get(); } }
    return null;
  }
  function opts(pl) {
    var ix = pl && (pl.index_sets || pl.indexSets);
    return pack(ix && typeof ix === "object" ? { indexSets: ix, bank: pl.value_bank || pl.values || null }
      : { bank: pl.value_bank || pl.values || null });
  }
  function pack(o) { var k = Object.keys(o).sort(), out = {}; k.forEach(function (x) { out[x] = o[x]; }); return out; }

  function sysTable(systems) {
    var t = T();
    if (!systems.length) return '<p class="synth-empty">' + esc(t.nosys) + "</p>";
    var body = systems.map(function (s) {
      var needs = (s.needs || []).slice(0, 6).map(function (n) { return n.name; }).join(", ");
      return "<tr><td>" + esc(s.id) + "</td><td>" + esc(s.direction) + "</td><td>" + esc(s.status) + "</td>" +
        "<td><code>" + esc(clip(s.objective)) + "</code></td><td>" + s.rows_used + "</td>" +
        "<td>" + s.columns + "</td><td>" + s.components + "</td>" +
        "<td>" + (s.shared ? s.shared_rows : 0) + "</td>" +
        "<td>" + s.duals_nonzero_count + (s.duals_nonzero.length ? " (" + esc(clip(s.duals_nonzero[0].dual)) + ")" : "") + "</td>" +
        "<td>" + (needs ? esc(needs) : "—") + "</td></tr>";
    }).join("");
    return '<div class="synth-table-wrap"><table class="problem-table"><thead><tr>' +
      [t.system, t.dir, t.status, t.objective, t.rows, t.cols, t.comp, t.shared, t.tight, t.needs]
        .map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + body + "</tbody></table></div>";
  }
  function causeTable(list, head) {
    if (!list.length) return "";
    var t = T();
    return "<p class=\"synth-note\">" + esc(head) + "</p>" +
      '<div class="synth-table-wrap"><table class="problem-table"><thead><tr>' +
      [t.cause, t.tex, t.why].map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + list.map(function (r) {
        return "<tr><td>" + esc(r.kind_of ? r.kind_of + ":" + r.cause : r.cause) + "</td><td><code>" +
          esc(clip(r.tex)) + "</code></td><td>" + esc(clip(r.why)) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  function render(rep) {
    var host = S("unify-report"); if (!host) return;
    var t = T();
    if (!rep) { host.innerHTML = '<p class="synth-empty">' + esc(t.empty) + "</p>"; return; }
    var c = rep.coverage;
    var cov = [["rows_total", 0], ["rows_read", 1], ["rows_refused", 2], ["rows_orphan", 3],
      ["rows_contradiction", 4], ["rows_value", 5]].map(function (pair) {
        return c[pair[0]] + " " + t.cov[pair[1]];
      }).join(" · ");
    host.innerHTML = '<p class="synth-note">' + esc(t.lead) + "</p>" + sysTable(rep.systems) +
      '<p class="synth-note">' + esc(cov) + " → " + esc(t.coverage) + " (" + c.percent + "%)</p>" +
      causeTable(rep.refused.slice(0, 12), t.refusedHead) +
      causeTable(rep.orphan_rows.slice(0, 8), t.orphanHead) +
      causeTable(rep.contradictions, t.contradictionHead) +
      (rep.overflow.length ? '<p class="synth-note">' + rep.overflow.length + " " + t.overflow + "</p>" : "") +
      '<p class="synth-note">' + esc(t.solveNote) + "</p>";
  }
  function run() {
    var host = S("unify-report"), Un = U.Unify, pl = payload();
    if (!host) return null;
    if (!Un) { host.innerHTML = '<p class="synth-diag error">' + esc(T().nolayer) + "</p>"; return null; }
    if (!pl) { render(null); return null; }
    var rep = Un.unify(pl, opts(pl));
    U.UnifyUI.last = rep; render(rep);
    var st = S("unify-status"); if (st) st.textContent = rep.systems.length + " " + T().statusWord;
    return rep;
  }
  function copy() {
    var rep = U.UnifyUI.last, st = S("unify-status");
    if (!rep) return;
    var txt = JSON.stringify(rep, null, 2);
    if (!navigator.clipboard) { if (st) st.textContent = T().copyFail; return; }
    navigator.clipboard.writeText(txt).then(function () { if (st) st.textContent = T().copied; },
      function () { if (st) st.textContent = T().copyFail; });
  }
  function init() {
    var b = S("unify-run"), c = S("unify-copy");
    if (b) b.addEventListener("click", run);
    if (c) c.addEventListener("click", copy);
  }
  U.UnifyUI = { run: run, render: render, copy: copy, last: null };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof window !== "undefined" ? window : globalThis);

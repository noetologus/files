/* U3VE v17 · problem compiler panel — the compiled forms, rendered next to the refusal.
   Presentation only: U.Problem.compileCorpus owns every number; this file owns escaping and
   the one-click copy. No fetch, no clock, no eval. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var S = function (id) { return document.getElementById(id); };
  var STR = {
    en: {
      lead: "A decision problem is compiled, not parsed as an equation. Each form below names its kind, the rows read, and every index a caller must size. A refusal is a fact request, not a parser error.",
      empty: "No atlas payload is loaded in this page.",
      none: "No decision statement (objective + literal s.t.) was found in the payload.",
      form: "Form", kind: "Kind", rows: "Rows", read: "Read", refused: "Refused", unsized: "Needs", causes: "Causes",
      status: "forms", copied: "report copied", copyFail: "clipboard unavailable", head: "Compiled decision forms",
      note: "Rows read + refused = rows. No index is invented; supply `indexSets.<letter>` from a raw record."
    },
    ru: {
      lead: "Задача решения компилируется, а не парсится как уравнение. Для каждой формы ниже: класс, прочитанные строки и каждый индекс, который нужно задать. Отказ — это запрос факта, а не ошибка парсера.",
      empty: "В этой странице нет payload атласа.",
      none: "В payload не найдено ни одной постановки (цель + явное s.t.).",
      form: "Форма", kind: "Класс", rows: "Строки", read: "Прочитано", refused: "Отказ", unsized: "Нужно", causes: "Причины",
      status: "форм", copied: "отчёт скопирован", copyFail: "буфер недоступен", head: "Скомпилированные формы",
      note: "Прочитано + отказ = строки. Ни один индекс не выдуман; задайте `indexSets.<буква>` из сырой записи."
    }
  };
  function lang() { var l = (document.documentElement && document.documentElement.lang || "").slice(0, 2).toLowerCase(); return STR[l] ? l : "en"; }
  function T() { return STR[lang()]; }
  function esc(x) { return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function payload() {
    if (global.U3VE_ATLAS && global.U3VE_ATLAS.payload) return global.U3VE_ATLAS.payload;
    if (U.AtlasPayload && U.AtlasPayload.get) { try { return U.AtlasPayload.clone(); } catch (e) { return U.AtlasPayload.get(); } }
    return null;
  }
  function render(rep) {
    var host = S("problem-report"); if (!host) return;
    var t = T();
    if (!rep) { host.innerHTML = '<p class="synth-empty">' + esc(t.empty) + "</p>"; return; }
    if (!rep.forms.length) { host.innerHTML = '<p class="synth-empty">' + esc(t.none) + "</p>"; return; }
    var rows = rep.forms.map(function (f, i) {
      return "<tr><td>#" + (i + 1) + "</td><td><code>" + esc(f.form.slice(0, 86)) + "</code></td>" +
        "<td>" + esc(f.kind) + "</td><td>" + f.rows + "</td><td>" + f.read + "</td><td>" + f.refused + "</td>" +
        "<td>" + (f.unsized.length ? f.unsized.map(esc).join(", ") : "—") + "</td>" +
        "<td>" + (Object.keys(f.causes).length ? Object.keys(f.causes).sort().map(function (k) { return esc(k) + ":" + f.causes[k]; }).join(", ") : "—") + "</td></tr>";
    }).join("");
    host.innerHTML = '<p class="synth-note">' + esc(t.lead) + "</p>" +
      '<div class="synth-table-wrap"><table class="problem-table"><thead><tr>' +
      ["#", t.form, t.kind, t.rows, t.read, t.refused, t.unsized, t.causes].map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>" +
      '<p class="synth-note">' + esc(rep.headline) + " · " + esc(t.note) + "</p>" +
      '<p class="synth-note">' + esc((rep.counts.nodes_with_statement || 0) + " узл. с постановкой из " +
        rep.counts.nodes_scanned + " (coverage " + rep.coverage + "%), " + rep.counts.forms +
        " форм (diversity " + rep.diversity + "%), доводок до класса: " +
        (rep.counts.kinds_resolved || 0)) + "</p>";
  }
  function run() {
    var host = S("problem-report"), P = U.Problem, pl = payload();
    if (!host) return null;
    if (!P) { host.innerHTML = '<p class="synth-diag error">problem compiler is not loaded</p>'; return null; }
    if (!pl) { render(null); return null; }
    var rep = P.compileCorpus(pl, { indexSets: {} });
    U.ProblemUI.last = rep; render(rep);
    var st = S("problem-status"); if (st) st.textContent = rep.counts.forms + " " + T().status;
    return rep;
  }
  function copy() {
    var rep = U.ProblemUI.last, st = S("problem-status");
    if (!rep) return;
    var txt = JSON.stringify(rep, null, 2);
    if (!navigator.clipboard) { if (st) st.textContent = T().copyFail; return; }
    navigator.clipboard.writeText(txt).then(function () { if (st) st.textContent = T().copied; }, function () { if (st) st.textContent = T().copyFail; });
  }
  function init() {
    var b = S("problem-run"), c = S("problem-copy");
    if (b) b.addEventListener("click", run);
    if (c) c.addEventListener("click", copy);
  }
  U.ProblemUI = { run: run, render: render, copy: copy, last: null };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof window !== "undefined" ? window : globalThis);

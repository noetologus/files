/* U3VE v17 · gap panel — the demand list, rendered where the refusal was produced
   assets/gaps/panel.js

   The atlas-system panel already tells the user HOW MANY systems the atlas decomposes into and which
   rows it refused. This panel answers the only question that makes that information usable: WHAT EXACTLY
   DO I HAVE TO BRING so that a refused form becomes solvable — and what will it be worth. It renders the
   census from assets/gaps/census.js over the shipped corpus table (data/gaps/fr-problem-forms.json).

   Three rules, each guarding a defect this product has already had:

   1 · A claim needs provenance. Only a demand classified `derived` (a raw record states it) is printed
      with a yield number. Demands measured on a fabricated axis are printed as refusals with the
      measurement that condemns them ({t=24} → rows 6 with ISO labels vs 78 with 1..24), because that
      comparison is itself the finding: the metric measures how the caller typed the axis.
   2 · Strings live here, not in 29 locale files. Same convention as assets/synth/binding-ui.js:
      a self-contained locale table keeps i18n parity untouched, so a new panel cannot desync locales.
   3 · No fetch, no clock, no eval. The payload is read from what the page already has. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var S = function (id) { return document.getElementById(id); };
  var SCHEMA = "u3ve.gapspanel/1.0";

  var STR = {
    ru: {
      head: "Требуется, чтобы решить",
      lead: "Отказ — это не ошибка парсера, а отсутствующий факт. Ниже — что именно нужно принести, для каких форм и что это изменит. Числа взяты из замера, ни одно не додумано.",
      question: "Вопрос",
      value: "Эффект",
      format: "Форма ответа",
      status_derived: "измерено и обосновано",
      status_invented: "ось изобретена — публикуется как отказ",
      status_unsourceable: "источника нет ни в одном dump",
      none: "Нет неизмеренных требований: атлас не на что спрашивать.",
      claim_note: "Единственный запрос, ответ на который обязан поднять yield предсказуемо.",
      degrade: "Добавление этой оси измеренно ХУДШАЕТ чтение (§6.6).",
      collision: "Буква занята функциональным символом в той же форме.",
      table_head: ["Буква", "Формы", "Строки", "Один сам по себе", "Также нужно", "Статус"],
      source: "Источник данных",
      copied: "Список спроса скопирован",
      ask_label: "ответ", proof_label: "доказательство",
    },
    en: {
      head: "Needed to decide",
      lead: "A refusal is not a parser bug, it is a missing fact. Below: exactly what to bring, for which forms, and what it changes. Every number comes from a measurement; none is invented.",
      question: "Question",
      value: "Effect",
      format: "Answer format",
      status_derived: "measured and sourced",
      status_invented: "axis is invented — published as a refusal",
      status_unsourceable: "no source in either dump",
      none: "No open demand: the atlas has nothing left to ask for.",
      claim_note: "The one demand whose answer must raise yield predictably.",
      degrade: "Supplying this axis was measured to LOWER reading (§6.6).",
      collision: "The letter is taken by a function symbol in the same form.",
      table_head: ["Letter", "Forms", "Rows", "Alone", "Also needs", "Status"],
      source: "Data source",
      copied: "demand list copied",
      ask_label: "answer", proof_label: "evidence",
    }
  };
  function lang() {
    var l = (document.documentElement && document.documentElement.lang) || "";
    return STR[l.slice(0, 2).toLowerCase()] ? l.slice(0, 2).toLowerCase() : "en";
  }
  function T() { return STR[lang()] || STR.en; }
  function esc(x) {
    return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  /* Where the corpus table comes from, in the order the product actually guarantees:
     (1) U.GapData — the generated wrapper (tools/build-gap-data.py) shipped with the page and inlined
         into every standalone artifact, which is the only source that exists offline;
     (2) an inline <script type="application/json" id="gaps-data">, so a host atlas can push its own
         corpus table without rebuilding the stand;
     (3) nothing — the panel says so instead of rendering an empty table as if the atlas had no demands. */
  function corpus() {
    if (U.GapData && U.GapData.get) {
      try { return U.GapData.clone(); } catch (e) { return U.GapData.get(); }
    }
    var el = S("gaps-data");
    if (el) return JSON.parse(el.textContent || "{}");
    return null;
  }

  function statusKey(klass) {
    return klass === "derived" ? "status_derived" : klass === "invented" ? "status_invented" : "status_unsourceable";
  }

  /* The table is the deliverable; the prose under it is the reason the table is trustworthy. */
  function renderForms(forms) {
    var t = T();
    if (!forms || !forms.length) return '<p class="gaps-none">' + esc(t.none) + "</p>";
    var rows = forms.map(function (d) {
      var cls = "gaps-row gaps-" + d.klass;
      return '<tr class="' + cls + '">' +
        "<td><code>" + esc(d.letter) + "</code></td>" +
        "<td>" + d.forms.map(function (i) { return "#" + i; }).join(" ") + "</td>" +
        "<td>" + d.rows + "</td>" +
        "<td>" + (d.unblocks_rows_alone ? "+" + d.unblocks_rows_alone : "0") + "</td>" +
        "<td>" + (d.also_needs.length ? d.also_needs.map(esc).join(", ") : "—") + "</td>" +
        "<td>" + esc(t[statusKey(d.klass)]) + "</td></tr>";
    }).join("");
    return '<table class="gaps-table"><thead><tr>' +
      t.table_head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
  }

  function renderQuestions(forms, data) {
    var t = T();
    return forms.map(function (d) {
      var notes = [];
      if (d.can_degrade) notes.push(t.degrade);
      if (d.klass !== "derived") notes.push(t.status_invented);
      var q = '<div class="gaps-q gaps-q-' + d.klass + '">' +
        "<p><b>" + esc(t.question) + ":</b> " + esc(d.question) + "</p>" +
        '<p class="gaps-meta"><b>' + esc(t.value) + ":</b> " + esc(d.value || d.value_text || "") +
        (d.claimable ? " · " + esc(t.claim_note) : "") + "</p>" +
        '<p class="gaps-meta"><b>' + esc(t.format) + ":</b> " + esc(d.answer_must_be) +
        " · " + esc(d.evidence_needed) + "</p>" +
        (notes.length ? '<p class="gaps-warn">' + notes.map(esc).join(" · ") + "</p>" : "") +
        (d.collision_note ? '<p class="gaps-warn">' + esc(d.collision_note) + "</p>" : "") +
        "</div>";
      return q;
    }).join("");
  }

  function scenarioNotes(data) {
    var sc = (data && data.scenarios) || [];
    if (!sc.length) return "";
    var t = T();
    return '<details class="gaps-src"><summary>' + esc(t.source) + "</summary><ul>" +
      sc.map(function (x) {
        return "<li><code>" + esc(Object.keys(x.sets || {}).map(function (k) {
          return k + "=" + x.sets[k];
        }).join(",")) + "</code> · labels " + esc(x.labels) + " · forms " + esc(x.forms_with_kind) +
          " · rows " + esc(x.spec_rows_read) + (x.sourced ? " · sourced" : " · NOT SOURCED") +
          (x.fails_6_6 ? " · fails §6.6" : "") + " — " + esc(x.source) + "</li>";
      }).join("") + "</ul></details>";
  }

  function report(data) {
    var G = U.Gaps;
    if (!G || !data) return null;
    var cen = G.census(data);
    var dem = G.demand_for(data);
    /* carries the display-only fields the panel needs, computed here rather than in the engine so the
       engine stays a pure arithmetic layer (and testable without DOM) */
    dem.demands.forEach(function (d) {
      var forms = (data.forms || []).filter(function (f) { return d.forms.indexOf(f.i) >= 0; });
      d.value_text = d.unblocks_rows_alone
        ? "+" + d.unblocks_rows_alone + " rows (" + forms.map(function (f) { return "#" + f.i; }).join(",") + ")"
        : "+0 alone; also needs " + (d.also_needs.length ? d.also_needs.join(", ") : "—");
      d.collision_note = d.forms.length && forms.some(function (f) { return String(f.collision) === d.letter; })
        ? T().collision : "";
    });
    return { schema: SCHEMA, census: cen, demand: dem };
  }

  function render(host, data) {
    if (!host) return null;
    var rep = report(data);
    if (!rep) { host.innerHTML = '<p class="gaps-none">gap census unavailable</p>'; return null; }
    var t = T();
    host.innerHTML =
      '<p class="gaps-lead">' + esc(t.lead) + "</p>" +
      renderForms(rep.demand.demands) +
      renderQuestions(rep.demand.demands, data) +
      '<p class="gaps-meta">' + esc(rep.census.summary) + "</p>" +
      scenarioNotes(data);
    return rep;
  }

  function run() {
    var host = S("gaps-report");
    if (!host) return null;
    var data = null;
    try { data = corpus(); } catch (e) {
      host.innerHTML = '<p class="gaps-diag error">gap data is not valid JSON: ' + esc(e && e.message) + "</p>";
      return null;
    }
    var rep = render(host, data);
    U.GapPanel.last = rep;
    var st = S("gaps-status");
    if (st && rep) st.textContent = rep.demand.claimable.length + "/" + rep.demand.demands.length + " claimable";
    return rep;
  }

  /* The askable form of the census: one line per demand, ready to paste into a questionnaire. */
  function demandText(rep) {
    return ((rep && rep.demand && rep.demand.demands) || []).map(function (d) {
      return d.question + "\n  " + T().ask_label + ": " + d.answer_must_be +
        "\n  " + T().proof_label + ": " + d.evidence_needed;
    }).join("\n\n");
  }

  function init() {
    var btn = S("gaps-run"), copyBtn = S("gaps-copy");
    if (!btn) return;
    btn.addEventListener("click", function () { run(); });
    if (copyBtn) copyBtn.addEventListener("click", function () {
      var st = S("gaps-status"), t = T();
      var txt = demandText(U.GapPanel.last);
      if (!txt) { if (st) st.textContent = lang() === "ru" ? "спрашивать нечего" : "nothing to ask"; return; }
      if (!navigator.clipboard) { if (st) st.textContent = "clipboard unavailable"; return; }
      navigator.clipboard.writeText(txt).then(function () {
        if (st) st.textContent = t.copied;
      }, function () { if (st) st.textContent = "copy refused"; });
    });
    run();
  }
  /* Export BEFORE auto-init: run() stores its report on U.GapPanel.last, so wiring the click handler and
     running the first render before the export exists throws on a page whose readyState is already
     "interactive"/"complete" (the standalone artifact loads scripts after parsing). Found by
     tools/gaps-check.js C3, which calls run() the way the page does. */
  U.GapPanel = { run: run, render: render, report: report, demandText: demandText,
    last: null, schema: SCHEMA };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof window !== "undefined" ? window : globalThis);

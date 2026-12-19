/* U3VE v17 · coupling panel (TZ_V17 §C5, item 4) — typed node-to-node contracts, with their reasons.
   assets/contracts/panel.js

   The atlas-system panel says the atlas decomposes into components and that the coupling between them is
   a name hypothesis. This panel is where that hypothesis either becomes data or is refused with the exact
   missing fact named. Three rules, each guarding a defect this product has already had:

   1 · A confirmation is an act with a cost. The confirm button is disabled-looking and its handler calls
      U.Coupling.confirm(), which refuses without an evidence statement (INV-1). The refusal reason is
      printed where the click happened, not swallowed. A judgement that could be made by pressing one
      button would be decoration.

   2 · Every record shows what it rests on. Unit literal, domain, dimension state (equal-unresolved is
      printed as such — it is the honest description of "МВт" against a checker that cannot parse it), and
      the evidence quotes with a marker saying whether the quote was found in the corpus bytes or
      reconstructed from the payload object. A panel that hides which kind of claim closed a loop is how
      the "5 of 8 forms" number happened.

   3 · Strings live here, not in 29 locale files. Same convention as assets/gaps/panel.js and
      assets/synth/binding-ui.js: a self-contained locale table keeps i18n parity untouched.

   No fetch, no clock, no eval. Decisions persist in localStorage under u3ve.couplings.<payload id>, a
   namespace disjoint from u3ve.bindings.<node> (assets/synth/binding-ui.js) and u3ve.bindings.payload.<id>
   (assets/synth/atlas-system-ui.js): three writers, three granularities, three prefixes. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.couplingpanel/1.0";
  var LEDGER_KEY = "u3ve.couplings.";
  var S = function (id) { return (global.document && global.document.getElementById(id)) || null; };

  var STR = {
    ru: {
      head: "Типизированные связки узлов",
      lead: "Атлас связывает узлы только как «родитель→потомок». Ниже — кандидаты в настоящие связи, " +
        "построенные из объявленных узловыми данными портов (роль + единица + домен), а не из сходства " +
        "имён. Подтверждение требует доказательства: без него связка остаётся гипотезой и не создаёт " +
        "ребра.",
      counters: ["кандидатов", "подтверждено", "отклонено", "без единицы", "без домена", "разные единицы"],
      col: ["порт A", "порт B", "единицы", "домен", "основание", "статус"],
      status: { proposed: "предложено", confirmed: "подтверждено", rejected: "отклонено", blocked: "заблокировано" },
      dim: {
        "missing": "единицы нет", "equal-resolved": "равно (проверено)",
        "equal-unresolved": "равно (не проверяемо)", "compatible": "совместимо",
        "incompatible": "несовместимо", "different-unresolved": "разные, не сравниваются"
      },
      evidence: "Доказательства кандидата",
      why: "Почему предложено",
      law: "Отношение",
      missing: "нет",
      verbatim: "цитата найдена в payload",
      reconstructed: "в браузере не перепроверено",
      ask: "Что делает эту связку фактом (источник + утверждение)",
      source_ph: "источник: RTE handbook / measurement / …",
      confirm: "Подтвердить",
      reject: "Отклонить",
      need_evidence: "Нужно доказательство",
      refused: "Отказано",
      applied: "Связок применено в merged-атлас",
      apply: "Применить к merged-атласу",
      recount: "Пересчитать из payload",
      recalc_note: "живой пересчёт совпадает с файлом",
      recalc_diff: "живой пересчёт ОТЛИЧАЕТСЯ от файла:",
      none: "Ни одной честной кандидатуры: payload не даёт пары с совпадающими (роль, единица, домен).",
      blocked_head: "Отказанные пары — какой факт отсутствует",
      deficiency: "Чего не хватает в payload",
      cleared: "Журнал решений очищен",
      clear: "Сбросить решения",
      stored: "Сохранено",
      footnote: "Решения лежат в localStorage под u3ve.couplings.<payload id>. Ничего не отправляется; " +
        "подтверждение пишется как данные, а не как код.",
      symbol_family: "Символьная семья (пересчёт по банку)",
      links_typed: "типизированных рёбер в payload"
    },
    en: {
      head: "Typed node-to-node couplings",
      lead: "The atlas links nodes only as parent→child. Below are candidates for real edges, built from the " +
        "ports nodes declare (role + unit + domain) — never from name resemblance. Confirming one demands " +
        "evidence: without it a coupling stays a hypothesis and creates no edge.",
      counters: ["candidates", "confirmed", "rejected", "no unit", "no domain", "unit mismatch"],
      col: ["port A", "port B", "units", "domain", "basis", "status"],
      status: { proposed: "proposed", confirmed: "confirmed", rejected: "rejected", blocked: "blocked" },
      dim: {
        "missing": "no unit", "equal-resolved": "equal (checked)",
        "equal-unresolved": "equal (uncheckable)", "compatible": "compatible",
        "incompatible": "incompatible", "different-unresolved": "differ, not comparable"
      },
      evidence: "Candidate evidence",
      why: "Why it is proposed",
      law: "Law",
      missing: "missing",
      verbatim: "quote found in the payload",
      reconstructed: "not re-verified in the page",
      ask: "What makes this coupling a fact (source + statement)",
      source_ph: "source: RTE handbook / measurement / …",
      confirm: "Confirm",
      reject: "Reject",
      need_evidence: "Evidence required",
      refused: "Refused",
      applied: "Couplings applied to the merged atlas",
      apply: "Apply to merged atlas",
      recount: "Recount from payload",
      recalc_note: "live recount matches the file",
      recalc_diff: "live recount DIFFERS from the file:",
      none: "No honest candidate: the payload offers no pair matching on (role, unit, domain).",
      blocked_head: "Refused pairs — the exact missing fact",
      deficiency: "What the payload lacks",
      cleared: "decision ledger cleared",
      clear: "Clear decisions",
      stored: "Saved",
      footnote: "Decisions persist in localStorage under u3ve.couplings.<payload id>. Nothing is uploaded; " +
        "a confirmation is written as data, never as code.",
      symbol_family: "Symbol family (recomputed from the bank)",
      links_typed: "typed edges in the payload"
    }
  };
  function lang() {
    var d = global.document, l = "";
    try { l = (d && d.documentElement && d.documentElement.lang) || ""; } catch (e) { l = ""; }
    if (!l) { try { l = (global.localStorage.getItem("u3ve.locale") || ""); } catch (e) { l = ""; } }
    return STR[l.slice(0, 2).toLowerCase()] ? l.slice(0, 2).toLowerCase() : "en";
  }
  function T() { return STR[lang()] || STR.en; }
  function esc(x) {
    return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* ---- corpus: generated wrapper first (offline), inline JSON second (a host can push its own), ----
     ---- live candidates() third (a payload without a shipped register). ---------------------------- */
  function payloadOf() {
    if (global.U3VE_ATLAS && global.U3VE_ATLAS.payload) return global.U3VE_ATLAS.payload;
    if (U.AtlasPayload && U.AtlasPayload.get) {
      try { return U.AtlasPayload.clone(); } catch (e) { return U.AtlasPayload.get(); }
    }
    if (U.AtlasPayloadFR && U.AtlasPayloadFR.payload) return U.AtlasPayloadFR.payload;
    return null;
  }
  function corpus() {
    if (U.CouplingData && U.CouplingData.get) {
      try { return U.CouplingData.clone(); } catch (e) { return U.CouplingData.get(); }
    }
    var el = S("coupling-data");
    if (el) return JSON.parse(el.textContent || "{}");
    var pl = payloadOf();
    return pl && U.Coupling ? U.Coupling.candidates(pl, {}) : null;
  }
  function payloadId() {
    var pl = payloadOf();
    var m = (pl && pl.meta) || {};
    return String(m.title || m.source || "atlas").replace(/[^a-z0-9]+/gi, "-").slice(0, 48);
  }
  function ledgerKey() { return LEDGER_KEY + payloadId(); }
  function readLedger() {
    var raw;
    try { raw = JSON.parse(global.localStorage.getItem(ledgerKey()) || "null"); } catch (e) { return {}; }
    if (raw && typeof raw === "object" && raw.ledger) raw = raw.ledger;
    return raw && typeof raw === "object" ? raw : {};
  }
  function writeLedger(l) {
    try {
      global.localStorage.setItem(ledgerKey(), JSON.stringify({ schema: SCHEMA, payload: payloadId(),
        ledger: l || {} }));
      return true;
    } catch (e) { return false; }
  }
  /* The register is the file; the ledger is the human. Merging them goes THROUGH the kernel, so a stored
     decision that no longer satisfies INV-1 (evidence deleted by hand) cannot resurrect an edge. */
  function decide(loaded, ledger) {
    var C = U.Coupling, out = [];
    loaded.contracts.forEach(function (c) {
      var d = ledger[c.id];
      if (!d) { out.push(c); return; }
      if (d.status === "rejected") { out.push(C.reject(c, d.why || "rejected in the panel ledger").contract); return; }
      var r = C.confirm(c, d.evidence || [], {});
      if (r.ok) out.push(r.contract);
      else {
        var copyC = JSON.parse(JSON.stringify(c));
        copyC.refusal = { code: r.code, reason: r.reason };
        out.push(copyC);
      }
    });
    loaded.contracts = out;
    loaded.counts.confirmed = out.filter(function (c) { return c.status === "confirmed"; }).length;
    loaded.counts.rejected = out.filter(function (c) { return c.status === "rejected"; }).length;
    loaded.counts.proposed = out.filter(function (c) { return c.status === "proposed"; }).length;
    return loaded;
  }

  /* ---- rendering ---- */
  function portText(p) {
    return "<code>" + esc(p.node) + "." + esc(p.port) + "</code><span class=\"cou-t\"> " +
      esc(p.role) + " · " + esc(p.unit || "—") + "</span>";
  }
  function counters(rep) {
    var t = T(), c = rep.report.counters;
    var pairs = [[t.counters[0], c.candidates], [t.counters[1], c.confirmed], [t.counters[2], c.rejected],
      [t.counters[3], c.blocked_for_missing_unit], [t.counters[4], c.blocked_for_missing_domain],
      [t.counters[5], c.blocked_for_unit_mismatch]];
    return '<div class="cou-counts">' + pairs.map(function (p) {
      return '<span class="cou-counter"><b>' + esc(p[1]) + "</b> " + esc(p[0]) + "</span>";
    }).join("") + "</div>";
  }
  function evidenceList(c) {
    var t = T();
    if (!c.evidence || !c.evidence.length) return "";
    return '<ul class="cou-ev">' + c.evidence.map(function (e) {
      var kind = e.verified ? t.verbatim : (e.reconstructed === false ? "" : t.reconstructed);
      return "<li><code>" + esc(e.source) + "</code> — <q>" + esc(e.quote) + "</q>" +
        (kind ? ' <span class="cou-k">' + esc(kind) + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
  }
  function row(c) {
    var t = T();
    var dim = (c.dimension && c.dimension.state) || "missing";
    var cls = "cou-row cou-" + c.status + (dim === "equal-unresolved" ? " cou-weak" : "");
    var detail =
      '<p class="cou-why"><b>' + esc(t.why) + ":</b> " + esc(c.why) + "</p>" +
      '<p class="cou-why"><b>' + esc(t.law || "law") + ":</b> <code>" + esc(c.law) + "</code></p>" +
      evidenceList(c) +
      (c.refusal ? '<p class="cou-refused"><b>' + esc(t.refused) + ":</b> " + esc(c.refusal.reason) + "</p>" : "") +
      (c.rejection ? '<p class="cou-refused">' + esc(c.rejection) + "</p>" : "") +
      '<div class="cou-ask">' +
      '<label for="cou-q-' + esc(c.id) + '">' + esc(t.ask) + "</label>" +
      '<input id="cou-q-src-' + esc(c.id) + '" class="cou-src" type="text" placeholder="' + esc(t.source_ph) + '" aria-label="' + esc(t.source_ph) + '">' +
      '<textarea id="cou-q-' + esc(c.id) + '" class="cou-q" rows="2" aria-label="' + esc(t.ask) + '"></textarea>' +
      '<button class="btn primary cou-confirm" type="button" data-cou-confirm="' + esc(c.id) + '" ' +
      'aria-label="' + esc(t.confirm + ": " + c.id) + '">' + esc(t.confirm) + "</button>" +
      '<button class="btn ghost cou-reject" type="button" data-cou-reject="' + esc(c.id) + '" ' +
      'aria-label="' + esc(t.reject + ": " + c.id) + '">' + esc(t.reject) + "</button>" +
      '<span class="cou-msg" id="cou-msg-' + esc(c.id) + '" role="status" aria-live="polite"></span>' +
      "</div>";
    return '<tr class="' + cls + '">' +
      "<td>" + portText(c.a) + "</td>" +
      "<td>" + portText(c.b) + "</td>" +
      "<td><code>" + esc((c.a.unit || "—") + " / " + (c.b.unit || "—")) + "</code>" +
      ' <span class="cou-dim">' + esc(t.dim[dim] || dim) + "</span></td>" +
      "<td><code>" + esc(c.a.domain || "—") + "</code></td>" +
      "<td>" + esc(c.basis) + "</td>" +
      "<td><span class=\"cou-status\">" + esc(t.status[c.status] || c.status) + "</span></td></tr>" +
      '<tr class="cou-detail ' + cls + '-detail"><td colspan="6">' + detail + "</td></tr>";
  }
  function table(contracts) {
    var t = T();
    if (!contracts.length) return '<p class="cou-none">' + esc(t.none) + "</p>";
    return '<table class="cou-table"><thead><tr>' +
      t.col.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + contracts.map(row).join("") + "</tbody></table>";
  }
  function blockedTable(blocked) {
    if (!blocked || !blocked.length) return "";
    var t = T(), byMissing = Object.create(null);
    blocked.forEach(function (b) {
      var k = (b.missing || []).join("+") || "?";
      (byMissing[k] || (byMissing[k] = [])).push(b);
    });
    var rows = Object.keys(byMissing).sort().map(function (k) {
      var list = byMissing[k];
      return "<tr><td><code>" + esc(k) + "</code></td><td>" + list.length + "</td><td>" +
        esc(list[0].why) + "</td></tr>";
    }).join("");
    return '<details class="cou-blocked"><summary>' + esc(t.blocked_head) + " (" + blocked.length +
      ")</summary><table class=\"cou-table\"><thead><tr><th>" + esc(t.missing || "missing") +
      "</th><th>n</th><th>" + esc(t.why) + "</th></tr></thead><tbody>" + rows + "</tbody></table></details>";
  }
  function deficiency(data, rep) {
    var t = T(), d = data.deficiency || {}, sf = data.symbol_family || {};
    var lines = [];
    lines.push((data.counts && data.counts.links_typed || 0) + " " + t.links_typed);
    if (d.role) lines.push("role · " + d.role);
    if (d.units) lines.push("units · " + d.units);
    if (d.domain) lines.push("domain · " + d.domain);
    if (sf.why) lines.push(t.symbol_family + " · " + sf.why +
      (sf.symbols ? " (measured: " + sf.symbols + " symbols, " + sf.symbols_with_unit + " with a unit)" : ""));
    return '<details class="cou-def"><summary>' + esc(t.deficiency) + "</summary><ul><li>" +
      lines.map(esc).join("</li><li>") + "</li></ul></details>";
  }

  function build(data, opts) {
    opts = opts || {};
    var C = U.Coupling;
    var loaded = C.load(data, { payloadText: opts.payloadText || "" });
    var ledger = opts.dryRun ? {} : readLedger();
    decide(loaded, ledger);
    return { schema: SCHEMA, loaded: loaded, report: C.report(loaded), ledger: ledger };
  }

  function render(rep, data) {
    var t = T();
    var contracts = rep.loaded.contracts;
    return '<p class="cou-lead">' + esc(t.lead) + "</p>" +
      counters(rep) +
      table(contracts) +
      blockedTable(rep.loaded.blocked) +
      deficiency(data, rep) +
      '<p class="cou-note">' + esc(t.footnote) + "</p>";
  }

  /* Live recount: the register is a measurement, so a panel that cannot re-derive it from the payload it
     is showing is indistinguishable from a static report. The comparison is U.Coupling.sameSignature —
     ids, typed sides, laws and evidence quotes — deliberately not the wrapper prose. */
  function recount(data) {
    var pl = payloadOf();
    if (!pl || !U.Coupling) return null;
    var live = U.Coupling.candidates(pl, {});
    var cmp = U.Coupling.sameSignature(data, live);
    cmp.live = live;
    return cmp;
  }

  function run() {
    var host = S("coupling-report");
    if (!host) return null;
    var data = null;
    try { data = corpus(); } catch (e) {
      host.innerHTML = '<p class="cou-diag error">coupling data is not valid JSON: ' + esc(e && e.message) + "</p>";
      return null;
    }
    if (!data) { host.innerHTML = '<p class="cou-diag error">no coupling register: neither ' +
      "U.CouplingData nor a payload is present.</p>"; return null; }
    var rep = build(data, {});
    rep.html = render(rep, data);
    var rc = recount(data);
    rep.recount = rc;
    if (rc) {
      rep.html += '<p class="cou-recalc ' + (rc.same ? "ok" : "error") + '">' +
        esc(rc.same ? T().recalc_note
          : T().recalc_diff + " " + rc.differs.join(", ") +
            " (" + rc.live.ids.length + " live vs " + rc.file.ids.length + " shipped)") + "</p>";
    }
    host.innerHTML = rep.html;
    U.CouplingPanel.last = rep;
    var st = S("coupling-status");
    if (st) {
      var c = rep.report.counters;
      st.textContent = c.confirmed + "/" + c.candidates + " confirmed · " + c.blocked + " blocked";
    }
    return rep;
  }

  /* One handler per click, resolved through the kernel. A refusal prints where it happened. */
  function handle(id, kind, host) {
    var C = U.Coupling, rep = U.CouplingPanel.last;
    if (!rep) return;
    var contract = rep.loaded.contracts.filter(function (c) { return c.id === id; })[0];
    var msg = S("cou-msg-" + id);
    if (!contract) return;
    var q = S("cou-q-" + id), src = S("cou-q-src-" + id);
    var text = (q && q.value) || "";
    if (kind === "confirm") {
      var ev = [{ source: (src && src.value) || "operator statement", quote: text.trim(), link: "" }];
      var r = C.confirm(contract, ev, {});
      if (!r.ok) {
        if (msg) { msg.className = "cou-msg error"; msg.textContent = T().refused + " · " + r.reason; }
        return;
      }
      var ledger = readLedger();
      ledger[id] = { status: "confirmed", evidence: r.contract.confirmed_by };
      writeLedger(ledger);
    } else {
      if (!text.trim()) {
        if (msg) { msg.className = "cou-msg error"; msg.textContent = T().refused + " · " + T().need_evidence; }
        return;
      }
      var l2 = readLedger();
      l2[id] = { status: "rejected", why: text.trim() };
      writeLedger(l2);
    }
    run();
  }

  function applyToMerge(host) {
    var rep = U.CouplingPanel.last;
    if (!rep || !U.AtlasSystem) return;
    var pl = payloadOf();
    if (!pl) return;
    var found = U.AtlasSystem.collect(pl, {});
    var merged = U.AtlasSystem.merge(found.per_node, {});
    var res = U.Coupling.applyMerge(merged, rep.loaded.contracts);
    var box = S("coupling-merge");
    if (box) {
      box.innerHTML = '<b>' + esc(T().applied) + ":</b> " + res.merged.couplings.length +
        " · " + esc(res.merged.coupling.note) +
        (res.merged.coupling_skipped.length ? "<ul class=\"cou-ev\">" + res.merged.coupling_skipped.map(function (s) {
          return "<li><code>" + esc(s.id) + "</code> — " + esc(s.reason) + "</li>";
        }).join("") + "</ul>" : "") +
        "<ul class=\"cou-ev\">" + res.merged.couplings.map(function (e) {
          return "<li><code>" + esc(e.id) + "</code> — " + esc(e.law) + " · unit_check " + esc(e.unit_check) + "</li>";
        }).join("") + "</ul>";
    }
    U.CouplingPanel.last = { schema: SCHEMA, merge: res, recount: rep.recount, loaded: rep.loaded,
      report: rep.report, html: rep.html };
  }

  function init() {
    var host = S("coupling-report");
    if (!host) return;
    host.addEventListener("click", function (ev) {
      var b = ev && ev.target;
      if (!b || !b.getAttribute) return;
      var cid = b.getAttribute("data-cou-confirm"), rid = b.getAttribute("data-cou-reject");
      if (cid) handle(cid, "confirm", host);
      else if (rid) handle(rid, "reject", host);
    });
    var apply = S("coupling-apply");
    if (apply) apply.addEventListener("click", function () { applyToMerge(host); });
    var recalc = S("coupling-recount");
    if (recalc) recalc.addEventListener("click", function () { run(); });
    var clear = S("coupling-clear");
    if (clear) clear.addEventListener("click", function () {
      writeLedger({});
      var st = S("coupling-status");
      if (st) st.textContent = T().cleared;
      run();
    });
    run();
  }
  /* Export BEFORE auto-init: run() stores its report on U.CouplingPanel.last, and a page whose readyState
     is already "complete" would throw on the assignment otherwise (same trap tools/gaps-check.js C3 found). */
  U.CouplingPanel = { run: run, render: render, build: build, recount: recount, handle: handle,
    last: null, schema: SCHEMA, ledgerKey: ledgerKey };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof window !== "undefined" ? window : globalThis);

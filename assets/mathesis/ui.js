/* U3VE Mathesis studio UI. Thin by design: the pipeline lives in
   lexicon/ontology/graph/causal/equations/reasoning/mathesis.js. */
(function (global) {
  "use strict";
  var U = global.U3VE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(v, d) { return typeof v === "number" && isFinite(v) ? v.toFixed(d == null ? 2 : d) : "—"; }
  /* One equation renderer for every surface (INV-TEX). TeX from the fragment bank wins;
     otherwise the shared AST printer produces TeX; if neither works the raw text is shown,
     escaped. An equation must never disappear because rendering failed. */
  function eqHtml(lhs, rel, rhs, tex, opts) {
    var Tex = U && U.Tex;
    var o = opts || {};
    if (Tex && typeof Tex.formula === "function") {
      try {
        var out = Tex.formula(lhs, rel, rhs, { tex: tex || "", display: !!o.display, plain: false });
        if (out && out.trim()) return out;
      } catch (e) { /* fall through to text */ }
    }
    var raw = [lhs, rel, rhs].filter(function (v) { return v !== "" && v != null; }).join(" ").replace(/\s+/g, " ").trim();
    return "<code class=\"tex-raw\">" + esc(raw) + "</code>";
  }
  function toast(msg) { var t = $("#mg-toast"); if (!t) return; t.textContent = msg; t.classList.add("show"); clearTimeout(t._timer); t._timer = setTimeout(function () { t.classList.remove("show"); }, 2800); }
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }
  function chip(text, cls) { return '<span class="mg-chip ' + (cls || "") + '">' + esc(text) + '</span>'; }
  function table(headers, rows) {
    return '<table class="mg-table"><thead><tr>' + headers.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>"
      + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
  }

  var SAMPLES = {
    energy: [
      "A gas power plant supplies electricity to the grid.",
      "The plant consumes natural gas and produces waste heat and emissions.",
      "Gas price increases the operating cost.",
      "The grid operator limits peak load.",
      "Renewable capacity reduces gas consumption.",
      "The operator aims to minimize operating cost.",
      "The environmental constraint limits emissions.",
      "The goal is reliable supply."
    ].join(" "),
    company: [
      "Customers demand reliable service.",
      "Service quality increases customer retention.",
      "Retention increases revenue.",
      "Operating cost reduces profit.",
      "Employees deliver service and suppliers provide components.",
      "The company aims to maximize sustainable profit.",
      "The budget constraint limits expansion.",
      "Quality depends on employee skill."
    ].join(" "),
    measured: [
      "A gas power plant supplies electricity to the grid.",
      "The plant consumes natural gas and produces waste heat and emissions.",
      "Gas price increases the operating cost.",
      "The grid operator limits peak load.",
      "Renewable capacity reduces gas consumption.",
      "The operator aims to minimize operating cost.",
      "The environmental constraint limits emissions.",
      "The goal is reliable supply.",
      "@param gain_* = 0.5",
      "@param offset_* = 1",
      "@param cap_* = 10",
      "@param plant = 1",
      "@param price = 20 EUR/MWh",
      "@param capacity = 100 MW",
      "@param load = 50 MW",
      "@param operator = 1",
      "@param aim = 1",
      "@param constraint = 1"
    ].join("\n"),
    loop: [
      "Demand increases price.",
      "Price reduces demand.",
      "Capacity limits demand.",
      "Demand increases emissions.",
      "Emissions reduce health.",
      "Health reduces productivity.",
      "Productivity increases capacity.",
      "The operator aims to maximize reliability.",
      "The environmental constraint limits emissions."
    ].join(" ")
  };

  var state = { report: null, tab: "overview", running: false };

  function setStatus(text) { var el = $("#mg-status"); if (el) el.textContent = text; }

  function renderOverview() {
    var r = state.report;
    if (!r) return '<div class="mg-empty">Run Mathesis to build the report.</div>';
    var l = (r.understanding && r.understanding.ladder) ? r.understanding.ladder : r.ladder;
    var gates = l.levels ? l.levels.map(function (g) {
      var detail = "score " + fmt(g.score, 3) + (g.missing && g.missing.length ? " · " + g.missing.join(", ") : "");
      return '<div class="mg-gate ' + (g.pass ? "pass" : "open") + '"><div class="num">L' + g.level + '</div><div><div class="name">' + esc(g.label) + '</div><div class="detail">' + esc(detail) + '</div></div><div class="state">' + (g.pass ? "pass" : "open") + '</div></div>';
    }).join("") : (l.gates || []).map(function (g) {
      return '<div class="mg-gate ' + (g.ok ? "pass" : "open") + '"><div class="num">L' + g.level + '</div><div><div class="name">' + esc(g.label) + '</div><div class="detail">' + esc(g.detail) + '</div></div><div class="state">' + (g.ok ? "pass" : "open") + '</div></div>';
    }).join("");
    var actions = (r.plan.actions || []).map(function (a) {
      return '<div class="mg-action ' + esc(a.severity) + '"><span class="dot"></span><div><code>' + esc(a.code) + '</code> · ' + esc(a.message) + '<br><span style="color:var(--dim)">→ ' + esc(a.fix) + '</span></div></div>';
    }).join("");
    return '<div class="mg-card" id="mg-ladder"><h3>Mathematization ladder</h3><div class="mg-ladder">' + gates + '</div>'
      + '<div class="mg-plan"><b>' + esc(l.label) + '</b> · level ' + l.level + (l.levels ? ' / 9' : ' / 6') + ' · score ' + fmt(l.index != null ? l.index : l.score, 3) + '<br>' + esc((r.understanding && r.understanding.plan && r.understanding.plan.action && r.understanding.plan.action.name) || r.plan.summary) + '</div></div>'
      + '<div class="mg-card"><h3>Next actions</h3>' + (actions || '<div class="mg-empty">No blocking action. Validate out of sample.</div>') + '</div>'
      + qualiaCard(r) + '<div class="mg-card"><h3>Object graph</h3>' + graphSvg(r) + '<div class="mg-foot">Cyan: flow/quantity · green: goal · amber: constraint · pink edge: negative influence. The graph is a hypothesis map, not a proof.</div></div>';
  }

  function qualiaCard(r) {
    var u = r && r.understanding;
    if (!u || !u.qualia) return "";
    var list = (u.qualia.constraints || []).slice(0, 8);
    var rows = list.map(function (c) {
      var body = c.kind === "bounded" ? (c.subject + " " + c.op + " " + c.bound) :
        c.kind === "limit" ? ((c.symbol || c.target) + " ≤ cap_" + (c.symbol || c.target) + " · agent: " + c.subject) :
        c.kind === "monotone" ? (c.subject + (c.direction > 0 ? " ↑ " : " ↓ ") + c.wrt) :
        c.kind === "proportional" ? (c.subject + " ∝ " + c.wrt) : (c.subject + " ← " + c.wrt);
      return "<tr><td>" + esc(c.kind) + "</td><td>" + esc(body) + "</td><td><q>" + esc(c.fragment || "") + "</q></td><td>" + esc(c.confidence) + "</td></tr>";
    }).join("");
    return '<div class="mg-card" id="mg-qualia"><h3>Qualitative constraints</h3>' +
      (rows ? '<table class="mg-table"><thead><tr><th>Kind</th><th>Constraint</th><th>Quote</th><th>Conf.</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="mg-empty">No quoted constraint was found.</div>') +
      '<div class="mg-foot">No quote, no constraint. Hedged wording lowers confidence but is not deleted.</div></div>';
  }

  function graphSvg(r) {
    var g = r.phases.collect.graph;
    var causal = r.phases.model.causal;
    var nodes = (g.nodes || []).slice(0, 18);
    if (!nodes.length) return '<div class="mg-empty">No graph nodes.</div>';
    var W = 640, H = 270, cx = W / 2, cy = H / 2, rad = Math.min(W, H) * 0.34;
    var pos = Object.create(null);
    nodes.forEach(function (id, i) {
      var a = -Math.PI / 2 + (i / nodes.length) * Math.PI * 2;
      pos[id] = { x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad };
    });
    var sign = Object.create(null);
    (causal.edges || []).forEach(function (e) { sign[e.from + "\u0000" + e.to] = e.sign; });
    var edges = (g.edges || []).filter(function (e) { return pos[e.from] && pos[e.to]; }).map(function (e) {
      var s = sign[e.from + "\u0000" + e.to];
      return '<line class="edge ' + (s < 0 ? "neg" : "") + '" x1="' + pos[e.from].x.toFixed(1) + '" y1="' + pos[e.from].y.toFixed(1) + '" x2="' + pos[e.to].x.toFixed(1) + '" y2="' + pos[e.to].y.toFixed(1) + '"><title>' + esc(e.from + " -[" + e.verb + "]-> " + e.to) + '</title></line>';
    }).join("");
    var circles = nodes.map(function (id) {
      var c = r.phases.collect.ontology.classes[id] || {};
      var cls = c.type === "Goal" ? "goal" : c.type === "Constraint" ? "constraint" : (["Flow","Quantity"].includes(c.type)) ? "flow" : "";
      var p = pos[id];
      var label = (c.label || id).slice(0, 18);
      return '<circle class="node ' + cls + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="11"><title>' + esc(c.label || id) + " · " + esc(c.type || "Entity") + '</title></circle>'
        + '<text x="' + (p.x + 14).toFixed(1) + '" y="' + (p.y + 3).toFixed(1) + '">' + esc(label) + '</text>';
    }).join("");
    return '<svg class="mg-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Domain object graph">' + edges + circles + '</svg>';
  }

  function renderLexicon() {
    var l = state.report.phases.collect.lexicon;
    var terms = Object.keys(l.terms).sort(function (a, b) { return l.terms[b].count - l.terms[a].count || a.localeCompare(b); });
    var termRows = terms.slice(0, 40).map(function (id) {
      var t = l.terms[id];
      return [esc(t.label), '<span class="mono">' + esc(t.kind) + '</span>', String(t.count), esc(Object.keys(t.attributes).filter(function (k) { return k.indexOf("__rel_") !== 0; }).join(", ") || "—")];
    });
    var relRows = l.relations.slice(0, 40).map(function (r) {
      return [esc(r.subjectLabel || "—"), '<span class="mono">' + esc(r.verb) + '</span>', esc(r.objectLabel || "—"), chip(r.mechanism, r.polarity < 0 ? "pink" : r.polarity > 0 ? "green" : "")];
    });
    return '<div class="mg-card"><h3>Extracted terms · ' + l.counts.terms + '</h3>' + table(["term", "kind", "count", "qualities"], termRows) + '</div>'
      + '<div class="mg-card"><h3>Relations · ' + l.counts.relations + '</h3>' + (relRows.length ? table(["subject", "verb", "object", "mechanism"], relRows) : '<div class="mg-empty">No relations. Add subject-verb-object sentences.</div>') + '</div>';
  }

  function renderOntology() {
    var o = state.report.phases.collect.ontology;
    var ids = Object.keys(o.classes).sort();
    var rows = ids.map(function (id) {
      var c = o.classes[id];
      return [esc(c.label), chip(c.type, c.type === "Entity" ? "" : "cyan"), esc(c.unit || "—"), String(c.evidence.length), esc(c.aliases.join(", ") || "—")];
    });
    var cqs = o.competencyQuestions.slice(0, 30).map(function (q) { return '<div class="mg-action"><span class="dot"></span><div>' + esc(q.question) + ' <code>' + esc(q.kind) + '</code></div></div>'; }).join("");
    return '<div class="mg-card"><h3>Typed ontology · ' + Math.round(o.coverage.typed_ratio * 100) + '% typed</h3>'
      + table(["class", "type", "unit", "evidence", "aliases"], rows) + '</div>'
      + '<div class="mg-card"><h3>Competency questions · ' + o.competencyQuestions.length + '</h3>' + (cqs || '<div class="mg-empty">No CQs yet.</div>') + '</div>';
  }

  function renderCausal() {
    var c = state.report.phases.model.causal;
    var edges = c.edges.slice(0, 50).map(function (e) {
      return [esc(e.from), '<span class="mono">' + esc(e.verb) + '</span>', esc(e.to), chip(e.sign > 0 ? "+" : e.sign < 0 ? "−" : "0", e.sign < 0 ? "pink" : e.sign > 0 ? "green" : ""), esc(e.mechanism)];
    });
    var loops = c.loops.slice(0, 12).map(function (l) {
      return '<div class="mg-action"><span class="dot"></span><div><code>' + esc(l.polarity) + '</code> · ' + esc(l.nodes.join(" → ")) + ' <span style="color:var(--dim)">(sign ' + l.sign + ', confidence ' + fmt(l.confidence, 2) + ')</span></div></div>';
    }).join("");
    var lev = c.leverage.slice(0, 10).map(function (x) {
      return [esc(x.label), chip(x.role, x.role === "goal" ? "green" : x.role === "constraint" ? "amber" : "cyan"), String(x.in), String(x.out), esc(x.reason)];
    });
    return '<div class="mg-card"><h3>Causal edges · ' + c.counts.edges + '</h3>' + (edges.length ? table(["from", "verb", "to", "sign", "mechanism"], edges) : '<div class="mg-empty">No causal edges.</div>') + '</div>'
      + '<div class="mg-card"><h3>Feedback loops · ' + c.counts.loops + '</h3>' + (loops || '<div class="mg-empty">No loops detected in the current evidence.</div>') + '</div>'
      + '<div class="mg-card"><h3>Leverage points</h3>' + table(["entity", "role", "in", "out", "reason"], lev) + '</div>';
  }

  function renderEquations() {
    var e = state.report.phases.model.equations;
    var cards = e.candidates.slice(0, 20).map(function (c) {
      var eqs = c.equations.map(function (q) { return eqHtml(q.lhs, "=", q.rhs, q.tex); }).join("<br>");
      var cons = c.constraints.map(function (q) { return eqHtml(q.lhs, q.op, q.rhs, q.tex); }).join("<br>");
      var status = c.alternative ? chip("alternative", "amber") : c.selected ? chip("in bank", "green") : "";
      return '<div class="mg-eq"><div class="id">' + esc(c.id) + ' · ' + esc(c.mechanism) + ' ' + status + '</div><div class="formula">' + (eqs || cons || "—") + '</div>'
        + (c.assumptions.length ? '<div class="note"><b>Assumptions:</b> ' + esc(c.assumptions.join("; ")) + '</div>' : "")
        + (c.missing.length ? '<div class="note"><b>Missing:</b> ' + esc(c.missing.join("; ")) + '</div>' : "")
        + (c.alternative ? '<div class="note"><b>Alternative:</b> another mechanism already defines ' + esc(c.target) + '; this candidate is reported, not loaded into the bank.</div>' : "")
        + '<div class="meta">confidence ' + fmt(c.confidence, 2) + ' · source ' + esc(c.source) + ' → ' + esc(c.target) + '</div></div>';
    }).join("");
    var groups = (e.dimensionlessGroups || []).map(function (g) { return '<div class="mg-action"><span class="dot"></span><div><code>' + esc(g.id) + '</code> · ' + eqHtml(g.formula, "", "", "") + '</div></div>'; }).join("");
    var bank = e.bank;
    var bankRows = bank ? Object.keys(bank.symbols).sort().map(function (k) {
      var s = bank.symbols[k];
      return [esc(k), esc(s.role), esc(s.unit || "—"), s.given ? "given" : "open"];
    }) : [];
    return '<div class="mg-card"><h3>Equation candidates · ' + e.counts.candidates + '</h3>' + (cards || '<div class="mg-empty">No candidates.</div>') + '</div>'
      + '<div class="mg-card"><h3>Dimensionless groups · ' + (e.dimensionlessGroups || []).length + '</h3>' + (groups || '<div class="mg-empty">Declare units to get Buckingham-style groups.</div>') + '</div>'
      + '<div class="mg-card"><h3>Draft bank · ' + (bank ? Object.keys(bank.symbols).length : 0) + ' symbols</h3>' + (bankRows.length ? table(["symbol", "role", "unit", "status"], bankRows) : '<div class="mg-empty">No bank draft.</div>') + '</div>';
  }

  function renderReasoning() {
    var r = state.report.phases.model.reasoning;
    var arch = r.archetypes.map(function (a) { return '<div class="mg-action"><span class="dot"></span><div><code>' + esc(a.id) + '</code> · ' + esc(a.label) + '<br><span style="color:var(--dim)">' + esc(a.why) + '</span></div></div>'; }).join("");
    var moves = r.moves.slice(0, 10).map(function (m) {
      return '<div class="mg-move"><div class="top"><span class="title">' + esc(m.title) + '</span><span class="score">' + fmt(m.score, 3) + '</span></div>'
        + '<div class="mg-bar"><i style="width:' + Math.round(m.score * 100) + '%"></i></div>'
        + '<div class="why">' + esc(m.rationale) + '</div>'
        + '<div class="test">first experiment: ' + esc(m.experiment || "change the lever by ±10% and measure the response") + ' · kill: ' + esc(m.kill || "no measurable effect after the baseline") + '</div></div>';
    }).join("");
    var ctr = (r.contradictions || []).map(function (c) { return '<div class="mg-action warn"><span class="dot"></span><div>' + esc(c.statement) + '</div></div>'; }).join("");
    var asm = (r.assumptions || []).slice(0, 12).map(function (a) { return '<div class="mg-action"><span class="dot"></span><div>' + esc(a.assumption) + '<br><span style="color:var(--dim)">falsify: ' + esc(a.test) + '</span></div></div>'; }).join("");
    return '<div class="mg-card"><h3>System archetypes</h3>' + (arch || '<div class="mg-empty">No archetype yet.</div>') + '</div>'
      + '<div class="mg-card"><h3>Contradictions</h3>' + (ctr || '<div class="mg-empty">No explicit contradiction found.</div>') + '</div>'
      + '<div class="mg-card"><h3>High-leverage moves</h3>' + (moves || '<div class="mg-empty">No moves.</div>') + '</div>'
      + '<div class="mg-card"><h3>Assumption audit</h3>' + (asm || '<div class="mg-empty">No assumptions yet.</div>') + '</div>';
  }

  /* One owner for the tab state: class, ARIA and the roving tabindex move
     together, so a keyboard user and a mouse user see the same tab as selected. */
  function selectTab(button) {
    if (!button) return;
    state.tab = button.getAttribute("data-tab");
    $$(".mg-tabs button").forEach(function (x) {
      var on = x === button;
      x.classList.toggle("active", on);
      x.setAttribute("aria-selected", on ? "true" : "false");
      x.setAttribute("tabindex", on ? "0" : "-1");
    });
    render();
  }

  function render() {
    var panel = $("#mg-panel");
    if (!panel) return;
    if (!state.report) { panel.innerHTML = '<div class="mg-empty">Run Mathesis to populate the report.</div>'; return; }
    if (state.tab === "lexicon") panel.innerHTML = renderLexicon();
    else if (state.tab === "ontology") panel.innerHTML = renderOntology();
    else if (state.tab === "causal") panel.innerHTML = renderCausal();
    else if (state.tab === "equations") panel.innerHTML = renderEquations();
    else if (state.tab === "reasoning") panel.innerHTML = renderReasoning();
    else panel.innerHTML = renderOverview();
    var l = state.report.ladder;
    var ten = Array.isArray(l.levels);
    $("#mg-level").textContent = l.label;
    $("#mg-level-sub").textContent = "Level " + l.level + " / " + (ten ? 9 : 6) + " · " + (l.action || l.next || "") + " · " + state.report.plan.summary;
    $("#mg-score").textContent = "score " + fmt(ten ? l.index : l.score, 3);
    $("#mg-kpi-terms").textContent = state.report.counts.terms;
    $("#mg-kpi-relations").textContent = state.report.counts.relations;
    $("#mg-kpi-eq").textContent = state.report.counts.equations;
    $("#mg-kpi-level").textContent = l.level + "/" + (ten ? 9 : 6);
    var ledger = $("#mg-ledger");
    if (ledger) ledger.innerHTML = [
      "lexicon · " + state.report.counts.terms + " terms / " + state.report.counts.relations + " relations",
      "ontology · " + state.report.counts.classes + " classes",
      "causal · " + state.report.counts.edges + " edges",
      "equations · " + state.report.counts.equations + " equations / " + state.report.counts.candidates + " candidates",
      "moves · " + state.report.counts.moves
    ].map(function (x) { return "<div>" + esc(x) + "</div>"; }).join("");
    var mini = $("#mg-ladder-mini");
    if (mini) {
      var gates = ten ? l.levels.map(function (g) { return { level: g.level, label: g.label, ok: g.pass }; }) : l.gates;
      mini.innerHTML = (gates || []).map(function (g) { return "<div>" + (g.ok ? "●" : "○") + " L" + g.level + " · " + esc(g.label) + "</div>"; }).join("");
    }
  }

  function handoffLine(text, kind) {
    var el = $("#mg-handoff");
    if (!el) return;
    el.innerHTML = '<div class="mg-action ' + (kind || "") + '"><span class="dot"></span><div>' + esc(text) + '</div></div>';
  }
  function applyImportedBank(bank, envelope) {
    var report = U.Mathesis.fromBank(bank, { envelope: envelope, ts: Date.now() });
    if (!report) throw new Error("the imported bank could not be converted into a Mathesis report");
    state.report = report;
    state.tab = "overview";
    var textEl = $("#mg-text");
    if (textEl) textEl.value = report.text || "";
    selectTab(document.querySelector('.mg-tabs [data-tab="overview"]'));
    var n = Object.keys(bank.symbols || {}).length, e = (bank.equations || []).length;
    var id = envelope && envelope.envelopeId ? envelope.envelopeId : "local";
    handoffLine("ACCEPTED · " + id + " · from " + ((envelope && envelope.origin && envelope.origin.page) || "Synthesis") + " · " + n + " symbols · " + e + " equations · ladder L" + report.ladder.level + " " + report.ladder.label, "ok");
    setStatus("ready · imported bank · L" + report.ladder.level + " " + report.ladder.label);
    toast("Bank accepted from Synthesis · " + n + " symbols · " + e + " equations");
    return report;
  }
  function importPending() {
    if (!U.ImportBankFromMathesis || !U.TransferLocal || !U.Handoff) {
      handoffLine("H-10 · handoff layer is not loaded", "error");
      return false;
    }
    var ch = U.TransferLocal.create({ storage: localStorage, key: "u3ve.handoff.bank", clock: U.BrowserClock });
    var app = U.ImportBankFromMathesis.create({
      transfer: ch,
      storage: U.LocalStoragePort.create(),
      clock: U.BrowserClock,
      telemetry: U.ConsoleTelemetry.create({ clock: U.BrowserClock }),
      onApplied: function (bank, envelope) { applyImportedBank(bank, envelope); },
      onError: function (code, msg) {
        handoffLine(code + " · " + (msg || "transfer refused"), code === "H-01" ? "" : "error");
        if (U.HandoffPanel) U.HandoffPanel.log(code, { channel: "localStorage" });
      }
    });
    var res = app.run();
    return !!res.ok;
  }
  function importSolverEvidence() {
    if (!U.Handoff) return false;
    var raw = null;
    try { raw = localStorage.getItem("u3ve.handoff.evidence"); } catch (e) { return false; }
    if (!raw) return false;
    var got = U.Handoff.read(raw, Math.floor(Date.now() / 1000));
    if (!got.ok) {
      /* An envelope from an earlier session is housekeeping, not a refusal:
         H-04 must never greet a user who simply navigated here. */
      if (got.code === "H-04") { try { localStorage.removeItem("u3ve.handoff.evidence"); } catch (e) {} return false; }
      handoffLine(got.code + " · " + (got.message || "solver result refused"), "error");
      return false;
    }
    try { localStorage.removeItem("u3ve.handoff.evidence"); } catch (e) {}
    var text = got.payload && got.payload.text || "";
    if (text) $("#mg-text").value = text;
    handoffLine("SOLVER RESULT · " + (got.payload && got.payload.meta && got.payload.meta.mode || "run") + " · " + got.envelope.envelopeId, "ok");
    toast("Solver result received");
    return true;
  }

  function run() {
    if (state.running) return;
    var text = $("#mg-text").value;
    if (!text.trim()) { toast("Paste domain text first."); return; }
    state.running = true; setStatus("running · phase 1 collect");
    try {
      state.report = U.Mathesis.analyze(text, { depth: $("#mg-depth").value });
      state.tab = "overview";
      selectTab(document.querySelector('.mg-tabs [data-tab="overview"]'));
      setStatus("ready · " + state.report.ladder.label + " · level " + state.report.ladder.level);
      toast("Mathesis: " + state.report.ladder.label + " · " + state.report.plan.summary);
    } catch (e) {
      setStatus("error");
      toast("Mathesis failed: " + String(e && e.message || e));
    } finally {
      state.running = false;
    }
  }

  function copy(text, label) {
    if (!navigator.clipboard) { toast("Clipboard unavailable"); return; }
    navigator.clipboard.writeText(text).then(function () { toast(label || "Copied"); }, function () { toast("Clipboard unavailable"); });
  }

  function bind() {
    $("#mg-run").addEventListener("click", run);
    $$(".mg-samples button").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-sample");
        if (k === "blank") $("#mg-text").value = "";
        else $("#mg-text").value = SAMPLES[k] || "";
        run();
      });
    });
    $$(".mg-tabs button").forEach(function (b) {
      b.addEventListener("click", function () { selectTab(b); });
    });
    /* L3 (R-5.6): the tablist must be keyboard-reachable. Arrow keys move the
       selection and the focus (roving tabindex: only the selected tab is a
       Tab stop), Home/End jump to the ends. */
    var bar = document.querySelector(".mg-tabs");
    if (bar) bar.addEventListener("keydown", function (ev) {
      var list = Array.prototype.slice.call(bar.querySelectorAll("[data-tab]"));
      var at = list.indexOf(document.activeElement);
      if (at < 0) return;
      var next = null;
      if (ev.key === "ArrowRight") next = list[(at + 1) % list.length];
      else if (ev.key === "ArrowLeft") next = list[(at - 1 + list.length) % list.length];
      else if (ev.key === "Home") next = list[0];
      else if (ev.key === "End") next = list[list.length - 1];
      if (!next) return;
      ev.preventDefault();
      selectTab(next);
      next.focus();
    });
    $("#mg-copy-report").addEventListener("click", function () { if (state.report) copy(U.Mathesis.toMarkdown(state.report), "Report copied"); });
    $("#mg-copy-bank").addEventListener("click", function () {
      var b = state.report && U.Mathesis.toBank(state.report);
      if (!b) { toast("No bank yet"); return; }
      var payload = b;
      if (U.Handoff && U.BrowserClock) {
        var sealed = U.Handoff.seal("bank", b, { origin: { page: "mathesis", action: "copy-bank" }, clock: U.BrowserClock });
        if (sealed.ok) payload = sealed.envelope;
      }
      copy(JSON.stringify(payload, null, 2), "Handoff envelope copied — paste into Synthesis → Import");
    });
    $("#mg-export").addEventListener("click", function () {
      if (!state.report) { toast("No report yet"); return; }
      download("mathesis-report.json", JSON.stringify(state.report, null, 2));
    });
    $("#mg-export-model").addEventListener("click", function () {
      var b = state.report && U.Mathesis.toBank(state.report);
      if (!b) { toast("No bank yet"); return; }
      download("mathesis-model.json", JSON.stringify(b, null, 2));
      toast("Compact model bank downloaded — import it in Synthesis");
    });
    $("#mg-export-bank").addEventListener("click", function () {
      var b = state.report && U.Mathesis.toBank(state.report);
      if (!b) { toast("No bank yet"); return; }
      var sealed = U.Handoff && U.Handoff.seal("bank", b, { origin: { page: "mathesis", action: "export-file" }, clock: U.BrowserClock });
      if (!sealed || !sealed.ok) {
        download("mathesis-model.json", JSON.stringify(b, null, 2));
        toast("Bank is larger than the envelope limit; compact model file downloaded");
        return;
      }
      if (U.TransferFile) {
        var out = U.TransferFile.download(sealed.envelope, "mathesis-bank");
        toast(out.ok ? "Bank envelope downloaded — import it in Synthesis" : (out.message || out.code));
      } else copy(JSON.stringify(sealed.envelope, null, 2), "Handoff envelope copied");
    });
    $("#mg-to-synth").addEventListener("click", function () {
      if (!state.report) { toast("Run first"); return; }
      if (location.protocol === "file:" && U.TransferFile && U.Handoff) {
        var b = U.Mathesis.toBank(state.report);
        var sealed = b && U.Handoff.seal("bank", b, { origin: { page: "mathesis", action: "export-file" }, clock: U.BrowserClock });
        if (!sealed || !sealed.ok) {
          if (b) download("mathesis-model.json", JSON.stringify(b, null, 2));
          toast("Bank is larger than the envelope limit; compact model file downloaded");
          return;
        }
        var out = U.TransferFile.download(sealed.envelope, "mathesis-bank");
        toast(out.ok ? "Standalone: bank file downloaded. Open Synthesis → Import Mathesis file." : (out.message || out.code));
        return;
      }
      var out = U.Mathesis.toSynthesis(state.report);
      if (!out.ok) {
        var fallback = U.Mathesis.toBank(state.report);
        if ((["H-11","H-05"].includes(out.code)) && fallback) {
          download("mathesis-model.json", JSON.stringify(fallback, null, 2));
          toast("The transfer channel refused the envelope; a compact model file was downloaded — import it in Synthesis");
          return;
        }
        toast(out.error || out.message || "Could not hand off");
        return;
      }
      location.href = "synthesis.html?from=mathesis&v=225";
    });
    /* v32.5 §2.2 (MATH-WB-01): the whole L0–L9 bank goes straight to the
       Workbench as a new project (a local seed the Workbench consumes once). */
    $("#mg-to-workbench").addEventListener("click", function () {
      if (!state.report) { toast("Run first"); return; }
      var bank = U.Mathesis.toBank ? U.Mathesis.toBank(state.report) : null;
      if (!bank) { toast("The draft has no equation bank yet; run the analysis first."); return; }
      try {
        localStorage.setItem("u3ve.workbench.seed", JSON.stringify({
          schema: "u3ve.workbench-seed/1.0", source: "mathesis", at: Date.now(),
          title: state.report.title || bank.title || "Mathesis model", bank: bank
        }));
      } catch (e) { toast("Could not store the bank: " + String(e && e.message || e)); return; }
      location.href = "workbench.html?from=mathesis&seed=1";
    });
    $("#mg-to-stand").addEventListener("click", function () {
      if (!state.report) { toast("Run first"); return; }
      var model = U.Mathesis.toModelSpec(state.report);
      if (!model) { toast("The draft has no visual axes yet; send it to Synthesis first."); return; }
      try {
        if (U.Handoff && U.TransferLocal && U.BrowserClock) {
          var sealed = U.Handoff.seal("model-spec", model, { origin: { page: "mathesis", action: "open-in-stand" }, clock: U.BrowserClock });
          if (!sealed.ok) { toast(sealed.message || sealed.code); return; }
          var ch = U.TransferLocal.create({ storage: localStorage, key: "u3ve.handoff.spec", clock: U.BrowserClock });
          var off = ch.offer(sealed.envelope);
          if (!off.ok) { toast(off.message || off.code); return; }
        } else {
          localStorage.setItem("u3ve.synth.pending", JSON.stringify(model));
        }
        location.href = "index.html#node=lab&model=" + encodeURIComponent(model.id);
      } catch (e) { toast("Could not store model: " + String(e && e.message || e)); }
    });
  }

  U.MathesisUI = {
    getReport: function () { return state.report; },
    getText: function () { return $("#mg-text").value; },
    setReport: function (report) {
      state.report = report;
      state.tab = "overview";
      selectTab(document.querySelector('.mg-tabs [data-tab="overview"]'));
    },
    run: run,
    toast: toast,
    setStatus: setStatus
  };

  /* Only a live envelope is a pending transfer. An expired one is dropped
     here, quietly, so `?from=solver` never opens on a stale H-04 banner. */
  function pendingBank() {
    var raw = null;
    try { raw = localStorage.getItem("u3ve.handoff.bank"); } catch (e) { return { pending: false, stale: false }; }
    if (!raw) return { pending: false, stale: false };
    var got = U.Handoff && U.Handoff.read(raw, Math.floor(Date.now() / 1000));
    if (got && got.ok) return { pending: true, stale: false };
    try { localStorage.removeItem("u3ve.handoff.bank"); } catch (e) {}
    if (U.HandoffPanel && U.HandoffPanel.log) U.HandoffPanel.log("expired", { channel: "localStorage", note: "bank envelope dropped at load" });
    return { pending: false, stale: true };
  }
  function init() {
    bind();
    var fromSynthesis = /(?:^|[?&])from=synthesis(?:&|$)/.test(location.search);
    var fromSolver = /(?:^|[?&])from=solver(?:&|$)/.test(location.search);
    if (fromSolver && importSolverEvidence()) { run(); return; }
    var bank = pendingBank();
    if ((fromSynthesis || bank.pending) && importPending()) return;
    if (bank.stale) handoffLine("No transfer consumed · an expired Synthesis envelope was discarded.", "");
    $("#mg-text").value = SAMPLES.energy;
    run();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window !== "undefined" ? window : globalThis);

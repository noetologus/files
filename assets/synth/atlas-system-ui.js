/* Synthesis Studio · "atlas as one system" panel.
   Presentation only: every number comes from U.AtlasSystem.analyze. The panel's job is to make the
   distinction that the whole layer exists for unavoidable — one merged BANK versus the number of
   actual SYSTEMS inside it — and to show the price of the merging assumption instead of hiding it. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function n(v) { return typeof v === "number" && isFinite(v) ? String(v) : "—"; }
  function chip(label, ok, kind) {
    return '<span class="synth-chip ' + (ok ? "ok" : (kind || "warn")) + '">' + esc(label) + "</span>";
  }

  /* The real France/RTE corpus, shipped inline (tools/build-atlas-payload.py wraps
     data/fixtures/fr-payload-subset.json). Cloned per run: bank builders annotate symbols in place,
     and a second node must not inherit the first node's bindings. Host injection still wins,
     so an Atlas that pushes its own payload gets used instead of the fixture. */
  function payload() {
    if (global.U3VE_ATLAS && global.U3VE_ATLAS.payload) return global.U3VE_ATLAS.payload;
    if (U.AtlasPayload && U.AtlasPayload.get) {
      try { return U.AtlasPayload.clone(); } catch (e) { return U.AtlasPayload.get(); }
    }
    return null;
  }
  /* Bindings ledger: the one place a human judgement becomes declared evidence.

     U.Bindings.plan refuses to commit on node scope, so the panel's candidates are questions. A question
     with no way to answer it is decoration — measured 2026-12-14, the honest France state is reachable 0,
     and nothing downstream can improve until someone says "C_i is the consumption row". So the answer is
     persisted under u3ve.bindings.<payload id> and replayed into every later analyze(); clearing it is
     explicit, because an accidental wipe would silently reopen the whole loop. */
  /* Scope belongs in the key. assets/synth/binding-ui.js persists the same kind of assertion per NODE
     under u3ve.bindings.<nodeId> with a {schema,node,ledger} envelope, while this panel answers for a whole
     payload. Sharing the prefix with a different granularity means one writer can parse the other's envelope
     as a symbol map and rewrite it, losing data silently. A distinct prefix makes the two namespaces
     provably disjoint instead of accidentally disjoint. */
  var SCHEMA = "u3ve.bindings.payload/1.0";
  var LEDGER_KEY = "u3ve.bindings.payload.";
  function payloadId() {
    var pl = payload();
    var m = pl && pl.meta || {};
    return String(m.title || m.source || "atlas").replace(/[^a-z0-9]+/gi, "-").slice(0, 48);
  }
  function ledgerKey() { return LEDGER_KEY + payloadId(); }
  function loadLedger() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(ledgerKey()) || "null"); } catch (e) { return {}; }
    if (raw && typeof raw === "object" && raw.ledger) raw = raw.ledger;
    return raw && typeof raw === "object" ? raw : {};
  }
  function saveLedger(l) {
    try {
      localStorage.setItem(ledgerKey(), JSON.stringify({ schema: SCHEMA, payload: payloadId(), ledger: l || {} }));
    } catch (e) { /* private mode */ }
  }

  function currentNode() {
    var sel = $("#synth-node");
    return sel && sel.value ? sel.value : null;
  }
  /* the subtree of the selected node, so the panel can answer "this branch as one system"
     instead of only "the whole atlas" — the branch question is the one a modelled node raises */
  function subtreeIds(pl, root) {
    if (!pl || !root) return null;
    var kids = Object.create(null);
    (pl.nodes || []).forEach(function (x) {
      var p = x.p == null ? "" : String(x.p);
      (kids[p] || (kids[p] = [])).push(String(x.i));
    });
    var out = [], stack = [String(root)], guard = 0;
    while (stack.length && guard++ < 5000) {
      var id = stack.pop();
      if (out.indexOf(id) < 0) out.push(id);
      (kids[id] || []).forEach(function (k) { stack.push(k); });
    }
    return out.length > 1 ? out : null;
  }

  /* ---------------------------------------------------------------- lift column
     AtlasSystem.problems says how many decision problems the atlas states; ProblemLift says what stands
     between one of them and a number. The panel runs the whole contract per problem and prints the outcome
     verbatim — including the refusal, because "index-space: bind g" IS the deliverable at this stage.
     Presentation only: every value comes from U.ProblemLift, nothing is computed here. */
  function liftColumn(rep) {
    var PL = U.ProblemLift;
    if (!PL || !rep || !rep.merge || !rep.problems) return null;
    var out = [];
    (rep.problems.top || []).forEach(function (p) {
      /* prefer what the problem carries itself; the report publishes only the top slice of merge.relations */
      var rs = p.records_of && p.records_of.length ? p.records_of
        : (rep.merge.relations || []).filter(function (r) { return r.problem === p.signature; });
      var row = { id: p.id, records: rs.length, nodes: p.node_count, direction: p.direction, decision: p.decision };
      var lift = safeCall(function () { return PL.lift(p, { records: rs }); });
      if (!lift || lift.ok === false) { row.verdict = "lift failed"; row.detail = cut(lift && lift.error || "", 70); out.push(row); return; }
      row.source = (lift.provenance || {}).source || "bank";
      row.rows = lift.counts;
      row.decisions = (lift.decisions || []).map(function (d) { return d.name; });
      row.parameters = (lift.parameters || []).length;
      row.gaps = (lift.blockers || []).map(function (b) { return b.gap; });
      row.statement = cut((lift.provenance || {}).statement || "", 110);
      var prep = safeCall(function () { return PL.bind(lift, {}); });
      if (!prep || prep.ok === false) {
        row.verdict = "needs data";
        row.detail = cut((prep && (prep.note || prep.why)) || "", 70) +
          ((prep && prep.missing) ? " · " + prep.missing.slice(0, 6).join(", ") : "");
        out.push(row); return;
      }
      var runRes = safeCall(function () { return PL.run(prep, {}); });
      if (!runRes) { row.verdict = "run threw"; out.push(row); return; }
      if (runRes.ok) {
        row.verdict = "solved";
        row.detail = (runRes.direction || "") + " → " + n(runRes.value) +
          " · x=" + (runRes.x || []).slice(0, 4).map(function (d) { return d.name + "=" + n(d.value); }).join(",") +
          " · " + n(runRes.rows_used) + " row(s)";
      } else {
        row.verdict = (runRes.gap && runRes.gap.gap) || "gap";
        row.detail = cut((runRes.gap && runRes.gap.why) || "", 90);
      }
      out.push(row);
    });
    return out;
  }
  function safeCall(fn) { try { return fn(); } catch (e) { return null; } }
  function cut(t, k) { t = String(t == null ? "" : t); return t.length > k ? t.slice(0, k) + "…" : t; }

  function render(rep, scopeLabel) {
    var host = $("#asys-report"); if (!host) return;
    if (!rep) { host.innerHTML = '<div class="synth-empty">No atlas report.</div>'; return; }
    if (rep.error) { host.innerHTML = '<div class="synth-diag error"><b>atlas system</b> · ' + esc(rep.error) + "</div>"; return; }
    var c = rep.collect, mg = rep.merge.counts, cc = rep.components.counts, sc = rep.solution.counts;
    var sens = rep.sensitivity || {}, q = rep.quality || {};
    var chips = [];
    var pc = (rep.problems && rep.problems.counts) || {};
    chips.push(chip("scope " + (scopeLabel || "atlas"), true, "info"));
    chips.push(chip(n(pc.problems) + " decision problem(s) · " + n(pc.records) + " declared",
      pc.problems > 0, "info"));
    chips.push(chip(c.nodes_with_relations + "/" + c.nodes_total + " nodes with relations", true, "info"));
    chips.push(chip(mg.relations + " relations", true, "info"));
    chips.push(chip(mg.symbols + " symbols", true, "info"));
    chips.push(chip(cc.relations_distinct + " distinct statements", cc.relations_distinct < mg.relations, "info"));
    chips.push(chip(cc.relations_restatements + " restatements", false, "warn"));
    chips.push(chip("systems: " + n(cc.components), cc.components === 1, cc.components === 1 ? "ok" : "warn"));
    chips.push(chip(sens.scope_node_components + " without name merging", false, "warn"));
    chips.push(chip(n(cc.determined) + " closed", false, "warn"));
    /* "closed" means the equation/unknown arithmetic balances, nothing more. If a closed block is built
       only from statements the converter had to guess at, the block is not a model, so the panel must
       carry the qualifier in the same breath as the number and never print the count alone. */
    chips.push(chip(cc.determined ? (n(q.firm_determined) + " closed on faithful statements")
                                  : "no faithful closure", q.firm_determined > 0, q.firm_determined > 0 ? "ok" : "warn"));
    chips.push(chip((q.distinct || 0) + " distinct · " + (q.faithful || 0) + " faithful",
      (q.faith_share || 0) >= 0.7, (q.faith_share || 0) >= 0.7 ? "ok" : "warn"));
    chips.push(chip(q.unparsable + " unparsable", !q.unparsable, q.unparsable ? "error" : "ok"));
    chips.push(chip(q.non_scalar + " need a matrix layer", false, "warn"));
    chips.push(chip(sc.contradictory + " contradicting", !sc.contradictory, sc.contradictory ? "error" : "ok"));
    chips.push(chip(mg.conflicts + " value conflicts", !mg.conflicts, mg.conflicts ? "error" : "ok"));
    chips.push(chip(mg.splits + " unit splits", true, "info"));
    chips.push(chip(mg.generic + " placeholder names", false, "warn"));
    /* the stated-vs-computable gap: a decision problem whose coefficients have no source cannot be run,
       and the panel has to say so next to the problem count rather than two tables further down */
    var dt = rep.data || { counts: {}, declared_missing: [], parameters_sample: [] };
    var dn = dt.counts || {};
    chips.push(chip(n(dn.problem_parameters) + " parameters to bind · " + n(dn.parameters_reachable) + " reachable",
      (dn.problem_parameters || 0) > 0 && (dn.parameters_reachable || 0) === dn.problem_parameters,
      dt.verdict === "twin" ? "ok" : dt.verdict === "partial" ? "warn" : "error"));
    chips.push(chip(n(dn.series_in_payload) + " series row(s) · " + n(dn.datasets_present_in_payload) + "/" +
      n(dn.datasets_declared) + " datasets shipped", (dn.series_in_payload || 0) > 0,
      (dn.series_in_payload || 0) > 0 ? "ok" : "error"));

    var table = (rep.components.top || []).slice(0, 8).map(function (k) {
      return '<tr><td>' + esc(k.id) + "</td><td>" + n(k.relation_count) + "</td><td>" + n(k.distinct_relations) +
        "</td><td>" + n(k.restatements) + "</td><td>" + n(k.faithful_relations) + "/" + n(k.distinct_relations) +
        "</td><td>" + n(k.symbol_count) +
        "</td><td>" + n((k.nodes || []).length) + "</td><td>" + n((k.shared || []).length) + "</td><td>" +
        esc(k.verdict) + "</td><td>" + esc(String(k.structure || "").slice(0, 60)) + "</td></tr>";
    }).join("");
    var solved = (rep.solution.top || []).slice(0, 6).map(function (r) {
      return '<tr><td>' + esc(r.id) + "</td><td>" + esc(r.verdict) + (r.on_sketches ? " (sketch)" : "") + "</td><td>" + n(r.values) +
        "</td><td>" + n(r.conflicts) + "</td><td>" + n(r.infeasible) + "</td><td>" + esc(String(r.headline || "").slice(0, 70)) + "</td></tr>";
    }).join("");

    /* The decision layer is what the atlas is actually about: the same optimisation template restated
       across a whole family of nodes. It gets its own table because these rows are not equations and the
       component table must not be read as containing them. */
    var probs = (rep.problems && rep.problems.top || []).slice(0, 8).map(function (x) {
      return '<tr><td>' + esc(x.id) + "</td><td>" + n(x.records) + "</td><td>" + n(x.node_count) +
        "</td><td>" + esc(x.direction) + "</td><td>" + esc(x.decision) + "</td><td>" + esc(x.class) +
        "</td><td>" + n(x.objectives) + "/" + n(x.constraints) + "</td><td>" +
        /* what stands between this statement and an answer — from the module, never invented here */
        esc(String(x.needs || "—").slice(0, 60)) + "</td><td>" +
        esc(String(x.signature || "").slice(0, 90)) + "</td></tr>";
    }).join("");
    /* The binding gap: named parameters with no number, and datasets the atlas declares but does not ship.
       These are the exact to-do list between "the atlas states a problem" and "the atlas solves it", so
       they are rendered instead of being left inside a log line nobody reads. */
    var unresolved = ((dt.parameters_sample || []));
    var gapRow = '<div class="synth-small"><b>binding gap · ' + esc(dt.verdict || "n/a") + "</b> · " +
      n(dn.problem_parameters) + " parameter(s) named by " + n(dn.problems_total) + " problem(s), " +
      n(dn.parameters_with_value) + " with a value, " + n(dn.parameters_reachable) + " reachable from " +
      n(dn.series_in_payload) + " series row(s)" +
      (unresolved.length ? " — " + esc(unresolved.slice(0, 12).join(", ")) + (unresolved.length > 12 ? " …" : "") : "") +
      "</div>";
    /* Candidates, not conclusions. U.Bindings refuses to commit a parameter to a series on node scope
       alone, so the honest panel state is "here is what to check" — rendering only the reachable count
       would hide the one artefact a human can actually act on. */
    var bindingRows = (dt.bindings || []).filter(function (b) { return !b.bound && (b.candidates || []).length; });
    var ledgerNow = loadLedger();
    var confirmed = Object.keys(ledgerNow).sort();
    var bindBlock = (confirmed.length ? '<div class="synth-small"><b>declared by you</b> · ' +
      n(confirmed.length) + " binding(s) in the ledger: " +
      esc(confirmed.slice(0, 8).map(function (k) { return k + " \u2192 " + ledgerNow[k]; }).join(", ")) +
      (confirmed.length > 8 ? " \u2026" : "") +
      ' <button type="button" class="btn asys-mini" id="asys-clear-ledger">clear ledger</button></div>' : "") +
      (bindingRows.length ?
      '<div class="synth-small"><b>parameter \u2192 series candidates</b></div>' +
      '<div class="synth-small">' + n(bindingRows.length) + " parameter(s) have a candidate dataset but no " +
      "declared mapping. Scope evidence ('the node points at this dataset') is deliberately NOT a binding: " +
      "confirming a candidate writes it into the bindings ledger, and the next run treats it as declared.</div>" +
      '<table class="synth-table"><thead><tr><th>parameter</th><th>candidates (with the reason for the score)</th><th>confirm</th></tr></thead><tbody>' +
      bindingRows.slice(0, 8).map(function (b) {
        var btns = (b.candidates || []).slice(0, 2).map(function (c) {
          return '<button type="button" class="btn asys-mini asys-confirm" data-sym="' + esc(b.symbol) +
            '" data-ds="' + esc(c.dataset) + '">use ' + esc(c.dataset) + "</button>";
        }).join(" ");
        return "<tr><td><b>" + esc(b.symbol) + "</b></td><td>" +
          b.candidates.map(function (c) {
            return esc(c.dataset) + ' <span class="synth-dim">(' + esc((c.reasons || []).join(", ")) + ")</span>";
          }).join("<br>") + "</td><td>" + btns + "</td></tr>";
      }).join("") + "</tbody></table>" : "");
    var conflictBlock = (dt.binding_conflicts || []).length ? (
      '<div class="synth-diag warn"><b>binding conflict</b> · ' +
      esc(dt.binding_conflicts.join(" · ")) +
      '</div><div class="synth-small">a payload-declared binding outranks a local judgement by design: ' +
      "the same corpus must not compute to different numbers depending on whose browser recorded a click. " +
      "Fix the source, or clear your ledger.</div>") : "";
    var declaredNote = dt.declared_bindings ? ('<div class="synth-small"><b>' + n(dt.declared_bindings) +
      "</b> binding(s) declared by the payload itself (facts that travel with the corpus).</div>") : "";
    var missingDs = (dt.declared_missing || []).slice(0, 8).map(function (d) {
      return '<div class="synth-diag error"><b>' + esc(d) + "</b> · declared by a node, absent from payload.series → " +
        "coefficients from this source cannot be bound</div>";
    }).join("");
    var conflicts = (rep.merge.conflicts || []).slice(0, 6).map(function (x) {
      return '<div class="synth-diag error"><b>' + esc(x.symbol) + "</b> · " + esc(x.message) + "</div>";
    }).join("");
    var splits = (rep.merge.splits || []).slice(0, 6).map(function (x) {
      return '<div class="synth-diag warn"><b>' + esc(x.name) + "</b> · " + esc(x.reason) + " (" +
        (x.units || []).join(" vs ") + ") → not merged</div>";
    }).join("");
    var reasons = Object.keys(q.parse_reasons || {}).slice(0, 5).map(function (k) {
      return esc(k) + " ×" + q.parse_reasons[k];
    }).join(" · ");

    /* the lift column: one row per stated decision problem, and the named distance to a number */
    var lifts = liftColumn(rep) || [];
    var solvedN = lifts.filter(function (x) { return x.verdict === "solved"; }).length;
    var liftRows = lifts.map(function (x) {
      var cn = x.rows || {};
      return '<tr><td>' + esc(x.id) + "</td><td>" + n(x.records) + "</td><td>" + esc(x.source) +
        "</td><td>" + esc(x.direction || "—") + "</td><td>" + esc((x.decisions || []).join(",") || "—") +
        "</td><td>" + n(cn.linear) + "/" + n(cn.index_sums) + "/" + n(cn.nonlinear) + "/" + n(cn.fragments) +
        "</td><td>" + n(x.parameters) + "</td><td>" +
        '<span class="synth-chip ' + (x.verdict === "solved" ? "ok" : "warn") + '">' + esc(x.verdict) + "</span>" +
        "</td><td>" + esc(x.detail || "") + "</td></tr>";
    }).join("");
    if (lifts.length) {
      chips.push(chip(solvedN + "/" + lifts.length + " problem(s) reach a number", solvedN > 0,
        solvedN > 0 ? "ok" : "warn"));
    }

    host.innerHTML = '<div class="synth-diagnosis">' + chips.join(" ") +
      '<div class="synth-small"><b>' + esc(rep.components.headline || "") + "</b></div>" +
      '<div class="synth-small">' + esc(sens.note || "") + "</div>" +
      (probs ? '<div class="synth-table-wrap"><table class="synth-table"><thead><tr><th>problem</th><th>records</th><th>nodes</th><th>direction</th><th>decision</th><th>class</th><th>obj/cons</th><th>to solve it</th><th>statement</th></tr></thead><tbody>' + probs + "</tbody></table></div>" : "") +
      (liftRows ? '<div class="synth-table-wrap"><table class="synth-table"><thead><tr><th>lift</th><th>rows</th><th>source</th><th>dir</th><th>decisions</th><th>lin/isum/nl/frag</th><th>params</th><th>outcome</th><th>what stands in the way</th></tr></thead><tbody>' + liftRows + "</tbody></table></div>" : "") +
      gapRow + bindBlock + declaredNote + conflictBlock + missingDs +
      (table ? '<div class="synth-table-wrap"><table class="synth-table"><thead><tr><th>component</th><th>rel</th><th>distinct</th><th>restated</th><th>faithful</th><th>sym</th><th>nodes</th><th>shared</th><th>structure</th><th>note</th></tr></thead><tbody>' + table + "</tbody></table></div>" : "") +
      (solved ? '<div class="synth-table-wrap"><table class="synth-table"><thead><tr><th>solve</th><th>verdict</th><th>values</th><th>conf</th><th>inf</th><th>headline</th></tr></thead><tbody>' + solved + "</tbody></table></div>" : "") +
      (conflicts || splits ? conflicts + splits : "") +
      (reasons ? '<div class="synth-small">parse failures: ' + reasons + "</div>" : "") +
      '<pre class="synth-raw">' + esc(rep.explain || "") + "</pre>" +
      "</div>";
    var st = $("#asys-status");
    if (st) {
      st.textContent = n(cc.components) + " system(s) from " + n(mg.relations) + " relations";
      st.className = "tag " + (cc.components === 1 ? "" : "synth-quality warn");
    }
  }

  function run(opts) {
    opts = opts || {};
    var pl = payload();
    if (!pl || !(pl.nodes || []).length) {
      var host = $("#asys-report");
      if (host) host.innerHTML = '<div class="synth-empty">No atlas payload is loaded in this page.</div>';
      return null;
    }
    var ids = null, label = "atlas (" + pl.nodes.length + " nodes)";
    if (opts.subtree) {
      /* the node selector lists the page tree (AtlasData), which is not necessarily the shipped
         payload's id space; an explicit root always wins so the scope is testable from either */
      var root = opts.root || currentNode();
      var known = Object.create(null);
      (pl.nodes || []).forEach(function (x) { known[String(x.i)] = 1; });
      if (!root || !known[root]) {
        if (host0()) host0().innerHTML = '<div class="synth-empty">Selected node &laquo;' + esc(root || "none") +
          '&raquo; is not in the shipped payload, so there is no subtree to scope to.</div>';
        return null;
      }
      ids = subtreeIds(pl, root);
      if (!ids) {
        if (host0()) host0().innerHTML = '<div class="synth-empty">' + esc(root) + " has no descendants carrying relations.</div>";
        return null;
      }
      label = "subtree of " + root + " (" + ids.length + " nodes)";
    }
    var rep;
    try { rep = U.AtlasSystem.analyze(pl, { ids: ids, bindings: loadLedger() }); }
    catch (e) {
      if (host0()) host0().innerHTML = '<div class="synth-diag error"><b>atlas system</b> · ' + esc(e && e.message) + "</div>";
      return null;
    }
    U.AtlasSystemUI.last = rep;
    rep.scope = label;
    render(rep, label);
    return rep;
  }
  function host0() { return $("#asys-report"); }

  function copy() {
    var rep = U.AtlasSystemUI.last; if (!rep) return;
    var txt = rep.explain + "\n\n" + JSON.stringify({ counts: rep.components.counts, merge: rep.merge.counts, solution: rep.solution.counts, sensitivity: rep.sensitivity }, null, 2);
    U.copyText(txt).then(function (ok) {
      var st = $("#asys-status");
      if (st) st.textContent = ok ? "report copied" : "clipboard unavailable";
    });
  }

  function init() {
    var runBtn = $("#asys-run"), subBtn = $("#asys-subtree"), copyBtn = $("#asys-copy");
    if (!runBtn) return;
    runBtn.addEventListener("click", function () { run({}); });
    var repHost = host0();
    if (repHost) repHost.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      if (t.id === "asys-clear-ledger") { saveLedger({}); run({}); return; }
      if (!/\basys-confirm\b/.test(t.className || "")) return;
      var sym = t.getAttribute("data-sym"), ds = t.getAttribute("data-ds");
      if (!sym || !ds || !U.Bindings || !U.Bindings.confirm) return;
      /* confirm() is the only sanctioned way in: it returns a new ledger, so a stale panel click cannot
         corrupt the persisted map, and the reason for the score stays visible in the report */
      saveLedger(U.Bindings.confirm(loadLedger(), sym, ds));
      run({});
    });
    if (subBtn) subBtn.addEventListener("click", function () { run({ subtree: true }); });
    if (copyBtn) copyBtn.addEventListener("click", copy);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  U.AtlasSystemUI = { run: run, render: render, copy: copy, subtreeIds: subtreeIds, last: null };
})(typeof window !== "undefined" ? window : globalThis);

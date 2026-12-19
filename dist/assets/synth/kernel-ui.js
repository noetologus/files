/* Synthesis Studio kernel panel. Thin presentation over SynthKernel. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var $ = function (s) { return document.querySelector(s); };
  var lastDiscovery = null;
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(v, d) { return typeof v === "number" && isFinite(v) ? v.toFixed(d == null ? 3 : d) : "—"; }
  function chip(label, ok, kind) { return '<span class="synth-chip ' + (ok ? "ok" : (kind || "warn")) + '">' + esc(label) + "</span>"; }

  function render(rep) {
    var host = $("#kernel-report"); if (!host) return;
    if (!rep) { host.innerHTML = '<div class="synth-empty">No kernel report.</div>'; return; }
    var st = rep.layers.structure || {}, un = rep.layers.units || {}, cf = rep.layers.conflicts || {}, so = rep.layers.solve || {}, id = rep.layers.diagnosis && rep.layers.diagnosis.layers && rep.layers.diagnosis.layers.identifiability;
    var chips = [];
    chips.push(chip("kernel " + (rep.ok ? "closed" : "needs work"), rep.ok));
    if (st.gap) chips.push(chip("structure " + st.gap.verdict, st.gap.verdict === "determined"));
    chips.push(chip("units " + (un.ok ? "consistent" : (un.errors || []).length + " error(s)"), !!un.ok));
    chips.push(chip("conflicts " + (cf.ok ? "none" : (cf.counts || {}).conflicts || (cf.conflicts || []).length), !!cf.ok));
    if (so && so.ok != null) chips.push(chip("solve " + (so.ok ? "ok" : "failed"), !!so.ok));
    if (id && id.verdict) chips.push(chip("estimability " + id.verdict, id.verdict === "identifiable"));
    var actions = (rep.plan && rep.plan.actions || []).map(function (a) {
      var cls = a.severity === "error" ? "error" : a.severity === "warn" ? "warn" : a.severity === "ok" ? "ok" : "info";
      return '<div class="synth-diag ' + cls + '"><b>' + esc(a.code) + "</b> · " + esc(a.message) + (a.fix ? ' <i>→ ' + esc(a.fix) + "</i>" : "") + "</div>";
    }).join("");
    var disc = rep.layers.discovery;
    var discLine = "";
    if (disc && disc.ok) {
      discLine = '<div class="synth-small mono">discovery · ' + esc(disc.model.map(function (m) { return fmt(m.coefficient, 6) + "·" + m.term; }).join(" + ")) + " · rmse " + fmt(disc.rmse, 8) + " · R² " + fmt(disc.r2, 5) + "</div>";
    } else if (disc && disc.error) discLine = '<div class="synth-small">discovery: ' + esc(disc.error) + "</div>";
    var units = (un.errors || []).length ? '<div class="synth-small">' + un.errors.map(function (e) { return esc(e.message); }).join(" · ") + "</div>" : "";
    host.innerHTML = '<div class="synth-diagnosis">' + chips.join(" ") +
      '<div class="synth-small"><b>' + esc(rep.summary || "") + "</b></div>" +
      '<div class="synth-small">plan: ' + esc((rep.plan && rep.plan.order || []).join(" → ")) + "</div>" +
      discLine + units + actions + "</div>";
    var status = $("#kernel-status"); if (status) { status.textContent = rep.ok ? "kernel closed" : "kernel needs work"; status.className = "tag " + (rep.ok ? "" : "synth-quality warn"); }
  }

  function current() { return U.SynthUI && U.SynthUI.state ? U.SynthUI.state.bank : null; }
  function run() {
    var bank = current(); if (!bank) { render(null); return; }
    var dataset = (bank.datasets && bank.datasets[0] && bank.datasets[0].id) || null;
    var rep = U.SynthKernel.analyze(bank, { dataset: dataset });
    U.SynthKernelUI.last = rep;
    render(rep);
    return rep;
  }
  function units() {
    var bank = current(); if (!bank) return;
    var r = U.SynthUnits.checkBank(bank);
    render({ ok: r.ok, summary: r.ok ? "units consistent" : "unit errors", layers: { structure: {}, units: r, conflicts: { ok: true }, diagnosis: {} }, plan: { actions: (r.errors || []).map(function (e) { return { severity: "error", code: e.code, message: e.message, fix: "correct the unit or expression" }; }), order: [] } });
  }
  function applyDiscovery() {
    var bank = current(), pick = lastDiscovery;
    if (!bank || !pick || !pick.r.ok) return;
    var d = pick.d, r = pick.r;
    var b = U.SynthDiscover.applyToBank(bank, d.id, r);
    if (!b) return;
    U.SynthUI.loadBank(b);
    var target = d.symbol || d.base;
    var eq = b.equations.filter(function (e) { return e.target === target; })[0] || b.equations[b.equations.length - 1];
    var status = $("#synth-status"); if (status) status.textContent = "discovered equation applied · " + (eq ? eq.lhs + " = " + eq.rhs : "ok");
  }
  function discover() {
    var bank = current(); if (!bank) return;
    var d = (bank.datasets || [])[0]; if (!d) { $("#kernel-report").innerHTML = '<div class="synth-empty">No dataset in this bank. Load the dataset preset or add series data.</div>'; return; }
    var r = U.SynthDiscover.discoverBank(bank, d.id, { maxTerms: 5 });
    var host = $("#kernel-report");
    if (!r.ok) { host.innerHTML = '<div class="synth-diag error"><b>discovery</b> · ' + esc(r.error) + "</div>"; return; }
    lastDiscovery = { r: r, d: d };
    host.innerHTML = '<div class="synth-diagnosis"><div class="synth-small"><b>discovery candidate</b> · ' + esc(d.id) + '</div><div class="synth-small mono">' + esc(r.model.map(function (m) { return fmt(m.coefficient, 8) + "·" + m.term; }).join(" + ")) + '</div><div class="synth-small">rmse ' + fmt(r.rmse, 10) + ' · R² ' + fmt(r.r2, 6) + ' · BIC ' + fmt(r.bic, 4) + ' · candidate only</div>' +
      '<div class="synth-controls" style="margin-top:8px"><button class="btn primary" id="kernel-apply-discovery" type="button">Apply discovered equation</button></div></div>';
    var apply = $("#kernel-apply-discovery");
    if (apply) apply.addEventListener("click", applyDiscovery);
  }
  function init() {
    var runBtn = $("#kernel-run"), unitBtn = $("#kernel-units"), discBtn = $("#kernel-discover");
    if (runBtn) runBtn.addEventListener("click", run);
    if (unitBtn) unitBtn.addEventListener("click", units);
    if (discBtn) discBtn.addEventListener("click", discover);
    ["#synth-parse", "#synth-reset", "#synth-solve"].forEach(function (sel) { var el = $(sel); if (el) el.addEventListener("click", function () { setTimeout(run, 260); }); });
    var preset = $("#synth-preset"); if (preset) preset.addEventListener("change", function () { setTimeout(run, 300); });
    var node = $("#synth-node"); if (node) node.addEventListener("change", function () { setTimeout(run, 300); });
    setTimeout(run, 500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  U.SynthKernelUI = { run: run, units: units, discover: discover, applyDiscovery: applyDiscovery, render: render, last: null };
})(window);

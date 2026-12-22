/* V22 UI: the primary user path. Select an archetype, select a member node,
   press "Synthesize archetype", and read unit provenance + Deriver identity
   without leaving synthesis.html. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fmt(v, d) {
    return typeof v === "number" && isFinite(v) ? v.toFixed(d == null ? 6 : d) : "—";
  }
  function data() { return U.V22Data || null; }
  function safeName(s) {
    return String(s || "series").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "series";
  }
  /* The V22 result is a set of certified statistics, not yet a bank. Make the
     handoff explicit: each series becomes a CV = std/|mean| surface whose two
     axes are the observed mean and std, so 01 · FRAGMENT BANK can render it. */
  function bankFromResult(r) {
    if (!r || !r.series || !r.series.length) throw new Error("V22 result has no series to load");
    var symbols = Object.create(null), equations = [], used = Object.create(null);
    r.series.forEach(function (s, i) {
      var code = safeName(s.code || ("s" + i)), base = code, n = 2;
      while (used[code]) code = base + "_" + (n++);
      used[code] = 1;
      var mean = typeof s.mean === "number" && isFinite(s.mean) ? s.mean : 1;
      var std = typeof s.std === "number" && isFinite(s.std) ? s.std : Math.max(Math.abs(mean) * 0.1, 0.1);
      var meanSpan = Math.max(Math.abs(mean) * 0.5, 0.5);
      var stdSpan = Math.max(Math.abs(std) * 0.5, 0.1);
      var meanId = "mean_" + code, stdId = "std_" + code, cvId = "cv_" + code;
      symbols[meanId] = { role: "independent", min: mean - meanSpan, max: mean + meanSpan, value: mean, unit: s.unit || "", label: "mean " + s.code, source: "v22" };
      symbols[stdId] = { role: "independent", min: Math.max(0, std - stdSpan), max: std + stdSpan, value: std, unit: s.unit || "", label: "std " + s.code, source: "v22" };
      symbols[cvId] = { role: "output", unit: "1", label: "CV " + s.code, source: "v22" };
      equations.push({
        id: "v22_cv_" + code, lhs: cvId, rhs: stdId + " / abs(" + meanId + ")",
        target: cvId, kind: "assignment", source: "Archetype · " + (r.archetype && r.archetype.id || "archetype") + " · " + (r.node || "")
      });
    });
    var bank = U.SynthesisBank.normalize({
      schema: "u3ve.bank/1.2", id: "v22-" + String(r.archetype && r.archetype.id || "archetype").toLowerCase(),
      title: "Archetype · " + (r.archetype && r.archetype.id || "archetype") + " · " + (r.node || ""),
      description: "Archetype synthesis loaded into the fragment bank: CV surfaces over mean and standard deviation.",
      symbols: symbols, equations: equations, constraints: [], datasets: [],
      meta: { v22: { archetype: r.archetype && r.archetype.id, node: r.node, dataset: r.binding && r.binding.dataset, series: r.series.length } }
    });
    return bank;
  }
  function archetypeById(id) {
    var list = data().archetypes.archetypes || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function fillArchetypes() {
    var sel = $("#v22-archetype");
    if (!sel) return;
    var list = (data().archetypes.archetypes || []).slice();
    sel.innerHTML = list.map(function (a) {
      var title = (a.titles && a.titles[0]) || "";
      return '<option value="' + esc(a.id) + '">' + esc(a.id + (title ? " · " + title : "")) + "</option>";
    }).join("");
    sel.value = list.some(function (a) { return a.id === "A60"; }) ? "A60" : (list[0] && list[0].id || "");
    fillNodes();
  }
  function fillNodes() {
    var sel = $("#v22-node"), arch = archetypeById($("#v22-archetype").value);
    if (!sel || !arch) return;
    var ids = arch.node_ids || [];
    sel.innerHTML = ids.map(function (id) { return '<option value="' + esc(id) + '">' + esc(id) + "</option>"; }).join("");
    sel.value = ids.indexOf("G45G_FR_solar") >= 0 ? "G45G_FR_solar" : (ids[0] || "");
    updateSupport();
  }
  function updateSupport() {
    var archId = $("#v22-archetype").value;
    var binding = (data().bindings.bindings || []).filter(function (b) {
      return b.archetype === archId && b.dataset && b.axis && b.op;
    })[0];
    var btn = $("#v22-run"), status = $("#v22-status");
    if (btn) btn.disabled = !binding;
    if (status && !U.V22UI.state.last) {
      status.textContent = binding ? "ready · " + archId + " binding" : "no aggregate binding for " + archId;
    }
  }
  function setActions(enabled) {
    ["#v22-load", "#v22-stand"].forEach(function (sel) { var b = $(sel); if (b) b.disabled = !enabled; });
  }
  function render(r) {
    var status = $("#v22-status"), report = $("#v22-report"), series = $("#v22-series");
    setActions(true);
    if (status) status.textContent = r.status === "ok"
      ? "ok · " + r.series.length + " series · " + r.equations.length + " equations"
      : "blocked · " + Object.keys(r.checks).filter(function (k) { return !r.checks[k]; }).join(",");
    var id = r.deriver.identities[0] || {};
    var units = r.unit_provenance;
    if (report) {
      report.innerHTML =
        '<div class="synth-diag info"><b>Unit provenance</b> · ' + esc(units.dataset) +
          ' · expected ' + esc(units.expected_unit) + ' · series ' + esc(units.series_units.join(", ") || "none") +
          ' · unknown ' + esc(units.unknown_units) + "</div>" +
        '<div class="synth-diag info"><b>Deriver identity</b> · <code>' + esc(id.relation || "none") +
          "</code> · certified: " + esc(id.certified || "none") + " · residual " + esc(id.max_abs_residual) + "</div>" +
        '<div class="synth-small">Archetype ' + esc(r.archetype.id) + ' · node ' + esc(r.node) +
          ' · binding ' + esc(r.binding.dataset) + ' axis=' + esc(r.binding.axis) +
          ' op=' + esc(r.binding.op) + " · " + esc(r.deriver.summary.series) + " bank series</div>";
    }
    if (series) {
      series.innerHTML = '<table class="synth-table"><thead><tr><th>series</th><th>unit</th><th>mean</th><th>std</th><th>CV</th><th>points</th></tr></thead><tbody>' +
        r.series.map(function (s) {
          return "<tr><td class=\"mono\">" + esc(s.code) + "</td><td>" + esc(s.unit) + "</td><td class=\"mono\">" +
            fmt(s.mean) + "</td><td class=\"mono\">" + fmt(s.std) + "</td><td class=\"mono\">" +
            fmt(s.cv) + "</td><td>" + esc(s.points) + "</td></tr>";
        }).join("") + "</tbody></table>";
    }
  }
  function run() {
    var status = $("#v22-status");
    try {
      if (!data()) throw new Error("V22 data layer is not loaded");
      if (!U.V22) throw new Error("V22 synthesis core is not loaded");
      var r = U.V22.build({
        archetypeId: $("#v22-archetype").value,
        nodeId: $("#v22-node").value,
        data: data()
      });
      U.V22UI.state.last = r;
      render(r);
      return r;
    } catch (e) {
      /* The panel is the report: a refusal is shown where the result would be.
         Rethrowing only put an uncaught error in the console of a working page. */
      U.V22UI.state.last = null;
      setActions(false);
      if (status) status.textContent = "failed · " + e.message;
      if ($("#v22-report")) $("#v22-report").innerHTML = '<div class="synth-diag error"><b>v22.error</b> · ' + esc(e.message) + "</div>";
      return null;
    }
  }
  function ensureResult() {
    return U.V22UI.state.last || run();
  }
  function loadIntoBank() {
    var r = ensureResult();
    if (!r) return null;
    if (!U.SynthUI || typeof U.SynthUI.loadBank !== "function") throw new Error("Fragment Bank is not ready");
    var bank = bankFromResult(r);
    U.SynthUI.loadBank(bank);
    if ($("#v22-status")) $("#v22-status").textContent = "loaded · " + bank.equations.length + " CV equations in 01 · FRAGMENT BANK";
    var target = document.getElementById("synth-text") || document.getElementById("synth-panel");
    if (target && target.scrollIntoView) target.scrollIntoView({ block: "center" });
    return bank;
  }
  function openStand() {
    var r = ensureResult();
    if (!r) return null;
    if (!U.Synthesis || typeof U.Synthesis.openInStand !== "function") throw new Error("Main stand handoff is not ready");
    return U.Synthesis.openInStand(bankFromResult(r), { resolution: 36 });
  }
  function save() {
    var r = U.V22UI.state.last;
    if (!r) r = run();
    if (!r) return null;
    var blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "v22-archetype-synthesis.json";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }
  function init() {
    if (!$("#v22-panel")) return;
    U.V22UI.state.last = null;
    if (!data()) {
      $("#v22-status").textContent = "failed · V22 data layer is not loaded";
      return;
    }
    fillArchetypes();
    $("#v22-archetype").addEventListener("change", fillNodes);
    $("#v22-run").addEventListener("click", function () { try { run(); } catch (e) {} });
    $("#v22-load").addEventListener("click", function () { try { loadIntoBank(); } catch (e) { if ($("#v22-status")) $("#v22-status").textContent = "failed · " + e.message; } });
    $("#v22-stand").addEventListener("click", function () { try { openStand(); } catch (e) { if ($("#v22-status")) $("#v22-status").textContent = "failed · " + e.message; } });
    $("#v22-save").addEventListener("click", function () { try { save(); } catch (e) { if ($("#v22-status")) $("#v22-status").textContent = "failed · " + e.message; } });
    setActions(false);
  }
  U.V22UI = { state: { last: null }, run: run, render: render, save: save, bankFromResult: bankFromResult, loadIntoBank: loadIntoBank, openStand: openStand };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(window);

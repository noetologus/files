/* Deterministic report and certificate. Timestamps are present for humans and
   excluded from the hashes, so two runs of the same commit compare cleanly. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function layers(project, mat) {
    return Object.keys(mat.layers || {}).sort().map(function (id) {
      var l = mat.layers[id];
      return { id: id, title: l.title, kind: l.kind, fidelity: l.fidelity || "L1", status: l.status,
        enabled: !!mat.enabled[id], source: l.source || null };
    });
  }
  function pins(project) {
    var out = {};
    Object.keys(project.pins || {}).sort().forEach(function (alias) {
      var p = project.pins[alias];
      out[alias] = { projectId: p.projectId, branch: p.branch || "main", commit: p.commit || null, stateHash: p.stateHash || null };
    });
    return out;
  }
  function resultHash(result) {
    if (!result) return null;
    return U.Hash.resultHash({ status: result.status || "ok", objective: result.objective == null ? null : result.objective,
      values: result.values || {}, solver: result.solver || null,
      tolerances: result.tolerances || {} });
  }

  function certificate(project, gates, opts) {
    opts = opts || {};
    var mat = gates && gates.materialized || U.Journal.materialize(project);
    var refusals = (gates && gates.refusals || []).map(function (r) {
      return { code: r.code, construct: r.construct, why: r.why, unlock: r.unlock, severity: r.severity };
    });
    return {
      schema: "u3ve.certificate/1.0",
      stateHash: gates && gates.stateHash || U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins }),
      resultHash: opts.resultHash || resultHash(opts.result),
      journalHash: U.Hash.journalHash(project.journal),
      projectId: project.id, branch: project.head.branch, commitId: project.head.commit,
      atlasVersion: project.prototype && project.prototype.atlasVersion || null,
      pins: pins(project), layers: layers(project, mat),
      fidelityMap: U.Refine.fidelityMap(mat),
      solver: opts.solver || { name: gates && gates.route && gates.route.id || "none", tolerances: project.settings.solverTolerances },
      unitsAudit: gates && gates.units || "UNKNOWN",
      warnings: (gates && gates.warnings || []).map(function (w) { return { code: w.code, construct: w.construct, why: w.why }; }),
      refusals: refusals,
      generatedAt: opts.at || new Date().toISOString()
    };
  }

  function markdown(project, gates, opts) {
    opts = opts || {};
    var cert = certificate(project, gates, opts);
    var lines = [];
    lines.push("# " + (project.title || "U3VE project"));
    lines.push("");
    lines.push("- project: `" + project.id + "`");
    lines.push("- branch: `" + cert.branch + "`");
    lines.push("- commit: `" + (cert.commitId || "—") + "`");
    lines.push("- stateHash: `" + cert.stateHash + "`");
    if (cert.resultHash) lines.push("- resultHash: `" + cert.resultHash + "`");
    lines.push("");
    lines.push("## Layers");
    lines.push("");
    cert.layers.forEach(function (l) { lines.push("- " + (l.enabled ? "✓" : "☐") + " " + l.id + " · " + l.kind + " · " + l.fidelity + (l.status === "draft" ? " · DRAFT" : "")); });
    lines.push("");
    lines.push("## Gates");
    lines.push("");
    lines.push("- units: " + cert.unitsAudit);
    lines.push("- route: " + (gates && gates.route && gates.route.id || "refused"));
    lines.push("- structure: " + (gates && gates.structure && gates.structure.square ? "square" : "not square"));
    if (gates && gates.structure) {
      lines.push("- equations / unknowns: " + gates.structure.equations + " / " + gates.structure.unknowns);
      lines.push("- DM over / under: " + (gates.structure.unmatchedEquations || []).length + " / " + (gates.structure.unmatchedVariables || []).length);
      lines.push("- SCC / BLT blocks: " + ((gates.structure.blocks || []).length));
      if (gates.structure.blocks && gates.structure.blocks.length) {
        lines.push("- BLT order: " + gates.structure.blocks.map(function (b) { return b.id + "(" + b.equations.join(",") + ")"; }).join(" → "));
      }
    }
    lines.push("");
    lines.push("## Provenance");
    lines.push("");
    lines.push("- atlasVersion: `" + (cert.atlasVersion || "—") + "`");
    lines.push("- snapshotHash: `" + (project.prototype && project.prototype.snapshotHash || "—") + "`");
    lines.push("- journalHash: `" + cert.journalHash + "`");
    var ds = Object.keys(project.datasets || {});
    lines.push("- datasets: " + (ds.length ? ds.join(", ") : "_none_"));
    lines.push("");
    if (cert.warnings.length) {
      lines.push("## Warnings");
      lines.push("");
      cert.warnings.forEach(function (w) { lines.push("- `" + w.code + "` · " + w.construct + " · " + w.why); });
      lines.push("");
    }
    lines.push("## Refusals");
    lines.push("");
    if (!cert.refusals.length) lines.push("_none_");
    else cert.refusals.forEach(function (r) { lines.push("- `" + r.code + "` · " + r.construct + " · " + r.why + " → " + r.unlock); });
    lines.push("");
    lines.push("## Pins");
    lines.push("");
    var names = Object.keys(cert.pins);
    if (!names.length) lines.push("_none_");
    else names.forEach(function (a) { lines.push("- `" + a + "` → " + cert.pins[a].projectId + " @ " + (cert.pins[a].commit || "—") + " · `" + (cert.pins[a].stateHash || "—") + "`"); });
    lines.push("");
    lines.push("## Fidelity map");
    lines.push("");
    var fm = Object.keys(cert.fidelityMap);
    if (!fm.length) lines.push("_empty_");
    else fm.forEach(function (k) { lines.push("- `" + k + "` → " + cert.fidelityMap[k]); });
    lines.push("");
    return lines.join("\n");
  }

  function json(project, gates, opts) {
    return JSON.stringify(certificate(project, gates, opts), null, 2);
  }

  function verify(cert) {
    var problems = [];
    if (!cert || cert.schema !== "u3ve.certificate/1.0") problems.push("SCHEMA-VERSION");
    if (!/^sha256:[0-9a-f]{64}$/.test(String(cert && cert.stateHash))) problems.push("STATE-HASH");
    if (!/^sha256:[0-9a-f]{64}$/.test(String(cert && cert.journalHash))) problems.push("JOURNAL-HASH");
    if (cert && cert.resultHash && !/^sha256:[0-9a-f]{64}$/.test(String(cert.resultHash))) problems.push("RESULT-HASH");
    return { ok: !problems.length, problems: problems };
  }
  function compare(a, b, opts) {
    opts = opts || {};
    var metrics = opts.metrics || ["objective", "cost", "co2", "deficit"];
    var rows = [];
    metrics.forEach(function (m) {
      var av = a && a[m] == null ? null : Number(a[m]);
      var bv = b && b[m] == null ? null : Number(b[m]);
      if (av == null && bv == null) return;
      var delta = av != null && bv != null ? bv - av : null;
      rows.push({ metric: m, a: av, b: bv, delta: delta, percent: delta != null && av ? (delta / av) * 100 : null });
    });
    return rows;
  }
  U.Report = { certificate: certificate, markdown: markdown, json: json, resultHash: resultHash, verify: verify, compare: compare };
})(typeof window !== "undefined" ? window : globalThis);

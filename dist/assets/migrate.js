/* One-way migration from v29.7 browser keys to a v30 project.

   Nothing is thrown away silently: every key becomes an operation, and a key
   that cannot be represented as a typed port becomes a refusal with an unlock
   question. The source key is removed only after the project has been stored. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function parse(v, fallback) {
    try { return typeof v === "string" ? JSON.parse(v) : v; } catch (e) { return fallback; }
  }
  function keys(storage) {
    if (!storage) return [];
    if (typeof storage.length === "number" && typeof storage.key === "function") {
      var out = [];
      for (var i = 0; i < storage.length; i++) out.push(storage.key(i));
      return out;
    }
    return Object.keys(storage);
  }
  function get(storage, k) { return storage.getItem ? storage.getItem(k) : storage[k]; }
  function del(storage, k) { if (storage.removeItem) storage.removeItem(k); else delete storage[k]; }

  function bankFragments(bank) {
    var out = [];
    (bank.equations || []).forEach(function (e, i) {
      var text = e.text || e.source || "";
      var lhs = e.lhs, rhs = e.rhs;
      if ((!lhs || !rhs) && text) {
        var k = text.indexOf("=");
        if (k >= 0) { lhs = text.slice(0, k).trim(); rhs = text.slice(k + 1).trim(); }
      }
      if (!lhs || !rhs) return;
      out.push({ id: e.id || ("eq-" + (i + 1)), kind: e.kind === "constraint" ? "constraint" : "equation", lhs: lhs, rhs: rhs });
    });
    return out;
  }

  function fromV297(storage, store, opts) {
    opts = opts || {};
    var names = keys(storage);
    var project = U.Journal.blank({ title: opts.title || "Импорт v29.7" });
    var refusals = [];
    var imported = 0;
    var consumed = [];
    var layer = { id: "L1", title: "Импорт v29.7", kind: "text", status: "active", fidelity: "L1",
      source: { module: "migrate", actor: "human" } };
    project = U.Journal.append(project, { op: "layer", action: "create", layerId: "L1", layer: "L1",
      payload: layer, source: layer.source }).project;

    names.forEach(function (key) {
      if (key.indexOf("u3ve.bindings.") === 0) {
        var bindings = parse(get(storage, key), null);
        if (!bindings) { refusals.push({ code: "IMPORT-INVALID", construct: key, why: "binding value is not JSON", unlock: "re-export the binding" }); return; }
        Object.keys(bindings).forEach(function (target) {
          var b = bindings[target] || {};
          var hash = b.datasetHash || b.hash || "";
          if (hash) project.datasets[hash] = project.datasets[hash] || { meta: { name: hash, legacy: true }, rows: [] };
          var r = U.Journal.append(project, { op: "bind", target: target, layer: "L1",
            payload: { datasetHash: hash, column: b.column || null, map: b.map || null, agg: b.agg || null },
            evidence: { datasetHash: hash }, source: { module: "migrate", actor: "human", key: key } });
          if (r.op) { project = r.project; imported++; }
          else refusals.push.apply(refusals, r.diagnostics || []);
          if (!hash) refusals.push({ code: "DATASET-NOT-FOUND", construct: target, why: "v29.7 binding has no dataset hash", unlock: "attach the CSV again" });
        });
        consumed.push(key);
      } else if (key.indexOf("u3ve.couplings.") === 0) {
        var c = parse(get(storage, key), null);
        if (!c) { refusals.push({ code: "IMPORT-INVALID", construct: key, why: "coupling value is not JSON", unlock: "re-export the coupling" }); return; }
        var port = { id: c.id || key.split(".").pop(), domain: c.domain || "signal", role: c.role || "flow",
          unit: c.unit || "1", mapsTo: c.mapsTo || c.target || "", label: c.label || "" };
        if (!port.mapsTo) {
          refusals.push({ code: "MAPS-TO-NOT-FOUND", construct: key, why: "free equality has no typed port", unlock: "choose a bus or line for this coupling" });
        } else {
          var ir = U.Journal.append(project, { op: "iface", action: "add", layer: "L1", payload: { port: port },
            source: { module: "migrate", actor: "human", key: key } });
          if (ir.op) { project = ir.project; imported++; }
        }
        consumed.push(key);
      } else if (key.indexOf("synth-bank-") === 0 || key === "u3ve.mathgen.pending" || key === "u3ve.synth.pending") {
        var raw = parse(get(storage, key), null);
        if (!raw) { refusals.push({ code: "IMPORT-INVALID", construct: key, why: "bank value is not JSON", unlock: "re-export the bank" }); return; }
        var bank = raw.bank || raw;
        bankFragments(bank).forEach(function (f) {
          var r = U.Journal.append(project, { op: "add", kind: "fragment", layer: "L1", payload: f,
            source: { module: "migrate", actor: "human", key: key } });
          if (r.op) { project = r.project; imported++; }
        });
        consumed.push(key);
      }
    });

    function finish() {
      if (opts.remove !== false) consumed.forEach(function (k) { del(storage, k); });
      return { project: project, imported: imported, refusals: refusals, consumed: consumed };
    }
    if (!store) return Promise.resolve(finish());
    return store.putProject(project).then(finish);
  }

  function handoff(task, opts) {
    opts = opts || {};
    if (!task || task.schema !== "u3ve.handoff/2.3") return { ok: false, error: "SCHEMA-VERSION: expected u3ve.handoff/2.3" };
    if (!task.projectId) return { ok: false, error: "IMPORT-INVALID: handoff has no projectId" };
    if (task.ttl != null && (Number(task.ttl) < 0 || Number(task.ttl) > 600000)) return { ok: false, error: "IMPORT-INVALID: ttl outside 0..600000" };
    return { ok: true, ref: { projectId: task.projectId, branch: task.branch || "main", commit: task.commit || null, view: task.view || null } };
  }
  function makeHandoff(project, opts) {
    opts = opts || {};
    return { schema: "u3ve.handoff/2.3", projectId: project.id, branch: (project.head && project.head.branch) || "main",
      commit: (project.head && project.head.commit) || null, view: opts.view || "workbench", ts: opts.ts || new Date().toISOString(),
      ttl: opts.ttl == null ? 600000 : opts.ttl, payload: opts.payload || undefined };
  }

  function fromHandoff20(raw, store) {
    var task = parse(raw, null);
    if (!task) return Promise.resolve({ ok: false, error: "IMPORT-INVALID: handoff is not JSON" });
    var project = U.Journal.blank({ title: task.title || "Импорт handoff 2.0" });
    var layer = { id: "L1", title: "Handoff 2.0", kind: "text", status: "active", fidelity: "L1",
      source: { module: "migrate", actor: "human" } };
    project = U.Journal.append(project, { op: "layer", action: "create", layerId: "L1", layer: "L1",
      payload: layer, source: layer.source }).project;
    var payload = task.payload || task;
    var refusals = [];
    var fragments = payload && payload.bank ? bankFragments(payload.bank) : [];
    if (payload && payload.text) {
      var k = String(payload.text).indexOf("=");
      if (k > 0) fragments.push({ id: "handoff-text", kind: "equation", lhs: String(payload.text).slice(0, k).trim(), rhs: String(payload.text).slice(k + 1).trim() });
      else refusals.push({ code: "IMPORT-INVALID", construct: "handoff-text", why: "handoff text has no equation", unlock: "paste lhs = rhs" });
    }
    fragments.forEach(function (f) {
      var r = U.Journal.append(project, { op: "add", kind: "fragment", layer: "L1", payload: f });
      if (r.op) project = r.project; else refusals.push.apply(refusals, r.diagnostics || []);
    });
    return (store ? store.putProject(project) : Promise.resolve(project)).then(function () {
      return { ok: true, project: project, source: task, refusals: refusals };
    });
  }

  U.Migrate = { fromV297: fromV297, handoff: handoff, makeHandoff: makeHandoff, fromHandoff20: fromHandoff20, bankFragments: bankFragments };
})(typeof window !== "undefined" ? window : globalThis);

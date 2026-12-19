/* Solver handoff: one text envelope shared by Stand, Synthesis and Solver.
   It is deliberately plain JSON in localStorage: no server, no code execution,
   no hidden model mutation. The receiving Solver page consumes it once. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var KEY = "u3ve.handoff.solver";
  var SCHEMA = "u3ve.handoff/2.0";
  var LEGACY = ["u3ve.solver.pending", "u3ve.mathgen.pending", "u3ve.synth.pending"];
  var JOURNAL_KEY = "u3ve.handoff.journal";
  var MIGRATED_KEY = "u3ve.handoff.solver.migrated";

  function num(v) { return typeof v === "number" && isFinite(v); }
  function line(s) { return String(s == null ? "" : s).trim(); }
  function range(s) {
    var lo = num(s && s.min) ? s.min : (Array.isArray(s) ? s[0] : null);
    var hi = num(s && s.max) ? s.max : (Array.isArray(s) ? s[1] : null);
    return num(lo) && num(hi) ? " [" + lo + ", " + hi + "]" : "";
  }
  function fromBank(bank) {
    var lines = [], symbols = bank && bank.symbols || {};
    var defined = {};
    (bank && bank.equations || []).forEach(function (e) { if (e.lhs) defined[e.lhs] = 1; });
    Object.keys(symbols).forEach(function (k) {
      var s = symbols[k] || {};
      var leaf = !defined[k];
      if (s.kind === "binary") lines.push("@binary " + k + (leaf ? range(s) : ""));
      else if (s.kind === "integer") lines.push("@integer " + k + (leaf ? range(s) : ""));
      else if (leaf && s.role === "independent" && num(s.min) && num(s.max)) lines.push(k + " in [" + s.min + ", " + s.max + "]");
      else if (s.role === "parameter") lines.push("@param " + k + " = " + (num(s.value) ? s.value : 1) + range(s) + (s.unit ? " unit=" + s.unit : ""));
      else if (s.role === "constant" && num(s.value)) lines.push(k + " = " + s.value);
    });
    (bank && bank.equations || []).forEach(function (e) {
      if (e.lhs && e.rhs) lines.push(e.lhs + " = " + e.rhs);
    });
    (bank && bank.constraints || []).forEach(function (c) {
      if (c.lhs && c.rhs) lines.push("constraint " + c.lhs + " " + c.op + " " + c.rhs);
    });
    if (bank && bank.objective) lines.push((bank.objectiveSense === "max" ? "maximize " : "minimize ") + bank.objective);
    return lines.join("\n");
  }
  function fromModel(model) {
    if (!model) return "";
    var lines = [];
    var family = model.family || "";
    var domain = model.domain || {};
    var exprs = model.exprs || {};
    var isOpt = family === "optimization";
    if (isOpt) {
      var sense = /^\s*max/i.test(model.formulaText || "") ? "maximize" : "minimize";
      var objective = exprs.f || model.formulaText || "0";
      objective = String(objective).replace(/^\s*(min|max)(imize|imise)?\s*/i, "").replace(/^f\s*=\s*/i, "");
      lines.push(sense + " " + objective);
      if (exprs.constraint) lines.push("constraint " + exprs.constraint + " <= 0");
    } else {
      var outKey = Object.keys(exprs).filter(function (k) { return k !== "constraint"; })[0];
      if (outKey) lines.push(outKey + " = " + exprs[outKey]);
      else if (model.formulaText) lines.push(model.formulaText);
      Object.keys(model.params || {}).forEach(function (k) {
        var p = model.params[k] || {};
        if (p.dataType === "integer" || /iteration|start|step|scale/i.test(k)) return;
        lines.push("@param " + k + " = " + (num(p.value) ? p.value : 1) + (num(p.min) && num(p.max) ? " [" + p.min + ", " + p.max + "]" : "") + (p.unit ? " unit=" + p.unit : ""));
      });
    }
    var outputs = {};
    Object.keys(exprs || {}).forEach(function (k) { if (k !== "constraint") outputs[k] = 1; });
    Object.keys(domain).forEach(function (k) {
      var d = domain[k];
      if (outputs[k]) return;
      if (Array.isArray(d) && d.length === 2 && num(d[0]) && num(d[1])) lines.push(k + " in [" + d[0] + ", " + d[1] + "]");
    });
    return lines.join("\n");
  }
  function store() { try { return global.localStorage || null; } catch (e) { return null; } }
  function journal(entry) {
    var s = store(); if (!s) return;
    try {
      var rows = JSON.parse(s.getItem(JOURNAL_KEY) || "[]");
      if (!Array.isArray(rows)) rows = [];
      rows.push(entry);
      while (rows.length > 50) rows.shift();
      s.setItem(JOURNAL_KEY, JSON.stringify(rows));
    } catch (e) {}
  }
  function write(text, meta) {
    var nowSec = Math.floor(Date.now() / 1000);
    var payload = { schema: SCHEMA, text: text, meta: meta || {}, ts: nowSec };
    var stored = payload;
    if (U.Handoff) {
      var sealed = U.Handoff.seal("solver-task", payload, {
        origin: { page: (meta && meta.source) || "stand",
                  action: meta && meta.node ? "send-bank-node" : "send-to-solver" },
        clock: { now: function () { return nowSec; } },
        tier: "B"
      });
      if (!sealed.ok) return sealed;
      stored = sealed.envelope;
    }
    try {
      var s = store();
      if (!s) return { ok: false, message: "localStorage is unavailable; use Export JSON and Import bank." };
      s.setItem(KEY, JSON.stringify(stored));
      return { ok: true, payload: payload, envelope: stored };
    } catch (e) {
      return { ok: false, message: "localStorage is unavailable; use Export JSON and Import bank." };
    }
  }
  function migrateLegacy() {
    var s = store(), out = { migrated: [], removed: [], errors: [] };
    if (!s) return out;
    try { if (s.getItem(MIGRATED_KEY)) return out; } catch (e) { return out; }
    LEGACY.forEach(function (key) {
      var raw = null;
      try { raw = s.getItem(key); } catch (e) { out.errors.push({ key: key, code: "H-10" }); return; }
      if (!raw) return;
      var text = null, parsed = null;
      try { parsed = JSON.parse(raw); } catch (e) { out.errors.push({ key: key, code: "H-08" }); }
      if (parsed) {
        if (typeof parsed.text === "string" && parsed.text.trim()) text = parsed.text;
        else if (parsed.schema && /^u3ve\.bank\/1\./.test(parsed.schema)) text = fromBank(parsed);
        else if (parsed.id && (parsed.formulaText || parsed.exprs)) text = fromModel(parsed);
      }
      var ok = !!(text && text.trim());
      if (ok) {
        var w = write(text, { legacy: key });
        if (!w.ok) { ok = false; out.errors.push({ key: key, code: w.code || "H-11" }); }
      }
      journal({ ts: Math.floor(Date.now() / 1000), code: "H-13", key: key, migrated: ok, channel: "localStorage" });
      if (ok) out.migrated.push(key);
      try { s.removeItem(key); out.removed.push(key); } catch (e3) { out.errors.push({ key: key, code: "H-10" }); }
    });
    try { s.setItem(MIGRATED_KEY, "1"); } catch (e4) {}
    return out;
  }
  function offer(text, meta) {
    text = line(text);
    if (!text) return { ok: false, message: "The model has no solver text." };
    if (text.length > 900000) return { ok: false, message: "The model is too large for the local handoff; use Export JSON and Import bank." };
    migrateLegacy();
    return write(text, meta);
  }
  function consume() {
    var s = store(); if (!s) return null;
    migrateLegacy();
    var raw = null;
    try { raw = s.getItem(KEY); } catch (e) { return null; }
    if (!raw) return null;
    var p;
    try { p = JSON.parse(raw); } catch (e) { journal({ ts: Math.floor(Date.now() / 1000), code: "H-08", key: KEY }); return null; }
    if (U.Handoff) {
      var env = U.Handoff.read(p, Math.floor(Date.now() / 1000));
      if (!env.ok || !env.payload || typeof env.payload.text !== "string") {
        journal({ ts: Math.floor(Date.now() / 1000), code: env.code || "H-05", key: KEY, kept: true });
        return null;
      }
      try { s.removeItem(KEY); } catch (e2) {}
      return { schema: env.envelope.schema, text: env.payload.text, meta: env.payload.meta || {},
               ts: env.payload.ts, envelope: env.envelope };
    }
    if (!p || p.schema !== SCHEMA || typeof p.text !== "string" || !p.text.trim()) return null;
    try { s.removeItem(KEY); } catch (e3) {}
    return p;
  }
  function peek() {
    var s = store(); if (!s) return null;
    var raw = null;
    try { raw = s.getItem(KEY); } catch (e) { return null; }
    if (!raw) return null;
    try {
      var p = JSON.parse(raw);
      if (U.Handoff && p && p.schema === U.Handoff.SCHEMA) {
        var env = U.Handoff.read(p, Math.floor(Date.now() / 1000));
        return env.ok ? { schema: env.envelope.schema, text: env.payload.text, meta: env.payload.meta || {}, envelope: env.envelope } : null;
      }
      return p && p.schema === SCHEMA ? p : null;
    } catch (e) { return null; }
  }
  U.SolverHandoff = { schema: SCHEMA, key: KEY, legacyKeys: LEGACY.slice(), fromBank: fromBank, fromModel: fromModel, offer: offer, consume: consume, peek: peek, migrateLegacy: migrateLegacy };
})(typeof window !== "undefined" ? window : globalThis);

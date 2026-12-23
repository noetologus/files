/* Solver handoff: one text envelope shared by Stand, Synthesis and Solver.
   It is deliberately plain JSON in localStorage: no server, no code execution,
   no hidden model mutation. The receiving Solver page consumes it once. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var KEY = "u3ve.handoff.solver";
  var SCHEMA = "u3ve.handoff/2.2";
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
  /* The solver text carries numbers, not classes: the class list travels in the
     envelope meta so the certificate can name the participants it was built on. */
  function entitiesOf(bank) {
    var rows = bank && Array.isArray(bank.entities) ? bank.entities : [];
    return rows.slice(0, 40).map(function (e) {
      return { name: String(e && e.name || ""), "class": String(e && e["class"] || ""), reason: String(e && e.reason || "") };
    }).filter(function (e) { return e.name && e["class"]; });
  }
  /* The solver text carries bare numbers, so a bank that mixes kW and MW loses
     its scale the moment the annotations are stripped: 4500 kW arrived as
     4500 MW and the power balance was wrong by 1000. Every value is therefore
     converted to one base unit per dimension — the unit most symbols already
     use, and the larger one on a tie, so the numbers stay small. */
  function unitPlan(bank) {
    var NU = U.NexusUnits, symbols = bank && bank.symbols || {}, out = { base: {}, factor: {} };
    if (!NU || !NU.parse || !NU.dimText) return out;
    var groups = {};
    Object.keys(symbols).forEach(function (k) {
      var s = symbols[k] || {}, u = String(s.unit || "").trim();
      if (!u) return;
      var p = NU.parse(u);
      if (!p.ok || !p.unit.dim) return;
      var key = NU.dimText(p.unit.dim);
      if (!key || key === "1") return;
      (groups[key] = groups[key] || []).push({ k: k, unit: u, factor: p.unit.factor });
    });
    Object.keys(groups).forEach(function (key) {
      var rows = groups[key], counts = Object.create(null), best = null, bestCount = 0;
      rows.forEach(function (r) {
        counts[r.unit] = (counts[r.unit] || 0) + 1;
        var better = counts[r.unit] > bestCount ||
          (counts[r.unit] === bestCount && best && r.factor > (NU.parse(best).unit.factor || 0));
        if (better) { best = r.unit; bestCount = counts[r.unit]; }
      });
      out.base[key] = best;
      var bf = NU.parse(best).unit.factor;
      rows.forEach(function (r) {
        var f = bf ? r.factor / bf : 1;
        if (Math.abs(f - 1) > 1e-12) out.factor[r.k] = f;
      });
    });
    return out;
  }
  function scaled(factor, literal) {
    if (factor == null) return String(literal);
    return "(" + literal + ") * " + String(Number(factor.toPrecision(12)));
  }
  function literalValue(expr) {
    var text = String(expr == null ? "" : expr).trim();
    return /^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(text) ? Number(text) : null;
  }
  function baseUnitFor(plan, unit) {
    var NU = U.NexusUnits;
    if (!NU || !NU.parse) return unit;
    var p = NU.parse(unit);
    if (!p.ok || !p.unit.dim) return unit;
    return plan.base[NU.dimText(p.unit.dim)] || unit;
  }
  function fromBank(bank) {
    var lines = [], symbols = bank && bank.symbols || {};
    var plan = unitPlan(bank);
    var mode = bank && bank.meta && bank.meta.mode || "solve";
    var defined = {};
    (bank && bank.equations || []).forEach(function (e) { if (e.lhs) defined[e.lhs] = 1; });
    Object.keys(symbols).forEach(function (k) {
      var s = symbols[k] || {};
      var leaf = !defined[k];
      var f = plan.factor[k];
      if (k === "t" && mode === "simulate") return;
      if (k === "dt") { if (num(s.value)) lines.push("@param dt = " + s.value); return; }
      if (s.kind === "binary") lines.push("@binary " + k + (leaf ? range(s) : ""));
      else if (s.kind === "integer") lines.push("@integer " + k + (leaf ? range(s) : ""));
      else if (leaf && s.role === "independent" && num(s.min) && num(s.max)) lines.push(k + " in [" + (num(f) ? s.min * f : s.min) + ", " + (num(f) ? s.max * f : s.max) + "]");
      else if (s.role === "parameter") lines.push("@param " + k + " = " + (num(s.value) ? (num(f) ? s.value * f : s.value) : 1) +
        (num(s.min) && num(s.max) ? " [" + (num(f) ? s.min * f : s.min) + ", " + (num(f) ? s.max * f : s.max) + "]" : "") +
        (s.unit ? " unit=" + baseUnitFor(plan, s.unit) : ""));
      else if (s.role === "constant" && num(s.value)) lines.push("@param " + k + " = " + (num(f) ? s.value * f : s.value));
    });
    var time = bank && bank.meta && bank.meta.time;
    if (mode === "simulate" && time && num(time.t0) && num(time.t1) && time.t1 > time.t0) {
      lines.push("t in [" + time.t0 + ", " + time.t1 + "]");
      if (num(time.dt) && time.dt > 0) lines.push("@dt " + time.dt);
    }
    (bank && bank.equations || []).forEach(function (e) {
      if (!e.lhs || !e.rhs) return;
      var f = plan.factor[String(e.lhs).trim()];
      var literal = num(f) ? literalValue(e.rhs) : null;
      /* Only a pure literal may be rescaled: a compound right-hand side mixes
         symbols whose units are already handled by their own values. */
      lines.push(e.lhs + " = " + (literal == null ? e.rhs : scaled(f, literal)));
    });
    if (mode === "simulate" && bank && bank.ode && Array.isArray(bank.ode.states)) {
      bank.ode.states.forEach(function (st) {
        var s = symbols[st.id] || {};
        var initial = num(s.value) ? s.value : st.initial;
        if (num(initial)) lines.push(st.id + "(0) = " + initial);
      });
    }
    (bank && bank.constraints || []).forEach(function (c) {
      if (!c.lhs || !c.rhs) return;
      var f = plan.factor[String(c.lhs).trim()];
      var literal = num(f) ? literalValue(c.rhs) : null;
      lines.push("constraint " + c.lhs + " " + c.op + " " + (literal == null ? c.rhs : scaled(f, literal)));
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
  /* A Fragment Bank line carries its unit in brackets: `P_pv [kW] = 4500`.
     The solver grammar has no unit annotations, so they are stripped here —
     one place, before the envelope — instead of failing inside the parser. A
     range `[0, 10]` never matches: its bracket holds a comma. */
  function stripUnits(text) {
    return String(text == null ? "" : text).split(/\r?\n/).map(function (line) {
      return line.replace(/\b([A-Za-z_]\w*)\s*\[([^,\]\n]*[A-Za-z\u20ac$\u20bd][^,\]\n]*)\]/g, "$1");
    }).join("\n");
  }
  /* The receiving page already honours meta.mode; the sender must name the
     right one. An ODE bank belongs in Simulate, an objective in Optimize, an
     explicit sweep in Explore. */
  function modeFor(bank) {
    if (!bank) return "solve";
    if (bank.meta && bank.meta.mode) return bank.meta.mode;
    var rows = bank.equations || [];
    var ode = !!(bank.ode && ((bank.ode.equations || []).length || (bank.ode.states || []).length));
    if (!ode) ode = rows.some(function (e) { return /\bd[A-Za-z_]*\s*\/\s*d\s*t\b/.test(String(e.lhs || "") + String(e.rhs || "")); });
    if (ode) return "simulate";
    if (bank.objective || (bank.problems && bank.problems[0] && bank.problems[0].objective)) return "optimize";
    var sweep = (bank.options && bank.options.sweep) || (bank.meta && bank.meta.sweep) || (bank.axes && bank.axes.sweep) || null;
    if (sweep) return "explore";
    return "solve";
  }
  function offer(text, meta) {
    text = stripUnits(line(text));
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
  U.SolverHandoff = { schema: SCHEMA, key: KEY, legacyKeys: LEGACY.slice(), fromBank: fromBank, unitPlan: unitPlan, stripUnits: stripUnits, modeFor: modeFor, entitiesOf: entitiesOf, fromModel: fromModel, offer: offer, consume: consume, peek: peek, migrateLegacy: migrateLegacy };
})(typeof window !== "undefined" ? window : globalThis);

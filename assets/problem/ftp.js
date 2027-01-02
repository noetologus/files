/* atlas.ftp/1.0 — browser mirror of the pure Python engine.
   No eval/new Function: the veto DSL is parsed by a small recursive-descent
   parser. Missing atoms are UNKNOWN, never FALSE. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var VERSION = "FTP/1.0";
  var TRUE = 1, FALSE = 0, UNKNOWN = -1;
  var SCALES = ["static", "ms", "s", "min", "min15", "h", "day", "week", "season", "year"];
  var SCALE_RANK = {};
  SCALES.forEach(function (s, i) { SCALE_RANK[s] = i; });
  var OPERATORS = ["DECOMPOSE", "COMPOSE", "PROJECT", "AGGREGATE", "IDENTIFY", "ESTIMATE",
    "PREDICT", "OPTIMIZE", "CONTROL", "VERIFY", "SIMULATE", "INFER"];
  var ALLOWED = { has: 1, claim: 1, unit_mismatch: 1, topology_id_mismatch: 1, overlap: 1, not_in: 1 };
  var SLOT_QUESTION = { target: "Какой ряд является целью: нагрузка, PV или цена?" };
  var cache = null;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function arr(v) { return Array.isArray(v) ? v : (v == null ? [] : [v]); }
  function str(v) { return v == null ? "" : String(v); }
  function tri(v) {
    if (v === UNKNOWN || v == null) return UNKNOWN;
    if (v === true || v === 1) return TRUE;
    if (v === false || v === 0) return FALSE;
    return TRUE;
  }
  function and3(a, b) { if (a === FALSE || b === FALSE) return FALSE; if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN; return TRUE; }
  function or3(a, b) { if (a === TRUE || b === TRUE) return TRUE; if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN; return FALSE; }
  function not3(a) { return a === UNKNOWN ? UNKNOWN : (a === TRUE ? FALSE : TRUE); }
  function triName(v) { return v === TRUE ? "TRUE" : v === FALSE ? "FALSE" : "UNKNOWN"; }

  function atomById(registry) {
    var out = {};
    (registry.atoms || []).forEach(function (a) { out[a.id] = a; });
    (registry.derived_atoms || []).forEach(function (a) { out[a.id] = a; });
    return out;
  }
  function patternById(registry) {
    var out = {};
    (registry.patterns || []).forEach(function (p) { out[p.id] = p; });
    return out;
  }

  /* ---- small DSL parser ------------------------------------------------ */
  function normalize(expr) {
    return str(expr).replace(/&&/g, " && ").replace(/\|\|/g, " || ")
      .replace(/(^|[^=!<>])!(?!=)/g, "$1 ! ");
  }
  function tokenize(expr) {
    var s = normalize(expr), out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "'" || c === '"') {
        var quote = c, j = i + 1, v = "";
        while (j < s.length && s[j] !== quote) { if (s[j] === "\\" && j + 1 < s.length) { v += s[j + 1]; j += 2; } else { v += s[j++]; } }
        out.push({ t: "str", v: v }); i = j + 1; continue;
      }
      var two = s.slice(i, i + 2);
      if (two === "&&" || two === "||" || two === "==" || two === "!=" || two === "<=" || two === ">=") {
        out.push({ t: "op", v: two }); i += 2; continue;
      }
      if ("()!,<>".indexOf(c) >= 0) { out.push({ t: "op", v: c }); i++; continue; }
      var num = /^-?(?:\d+(?:\.\d*)?|\.\d+)/.exec(s.slice(i));
      if (num) { out.push({ t: "num", v: Number(num[0]) }); i += num[0].length; continue; }
      var id = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(s.slice(i));
      if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
      throw new Error("FTP DSL: unexpected character " + c + " in " + expr);
    }
    return out;
  }
  function Parser(expr) { this.t = tokenize(expr); this.i = 0; }
  Parser.prototype.peek = function (v) { var x = this.t[this.i]; return x && (v == null || x.v === v); };
  Parser.prototype.take = function (v) {
    var x = this.t[this.i];
    if (!x || (v != null && x.v !== v)) throw new Error("FTP DSL: expected " + v);
    this.i++; return x;
  };
  Parser.prototype.parse = function () { var x = this.or(); if (this.i !== this.t.length) throw new Error("FTP DSL: trailing tokens"); return x; };
  Parser.prototype.or = function () {
    var x = this.and();
    while (this.peek("||")) { this.take("||"); x = { t: "op", o: "||", a: x, b: this.and() }; }
    return x;
  };
  Parser.prototype.and = function () {
    var x = this.not();
    while (this.peek("&&")) { this.take("&&"); x = { t: "op", o: "&&", a: x, b: this.not() }; }
    return x;
  };
  Parser.prototype.not = function () { if (this.peek("!")) { this.take("!"); return { t: "not", a: this.not() }; } return this.cmp(); };
  Parser.prototype.cmp = function () {
    var x = this.primary();
    while (this.peek("==") || this.peek("!=") || this.peek("<") || this.peek(">") || this.peek("<=") || this.peek(">=")) {
      var op = this.take().v; x = { t: "op", o: op, a: x, b: this.primary() };
    }
    return x;
  };
  Parser.prototype.primary = function () {
    var x = this.t[this.i++];
    if (!x) throw new Error("FTP DSL: unexpected end");
    if (x.t === "num" || x.t === "str") return { t: "lit", v: x.v };
    if (x.t === "id") {
      var name = x.v, parts = name.split(".");
      if (this.peek("(")) {
        this.take("("); var args = [];
        if (!this.peek(")")) { args.push(this.or()); while (this.peek(",")) { this.take(","); args.push(this.or()); } }
        this.take(")"); return { t: "call", name: parts[0], args: args };
      }
      var node = { t: "var", name: parts[0] };
      for (var i = 1; i < parts.length; i++) node = { t: "attr", a: node, name: parts[i] };
      return node;
    }
    if (x.v === "(") { var y = this.or(); this.take(")"); return y; }
    throw new Error("FTP DSL: unexpected token " + x.v);
  };
  var AST = {};
  function parse(expr) { if (!AST[expr]) AST[expr] = new Parser(expr).parse(); return AST[expr]; }

  function attribute(v, name) {
    if (v === UNKNOWN || v == null) return UNKNOWN;
    if (typeof v === "object") return Object.prototype.hasOwnProperty.call(v, name) ? v[name] : UNKNOWN;
    return UNKNOWN;
  }
  function compare(a, op, b) {
    if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
    try {
      if (op === "==") return a == b ? TRUE : FALSE;
      if (op === "!=") return a != b ? TRUE : FALSE;
      if (op === "<") return a < b ? TRUE : FALSE;
      if (op === ">") return a > b ? TRUE : FALSE;
      if (op === "<=") return a <= b ? TRUE : FALSE;
      if (op === ">=") return a >= b ? TRUE : FALSE;
    } catch (e) { return UNKNOWN; }
    return UNKNOWN;
  }
  function evalAst(n, ctx) {
    if (n.t === "lit") return n.v;
    if (n.t === "var") { var v = ctx.values[n.name]; return v === undefined ? UNKNOWN : v; }
    if (n.t === "attr") return attribute(evalAst(n.a, ctx), n.name);
    if (n.t === "not") return not3(tri(evalAst(n.a, ctx)));
    if (n.t === "op") {
      if (n.o === "&&") return and3(tri(evalAst(n.a, ctx)), tri(evalAst(n.b, ctx)));
      if (n.o === "||") return or3(tri(evalAst(n.a, ctx)), tri(evalAst(n.b, ctx)));
      return compare(evalAst(n.a, ctx), n.o, evalAst(n.b, ctx));
    }
    if (n.t === "call") {
      if (!ALLOWED[n.name]) return UNKNOWN;
      if (n.name === "has") return ctx.has(n.args[0] && n.args[0].t === "var" ? n.args[0].name : evalAst(n.args[0], ctx));
      if (n.name === "claim") return ctx.claim(n.args[0] && n.args[0].t === "var" ? n.args[0].name : evalAst(n.args[0], ctx));
      var args = n.args.map(function (a) { return evalAst(a, ctx); });
      return ctx[n.name].apply(ctx, args);
    }
    return UNKNOWN;
  }
  function makeCtx(instance, claims, variant) {
    var atoms = instance.atoms || {};
    var cl = claims || instance.claims || {};
    var values = {}, k;
    for (k in cl) if (Object.prototype.hasOwnProperty.call(cl, k)) values[k] = cl[k];
    for (k in atoms) if (Object.prototype.hasOwnProperty.call(atoms, k)) values[k] = atoms[k];
    if (variant != null) values.variant = variant;
    return {
      values: values,
      has: function (a) {
        if (typeof a !== "string" || !Object.prototype.hasOwnProperty.call(atoms, a)) return UNKNOWN;
        var v = atoms[a];
        if (v === false || v == null) return FALSE;
        if (typeof v === "object" && v.present === false) return FALSE;
        return TRUE;
      },
      claim: function (p) {
        if (typeof p === "string") {
          if (Object.prototype.hasOwnProperty.call(cl, p)) return tri(cl[p]);
          if (Object.prototype.hasOwnProperty.call(values, p)) return tri(values[p]);
          return UNKNOWN;
        }
        return tri(p);
      },
      unit_mismatch: function (a, b) {
        if (a !== undefined && b !== undefined) return a !== b ? TRUE : FALSE;
        return tri(cl.unit_mismatch_thermal_injection);
      },
      topology_id_mismatch: function () { return tri(cl.topology_id_mismatch); },
      overlap: function (a, b) {
        if (a === UNKNOWN || b === UNKNOWN || !Array.isArray(a) || !Array.isArray(b)) return UNKNOWN;
        return a.some(function (x) { return b.indexOf(x) >= 0; }) ? TRUE : FALSE;
      },
      not_in: function (a, b) { return a === UNKNOWN || b === UNKNOWN || !Array.isArray(b) ? UNKNOWN : (b.indexOf(a) < 0 ? TRUE : FALSE); }
    };
  }
  function ev3(expr, instance, claims, variant) {
    return tri(evalAst(parse(expr), makeCtx(instance || {}, claims, variant)));
  }

  /* ---- align ----------------------------------------------------------- */
  function confirmed(instance, atom) {
    var atoms = instance.atoms || {};
    if (!Object.prototype.hasOwnProperty.call(atoms, atom)) return false;
    var v = atoms[atom];
    return !(v === false || v == null || (typeof v === "object" && v.present === false));
  }
  function resolveRequires(pattern, instance) {
    var bindings = instance.bind || {};
    return (pattern.requires || []).map(function (req) {
      if (req.indexOf("bind.") === 0) {
        var slot = req.slice(5), value = bindings[slot];
        return typeof value === "string" && value ? value : req;
      }
      return req;
    });
  }
  function questionFor(atom, atoms) {
    if (atoms[atom] && atoms[atom].q) return atoms[atom].q;
    if (atom.indexOf("bind.") === 0) return SLOT_QUESTION[atom.slice(5)] || "Какой атом связать со слотом?";
    return atom;
  }
  function mr(instance, pattern, missing, atoms) {
    var node = Number(instance.node_mr || 0), core = resolveRequires(pattern, instance);
    var any = core.some(function (a) { return confirmed(instance, a); });
    var data = (!missing || !missing.length) && core.every(function (a) { return confirmed(instance, a); }) ? 2 : ((any || instance.node_has_inp_out) ? 1 : 0);
    return Math.min(node, data);
  }
  function align(instance, pattern, registry, opts) {
    opts = opts || {};
    var atoms = atomById(registry || cache.registry), claims = opts.claims || instance.claims || {};
    var variant = opts.variant != null ? opts.variant : instance.variant;
    var violated = [], conditional = [];
    (pattern.vetoes || []).forEach(function (v) {
      var value = ev3(v.when, instance, claims, variant);
      if (value === TRUE) violated.push({ id: v.id, when: v.when, alt: v.alt || [] });
      else if (value === UNKNOWN) conditional.push({ id: v.id, when: v.when, alt: v.alt || [] });
    });
    if (violated.length) {
      return { instanceId: instance.id || "", patternId: pattern.id, status: "INCOMPATIBLE", violated: violated,
        conditional: conditional, alternatives: violated.reduce(function (a, v) { return a.concat(v.alt || []); }, []).filter(function (x, i, a) { return a.indexOf(x) === i; }),
        missing: [], questions: [], mr: mr(instance, pattern, ["blocked"], atoms) };
    }
    var req = resolveRequires(pattern, instance);
    var missing = req.filter(function (a) { return !confirmed(instance, a); });
    var questions = missing.map(function (a) {
      var ad = atoms[a] || {};
      return { instance_id: instance.id || "", atom_id: a, unit: ad.unit || "?", scale: ad.scale || "?",
        pattern_id: pattern.id, question: questionFor(a, atoms), blocking: true };
    });
    var forced = [];
    if (!opts.noForced && instance.emergence && pattern.id !== "FP.AGGREGATION.CORRELATED") {
      var agg = patternById(registry || cache.registry)["FP.AGGREGATION.CORRELATED"];
      forced.push(align(instance, agg, registry, { claims: claims, variant: variant, noForced: true }));
    }
    var status = (missing.length || conditional.length) ? "UNDERDETERMINED" : "MATCHED";
    return { instanceId: instance.id || "", patternId: pattern.id, status: status, violated: [], conditional: conditional,
      missing: missing, questions: questions, mr: mr(instance, pattern, missing, atoms),
      ports: pattern.ports || [], operators: pattern.operators || [], forced: forced };
  }
  function allQuestions(v) {
    var out = (v.questions || []).slice();
    (v.forced || []).forEach(function (f) { out = out.concat(allQuestions(f)); });
    return out;
  }
  function allConditional(v) {
    var out = (v.conditional || []).slice();
    (v.forced || []).forEach(function (f) { out = out.concat(allConditional(f)); });
    return out;
  }

  /* ---- compose --------------------------------------------------------- */
  function compose(p1, p2) {
    var edges = [], conflicts = [], adapters = [];
    (p1.ports || []).forEach(function (a) {
      if (a.role !== "out") return;
      (p2.ports || []).forEach(function (b) {
        if (b.role !== "in" || a.name !== b.name) return;
        if (a.unit !== b.unit) { conflicts.push({ port: a.name, left: a.unit, right: b.unit, code: "UNIT-CONFLICT" }); return; }
        if (a.scale !== b.scale) {
          var coarse = (SCALE_RANK[b.scale] || 0) > (SCALE_RANK[a.scale] || 0);
          adapters.push({ port: a.name, from: a.scale, to: b.scale, operator: coarse ? "AGGREGATE" : "PROJECT",
            premise: coarse ? "агрегация объявлена" : "интерполяция объявлена и допустима" });
          return;
        }
        edges.push({ from: p1.id, to: p2.id, port: a.name, unit: a.unit, scale: a.scale });
      });
    });
    var status = conflicts.length ? "UNIT-CONFLICT" : adapters.length ? "SCALE-ADAPTER-REQUIRED" : edges.length ? "COMPOSED" : "NO-COUPLING";
    return { status: status, edges: edges, adapters: adapters, conflicts: conflicts,
      reason: status === "COMPOSED" ? "порты согласованы" : status === "UNIT-CONFLICT" ? "конфликт единиц: композиция запрещена" : status === "SCALE-ADAPTER-REQUIRED" ? "масштабы различаются: нужен явный адаптер" : "нет пары out→in с одним именем" };
  }

  /* ---- load ------------------------------------------------------------ */
  function load() {
    if (cache) return Promise.resolve(cache);
    var embed = global.U3VE_PROBLEM_EMBED && global.U3VE_PROBLEM_EMBED.ftp;
    if (embed) { cache = { registry: embed.registry, fixture: embed.fixture }; return Promise.resolve(cache); }
    return Promise.all([
      fetch("data/ftp/atlas.ftp-1.0.json").then(function (r) { return r.json(); }),
      fetch("data/ftp/atlas-demo.json").then(function (r) { return r.json(); })
    ]).then(function (x) { cache = { registry: x[0], fixture: x[1] }; return cache; });
  }
  function setData(registry, fixture) { cache = { registry: registry, fixture: fixture }; return cache; }
  function certificate(registry, fixture) {
    var r = registry || (cache && cache.registry), f = fixture || (cache && cache.fixture);
    if (!r || !f) return null;
    var by = patternById(r), verdicts = [], questions = [], conditional = 0, strict = 0, mr2 = 0, rejected = 0;
    (f.instances || []).forEach(function (entry) {
      if (entry.rejected) {
        rejected++;
        verdicts.push({ instance_id: entry.id, status: "REJECTED", reason: entry.reason || "R1", patterns: [], missing: [], conditional: [], violated: [], mr: 0, questions: [] });
        return;
      }
      var main = align(entry, by[entry.pattern], r), qs = allQuestions(main), cs = allConditional(main);
      var v = { instance_id: entry.id, title: entry.title || "", status: main.status,
        patterns: [entry.pattern].concat((main.forced || []).map(function (x) { return x.patternId; })),
        missing: main.missing, conditional: cs, violated: main.violated, mr: main.mr,
        questions: qs, forced: main.forced || [] };
      verdicts.push(v); questions = questions.concat(qs); conditional += cs.length;
      strict += v.violated.length + v.forced.reduce(function (a, x) { return a + x.violated.length; }, 0);
      if (v.mr >= 2) mr2++;
    });
    return { schema: "u3ve.ftp-certificate/1.0", version: VERSION,
      summary: { instances: (f.instances || []).length, questions: questions.length,
        conditional_vetoes: conditional, strict_vetoes: strict, mr2: mr2, rejected: rejected, llm_calls: 0 },
      verdicts: verdicts, questions: questions };
  }
  function snapshot() {
    if (!cache) return null;
    return { schema: VERSION, registry: cache.registry, fixture: cache.fixture,
      certificate: certificate(cache.registry, cache.fixture) };
  }

  PS.FTP = {
    VERSION: VERSION, TRUE: TRUE, FALSE: FALSE, UNKNOWN: UNKNOWN, OPERATORS: OPERATORS,
    ev3: ev3, triName: triName, align: align, allQuestions: allQuestions,
    allConditional: allConditional, compose: compose, atomById: atomById,
    patternById: patternById, load: load, setData: setData, snapshot: snapshot,
    certificate: certificate,
    pending: function () { return !cache; }
  };
})(typeof window !== "undefined" ? window : globalThis);

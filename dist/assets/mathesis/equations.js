/* U3VE Mathesis · Phase 2 equation synthesis.
   Turns causal/ontology relations into auditable candidate equations. A
   candidate is never silently accepted: it carries its template, assumptions,
   evidence, missing terms and a confidence. The bank builder is the only place
   where candidates become a SynthesisBank draft. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var RESERVED = { e: 1, pi: 1, tau: 1, phi: 1, sin: 1, cos: 1, tan: 1, exp: 1, log: 1, sqrt: 1, abs: 1, min: 1, max: 1, pow: 1 };
  var TRANSLIT = { "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "c", "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya" };
  function ident(label, used) {
    var raw = String(label || "x").toLowerCase();
    /* The ontology already carries lemmas, but a bank can also arrive from a
       raw quantity row. Strip Russian case endings before transliteration so
       "газа" and "газ" cannot become gaza/gaz. */
    if (/[\u0400-\u04FF]/.test(raw) && U.MathesisLexicon && U.MathesisLexicon.lemma) raw = U.MathesisLexicon.lemma(raw);
    var s = "";
    for (var i = 0; i < raw.length; i++) s += (TRANSLIT[raw[i]] != null ? TRANSLIT[raw[i]] : raw[i]);
    s = s.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (!s) s = "x";
    if (/^[0-9]/.test(s)) s = "x_" + s;
    if (RESERVED[s]) s = "x_" + s;
    if (used) {
      var base = s, n = 2;
      while (used[s]) s = base + "_" + (n++);
      used[s] = 1;
    }
    return s;
  }
  function labelOf(ontology, id) {
    var c = ontology.classes[id];
    return c ? c.label : id;
  }
  function unitOf(ontology, id) {
    var c = ontology.classes[id];
    return c ? (c.unit || "") : "";
  }
  /* A slope carries the ratio of the output and input dimensions, never the
     output unit alone. MW/MW is dimensionless, and must be written as 1 so the
     NexusUnits checker does not see power added to power squared. */
  function gainUnit(inputUnit, outputUnit) {
    var a = String(inputUnit || "").trim(), b = String(outputUnit || "").trim();
    if (!a && !b) return "1";
    if (!a) return b || "1";
    if (!b) return "1/(" + a + ")";
    var norm = function (u) { return u.replace(/\s+/g, "").toLowerCase(); };
    if (norm(a) === norm(b)) return "1";
    if (U.NexusUnits && U.NexusUnits.compatible) {
      try { if (U.NexusUnits.compatible(a, b)) return "1"; } catch (e) { /* fall through */ }
    }
    return b + "/(" + a + ")";
  }
  function clampConfidence(v) { return Math.max(0.12, Math.min(0.94, v)); }
  function escapeRegExp(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function sanitizeIdentifier(label) { return ident(label); }
  function replaceSymbolRefs(text, map) {
    var out = String(text == null ? "" : text);
    Object.keys(map).sort(function (a, b) { return b.length - a.length; }).forEach(function (old) {
      var next = map[old];
      if (!next || old === next) return;
      var re = new RegExp("(^|[^A-Za-z0-9_])" + escapeRegExp(old) + "(?=$|[^A-Za-z0-9_])", "g");
      out = out.replace(re, function (_, before) { return before + next; });
    });
    /* Last-resort pass for a compound name that never got a symbol row. It only
       touches letter runs separated by a space or hyphen, never operators. */
    out = out.replace(/(^|[^A-Za-z0-9_])([A-Za-z][A-Za-z0-9]*(?:[ -][A-Za-z][A-Za-z0-9]*)+)(?=$|[^A-Za-z0-9_])/g,
      function (_, before, token) { return before + token.replace(/[ -]+/g, "_"); });
    return out;
  }
  /* Draft-bank identifiers are the interface to Synthesis, whose formula parser
     has no concept of a space inside a name. Sanitize keys and every reference
     in the same pass so the bank never splits one symbol into two tokens. */
  function sanitizeBank(bank) {
    if (!bank || typeof bank !== "object") return bank;
    var oldSymbols = bank.symbols || Object.create(null);
    var map = Object.create(null), used = Object.create(null);
    Object.keys(oldSymbols).sort().forEach(function (old) {
      var next = sanitizeIdentifier(old), base = next, n = 2;
      while (used[next]) next = base + "_" + (n++);
      used[next] = 1; map[old] = next;
    });
    var symbols = Object.create(null);
    Object.keys(oldSymbols).forEach(function (old) {
      var raw = oldSymbols[old] || {}, next = map[old], copy = Object.assign({}, raw);
      copy.id = next; copy.name = next;
      if (copy.label == null) copy.label = old;
      symbols[next] = copy;
    });
    bank.symbols = symbols;
    (bank.equations || []).forEach(function (e) {
      e.lhs = replaceSymbolRefs(e.lhs, map);
      e.rhs = replaceSymbolRefs(e.rhs, map);
      if (e.target) e.target = map[e.target] || sanitizeIdentifier(e.target);
    });
    (bank.constraints || []).forEach(function (c) {
      c.lhs = replaceSymbolRefs(c.lhs, map);
      c.rhs = replaceSymbolRefs(c.rhs, map);
      if (c.symbol) c.symbol = map[c.symbol] || sanitizeIdentifier(c.symbol);
    });
    canonicalizeConstraints(bank);
    (bank.datasets || []).forEach(function (d) {
      ["symbol", "base", "target"].forEach(function (k) { if (d[k]) d[k] = map[d[k]] || sanitizeIdentifier(d[k]); });
      if (d.id) d.id = sanitizeIdentifier(d.id);
    });
    return bank;
  }
  /* @param may add a unit after the ontology was built. Recompute each slope
     from the units that are actually in the bank: MW/MW is 1, not MW. */
  function recomputeGainUnits(bank) {
    if (!bank || !bank.symbols) return bank;
    (bank.equations || []).forEach(function (e) {
      var target = e.target || (e.lhs && /^[A-Za-z_]\w*$/.test(String(e.lhs).trim()) ? String(e.lhs).trim() : "");
      var targetUnit = (bank.symbols[target] && bank.symbols[target].unit) || e.unit || "";
      var rhs = String(e.rhs || ""), re = /\b(gain_[A-Za-z0-9_]+)\s*\*\s*([A-Za-z_]\w*)/g, m;
      while ((m = re.exec(rhs))) {
        var gain = bank.symbols[m[1]], source = bank.symbols[m[2]];
        if (!gain || !source) continue;
        var sourceUnit = source.unit || "";
        if (sourceUnit || targetUnit) gain.unit = gainUnit(sourceUnit, targetUnit);
      }
    });
    return bank;
  }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function equationSymbols(bank) {
    var used = Object.create(null);
    (bank && bank.equations || []).forEach(function (e) {
      [e.target, e.lhs, e.rhs].forEach(function (text) {
        String(text == null ? "" : text).replace(/[A-Za-z_][A-Za-z0-9_]*/g, function (t) { used[t] = 1; return t; });
      });
    });
    return used;
  }
  /* A symbol defined by an equation is an intermediate/output, never a free
     input. The target may be explicit or inferred from a simple identifier on
     the left side, so both forms must be collected before ranges are assigned. */
  function equationTargets(equations) {
    var out = Object.create(null);
    (equations || []).forEach(function (e) {
      if (!e) return;
      var target = e.target;
      if (!target && e.lhs && /^[A-Za-z_]\w*$/.test(String(e.lhs).trim())) target = String(e.lhs).trim();
      if (target) out[target] = 1;
    });
    return out;
  }
  /* C5 and the legacy candidate builder can name the same regulated quantity
     differently: "grid demand" vs the head symbol "demand". The bank's
     equations are the canonical vocabulary; a constraint must use that
     vocabulary, never a compound token with no defining row. */
  function canonicalSymbolName(name, symbols, used) {
    var raw = String(name == null ? "" : name).trim();
    if (!raw) return raw;
    var parts = raw.split(/[\s_-]+/).filter(Boolean);
    for (var i = parts.length - 1; i >= 0; i--) {
      var head = parts[i];
      if (symbols && symbols[head] && used && used[head]) return head;
    }
    return raw;
  }
  function ensureCap(symbols, target, unit) {
    var id = "cap_" + target;
    if (!symbols[id]) symbols[id] = { id: id, name: id, label: id, role: "parameter", value: 1, min: 0, max: 10, unit: unit || "", source: "mathesis", given: false };
    return id;
  }
  function canonicalizeConstraints(bank, opts) {
    if (!bank || !Array.isArray(bank.constraints)) return bank;
    opts = opts || {};
    var symbols = bank.symbols || (bank.symbols = Object.create(null));
    var used = equationSymbols(bank);
    var kept = [], seen = Object.create(null);
    bank.constraints.forEach(function (c) {
      if (!c || c.lhs == null) return;
      var rawLhs = String(c.lhs).trim();
      var target = canonicalSymbolName(rawLhs, symbols, used);
      var sym = symbols[target];
      var hasRange = !!(sym && isNum(sym.min) && isNum(sym.max) && sym.max > sym.min);
      var cap = symbols["cap_" + target];
      var hasCapRange = !!(cap && isNum(cap.min) && isNum(cap.max) && cap.max > cap.min);
      if (opts.filter && !used[target] && !hasRange && !hasCapRange) return;
      if (opts.filter && !used[target] && /[_-]/.test(target) && !hasRange) return;
      var copy = Object.assign({}, c);
      copy.lhs = target;
      if (copy.rhs != null) {
        var rawRhs = String(copy.rhs).trim();
        if (/^cap_/.test(rawRhs)) {
          var capTarget = canonicalSymbolName(rawRhs.slice(4), symbols, used);
          copy.rhs = ensureCap(symbols, capTarget, sym && sym.unit || "");
        } else {
          copy.rhs = rawRhs;
        }
      }
      var key = [copy.lhs, copy.op || "", copy.rhs == null ? "" : copy.rhs].join("|");
      if (seen[key]) return;
      seen[key] = 1; kept.push(copy);
    });
    bank.constraints = kept;
    if (opts.prune) {
      Object.keys(symbols).forEach(function (name) {
        if (used[name] || kept.some(function (c) { return c.lhs === name || c.rhs === name; })) return;
        /* A compound token that no equation and no surviving constraint uses
           is exactly the unbound duplicate that made the system underdetermined. */
        if (/^cap_/.test(name) || /[_-]/.test(name)) delete symbols[name];
      });
    }
    return bank;
  }
  function equationKey(e) {
    return String(e && e.lhs || "").replace(/\s+/g, "").toLowerCase() + "=" +
      String(e && e.rhs || "").replace(/\s+/g, "").toLowerCase();
  }
  function sameEquation(a, b) {
    if (!a || !b) return false;
    if (a.id && b.id && a.id === b.id) return true;
    var ka = equationKey(a), kb = equationKey(b);
    if (ka === kb) return true;
    var ai = ka.indexOf("="), bi = kb.indexOf("=");
    return ai > 0 && bi > 0 && ka.slice(0, ai) + "=" + ka.slice(ai + 1) === kb.slice(bi + 1) + "=" + kb.slice(0, bi);
  }
  /* The C1-C5 bank is the normative law view, but it does not enumerate the
     causal influence candidates. Merge both instead of letting one overwrite
     the other; the balance law and every signed influence must survive. */
  function mergeBanks(base, extra) {
    if (!base) return extra || base;
    if (!extra) return base;
    var out = base;
    out.symbols = out.symbols || Object.create(null);
    Object.keys(extra.symbols || {}).forEach(function (k) {
      if (!out.symbols[k]) out.symbols[k] = Object.assign({}, extra.symbols[k]);
      else {
        var a = out.symbols[k], b = extra.symbols[k];
        if (!a.unit && b.unit) a.unit = b.unit;
        /* A law row may be the only place that declares the target as an
           output. Keeping the legacy parameter role makes its default value a
           held fact and contradicts the law (balance 0 vs demand 1). */
        if (b.role === "output" && a.role !== "output") {
          a.role = "output"; a.value = b.value; a.given = b.given === true;
          a.min = b.min; a.max = b.max;
        } else if (a.given !== true && b.given === true) { a.value = b.value; a.given = true; }
      }
    });
    out.equations = out.equations || [];
    (extra.equations || []).forEach(function (e) {
      var at = -1;
      out.equations.some(function (x, i) { if (sameEquation(x, e)) { at = i; return true; } return false; });
      if (at < 0) out.equations.push(e);
      /* Keep the normative C1-C5 law id when the legacy builder found the same
         balance under a candidate id. */
      else if (/^law_balance_/.test(String(e.id || "")) && !/^law_balance_/.test(String(out.equations[at].id || ""))) out.equations[at] = e;
    });
    out.constraints = out.constraints || [];
    (extra.constraints || []).forEach(function (c) {
      var dup = out.constraints.some(function (x) {
        return x && String(x.lhs).replace(/\s+/g, "") === String(c.lhs).replace(/\s+/g, "") &&
          (x.op || "<=") === (c.op || "<=") && String(x.rhs).replace(/\s+/g, "") === String(c.rhs).replace(/\s+/g, "");
      });
      if (!dup) out.constraints.push(c);
    });
    canonicalizeConstraints(out, { filter: true, prune: true });
    out.datasets = out.datasets || [];
    (extra.datasets || []).forEach(function (d) {
      if (!out.datasets.some(function (x) { return x && x.id === d.id; })) out.datasets.push(d);
    });
    out.meta = Object.assign({}, out.meta || {}, extra.meta || {});
    return out;
  }

  function candidateFor(rel, ontology, symbols) {
    var from = rel.from, to = rel.to;
    var a = symbols[from], b = symbols[to];
    if (!a || !b) return null;
    var labelA = labelOf(ontology, from), labelB = labelOf(ontology, to);
    /* A same-root pair is an echo, not a causal input. The only exception is a
       sentence that explicitly declares recurrence; otherwise the candidate
       would become x = f(..., x). */
    if (from === to) return null;
    if (U.MathesisLexicon && U.MathesisLexicon.sameRoot && U.MathesisLexicon.sameRoot(labelA, labelB)) {
      var cue = U.MathesisLexicon.isRecurrent ? U.MathesisLexicon.isRecurrent(rel.evidence) : false;
      if (!cue) return null;
    }
    var unitA = unitOf(ontology, from), unitB = unitOf(ontology, to);
    var c = {
      id: "cand-" + rel.id, relation: rel.id, source: from, target: to,
      from: a, to: b, mechanism: rel.mechanism, polarity: rel.polarity,
      confidence: clampConfidence(rel.confidence || 0.6),
      sourceUnit: unitA, targetUnit: unitB,
      assumptions: [], missing: [], equations: [], constraints: [], symbols: []
    };
    function eq(target, rhs, kind, note, extra) {
      c.equations.push(Object.assign({
        id: c.id + "-e" + (c.equations.length + 1), target: target, lhs: target, rhs: rhs,
        kind: kind || "assignment", source: "mathesis", provenance: { relation: rel.id, verb: rel.verb, evidence: rel.evidence },
        note: note || ""
      }, extra || {}));
    }
    function param(name, value, min, max, unit) {
      c.symbols.push({ id: name, role: "parameter", value: value, min: min, max: max, unit: unit || "", source: "mathesis", given: false });
    }
    function constraint(lhs, op, rhs, note) {
      c.constraints.push({ id: c.id + "-c" + (c.constraints.length + 1), lhs: lhs, op: op || "<=", rhs: rhs, source: "mathesis", note: note || "" });
    }

    switch (rel.mechanism) {
      case "definition":
        if (unitA && unitB && unitA !== unitB) { c.missing.push("unit reconciliation: " + labelA + " [" + unitA + "] vs " + labelB + " [" + unitB + "]"); c.confidence *= 0.7; }
        eq(b, a, "assignment", "definition/identity candidate");
        c.assumptions.push(labelB + " is the same quantity as " + labelA + " in this context");
        break;
      case "composition":
        eq(a, b, "assignment", "composition candidate: whole = part (add more parts to complete the sum)");
        c.assumptions.push(labelA + " is composed of " + labelB + " and possibly other parts");
        c.missing.push("other components of " + labelA);
        break;
      case "constraint":
        /* The regulated quantity is the object of the verb, not the agent:
           "Operator limits grid demand" means demand <= cap_demand. The agent
           stays in provenance and never becomes a free model variable. */
        constraint(b, "<=", "cap_" + b, "constraint candidate from '" + rel.verb + "'");
        c.symbols.push({ id: "cap_" + b, role: "parameter", value: 1, min: 0, max: 10, unit: unitB || "", source: "mathesis", given: false });
        c.assumptions.push("the verb expresses a hard upper bound on " + labelB);
        break;
      case "negative-influence":
        param("gain_" + rel.id.replace(/[^a-z0-9]/gi, "_"), 1, 0, 5, gainUnit(unitA, unitB));
        eq(b, "max(0, offset_" + rel.id.replace(/[^a-z0-9]/gi, "_") + " - gain_" + rel.id.replace(/[^a-z0-9]/gi, "_") + "*" + a + ")", "assignment", "negative influence: bounded linear response");
        param("offset_" + rel.id.replace(/[^a-z0-9]/gi, "_"), 1, -10, 10, unitB);
        c.assumptions.push("monotone decreasing response; saturation at zero is an explicit assumption");
        c.missing.push("functional form and calibration data");
        break;
      case "positive-influence":
        param("gain_" + rel.id.replace(/[^a-z0-9]/gi, "_"), 1, 0, 5, gainUnit(unitA, unitB));
        eq(b, "offset_" + rel.id.replace(/[^a-z0-9]/gi, "_") + " + gain_" + rel.id.replace(/[^a-z0-9]/gi, "_") + "*" + a, "assignment", "positive influence: linear response");
        param("offset_" + rel.id.replace(/[^a-z0-9]/gi, "_"), 0, -10, 10, unitB);
        c.assumptions.push("local linearity around the operating point");
        c.missing.push("nonlinear terms if the range is wide");
        break;
      case "association":
        param("gain_" + rel.id.replace(/[^a-z0-9]/gi, "_"), 1, 0, 5, gainUnit(unitA, unitB));
        eq(b, "gain_" + rel.id.replace(/[^a-z0-9]/gi, "_") + "*" + a, "assignment", "association candidate; causation is not implied");
        c.assumptions.push("association only; direction is a hypothesis");
        c.confidence *= 0.82;
        break;
      default:
        eq(b, a, "assignment", "fallback identity");
        c.assumptions.push("fallback identity; replace with a domain law");
        c.confidence *= 0.6;
    }
    return c;
  }

  function nullspace(matrix, cols) {
    var m = matrix.map(function (row) { return row.slice(); });
    var rows = m.length, pivots = [], r = 0;
    for (var c = 0; c < cols && r < rows; c++) {
      var best = r;
      for (var i = r; i < rows; i++) if (Math.abs(m[i][c]) > Math.abs(m[best][c])) best = i;
      if (Math.abs(m[best][c]) < 1e-9) continue;
      var tmp = m[r]; m[r] = m[best]; m[best] = tmp;
      var pv = m[r][c];
      for (var j = c; j < cols; j++) m[r][j] /= pv;
      for (var k = 0; k < rows; k++) {
        if (k === r) continue;
        var f = m[k][c];
        if (Math.abs(f) < 1e-12) continue;
        for (var q = c; q < cols; q++) m[k][q] -= f * m[r][q];
      }
      pivots.push(c); r++;
    }
    var free = [];
    for (var z = 0; z < cols; z++) if (pivots.indexOf(z) < 0) free.push(z);
    return free.map(function (f) {
      var v = new Array(cols).fill(0); v[f] = 1;
      pivots.forEach(function (p, ri) { v[p] = -m[ri][f]; });
      var max = 0;
      v.forEach(function (x) { max = Math.max(max, Math.abs(x)); });
      if (max) v = v.map(function (x) { var r = Math.round(x * 1e6) / 1e6; return r === 0 ? 0 : r; });
      return v;
    });
  }

  function dimensionlessGroups(ontology) {
    if (!U.NexusUnits || !U.NexusUnits.parse) return [];
    var keys = U.NexusUnits.DIM_KEYS;
    var vars = Object.keys(ontology.classes).sort().filter(function (id) { return !!ontology.classes[id].unit; });
    if (vars.length < 2) return [];
    var matrix = keys.map(function (k) {
      return vars.map(function (id) {
        var p = U.NexusUnits.parse(ontology.classes[id].unit);
        return p.ok ? (p.unit.dim[k] || 0) : 0;
      });
    });
    var basis = nullspace(matrix, vars.length);
    return basis.slice(0, 8).map(function (v, i) {
      var parts = [];
      vars.forEach(function (id, j) { if (v[j]) parts.push(ontology.classes[id].label + "^" + v[j]); });
      return { id: "pi" + (i + 1), exponents: v, variables: vars, formula: parts.join(" * ") || "1" };
    });
  }

  function mergeInfluences(target, group) {
    var offset = "offset_" + target.replace(/[^A-Za-z0-9_]/g, "_");
    var rhs = "max(0, " + offset;
    var symbols = [{ id: offset, role: "parameter", value: 0, min: -10, max: 10, unit: group[0].targetUnit || "", source: "mathesis", given: false }];
    var terms = [];
    group.forEach(function (c) {
      var gain = (c.symbols || []).filter(function (s) { return /^gain_/.test(s.id); })[0];
      if (!gain) return;
      var sign = c.mechanism === "negative-influence" ? " - " : " + ";
      rhs += sign + gain.id + "*" + c.from;
      terms.push({ relation: c.relation, source: c.from, gain: gain.id, sign: sign.trim() });
      symbols.push(gain);
    });
    if (terms.length < 2) return null;
    rhs += ")";
    var id = "cand-balance-" + target.replace(/[^A-Za-z0-9_]/g, "_");
    return {
      id: id, target: target, mechanism: "balance", from: group[0].from, to: group[0].to,
      confidence: Math.max.apply(null, group.map(function (c) { return c.confidence; })),
      assumptions: ["additive balance of " + terms.length + " signed influences; saturation at zero is explicit"],
      missing: ["calibration of each gain and the offset"], equations: [{
        id: id + "-e1", target: target, lhs: target, rhs: rhs, kind: "assignment", source: "mathesis",
        provenance: { relations: terms.map(function (t) { return t.relation; }), merge: "multiple-influences" },
        note: "merged signed balance: " + terms.map(function (t) { return t.sign + " " + t.gain + "*" + t.source; }).join(" ")
      }], constraints: [], symbols: symbols, selected: true, alternative: false, decomposition: false
    };
  }

  function build(ontology, causal, opts) {
    opts = opts || {};
    var used = Object.create(null);
    var symbols = Object.create(null);
    Object.keys(ontology.classes).sort().forEach(function (id) {
      symbols[id] = ident(ontology.classes[id].label, used);
    });
    var candidates = [];
    (causal && causal.edges || []).forEach(function (rel) {
      var c = candidateFor(rel, ontology, symbols);
      if (c) candidates.push(c);
    });
    /* Keep the highest-confidence candidates first; ties are lexical. */
    candidates.sort(function (a, b) { return b.confidence - a.confidence || a.id.localeCompare(b.id); });

    /* Several independent mechanisms on one output are not alternatives: they
       are additive terms of one balance. Merge them before target selection so
       no factor is silently dropped from the draft bank. */
    var influenceGroups = Object.create(null);
    candidates.forEach(function (c) {
      if (!/(influence|association)/.test(c.mechanism)) return;
      (c.equations || []).forEach(function (e) {
        if (!e.target) return;
        if (!influenceGroups[e.target]) influenceGroups[e.target] = [];
        influenceGroups[e.target].push(c);
      });
    });
    var merged = [];
    Object.keys(influenceGroups).sort().forEach(function (target) {
      var group = influenceGroups[target];
      if (group.length < 2) return;
      var m = mergeInfluences(target, group);
      if (!m) return;
      merged.push(m);
      group.forEach(function (c) { c.decomposition = true; c.selected = false; c.alternative = false; c.assumptions.push("kept as decomposition of " + m.id); });
    });
    if (merged.length) candidates = merged.concat(candidates);

    var equations = [], constraints = [], extraSymbols = [];
    var chosenTargets = Object.create(null);
    candidates.forEach(function (c) {
      c.selected = false;
      c.alternative = false;
      if (c.decomposition) return;
      c.equations.forEach(function (e) {
        if (e.target && chosenTargets[e.target]) { c.alternative = true; return; }
        if (e.target) chosenTargets[e.target] = e.id;
        c.selected = true;
        equations.push(e);
      });
      c.constraints.forEach(function (x) { constraints.push(x); });
      c.symbols.forEach(function (s) { extraSymbols.push(s); });
    });

    /* The draft bank is intentionally conservative: only the symbols that
       participate in a candidate equation, plus time when a stock/flow is
       present. A large ontology should not become a large unidentifiable bank. */
    var bankSymbols = Object.create(null);
    var usedIds = Object.create(null);
    var definedTargets = equationTargets(equations);
    function addSymbol(id, raw) {
      if (!id) return;
      raw = raw || {};
      if (usedIds[id]) {
        var cur = bankSymbols[id];
        if (!cur) return;
        /* A symbol can first arrive as a candidate input and later turn out to
           be the target of another equation (a feedback loop is the common
           case). The defining row wins: it is an output, not a sweep input. */
        if (raw.role === "output") {
          cur.role = "output";
          cur.value = null;
          cur.given = false;
          cur.min = NaN;
          cur.max = NaN;
          cur.range = false;
        }
        if (!cur.unit && raw.unit) cur.unit = raw.unit;
        if (!cur.label && raw.label) cur.label = raw.label;
        return;
      }
      usedIds[id] = 1;
      bankSymbols[id] = Object.assign({ id: id, name: id, label: id, source: "mathesis" }, raw);
    }
    candidates.forEach(function (c) {
      var clsFrom = ontology.classes[c.source], clsTo = ontology.classes[c.target];
      /* In "Operator limits demand" the agent is provenance, not a model
         variable. Only the regulated object and its cap enter the bank. */
      if (c.mechanism !== "constraint") {
        var sourceIsDefined = !!definedTargets[c.from];
        addSymbol(c.from, sourceIsDefined
          ? { role: "output", value: null, unit: clsFrom && clsFrom.unit || "", label: clsFrom && clsFrom.label || c.from, given: false, range: false }
          : { role: "parameter", value: 1, min: -10, max: 10, unit: clsFrom && clsFrom.unit || "", label: clsFrom && clsFrom.label || c.from, given: false, range: true });
      }
      addSymbol(c.to, { role: "output", value: null, unit: clsTo && clsTo.unit || "", label: clsTo && clsTo.label || c.to, given: false, range: false });
      c.symbols.forEach(function (s) { addSymbol(s.id, s); });
    });
    var hasFlow = candidates.some(function (c) { return c.mechanism === "negative-influence" || c.mechanism === "positive-influence" || c.mechanism === "composition"; });
    if (hasFlow) addSymbol("t", { role: "independent", value: 12, min: 0, max: 24, unit: "", label: "time", given: false });
    Object.keys(bankSymbols).forEach(function (id) {
      var s = bankSymbols[id];
      if (definedTargets[id]) {
        s.role = "output";
        s.given = false;
        s.range = false;
        s.min = NaN;
        s.max = NaN;
      }
      if (s.role === "output" && s.value == null) { s.value = 0; s.given = false; }
      if (s.role === "parameter" && s.value == null) s.value = 1;
    });

    var bank = null, bankError = null;
    try {
      var raw = {
        schema: "u3ve.bank/1.2", id: opts.id || "mathesis-draft", title: opts.title || "Mathesis draft model",
        description: "Candidate model generated by U3VE Mathesis. Every equation is a hypothesis with provenance.",
        symbols: bankSymbols, equations: equations.map(function (e) { return { id: e.id, lhs: e.lhs, rhs: e.rhs, target: e.target, kind: e.kind, source: e.source, provenance: e.provenance, note: e.note }; }),
        constraints: constraints, provenance: { generator: "u3ve.mathesis/1.0", relations: equations.length, candidates: candidates.length }
      };
      bank = U.SynthesisBank ? U.SynthesisBank.normalize(raw) : raw;
    } catch (e) {
      bankError = String(e && e.message || e).slice(0, 180);
    }

    var groups = dimensionlessGroups(ontology);
    return {
      schema: "u3ve.equations/1.0", candidates: candidates,
      equations: equations, constraints: constraints, symbols: bankSymbols,
      bank: bank, bankError: bankError, dimensionlessGroups: groups,
      counts: { candidates: candidates.length, equations: equations.length, constraints: constraints.length, symbols: Object.keys(bankSymbols).length, groups: groups.length },
      diagnostics: bankError ? [{ severity: "error", code: "equations.bank", message: bankError }] : []
    };
  }

  U.MathesisEquations = {
    build: build, ident: ident, sanitizeIdentifier: sanitizeIdentifier, sanitizeBank: sanitizeBank,
    canonicalizeConstraints: canonicalizeConstraints, equationSymbols: equationSymbols, equationTargets: equationTargets,
    recomputeGainUnits: recomputeGainUnits, mergeBanks: mergeBanks, sameEquation: sameEquation,
    dimensionlessGroups: dimensionlessGroups, nullspace: nullspace, version: "u3ve.equations/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);

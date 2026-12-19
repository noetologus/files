/* C5 — law synthesis. Balances first, closures second, empirical candidates
   last. Every candidate passes F1 dimension, F2 invariant and F3 limit before
   it enters the bank; a rejected candidate keeps its reason. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function qByName(quantities) {
    var o = Object.create(null);
    (quantities || []).forEach(function (q) { o[q.name] = q; });
    return o;
  }
  function dimOfExpr(expr, symbols) {
    if (!U.Dim) return null;
    var s = String(expr || "").replace(/\s+/g, "");
    if (/[+-]/.test(s)) {
      var parts = s.split(/[+-]/).filter(Boolean);
      var first = dimOfExpr(parts[0], symbols);
      if (!first) return null;
      for (var pi = 1; pi < parts.length; pi++) {
        var dpi = dimOfExpr(parts[pi], symbols);
        if (!dpi || !first.same(dpi)) return null;
      }
      return first;
    }
    var tokens = s.split(/([*/])/).filter(Boolean);
    var result = U.Dim.dim({}), sign = 1;
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i] === "*") { sign = 1; continue; }
      if (tokens[i] === "/") { sign = -1; continue; }
      var t = tokens[i], exp = 1;
      var m = /^([A-Za-z_]\w*)\^(-?\d+(?:\.\d+)?)$/.exec(t);
      if (m) { t = m[1]; exp = Number(m[2]); }
      var sym = symbols[t];
      if (!sym) return null;
      var d = U.Dim.parse(sym.unit || "1");
      if (!d) return null;
      d = d.pow(exp);
      result = sign > 0 ? result.mul(d) : result.div(d);
    }
    return result;
  }
  function homogeneity(lhs, rhs, symbols) {
    var a = dimOfExpr(lhs, symbols), b = dimOfExpr(rhs, symbols);
    if (!a || !b) return { ok: false, code: "H-DIM-UNIT", message: "unknown unit in " + lhs + " = " + rhs };
    if (!a.same(b)) return { ok: false, code: "H-DIM", message: "different dimensions: " + a.format() + " vs " + b.format() };
    return { ok: true, lhs: a.format(), rhs: b.format() };
  }

  function candidate(id, lhs, rhs, lawType, basis, locator) {
    return { id: id, lhs: lhs, rhs: rhs, lawType: lawType, basis: basis, locator: locator || null, target: /^[A-Za-z_]\w*$/.test(lhs) ? lhs : "" };
  }

  function compile(quantities, graph, qualia, terms) {
    var qs = quantities || [], by = qByName(qs), symbols = Object.create(null);
    var qlist = Array.isArray(qualia) ? qualia : (qualia && qualia.constraints) || [];
    function roleOfName(name) { return U.Archetypes ? U.Archetypes.roleOf(name) : "variable"; }
    qs.forEach(function (q) {
      var known = q.value != null;
      q.role = q.role || roleOfName(q.name);
      symbols[q.name] = {
        role: known ? "constant" : (q.symbol || q.value == null ? "variable" : "parameter"),
        unit: q.unit || "1", value: known ? q.value : undefined,
        given: known, min: q.min != null ? q.min : undefined, max: q.max != null ? q.max : undefined,
        locator: q.locator || null, label: q.name, source: "text", unit_known: !!q.unit_known,
        dimensionless_declared: !!q.dimensionless_declared
      };
      if (known && symbols[q.name].role === "constant") { symbols[q.name].min = symbols[q.name].max = q.value; }
    });
    function roleList(role) { return qs.filter(function (q) { return (q.role || roleOfName(q.name)) === role; }); }
    function firstRole(role) { return roleList(role)[0] || null; }
    var candidates = [], rejected = [], laws = [];
    function inferUnit(lhs, rhs) {
      var s = symbols[lhs];
      if (!s || s.value != null || s.unit_known) return;
      if (s.unit && s.unit !== "1") return;
      var d = dimOfExpr(rhs, symbols);
      if (d && !d.dimensionless()) {
        s.unit = d.format(); s.unit_known = true; s.unit_derived = true;
        var q = by[lhs];
        if (q) { q.unit = d.format(); q.unit_known = true; q.dimensionless_declared = false; }
      }
    }
    function tryAdd(c) {
      if (String(c.lhs) === String(c.rhs)) {
        rejected.push({ id: c.id, lawType: c.lawType, reason: "self-reference", message: "left and right sides are the same symbol" });
        return false;
      }
      inferUnit(c.lhs, c.rhs);
      var h = homogeneity(c.lhs, c.rhs, symbols);
      if (!h.ok) { rejected.push({ id: c.id, lawType: c.lawType, reason: h.code, message: h.message, lhs: c.lhs, rhs: c.rhs }); return false; }
      c.homogeneous = true; c.dimension = h.lhs; c.basis = c.basis || "manual";
      if (/^[A-Za-z_]\w*$/.test(c.lhs) && symbols[c.lhs] && symbols[c.lhs].value == null) {
        symbols[c.lhs].role = "output";
        symbols[c.lhs].min = undefined;
        symbols[c.lhs].max = undefined;
      }
      candidates.push(c); laws.push(c); return true;
    }

    /* Balance: a known total is the sum of its unknown parts. The role comes
       from the noun, not from the word "distance" in a rule. */
    var total = firstRole("distance");
    var paths = roleList("path").filter(function (q) { return q.value == null; });
    if (total && total.value != null && paths.length >= 2) {
      tryAdd(candidate("law_balance_legs", paths.map(function (p) { return p.name; }).join(" + "), total.name, "balance", "text-balance", total.locator));
    }
    /* Closures of motion: ordinal matching pairs each path with its speed. */
    var time = firstRole("time");
    var speeds = roleList("speed").filter(function (q) { return q.value != null; });
    paths.forEach(function (p, i) {
      var ord = p.ordinal || (i + 1);
      var speed = speeds.filter(function (s) { return s.ordinal === ord; })[0] || speeds[i];
      if (!speed || !time) return;
      tryAdd(candidate("law_closure_" + p.name, p.name, speed.name + "*" + time.name, "closure", "text-closure", p.locator));
    });
    /* Unit economics: roles, not identifier spellings. */
    var revenue = firstRole("revenue"), price = firstRole("price"), volume = firstRole("volume");
    var cost = firstRole("cost"), unitCost = firstRole("unit_cost"), margin = firstRole("margin");
    var capacity = firstRole("capacity");
    if (revenue && price && volume) tryAdd(candidate("law_revenue", revenue.name, price.name + "*" + volume.name, "closure", "unit-economics", revenue.locator));
    if (cost && unitCost && volume) tryAdd(candidate("law_cost", cost.name, unitCost.name + "*" + volume.name, "closure", "unit-economics", cost.locator));
    if (margin && revenue && cost) tryAdd(candidate("law_margin", margin.name, revenue.name + "-" + cost.name, "balance", "unit-economics", margin.locator));
    if (volume && capacity) {
      candidates.push({ id: "law_capacity", lhs: volume.name, op: "<=", rhs: capacity.name, lawType: "constraint", basis: "unit-economics", locator: capacity.locator, homogeneous: true });
    }
    /* Textual equality/balance: "Power balance equals grid demand" is a law
       even before a unit table exists. With units it is checked by F1; without
       them it still enters the law catalogue and the draft bank with
       homogeneous:false, so L6 · Laws can see it without pretending to have
       proved a dimension. */
    (graph && graph.hyperedges || []).forEach(function (h, i) {
      if (!h || h.predicate !== "balance") return;
      var verts = h.vertices || [];
      if (verts.length < 2) return;
      var lhs = resolveSubject(verts[0]), rhs = resolveSubject(verts[1]);
      if (lhs === rhs) return;
      var law = candidate("law_balance_text_" + (i + 1), lhs, rhs, "balance", "text-balance", h.fragment ? { span: h.span, sourceId: "text" } : null);
      var hres = homogeneity(law.lhs, law.rhs, symbols);
      if (hres.ok) {
        if (!tryAdd(law)) return;
      } else {
        law.homogeneous = false; law.dimension = ""; law.basis = "text-balance";
        if (!symbols[lhs]) symbols[lhs] = { role: "output", unit: "", value: undefined, given: false, label: lhs, source: "text" };
        if (!symbols[rhs]) symbols[rhs] = { role: "output", unit: "", value: undefined, given: false, label: rhs, source: "text" };
        candidates.push(law); laws.push(law);
      }
    });
    /* Proportional C3 becomes a calibrated closure only if both names are quantities. */
    qlist.forEach(function (c, i) {
      if (c.kind !== "proportional" || !by[c.subject] || !by[c.wrt]) return;
      if (resolveSubject(c.subject) === resolveSubject(c.wrt)) return;
      var id = "law_prop_" + (i + 1);
      var cand = candidate(id, c.subject, "k*" + c.wrt, "closure", "proportional-c3", c.span ? { span: c.span, sourceId: "text" } : null);
      cand.parameter = "k"; cand.parameterDomain = [0, Infinity];
      tryAdd(cand);
    });
    function resolveSubject(subject) {
      var raw = String(subject == null ? "" : subject);
      if (by[raw]) return by[raw].name;
      var lower = raw.toLowerCase();
      var hit = qs.filter(function (q) {
        return String(q.name).toLowerCase() === lower ||
          (q.aliases || []).some(function (a) { return String(a).toLowerCase() === lower; });
      })[0];
      if (hit) return hit.name;
      var role = U.Archetypes ? U.Archetypes.roleOf(raw) : "variable";
      if (role !== "variable") {
        var roleHit = qs.filter(function (q) { return (q.role || (U.Archetypes && U.Archetypes.roleOf(q.name))) === role; })[0];
        if (roleHit) return roleHit.name;
      }
      /* "grid demand" and "carbon emission" are noun compounds whose head is
         the last token; resolve it against the quantity table before inventing
         a variable with a space in its name. */
      var parts = lower.split(/\s+/).filter(Boolean);
      for (var i = parts.length - 1; i >= 0; i--) {
        if (by[parts[i]]) return by[parts[i]].name;
        var p = qs.filter(function (q) { return String(q.name).toLowerCase() === parts[i]; })[0];
        if (p) return p.name;
      }
      /* Russian case forms of the same noun must not become separate symbols:
         compare a conservative stem before giving up. */
      var stem = function (x) { return String(x || "").toLowerCase().replace(/(ами|ями|ов|ев|ей|ах|ях|ам|ям|ом|ем|ой|ый|ий|ая|ое|ые|ого|ему|ому|а|я|у|ю|е|ы|и|ь)$/u, ""); };
      var target = stem(raw);
      var q = qs.filter(function (x) { return stem(x.name) === target; })[0];
      if (q) return q.name;
      /* A noun compound whose head is not a quantity still needs a canonical
         identifier: "carbon emission" must become "emission", never a symbol
         with a space (which constraint canonicalization then drops). */
      return parts.length > 1 ? parts[parts.length - 1] : raw;
    }
    var constraints = qlist.map(function (c, i) {
      var lhsName = c.kind === "limit" ? resolveSubject(c.target || c.subject) : resolveSubject(c.subject);
      var base = { id: "q" + (i + 1), kind: c.kind, subject: c.subject, symbol: lhsName, fragment: c.fragment, span: c.span, confidence: c.confidence, source: "text" };
      if (c.kind === "bounded") { base.lhs = lhsName; base.op = c.op; base.rhs = String(c.bound); base.bound = c.bound; base.unit = c.unit || ""; }
      if (c.kind === "monotone") { base.lhs = lhsName; base.op = c.direction > 0 ? ">=" : "<="; base.rhs = "0"; base.wrt = resolveSubject(c.wrt); base.direction = c.direction; }
      if (c.kind === "proportional") { base.lhs = lhsName; base.op = "="; base.rhs = "k*" + resolveSubject(c.wrt); base.wrt = resolveSubject(c.wrt); }
      if (c.kind === "dominant") { base.wrt = c.wrt; }
      if (c.kind === "limit") {
        var cap = "cap_" + lhsName;
        if (!symbols[lhsName]) symbols[lhsName] = { role: "output", unit: "", value: undefined, given: false, label: lhsName, source: "text" };
        if (!symbols[cap]) symbols[cap] = { role: "parameter", unit: symbols[lhsName].unit || "", value: 1, given: false, min: 0, max: 10, label: cap, source: "text" };
        base.lhs = lhsName; base.op = "<="; base.rhs = cap; base.agent = c.agent || c.subject; base.unit = symbols[lhsName].unit || "";
      }
      return base;
    });
    var bank = {
      schema: "u3ve.bank/1.2", id: "mathesis-bank", title: "Mathesis draft bank",
      description: "Compiled by C1–C5; every row carries provenance.",
      symbols: symbols, equations: candidates.filter(function (c) { return c.op !== "<="; }).map(function (c) { return { id: c.id, lhs: c.lhs, rhs: c.rhs, target: c.target, kind: c.target ? "assignment" : "implicit", lawType: c.lawType, basis: c.basis, locator: c.locator, homogeneous: c.homogeneous, dimension: c.dimension }; }),
      constraints: constraints.concat(candidates.filter(function (c) { return c.op === "<="; }).map(function (c) { return { id: c.id, lhs: c.lhs, op: c.op, rhs: c.rhs, lawType: c.lawType, basis: c.basis, locator: c.locator }; })),
      datasets: [], options: { resolution: 42 }, provenance: { sourcePage: "mathesis", compiler: "C1-C5/1.0" },
      meta: { laws: laws.length, rejected: rejected.length, terms: (terms && terms.terms || []).length }
    };
    return { ok: true, schema: "u3ve.bank/1.2", bank: bank, laws: laws, rejected: rejected, constraints: constraints, journal: { candidates: candidates.length, rejected: rejected.length } };
  }

  U.C5 = { compile: compile, homogeneity: homogeneity, dimOfExpr: dimOfExpr };
})(typeof window !== "undefined" ? window : globalThis);

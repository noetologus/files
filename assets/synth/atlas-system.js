/* U3VE atlas system — one bank for the whole atlas, and the honest answer about it.
   ────────────────────────────────────────────────────────────────────────────
   The task reads like a school problem: take the text, collect every variable,
   every value and every equation that can be extracted, then solve the system.
   Applied to a 1500-node problem atlas, that demand has a precise shape, and it
   is NOT "one giant equation system". Building it makes the distinction visible:

   * Symbols are shared by NAME. Two nodes both writing P_i do not necessarily
     mean the same physical quantity, and the atlas carries no typed relation
     between nodes — its links are parent→child taxonomy edges only. So merging
     by name is a hypothesis, and it must be reported as one.
   * Because of that, the merged system DECOMPOSES. The components of the
     variable↔equation bipartite graph are the real subsystems; a component is
     what "the system of equations" means here. Sizes, determinacy and conflicts
     are counted per component and in total, never averaged away.
   * The same name claimed with incompatible values from different nodes is an
     atlas-wide contradiction: individually every node looked fine. That is the
     new information this layer produces, and it is the reason to merge at all.

   Nothing here re-parses LaTeX or invents relations: it composes the banks that
   AtlasSynth already builds (selfOnly, so ancestor equations are not duplicated
   into every descendant) and the verdicts ModelGraph / Propagation already give.
   Every number in the report is a count of records, and every record keeps the
   node it came from. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function str(x) { return x == null ? "" : String(x).trim(); }
  function fin(x) { x = Number(x); return isFinite(x); }
  function cmpText(a, b) { a = str(a); b = str(b); return a < b ? -1 : a > b ? 1 : 0; }
  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return { error: str(e && e.message || e).slice(0, 200) }; }
  }

  /* ---- 1. collect: every node's own bank, tagged with its origin ---- */
  function collect(payload, opts) {
    opts = opts || {};
    var nodes = (payload && payload.nodes) || [];
    var ids = nodes.map(function (n) { return str(n && n.i); }).filter(Boolean).sort(cmpText);
    if (opts.ids && opts.ids.length) {
      var allow = Object.create(null);
      opts.ids.forEach(function (x) { allow[str(x)] = 1; });
      ids = ids.filter(function (x) { return allow[x]; });
    }
    var perNode = [], skipped = [];
    var limit = opts.maxNodes > 0 ? Math.min(ids.length, opts.maxNodes) : ids.length;
    ids.slice(0, limit).forEach(function (id) {
      var bank = safe(function () {
        return U.AtlasSynth.bankForNode(payload, id, { selfOnly: true, series: opts.series });
      });
      if (!bank || bank.error) { skipped.push({ node: id, reason: (bank && bank.error) || "no bank" }); return; }
      var eqs = (bank.equations || []).length + (bank.constraints || []).length;
      /* ADR-016: a node that states nothing but decision problems carries no equations and must still be
         taken — its problems are the whole finding. Before the compiler those statements arrived as
         equations, so this branch silently dropped precisely the nodes this layer is about. */
      var probs = (bank.problems || []).length;
      if (!eqs && !probs && !(bank.symbols || {})) { skipped.push({ node: id, reason: "empty bank" }); return; }
      if (!eqs && !probs) { skipped.push({ node: id, reason: "symbols only, no relation" }); return; }
      perNode.push({ node: id, bank: bank, equations: (bank.equations || []).length,
        constraints: (bank.constraints || []).length, problems: probs,
        symbols: Object.keys(bank.symbols || {}).length });
    });
    return {
      schema: "u3ve.atlassystem.collect/1.0",
      nodes_total: ids.length, nodes_with_relations: perNode.length, nodes_skipped: skipped.length,
      truncated: ids.length > limit,
      per_node: perNode, skipped: skipped
    };
  }

  /* ---- 2. merge: shared name = shared unknown, but with evidence kept ---- */
  /* Unit disagreement is the tell that name-sharing is wrong. Two nodes calling a
     quantity "load" in MW and in kW are not the same variable; merging them silently
     would create a fake over-determined system and a fake contradiction. So a name
     merges only when every node that declared it agrees on the unit (an empty unit is
     "unknown" and accepts anything); otherwise the name SPLITS into per-node symbols
     and the disagreement is reported as a merge decision, not hidden. */
  function unitClass(u) { return str(u).replace(/\s+/g, "").toLowerCase(); }
  /* opts.scope: "name" (default) unites by symbol name across nodes; "node" keeps every node's
     bank apart, which is the conservative reading. Comparing the two component counts is the
     sensitivity analysis of the merge hypothesis itself. */
  function merge(found, opts) {
    opts = opts || {};
    var byName = Object.create(null);
    found.forEach(function (rec) {
      Object.keys(rec.bank.symbols || {}).forEach(function (name) {
        var s = rec.bank.symbols[name] || {};
        var key = opts.scope === "node" ? (rec.node + "::" + name) : name;
      var slot = byName[key] || (byName[key] = { name: key, base: name, nodes: [], units: [], roles: [], values: [], declared: [] });
        slot.nodes.push(rec.node);
        var u = unitClass(s.unit); if (u && slot.units.indexOf(u) < 0) slot.units.push(u);
        if (s.role && slot.roles.indexOf(s.role) < 0) slot.roles.push(s.role);
        if (fin(s.value)) slot.values.push({ node: rec.node, value: Number(s.value) });
        if (s.given === true || /measure|observ|sample|sensor|atlas|data/i.test(str(s.source))) slot.declared.push(rec.node);
      });
    });
    var symbols = Object.create(null), splits = [], shared = 0, generic = [];
    Object.keys(byName).sort(cmpText).forEach(function (name) {
      var slot = byName[name];
      if (slot.base === undefined) slot.base = name;
      var unitConflict = slot.units.length > 1;
      var valueConflict = false;
      if (slot.values.length > 1) {
        var tol = opts.relTol == null ? 1e-9 : opts.relTol;
        var first = slot.values[0].value;
        valueConflict = slot.values.some(function (v) {
          return Math.abs(v.value - first) > tol * Math.max(1, Math.abs(first), Math.abs(v.value));
        });
      }
      if (unitConflict) {
        /* refuse the merge: keep each node's quantity apart */
        slot.nodes.forEach(function (node, i) {
          var key = node + "::" + name;
          symbols[key] = { name: key, base: name, nodes: [node], units: [slot.units[i % slot.units.length] || ""],
            roles: slot.roles.slice(0, 1), values: slot.values.filter(function (v) { return v.node === node; }),
            declared: slot.declared.indexOf(node) >= 0 ? [node] : [] };
        });
        splits.push({ name: name, nodes: slot.nodes.slice(), units: slot.units.slice(), reason: "unit disagreement" });
        return;
      }
      symbols[name] = { name: name, base: slot.base || name, nodes: uniq(slot.nodes), units: slot.units.slice(),
        roles: slot.roles.slice(), values: slot.values.slice(), declared: uniq(slot.declared),
        value_conflict: valueConflict };
      if (slot.nodes.length > 1) shared++;
      /* A one-letter name carried by many nodes is almost certainly a local placeholder
         (A = area here, A = availability there). Merging it fabricates coupling, and the
         component count becomes a property of the naming style rather than of the system. */
      if (slot.nodes.length > 1 && /^[a-z]$|^[a-z]_[a-z0-9]$|^(k|m|n|p|q|r|s|t|x|y|z)$/i.test(name)) {
        (generic || (generic = [])).push({ name: name, nodes: slot.nodes.length });
      }
    });

    /* relations carry their authors; rhs/lhs names are rewritten only for split symbols */
    var relations = [], alias = Object.create(null);
    Object.keys(symbols).forEach(function (k) { if (k.indexOf("::") >= 0) { /* split: needs node context */ } });
    found.forEach(function (rec) {
      (rec.bank.equations || []).forEach(function (e) {
        relations.push({ id: rec.node + "/" + str(e.id), node: rec.node, lhs: str(e.lhs), rhs: str(e.rhs),
          op: str(e.op), kind: str(e.kind) || "assignment", source: "atlas", note: str(e.note),
          /* The bank judged this record when it was built. Dropping that judgement here is what let the
             system layer report "0 defects" over a bank that is 68% spec_only: a relation compiles into a
             legal expression tree and may still have lost its meaning in translation (a norm swallowed, a
             subscript flattened, text dropped). Faithfulness is a property of the record, not of the compile. */
          tex: str(e.provenance && e.provenance.tex),
          part: Number(e.provenance && e.provenance.part) || 0,
          verdict: str(e.verdict), reasons: (e.reasons || []).slice(0, 6) });
      });
      (rec.bank.constraints || []).forEach(function (c) {
        relations.push({ id: rec.node + "/" + str(c.id), node: rec.node, lhs: str(c.lhs), rhs: str(c.rhs),
          op: str(c.op) || "<=", kind: "constraint", source: "atlas", note: str(c.note),
          tex: str(c.provenance && c.provenance.tex),
          part: Number(c.provenance && c.provenance.part) || 0,
          verdict: str(c.verdict), reasons: (c.reasons || []).slice(0, 6) });
      });
    });
    /* ADR-016: when the bank compiled a node's statements, the rows of each problem are published as
       relation records carrying their PROBLEM signature and their read/cause verdict. components()
       refuses records tagged `problem`, so a template's placeholders cannot weld into the physical
       unknowns, while problems() and ProblemLift still see one record per row of the fragment.
       Without the compiler these rows exist only as the LaTeX reader's equation parts and recognition
       falls back to the regexes — one opinion per layer, and the difference stays visible in `source`. */
    found.forEach(function (rec) {
      (rec.bank.problems || []).forEach(function (spec, si) {
        var frag = str(spec.provenance && (spec.provenance.tex_fragment || spec.provenance.tex));
        var key = normTex(frag);
        var obj = spec.objective || {};
        var dropped = Number(spec.integrity && spec.integrity.dropped_atoms) || 0;
        relations.push({
          id: rec.node + "/obj-" + si, node: rec.node, lhs: str(obj.expr), op: "", rhs: "",
          kind: "objective", source: "atlas-problem", note: "", tex: frag, part: 0,
          verdict: "compiled", reasons: [], problem: key, row_kind: "objective", read: 1,
          spec_kind: str(spec.kind), dropped_atoms: dropped
        });
        (spec.constraints || []).forEach(function (c) {
          relations.push({
            id: rec.node + "/prob-" + si + "-" + str(c.id), node: rec.node,
            lhs: str(c.lhs), op: str(c.op), rhs: str(c.rhs),
            kind: "constraint", source: "atlas-problem", note: str(c.why || ""),
            tex: frag, part: 0, verdict: c.read ? "compiled" : "not-read",
            reasons: c.cause ? [String(c.cause)] : [], problem: key,
            row_kind: str(c.row_kind), read: c.read ? 1 : 0, spec_kind: str(spec.kind)
          });
        });
      });
    });
    var datasets = [];
    found.forEach(function (rec) {
      (rec.bank.datasets || []).forEach(function (d) {
        datasets.push({ id: rec.node + "/" + str(d.id), node: rec.node, symbol: str(d.symbol),
          length: (d.series && d.series[0] && d.series[0].data || d.values || []).length, unit: str(d.unit), source: str(d.source) });
      });
    });
    function uniq(l) { var seen = Object.create(null), o = []; l.forEach(function (x) { if (!seen[x]) { seen[x] = 1; o.push(x); } }); return o.sort(cmpText); }

    var conflicts = [];
    Object.keys(symbols).forEach(function (k) {
      var s = symbols[k];
      if (s.value_conflict) conflicts.push({ code: "symbol.value", symbol: k, nodes: s.nodes, values: s.values,
        message: k + " is asserted with different numbers by " + s.nodes.length + " nodes" });
    });
    return {
      schema: "u3ve.atlassystem.merge/1.0",
      symbols: symbols, relations: relations, datasets: datasets, splits: splits, conflicts: conflicts,
      generic: generic,
      counts: { symbols: Object.keys(symbols).length, shared: shared, relations: relations.length,
        datasets: datasets.length, splits: splits.length, conflicts: conflicts.length, generic: generic.length,
        /* Two provenances must not be averaged: a compiled row carries the compiler's read/cause verdict,
           a fallback row is the LaTeX reader's guess about a statement that was never an equation. */
        relations_compiled: relations.filter(function (r) { return r.source === "atlas-problem"; }).length,
        problem_specs: found.reduce(function (a, rec) { return a + ((rec.bank.problems || []).length); }, 0) },
      /* the merge assumption stated out loud, not buried in the code */
      assumption: "symbols sharing a name are the same quantity unless their units disagree"
    };
  }

  /* ---- 2b. problems: statements that are not equations at all ---- */
  /* The atlas carries optimisation problems written on one line:
       min_x  c'x + sum_s p_s Q(x,s)   s.t.  A y = b - G x,  y <= ybar
     A problem is a different ontological object from an equation. Its variables are CHOICES to be made,
     not unknowns to be found; its constraints bound a feasible set, they are not laws of the world; its
     solution is an optimiser run, not a propagation. Fed to the equation graph, the objective
     `min(sum(i, c_i*P_i))` behaves like an equality and welds every symbol it mentions into one component
     — a coupling that exists only in the reader's parser, and a constraint count inflated by a goal.
     So the fragments are recognised here and lifted out of the equation bank. Recognition needs BOTH the
     binder (min/max/sup/inf/argmin) and a constraint keyword; an equation that merely uses min() as a
     function is not a problem and stays where it is. */
  /* The binder arrives in two shapes. In the France corpus it is always TeX (\min_{\Delta P^g}), measured:
     311 of 311 s.t.-items carry a TeX binder and none a bare one. The bare ASCII form (min_x) is what a
     user pastes into the studio, and without it the same decision problem reads as ordinary prose and
     enters the equation graph — which is why the class exists in two spellings, not a general word match:
     a subscript must follow, or "the min of the fleet" would look like a goal. */
  var BIND_RE = /\\(?:min|max|sup|inf|arg\s*(?:min|max))|\b(?:min|max|arg\s*min|arg\s*max)\s*_\s*\{?\s*[A-Za-z]/;
  /* A marker, not a letter pair: the first draft of this test was the loose `s\.?\s*t\.?`, and on the
     France payload it captured 23 more records whose only "s t" came from `\ast_{g}` (the joint-coverage
     definition), quietly reclassifying a physical identity as a decision problem. A marker therefore needs
     its dots, or the whole phrase. */
  var ST_RE = /\bs\.\s*t\.(?![A-Za-z])|\\(?:text|mathrm|mbox|operatorname)\s*\{\s*s\.?\s*t\.?\s*\}|\bsubject\s+to\b|\bsuch\s+that\b/i;
  var BINDER_RE = /\\(?:min|max|sup|inf)(?:\s*_\{([^{}]*)\}|\s*_([A-Za-z0-9]+)|\s*\^\{[^}]*\}\s*_\{([^{}]*)\})?/;

  function classifyProblem(tex) {
    var t = String(tex || "");
    if (!BIND_RE.test(t) || !ST_RE.test(t)) return null;
    var dir = /\\(max|sup)/.test(t) ? "maximise" : "minimise";
    var m = t.match(BINDER_RE), bound = "";
    [m && m[1], m && m[2], m && m[3]].forEach(function (x) {
      if (!bound && x) bound = String(x).replace(/\\[a-zA-Z]+/g, "").replace(/[{}\s^_]/g, "");
    });
    var cls = "LP";
    /* Each test is deliberately narrow, and the order is the taxonomy: an integer/binary membership is
       the hardest structure (it needs branching); a norm squared makes the cost quadratic; an expectation
       or a scenario sum makes it stochastic. A bare superscript is NOT a degree — `P^{imb}` is a label —
       so the quadratic test insists on a norm bar actually raised to a power, which is how a cost appears. */
    if (/\\in\s*\{?\s*\\?\{?\s*0\s*,\s*1|\\mathbb\{Z\\}|\\in\\s*\\\{?0|binary/.test(t)) cls = "MILP";
    else if (/\\Vert[^\\]{1,60}\\Vert\s*\^|\|[^|]{1,60}\|\s*\^\{?\s*2|\\bigl\|[^|]{1,60}\\bigr\s*\^/.test(t)) cls = "QP";
    else if (/\\mathbb\{E\\}|\\E\\\[|\\sum_\{s\\s*\\in|scenario|p_s\b/.test(t)) cls = "stochastic LP";
    if (/x_\{t\+1\}|x_\{k\+1\}|A x_t|B u_t|\\Delta u_t|\\sum_\{t=0\}/.test(t)) cls = cls + " (dynamic)";
    return { direction: dir, decision: bound, class: cls };
  }

  /* One place decides whether a record belongs to a decision problem, and it caches the answer on the
     record. components() must be able to run without problems() having run first — otherwise the equation
     graph silently includes problems depending on call order, and the counts become an artefact of the
     pipeline rather than a property of the atlas. */
  function normTex(t) { return String(t || "").replace(/\s+/g, " ").trim(); }
  function isProblem(r) {
    if (r.problem !== undefined && r.problem !== null) return !!r.problem;
    var info = classifyProblem(r.tex);
    r.problem = info ? normTex(r.tex) : "";
    return !!r.problem;
  }

  function problems(merged) {
    var byForm = Object.create(null), records = 0, nodes = Object.create(null);
    merged.relations.forEach(function (r) {
      if (!isProblem(r)) return;
      var info = classifyProblem(r.tex);
      /* One fragment splits into several relation records (the objective plus each constraint), but the
         FRAGMENT is the problem, so records fold onto its whitespace-normalised text. */
      var key = r.problem;
      var p = byForm[key] || (byForm[key] = {
        signature: key.slice(0, 220), direction: info.direction, decision: info.decision,
        class: info.class, records: 0, copies: 0, nodeSet: Object.create(null),
        objectives: 0, constraints: 0, records_of: [],
        /* ADR-016 evidence: rows the compiler READ, rows it REFUSED and why, and the kind derived from
           the rows instead of from a template name. compiled === 0 marks a statement that was only
           recognised by the regex fallback, so none of its numbers may be read as a solved model. */
        compiled: 0, rows_read: 0, rows_refused: 0, causes: Object.create(null), spec_kind: ""
      });
      if (r.spec_kind && !p.spec_kind) p.spec_kind = r.spec_kind;
      if (r.source === "atlas-problem") {
        p.compiled++;
        if (r.kind !== "objective") {
          if (r.read) p.rows_read++;
          else {
            p.rows_refused++;
            var cz = (r.reasons || [])[0] || "unreadable";
            p.causes[cz] = (p.causes[cz] || 0) + 1;
          }
        }
      }
      /* the records are carried so a consumer can lift one problem without re-filtering the whole bank
         (and so the UI's lift column works on a report that only publishes `top`) */
      p.records_of.push(r);
      p.records++;
      if (!p.nodeSet[r.node]) { p.nodeSet[r.node] = 1; p.copies++; }
      if (r.kind === "constraint") { p.constraints++; r.model_role = "problem constraint"; }
      else { p.objectives++; r.model_role = "problem objective"; }
      records++;
      nodes[r.node] = 1;
    });
    var list = Object.keys(byForm).map(function (k) {
      var p = byForm[k];
      p.node_count = Object.keys(p.nodeSet).length;
      /* The stand does ship LP and box-QP engines (assets/synth/optimize.js), but only for an explicit
         coefficient form. A LaTeX statement carries no coefficients, so "engine" names what WOULD solve
         the class and "needs" names the missing lift. Claiming ready here would be a false promise. */
      p.engine = /MILP/.test(p.class) ? "branch and bound (not shipped)"
        : /QP/.test(p.class) ? "SynthOptimize.qpBox (needs quadratic form)"
        : /stochastic/.test(p.class) ? "scenario enumeration (not shipped)"
        : "SynthOptimize.linprog (needs coefficient matrix)";
      p.needs = "coefficients, domains and a data binding for the decision " + (p.decision || "vector");
      if (p.rows_refused) p.needs += ", and a reading of " + p.rows_refused + " row(s) the compiler refused";
      p.decision = p.decision || "unnamed";
      p.causes = (function (o) {
        var out = Object.create(null);
        Object.keys(o).sort(cmpText).forEach(function (k2) { out[k2] = o[k2]; });
        return out;
      })(p.causes);
      if (p.spec_kind) p.compiled_class = p.spec_kind;
      delete p.nodeSet;
      return p;
    });
    list.sort(function (a, b) { return b.records - a.records || cmpText(a.signature, b.signature); });
    list.forEach(function (p, i) { p.id = "P" + i; });
    return {
      schema: "u3ve.atlassystem.problems/1.0",
      counts: {
        problems: list.length, records: records, nodes: Object.keys(nodes).length,
        equation_records: merged.relations.length - records
      },
      by_class: list.reduce(function (a, p) { a[p.class] = (a[p.class] || 0) + p.records; return a; }, Object.create(null)),
      items: list
    };
  }

  /* ---- 3. components: the real "system of equations" ---- */
  /* Union-find over the bipartite graph: a relation joins every symbol it mentions.
     A component is a system that can be discussed as a system; anything else is a
     list of unrelated facts that happen to live in one file. */
  function components(merged, opts) {
    opts = opts || {};
    var Expr = global.Expr;
    var parent = Object.create(null);
    function find(x) {
      if (!(x in parent)) parent[x] = x;
      var r = x; while (parent[r] !== r) r = parent[r];
      while (parent[x] !== r) { var n = parent[x]; parent[x] = r; x = n; }
      return r;
    }
    function union(a, b) { var ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }
    function varsOf(txt) {
      if (!txt) return [];
      try { return Expr ? Expr.varsOf(Expr.parse(String(txt))) : []; } catch (e) { return []; }
    }
    /* Qualification must happen where the variables are read, not only in the symbol map:
       a relation's names come out of Expr unqualified, so an earlier "scope: node" that only
       renamed keys in merge() left the union-find untouched and reported 9 vs 9 — a number
       that looked like a result and was an artefact. */
    var scopeNode = opts.scope === "node";
    function qname(node, v) { return scopeNode ? node + "::" + v : v; }
    var orphans = 0, unparsable = 0, pure = 0, nonScalar = 0, problems = 0, reasons = Object.create(null);
    function parseOf(txt) {
      if (!txt) return { vars: [], error: "" };
      try { return { vars: Expr ? Expr.varsOf(Expr.parse(String(txt))) : [], error: "" }; }
      catch (e) { return { vars: [], error: str(e && e.message || e).slice(0, 48) }; }
    }
    merged.relations.forEach(function (r) {
      /* Three outcomes, kept apart because each implies different work:
         — a relation the scalar engine accepts: an equation or a feasibility check;
         — a relation written in matrix/vector notation ("[[Delta_P; Delta_Q]]", bmatrix, cases):
           the atlas means a linear map or a piecewise law, which the scalar engine cannot carry.
           This is a missing layer, not a broken conversion, and calling it a parse defect would
           send the reader to fix the parser instead of adding matrices;
         — a relation that fails for any other reason: a real conversion defect.
         An unparsable relation is never dropped silently — it stays in the bank and in the ledger. */
      /* A decision problem is not an equation: its symbols are choices and its rows bound a feasible set.
         Feeding `min(sum(i, c_i*P_i))` to the equation graph welds every symbol it mentions into one
         component, so the atlas would appear coupled and near-closed purely because a template was
         restated. Such records are lifted out by problems() and reported there instead. */
      if (isProblem(r)) { problems++; return; }
      var pl = parseOf(r.lhs), pr = parseOf(r.rhs);
      var err = pl.error || pr.error || "";
      r.error_side = pl.error ? "lhs" : (pr.error ? "rhs" : "");
      var text = String(r.lhs == null ? "" : r.lhs) + " " + String(r.rhs == null ? "" : r.rhs);
      var isMatrix = /\[|\brac\w*\(|bmatrix|pmatrix|vmatrix|Vmatrix|matrix|cases|aligned|array/.test(text);
      r.parse_error = err;
      r.non_scalar = (err && isMatrix) ? 1 : 0;
      var vs = pl.vars.concat(pr.vars).filter(function (v, i, a) { return a.indexOf(v) === i; });
      r.vars = vs;
      var jq = vs.map(function (v) { return qname(r.node, v); });
      r.qvars = jq;
      if (err && r.non_scalar) { nonScalar++; return; }
      if (err) { unparsable++; var k = err; reasons[k] = (reasons[k] || 0) + 1; return; }
      if (!vs.length) { pure++; return; }
      jq.forEach(function (v) { find(v); });
      for (var i = 1; i < jq.length; i++) union(jq[0], jq[i]);
      union(jq[0], "rel:" + r.id);
    });
    var groups = Object.create(null);
    Object.keys(parent).forEach(function (k) {
      if (k.indexOf("rel:") === 0) return;
      var root = find(k);
      (groups[root] || (groups[root] = [])).push(k);
    });
    /* per component: relations whose first var lands in it */
    var list = Object.keys(groups).map(function (root) {
      var syms = groups[root].sort(cmpText);
      var member = Object.create(null); syms.forEach(function (s) { member[s] = 1; });
      /* Only records that the graph actually accepted may be counted as a block's constraints.
         An unparsable, non-scalar or decision-problem record returns before the union step, yet its
         first symbol can still live in a block built by other records — so without this filter the same
         record is reported twice: once as excluded (with its own reason) and once inside the block, which
         breaks the invariant distinct + restatements == joined and inflates a block's constraint count
         with the very statements the layer says it cannot carry. */
      var rels = merged.relations.filter(function (r) {
        return r.qvars && r.qvars.length && member[r.qvars[0]] &&
          !r.parse_error && !r.non_scalar && !r.problem;
      });
      var relChecks = merged.relations.filter(function (r) { return !r.parse_error && r.vars && !r.vars.length; });
      var nodes = Object.create(null);
      rels.forEach(function (r) { nodes[r.node] = 1; });
      /* An expression may mention a name the banks never declared as a symbol (a subscripted
         neighbour in V_j, an angle, a constant). It is still an unknown of the component, so it
         enters as one — silently dropping it would make the component look closed when it is not. */
      var known = Object.create(null);
      function baseOf(q) { var i = String(q).indexOf("::"); return i < 0 ? q : String(q).slice(i + 2); }
      syms.forEach(function (s) {
        var m = merged.symbols[s] || merged.symbols[baseOf(s)];
        if (m && m.declared && m.declared.length && m.values.length) known[s] = m.values[0].value;
      });
      /* Structure must be measured on distinct statements: 231 copies of y_t = a + b*t are one
         equation with one unknown-pair, so they cannot make the block overdetermined. */
      var uniq = distinct(rels);
      var bank = { schema: "u3ve.bank/1.0", id: "component-" + syms[0], symbols: Object.create(null),
        equations: uniq.filter(function (u) { return u.rel.kind !== "constraint"; }).map(function (u) { return u.rel; }),
        constraints: uniq.filter(function (u) { return u.rel.kind === "constraint"; }).map(function (u) { return u.rel; }),
        datasets: [] };
      syms.forEach(function (s) {
        /* components() is a public entry point and may receive a merged bank that was not produced by
           merge() (a hand-built fixture, a bank from another stage), so no field is assumed present. */
        var m = merged.symbols[s] || merged.symbols[baseOf(s)] || {};
        bank.symbols[s] = { symbol: s, role: ((m.roles || [])[0]) || "variable",
          unit: (m.units && m.units[0]) || "",
          nodes: (m.nodes || []).length, undeclared: !merged.symbols[s] };
      });
      var struct = safe(function () { return U.ModelGraph.analyzeBank(bank, { values: known }); });
      /* Faithfulness of the block. "distinct" says how many different laws the block holds; it does not
         say whether those laws survived translation. The bank marks a record "spec_only" when it compiles
         into a legal expression tree but the converter had to drop or guess something (a norm, a subscript,
         a text run, an unknown command). Such a record is a sketch of an equation, not an equation, so a
         block that reads "determined" while every one of its statements is spec_only is a house of cards.
         trust = faithful / distinct is the fraction of the block's structure a reader may act on. */
      var faithful = 0, speculative = 0;
      uniq.forEach(function (u) { if (u.rel.verdict === "embedded") faithful++; else speculative++; });
      return {
        id: "C" + syms[0], symbols: syms, relations: rels.map(function (r) { return r.id; }),
        relation_count: rels.length, checked_relations: relChecks.length, symbol_count: syms.length,
        distinct_relations: uniq.length,
        faithful_relations: faithful, speculative_relations: speculative,
        trust: uniq.length ? +(faithful / uniq.length).toFixed(3) : 0,
        /* copies beyond the first: how often the atlas restates the same law inside this block */
        restatements: rels.length - uniq.length,
        top_restatement: uniq.map(function (u) { return { copies: u.copies, lhs: u.rel.lhs, op: u.rel.op, rhs: u.rel.rhs }; })
          .sort(function (a, b) { return b.copies - a.copies || cmpText(String(a.lhs), String(b.lhs)); }).slice(0, 3),
        nodes: Object.keys(nodes).sort(cmpText),
        shared: syms.filter(function (s) {
          var m = merged.symbols[s] || merged.symbols[String(s).split("::").pop()];
          return m && m.nodes && m.nodes.length > 1;
        }),
        undeclared: syms.filter(function (s) {
          return !merged.symbols[s] && !merged.symbols[String(s).split("::").pop()];
        }),
        verdict: struct && struct.gap ? struct.gap.verdict : "unknown",
        /* A closed block is only a solution if its statements are real equations. When every distinct
           statement in a "determined" block is a sketch, the count of unknowns and equations balances and
           the verdict is arithmetically correct and substantively empty — so the block is reported as
           closed-on-sketches rather than silently promoted to a model. */
        firm: !(struct && struct.gap && struct.gap.verdict === "determined") || faithful > 0,
        structure: struct && struct.gap ? struct.gap.summary : (struct && struct.error) || "",
        free: struct && struct.gap ? (struct.gap.freeVariables || []).map(function (x) { return x.symbol; }) : []
      };
    });
    /* smallest index first so ids are stable and the big picture is up front */
    list.sort(function (a, b) { return (b.relation_count + b.symbol_count) - (a.relation_count + a.symbol_count) || cmpText(a.id, b.id); });
    list.forEach(function (c, i) { c.rank = i + 1; c.id = "C" + i + "-" + (c.symbols[0] || "x"); });
    var byVerdict = Object.create(null);
    list.forEach(function (c) { byVerdict[c.verdict] = (byVerdict[c.verdict] || 0) + 1; });
    var distinctTotal = 0, restatedTotal = 0, joinedTotal = 0, faithfulTotal = 0, speculativeTotal = 0;
    list.forEach(function (c) {
      distinctTotal += c.distinct_relations; restatedTotal += c.restatements; joinedTotal += c.relation_count;
      faithfulTotal += c.faithful_relations; speculativeTotal += c.speculative_relations;
    });
    return {
      schema: "u3ve.atlassystem.components/1.0", components: list,
      counts: {
        components: list.length, relations: merged.relations.length, symbols: Object.keys(merged.symbols).length,
        /* three different kinds of "not part of a system", kept apart on purpose */
        relations_unparsable: unparsable, relations_pure_checks: pure, relations_unjoined: orphans,
        relations_non_scalar: nonScalar, relations_problems: problems,
        relations_distinct: distinctTotal, relations_restatements: restatedTotal,
        relations_faithful: faithfulTotal, relations_speculative: speculativeTotal,
        /* distinct + restatements == joined: relations outside a component are counted by their own
           reason (unparsable / non-scalar / pure check / unjoined), never silently in both buckets */
        relations_joined: joinedTotal,
        parse_reasons: reasons, by_verdict: byVerdict,
        determined: byVerdict.determined || 0,
        determined_firm: list.filter(function (c) { return c.verdict === "determined" && c.firm; }).length, underdetermined: (byVerdict.underdetermined || 0) + (byVerdict.underspecified || 0)
      },
      /* THE headline of the whole layer: the atlas is one bank, not one system. */
      unparsable: unparsable, pure_checks: pure, non_scalar: nonScalar, parse_reasons: reasons,
      problems: problems,
      distinct: distinctTotal, restatements: restatedTotal, joined: joinedTotal,
      faithful: faithfulTotal, speculative: speculativeTotal,
      firm_determined: list.filter(function (c) { return c.verdict === "determined" && c.firm; }).length,
      headline: list.length + " component(s) from " + merged.relations.length + " relation(s); " +
        (byVerdict.determined || 0) + " closed" +
        ((byVerdict.determined || 0) > list.filter(function (c) { return c.verdict === "determined" && c.firm; }).length
          ? " (of which " + (byVerdict.determined - list.filter(function (c) { return c.verdict === "determined" && c.firm; }).length) + " closed only on sketches)" : "") + ", " +
        ((byVerdict.underdetermined || 0) + (byVerdict.underspecified || 0)) + " open" +
        (unparsable ? "; " + unparsable + " could not be parsed" : "") +
        (nonScalar ? "; " + nonScalar + " need a matrix layer" : "") +
        (problems ? "; " + problems + " are decision problems, kept out of the equation graph" : "")
    };
  }

  /* ---- 4. solve: propagate each component that can be solved ---- */
  function solve(comp, merged, opts) {
    opts = opts || {};
    var out = [], solved = 0, tested = 0, contradictory = 0, infeasible = 0;
    comp.components.forEach(function (c) {
      var bank = { schema: "u3ve.bank/1.0", id: c.id, symbols: Object.create(null),
        equations: [], constraints: [], datasets: [] };
      var wanted = Object.create(null);
      c.relations.forEach(function (rid) { wanted[rid] = 1; });
      var picked = [];
      merged.relations.forEach(function (r) { if (wanted[r.id]) picked.push(r); });
      /* same rule as the structure pass: a solver fed 216 copies of one assignment reports the
         same numeric disagreement 216 times, which reads like a crisis and is a duplication. */
      distinct(picked).forEach(function (u) {
        var t = u.rel.kind === "constraint" ? bank.constraints : bank.equations;
        t.push({ id: u.rel.id, lhs: u.rel.lhs, rhs: u.rel.rhs, op: u.rel.op, kind: u.rel.kind,
          source: "atlas", copies: u.copies });
      });
      var base = function (q) { var i = String(q).indexOf("::"); return i < 0 ? q : String(q).slice(i + 2); };
      c.symbols.forEach(function (s) {
        var m = merged.symbols[s] || merged.symbols[base(s)];
        if (!m) { bank.symbols[s] = { symbol: s, role: "variable", unit: "" }; return; }
        var v = m.values && m.values.length ? m.values[0].value : null;
        bank.symbols[s] = { symbol: s, role: m.roles[0] || "variable", unit: m.units[0] || "",
          value: fin(v) ? Number(v) : null, given: m.declared.length > 0 && fin(v),
          source: m.declared.length ? "measurement" : "" };
      });
      var sol = safe(function () { return U.Propagation ? U.Propagation.run(bank) : null; });
      if (!sol || sol.error) { out.push({ id: c.id, verdict: "error", detail: (sol && sol.error) || "no solver" }); return; }
      var verdict = str(sol.verdict);
      if (sol.ok && /^resolved/.test(verdict)) solved++;
      if ((sol.conflicts || []).length) contradictory++;
      if ((sol.infeasible || []).length) infeasible++;
      if ((sol.residuals || []).length || (sol.bounds || []).length) tested++;
      out.push({
        id: c.id, rank: c.rank, verdict: verdict, values: Object.keys(sol.values || {}).length,
        /* A value propagated out of a sketch is still a sketch: say which blocks produced numbers and
           whether any of their statements actually survived translation. */
        faithful_relations: c.faithful_relations || 0, distinct_relations: c.distinct_relations || 0,
        trust: c.trust || 0, on_sketches: !!(Object.keys(sol.values || {}).length && !(c.faithful_relations > 0)),
        conflicts: (sol.conflicts || []).length, infeasible: (sol.infeasible || []).length,
        tested: (sol.residuals || []).length, bounds_checked: (sol.bounds || []).length,
        open: (sol.open || []).length, headline: str(sol.headline).slice(0, 160)
      });
    });
    return {
      schema: "u3ve.atlassystem.solve/1.0", results: out,
      counts: { attempted: out.length, resolved: solved, tested: tested, contradictory: contradictory, infeasible: infeasible },
      summary: solved + "/" + out.length + " component(s) yield values; " + contradictory + " contradict their own numbers"
    };
  }

  /* ---- 5. one call, one report ---- */
  function analyze(payload, opts) {
    opts = opts || {};
    var found = collect(payload, opts);
    if (!found.nodes_with_relations) {
      return { schema: "u3ve.atlassystem/1.0", ok: false, error: "no node carries a relation",
        collect: found, version: VERSION };
    }
    var merged = merge(found.per_node, opts);
    /* Order matters: problems() tags the records it recognises, and components() refuses to put a
       decision problem into the equation graph. Swapping them would silently weld each problem's
       placeholders (x, A, c) into the atlas's physical unknowns. */
    var probs = problems(merged);
    var dat = data(payload, merged, probs, opts);
    var comp = components(merged, opts);
    /* sensitivity: what happens if we refuse to unite names across nodes at all */
    var sensitivity = null;
    if (opts.scope !== "node") {
      var m2 = safe(function () { return merge(found.per_node, { scope: "node", relTol: opts.relTol }); });
      if (m2 && !m2.error) {
        var c2 = safe(function () { return components(m2, { scope: "node", top: opts.top }); });
        if (c2 && !c2.error) sensitivity = {
          scope_node_components: c2.counts.components, scope_name_components: comp.counts.components,
          coupling_created: comp.counts.components - c2.counts.components,
          note: "negative means name-merging JOINED previously separate node banks; that joining is an assumption"
        };
      }
    }
    var solved = solve(comp, merged, opts);
    var openShared = Object.keys(merged.symbols).filter(function (k) {
      return merged.symbols[k].nodes.length > 1 && !merged.symbols[k].declared.length;
    }).length;
    return {
      schema: "u3ve.atlassystem/1.0",
      ok: comp.counts.components >= 1 && merged.counts.conflicts === 0,
      collect: { nodes_total: found.nodes_total, nodes_with_relations: found.nodes_with_relations, nodes_skipped: found.nodes_skipped },
      merge: { counts: merged.counts, conflicts: merged.conflicts.slice(0, 25), splits: merged.splits.slice(0, 25),
        generic: merged.generic.slice(0, 25), assumption: merged.assumption, scope: opts.scope || "name" },
      sensitivity: sensitivity,
      problems: { counts: probs.counts, by_class: probs.by_class, top: probs.items.slice(0, opts.top || 12) },
      components: { counts: comp.counts, headline: comp.headline, top: comp.components.slice(0, opts.top || 12) },
      failures: failures(merged, comp, opts),
      quality: { unparsable: comp.unparsable, pure_checks: comp.pure_checks, non_scalar: comp.non_scalar,
        parse_reasons: comp.parse_reasons,
        /* "not carried by the scalar engine" — conversion defects plus notation the engine has no
           layer for. Reported apart because they need different work, but summed so the reader cannot
           read a clean defect count as a clean coverage figure. */
        share: merged.relations.length ? +(comp.unparsable / merged.relations.length).toFixed(3) : 0,
        coverage_share: merged.relations.length
          ? +((comp.unparsable + (comp.non_scalar || 0)) / merged.relations.length).toFixed(3) : 0,
        /* The honest denominator. A statement counted as "distinct" is still only a sketch if the
           converter dropped a norm, a subscript or a text run to make it compile — the bank says so in
           its own verdict, which earlier drafts of this layer threw away and then reported 0 defects. */
        faithful: comp.faithful, speculative: comp.speculative,
        firm_determined: comp.firm_determined,
        /* closed blocks whose every statement is a sketch: the honest count of models the atlas has,
           as opposed to the count of blocks whose equation/unknown arithmetic balances. */
        faith_share: comp.distinct ? +(comp.faithful / comp.distinct).toFixed(3) : 0 },
      solution: { counts: solved.counts, summary: solved.summary, top: solved.results.slice(0, opts.top || 12) },
      data: dat,
      gaps: {
        shared_names_unmeasured: openShared,
        typed_links: typedLinks(payload),
        note: "atlas links are parent→child taxonomy edges only; no node-to-node physical relation exists " +
          "in the payload, so cross-node coupling cannot be inferred from them"
      },
      explain: explain(found, merged, comp, solved, sensitivity, probs, dat),
      version: VERSION
    };
  }

  function explain(found, merged, comp, solved, sensitivity, probs, dat) {
    probs = probs || { counts: {}, items: [] };
    var L = [];
    L.push("bank: " + found.nodes_with_relations + "/" + found.nodes_total + " nodes carry a relation; " +
      merged.counts.relations + " relation(s), " + merged.counts.symbols + " symbol(s), " +
      merged.counts.shared + " name(s) shared across nodes");
    L.push("bank size: of " + merged.relations.length + " relation record(s), " + comp.joined +
      " join a component and hold only " + comp.distinct + " distinct statement(s) + " + comp.restatements +
      " restatement(s) — the system is the distinct set, the bank is its echo");
    if (probs.counts.problems) L.push("decisions: " + probs.counts.problems + " distinct optimisation problem(s) " +
      "declared " + probs.counts.records + " time(s) by " + probs.counts.nodes + " node(s) — these are not equations; " +
      "their unknowns are choices, their rows bound a feasible set, and an equation solver cannot answer them");
    L.push("system: " + comp.headline);
    if (sensitivity) L.push("sensitivity: without cross-node name merging there would be " +
      sensitivity.scope_node_components + " components instead of " + sensitivity.scope_name_components +
      " — the coupling is created by the naming hypothesis, not declared by the atlas");
    if (merged.counts.generic) L.push("naming risk: " + merged.counts.generic + " shared name(s) are one- or two-letter placeholders (A, B, k…) that cannot be assumed to be the same quantity");
    L.push("merge assumption: " + merged.assumption +
      (merged.counts.splits ? " — " + merged.counts.splits + " name(s) refused to merge on units" : ""));
    if (merged.counts.conflicts) L.push("contradiction: " + merged.counts.conflicts + " symbol(s) asserted with different values by different nodes");
    L.push("solution: " + solved.summary);
    if (comp.non_scalar) L.push("notation: " + comp.non_scalar + " relation(s) are matrix/vector or piecewise — a layer the scalar engine does not carry, not a conversion defect");
    /* Say this even when unparsable is 0: "0 defects" is true of the compiler and false of the model. */
    L.push("faithfulness: of " + comp.distinct + " distinct statement(s), " + comp.faithful + " reached the engine " +
      "unchanged and " + comp.speculative + " are sketches — they compile, but the translation dropped or guessed " +
      "something (a norm, a subscript, a text run), so a closed block built only from sketches is not yet a model");
    if (comp.unparsable) L.push("quality: " + comp.unparsable + " relation(s) the engine cannot parse (" +
      Math.round(100 * comp.unparsable / Math.max(1, merged.relations.length)) + "%) — the bank is bigger than the system it can build");
    L.push("ontology: one bank ≠ one system. Coupling needs typed relations, which the atlas does not declare.");
    /* The gap between "stated" and "computable" is where a decision model dies, so the report ends with
       the number that measures it rather than with the structure that produced it. */
    if (dat && dat.counts.problem_parameters) L.push("data: " + dat.counts.problem_parameters + " parameter(s) named by " +
      dat.counts.problems_total + " decision problem(s), " + dat.counts.parameters_with_value + " with a value, " +
      dat.counts.parameters_reachable + " reachable from " + dat.counts.series_in_payload + " series row(s) in the payload → " +
      dat.verdict + (dat.counts.datasets_declared ? " (" + dat.counts.datasets_present_in_payload + "/" +
      dat.counts.datasets_declared + " declared datasets shipped)" : ""));
    return L.join("\n");
  }

  /* Links the atlas does declare: only {"s","t"} exists today, so this counts a relation type
     the moment the corpus grows one and the "one bank ≠ one system" claim becomes testable. */
  /* ------------------------------------------------------------ stage: data
     A model becomes a digital twin only when every parameter it names has a number behind it. The atlas
     declares where numbers live (node `ds` = dataset ids, `payload.series` = the rows), and a decision
     problem states the parameter NAMES it needs (c_g, F_bar, Phi, Delta_P_imb_t) and nothing else. This
     stage measures the distance between the two and is deliberately unforgiving: a parameter counts as
     covered only if this payload can actually produce a value for it, because a formula without numbers
     is a sketch of a model, not a model.

     Measured on the France production payload: 1010 nodes carry math, 11 declare datasets, 9 distinct
     dataset ids are referenced, `payload.series` is empty and 0 of 398 merged symbols carry a value — so
     every coefficient of every one of the 8 decision problems is a hole. That is the honest answer to
     "is the atlas a decision model yet": the structure is there, the numbers are not wired. */
  function data(payload, merged, probs, opts) {
    opts = opts || {};
    var nodes = (payload && payload.nodes) || [];
    var declared = Object.create(null), nodesWithMath = 0, nodesDeclaringDs = 0;
    nodes.forEach(function (nd) {
      if (!nd) return;
      if (nd.math && (nd.math.items || []).length) nodesWithMath++;
      var ds = nd.ds || nd.datasets || [];
      if (typeof ds === "string") ds = [ds];
      if ((ds || []).length) {
        nodesDeclaringDs++;
        ds.forEach(function (d) { if (d) declared[str(d)] = (declared[str(d)] || 0) + 1; });
      }
    });
    var seriesList = listSeries(payload);
    var seriesIds = Object.create(null);
    seriesList.forEach(function (s) { seriesIds[str(s && s.id)] = 1; });
    var declaredIds = Object.keys(declared).sort(cmpText);

    /* symbols the decision layer needs, taken from the statements of each problem, not guessed */
    var byForm = Object.create(null);
    (probs && probs.items || []).forEach(function (p) { byForm[p.signature] = p; });
    var need = Object.create(null);
    merged.relations.forEach(function (r) {
      if (!r || !r.problem || !byForm[r.problem]) return;
      [r.lhs, r.rhs].forEach(function (src) {
        if (!src) return;
        var can = safe(function () { return U.Symbolic.canonical(String(src)); });
        ((can && can.symbols) || []).forEach(function (name) {
          if (!name) return;
          var e = need[name] || (need[name] = { name: name, problems: Object.create(null), records: 0 });
          e.problems[r.problem] = 1; e.records++;
        });
      });
    });
    var names = Object.keys(need).sort(cmpText);
    var S = merged.symbols || {};
    var withValue = names.filter(function (k) { return (S[k] && (S[k].values || []).length) > 0; });
    var withUnit = names.filter(function (k) { return S[k] && (S[k].units || []).length > 0; });
    /* A series can only fill a parameter if the payload ships it AND the name reaches it. With no rows
       in the payload the reachable set is empty by construction — counted, not assumed.

       Measured on France 2026-12-14: the atlas ships 21 series rows carrying 446 values, yet the honest
       binding count is ZERO. The previous prefix heuristic reported 2–4 parameters "reachable" because a
       name like `A_s` normalises to "as", which is a substring of some dataset title token. That is a
       guess dressed as a measurement, and it inflated the verdict from open-loop to partial on a corpus
       where no author ever declared which series answers which parameter. So two counts are kept apart:
         parameters_reachable  — exact: the parameter is a dataset id, a field name, or a series label
         parameters_suggestive — a token overlap exists, i.e. a human should CHECK a candidate
       The verdict follows the exact count. A suggestion is evidence for a reviewer, not a coefficient. */
    function normName(w) { return String(w == null ? "" : w).toLowerCase().replace(/[^a-zа-я0-9]+/g, ""); }
    var exactKeys = Object.create(null);
    seriesList.forEach(function (s) {
      if (s && s.id) exactKeys[normName(s.id)] = 1;
      ((s && s.series_labels) || []).forEach(function (l) {
        var t = normName(l); if (t) exactKeys[t] = 1;
      });
    });
    var fieldKeys = Object.create(null);
    seriesList.forEach(function (s) {
      ((s && s.fields) || []).forEach(function (f) {
        var t = normName(f && (f.name || f)); if (t) fieldKeys[t] = 1;
      });
    });
    var seriesTokens = Object.create(null);
    seriesList.forEach(function (s) {
      [s && s.id, s && s.title, s && s.unit].concat((s && s.series_labels) || []).forEach(function (w) {
        String(w == null ? "" : w).toLowerCase().split(/[^a-zа-я0-9]+/).forEach(function (t) { if (t.length > 3) seriesTokens[t] = 1; });
      });
    });
    function exact(k) {
      if (withValue.indexOf(k) >= 0) return true;
      if (seriesIds[k]) return true;
      var t = normName(k);
      return !!t && (exactKeys[t] === 1 || fieldKeys[t] === 1);
    }
    function suggestive(k) {
      var t = normName(k);
      if (!t) return false;
      return Object.keys(seriesTokens).some(function (s) { return s.length > 3 && (t.indexOf(s.slice(0, 5)) === 0 || s.indexOf(t) === 0); });
    }
    /* Run the v14 evidence engine once for the WHOLE parameter set, before the reachable count is taken.
       Two reasons it must be plan() and not N independent decide() calls: bindings.js was written because
       asked one symbol at a time, p_t, q_t, u_t and x_t all pick the single row a node declared, and the
       atlas ends up evaluating consumption, price and outage on one identical series. plan() lets a dataset
       answer one indexed family. Second reason: a confirmation the user made (the ledger) must move a
       parameter from candidate to bound on the next run — otherwise the panel invites a judgement that
       changes nothing, and the loop never closes. */
    var bindings = [];
    var bindingConflicts = [];
    var committed = Object.create(null);
    if (U.Bindings && U.Bindings.catalog && U.Bindings.plan) {
      /* Two sources of declared evidence, merged, and the ORDER is the semantics:
           payload.bindings is authored in the data source (France shipping quantities.json: "C_i is the
           consumption row"), so it is a fact about the corpus and travels with it into every consumer —
           the API server, the site build, another stand. opts.bindings is the local reader's judgement,
           recorded by the panel. A corpus fact must not be silently overruled by one viewer's click, and
           a viewer must be able to see that they are looking at an override, so conflicts are counted. */
      var declaredLedger = {}, localLedger = opts.bindings || {};
      (payload.bindings || []).forEach(function (b) {
        if (b && b.symbol && b.dataset) declaredLedger[str(b.symbol)] = str(b.dataset);
      });
      Object.keys(localLedger).forEach(function (k) {
        if (declaredLedger[k] && declaredLedger[k] !== str(localLedger[k])) {
          bindingConflicts.push(k + " \u2192 " + localLedger[k] + " (declared: " + declaredLedger[k] + ")");
          return;
        }
        declaredLedger[k] = str(localLedger[k]);
      });
      var cat = safe(function () {
        return U.Bindings.applyLedger
          ? U.Bindings.applyLedger(U.Bindings.catalog(seriesList), declaredLedger)
          : U.Bindings.catalog(seriesList);
      }) || [];
      var scoped = Object.create(null);
      (payload.nodes || []).forEach(function (nd) {
        var ds = nd && (nd.ds || nd.datasets || []);
        if (typeof ds === "string") ds = [ds];
        (ds || []).forEach(function (d) { if (d) scoped[str(d)] = 1; });
      });
      var planOut = safe(function () {
        /* allowScope stays false: node ds says a dataset is RELEVANT to a node, not that it measures a
           quantity. With no ledger entry nothing commits, which is the honest state of this atlas. */
        var units = Object.create(null), kinds = Object.create(null);
        names.forEach(function (k) {
          var row = S[k] || {};
          units[k] = (row.units && row.units[0]) || row.unit || "";
          kinds[k] = row.kind || "";
        });
        return U.Bindings.plan(names, cat, { series: Object.keys(scoped), allowScope: false, units: units, kinds: kinds });
      });
      ((planOut && planOut.bound) || []).forEach(function (b) { committed[b.symbol] = b.dataset; });
      bindings = (planOut && planOut.unresolved || []).slice(0, 24);
    }
    var reachable = names.filter(function (k) { return exact(k) || committed[k]; });
    var covered = reachable.length;
    /* suggestions are reported so a reviewer has a starting point, but they never move the verdict */
    var suggested = names.filter(function (k) { return !exact(k) && suggestive(k); });
    return {
      schema: "u3ve.atlassystem.data/1.0",
      counts: {
        nodes_with_math: nodesWithMath, nodes_declaring_datasets: nodesDeclaringDs,
        datasets_declared: declaredIds.length, datasets_present_in_payload:
          declaredIds.filter(function (d) { return seriesIds[d]; }).length,
        series_in_payload: seriesList.length,
        problem_parameters: names.length, parameters_with_value: withValue.length,
        parameters_with_unit: withUnit.length, parameters_reachable: covered,
        /* counted apart on purpose: reachable means a name resolves exactly to a shipped dataset id,
           field name or series label; suggestive means a token merely resembles one. The second number
           exists so a reviewer can find candidates, and it must never be read as a bound coefficient. */
        parameters_suggestive: suggested.length,
        problems_total: (probs && probs.items || []).length
      },
      /* open-loop: the atlas can state what to decide but not what the numbers are;
         partial: some coefficients resolve; twin: every parameter of every problem resolves */
      verdict: !names.length ? "n/a" : covered === 0 ? "open-loop"
        : covered >= names.length ? "twin" : "partial",
      binding_share: names.length ? +(covered / names.length).toFixed(3) : 0,
      declared_missing: declaredIds.filter(function (d) { return !seriesIds[d]; }).slice(0, 12),
      parameters_sample: names.slice(0, 20),
      suggestions: suggested.slice(0, 12),
      /* one row per parameter the problems name: bound (committed evidence) or candidate (to confirm) */
      /* committed = evidence good enough to compute with; open = a ranked question for a reviewer */
      committed: Object.keys(committed).sort(cmpText).map(function (k) {
        return { symbol: k, dataset: committed[k] };
      }),
      bindings: (bindings || []).filter(function (b) { return (b.candidates || []).length; }).slice(0, 24),
      declared_bindings: (payload.bindings || []).length,
      binding_conflicts: bindingConflicts.slice(0, 6),
      note: !seriesList.length
        ? "payload ships no series rows: every coefficient named by a decision problem is unresolved, " +
          "so the atlas states problems it cannot yet evaluate"
        : covered === 0 && suggested.length
          ? "no parameter is bound: the payload ships " + seriesList.length + " series row(s) but the atlas " +
            "declares no mapping from a problem's parameter to a dataset field; " + suggested.length +
            " name(s) merely resemble a series token, which is a candidate to review, not a coefficient"
          : covered < names.length
            ? (names.length - covered) + " parameter(s) named by a problem have neither a value nor a matching series"
            : "every parameter named by a decision problem resolves to a value or a series"
    };
  }

  function listSeries(payload) {
    var s = payload && payload.series;
    if (!s) return [];
    if (Array.isArray(s)) return s;
    return Object.keys(s).map(function (k) {
      var v = s[k];
      return v && typeof v === "object" && (v.id || v.values || v.points) ? (v.id ? v : { id: k, series: v }) : { id: String(k) };
    });
  }

  function typedLinks(payload) {
    var links = (payload && payload.links) || [], typed = 0;
    links.forEach(function (l) {
      if (!l) return;
      var ks = Object.keys(l).filter(function (k) { return k !== "s" && k !== "t"; });
      if (ks.some(function (k) { return /rel|type|kind|role|edge|link|weight|flow/i.test(k); })) typed++;
    });
    return typed;
  }

  /* Two relations are the same statement when operator and both sides agree after whitespace
     normalisation. The atlas repeats the same physical law across sibling nodes (measured on the
     full France payload: 8312 relation records collapse to 193 distinct statements, 97.7%), and a
     system counts statements, not copies. Treating copies as constraints manufactures an
     "overdetermined" verdict out of a duplicated formula, which is the opposite of what the layer
     exists to detect. The multiplicity is still kept: repeated by N nodes = N corroborations. */
  function relKey(r) {
    var norm = function (t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); };
    return (r.op || "=") + "|" + norm(r.lhs) + "|" + norm(r.rhs);
  }
  function distinct(relations) {
    var seen = Object.create(null), out = [];
    relations.forEach(function (r) {
      var k = relKey(r);
      if (seen[k] === undefined) { seen[k] = out.length; out.push({ rel: r, copies: 1, key: k }); }
      else out[seen[k]].copies++;
    });
    return out;
  }

  /* Repair ledger: an unparsable relation is a work order, and it is only actionable if it
     names the node, the fragment title and the text that failed. Ranked by failure class so the
     cheapest systemic fix is visible before the individual ones. */
  function failures(merged, comp, opts) {
    var limit = opts.maxFailures || 40;
    var out = [], byReason = Object.create(null);
    merged.relations.forEach(function (r) {
      if (!r.parse_error || r.non_scalar) return;
      var cls = String(r.parse_error).replace(/ at \d+/, "").slice(0, 48);
      byReason[cls] = (byReason[cls] || 0) + 1;
      if (out.length < limit) out.push({ node: r.node, relation: r.id, side: r.error_side || "",
        reason: cls, text: cut(r.error_side === "lhs" ? r.lhs : r.rhs || r.lhs, 140) });
    });
    out.sort(function (a, b) { return cmpText(a.node, b.node) || cmpText(a.relation, b.relation); });
    return { list: out, classes: Object.keys(byReason).sort(function (a, b) {
        return byReason[b] - byReason[a] || cmpText(a, b); }).map(function (k) {
        return { reason: k, count: byReason[k] }; }) };
  }
  function cut(t, n) { t = String(t == null ? "" : t).replace(/\s+/g, " "); return t.length > n ? t.slice(0, n) + "…" : t; }

  var VERSION = "u3ve.atlassystem/1.0";
  U.AtlasSystem = { analyze: analyze, collect: collect, merge: merge, problems: problems,
    components: components, solve: solve, classifyProblem: classifyProblem,
    failures: failures, typedLinks: typedLinks, distinct: distinct, relKey: relKey, version: VERSION };
})(typeof window !== "undefined" ? window : globalThis);

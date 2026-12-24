/* v30 aggregation: child projects become typed parts of a parent model.

   The atlas and the Nexus core are read-only. This module performs the only
   transformation the workbench needs: materialize a child at a pin, namespace
   every structural id and every AST variable, project the child interface, and
   merge the result into one Nexus IR. No equation is invented here; a child
   that cannot be pinned or whose time grid differs is a refusal. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var MAX_CHILDREN = 8;
  var MAX_DEPTH = 2;

  function arr(v) { return Array.isArray(v) ? v : []; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function safe(s) { return String(s == null ? "" : s).replace(/[^A-Za-z0-9_]/g, "_").replace(/^([0-9])/, "c_$1"); }
  function aliasOk(a) { return /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(String(a || "")); }
  function diag(code, construct, why, unlock, severity) {
    return { code: code, construct: construct || "", why: why || "", unlock: unlock || "", severity: severity || "error" };
  }
  function stateHash(project, branch, commit) {
    var mat = U.Journal.materialize(project, branch, commit);
    return U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins });
  }

  /* An AST rename, not a string replace: `max` stays a function, `t` stays the
     shared time axis, and a quoted dataset name is untouched. */
  function renameExpression(text, alias, opts) {
    opts = opts || {};
    var globals = { t: 1, dt: 1 };
    (opts.globals || []).forEach(function (g) { globals[g] = 1; });
    var fn = function (name, kind) {
      if (kind === "call" || globals[name]) return name;
      return alias + "__" + safe(name);
    };
    if (U.Ast) return U.Ast.rewrite(text, fn);
    return { ok: false, text: String(text), error: "Ast module is not loaded" };
  }

  function prefixDataset(value, alias, ids) {
    if (typeof value !== "string" || !ids[value]) return value;
    return alias + "__" + safe(value);
  }

  function inlineIR(childIR, alias, opts) {
    opts = opts || {};
    var ir = clone(childIR || {});
    var mapping = { components: {}, fragments: {}, datasets: {}, connections: {}, interface: {} };
    var diagnostics = [];
    var datasetIds = Object.create(null);
    arr(ir.datasets).forEach(function (d) { if (d && d.id) datasetIds[d.id] = 1; });

    ir.components = arr(ir.components).map(function (c) {
      var id = alias + "__" + safe(c.id);
      mapping.components[c.id] = id;
      var params = clone(c.params || {});
      Object.keys(params).forEach(function (k) { params[k] = prefixDataset(params[k], alias, datasetIds); });
      return Object.assign({}, clone(c), { id: id, label: (c.label || c.id) + " (" + alias + ")", params: params, aggregateAlias: alias });
    });
    ir.connections = arr(ir.connections).map(function (e) {
      var id = alias + "__" + safe(e.id || "conn");
      mapping.connections[e.id] = id;
      var out = clone(e);
      out.id = id;
      if (out.from) out.from.component = mapping.components[out.from.component] || (alias + "__" + safe(out.from.component));
      if (out.to) out.to.component = mapping.components[out.to.component] || (alias + "__" + safe(out.to.component));
      out.aggregateAlias = alias;
      return out;
    });
    ir.fragments = arr(ir.fragments).map(function (f) {
      var id = alias + "__" + safe(f.id);
      mapping.fragments[f.id] = id;
      var lhs = renameExpression(f.lhs, alias, opts);
      var rhs = renameExpression(f.rhs, alias, opts);
      if (!lhs.ok || !rhs.ok) diagnostics.push(diag("IMPORT-INVALID", "eq:" + f.id, (lhs.error || rhs.error), "fix the child equation before aggregating"));
      var out = Object.assign({}, clone(f), { id: id, lhs: lhs.text, rhs: rhs.text, aggregateAlias: alias });
      if (f.text) out.text = renameExpression(f.text, alias, opts).text;
      if (U.Ast) {
        var p = U.Ast.parse(out.lhs + "=" + out.rhs);
        out.vars = p.ok ? U.Ast.vars(p.ast) : [];
      }
      return out;
    });
    ir.datasets = arr(ir.datasets).map(function (d) {
      var id = alias + "__" + safe(d.id);
      mapping.datasets[d.id] = id;
      return Object.assign({}, clone(d), { id: id, aggregateAlias: alias });
    });
    var iface = arr(opts.interface).map(function (p) {
      var id = alias + "__" + safe(p.id);
      mapping.interface[p.id] = id;
      var out = Object.assign({}, clone(p), { id: id, aggregateAlias: alias });
      var m = /^comp:([^.]+)(.*)$/.exec(String(p.mapsTo || ""));
      if (m) out.mapsTo = "comp:" + (mapping.components[m[1]] || (alias + "__" + safe(m[1]))) + m[2];
      return out;
    });
    return { ir: ir, interface: iface, mapping: mapping, diagnostics: diagnostics };
  }

  function blankAggregate(opts) {
    opts = opts || {};
    var project = U.Journal.blank({ title: opts.title || "Aggregate", snapshot: U.NexusIR ? U.NexusIR.empty({ title: opts.title || "Aggregate" }) : { schema: "u3ve.nexus/1.0", components: [], connections: [], fragments: [], datasets: [] }, at: opts.at });
    project.aggregate = { schema: "u3ve.aggregate/1.0", children: {}, aliases: {}, depth: 0 };
    return project;
  }

  /* `children` is [{alias, project, branch, commit, stateHash}]. The result is a
     normal project whose snapshot is already namespaced, so every existing
     gate and report works without a second code path. */
  function compile(children, opts) {
    opts = opts || {};
    var diagnostics = [], pins = {}, aliases = {}, grids = {};
    children = arr(children);
    if (children.length > MAX_CHILDREN) diagnostics.push(diag("CAP-CHILDREN", "aggregate", "more than " + MAX_CHILDREN + " children", "split the aggregate or raise the limit deliberately"));
    if (children.length < 1) diagnostics.push(diag("CHILD-NOT-FOUND", "aggregate", "no child projects", "add at least one project"));
    // v32 §2.1: the conceptual gate runs BEFORE any structural compilation. Two
    // models that both say "electrical/flow/MW" can still mean different things;
    // glueing them is refused with a reason instead of producing a plausible lie.
    var calCache = {};
    var materialOf = function (child) {
      var key = String(child.alias);
      if (!(key in calCache)) calCache[key] = child.project ? U.Journal.materialize(child.project, child.branch || "main", child.commit || null) : null;
      return calCache[key];
    };
    var calInput = children.map(function (child) {
      var mat = materialOf(child);
      return { alias: child.alias, model: mat ? mat.ir : null, interface: mat ? mat.interface : null, assumptions: child.assumptions };
    });
    var semantic = U.Semantic ? U.Semantic.align(calInput) : { rows: [], gates: [], unmapped: 0 };
    var reconcile = U.Semantic ? U.Semantic.reconcile(calInput) : { gates: [] };
    var conceptual = arr(semantic.gates).concat(arr(reconcile.gates));
    // INFO hints stay out of `diagnostics` so a structurally clean aggregate reads
    // clean; they travel in semanticGates for the certificate and the panel.
    conceptual.filter(function (g) { return g.severity !== "INFO"; }).forEach(function (g) {
      diagnostics.push(diag(g.code, g.target || "aggregate", g.why, g.unlock, g.severity === "BLOCK" ? "error" : "warn"));
    });
    var ir = U.NexusIR ? U.NexusIR.empty({ title: opts.title || "Aggregate" }) : { schema: "u3ve.nexus/1.0", components: [], connections: [], fragments: [], datasets: [] };
    ir.id = opts.id || "aggregate";
    ir.components = []; ir.connections = []; ir.fragments = []; ir.datasets = [];
    var iface = [];
    children.forEach(function (child, i) {
      var alias = String(child.alias || ("p" + (i + 1)));
      if (!aliasOk(alias)) { diagnostics.push(diag("IMPORT-INVALID", "alias:" + alias, "alias is not identifier-safe", "use [A-Za-z_][A-Za-z0-9_]*")); return; }
      if (aliases[alias]) { diagnostics.push(diag("SYMBOL-CONFLICT", "alias:" + alias, "duplicate alias", "rename one child")); return; }
      aliases[alias] = 1;
      if (!child.project) { diagnostics.push(diag("CHILD-NOT-FOUND", alias, "project is missing", "import the child project")); return; }
      var mat = materialOf(child);
      var actual = U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins });
      if (child.stateHash && child.stateHash !== actual) {
        diagnostics.push(diag("PIN-STATE-MISMATCH", alias, "pin stateHash " + child.stateHash + " but the child is " + actual, "update the pin or restore the pinned version"));
      }
      var head = child.project.head || {};
      if (child.commit && head.commit && child.commit !== head.commit) {
        diagnostics.push(diag("PIN-STALE", alias, "the child has moved past the pin", "review the diff and update the pin", "warn"));
      }
      var tg = (child.project.settings && child.project.settings.timeGrid) || null;
      if (tg) {
        var key = String(tg.steps) + "/" + String(tg.step);
        if (!grids[key]) grids[key] = [];
        grids[key].push(alias);
      }
      var inlined = inlineIR(mat.ir, alias, { globals: opts.globals, interface: mat.interface });
      diagnostics = diagnostics.concat(inlined.diagnostics);
      ir.components = ir.components.concat(inlined.ir.components);
      ir.connections = ir.connections.concat(inlined.ir.connections);
      ir.fragments = ir.fragments.concat(inlined.ir.fragments);
      ir.datasets = ir.datasets.concat(inlined.ir.datasets);
      iface = iface.concat(inlined.interface);
      pins[alias] = { projectId: child.project.id, branch: child.branch || "main", commit: child.commit || null, stateHash: actual };
    });
    /* A VPP needs one parent bus. Each child's first electrical Bus is joined
       to it by a Line, so the connection is a typed two-port (p_b = -p_a) and
       the existing assembler derives both balances. */
    if (opts.connect !== false && ir.components.some(function (c) { return c.type === "Bus"; })) {
      var parentBus = opts.parentBus || "aggregate_bus";
      ir.components.push({ id: parentBus, type: "Bus", label: "Aggregate bus", params: { slack: 1 } });
      children.forEach(function (child, i) {
        var alias = String(child.alias || ("p" + (i + 1)));
        if (!aliases[alias]) return;
        var own = ir.components.filter(function (c) { return c.type === "Bus" && c.aggregateAlias === alias; })[0];
        if (!own) return;
        own.params = Object.assign({}, own.params, { slack: 0 });
        var line = alias + "__link";
        ir.components.push({ id: line, type: "Line", label: alias + " link", params: {}, aggregateAlias: alias });
        ir.connections.push({ id: alias + "__link_a", from: { component: parentBus, port: "bus" }, to: { component: line, port: "a" }, aggregateAlias: alias });
        ir.connections.push({ id: alias + "__link_b", from: { component: own.id, port: "bus" }, to: { component: line, port: "b" }, aggregateAlias: alias });
      });
      iface.push({ id: "if-p", domain: "electrical", role: "flow", unit: "MW", mapsTo: "comp:" + parentBus + ".bus", label: "Aggregate grid connection" });
    }
    if (opts.problem !== false) {
      var childObjectives = ir.fragments.filter(function (f) { return f.kind === "objective"; });
      var expr = opts.objective != null && String(opts.objective).trim()
        ? String(opts.objective).trim()
        : childObjectives.length ? childObjectives.map(function (f) { return "(" + (f.rhs || f.lhs || "0") + ")"; }).join("+") : "0";
      var sets = clone(opts.indexSets || { i: Math.max(1, children.length) });
      ir.fragments.push({ id: "aggregate_objective", kind: "objective", lhs: "obj", rhs: expr, weight: 1,
        aggregateAlias: "aggregate", provenance: { source: "aggregate", kind: "objective", weight: 1, preset: opts.objectiveLabel || null } });
      ir.fragments.push({ id: "aggregate_declaration", kind: "declaration", lhs: "aggregate_declaration", rhs: "0",
        integer: opts.integer !== false, indexSets: sets, aggregateAlias: "aggregate",
        tags: ["integer:" + (opts.integer !== false), "indexSets:" + JSON.stringify(sets)],
        provenance: { source: "aggregate", kind: "declaration", integer: opts.integer !== false, indexSets: sets } });
    }
    var gridKeys = Object.keys(grids);
    if (gridKeys.length > 1) {
      diagnostics.push(diag("TIME-GRID-MISMATCH", "aggregate", "children use different time grids: " + gridKeys.map(function (k) { return k + " (" + grids[k].join(",") + ")"; }).join("; "), "choose one step and resample explicitly (GAPS D1)"));
    }
    ir = U.NexusIR ? U.NexusIR.normalize(ir) : ir;
    var project = blankAggregate({ title: opts.title || "Aggregate", at: opts.at });
    project.prototype.snapshot = clone(ir);
    project.interface = clone(iface);
    project.pins = clone(pins);
    project.aggregate.children = clone(pins);
    project.aggregate.aliases = clone(aliases);
    project.aggregate.depth = Math.min(MAX_DEPTH, Math.max.apply(null, [0].concat(children.map(function (c) { return (c.project.aggregate && c.project.aggregate.depth || 0) + 1; }))));
    if (project.aggregate.depth > MAX_DEPTH) diagnostics.push(diag("CAP-DEPTH", "aggregate", "nesting exceeds " + MAX_DEPTH, "flatten the aggregate"));
    var ok = !diagnostics.some(function (d) { return d.severity === "error"; });
    return { ok: ok, project: project, ir: ir, interface: iface, pins: pins, diagnostics: diagnostics,
      alignment: semantic.rows, conceptConfidence: semantic.confidence, semanticGates: conceptual,
      stateHash: U.Hash.stateHash({ ir: ir, interface: iface, pins: pins }) };
  }

  function problem(projectOrIr, opts) {
    opts = opts || {};
    var ir = projectOrIr && projectOrIr.ir || projectOrIr || {};
    var objectives = arr(ir.fragments).filter(function (f) { return f.kind === "objective"; });
    var constraints = arr(ir.fragments).filter(function (f) { return f.kind === "constraint"; });
    var declarations = arr(ir.fragments).filter(function (f) { return f.kind === "declaration"; });
    var objective = objectives.map(function (f) {
      var expr = f.rhs || f.lhs || "";
      var w = f.weight == null ? 1 : Number(f.weight);
      return (isFinite(w) && w !== 1 ? "(" + w + ")*(" + expr + ")" : expr);
    }).filter(Boolean).join("+") || null;
    var indexSets = {};
    declarations.forEach(function (d) {
      Object.keys(d.indexSets || {}).forEach(function (k) { indexSets[k] = d.indexSets[k]; });
    });
    var count = Object.keys(indexSets).reduce(function (n, k) { return n * Math.max(1, Number(indexSets[k]) || 1); }, 1);
    var diagnostics = [];
    if (count > 64) diagnostics.push(diag("INDEX-SET-CAP", "problem", "index product " + count + " exceeds 64", "narrow the fleet or split the problem"));
    if (objectives.length && !declarations.length) diagnostics.push(diag("STRUCT-UNDER", "problem", "objective without a declaration of managed variables", "declare the decision variables"));
    return { ok: !diagnostics.length, sense: opts.sense || "min", objective: objective, constraints: constraints.map(function (c) { return { id: c.id, lhs: c.lhs, rhs: c.rhs, op: c.op || "<=" }; }), declarations: declarations, indexSets: indexSets, diagnostics: diagnostics };
  }

  function signAudit(system) {
    var rows = [];
    var comps = (system && system.componentMap) || {};
    Object.keys(comps).forEach(function (id) {
      var c = comps[id].component;
      if (!c || (c.type !== "Bus" && c.type !== "HeatBus" && c.type !== "FuelBus")) return;
      rows.push({ bus: id, kind: "sum", note: "bus sums every connected flow with its port sign" });
    });
    arr(system && system.equations).forEach(function (e) {
      if (/line-conservation/.test(String(e.provenance && e.provenance.kind || "")) || /^-/.test(String(e.rhs || ""))) {
        rows.push({ equation: e.id, kind: "line", note: "p_b = -p_a: a line is a lossless two-port" });
      }
    });
    return rows;
  }

  function checkPins(project, store) {
    var out = [];
    var pins = project && project.pins || {};
    var jobs = Object.keys(pins).map(function (alias) {
      var pin = pins[alias];
      return store.getProject(pin.projectId).then(function (child) {
        if (!child) { out.push(diag("CHILD-NOT-FOUND", alias, "child project " + pin.projectId + " is absent", "import the child project")); return; }
        var actual = stateHash(child, pin.branch, pin.commit);
        if (pin.stateHash && actual !== pin.stateHash) out.push(diag("PIN-STATE-MISMATCH", alias, "pinned " + pin.stateHash + " but child is " + actual, "update the pin or restore the child"));
        var head = stateHash(child, child.head.branch, null);
        if (head !== actual) out.push(diag("PIN-STALE", alias, "child head differs from the pin", "review the diff and update the pin", "warn"));
      });
    });
    return Promise.all(jobs).then(function () { return { ok: !out.some(function (d) { return d.severity === "error"; }), diagnostics: out }; });
  }

  function pinOp(alias, child, branch, commit) {
    var b = branch || (child.head && child.head.branch) || "main";
    return { op: "pin", alias: alias, projectId: child.id, branch: b, commit: commit || (child.head && child.head.commit) || null,
      stateHash: stateHash(child, b, commit || null), source: { module: "aggregate", actor: "human" } };
  }

  function subNode(alias, child, pin) {
    return { id: alias, type: "SubNode", params: { projectId: child.id, alias: alias }, label: child.title,
      aggregate: { pin: pin || null, interface: arr(child.interface) } };
  }

  U.Aggregate = {
    SCHEMA: "u3ve.aggregate/1.0", MAX_CHILDREN: MAX_CHILDREN, MAX_DEPTH: MAX_DEPTH,
    aliasOk: aliasOk, inlineIR: inlineIR, compile: compile, problem: problem, signAudit: signAudit,
    checkPins: checkPins, pinOp: pinOp, subNode: subNode, stateHash: stateHash, renameExpression: renameExpression
  };
})(typeof window !== "undefined" ? window : globalThis);

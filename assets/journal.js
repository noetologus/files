/* v30 operation journal and branch materializer.

   A project is a prototype snapshot plus immutable operations. Content lives
   in the journal; the enabled-layer map is versioned by commits. Materialize
   is total: a bad operation is skipped with a diagnostic, never thrown, so a
   replay of a damaged journal still produces a model and a stateHash. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var OPS = { add: 1, set: 1, remove: 1, refine: 1, bind: 1, calibrate: 1, iface: 1, pin: 1, layer: 1 };
  var KINDS = { component: 1, connection: 1, fragment: 1, dataset: 1 };
  var LAYER_STATUS = { draft: 1, active: 1, conflict: 1, archived: 1 };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function now(opts) { return opts && opts.at ? opts.at : new Date().toISOString(); }
  function id(prefix) { return prefix + "-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36); }
  function arr(v) { return Array.isArray(v) ? v : []; }

  function blank(opts) {
    opts = opts || {};
    var snapshot = opts.snapshot || (U.NexusIR ? U.NexusIR.empty({ title: opts.title || "Untitled project" }) : {
      schema: "u3ve.nexus/1.0", components: [], connections: [], fragments: [], datasets: []
    });
    var project = {
      schema: "u3ve.project/1.0",
      id: opts.id || id("prj"),
      title: opts.title || "Untitled project",
      rev: 0,
      createdAt: now(opts), updatedAt: now(opts),
      prototype: {
        atlasNodeId: opts.atlasNodeId || null,
        atlasVersion: opts.atlasVersion || null,
        sourceURL: opts.sourceURL || null,
        snapshotHash: opts.snapshotHash || null,
        snapshot: clone(snapshot)
      },
      interface: clone(opts.interface || []),
      layers: [{ id: "L0", title: "Atlas snapshot", kind: "atlas", branch: "main", status: "active", fidelity: "L0", source: { module: "atlas", actor: "human" } }],
      journal: [],
      branches: { main: { base: null, tip: null, enabled: { L0: true } } },
      commits: [],
      head: { branch: "main", mode: "work", commit: null },
      pins: clone(opts.pins || {}),
      datasets: clone(opts.datasets || {}),
      settings: Object.assign({ locale: "ru", timeGrid: { steps: 96, step: "15min" }, solverTolerances: { primal: 1e-7, gap: 1e-4 } }, opts.settings || {})
    };
    return project;
  }

  function fork(prototype, opts) {
    opts = opts || {};
    var project = blank(Object.assign({}, opts, { snapshot: prototype && prototype.snapshot || prototype }));
    project.title = opts.title || (prototype && prototype.title) || "Fork";
    project.prototype.atlasNodeId = opts.atlasNodeId || prototype && prototype.atlasNodeId || null;
    project.prototype.atlasVersion = opts.atlasVersion || prototype && prototype.atlasVersion || null;
    project.prototype.sourceURL = opts.sourceURL || prototype && prototype.sourceURL || null;
    project.prototype.snapshotHash = opts.snapshotHash || prototype && prototype.snapshotHash || null;
    return project;
  }

  function layerFold(journal, lineage) {
    var layers = Object.create(null);
    layers.L0 = { id: "L0", title: "Atlas snapshot", kind: "atlas", status: "active", fidelity: "L0", source: { module: "atlas", actor: "human" } };
    lineage.forEach(function (seg) {
      arr(journal).forEach(function (op) {
        if (op.branch !== seg.branch || op.seq > seg.limit || op.op !== "layer") return;
        var lid = op.layerId || (op.payload && op.payload.id) || op.layer;
        if (!lid) return;
        var p = op.payload || {};
        if (op.action === "create") {
          layers[lid] = { id: lid, title: p.title || lid, kind: p.kind || "equations", status: p.status === "draft" ? "draft" : "active",
            fidelity: p.fidelity || "L1", source: p.source || op.source || { module: "workbench", actor: "human" } };
        } else if (layers[lid]) {
          if (op.action === "confirm") layers[lid].status = "active";
          else if (op.action === "archive") layers[lid].status = "archived";
          else if (op.action === "rename") layers[lid].title = p.title || layers[lid].title;
        }
      });
    });
    return layers;
  }

  function lineageOf(project, branchId, commit) {
    var b = branchId || project.head.branch;
    var limit = commit ? commit.seq : Infinity;
    var out = [];
    var guard = 0;
    while (b && project.branches[b] && guard++ < 128) {
      out.unshift({ branch: b, limit: limit });
      var base = project.branches[b].base;
      if (!base) break;
      limit = base.seq;
      b = base.branch;
    }
    return out;
  }

  function parseTarget(target) {
    var s = String(target || "");
    var m = /^comp:([A-Za-z_][A-Za-z0-9_-]{0,63})(?:\.param:([A-Za-z_][A-Za-z0-9_-]{0,63}))?$/.exec(s);
    if (m) return { kind: "component", id: m[1], param: m[2] || null };
    m = /^(eq|conn|series|iface|param|obj|decl):([A-Za-z_][A-Za-z0-9_-]{0,63})$/.exec(s);
    if (m) return { kind: m[1], id: m[2] };
    return null;
  }

  function splitText(text) {
    var s = String(text == null ? "" : text);
    var i = s.indexOf("=");
    if (i < 0) return { lhs: "", rhs: s.trim() };
    return { lhs: s.slice(0, i).trim(), rhs: s.slice(i + 1).trim() };
  }

  function findFragment(state, id) {
    return arr(state.fragments).filter(function (f) { return f.id === id; })[0] || null;
  }
  function findComponent(state, id) {
    return arr(state.components).filter(function (c) { return c.id === id; })[0] || null;
  }

  function applyOp(state, op, ctx) {
    var d = [];
    var target = op.target || "";
    var parsed = parseTarget(target);
    var p = op.payload || {};
    function miss() { d.push({ severity: "error", code: "TARGET-NOT-FOUND", construct: target, why: "target does not exist in the materialized model", unlock: "choose an existing address" }); }
    function record(t, fidelity, evidence) {
      if (!t) return;
      var rec = ctx.origin[t] = ctx.origin[t] || { target: t, stack: [] };
      rec.stack.push({ seq: op.seq, opId: op.id, layer: op.layer, fidelity: fidelity || "L0", evidence: evidence || null, source: op.source || null });
    }

    if (op.op === "add") {
      if (!KINDS[op.kind]) { d.push({ severity: "error", code: "IMPORT-INVALID", construct: op.kind, why: "unknown add kind", unlock: "use component/connection/fragment/dataset" }); return d; }
      if (op.kind === "component") {
        if (!p.id || !p.type) { d.push({ severity: "error", code: "IMPORT-INVALID", construct: "component", why: "component needs id and type", unlock: "provide id and an ontology type" }); return d; }
        if (findComponent(state, p.id)) { d.push({ severity: "error", code: "SYMBOL-CONFLICT", construct: p.id, why: "component id already exists", unlock: "rename or namespace the component" }); return d; }
        state.components.push({ id: p.id, type: p.type, label: p.label, x: p.x, y: p.y, params: p.params || {}, provenance: p.provenance });
        record("comp:" + p.id, "L0");
      } else if (op.kind === "connection") {
        if (!p.id) p.id = id("conn");
        state.connections.push(clone(p));
        record("conn:" + p.id, "L0");
      } else if (op.kind === "fragment") {
        var frag = clone(p);
        if (frag.text && !frag.lhs) { var sp = splitText(frag.text); frag.lhs = sp.lhs; frag.rhs = sp.rhs; }
        if (!frag.id) frag.id = id("eq");
        if (!frag.lhs || !frag.rhs) { d.push({ severity: "error", code: "IMPORT-INVALID", construct: frag.id, why: "fragment needs lhs and rhs", unlock: "write an equation or constraint" }); return d; }
        if (findFragment(state, frag.id)) { d.push({ severity: "error", code: "SYMBOL-CONFLICT", construct: frag.id, why: "fragment id already exists", unlock: "rename the fragment" }); return d; }
        state.fragments.push(frag);
        record("eq:" + frag.id, "L0");
      } else if (op.kind === "dataset") {
        state.datasets.push(clone(p));
        record("series:" + (p.id || ""), "L0");
      }
      return d;
    }

    if (op.op === "set" || op.op === "refine" || op.op === "calibrate") {
      var targets = op.op === "calibrate" ? (Array.isArray(op.targets) ? op.targets : [target]) : [target];
      targets.forEach(function (t) {
        var q = parseTarget(t);
        if (!q) { miss(); return; }
        var fidelity = op.op === "calibrate" ? "L2" : (op.fidelity || "L1");
        var evidence = op.op === "calibrate" ? { datasetHash: op.datasetHash, fitReport: op.fitReport } : op.evidence;
        if (q.kind === "component") {
          var c = findComponent(state, q.id);
          if (!c) { miss(); return; }
          if (q.param) c.params[q.param] = p.value !== undefined ? p.value : p;
          else Object.assign(c, p);
          record("comp:" + q.id + (q.param ? ".param:" + q.param : ""), fidelity, evidence);
        } else if (q.kind === "eq" || q.kind === "obj" || q.kind === "decl") {
          var f = findFragment(state, q.id);
          if (!f) { miss(); return; }
          if (p.text !== undefined) { var sp2 = splitText(p.text); f.lhs = sp2.lhs; f.rhs = sp2.rhs; }
          else if (p.lhs !== undefined || p.rhs !== undefined) { f.lhs = p.lhs; f.rhs = p.rhs; }
          if (p.kind) f.kind = p.kind;
          if (p.confidence !== undefined) f.confidence = p.confidence;
          record("eq:" + q.id, fidelity, evidence);
        } else if (q.kind === "iface") {
          var it = arr(ctx.iface).filter(function (x) { return x.id === q.id; })[0];
          if (!it) { miss(); return; }
          Object.assign(it, p);
          record("iface:" + q.id, fidelity, evidence);
        } else { miss(); }
      });
      return d;
    }

    if (op.op === "remove") {
      if (!parsed) { miss(); return d; }
      if (parsed.kind === "component") {
        state.components = arr(state.components).filter(function (c) { return c.id !== parsed.id; });
        state.connections = arr(state.connections).filter(function (c) {
          var bad = (c.from && c.from.component === parsed.id) || (c.to && c.to.component === parsed.id);
          if (bad) d.push({ severity: "warn", code: "DANGLING-CONNECTION", construct: "conn:" + c.id, why: "connection lost its component", unlock: "remove the dangling connections" });
          return !bad;
        });
      } else if (parsed.kind === "conn") state.connections = arr(state.connections).filter(function (c) { return c.id !== parsed.id; });
      else if (parsed.kind === "eq") state.fragments = arr(state.fragments).filter(function (f) { return f.id !== parsed.id; });
      else if (parsed.kind === "series") state.datasets = arr(state.datasets).filter(function (x) { return x.id !== parsed.id; });
      else { miss(); return d; }
      delete ctx.origin[target];
      return d;
    }

    if (op.op === "bind") {
      if (!p.datasetHash) { d.push({ severity: "error", code: "DATASET-NOT-FOUND", construct: target, why: "bind has no datasetHash", unlock: "attach a dataset file" }); return d; }
      ctx.bindings[target] = { target: target, datasetHash: p.datasetHash, column: p.column || null, map: p.map || null, agg: p.agg || null, seq: op.seq };
      record(target, "L2", { datasetHash: p.datasetHash });
      return d;
    }

    if (op.op === "iface") {
      var port = clone(p.port || p);
      if (!port || !port.id) { d.push({ severity: "error", code: "MAPS-TO-NOT-FOUND", construct: "iface", why: "interface port needs an id", unlock: "name the port" }); return d; }
      if (op.action === "remove") ctx.iface = arr(ctx.iface).filter(function (x) { return x.id !== port.id; });
      else {
        var old = arr(ctx.iface).filter(function (x) { return x.id === port.id; })[0];
        if (old) Object.assign(old, port); else ctx.iface.push(port);
      }
      record("iface:" + port.id, "L0");
      return d;
    }

    if (op.op === "pin") {
      if (!op.alias || !op.projectId) { d.push({ severity: "error", code: "PIN-TARGET", construct: "pin", why: "pin needs alias and projectId", unlock: "choose a child project" }); return d; }
      ctx.pins[op.alias] = { projectId: op.projectId, branch: op.branch || "main", commit: op.commit || null, stateHash: op.stateHash || null };
      return d;
    }

    return d;
  }

  function materialize(project, branchId, commitId) {
    project = project || blank();
    branchId = branchId || project.head.branch || "main";
    var commit = null;
    if (commitId) commit = arr(project.commits).filter(function (c) { return c.id === commitId; })[0] || null;
    var lineage = lineageOf(project, branchId, commit);
    var branch = project.branches[branchId] || project.branches.main || { enabled: { L0: true } };
    var enabled = clone(commit ? commit.enabled : branch.enabled || { L0: true });
    var layers = layerFold(project.journal, lineage);
    var state = clone(project.prototype && project.prototype.snapshot || {});
    state.components = arr(state.components); state.connections = arr(state.connections);
    state.fragments = arr(state.fragments); state.datasets = arr(state.datasets);
    var ctx = { origin: {}, bindings: {}, iface: clone(project.interface || []), pins: clone(project.pins || {}) };
    var diagnostics = [];

    lineage.forEach(function (seg) {
      arr(project.journal).slice().sort(function (a, b) { return a.seq - b.seq; }).forEach(function (op) {
        if (op.branch !== seg.branch || op.seq > seg.limit) return;
        if (op.op === "layer") return;
        var layer = layers[op.layer];
        if (op.layer && op.layer !== "L0" && (!enabled[op.layer] || !layer || layer.status !== "active")) return;
        diagnostics = diagnostics.concat(applyOp(state, op, ctx));
      });
    });

    var ir = U.NexusIR ? U.NexusIR.normalize(state) : state;
    return {
      ir: ir, origin: ctx.origin, bindings: ctx.bindings, interface: ctx.iface, pins: ctx.pins,
      layers: layers, enabled: enabled, lineage: lineage, diagnostics: diagnostics.concat(arr(ir.diagnostics)),
      branch: branchId, commit: commit
    };
  }

  function validateOp(project, op, mat) {
    var d = [];
    if (!op || !OPS[op.op]) return [{ severity: "error", code: "IMPORT-INVALID", construct: op && op.op, why: "unknown operation", unlock: "use one of the nine operations" }];
    if (!op.layer) d.push({ severity: "error", code: "TARGET-NOT-FOUND", construct: "layer", why: "operation has no layer", unlock: "choose a layer" });
    if (op.op === "add" && op.kind === "component" && op.payload && findComponent(mat.ir, op.payload.id)) {
      d.push({ severity: "error", code: "SYMBOL-CONFLICT", construct: "comp:" + op.payload.id, why: "component id already exists", unlock: "rename or namespace the component" });
    }
    if ((op.op === "refine" || op.op === "calibrate") && (op.fidelity === "L2" || op.fidelity === "L3" || op.op === "calibrate")) {
      if (!op.evidence && !op.fitReport && !op.datasetHash) d.push({ severity: "error", code: "FIT-QUALITY", construct: op.target || "calibrate", why: "L2/L3 needs evidence", unlock: "attach a dataset or fit report" });
    }
    return d;
  }

  function append(project, op, opts) {
    opts = opts || {};
    project = clone(project);
    project.datasets = project.datasets || {};
    var next = Object.assign({}, op);
    next.branch = next.branch || project.head.branch || "main";
    next.layer = next.layer || "L1";
    next.at = opts.at || now(opts);
    next.id = U.Hash ? U.Hash.opId(next) : "op-" + project.journal.length;
    var dup = project.journal.filter(function (x) { return x.id === next.id; })[0];
    if (dup) return { project: project, op: dup, diagnostics: [], duplicate: true };
    var mat = materialize(project);
    var pre = validateOp(project, op, mat);
    if (pre.some(function (x) { return x.severity === "error"; })) return { project: project, op: null, diagnostics: pre };
    next.seq = project.journal.reduce(function (m, x) { return Math.max(m, x.seq || 0); }, 0) + 1;
    project.journal.push(next);
    project.rev = (project.rev || 0) + 1;
    project.updatedAt = next.at;
    if (next.op === "pin" && next.alias) {
      project.pins[next.alias] = { projectId: next.projectId, branch: next.branch || "main", commit: next.commit || null, stateHash: next.stateHash || null };
    }
    if (next.op === "add" && next.kind === "dataset" && next.payload) {
      var dsHash = next.payload.hash || (next.evidence && next.evidence.datasetHash);
      if (dsHash) project.datasets[dsHash] = { id: next.payload.id, hash: dsHash, title: next.payload.title || next.payload.id };
    }
    if (next.op === "bind" && next.evidence && next.evidence.datasetHash) {
      project.datasets[next.evidence.datasetHash] = project.datasets[next.evidence.datasetHash] || { hash: next.evidence.datasetHash, id: next.target };
    }
    if (next.op === "iface") {
      var port = clone((next.payload && (next.payload.port || next.payload)) || {});
      if (next.action === "remove") project.interface = arr(project.interface).filter(function (x) { return x.id !== port.id; });
      else {
        var oldPort = arr(project.interface).filter(function (x) { return x.id === port.id; })[0];
        if (oldPort) Object.assign(oldPort, port); else project.interface.push(port);
      }
    }
    if (next.op === "layer") {
      var lid = next.layerId || (next.payload && next.payload.id);
      var p = next.payload || {};
      if (next.action === "create" && lid) project.layers.push({ id: lid, title: p.title || lid, kind: p.kind || "equations", branch: next.branch, status: p.status || "draft", fidelity: p.fidelity || "L1", source: p.source || next.source || null });
      else project.layers.forEach(function (l) {
        if (l.id !== lid) return;
        if (next.action === "confirm") l.status = "active";
        else if (next.action === "archive") l.status = "archived";
        else if (next.action === "rename") l.title = p.title || l.title;
      });
      var b = project.branches[next.branch];
      if (b && lid) b.enabled[lid] = true;
    }
    return { project: project, op: next, diagnostics: [] };
  }

  function commit(project, title, opts) {
    opts = opts || {};
    project = clone(project);
    var branchId = project.head.branch || "main";
    var mat = materialize(project, branchId);
    var state = { ir: mat.ir, interface: mat.interface, pins: mat.pins };
    var stateHash = U.Hash ? U.Hash.stateHash(state) : null;
    var seq = project.journal.length;
    var commit = {
      id: null, parent: project.branches[branchId] && project.branches[branchId].tip || null,
      branch: branchId, title: title || opts.title || "Commit", at: opts.at || now(opts), seq: seq,
      enabled: clone(project.branches[branchId] && project.branches[branchId].enabled || { L0: true }),
      stateHash: stateHash, resultHash: opts.resultHash || null
    };
    commit.id = U.Hash ? U.Hash.commitId(commit) : "c-" + seq;
    project.commits.push(commit);
    project.branches[branchId].tip = commit.id;
    project.head = { branch: branchId, mode: "work", commit: commit.id };
    project.updatedAt = commit.at;
    project.rev = (project.rev || 0) + 1;
    return { project: project, commit: commit, materialized: mat };
  }

  function verify(project) {
    var problems = [];
    var commits = arr(project.commits).slice().sort(function (a, b) { return a.seq - b.seq; });
    var prevByBranch = {};
    commits.forEach(function (c) {
      var mat = materialize(project, c.branch, c.id);
      var h = U.Hash ? U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins }) : null;
      if (h && c.stateHash && h !== c.stateHash) {
        problems.push({ code: "PIN-STATE-MISMATCH", construct: "commit:" + c.id, why: "stored stateHash does not match the journal", unlock: "re-commit from a clean checkout" });
      }
      if (c.parent !== (prevByBranch[c.branch] || null)) {
        problems.push({ code: "PIN-STATE-MISMATCH", construct: "commit:" + c.id, why: "commit parent does not match the previous commit", unlock: "rebuild the branch from the last trusted commit" });
      }
      prevByBranch[c.branch] = c.id;
    });
    return { ok: problems.length === 0, commits: commits.length, problems: problems };
  }

  function createBranch(project, name, fromBranch, seq, opts) {
    opts = opts || {};
    project = clone(project);
    if (!name || project.branches[name]) return { project: project, diagnostics: [{ severity: "error", code: "SYMBOL-CONFLICT", construct: "branch:" + name, why: "branch exists", unlock: "choose another branch name" }] };
    var baseBranch = fromBranch || project.head.branch || "main";
    var at = seq == null ? (project.journal.length) : seq;
    var enabled = clone(project.branches[baseBranch] && project.branches[baseBranch].enabled || { L0: true });
    project.branches[name] = { base: { branch: baseBranch, seq: at }, tip: null, enabled: enabled };
    project.head = { branch: name, mode: "work", commit: null };
    project.rev = (project.rev || 0) + 1;
    project.updatedAt = opts.at || now(opts);
    return { project: project, diagnostics: [] };
  }

  function checkout(project, branch, commitId) {
    project = clone(project);
    if (!project.branches[branch] && !commitId) return { project: project, diagnostics: [{ severity: "error", code: "TARGET-NOT-FOUND", construct: "branch:" + branch, why: "branch does not exist", unlock: "create the branch" }] };
    project.head = { branch: branch || project.head.branch, mode: commitId ? "history" : "work", commit: commitId || null };
    return { project: project, diagnostics: [] };
  }

  function setLayerEnabled(project, branch, layerId, enabled) {
    project = clone(project);
    var b = project.branches[branch || project.head.branch];
    if (!b) return { project: project, diagnostics: [{ severity: "error", code: "TARGET-NOT-FOUND", construct: "branch:" + branch, why: "branch does not exist", unlock: "create the branch" }] };
    b.enabled[layerId] = !!enabled;
    project.rev = (project.rev || 0) + 1;
    return { project: project, diagnostics: [] };
  }

  function cherryPickLayer(project, fromBranch, layerId, newLayerId, opts) {
    opts = opts || {};
    var source = materialize(project, fromBranch);
    if (!source.layers[layerId]) return { project: clone(project), diagnostics: [{ severity: "error", code: "TARGET-NOT-FOUND", construct: "layer:" + layerId, why: "source layer does not exist", unlock: "choose an existing layer" }] };
    var targetBranch = opts.toBranch || project.head.branch || "main";
    var lid = newLayerId || (layerId + "-copy");
    var ops = project.journal.filter(function (op) { return op.branch === fromBranch && op.layer === layerId && op.op !== "layer"; });
    var next = clone(project);
    next.head.branch = targetBranch;
    var made = append(next, { op: "layer", action: "create", layerId: lid, layer: lid, branch: targetBranch,
      payload: { title: (source.layers[layerId].title || layerId) + " (cherry-pick)", kind: source.layers[layerId].kind, status: "active", fidelity: source.layers[layerId].fidelity },
      source: { module: "workbench", actor: "human", cherryFrom: { project: project.id, branch: fromBranch, layer: layerId } } }, opts);
    if (!made.op) return made;
    next = made.project;
    ops.forEach(function (op) {
      var copy = clone(op);
      copy.layer = lid;
      copy.seq = undefined; copy.id = undefined; copy.branch = targetBranch;
      copy.source = Object.assign({}, op.source || {}, { cherryFrom: { project: project.id, branch: fromBranch, layer: layerId, opId: op.id } });
      var r = append(next, copy, opts);
      if (r.op) next = r.project;
    });
    return { project: next, diagnostics: [] };
  }

  function squash(project, opts) {
    opts = opts || {};
    var mat = materialize(project);
    var stateHash = U.Hash ? U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins }) : null;
    var next = blank({ title: (project.title || "Project") + " (squashed)", snapshot: mat.ir, interface: mat.interface, pins: mat.pins, settings: project.settings, at: opts.at });
    next.prototype.snapshotHash = stateHash;
    next.prototype.provenance = { squashedFrom: { projectId: project.id, commit: project.head.commit, stateHash: stateHash } };
    return { project: next, stateHash: stateHash, sourceStateHash: stateHash, diagnostics: [] };
  }

  function diff(a, b) {
    var am = materialize(a), bm = materialize(b);
    var rows = [];
    function index(list, key) { var o = {}; arr(list).forEach(function (x) { o[x[key]] = x; }); return o; }
    var ac = index(am.ir.components, "id"), bc = index(bm.ir.components, "id");
    Object.keys(ac).forEach(function (k) { if (!bc[k]) rows.push({ kind: "removed", address: "comp:" + k }); else if (U.Hash.canonical(ac[k]) !== U.Hash.canonical(bc[k])) rows.push({ kind: "changed", address: "comp:" + k }); });
    Object.keys(bc).forEach(function (k) { if (!ac[k]) rows.push({ kind: "added", address: "comp:" + k }); });
    var af = index(am.ir.fragments, "id"), bf = index(bm.ir.fragments, "id");
    Object.keys(af).forEach(function (k) { if (!bf[k]) rows.push({ kind: "removed", address: "eq:" + k }); else if (U.Hash.canonical(af[k]) !== U.Hash.canonical(bf[k])) rows.push({ kind: "changed", address: "eq:" + k }); });
    Object.keys(bf).forEach(function (k) { if (!af[k]) rows.push({ kind: "added", address: "eq:" + k }); });
    return rows;
  }

  U.Journal = {
    SCHEMA: "u3ve.project/1.0", OPS: OPS, KINDS: KINDS, LAYER_STATUS: LAYER_STATUS,
    blank: blank, fork: fork, materialize: materialize, append: append, commit: commit, verify: verify,
    createBranch: createBranch, checkout: checkout, setLayerEnabled: setLayerEnabled,
    cherryPickLayer: cherryPickLayer, squash: squash, diff: diff, validateOp: validateOp,
    layerFold: layerFold, lineageOf: lineageOf, parseTarget: parseTarget
  };
})(typeof window !== "undefined" ? window : globalThis);

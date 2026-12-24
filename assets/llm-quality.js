/* LLM quality task contract (v32 §10–§11). The LLM may propose, the repository
   decides: a closed schema, evidence that must resolve to a real model object, a
   sandbox that applies the proposal to a copy, a monotone check that refuses a
   regression, and an explicit human confirmation before anything is appended.
   Pure: no DOM, no clock (`at` comes from the caller), no network. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SCHEMA = "u3ve.quality-task/1.0";
  var RECEIPT = "u3ve.quality-receipt/1.0";
  var LIMITS = { findings: 20, opsPerFinding: 12, evidence: 8, claim: 400, target: 120, notes: 2000 };
  var FINDING_KEYS = { code: 1, target: 1, claim: 1, evidence: 1, ops: 1, confidence: 1 };
  var OP_KEYS = { op: 1, kind: 1, payload: 1, target: 1, layer: 1, action: 1, layerId: 1, params: 1 };

  function arr(x) { return Array.isArray(x) ? x : []; }
  function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
  function str(v) { return typeof v === "string" ? v : ""; }

  function fnv(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
    return ("00000000" + h.toString(16)).slice(-8);
  }
  function canonical(v) {
    if (v == null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
    return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canonical(v[k]); }).join(",") + "}";
  }

  function materialize(project) {
    try { return U.Journal.materialize(project); } catch (e) { return { ir: { components: [], connections: [] } }; }
  }

  /* Every id a claim may cite. If it is not here, the claim is fiction. */
  function idsOf(project) {
    var mat = materialize(project);
    var ir = mat.ir || {};
    var ids = Object.create(null);
    arr(ir.components).forEach(function (c) { if (c && c.id) ids["comp:" + c.id] = 1; });
    arr(ir.connections).forEach(function (c) { if (c && c.id) ids["conn:" + c.id] = 1; });
    Object.keys((project && project.layers) || {}).forEach(function (l) { ids["layer:" + l] = 1; });
    arr(mat.datasets).forEach(function (d) { if (d && d.id) ids["dataset:" + d.id] = 1; });
    arr(mat.pins && mat.pins.list).forEach(function (p) { if (p && p.id) ids["pin:" + p.id] = 1; });
    return { ids: ids, ir: ir, mat: mat };
  }

  function portsOf(ir, component) {
    var type = U.NexusOntology && U.NexusOntology.types && U.NexusOntology.types[component.type];
    return type ? arr(type.ports).map(function (p) { return { id: p.id, kind: p.kind, domain: p.domain || "" }; }) : [];
  }

  /* §11: the request carries a per-module inventory, so a proposal is made about
     ports that exist rather than about an imagined topology. */
  function request(project, opts) {
    opts = opts || {};
    var known = idsOf(project);
    var ir = known.ir;
    var modules = arr(ir.components).map(function (c) {
      var connections = arr(ir.connections).filter(function (k) {
        return (k.from && k.from.component === c.id) || (k.to && k.to.component === c.id);
      }).map(function (k) {
        return { id: k.id, from: k.from, to: k.to, kind: k.kind || "", domain: k.domain || "" };
      });
      return {
        id: c.id, type: c.type, label: c.label || "",
        ports: portsOf(ir, c),
        connections: connections,
        role: (U.NexusOntology && U.NexusOntology.types && U.NexusOntology.types[c.type] && U.NexusOntology.types[c.type].role) || ""
      };
    });
    var findings = arr(opts.findings).map(function (f) {
      return { code: f.code, target: f.target, why: f.why, unlock: f.unlock, suggestedOps: arr(f.suggestedOps).length };
    });
    var taskId = "qt-" + fnv(canonical({
      project: project && project.id, head: project && project.head, rev: project && project.rev,
      modules: modules.map(function (m) { return m.id; }), codes: findings.map(function (f) { return f.code; })
    }));
    return {
      schema: SCHEMA,
      taskId: taskId,
      project: { id: project && project.id, title: project && project.title, rev: project && project.rev, head: project && project.head },
      contract: {
        answer: { schema: SCHEMA, taskId: taskId, findings: [{ code: "", target: "", claim: "", evidence: [], ops: [], confidence: 0 }] },
        limits: LIMITS,
        rules: [
          "closed schema: no key outside the example",
          "target and every evidence entry must be an existing id (comp:, conn:, layer:, dataset:, pin:)",
          "ops are journal ops; `source` is set by the repository and ignored from the answer",
          "the repository applies a proposal only in a sandbox and only when it is monotone",
          "nothing lands without an explicit human confirmation"
        ]
      },
      modules: modules,
      findings: findings,
      instructions: "Propose changes only for the modules above; cite the id you rely on in `evidence`."
    };
  }

  function invalid(problems) { return { ok: false, code: "LQ-SCHEMA", problems: problems }; }

  /* §10 schema: closed objects, bounded sizes, and a source the answer cannot set. */
  function validate(answer, ctx) {
    ctx = ctx || {};
    var problems = [], rewritten = [];
    if (!answer || typeof answer !== "object" || Array.isArray(answer)) return invalid([{ path: "", why: "answer is not an object" }]);
    Object.keys(answer).forEach(function (k) {
      if (k !== "schema" && k !== "taskId" && k !== "findings" && k !== "notes") {
        problems.push({ path: k, why: "unknown top-level key" });
      }
    });
    if (answer.schema !== SCHEMA) problems.push({ path: "schema", why: "expected " + SCHEMA });
    if (ctx.taskId && answer.taskId !== ctx.taskId) problems.push({ path: "taskId", why: "answer belongs to another task" });
    if (answer.notes !== undefined && (typeof answer.notes !== "string" || answer.notes.length > LIMITS.notes)) {
      problems.push({ path: "notes", why: "notes must be a string of at most " + LIMITS.notes + " characters" });
    }
    if (!Array.isArray(answer.findings)) problems.push({ path: "findings", why: "findings must be an array" });
    else if (answer.findings.length > LIMITS.findings) problems.push({ path: "findings", why: "more than " + LIMITS.findings + " findings" });

    var findings = [];
    arr(answer.findings).forEach(function (f, i) {
      var at = "findings[" + i + "]";
      if (!f || typeof f !== "object" || Array.isArray(f)) { problems.push({ path: at, why: "finding is not an object" }); return; }
      Object.keys(f).forEach(function (k) { if (!FINDING_KEYS[k]) problems.push({ path: at + "." + k, why: "unknown finding key" }); });
      if (!/^[A-Z]{2,4}-\d{2}$/.test(str(f.code))) problems.push({ path: at + ".code", why: "code must look like RW-01" });
      if (!str(f.target) || str(f.target).length > LIMITS.target) problems.push({ path: at + ".target", why: "target is missing or too long" });
      if (!str(f.claim)) problems.push({ path: at + ".claim", why: "claim is required" });
      else if (str(f.claim).length > LIMITS.claim) problems.push({ path: at + ".claim", why: "claim is longer than " + LIMITS.claim + " characters" });
      if (f.evidence !== undefined && (!Array.isArray(f.evidence) || f.evidence.length > LIMITS.evidence)) {
        problems.push({ path: at + ".evidence", why: "evidence must be an array of at most " + LIMITS.evidence + " ids" });
      }
      if (f.confidence !== undefined && (typeof f.confidence !== "number" || f.confidence < 0 || f.confidence > 1)) {
        problems.push({ path: at + ".confidence", why: "confidence must be a number in [0, 1]" });
      }
      if (!Array.isArray(f.ops)) { problems.push({ path: at + ".ops", why: "ops must be an array" }); return; }
      if (f.ops.length > LIMITS.opsPerFinding) problems.push({ path: at + ".ops", why: "more than " + LIMITS.opsPerFinding + " ops" });
      var ops = [];
      f.ops.forEach(function (op, j) {
        var opAt = at + ".ops[" + j + "]";
        if (!op || typeof op !== "object" || Array.isArray(op)) { problems.push({ path: opAt, why: "op is not an object" }); return; }
        Object.keys(op).forEach(function (k) {
          if (!OP_KEYS[k] && k !== "source") problems.push({ path: opAt + "." + k, why: "unknown op key" });
        });
        if (!U.Journal.OPS[op.op]) problems.push({ path: opAt + ".op", why: "unknown journal op" });
        if (op.kind !== undefined && !U.Journal.KINDS[op.kind]) problems.push({ path: opAt + ".kind", why: "unknown journal kind" });
        if (op.source !== undefined) rewritten.push(opAt + ".source");
        var clean = {};
        Object.keys(op).forEach(function (k) { if (OP_KEYS[k]) clean[k] = clone(op[k]); });
        // The answer never chooses who it is: provenance is the repository's.
        clean.source = { module: "llm-quality", actor: "llm" };
        ops.push(clean);
      });
      findings.push({
        code: str(f.code), target: str(f.target), claim: str(f.claim),
        evidence: arr(f.evidence).map(str), ops: ops,
        confidence: typeof f.confidence === "number" ? f.confidence : 0.5
      });
    });
    if (problems.length) return invalid(problems);
    return { ok: true, task: { schema: SCHEMA, taskId: str(answer.taskId) || ctx.taskId || "", notes: str(answer.notes), findings: findings }, rewritten: rewritten };
  }

  /* §10 evidence: a claim must point at something that exists. Unresolvable claims
     are dropped, not repaired. */
  function evidence(task, project) {
    var known = idsOf(project);
    var kept = [], dropped = [];
    arr(task && task.findings).forEach(function (f) {
      var missing = [];
      if (!known.ids[f.target]) missing.push(f.target);
      f.evidence.forEach(function (id) { if (!known.ids[id] && missing.indexOf(id) < 0) missing.push(id); });
      if (!f.evidence.length && !known.ids[f.target]) missing.push("(no evidence)");
      if (missing.length) dropped.push({ code: f.code, target: f.target, missing: missing });
      else kept.push(f);
    });
    return { ok: kept.length > 0, kept: kept, dropped: dropped, code: kept.length ? null : "LQ-EVIDENCE" };
  }

  /* §11 concept-level merge: two findings that propose the same op on the same port
     are one change, not two. */
  function merge(findings) {
    var seen = Object.create(null), merged = 0;
    var out = arr(findings).map(function (f) {
      var ops = f.ops.map(function (op) {
        var key = canonical({ op: op.op, kind: op.kind, payload: op.payload, target: op.target, params: op.params });
        if (seen[key]) { seen[key].mergedFrom.push(f.code); merged++; return Object.assign({}, op, { mergedInto: seen[key].owner }); }
        var entry = Object.assign({}, op);
        seen[key] = { owner: f.code, mergedFrom: [] };
        entry.owner = f.code;
        return entry;
      });
      return Object.assign({}, f, { ops: ops });
    });
    var keep = out.map(function (f) {
      var ops = f.ops.filter(function (op) { return !op.mergedInto; }).map(function (op) {
        var e = Object.assign({}, op);
        delete e.owner;
        return e;
      });
      return Object.assign({}, f, { ops: ops, mergedCount: f.ops.length - ops.length });
    }).filter(function (f) { return f.ops.length || f.claim; });
    return { findings: keep, merged: merged };
  }

  function qualityOf(gate) {
    if (!U.Quality || !gate || !gate.materialized) return null;
    var mat = gate.materialized, structure = null;
    try {
      if (U.NexusAssembler && U.NexusStructure) structure = U.NexusStructure.analyze(U.NexusAssembler.assemble(mat.ir));
    } catch (e) { structure = null; }
    try {
      var r = U.Quality.analyze(mat.ir, { interface: mat.interface, datasets: mat.datasets, structure: structure });
      return { total: r.summary.total, actionable: r.summary.actionable, blocking: r.summary.blocking, findings: r.findings };
    } catch (e) { return null; }
  }

  /* §10 sandbox: proposals run on a copy through the same append and gates a human
     edit goes through. The live project is never touched here. */
  function sandbox(task, project, opts) {
    opts = opts || {};
    var draft = clone(project);
    var applied = [], refused = [];
    arr(task && task.findings).forEach(function (f) {
      f.ops.forEach(function (op) {
        var r = U.Journal.append(draft, clone(op));
        if (!r || !r.op) {
          var d = (r && r.diagnostics && r.diagnostics[0]) || {};
          refused.push({ finding: f.code, op: op.op, kind: op.kind || "", code: d.code || "LQ-OP-REFUSED", why: d.why || "" });
          return;
        }
        draft = r.project;
        applied.push({ finding: f.code, op: op.op, kind: op.kind || "", target: op.target || "" });
      });
    });
    var gate = null, quality = null;
    try { gate = U.Gates.run(draft); quality = qualityOf(gate); } catch (e) { gate = null; }
    return {
      project: draft, gate: gate, quality: quality, applied: applied, refused: refused,
      ok: refused.length === 0 && !!gate && gate.ok !== false,
      code: refused.length ? "LQ-OP-REFUSED" : (gate && gate.ok === false ? "LQ-GATE" : null)
    };
  }

  /* §10 monotone: a proposal may not add blocking findings, raise the finding count
     or break a gate that was green. */
  function monotone(before, after) {
    if (!after) return { ok: false, code: "LQ-NO-EVIDENCE", reason: "the sandbox produced no model" };
    var b = before || {}, a = after || {};
    var delta = {
      total: (a.total || 0) - (b.total || 0),
      actionable: (a.actionable || 0) - (b.actionable || 0),
      blocking: (a.blocking || 0) - (b.blocking || 0)
    };
    if (b.gateOk && a.gateOk === false) return { ok: false, code: "LQ-NONMONOTONE", reason: "the gate went red", delta: delta };
    if (delta.blocking > 0) return { ok: false, code: "LQ-NONMONOTONE", reason: "blocking findings increased", delta: delta };
    if (delta.total > 0) return { ok: false, code: "LQ-NONMONOTONE", reason: "the finding count increased", delta: delta };
    return { ok: true, code: null, delta: delta };
  }

  function pipeline(answer, project, opts) {
    opts = opts || {};
    var validated = validate(answer, { taskId: opts.taskId });
    if (!validated.ok) return validated;
    var evidenced = evidence(validated.task, project);
    if (!evidenced.ok) {
      return { ok: false, code: "LQ-EVIDENCE", dropped: evidenced.dropped, problems: [{ path: "findings", why: "no claim cites an existing id" }] };
    }
    var merged = merge(evidenced.kept);
    var task = Object.assign({}, validated.task, { findings: merged.findings });
    var beforeGate = null, beforeQuality = null;
    try { beforeGate = U.Gates.run(project); beforeQuality = qualityOf(beforeGate); } catch (e) { beforeGate = null; }
    var box = sandbox(task, project, opts);
    if (box.ok && !box.quality) {
      // Without the analyzer a proposal cannot be proven monotone, and an unproven
      // improvement is not an improvement.
      return { ok: false, code: "LQ-NO-EVIDENCE", why: "quality analyzer unavailable, monotonicity cannot be proven", task: task };
    }
    if (!box.ok) {
      return { ok: false, code: box.code, task: task, refused: box.refused, applied: box.applied,
        gate: box.gate && { ok: box.gate.ok, refusals: box.gate.refusals } };
    }
    var mono = monotone(
      { total: (beforeQuality || {}).total || 0, actionable: (beforeQuality || {}).actionable || 0, blocking: (beforeQuality || {}).blocking || 0, gateOk: !!(beforeGate && beforeGate.ok) },
      { total: (box.quality || {}).total || 0, actionable: (box.quality || {}).actionable || 0, blocking: (box.quality || {}).blocking || 0, gateOk: !!(box.gate && box.gate.ok) }
    );
    if (!mono.ok) return { ok: false, code: mono.code, reason: mono.reason, delta: mono.delta, task: task, applied: box.applied };
    return {
      ok: true, code: null, task: task, findings: task.findings, merged: merged.merged,
      dropped: evidenced.dropped, rewritten: validated.rewritten,
      sandbox: { applied: box.applied, quality: box.quality, gateOk: box.gate && box.gate.ok },
      delta: mono.delta, requiresConfirm: true
    };
  }

  function opsOf(result) {
    var ops = [];
    arr(result && result.findings).forEach(function (f) {
      f.ops.forEach(function (op) { ops.push(Object.assign({}, clone(op), { finding: f.code })); });
    });
    return ops;
  }

  /* §10 confirm: a human accepts a specific proposal. Without a named human and a
     timestamp there is no receipt, and without a receipt nothing is appended. */
  function confirm(result, acceptance) {
    acceptance = acceptance || {};
    if (!result || !result.ok) return { ok: false, code: "LQ-NO-RESULT" };
    if (!str(acceptance.by) || /^(llm|agent|assistant|machine)$/i.test(str(acceptance.by))) {
      return { ok: false, code: "LQ-CONFIRM-ANON", why: "confirmation needs a named human" };
    }
    if (!/^\d{4}-\d{2}-\d{2}T/.test(str(acceptance.at))) return { ok: false, code: "LQ-CONFIRM-TIME", why: "confirmation needs an ISO timestamp" };
    var ops = opsOf(result).map(function (op) {
      return Object.assign(op, { source: { module: "llm-quality", actor: "llm" }, confirmed: { by: str(acceptance.by), at: str(acceptance.at) } });
    });
    var receipt = {
      schema: RECEIPT, taskId: result.task && result.task.taskId, project: acceptance.projectId || null,
      ops: ops, delta: result.delta || null, by: str(acceptance.by), at: str(acceptance.at)
    };
    receipt.digest = fnv(canonical({ taskId: receipt.taskId, ops: receipt.ops, by: receipt.by, at: receipt.at }));
    return { ok: true, receipt: receipt };
  }

  U.LLMQuality = {
    SCHEMA: SCHEMA, RECEIPT: RECEIPT, LIMITS: LIMITS,
    request: request, validate: validate, evidence: evidence, merge: merge,
    sandbox: sandbox, monotone: monotone, pipeline: pipeline, confirm: confirm, opsOf: opsOf,
    idsOf: idsOf, canonical: canonical, fnv: fnv
  };
})(typeof window !== "undefined" ? window : globalThis);

/* Model candidates — the narrow bridge from a structural composition to the
   modelling tools. A candidate is still not a model: it carries the selected
   problems, their ports, requirements, open questions and gate blockers, but
   never invents equations. The Solver/Stand remains the place where a model is
   actually built and certified. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var M = {};

  M.SCHEMA = "u3ve.model.candidate/1.0";
  M.POLICY_SCHEMA = "u3ve.model.candidate.policy/1.0";

  function str(x) { return x == null ? "" : String(x); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function digest(v) {
    if (U.BasisCore && U.BasisCore.digestOf) return U.BasisCore.digestOf(v);
    if (U.CanonicalJSON && U.FNV1a) return "fnv1a-64:" + U.FNV1a.hex64(U.CanonicalJSON.stringify(v));
    return "";
  }
  function contentForDigest(c) { var x = clone(c); delete x.digest; return x; }
  function reqMapOf(basket) {
    var out = Object.create(null);
    (basket.requirements || []).forEach(function (r) { if (r && r.id) out[r.id] = r; });
    return out;
  }
  function weightFor(composition, id) {
    var m = (composition.members || []).filter(function (x) { return x.id === id; })[0];
    return m && m.weights ? clone(m.weights) : null;
  }
  function memberOf(inst, basket, composition, reqMap) {
    var pos = inst.positioning || {};
    var qs = pos.questions && pos.questions.questions || [];
    return {
      id: inst.id,
      title: inst.title || "",
      nodeId: inst.canonical && inst.canonical.nodeId || "",
      block: inst.canonical && inst.canonical.block || "",
      layer: inst.canonical && inst.canonical.layer || "",
      mr: inst.gates && inst.gates.mr || "MR-0",
      modelable: inst.modelable !== false,
      weights: weightFor(composition, inst.id),
      ports: clone(inst.ports || []),
      requirements: (inst.requirements || []).map(function (id) { return clone(reqMap[id] || { id: id }); }),
      questions: qs.slice(0, 12).map(function (q) { return { id: q.id, priority: q.priority, text: q.text, target: q.target }; }),
      blockers: ((inst.gates && inst.gates.items) || []).filter(function (g) { return g && g.status === "fail"; }).map(function (g) { return { code: g.code, message: g.message }; })
    };
  }
  function portsOf(members) {
    var inputs = [], outputs = [], parameters = [], conflicts = [], seen = Object.create(null);
    members.forEach(function (m) {
      (m.ports || []).forEach(function (p) {
        var symbol = str(p.symbol);
        var row = { ownerId: m.id, symbol: symbol, name: p.name || "", unit: p.unit || "", direction: p.direction || "", scale: p.scale || "", value: p.value == null ? null : p.value, bounds: clone(p.bounds || null) };
        if (p.direction === "in") inputs.push(row);
        else if (p.direction === "out") outputs.push(row);
        else parameters.push(row);
        if (symbol && seen[symbol]) {
          if (seen[symbol].unit !== row.unit || seen[symbol].direction !== row.direction) conflicts.push({ symbol: symbol, a: seen[symbol], b: row });
        } else if (symbol) seen[symbol] = row;
      });
    });
    return { inputs: inputs, outputs: outputs, parameters: parameters, conflicts: conflicts };
  }
  function candidateOf(component, basket, composition, reqMap) {
    var byId = Object.create(null);
    (basket.instances || []).forEach(function (i) { byId[i.id] = i; });
    var members = component.members.map(function (id) { return byId[id]; }).filter(Boolean).map(function (inst) { return memberOf(inst, basket, composition, reqMap); });
    var ports = portsOf(members);
    var requirements = [];
    var questions = [];
    members.forEach(function (m) {
      requirements = requirements.concat(m.requirements);
      questions = questions.concat(m.questions);
    });
    return {
      id: component.id,
      status: "candidate-model",
      proof: "structural-only",
      members: members,
      edges: clone(component.edges || []),
      ports: ports,
      requirements: requirements,
      questions: questions.slice(0, 24),
      blockers: members.reduce(function (a, m) { return a.concat((m.blockers || []).map(function (b) { return { memberId: m.id, code: b.code, message: b.message }; })); }, []),
      modelDrafts: members.map(function (m) { return { memberId: m.id, text: U.BasisCore.solverText(basket, byId[m.id]) }; }),
      note: "Структурный кандидат: связи и порты согласованы, уравнения не построены."
    };
  }

  M.build = function (basket, opts) {
    opts = opts || {};
    var C = U.BasisCore, CP = U.BasisComposition;
    if (!basket || !C || !CP) return fail("E-CANDIDATE", "Нужны BasisCore и BasisComposition");
    var cr = opts.composition ? { ok: true, composition: opts.composition } : CP.build(basket, opts);
    if (!cr.ok) return cr;
    var composition = cr.composition;
    var reqMap = reqMapOf(basket);
    var candidates = (composition.components || []).map(function (c) { return candidateOf(c, basket, composition, reqMap); });
    var out = {
      schema: M.SCHEMA,
      policy: {
        schema: M.POLICY_SCHEMA,
        source: "u3ve.basis.composition/1.0",
        structuralOnly: true,
        minMaturity: composition.policy && composition.policy.minMaturity || "MR-2",
        note: "Кандидат — вход в моделирование, не модель и не сертификат."
      },
      composition: { schema: composition.schema, digest: composition.digest },
      candidates: candidates,
      summary: {
        candidates: candidates.length,
        members: uniq(candidates.reduce(function (a, c) { return a.concat(c.members.map(function (m) { return m.id; })); }, [])).length,
        ports: candidates.reduce(function (a, c) { return a + c.ports.inputs.length + c.ports.outputs.length; }, 0),
        conflicts: candidates.reduce(function (a, c) { return a + c.ports.conflicts.length; }, 0),
        blockers: candidates.reduce(function (a, c) { return a + c.blockers.length; }, 0)
      },
      digest: ""
    };
    out.digest = digest(contentForDigest(out));
    return ok({ candidates: out });
  };

  M.validate = function (out) {
    var errors = [];
    if (!out || typeof out !== "object") return { ok: false, errors: ["candidates is not an object"] };
    if (out.schema !== M.SCHEMA) errors.push("schema must be " + M.SCHEMA);
    if (!out.policy || out.policy.schema !== M.POLICY_SCHEMA) errors.push("policy is missing");
    if (!Array.isArray(out.candidates)) errors.push("candidates must be an array");
    (out.candidates || []).forEach(function (c) {
      if (!c || !Array.isArray(c.members) || c.members.length < 2) errors.push("a candidate needs at least two members");
      if (c && c.proof !== "structural-only") errors.push("candidate proof must be structural-only");
      if (c && c.status !== "candidate-model") errors.push("candidate status must be candidate-model");
    });
    if (out.digest && out.digest !== digest(contentForDigest(out))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  M.summary = function (out) {
    if (!out) return null;
    return {
      schema: out.schema, digest: out.digest,
      candidates: out.summary.candidates,
      members: out.summary.members,
      ports: out.summary.ports,
      conflicts: out.summary.conflicts,
      blockers: out.summary.blockers,
      minMaturity: out.policy && out.policy.minMaturity
    };
  };

  M.toMarkdown = function (out) {
    if (!out) return "";
    var L = ["# Кандидаты в модель", "", "- Схема: `" + out.schema + "`", "- Дайджест: `" + out.digest + "`", ""];
    (out.candidates || []).forEach(function (c) {
      L.push("## " + c.id);
      L.push("");
      L.push("- члены: " + c.members.map(function (m) { return m.id; }).join(", "));
      L.push("- MR: " + c.members.map(function (m) { return m.mr; }).join(", "));
      L.push("- входов / выходов: " + c.ports.inputs.length + " / " + c.ports.outputs.length);
      L.push("- блокеров: " + c.blockers.length);
      L.push("- " + c.note);
      L.push("");
    });
    if (!(out.candidates || []).length) L.push("- Нет кандидатов: сначала нужны сильные типизированные связи и MR-2+.");
    return L.join("\n");
  };

  U.BasisCandidate = M;
  if (typeof module !== "undefined" && module.exports) module.exports = M;
})(typeof window !== "undefined" ? window : globalThis);

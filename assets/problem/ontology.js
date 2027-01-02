/* Canonical problem atlas + enterprise problem portfolio schemas.
   Two layers, never merged:
     - u3ve.problem-atlas/1.0     immutable universal nodes (from the atlas export)
     - u3ve.problem-portfolio/1.0 enterprise instances that point at them
   An enterprise instance may align to several canonical nodes and a canonical
   node may be used by many instances.  The canonical node is never edited. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var ATLAS_SCHEMA = "u3ve.problem-atlas/1.0";
  var PORTFOLIO_SCHEMA = "u3ve.problem-portfolio/1.0";
  var LAYERS = ["physical", "technological", "information", "organizational", "economic",
                "regulatory", "social", "risk", "meta"];
  var KINDS = { root: 1, block: 1, domain: 1, section: 1, problem: 1 };
  var STATES = { solved: 1, solving: 1, open: 1, unknown: 1 };
  var INSTANCE_STATUS = { proposed: 1, confirmed: 1, rejected: 1, deferred: 1, "needs-evidence": 1 };
  var MATH_READINESS = { "MR-0": 1, "MR-1": 1, "MR-2": 1, "MR-3": 1, "MR-BLOCKED": 1 };
  /* An alignment is a reified mapping edge, not a field on the instance.
     A node may be an instance of several canonical nodes, a bundle may be
     SPLITS into sub-problems, and a missing node becomes an explicit proposal. */
  var MAPPING_TYPES = { INSTANCE_OF: 1, PARTIAL_MATCH: 1, AGGREGATES: 1, SPLITS: 1, NEW_NODE_PROPOSAL: 1 };
  var PROFILE = {
    similarity: { min: 0, max: 1, label: "сходство с узлом", kind: "quality" },
    applicability: { min: 0, max: 10, label: "применимость", kind: "profile" },
    importance: { min: 0, max: 10, label: "значимость", kind: "profile" },
    impact: { min: 0, max: 10, label: "тяжесть последствий", kind: "profile" },
    urgency: { min: 0, max: 10, label: "срочность", kind: "profile" },
    frequency: { min: 0, max: 10, label: "частота", kind: "profile" },
    confidence: { min: 0, max: 10, label: "уверенность в оценке", kind: "meta" },
    coverage: { min: 0, max: 10, label: "полнота сведений", kind: "meta" }
  };
  var PROFILE_FIELDS = Object.keys(PROFILE);
  var DEFAULT_WEIGHTS = {
    importance: 0.25, impact: 0.20, urgency: 0.20, frequency: 0.15, applicability: 0.20
  };

  function nowIso(clock) {
    if (clock && typeof clock.now === "function") {
      var t = Number(clock.now());
      if (isFinite(t)) return new Date(t * 1000).toISOString();
    }
    return "";
  }
  function hashId(prefix, text) {
    var h = 2166136261, s = String(text == null ? "" : text);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return prefix + "-" + (h >>> 0).toString(36);
  }
  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function uniq(a) {
    var seen = Object.create(null), out = [];
    arr(a).forEach(function (x) { if (x != null && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }
  function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }
  function layerOf(v) {
    var s = str(v).toLowerCase();
    if (LAYERS.indexOf(s) >= 0) return s;
    if (/tech|техн/.test(s)) return "technological";
    if (/core|физ|phys/.test(s)) return "physical";
    if (/law|регул|regul/.test(s)) return "regulatory";
    if (/comm|орг|org|econ|эконом/.test(s)) return "organizational";
    if (/metric|data|информ/.test(s)) return "information";
    if (/dark|risk|риск/.test(s)) return "risk";
    return "meta";
  }

  function normalizeNode(raw, seq) {
    raw = raw || {};
    var id = str(raw.id || raw.i || ("atlas-" + seq));
    var kind = KINDS[raw.kind] ? raw.kind : (raw.kind === "task" ? "problem" : "section");
    return {
      id: id,
      title: str(raw.title || raw.l),
      kind: kind,
      layer: layerOf(raw.layer || raw.y),
      criticality: clamp(num(raw.criticality, 0), 0, 5),
      trl: raw.trl == null || raw.trl === "" ? null : clamp(num(raw.trl, 0), 0, 9),
      depth: Math.max(0, num(raw.depth, 0)),
      time: str(raw.time != null ? raw.time : raw.ts),
      scale: raw.scale == null ? null : raw.scale,
      parent: raw.parent == null ? null : str(raw.parent),
      path: arr(raw.path).map(str),
      tags: uniq(arr(raw.tags).map(str)),
      tools: uniq(arr(raw.tools).map(str)),
      protocols: uniq(arr(raw.protocols || raw.proto).map(str)),
      regulatory: uniq(arr(raw.regulatory || raw.reg).map(str)),
      problem: str(raw.problem || raw.prob),
      inputs: uniq(arr(raw.inputs || raw.inp).map(str)),
      outputs: uniq(arr(raw.outputs || raw.out).map(str)),
      constraints: uniq(arr(raw.constraints || raw.cons).map(str)),
      failureModes: uniq(arr(raw.failureModes || raw.fail).map(str)),
      metrics: uniq(arr(raw.metrics || raw.metr).map(str)),
      state: STATES[raw.state] ? raw.state : "unknown",
      math: {
        summary: str((raw.math && raw.math.summary) || ""),
        items: Math.max(0, num(raw.math && raw.math.items, 0)),
        titles: arr(raw.math && raw.math.titles).map(str)
      },
      evidence: arr(raw.evidence).map(function (e) {
        e = isObj(e) ? e : { title: str(e) };
        return { kind: str(e.kind || "reference"), title: str(e.title), url: str(e.url) };
      }).filter(function (e) { return e.title; }),
      roles: uniq(arr(raw.roles).map(str)),
      children: uniq(arr(raw.children).map(str)),
      version: num(raw.version, 1)
    };
  }

  function validateAtlas(atlas) {
    var d = [];
    function add(code, severity, msg, field) { d.push({ code: code, severity: severity, message: msg, field: field || "" }); }
    if (!isObj(atlas)) { add("P-01", "error", "Atlas export is not an object", "atlas"); return { ok: false, diagnostics: d }; }
    if (atlas.schema !== ATLAS_SCHEMA) add("P-02", "error", "Atlas schema must be " + ATLAS_SCHEMA, "schema");
    if (!Array.isArray(atlas.nodes)) { add("P-03", "error", "Atlas.nodes must be an array", "nodes"); return { ok: false, diagnostics: d }; }
    var ids = Object.create(null);
    atlas.nodes.forEach(function (n, i) {
      var id = str(n && n.id);
      if (!id) add("P-04", "error", "Node " + i + " has no id", "nodes[" + i + "].id");
      else if (ids[id]) add("P-05", "error", "Duplicate node id: " + id, "nodes[" + i + "].id");
      else ids[id] = 1;
      if (n && !KINDS[n.kind]) add("P-06", "warning", "Unknown node kind: " + n.kind, "nodes[" + i + "].kind");
      if (n && LAYERS.indexOf(n.layer) < 0) add("P-07", "warning", "Unknown layer: " + n.layer, "nodes[" + i + "].layer");
    });
    atlas.nodes.forEach(function (n, i) {
      if (n.parent && !ids[n.parent]) add("P-08", "warning", "Parent does not exist: " + n.parent, "nodes[" + i + "].parent");
      arr(n.children).forEach(function (c) {
        if (!ids[c]) add("P-09", "warning", "Child does not exist: " + c, "nodes[" + i + "].children");
      });
    });
    arr(atlas.links).forEach(function (l, i) {
      if (!ids[l.source] || !ids[l.target]) add("P-10", "warning", "Link endpoint missing at index " + i, "links[" + i + "]");
      if (l.source === l.target) add("P-11", "warning", "Self link at index " + i, "links[" + i + "]");
    });
    var errors = d.filter(function (x) { return x.severity === "error"; }).length;
    return { ok: errors === 0, diagnostics: d, errors: errors };
  }

  function buildIndex(atlas) {
    var nodes = arr(atlas && atlas.nodes).map(normalizeNode);
    var byId = Object.create(null), children = Object.create(null), parents = Object.create(null);
    nodes.forEach(function (n) { byId[n.id] = n; children[n.id] = []; parents[n.id] = []; });
    nodes.forEach(function (n) {
      if (n.parent && byId[n.parent]) {
        children[n.parent].push(n.id);
        parents[n.id].push(n.parent);
      }
      n.children.forEach(function (c) { if (byId[c] && children[n.id].indexOf(c) < 0) children[n.id].push(c); });
    });
    var adjacency = Object.create(null);
    nodes.forEach(function (n) { adjacency[n.id] = []; });
    arr(atlas && atlas.links).forEach(function (l) {
      if (!byId[l.source] || !byId[l.target] || l.source === l.target) return;
      var w = clamp(num(l.weight, 0), 0, 1);
      adjacency[l.source].push({ id: l.target, weight: w, kind: str(l.kind || "affinity"), direction: "out" });
      adjacency[l.target].push({ id: l.source, weight: w, kind: str(l.kind || "affinity"), direction: "in" });
    });
    Object.keys(adjacency).forEach(function (id) {
      adjacency[id].sort(function (a, b) { return b.weight - a.weight; });
    });
    var layers = Object.create(null), kinds = Object.create(null);
    nodes.forEach(function (n) { layers[n.layer] = (layers[n.layer] || 0) + 1; kinds[n.kind] = (kinds[n.kind] || 0) + 1; });
    return {
      schema: ATLAS_SCHEMA, source: (atlas && atlas.source) || {}, roots: arr(atlas && atlas.roots),
      nodes: nodes, byId: byId, children: children, parents: parents, adjacency: adjacency,
      links: arr(atlas && atlas.links).slice(),
      stats: { nodes: nodes.length, problems: kinds.problem || 0, links: arr(atlas && atlas.links).length, layers: layers, kinds: kinds }
    };
  }

  function lineage(index, id) {
    var out = [], seen = Object.create(null), cur = id;
    while (cur && index.byId[cur] && !seen[cur]) { seen[cur] = 1; out.push(cur); cur = index.byId[cur].parent; }
    return out;
  }
  function ancestorIds(index, id) { return lineage(index, id).slice(1); }
  function descendants(index, id) {
    var out = [], stack = arr(index.children[id]).slice(), seen = Object.create(null);
    while (stack.length) {
      var x = stack.pop();
      if (seen[x] || !index.byId[x]) continue;
      seen[x] = 1; out.push(x); stack = stack.concat(index.children[x] || []);
    }
    return out;
  }
  function depthDistance(index, a, b) {
    if (a === b) return 0;
    var la = lineage(index, a), lb = lineage(index, b);
    for (var i = 0; i < la.length; i++) {
      var j = lb.indexOf(la[i]);
      if (j >= 0) return i + j;
    }
    return 99;
  }

  function validateProfile(profile) {
    var out = {}, errors = [];
    PROFILE_FIELDS.forEach(function (k) {
      var spec = PROFILE[k], v = profile == null ? undefined : profile[k];
      if (v == null || v === "") { out[k] = 0; return; }
      var n = Number(v);
      if (!isFinite(n)) { errors.push(k + " is not numeric"); out[k] = 0; return; }
      if (n < spec.min || n > spec.max) errors.push(k + " is outside [" + spec.min + "," + spec.max + "]");
      out[k] = clamp(n, spec.min, spec.max);
    });
    return { ok: errors.length === 0, profile: out, errors: errors };
  }

  function enterpriseProfile(input) {
    input = input || {};
    return {
      name: str(input.name || ""),
      domain: str(input.domain || ""),
      scale: str(input.scale || ""),
      assets: uniq(arr(input.assets).map(str)),
      processes: uniq(arr(input.processes).map(str)),
      divisions: uniq(arr(input.divisions).map(str)),
      dataSources: uniq(arr(input.dataSources).map(str)),
      constraints: uniq(arr(input.constraints).map(str)),
      notes: str(input.notes || "")
    };
  }

  function createPortfolio(meta) {
    meta = meta || {};
    var ts = nowIso(meta.clock) || str(meta.at) || "";
    var title = str(meta.title || "Портфель проблем предприятия");
    return {
      schema: PORTFOLIO_SCHEMA,
      id: str(meta.id || hashId("pf", title + "|" + (meta.enterprise || "") + "|" + ts)),
      title: title,
      enterprise: str(meta.enterprise || ""),
      scope: str(meta.scope || ""),
      createdAt: ts,
      updatedAt: ts,
      ontology: {
        atlasId: str(meta.atlasId || "atlas.emd.energy"),
        version: str(meta.version || "1.0"),
        source: str(meta.source || "https://atlas.emd.energy/")
      },
      basis: {
        schema: "u3ve.problem-basis-space/1.0",
        id: str(meta.basisId || hashId("pbs", title + "|" + (meta.enterprise || "") + "|" + ts)),
        version: "0.1",
        ontology: "POCS-0.1",
        createdAt: ts,
        frozen: false,
        note: "PBS — конкретный базис предприятия; POCS — его координатная онтология."
      },
      profile: enterpriseProfile(meta.profile || { name: meta.enterprise }),
      instances: [],
      alignments: [],
      relations: [],
      decisions: [],
      rejectedNodes: [],
      deferredNodes: [],
      proposals: [],
      revalidation: [],
      atlasPins: {},
      trace: { models: [], requirements: [], components: [], tests: [], scenarios: [] },
      journal: []
    };
  }

  function newInstance(input, opts) {
    input = input || {}; opts = opts || {};
    var ts = nowIso(opts.clock) || str(input.at) || "";
    var title = str(input.title || "Проблема предприятия");
    var p = validateProfile(input.profile || {}).profile;
    var node = input.node || null;
    var canonical = uniq(arr(input.canonicalNodeIds).map(str));
    if (node && node.id && canonical.indexOf(node.id) < 0) canonical.push(node.id);
    var mr = input.mathReadiness;
    if (!mr && node && node.math && num(node.math.items, 0) > 0) mr = "MR-2";
    return {
      id: str(input.id || hashId("ep", title + "|" + (input.scope || "") + "|" + ts)),
      title: title,
      statement: str(input.statement || ""),
      scope: str(input.scope || ""),
      deviation: str(input.deviation || ""),
      profile: p,
      layer: LAYERS.indexOf(input.layer) >= 0 ? input.layer : "technological",
      layers: uniq(arr(input.layers).concat(input.layer ? [input.layer] : [])).filter(function (x) { return LAYERS.indexOf(x) >= 0; }),
      status: INSTANCE_STATUS[input.status] ? input.status : "proposed",
      mathReadiness: MATH_READINESS[mr] ? mr : "MR-0",
      mathNeeds: {
        variables: uniq(arr(input.mathNeeds && input.mathNeeds.variables).map(str)),
        data: uniq(arr(input.mathNeeds && input.mathNeeds.data).map(str)),
        models: uniq(arr(input.mathNeeds && input.mathNeeds.models).map(str))
      },
      evidence: arr(input.evidence).map(function (e) {
        e = isObj(e) ? e : { title: str(e) };
        return { id: str(e.id), kind: str(e.kind || "note"), title: str(e.title), url: str(e.url), note: str(e.note), strength: num(e.strength, 0.5) };
      }).filter(function (e) { return e.title || e.note; }),
      fingerprint: input.fingerprint || (node && PS.Basis ? PS.Basis.fingerprint(node) : null),
      basis: input.basis || (node && PS.Basis ? PS.Basis.of(node) : null),
      basisTime: input.basisTime == null || input.basisTime === "" ? null : clamp(num(input.basisTime, 0), 0, 11),
      pocs: input.pocs && isObj(input.pocs) ? JSON.parse(JSON.stringify(input.pocs)) : null,
      pfsae: input.pfsae && isObj(input.pfsae) ? JSON.parse(JSON.stringify(input.pfsae)) : null,
      ftp: input.ftp && isObj(input.ftp) ? JSON.parse(JSON.stringify(input.ftp)) : null,
      irrelevant: uniq(arr(input.irrelevant).map(str)),
      origin: str(input.origin || "engineer"),
      canonicalNodeIds: canonical,
      createdAt: ts,
      updatedAt: ts,
      version: 1
    };
  }

  function newAlignment(input, opts) {
    input = input || {}; opts = opts || {};
    var ts = nowIso(opts.clock) || str(input.at) || "";
    return {
      id: str(input.id || hashId("al", (input.instanceId || "") + "|" + (input.canonicalNodeId || "") + "|" + ts)),
      instanceId: str(input.instanceId || ""),
      canonicalNodeId: str(input.canonicalNodeId || ""),
      similarity: clamp(num(input.similarity, 0), 0, 1),
      status: ["proposed", "confirmed", "rejected"].indexOf(input.status) >= 0 ? input.status : "proposed",
      method: str(input.method || "engineer"),
      rationale: str(input.rationale || ""),
      deviation: str(input.deviation || ""),
      evidence: arr(input.evidence).slice(),
      components: isObj(input.components) ? input.components : {},
      facets: isObj(input.facets) ? input.facets : {},
      mappingType: MAPPING_TYPES[input.mappingType] ? input.mappingType : "INSTANCE_OF",
      atlasVersion: str(input.atlasVersion || ""),
      nodeHash: str(input.nodeHash || ""),
      scope: str(input.scope || ""),
      diagnostics: arr(input.diagnostics).slice(),
      at: ts
    };
  }

  function validatePortfolio(pf, atlasIndex) {
    var d = [];
    function add(code, severity, msg, field, id) { d.push({ code: code, severity: severity, message: msg, field: field || "", id: id || "" }); }
    if (!isObj(pf)) { add("P-01", "error", "Portfolio is not an object", "portfolio"); return { ok: false, diagnostics: d }; }
    if (pf.schema !== PORTFOLIO_SCHEMA) add("P-02", "error", "Portfolio schema must be " + PORTFOLIO_SCHEMA, "schema");
    if (!Array.isArray(pf.instances)) { add("P-03", "error", "Portfolio.instances must be an array", "instances"); return { ok: false, diagnostics: d }; }
    var ids = Object.create(null), canonicalIds = Object.create(null);
    pf.instances.forEach(function (x, i) {
      if (!x.id) add("P-04", "error", "Instance " + i + " has no id", "instances[" + i + "].id");
      else if (ids[x.id]) add("P-05", "error", "Duplicate instance id: " + x.id, "instances[" + i + "].id");
      else ids[x.id] = 1;
      if (!INSTANCE_STATUS[x.status]) add("P-06", "error", "Unknown instance status: " + x.status, "instances[" + i + "].status", x.id);
      if (!MATH_READINESS[x.mathReadiness]) add("P-07", "error", "Unknown math readiness: " + x.mathReadiness, "instances[" + i + "].mathReadiness", x.id);
      var pv = validateProfile(x.profile || {});
      if (!pv.ok) pv.errors.forEach(function (e) { add("P-08", "error", "Profile: " + e, "instances[" + i + "].profile", x.id); });
      if (!x.title) add("P-09", "warning", "Instance has no title", "instances[" + i + "].title", x.id);
      if (x.basis != null && !isObj(x.basis)) add("P-20", "warning", "Basis must be an object", "instances[" + i + "].basis", x.id);
      if (x.basisTime != null && (Number(x.basisTime) < 0 || Number(x.basisTime) > 11)) add("P-21", "error", "Basis time must be in [0,11]", "instances[" + i + "].basisTime", x.id);
      if (x.irrelevant != null && !Array.isArray(x.irrelevant)) add("P-22", "error", "irrelevant must be an array", "instances[" + i + "].irrelevant", x.id);
      if (x.pocs != null && PS.POCS) {
        var pocsV = PS.POCS.validate(x.pocs.coordinates || {});
        pocsV.errors.forEach(function (e) { add("P-30", "error", "POCS: " + e, "instances[" + i + "].pocs", x.id); });
        pocsV.warnings.forEach(function (e) { add("P-31", "warning", "POCS: " + e, "instances[" + i + "].pocs", x.id); });
      }
      if (x.pfsae != null && PS.PFSAE) {
        var pfsV = PS.PFSAE.validatePatch(x.pfsae);
        pfsV.errors.forEach(function (e) { add("P-32", "error", "PFSAE: " + e, "instances[" + i + "].pfsae", x.id); });
        pfsV.warnings.forEach(function (e) { add("P-33", "warning", "PFSAE: " + e, "instances[" + i + "].pfsae", x.id); });
      }
      arr(x.canonicalNodeIds).forEach(function (cid) {
        canonicalIds[cid] = (canonicalIds[cid] || 0) + 1;
        if (atlasIndex && !atlasIndex.byId[cid]) add("P-10", "error", "Canonical node not in atlas: " + cid, "instances[" + i + "].canonicalNodeIds", x.id);
      });
    });
    var alignments = arr(pf.alignments);
    alignments.forEach(function (a, i) {
      if (!a.id) add("P-11", "error", "Alignment " + i + " has no id", "alignments[" + i + "].id");
      if (!ids[a.instanceId]) add("P-12", "error", "Alignment instance does not exist: " + a.instanceId, "alignments[" + i + "].instanceId");
      if (!a.canonicalNodeId) add("P-13", "error", "Alignment canonicalNodeId is required", "alignments[" + i + "].canonicalNodeId");
      else if (atlasIndex && !atlasIndex.byId[a.canonicalNodeId]) add("P-14", "error", "Alignment canonical node not in atlas: " + a.canonicalNodeId, "alignments[" + i + "].canonicalNodeId");
      if (a.similarity != null && (Number(a.similarity) < 0 || Number(a.similarity) > 1)) add("P-15", "error", "Alignment similarity must be in [0,1]", "alignments[" + i + "].similarity");
      if (["proposed", "confirmed", "rejected"].indexOf(a.status) < 0) add("P-16", "error", "Unknown alignment status: " + a.status, "alignments[" + i + "].status");
      if (a.mappingType != null && !MAPPING_TYPES[a.mappingType]) add("P-26", "error", "Unknown mapping type: " + a.mappingType, "alignments[" + i + "].mappingType");
      if (a.facets != null && !isObj(a.facets)) add("P-27", "error", "Alignment facets must be an object", "alignments[" + i + "].facets");
    });
    arr(pf.proposals).forEach(function (p, i) {
      if (!p.title) add("P-28", "warning", "Proposal has no title", "proposals[" + i + "].title");
      if (!p.status) add("P-29", "warning", "Proposal has no status", "proposals[" + i + "].status");
    });
    var rels = arr(pf.relations);
    rels.forEach(function (r, i) {
      var rv = PS.Relations.validate(r, ids);
      rv.errors.forEach(function (e) { add("P-17", "error", "Relation: " + e, "relations[" + i + "]", r.id); });
      rv.warnings.forEach(function (e) { add("P-18", "warning", "Relation: " + e, "relations[" + i + "]", r.id); });
    });
    arr(pf.rejectedNodes).forEach(function (r, i) {
      if (!r.node) add("P-23", "warning", "Rejected node record has no node id", "rejectedNodes[" + i + "].node");
      else if (atlasIndex && !atlasIndex.byId[r.node]) add("P-24", "warning", "Rejected node is not in the atlas: " + r.node, "rejectedNodes[" + i + "].node");
    });
    arr(pf.deferredNodes).forEach(function (r, i) {
      if (!r.node) add("P-25", "warning", "Deferred node record has no node id", "deferredNodes[" + i + "].node");
    });
    var combos = Object.create(null);
    pf.instances.forEach(function (x) {
      if (x.status === "rejected") return;
      arr(x.canonicalNodeIds).forEach(function (cid) {
        var key = cid + "|" + str(x.scope).toLowerCase();
        if (combos[key]) add("P-19", "warning", "Possible duplicate: another instance points at " + cid + " with the same scope", "instances", x.id);
        else combos[key] = x.id;
      });
    });
    var errors = d.filter(function (x) { return x.severity === "error"; }).length;
    return { ok: errors === 0, diagnostics: d, errors: errors, canonicalUsage: canonicalIds };
  }

  PS.Ontology = {
    ATLAS_SCHEMA: ATLAS_SCHEMA, PORTFOLIO_SCHEMA: PORTFOLIO_SCHEMA, LAYERS: LAYERS, KINDS: KINDS,
    STATES: STATES, INSTANCE_STATUS: INSTANCE_STATUS, MATH_READINESS: MATH_READINESS, MAPPING_TYPES: MAPPING_TYPES,
    PROFILE: PROFILE, PROFILE_FIELDS: PROFILE_FIELDS, DEFAULT_WEIGHTS: DEFAULT_WEIGHTS, enterpriseProfile: enterpriseProfile,
    nowIso: nowIso, hashId: hashId, normalizeNode: normalizeNode, validateAtlas: validateAtlas,
    buildIndex: buildIndex, lineage: lineage, ancestorIds: ancestorIds, descendants: descendants,
    depthDistance: depthDistance, validateProfile: validateProfile, createPortfolio: createPortfolio,
    newInstance: newInstance, newAlignment: newAlignment, validatePortfolio: validatePortfolio
  };
})(typeof window !== "undefined" ? window : globalThis);

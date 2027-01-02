/* IRMI P0.2 — Reality Record: 8 dimensions + 2 transversals. Pure. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var SCHEMA = "irmi.reality/0.2";
  var STATUS = ["confirmed", "measured", "observed", "reported", "hypothesis", "inferred", "untyped", "unknown"];
  var W = { confirmed: 1, measured: 1, observed: 1, reported: 0.7, hypothesis: 0.4, inferred: 0.4, untyped: 0.2, unknown: 0 };
  var DIMS = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"];
  var DIMNAME = { D1: "сущности и роли", D2: "качества и состояния", D3: "отношения и структура", D4: "время и динамика", D5: "причины и механизмы", D6: "возможность и модальность", D7: "цели, функции, нормы", D8: "эпистемика", X1: "граница, среда, масштаб", X2: "противоречия и развитие" };
  var TIME = ["unknown", "none", "static", "discrete", "continuous", "hybrid"];
  var KIND = ["ENTITY", "PROCESS", "EVENT", "AGENT", "ARTIFACT", "RESOURCE"];
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function num(v) { return v == null || v === "" ? null : (isFinite(Number(v)) ? Number(v) : null); }
  function uid(p, a) { return p + (a.length + 1); }
  function st(s) { return STATUS.indexOf(s) >= 0 ? s : "unknown"; }
  function w(s) { return W[st(s)] || 0; }
  function cov(n, k) { return n ? Math.min(1, n / (k || 2)) : 0; }
  function level(items, k) { var a = arr(items); if (!a.length) return 0; var sum = a.reduce(function (s, x) { return s + w(x.status || x.evidence); }, 0); return Math.round((sum / a.length) * cov(a.length, k) * 100) / 100; }
  function newRecord(meta) {
    meta = meta || {};
    return { schema: SCHEMA, id: str(meta.id || "rec-1"), title: str(meta.title || ""), lang: str(meta.lang || "ru"),
      source: { kind: str(meta.kind || "manual"), ref: meta.ref == null ? null : str(meta.ref), generated: null, notes: [] },
      boundary: { scope: "", within: [], environment: [], levels: [], spatial: false, note: "" },
      entities: [], states: [], relations: [], causes: [], interventions: [], scenarios: [], norms: [], goals: [],
      time: { kind: "unknown", horizon: "", resolution: "", scales: [], data_kind: null, note: "" },
      epistemics: { data: [], uncertainty: [], observer: "", trl: null, risks: [], antithesis: [] },
      contradictions: [], confirmations: { assumptions: {}, models: { built: [], validated: [], context: [] } }, unknowns: [], ledger: [] };
  }
  function fromAtlasNode(n) {
    n = n || {}; var rec = newRecord({ id: "atlas:" + (n.id || n.i || "node"), title: n.title || n.l || "", kind: "atlas", ref: n.id || n.i });
    rec.atlas = { node: str(n.id || n.i), layer: str(n.layer), kind: str(n.kind), parent: str(n.parent), scale: str(n.scale), criticality: n.criticality == null ? null : Number(n.criticality), trl: n.trl == null ? null : Number(n.trl) };
    rec.boundary.scope = str(n.scale || n.level || ""); rec.boundary.note = str(n.block || n.path || ""); rec.boundary.spatial = !!n.spatial;
    var root = uid("e", rec.entities); rec.entities.push({ id: root, label: rec.title || "система", kind: "ENTITY", roles: ["system"], status: "reported", src: "atlas:title" });
    var rawMath = n.math || n.items, math = arr(rawMath), times = {}, uncs = {};
    if (rawMath && !Array.isArray(rawMath) && typeof rawMath === "object") {
      if (Array.isArray(rawMath.items)) math = rawMath.items;
      else {
        var titles = arr(rawMath.titles), count = Number(rawMath.items) || titles.length;
        math = titles.slice(0, Math.max(titles.length, count)).map(function (t) { return { title: t, m: [] }; });
      }
    }
    math.forEach(function (it, i) {
      var m = arr(it.m), tm = m[1] || "unknown", un = m[2] || "unknown", tex = str(it.tex || it.title);
      times[tm] = (times[tm] || 0) + 1; if (un !== "unknown") uncs[un] = (uncs[un] || 0) + 1;
      var lhs = (tex.split(/<=|>=|\\le|\\ge|\\leq|\\geq|=|\\min|\\max/)[0] || "").replace(/\\/g, "").replace(/[{}]/g, "").trim().slice(0, 40);
      var sid = uid("s", rec.states); rec.states.push({ id: sid, label: it.title || lhs || "величина " + (i + 1), of: root, variable: lhs || null, scale: "numeric", unit: it.unit || null, value: null, t: tm === "static" || tm === "none" ? { kind: tm } : (tm === "unknown" ? null : { kind: tm }), status: "reported", src: "atlas:math" });
      var norm = /\\le|\\ge|<=|>=/.test(tex);
      rec.relations.push({ id: uid("r", rec.relations), kind: norm ? "CONSTRAINT" : (/\\min|\\max|\\arg/.test(tex) ? "MECHANISM" : "DEFINITION"), from: root, to: sid, sign: 0, time: tm, status: "reported", src: "atlas:math", note: tex.slice(0, 160), nonlinear: false });
      if (norm) { var mm = tex.match(/(.*?)\s*(?:\\le|\\leq|\\ge|\\geq|<=|>=)\s*([0-9]+(?:[.,][0-9]+)?)/); if (mm) rec.norms.push({ id: uid("n", rec.norms), variable: sid, variable_name: (mm[1].match(/[A-Za-z](?:_\{?[A-Za-z0-9]+\}?)?/) || [null])[0], op: /\\ge|>=/.test(tex) ? ">=" : "<=", value: num(mm[2].replace(",", ".")), unit: null, deontic: "must", issuer: "formula", status: "reported", src: "atlas:math", critical: false }); }
    });
    arr(n.series).slice(0, 8).forEach(function (s, i) { rec.epistemics.data.push({ id: "d" + (i + 1), series: typeof s === "string" ? s : str(s.id || s.title), coverage: null, unit: null, status: "reported", src: "atlas:series" }); });
    arr(n.evidence).slice(0, 8).forEach(function (e) { if (e && (e.title || e.series)) rec.epistemics.data.push({ id: "d" + (rec.epistemics.data.length + 1), series: str(e.title || e.series), coverage: null, unit: null, status: "reported", src: "atlas:evidence" }); });
    var tk = Object.keys(times).sort(function (a, b) { return times[b] - times[a] || a.localeCompare(b); })[0];
    rec.time.kind = tk && TIME.indexOf(tk) >= 0 ? tk : (rec.epistemics.data.length ? "discrete" : "unknown");
    rec.time.data_kind = rec.epistemics.data.length ? "discrete" : null;
    rec.time.note = math.length ? "класс времени из формул: " + Object.keys(times).sort().map(function (k) { return k + "=" + times[k]; }).join(", ") : "формул нет";
    if (n.prob || n.problem) rec.goals.push({ id: uid("g", rec.goals), phrase: str(n.prob || n.problem).slice(0, 220), variable: null, direction: null, target: null, horizon: "", stakeholder: null, status: "reported", src: "atlas:prob" });
    if (n.drv || n.origin) rec.causes.push({ id: uid("c", rec.causes), from: null, to: null, sign: 0, mechanism: "", lag: null, evidence: "reported", status: "reported", src: "atlas:drv", phrase: str(n.drv || n.origin).slice(0, 220), conditions: [], flags: ["needs-endpoints"] });
    arr(n.reg).forEach(function (x) { rec.norms.push({ id: uid("n", rec.norms), variable: null, op: null, value: null, unit: null, deontic: "must", issuer: str(x), status: "reported", src: "atlas:reg", critical: false }); });
    arr(n.regulatory).forEach(function (x) { rec.norms.push({ id: uid("n", rec.norms), variable: null, op: null, value: null, unit: null, deontic: "must", issuer: str(x), status: "reported", src: "atlas:regulatory", critical: false }); });
    arr(n.constraints).forEach(function (x) { rec.norms.push({ id: uid("n", rec.norms), variable: null, op: null, value: null, unit: null, deontic: "must", issuer: str(x).slice(0, 180), status: "reported", src: "atlas:constraints", critical: false }); });
    Object.keys(uncs).forEach(function (x) { rec.epistemics.uncertainty.push(x); });
    rec.source.generated = "reality.fromAtlasNode"; rec.unknowns.push({ what: "семантика переменных формул", why: "формулы классифицированы, но символы не разобраны" });
    return rec;
  }
  function fromPfsae(pos, opts) {
    opts = opts || {}; pos = pos || {}; var prb = pos.prb || pos.problem || pos, comps = prb.components || {};
    var rec = newRecord({ id: "pfsae:" + (pos.id || prb.id || "import"), title: str(prb.title || opts.title || ""), kind: "pfsae", ref: pos.schema || "u3ve.pfsae-position/1.0" });
    var root = uid("e", rec.entities); rec.entities.push({ id: root, label: rec.title || "система", kind: "ENTITY", roles: ["system"], status: "reported", src: "pfsae:title" });
    function map(key, label, kind, src) {
      var c = comps[key]; if (!c || c.value == null || c.value === "") return; var text = str(c.value);
      if (/критерий\s+[AB]|заполнитель/i.test(text)) { rec.source.notes.push("BR-6: placeholder skipped: " + key); return; }
      var s = c.status === "OBSERVED" ? "observed" : c.status === "HYPOTHESIS" ? "hypothesis" : c.status === "UNKNOWN" ? "unknown" : "reported";
      if (kind === "state") { var sid = uid("s", rec.states); rec.states.push({ id: sid, label: label, of: root, variable: null, scale: null, unit: null, value: null, t: null, status: s, src: src, phrase: text.slice(0, 200), confidence: c.confidence == null ? null : Number(c.confidence) }); }
      else if (kind === "goal") rec.goals.push({ id: uid("g", rec.goals), phrase: text.slice(0, 200), variable: null, direction: null, target: null, horizon: "", stakeholder: null, status: s, src: src });
      else if (kind === "norm") rec.norms.push({ id: uid("n", rec.norms), variable: null, op: null, value: null, unit: null, deontic: "must", issuer: "pfsae", status: s, src: src, phrase: text.slice(0, 200), critical: false });
      else if (kind === "cause") rec.causes.push({ id: uid("c", rec.causes), from: null, to: null, sign: 0, mechanism: "", lag: null, evidence: "hypothesis", status: s, src: src, phrase: text.slice(0, 200), conditions: [], flags: ["needs-endpoints"] });
    }
    map("actualState", "фактическое состояние", "state", "pfsae:actualState"); map("deviation", "разрыв", "state", "pfsae:deviation");
    map("desiredState", "желаемое состояние", "goal", "pfsae:desiredState"); map("function", "функция", "goal", "pfsae:function");
    map("norm", "норма", "norm", "pfsae:norm"); map("causal", "причинная гипотеза", "cause", "pfsae:causal");
    if (comps.boundary && comps.boundary.value) rec.boundary.note = str(comps.boundary.value).slice(0, 200);
    if (comps.temporal && comps.temporal.value && !/не уточнена/i.test(comps.temporal.value)) rec.time.note = str(comps.temporal.value).slice(0, 200);
    if (comps.evidence && comps.evidence.status !== "UNKNOWN") rec.epistemics.observer = str(comps.evidence.value).slice(0, 200);
    rec.source.bridge = { skipped_placeholders: rec.source.notes.length }; rec.source.generated = "reality.fromPfsae";
    return rec;
  }
  function fromMathgen(rep, opts) {
    opts = opts || {}; rep = rep || {};
    var rec = newRecord({ id: "mathgen:" + (rep.id || "import"), title: str(rep.text).slice(0, 80), kind: "mathesis", ref: rep.schema || "u3ve.mathgen/1.0" });
    var phases = rep.phases || {}, collect = phases.collect || {}, model = phases.model || {};
    var ont = collect.ontology || {}, cau = model.causal || {}, eq = model.equations || {};
    var map = { Agent: "AGENT", Asset: "ENTITY", Flow: "PROCESS", Stock: "ENTITY", Quantity: "ENTITY", Goal: "GOAL", Constraint: "NORM", Event: "EVENT", Process: "PROCESS", Role: "AGENT", Document: "ARTIFACT", Place: "ENTITY", Entity: "ENTITY" };
    var E = {};
    Object.keys(ont.classes || {}).forEach(function (k) {
      var c = ont.classes[k], kind = map[c.type] || "ENTITY";
      if (kind === "GOAL") { rec.goals.push({ id: uid("g", rec.goals), phrase: str(c.label), variable: null, direction: null, target: null, horizon: "", stakeholder: null, status: "reported", src: "mathgen:Goal" }); return; }
      if (kind === "NORM") { rec.norms.push({ id: uid("n", rec.norms), variable: null, op: null, value: null, unit: null, deontic: "must", issuer: "mathgen", status: "reported", src: "mathgen:Constraint", critical: false }); return; }
      E[k] = uid("e", rec.entities);
      rec.entities.push({ id: E[k], label: str(c.label || k), kind: KIND.indexOf(kind) >= 0 ? kind : "ENTITY", roles: [], status: c.type === "Entity" && !(c.confidence > 0.5) ? "untyped" : "reported", src: "mathgen:" + c.type, confidence: c.confidence == null ? null : c.confidence });
    });
    var sentences = str(rep.text).split(/(?<=[.!?])\s+/), corrected = 0, negRisk = 0;
    var mm = { definition: ["DEFINITION", 0], composition: ["STRUCTURE", 0], constraint: ["CONSTRAINT", -1], "positive-influence": ["CAUSE", 1], "negative-influence": ["CAUSE", -1], association: ["CAUSE", 0] };
    arr(cau.edges).forEach(function (e) {
      var p = mm[e.mechanism] || ["CAUSE", 0], sign = p[1];
      var sentence = sentences[e.sentence == null ? 0 : Number(e.sentence)] || "";
      var neg = /(^|\s)(не|not|no)\s+\S/i.test(sentence);
      if (e.mechanism === "association") corrected++;
      if (neg) { negRisk++; sign = 0; }
      rec.causes.push({ id: uid("c", rec.causes), from: E[e.from] || null, to: E[e.to] || null, sign: sign, mechanism: str(e.mechanism), lag: null, evidence: "reported", status: sign === 0 ? "unknown" : "reported", src: "mathgen:causal", phrase: str(e.verb), conditions: [], flags: [e.mechanism === "association" ? "BR-1" : null, neg ? "BR-4:negation" : null].filter(Boolean) });
    });
    var symbols = (eq.bank && eq.bank.symbols) || {};
    Object.keys(symbols).forEach(function (k) { var s = symbols[k]; if (s && s.given && s.value != null) { var sid = uid("s", rec.states); rec.states.push({ id: sid, label: s.label || s.name || k, of: null, variable: s.name || k, scale: "numeric", unit: s.unit || null, value: s.value, t: null, status: "measured", src: "mathgen:@param" }); } });
    arr(eq.bank && eq.bank.datasets).forEach(function (d, i) { rec.epistemics.data.push({ id: "d" + (i + 1), series: d.title || d.id || "dataset " + (i + 1), coverage: null, unit: d.unit || null, status: "measured", src: "mathgen:@data" }); });
    arr(eq.equations).forEach(function (q) { rec.relations.push({ id: uid("r", rec.relations), kind: "MECHANISM", from: null, to: null, sign: 0, time: "static", status: "hypothesis", src: "mathgen-template", note: str(q.tex || q.lhs).slice(0, 120), nonlinear: false }); });
    rec.source.bridge = { corrected_default_positive: corrected, negation_risk: negRisk, template_equations: arr(eq.equations).length };
    if (corrected) rec.source.notes.push("BR-1: association edges keep sign 0; " + corrected + " were not promoted to +1");
    if (negRisk) rec.source.notes.push("BR-4: " + negRisk + " edges carry negation risk and sign 0");
    rec.source.generated = "reality.fromMathgen";
    return rec;
  }
  function validate(rec, reg) {
    var out = [], rules = ((reg && reg.prb && reg.prb.typing_rules_executable) || []);
    function fix(id) { var r = rules.filter(function (x) { return x.id === id; })[0]; return r ? str(r.fix || r.name || "") : ""; }
    function d(code, severity, ref, msg) { out.push({ code: "IRMI-" + code, rule: code, severity: severity, ref: ref || "", msg: msg, fix: fix(code) }); }
    var ids = Object.create(null); rec.entities.concat(rec.states).forEach(function (x) { ids[x.id] = 1; });
    rec.states.forEach(function (s) {
      if (!s.of || !ids[s.of]) d("T1", "error", s.id, "State has no carrier");
      if (!s.t) d("T1", "warning", s.id, "State has no time");
      if (!s.scale) d("T2", "warning", s.id, "State has no scale");
      else if (s.scale === "numeric" && !s.unit) d("T2", "warning", s.id, "Numeric state has no unit");
      if (!s.src) d("T12", "warning", s.id, "State has no provenance");
    });
    rec.causes.forEach(function (c) {
      if (!c.from || !c.to) d("T6", "error", c.id, "Causal claim has no endpoints");
      if (c.sign !== 0 && c.sign !== 1 && c.sign !== -1) d("REF", "error", c.id, "Causal sign must be -1, 0 or 1");
      if (c.from && c.to && !c.mechanism) d("D4", "warning", c.id, "Causal claim has no mechanism");
      if (c.sign !== 0 && c.evidence === "observed") d("D6", "info", c.id, "Causal sign based only on observation");
      if (!c.src) d("T12", "warning", c.id, "Causal claim has no provenance");
    });
    rec.norms.forEach(function (n) { if (!n.variable || !ids[n.variable]) d("T3", "warning", n.id, "Norm is not linked to a state"); if (!n.issuer) d("T4", "warning", n.id, "Norm has no issuer"); if (!n.op) d("D7", "warning", n.id, "Norm has no comparison/threshold"); if (!n.src) d("T12", "warning", n.id, "Norm has no provenance"); });
    rec.goals.forEach(function (g) { if (!g.variable || !ids[g.variable]) d("T3", "warning", g.id, "Goal is not linked to a state"); if (!g.stakeholder) d("T4", "warning", g.id, "Goal has no stakeholder"); if (!g.direction) d("D7", "warning", g.id, "Goal has no direction"); if (!g.src) d("T12", "warning", g.id, "Goal has no provenance"); });
    rec.relations.forEach(function (r) { if (r.from && !ids[r.from]) d("REF", "error", r.id, "Relation has unknown from ref"); if (r.to && !ids[r.to]) d("REF", "error", r.id, "Relation has unknown to ref"); if (r.kind === "CONSTRAINT" && !r.srcKind) d("T8", "warning", r.id, "Constraint has no source kind"); });
    rec.interventions.forEach(function (iv) { if (!iv.what || !arr(iv.affects).length) d("T9", "warning", iv.id, "Intervention has no action/affected state"); });
    rec.scenarios.forEach(function (sc) { if (!sc.intervention) d("D10", "info", sc.id, "Scenario has no intervention"); });
    var part = rec.relations.filter(function (r) { return r.kind === "PART_OF" && r.from && r.to; });
    if (part.length) { var adj = Object.create(null), color = Object.create(null), cyc = false; part.forEach(function (r) { (adj[r.from] = adj[r.from] || []).push(r.to); }); function visit(u) { if (color[u] === 1) { cyc = true; return; } if (color[u] === 2) return; color[u] = 1; arr(adj[u]).forEach(visit); color[u] = 2; } Object.keys(adj).sort().forEach(visit); if (cyc) d("T11", "error", null, "PART_OF cycle"); }
    return out;
  }
  function dimLevels(rec) {
    var S = rec.states, D = {};
    D.D1 = level(rec.entities.filter(function (x) { return x.status !== "untyped" && x.status !== "unknown"; }), 3);
    D.D2 = level(S, 3); D.D3 = level(rec.relations, 3); D.D5 = level(rec.causes, 2);
    D.D4 = rec.time.kind === "unknown" ? (rec.epistemics.data.length ? 0.5 : 0) : Math.min(1, (rec.time.kind === "static" ? 0.7 : rec.time.kind === "discrete" ? 0.8 : 1) + (rec.epistemics.data.length ? 0.2 : 0));
    D.D6 = level(rec.interventions.concat(rec.scenarios), 1); D.D7 = level(rec.norms.concat(rec.goals), 1);
    var ep = rec.epistemics.data.concat(S.filter(function (x) { return x.status === "measured" || x.status === "observed"; }));
    D.D8 = Math.min(1, level(ep, 2) + (rec.epistemics.uncertainty.length ? 0.2 : 0) + (rec.epistemics.trl != null ? 0.1 : 0));
    D.X1 = Math.min(1, (rec.boundary.scope ? 0.5 : 0) + (rec.boundary.levels.length >= 2 ? 0.5 : 0) + (rec.boundary.spatial ? 0.3 : 0));
    var confirmed = rec.contradictions.filter(function (x) { return x.status === "confirmed"; });
    D.X2 = confirmed.length ? Math.min(1, level(confirmed, 1)) : (rec.contradictions.some(function (x) { return x.status === "detected"; }) ? 0.4 : 0);
    Object.keys(D).forEach(function (k) { D[k] = Math.round(D[k] * 100) / 100; }); return D;
  }
  function loops(rec) {
    var adj = Object.create(null);
    rec.causes.forEach(function (c) { if (c.from && c.to) (adj[c.from] = adj[c.from] || []).push({ to: c.to, sign: c.sign, id: c.id }); });
    rec.relations.forEach(function (r) { if (r.kind === "AFFECTS" && r.from && r.to && r.sign) (adj[r.from] = adj[r.from] || []).push({ to: r.to, sign: r.sign, id: r.id }); });
    var seen = Object.create(null), out = [];
    Object.keys(adj).sort().forEach(function (start) {
      (function dfs(u, path, ids) {
        if (out.length >= 60) return;
        arr(adj[u]).forEach(function (e) {
          if (out.length >= 60) return;
          if (e.to === start && path.length >= 1) {
            var key = ids.slice().sort().join("|"); if (seen[key]) return; seen[key] = 1;
            var prod = 1, un = false;
            ids.forEach(function (id) { var edge = rec.causes.filter(function (x) { return x.id === id; })[0] || rec.relations.filter(function (x) { return x.id === id; })[0]; if (!edge || edge.sign === 0) un = true; else prod *= edge.sign; });
            out.push({ nodes: path.concat(u), edges: ids.slice(), length: path.length + 1, sign: un ? 0 : prod, polarity: un ? "unsigned" : prod > 0 ? "reinforcing" : "balancing" });
          } else if (ids.indexOf(e.id) < 0 && path.length < 7) dfs(e.to, path.concat(u), ids.concat(e.id));
        });
      })(start, [], []);
    });
    return { all: out, signed: out.filter(function (x) { return x.sign !== 0; }), reinforcing: out.filter(function (x) { return x.sign > 0; }), balancing: out.filter(function (x) { return x.sign < 0; }), unsigned: out.filter(function (x) { return x.sign === 0; }) };
  }
  function klir(rec, D) {
    var laws = rec.relations.filter(function (r) { return r.kind === "DEFINITION" || r.kind === "MECHANISM"; }), k = 0;
    if (rec.states.some(function (s) { return s.value != null; }) || rec.epistemics.data.length) k = 1;
    if (laws.length || rec.causes.some(function (c) { return c.mechanism; })) k = 2;
    if (k === 2 && (new Set(laws.map(function (x) { return x.kind + ":" + (x.note || ""); })).size >= 2 || rec.causes.length >= 2 || D.D3 >= 0.75)) k = 3;
    if (rec.contradictions.some(function (x) { return x.status === "confirmed" && (x.type === "TRANSFORMATION" || x.type === "TRANSITION"); }) || rec.interventions.some(function (x) { return x.structural && x.status === "confirmed"; })) k = 4;
    return k;
  }
  function signature(rec) {
    var E = rec.entities, S = rec.states, R = rec.relations, C = rec.causes, N = rec.norms, G = rec.goals, I = rec.interventions, data = rec.epistemics.data, L = loops(rec), F = {};
    function f(id, items, k, ev) { F[id] = { id: id, present: items.length > 0, n: items.length, level: level(items, k), evidence: str(ev || "") }; }
    function role(list, re) { return list.filter(function (x) { return arr(x.roles).concat([x.kind]).some(function (r) { return re.test(r); }); }); }
    f("objects", E); f("agents", E.filter(function (x) { return x.kind === "AGENT"; })); f("parties", E.filter(function (x) { return x.kind === "AGENT" || arr(x.roles).indexOf("party") >= 0; }));
    f("resources", E.filter(function (x) { return x.kind === "RESOURCE" || arr(x.roles).indexOf("resource") >= 0; })); f("terms", E.filter(function (x) { return x.status === "confirmed"; }));
    f("states", S); f("measures", S.filter(function (s) { return s.scale === "numeric" && s.variable; })); f("money", S.filter(function (s) { return s.unit === "currency" || /€|\$|EUR|руб/.test(str(s.unit)); }));
    f("relations", R); f("hierarchy", R.filter(function (x) { return x.kind === "PART_OF"; })); f("contributions", R.filter(function (x) { return x.kind === "CONTRIBUTES"; }));
    f("structure_model", R.filter(function (x) { return x.kind === "DEFINITION" || x.kind === "MECHANISM"; })); f("multiple_models", R.filter(function (x) { return x.kind === "DEFINITION" || x.kind === "MECHANISM"; }));
    var net = R.filter(function (x) { return x.kind === "STRUCTURE" || x.kind === "FLOW"; }), nodes = Object.create(null); net.forEach(function (x) { nodes[x.from] = 1; nodes[x.to] = 1; });
    F.network = { id: "network", present: net.length >= 2 && Object.keys(nodes).length >= 3, n: net.length, level: net.length && Object.keys(nodes).length >= 3 ? level(net, 2) : 0, evidence: "" };
    F.transitions = { id: "transitions", present: ["discrete", "continuous", "hybrid"].indexOf(rec.time.kind) >= 0, n: 1, level: ["continuous", "hybrid"].indexOf(rec.time.kind) >= 0 ? 1 : rec.time.kind === "discrete" ? 0.8 : 0, evidence: rec.time.kind };
    f("series", data); f("events", E.filter(function (x) { return x.kind === "EVENT"; })); f("failures", role(E.filter(function (x) { return x.kind === "EVENT"; }), /fail|отказ|авари|outage/i));
    f("requests", role(E, /request|заявк|запрос|arrival/i)); f("causal_claims", C);
    f("causality", C.filter(function (c) { return c.sign !== 0 && /observed|intervention|experiment|literature|measured/.test(c.evidence || ""); }));
    F.feedback = { id: "feedback", present: L.signed.length > 0, n: L.signed.length, level: cov(L.signed.length, 1), evidence: L.signed.map(function (x) { return x.polarity; }).join(",") };
    f("choices", I.concat(rec.scenarios)); f("limits", N.concat(S.filter(function (s) { return /capacity|limit|предел|мощност/i.test(s.label || ""); })));
    f("interventions", I.filter(function (x) { return x.evidence === "intervention"; })); f("norms", N); f("objective", G); f("evaluator", G.filter(function (g) { return g.stakeholder; }));
    f("stakes", role(E, /cost|loss|затрат|потер|издерж|штраф|риск/i));
    var byVar = Object.create(null); N.forEach(function (n) { if (n.variable) byVar[n.variable] = (byVar[n.variable] || 0) + 1; });
    F.conflicting_norms = { id: "conflicting_norms", present: Object.keys(byVar).some(function (k) { return byVar[k] >= 2; }), n: Object.keys(byVar).filter(function (k) { return byVar[k] >= 2; }).length, level: 0, evidence: "" };
    F.conflicting_norms.level = F.conflicting_norms.present ? level(N, 1) : 0;
    F.interests = { id: "interests", present: new Set(G.map(function (g) { return g.stakeholder; }).filter(Boolean)).size >= 2, n: new Set(G.map(function (g) { return g.stakeholder; }).filter(Boolean)).size, level: G.length ? level(G, 2) : 0, evidence: "" };
    F.problem_statement = { id: "problem_statement", present: G.length > 0 || !!rec.title, n: G.length, level: G.length ? level(G, 1) : 0.3, evidence: "" };
    f("data", data); f("observations", S.filter(function (s) { return s.status === "measured" || s.status === "observed"; }));
    F.uncertainty = { id: "uncertainty", present: rec.epistemics.uncertainty.length > 0, n: rec.epistemics.uncertainty.length, level: rec.epistemics.uncertainty.length ? Math.min(1, 0.5 + 0.25 * rec.epistemics.uncertainty.length) : 0, evidence: rec.epistemics.uncertainty.join(", ") };
    F.levels = { id: "levels", present: rec.boundary.levels.length >= 2, n: rec.boundary.levels.length, level: rec.boundary.levels.length ? Math.min(1, rec.boundary.levels.length / 2) : 0, evidence: rec.boundary.levels.join(" → ") };
    F.spatial = { id: "spatial", present: !!rec.boundary.spatial, n: rec.boundary.spatial ? 1 : 0, level: rec.boundary.spatial ? 1 : 0, evidence: "" };
    f("contradictions", rec.contradictions.filter(function (x) { return x.status === "confirmed"; }));
    var D = dimLevels(rec);
    return { schema: "irmi.signature/0.2", features: F, dims: D, klir: klir(rec, D), time: rec.time.kind, uncertainty: rec.epistemics.uncertainty.length ? "prob" : "det", loops: { reinforcing: L.reinforcing.length, balancing: L.balancing.length, unsigned: L.unsigned.length } };
  }
  function detectDDD(rec) {
    var out = [], L = loops(rec);
    function add(rule, type, name, participants, extra) { out.push(Object.assign({ id: "ddd:" + type.toLowerCase() + ":" + (out.length + 1), rule: rule, type: type, name: name, participants: participants || [], status: "detected", mechanism: "", evidence: [] }, extra || {})); }
    L.signed.forEach(function (l) {
      if (l.sign > 0) add("DDD-R1", "TENSION", "Усиливающий цикл", l.nodes, { mechanism: "product of signs = +1", evidence: l.edges });
      else { var agents = l.nodes.filter(function (id) { var e = rec.entities.filter(function (x) { return x.id === id; })[0]; return e && e.kind === "AGENT"; }); var iv = rec.interventions.some(function (x) { return arr(x.affects).some(function (a) { return l.nodes.indexOf(a) >= 0; }); }); add(agents.length && iv ? "DDD-R3" : "DDD-R2", agents.length && iv ? "ADAPTATION" : "TRADE_OFF", agents.length && iv ? "Балансирующий цикл с агентом" : "Балансирующий цикл", l.nodes, { mechanism: "product of signs = -1", evidence: l.edges }); }
    });
    L.unsigned.forEach(function (l) { add("DDD-R11", "UNSIGNED_LOOP", "Цикл с неизвестными знаками", l.nodes, { mechanism: "unknown sign makes the loop unsigned", evidence: l.edges }); });
    var byVar = Object.create(null); rec.norms.forEach(function (n) { if (n.variable) (byVar[n.variable] = byVar[n.variable] || []).push(n); });
    Object.keys(byVar).forEach(function (v) { var ns = byVar[v]; for (var i = 0; i < ns.length; i++) for (var j = i + 1; j < ns.length; j++) { var a = ns[i], b = ns[j]; if (a.value == null || b.value == null) continue; var bad = (a.op === "<=" && b.op === ">=" && b.value > a.value) || (a.op === ">=" && b.op === "<=" && a.value > b.value) || (a.op === "=" && b.op === "=" && a.value !== b.value); if (bad) add("DDD-R4", "CONTRADICTION", "Несовместные нормы", [v], { mechanism: a.op + " " + a.value + " и " + b.op + " " + b.value, evidence: [a.id, b.id] }); } });
    var gv = rec.goals.filter(function (g) { return g.variable; }), edges = rec.causes.filter(function (c) { return c.from && c.to && c.sign !== 0; });
    function paths(u, v, depth) { if (depth === 0) return []; var res = []; edges.forEach(function (e) { if (e.from !== u) return; if (e.to === v) res.push([e]); else paths(e.to, v, depth - 1).forEach(function (p) { res.push([e].concat(p)); }); }); return res; }
    for (var i = 0; i < gv.length; i++) for (var j = 0; j < gv.length; j++) { if (i === j) continue; var A = gv[i], B = gv[j]; if (A.direction === "min") continue; var ps = paths(A.variable, B.variable, 3); if (!ps.length) continue; var prod = 1; ps[0].forEach(function (e) { prod *= e.sign; }); if ((B.direction === "max" && prod < 0) || (B.direction === "min" && prod > 0)) add("DDD-R5", "TRADE_OFF", "Цель против цели", [A.variable, B.variable], { mechanism: "goal chain sign " + prod, evidence: ps[0].map(function (e) { return e.id; }) }); }
    rec.norms.filter(function (n) { return n.critical; }).forEach(function (n) { add("DDD-R6", "THRESHOLD", "Критическая норма", [n.variable], { mechanism: "critical norm", evidence: [n.id] }); });
    rec.relations.filter(function (r) { return r.nonlinear; }).forEach(function (r) { add("DDD-R6", "THRESHOLD", "Нелинейная связь", [r.from, r.to], { mechanism: "nonlinear relation", evidence: [r.id] }); });
    rec.causes.filter(function (c) { return arr(c.conditions).length && c.from && c.to; }).forEach(function (c) { add("DDD-R6", "THRESHOLD", "Условная причинная связь", [c.from, c.to], { mechanism: "conditions: " + c.conditions.join(", "), evidence: [c.id] }); });
    var dyn = rec.time.kind === "continuous" || rec.time.kind === "hybrid";
    rec.states.filter(function (s) { return /degrad|износ|деград|старен|wear/i.test(arr(s.roles).join(" ") + " " + (s.label || "")) && dyn && byVar[s.id]; }).forEach(function (s) { add("DDD-R7", "DEGRADATION", "Деградация во времени", [s.id], { mechanism: "state degrades under a norm", evidence: [s.id] }); });
    rec.interventions.filter(function (x) { return x.structural; }).forEach(function (x) { add("DDD-R8", "TRANSFORMATION", "Структурная перестройка", x.affects, { mechanism: "structural intervention", evidence: [x.id] }); });
    var hasThreshold = out.some(function (o) { return o.type === "THRESHOLD"; });
    rec.interventions.filter(function (x) { return x.regime && hasThreshold; }).forEach(function (x) { add("DDD-R9", "TRANSITION", "Изменение режима", x.affects, { mechanism: "regime intervention across threshold", evidence: [x.id] }); });
    if (rec.boundary.levels.length >= 2) { var lv = {}; rec.entities.forEach(function (e) { if (e.level != null) lv[e.id] = e.level; }); rec.relations.filter(function (r) { return r.kind === "PART_OF"; }).forEach(function (r) { var a = lv[r.from], b = lv[r.to]; if (a != null && b != null && Math.abs(a - b) === 1 && rec.states.some(function (s) { return s.of === r.from && s.emergent; })) add("DDD-R10", "EMERGENCE", "Эмерджентное свойство", [r.from, r.to], { status: "weak", mechanism: "cross-level state", evidence: [r.id] }); }); }
    return { schema: "irmi.ddd/0.2", objects: out, loops: { reinforcing: L.reinforcing.length, balancing: L.balancing.length, unsigned: L.unsigned.length }, by_type: out.reduce(function (m, o) { m[o.type] = (m[o.type] || 0) + 1; return m; }, {}) };
  }
  function gapQuestions(rec, sig, ddd, diag) {
    var out = [], seen = Object.create(null);
    function q(trigger, text, target, extra) { var k = trigger + "|" + target; if (seen[k]) return; seen[k] = 1; out.push(Object.assign({ id: "q" + (out.length + 1), trigger: trigger, text: text, target: target, priority: 0 }, extra || {})); }
    DIMS.forEach(function (d) { if ((sig.dims[d] || 0) >= 0.3) return; q("dimension_gap", "Измерение " + d + " («" + DIMNAME[d] + "») заполнено на уровне " + (sig.dims[d] || 0) + ". Что известно о " + DIMNAME[d] + "?", d, { dim: d }); });
    diag.filter(function (x) { return x.severity !== "info"; }).forEach(function (x) { q("validator", (x.fix ? x.fix + " " : "") + "(" + x.msg + ")", x.rule, { rule: x.rule }); });
    ddd.objects.forEach(function (o) { q("ddd_confirm", "DDD «" + o.type + "»: " + o.name + ". Подтвердите, отвергните или уточните участников.", o.type, { ddd: o.id }); });
    return { schema: "irmi.questions/0.2", questions: out.sort(function (a, b) { return b.priority - a.priority || a.id.localeCompare(b.id); }), count: out.length };
  }
  function auditAtlas(records) {
    var recs = arr(records).map(function (n) { return n && n.schema === SCHEMA ? n : fromAtlasNode(n); }), counts = {}, empty = {}, samples = {};
    DIMS.forEach(function (d) { counts[d] = 0; empty[d] = 0; samples[d] = []; });
    recs.forEach(function (r) { var D = dimLevels(r); DIMS.forEach(function (d) { counts[d] += D[d]; if (D[d] < 0.3) { empty[d]++; if (samples[d].length < 5) samples[d].push(r.id); } }); });
    return { schema: "irmi.audit/0.2", records: recs.length, mean: DIMS.reduce(function (m, d) { m[d] = recs.length ? Math.round(counts[d] / recs.length * 100) / 100 : 0; return m; }, {}), empty: empty, samples: samples, note: "empty level < 0.3; this is a priority input, not a truth claim" };
  }
  IRMI.reality = { SCHEMA: SCHEMA, DIMS: DIMS, DIMNAME: DIMNAME, STATUS: STATUS, TIME: TIME, newRecord: newRecord,
    fromAtlasNode: fromAtlasNode, fromPfsae: fromPfsae, fromMathgen: fromMathgen, validate: validate,
    dimLevels: dimLevels, signature: signature, loops: loops, klir: klir, detectDDD: detectDDD,
    gapQuestions: gapQuestions, auditAtlas: auditAtlas, level: level, weight: w };
})(typeof window !== "undefined" ? window : globalThis);

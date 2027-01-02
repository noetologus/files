/* Ontological Processor (ОП) v0.3 — deterministic core, no DOM, no network.
 * schemas: ope.record/0.1, ope.signature/0.1, ope.alignment/0.1, ope.ddd/0.1, ope.questions/0.1, ope.audit/0.1
 * Policy: nothing is invented. Unknown value, unknown sign (0) and unknown status are legal. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OPE = api; root.U3VE = root.U3VE || {}; root.U3VE.OPE = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var OPE = { version: '0.3', schemas: { record: 'ope.record/0.1', signature: 'ope.signature/0.1', alignment: 'ope.alignment/0.1', ddd: 'ope.ddd/0.1', questions: 'ope.questions/0.1', audit: 'ope.audit/0.1' } };
  var W = { confirmed: 1, measured: 1, observed: 1, reported: 0.7, hypothesis: 0.4, inferred: 0.4, untyped: 0.2, unknown: 0 };
  var DIMS = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'X1', 'X2'];
  var DIMNAME = { D1: 'сущности и роли', D2: 'качества и состояния', D3: 'отношения и структура', D4: 'время и динамика', D5: 'причины и механизмы', D6: 'возможность и модальность', D7: 'цели, функции, нормы', D8: 'эпистемика', X1: 'граница, среда, масштаб', X2: 'противоречия и развитие' };
  var TM = { static: 'статика', discrete: 'дискретное время', continuous: 'непрерывное время', hybrid: 'гибридное', none: 'без времени', unknown: 'неизвестно' };
  var UN = { det: 'детерминированное', prob: 'вероятностное', set: 'множественное', poss: 'возможностное', unknown: 'неизвестно' };
  var STATUSES = ['POTENTIAL_MATCH', 'STRUCTURALLY_MATCHED', 'ASSUMPTIONS_CHECKED', 'DATA_READY', 'MODEL_CONSTRUCTED', 'MODEL_VALIDATED', 'CONTEXT_VALIDATED'];
  var FIT_W = { onto: 0.30, struct: 0.25, time: 0.15, unc: 0.10, klir: 0.10, data: 0.10 };
  function w(s) { return W[s] || 0; }
  function cov(n, k) { return n ? Math.min(1, n / (k || 2)) : 0; }
  function lvl(items, k) { if (!items.length) return 0; var s = 0; for (var i = 0; i < items.length; i++) s += w(items[i].status); return s / items.length * cov(items.length, k); }
  function present(l) { return l >= 0.35; }
  function byId(list) { var m = {}; (list || []).forEach(function (x) { if (x && x.id) m[x.id] = x; }); return m; }
  function uid(p, n) { return p + (n + 1); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function num(s) { if (s == null) return null; var m = String(s).replace(/\s+/g, '').match(/^-?\d+(?:[.,]\d+)?(?:\s*\\times\s*10\^\{?(-?\d+)\}?)?/); if (!m) return null; var v = parseFloat(m[0].replace(',', '.')); if (m[1]) v *= Math.pow(10, +m[1]); return v; }

  /* ---------------- OP-1 record ---------------- */
  OPE.newRecord = function (meta) {
    meta = meta || {};
    return { schema: OPE.schemas.record, id: meta.id || 'rec-1', title: meta.title || '', lang: 'ru', source: { kind: meta.kind || 'manual', ref: meta.ref || null, generated: null, notes: [] },
      boundary: { scope: '', within: [], environment: [], levels: [], spatial: false, note: '' },
      entities: [], states: [], relations: [], causes: [], interventions: [], scenarios: [], norms: [], goals: [],
      time: { kind: 'unknown', horizon: '', resolution: '', scales: [], note: '' },
      epistemics: { data: [], uncertainty: [], observer: '', trl: null, risks: [], antithesis: [] },
      contradictions: [], ledger: [], confirmations: { assumptions: {}, models: { built: [], validated: [], context: [] } }, unknowns: [] };
  };
  var EKIND = ['ENTITY', 'PROCESS', 'EVENT', 'AGENT', 'ARTIFACT', 'RESOURCE'];
  var RKIND = ['STRUCTURE', 'FLOW', 'PART_OF', 'CONSTRAINT', 'CONDITION', 'MEASURE', 'DEFINITION', 'MECHANISM', 'CONTRIBUTES', 'AFFECTS', 'SPATIAL'];
  var LST = ['reported', 'confirmed', 'measured', 'observed', 'hypothesis', 'unknown', 'untyped', 'inferred'];

  /* Reconstruction from an Atlas node (structured passport + classified formulas). */
  OPE.fromAtlasNode = function (n) {
    var rec = OPE.newRecord({ id: 'atlas:' + n.i, title: n.l, kind: 'atlas', ref: n.i }), notes = rec.source.notes;
    rec.boundary.scope = n.scale != null ? String(n.scale) : ''; rec.boundary.note = n.b ? 'блок «' + n.b + '»' : '';
    var E = {}; var ents = rec.entities;
    function ent(label, kind, roles, status, src) { var id = uid('e', ents.length); ents.push({ id: id, label: label, kind: kind, roles: roles || [], status: status, src: src }); E[label] = id; return id; }
    var root = ent(n.l, 'ENTITY', n.y ? ['layer:' + n.y] : [], 'reported', 'atlas:l');
    if (n.b) ent(n.b, 'ENTITY', ['block', 'system'], 'reported', 'atlas:block');
    if (n.sub) ent((n.sub === 'задача' ? 'Задача: ' : '') + n.l, 'PROCESS', ['task'], 'reported', 'atlas:subtype');
    (n.tags || []).slice(0, 12).forEach(function (t) { ent(t, 'ENTITY', ['tag'], 'untyped', 'atlas:tags'); });
    var items = n.math || [];
    var times = {}, uncs = {}, pats = {};
    items.forEach(function (it) { var m = it.m || []; if (m[1]) times[m[1]] = (times[m[1]] || 0) + 1; if (m[2]) uncs[m[2]] = (uncs[m[2]] || 0) + 1; if (m[0]) pats[m[0]] = (pats[m[0]] || 0) + 1; });
    // states & relations from formulas
    items.forEach(function (it) {
      var tex = it.tex || '', title = it.title || '', m = it.m || [], pat = m[0], tm = m[1];
      var lhs = (tex.split(/<=|>=|\\le|\\ge|\\leq|\\geq|=|\\min|\\max/)[0] || '').replace(/\\/g, '').replace(/[{}]/g, '').trim().slice(0, 40);
      var sid = uid('s', rec.states.length);
      rec.states.push({ id: sid, label: title || lhs, of: root, variable: lhs || null, scale: 'numeric', unit: null, value: null, t: tm && tm !== 'static' && tm !== 'none' ? { kind: tm, from: null, to: null } : (tm === 'static' ? { kind: 'static' } : null), status: 'reported', src: 'atlas:math' });
      var isNorm = /\\le|\\ge|<=|>=/.test(tex);
      var kind = isNorm ? 'CONSTRAINT' : (/\\min|\\max|\\arg/.test(tex) ? 'MECHANISM' : (pat === 'PHYS' || pat === 'METRIC' || pat === 'ECON' || pat === 'DYN' || pat === 'BALANCE' ? 'DEFINITION' : 'MECHANISM'));
      rec.relations.push({ id: uid('r', rec.relations.length), kind: kind, from: root, to: sid, sign: 0, time: tm || 'static', status: 'reported', src: 'atlas:math', note: tex.slice(0, 160), pattern: pat || null });
      if (isNorm) { var mm = tex.match(/(.*?)\s*(?:\\le|\\leq|\\ge|\\geq|<=|>=)\s*([0-9]+(?:[.,][0-9]+)?)/); var vm = mm ? mm[1].match(/[A-Za-z](?:_\{?[A-Za-z0-9]+\}?)?/) : null; if (mm) rec.norms.push({ id: uid('n', rec.norms.length), variable: sid, variable_name: vm ? vm[0] : null, op: /\\ge|>=/.test(tex) ? '>=' : '<=', value: num(mm[2]), unit: null, deontic: 'must', issuer: 'formula', status: 'reported', src: 'atlas:math', critical: false }); }
    });
    // data series
    (n.series || []).slice(0, 8).forEach(function (s, i) { rec.epistemics.data.push({ id: 'd' + (i + 1), series: s, coverage: null, unit: null, status: 'reported', src: 'atlas:series' }); });
    // drivers / origin -> causal claims without typed endpoints (engineer must bind)
    var drv = [n.drv, n.origin].filter(Boolean).join(' · ');
    drv.split(/[.;]\s+|\.\s+/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length > 12; }).slice(0, 4).forEach(function (phrase, i) {
      rec.causes.push({ id: uid('c', rec.causes.length), from: null, to: null, sign: 0, mechanism: '', lag: null, evidence: 'reported', status: 'reported', src: n.drv ? 'atlas:drv' : 'atlas:origin', phrase: phrase.slice(0, 160) });
    });
    // norms & economics from the passport (only non-inherited values reach here)
    (n.reg || []).slice(0, 6).forEach(function (r) { rec.norms.push({ id: uid('n', rec.norms.length), variable: null, op: null, value: null, unit: null, deontic: 'must', issuer: r, status: 'reported', src: 'atlas:reg', critical: false }); });
    (n.eth || []).slice(0, 3).forEach(function (r) { rec.norms.push({ id: uid('n', rec.norms.length), variable: null, op: null, value: null, unit: null, deontic: 'should', issuer: r, status: 'reported', src: 'atlas:eth', critical: false }); });
    (n.econ || []).slice(0, 4).forEach(function (r) { var sid = uid('s', rec.states.length); rec.states.push({ id: sid, label: r, of: root, variable: null, scale: 'numeric', unit: /€|\$|EUR|руб/.test(r) ? 'currency' : null, value: null, t: null, status: 'reported', src: 'atlas:econ' }); });
    // problem statement -> goal with unknown variable
    var prob = n.prob || n.problem || '';
    if (prob) rec.goals.push({ id: uid('g', rec.goals.length), phrase: prob.slice(0, 220), variable: null, direction: null, target: null, horizon: '', stakeholder: null, status: 'reported', src: 'atlas:prob' });
    // modality: optimisation/decision/control formulas imply choices whose content is unknown
    var decisionQ = prob && /до какой|какой максимум|максимум|минимум|оптимальн|сколько|что выбрать|как распределить/i.test(prob);
    if (pats.OPT || pats.DECISION || pats.CONTROL || decisionQ) rec.interventions.push({ id: uid('i', rec.interventions.length), who: null, what: (pats.OPT || pats.DECISION || pats.CONTROL) ? 'решение в формулах: ' + Object.keys(pats).filter(function (k) { return /OPT|DECISION|CONTROL/.test(k); }).join(', ') : 'выбираемая величина из постановки: ' + prob.slice(0, 120), affects: [], feasible: null, evidence: 'reported', structural: false, regime: false, status: 'reported', src: decisionQ && !(pats.OPT || pats.DECISION || pats.CONTROL) ? 'atlas:prob' : 'atlas:math' });
    // time
    var tk = Object.keys(times).sort(function (a, b) { return times[b] - times[a]; })[0];
    if (tk && tk !== 'static' && tk !== 'none') rec.time.kind = tk; else if (tk === 'static') rec.time.kind = 'static'; else if (rec.epistemics.data.length) rec.time.kind = 'discrete';
    rec.time.data_kind = rec.epistemics.data.length ? 'discrete' : null; if (rec.epistemics.data.length) notes.push('время: ряды наблюдений дискретны; класс времени проблемы взят из формул (' + rec.time.kind + ')');
    rec.time.note = items.length ? 'класс времени по формулам узла: ' + Object.keys(times).map(function (k) { return (TM[k] || k) + '=' + times[k]; }).join(', ') : 'формул нет';
    // epistemics
    rec.epistemics.trl = n.trl == null ? null : n.trl;
    if (n.evid) rec.epistemics.observer = String(n.evid).slice(0, 160);
    (n.risks || []).slice(0, 4).forEach(function (r) { rec.epistemics.risks.push(String(r).slice(0, 160)); });
    if (n.antithesis) rec.epistemics.antithesis.push(String(n.antithesis).slice(0, 200));
    if (uncs.prob) rec.epistemics.uncertainty.push('Случайность (алеторная)');
    if (uncs.set) rec.epistemics.uncertainty.push('Неопределённость параметров');
    if (n.hypo) { rec.epistemics.uncertainty.push('Незнание механизма'); notes.push('в формулах узла есть гипотезы (tag hypo): статус соответствия не выше POTENTIAL_MATCH'); }
    rec.source.generated = 'ope.fromAtlasNode';
    rec.unknowns.push({ what: 'переменные и единицы величин формул', why: 'формулы классифицированы, но символы не разобраны по смыслу' });
    return rec;
  };

  /* Bridge: Mathesis u3ve.mathgen/1.0 -> record (policies BR-1..BR-5 of the registry). */
  OPE.fromMathesis = function (rep) {
    var rec = OPE.newRecord({ id: 'mathgen:' + (rep.id || 'import'), title: (rep.text || '').slice(0, 80), kind: 'mathesis', ref: rep.schema || 'u3ve.mathgen/1.0' }), notes = rec.source.notes;
    var ph = rep.phases || {}, lex = (ph.collect || {}).lexicon || {}, ont = (ph.collect || {}).ontology || {}, cau = (ph.model || {}).causal || {}, eq = (ph.model || {}).equations || {};
    var map = { Agent: 'AGENT', Asset: 'ENTITY', Flow: 'PROCESS', Stock: 'STATE', Quantity: 'STATE', Goal: 'goal', Constraint: 'norm', Event: 'EVENT', Process: 'PROCESS', Role: 'AGENT', Document: 'ARTIFACT', Place: 'ENTITY', Entity: 'ENTITY' };
    var E = {}, sidOf = {}, ents = rec.entities, states = rec.states;
    var sentOf = {}; Object.keys(lex.terms || {}).forEach(function (k) { var t = lex.terms[k]; (t.sentences || []).forEach(function (si) { sentOf[k] = si; }); });
    Object.keys(ont.classes || {}).forEach(function (k) {
      var c = ont.classes[k], kind = map[c.type] || 'ENTITY';
      if (kind === 'goal') { rec.goals.push({ id: uid('g', rec.goals.length), phrase: c.label, variable: null, direction: null, target: null, horizon: '', stakeholder: null, status: 'reported', src: 'mathgen:Goal' }); E[k] = null; return; }
      if (kind === 'norm') { rec.norms.push({ id: uid('n', rec.norms.length), variable: null, op: null, value: null, unit: null, deontic: 'must', issuer: 'mathgen:Constraint', status: 'reported', src: 'mathgen:Constraint', critical: false }); E[k] = null; return; }
      var untyped = c.type === 'Entity' && !(c.confidence > 0.5);
      var id = uid('e', ents.length); ents.push({ id: id, label: c.label, kind: kind, roles: [], status: untyped ? 'untyped' : 'reported', src: 'mathgen:' + c.type, confidence: c.confidence }); E[k] = id;
      if (kind === 'STATE') { var sid = uid('s', states.length); states.push({ id: sid, label: c.label, of: id, variable: null, scale: c.unit ? 'numeric' : null, unit: c.unit || null, value: null, t: null, status: 'reported', src: 'mathgen:' + c.type }); sidOf[k] = sid; }
    });
    var mm = { definition: ['DEFINITION', 0], composition: ['STRUCTURE', 0], constraint: ['CONSTRAINT', -1], 'positive-influence': ['CAUSE', 1], 'negative-influence': ['CAUSE', -1], association: ['CAUSE', 0] };
    var corrected = 0, negRisk = 0;
    (cau.edges || []).forEach(function (e) {
      var p = mm[e.mechanism] || ['CAUSE', 0]; if (e.mechanism === 'association') corrected++;
      var neg = false; var src = lex.relations && Object.keys(lex.relations).map(function (k) { return lex.relations[k]; }).filter(function (r) { return r.subject === e.from && r.object === e.to; })[0];
      if (src && src.sentences && src.sentences.length) { var txt = (rep.text || '').split(/(?<=[.!?])\s+/)[src.sentences[0]] || ''; neg = /(^|\s)не\s+\S/.test(txt); }
      if (neg) negRisk++;
      rec.causes.push({ id: uid('c', rec.causes.length), from: E[e.from] || sidOf[e.from] || null, to: E[e.to] || sidOf[e.to] || null, sign: p[1], mechanism: e.mechanism, lag: null, evidence: 'reported', status: p[1] === 0 ? 'unknown' : 'reported', src: 'mathgen:causal', verb: e.verb, flags: [e.mechanism === 'association' ? 'BR-1' : null, neg ? 'BR-4:negation-risk' : null].filter(Boolean) });
    });
    var bank = eq.bank || {}; var sym = bank.symbols || {};
    Object.keys(sym).forEach(function (k) { var s = sym[k]; if (s && s.given && s.value != null) { var sid = uid('s', states.length); states.push({ id: sid, label: s.label || s.name, of: null, variable: s.name, scale: 'numeric', unit: s.unit || null, value: s.value, t: null, status: 'measured', src: 'mathgen:@param' }); } });
    (bank.datasets || []).forEach(function (d, i) { rec.epistemics.data.push({ id: 'd' + (i + 1), series: d.title || d.id, coverage: null, unit: d.unit || null, status: 'measured', src: 'mathgen:@data' }); });
    (eq.equations || []).forEach(function (q) { rec.relations.push({ id: uid('r', rec.relations.length), kind: 'MECHANISM', from: null, to: null, sign: 0, time: 'static', status: 'hypothesis', src: 'mathgen-template', note: (q.tex || q.lhs || '').slice(0, 120), flags: ['BR-2'] }); });
    if (rep.ladder) rec.source.mathesis = { level: rep.ladder.level, name: rep.ladder.name || null };
    rec.source.bridge = { corrected_default_positive: corrected, negation_risk: negRisk, untyped_terms: ents.filter(function (e) { return e.status === 'untyped'; }).length, template_equations: (eq.equations || []).length };
    if (corrected) notes.push('BR-1: ' + corrected + ' рёбер «association» получили знак «неизвестно» вместо +1 по умолчанию');
    if (negRisk) notes.push('BR-4: ' + negRisk + ' рёбер с отрицанием в предложении-источнике — знак требует проверки');
    rec.source.generated = 'ope.fromMathesis';
    return rec;
  };

  /* Bridge: PFSAE position u3ve.pfsae-position/1.0 -> record */
  OPE.fromPfsae = function (pos) {
    var rec = OPE.newRecord({ id: 'pfsae:' + (pos.id || 'import'), title: (pos.prb && pos.prb.title) || '', kind: 'pfsae', ref: pos.schema || 'u3ve.pfsae-position/1.0' });
    var comp = (pos.prb && pos.prb.components) || {}; var root = uid('e', 0);
    rec.entities.push({ id: root, label: rec.title || 'система', kind: 'ENTITY', roles: [], status: 'reported', src: 'pfsae' });
    function st(key, label, status) { var c = comp[key]; if (!c || !c.value) return; var sid = uid('s', rec.states.length); rec.states.push({ id: sid, label: label, of: root, variable: null, scale: null, unit: null, value: null, t: null, status: status || (c.status === 'OBSERVED' ? 'observed' : c.status === 'HYPOTHESIS' ? 'hypothesis' : c.status === 'UNKNOWN' ? 'unknown' : 'reported'), src: 'pfsae:' + key, phrase: String(c.value).slice(0, 200), confidence: c.confidence }); return sid; }
    st('actualState', 'фактическое состояние'); st('deviation', 'разрыв');
    var d = comp.desiredState; if (d && d.value) rec.goals.push({ id: uid('g', rec.goals.length), phrase: String(d.value).slice(0, 200), variable: null, direction: null, target: null, horizon: '', stakeholder: null, status: 'reported', src: 'pfsae:desiredState' });
    var f = comp.function; if (f && f.value) rec.goals.push({ id: uid('g', rec.goals.length), phrase: String(f.value).slice(0, 200), variable: null, direction: null, target: null, horizon: '', stakeholder: null, status: 'reported', src: 'pfsae:function' });
    var nm = comp.norm; if (nm && nm.value) rec.norms.push({ id: uid('n', rec.norms.length), variable: null, op: null, value: null, unit: null, deontic: 'must', issuer: 'pfsae', status: nm.status === 'UNKNOWN' ? 'unknown' : 'reported', src: 'pfsae:norm', phrase: String(nm.value).slice(0, 200), critical: false });
    var cz = comp.causal; if (cz && cz.value) rec.causes.push({ id: uid('c', rec.causes.length), from: null, to: null, sign: 0, mechanism: '', lag: null, evidence: 'hypothesis', status: 'hypothesis', src: 'pfsae:causal', phrase: String(cz.value).slice(0, 200) });
    var b = comp.boundary; if (b && b.value) { rec.boundary.note = String(b.value).slice(0, 200); rec.boundary.within.push(root); }
    var t = comp.temporal; if (t && t.value && !/не уточнена/.test(t.value)) rec.time.note = String(t.value).slice(0, 200);
    var e = comp.evidence; if (e && e.value && e.status !== 'UNKNOWN') rec.epistemics.observer = String(e.value).slice(0, 200);
    rec.source.generated = 'ope.fromPfsae'; rec.source.notes.push('BR-6: ДДД-объекты PFSAE с заполнителями не перенесены; BR-7: силы сигнатуры пересчитаны');
    return rec;
  };

  /* ---------------- OP-2 validator ---------------- */
  OPE.validate = function (rec, reg) {
    var rules = ((reg && reg.prb && reg.prb.typing_rules_executable) || []).map(function (r) { return [r.id, r]; }), out = [];
    function diag(rule, severity, ref, msg) { out.push({ code: 'OPE-' + rule, rule: rule, severity: severity, ref: ref, msg: msg }); }
    function rule(id) { for (var i = 0; i < rules.length; i++) if (rules[i][0] === id) return rules[i][1]; return { fix: '' }; }
    function fix(id) { return rule(id).fix || ''; }
    var ids = {}; rec.entities.forEach(function (x) { ids[x.id] = 1; }); rec.states.forEach(function (x) { ids[x.id] = 1; }); rec.causes.forEach(function (x) { ids[x.id] = 1; });
    rec.states.forEach(function (s) {
      if (!s.of || !ids[s.of]) diag('T1', 'error', s.id, 'Состояние «' + s.label + '» без носителя. ' + fix('T1'));
      else if (!s.t) diag('T1', 'warning', s.id, 'Состоянию «' + s.label + '» не задано время (момент или интервал). ' + fix('T1'));
      if (!s.scale) diag('T2', 'warning', s.id, 'Величина «' + s.label + '» без шкалы. ' + fix('T2'));
      else if (s.scale === 'numeric' && !s.unit) diag('T2', 'warning', s.id, 'Числовая величина «' + s.label + '» без единицы. ' + fix('T2'));
      if (!s.src) diag('T12', 'warning', s.id, 'Состояние «' + s.label + '» без источника. ' + fix('T12'));
    });
    rec.norms.forEach(function (n) {
      if (!n.variable || !ids[n.variable]) diag('T3', 'warning', n.id, 'Норма «' + (n.issuer || '') + '» не связана с состоянием-величиной. ' + fix('T3'));
      if (!n.issuer) diag('T4', 'warning', n.id, 'Норма без источника (кто установил). ' + fix('T4'));
      if (!n.op) diag('D7', 'warning', n.id, 'Норма без операции сравнения (≤, ≥, =) и порога. ' + fix('D7'));
      if (!n.src) diag('T12', 'warning', n.id, 'Норма без источника. ' + fix('T12'));
    });
    rec.goals.forEach(function (g) {
      if (!g.variable || !ids[g.variable]) diag('T3', 'warning', g.id, 'Цель «' + (g.phrase || g.label || '').slice(0, 40) + '…» не связана с состоянием-величиной. ' + fix('T3'));
      if (!g.stakeholder) diag('T4', 'warning', g.id, 'У цели не указана заинтересованная сторона. ' + fix('T4'));
      if (!g.direction) diag('D7', 'warning', g.id, 'У цели не указано направление (максимизировать / минимизировать / удерживать). ' + fix('D7'));
      if (!g.src) diag('T12', 'warning', g.id, 'Цель без источника. ' + fix('T12'));
    });
    rec.causes.forEach(function (c) {
      if (!c.from || !c.to) diag('T6', 'error', c.id, 'Причинная связь «' + (c.phrase || c.verb || c.mechanism || '') + '»: не указаны носители причины и следствия. ' + fix('T6'));
      else { var EM = byId(rec.entities); [c.from, c.to].forEach(function (end) { var fe = EM[end]; if (fe && ['ENTITY', 'AGENT', 'ARTIFACT', 'RESOURCE'].indexOf(fe.kind) >= 0) diag('T6', 'error', c.id, (end === c.from ? 'Причина' : 'Следствие') + ' — объект «' + fe.label + '», а не событие, процесс или состояние. ' + fix('T6')); }); }
      if (c.from && c.to && !c.mechanism) diag('D4', 'warning', c.id, 'Причинная связь без механизма. ' + fix('D4'));
      if (c.from && c.to && c.sign !== 0 && c.evidence === 'observed') diag('D6', 'info', c.id, 'Причинная связь только по наблюдению. ' + fix('D6'));
      if (c.sign !== 0 && c.sign !== 1 && c.sign !== -1) diag('REF', 'error', c.id, 'Недопустимый знак ' + c.sign + '. ' + fix('REF'));
      if (!c.src) diag('T12', 'warning', c.id, 'Причинная связь без источника. ' + fix('T12'));
    });
    rec.relations.forEach(function (r) {
      if (r.kind === 'CONSTRAINT' && !r.srcKind) diag('T8', 'warning', r.id, 'Ограничение без типа источника (закон / ресурс / норма / решение). ' + fix('T8'));
      if (r.from && !ids[r.from]) diag('REF', 'error', r.id, 'Отношение ссылается на несуществующий «' + r.from + '». ' + fix('REF'));
      if (r.to && !ids[r.to]) diag('REF', 'error', r.id, 'Отношение ссылается на несуществующий «' + r.to + '». ' + fix('REF'));
    });
    // T11 mereology cycle
    var pe = rec.relations.filter(function (r) { return r.kind === 'PART_OF'; });
    if (pe.length) { var adj = {}; pe.forEach(function (r) { (adj[r.from] = adj[r.from] || []).push(r.to); }); var color = {};
      var cyc = false; (function dfs(u) { color[u] = 1; (adj[u] || []).forEach(function (v) { if (color[v] === 1) cyc = true; else if (!color[v]) dfs(v); }); color[u] = 2; })(Object.keys(adj)[0]);
      if (cyc) diag('T11', 'error', null, 'Цикл в отношении «часть—целое». ' + fix('T11')); }
    rec.interventions.forEach(function (iv) { if (!iv.what || !iv.affects || !iv.affects.length) diag('T9', 'warning', iv.id, 'Вмешательство без действия или без затрагиваемого состояния. ' + fix('T9')); });
    rec.scenarios.forEach(function (sc) { if (!sc.intervention) diag('D10', 'info', sc.id, 'Сценарий без реализующего вмешательства. ' + fix('D10')); });
    return out;
  };

  /* ---------------- dimension levels & Klir ---------------- */
  OPE.dimLevels = function (rec) {
    var s = rec.states, r = rec.relations, c = rec.causes, iv = rec.interventions.concat(rec.scenarios.map(function (x) { return { status: x.status || 'reported' }; }));
    var t = rec.time.kind; var series = rec.epistemics.data;
    var D = {};
    D.D1 = lvl(rec.entities.filter(function (x) { return x.status !== 'untyped' && x.status !== 'unknown'; }), 3); D.D2 = lvl(s, 3); D.D3 = lvl(r, 3); D.D5 = c.length ? lvl(c, 2) : 0;
    D.D4 = t === 'unknown' ? (series.length ? 0.5 : 0) : Math.min(1, (t === 'static' ? 0.7 : t === 'discrete' ? 0.8 : 1) + (series.length ? 0.2 : 0));
    D.D6 = lvl(iv, 1); D.D7 = lvl(rec.norms.concat(rec.goals), 1);
    var ep = rec.epistemics.data.concat(s.filter(function (x) { return x.status === 'measured' || x.status === 'observed'; }));
    D.D8 = Math.min(1, lvl(ep, 2) + (rec.epistemics.uncertainty.length ? 0.2 : 0) + (rec.epistemics.trl != null ? 0.1 : 0));
    D.X1 = Math.min(1, (rec.boundary.scope ? 0.5 : 0) + (rec.boundary.levels.length >= 2 ? 0.5 : 0) + (rec.boundary.spatial ? 0.3 : 0));
    D.X2 = lvl(rec.contradictions.filter(function (x) { return x.status === 'confirmed'; }), 1) * cov(rec.contradictions.filter(function (x) { return x.status === 'confirmed'; }).length, 1) || (rec.contradictions.some(function (x) { return x.status === 'detected'; }) ? 0.4 : 0);
    return D;
  };
  OPE.klir = function (rec, D) {
    var laws = rec.relations.filter(function (r) { return r.kind === 'DEFINITION' || r.kind === 'MECHANISM'; });
    var k = 0; if (rec.states.some(function (s) { return s.value != null; }) || rec.epistemics.data.length) k = 1;
    if (laws.length || rec.causes.some(function (c) { return c.mechanism; })) k = 2;
    if (k === 2 && ((new Set(laws.map(function (x) { return x.kind + ':' + (x.pattern || ''); }))).size >= 2 || rec.causes.length >= 2 || D.D3 >= 0.75)) k = 3;
    if (rec.contradictions.some(function (x) { return x.status === 'confirmed' && (x.type === 'TRANSFORMATION' || x.type === 'TRANSITION'); }) || rec.interventions.some(function (x) { return x.structural && x.status === 'confirmed'; })) k = 4;
    return k;
  };

  /* ---------------- OP-3 signature ---------------- */
  OPE.signature = function (rec) {
    var E = rec.entities, S = rec.states, R = rec.relations, C = rec.causes, N = rec.norms, G = rec.goals, I = rec.interventions, data = rec.epistemics.data;
    function hasRole(list, re) { return list.filter(function (x) { return (x.roles || []).concat([x.kind]).some(function (r) { return re.test(r); }); }); }
    var numeric = S.filter(function (s) { return s.scale === 'numeric' && s.variable; });
    var loops = OPE.loops(rec);
    var F = {};
    function f(id, items, k, note) { F[id] = { id: id, present: items.length > 0, n: items.length, level: lvl(items, k), evidence: note || '' }; }
    f('objects', E); f('agents', E.filter(function (x) { return x.kind === 'AGENT'; })); f('parties', E.filter(function (x) { return x.kind === 'AGENT' || (x.roles || []).indexOf('party') >= 0; }));
    f('resources', E.filter(function (x) { return x.kind === 'RESOURCE' || (x.roles || []).indexOf('resource') >= 0; })); f('terms', E.filter(function (x) { return x.status === 'confirmed'; }));
    f('states', S); f('measures', numeric); f('money', S.filter(function (s) { return s.unit === 'currency' || /€|\$|EUR|руб/.test(s.unit || ''); }));
    f('relations', R); f('hierarchy', R.filter(function (x) { return x.kind === 'PART_OF'; })); f('contributions', R.filter(function (x) { return x.kind === 'CONTRIBUTES'; }));
    f('structure_model', R.filter(function (x) { return x.kind === 'DEFINITION' || x.kind === 'MECHANISM'; })); f('multiple_models', R.filter(function (x) { return x.kind === 'DEFINITION' || x.kind === 'MECHANISM'; }));
    var net = R.filter(function (x) { return x.kind === 'STRUCTURE' || x.kind === 'FLOW'; }); var nodes = {}; net.forEach(function (x) { nodes[x.from] = 1; nodes[x.to] = 1; });
    F.network = { id: 'network', present: net.length >= 2 && Object.keys(nodes).length >= 3, n: net.length, level: net.length && Object.keys(nodes).length >= 3 ? lvl(net, 2) : 0, evidence: '' };
    F.transitions = { id: 'transitions', present: ['discrete', 'continuous', 'hybrid'].indexOf(rec.time.kind) >= 0, n: 1, level: ['continuous', 'hybrid'].indexOf(rec.time.kind) >= 0 ? 1 : rec.time.kind === 'discrete' ? 0.8 : 0, evidence: TM[rec.time.kind] || rec.time.kind };
    f('series', data.filter(function (d) { return d.temporal !== false; })); f('events', E.filter(function (x) { return x.kind === 'EVENT'; }));
    f('failures', E.filter(function (x) { return x.kind === 'EVENT' && hasRole([x], /fail|отказ|авари|outage|failure/i).length; }));
    f('requests', hasRole(E, /request|заявк|запрос|arrival/)); f('causal_claims', C);
    f('causality', C.filter(function (c) { return c.sign !== 0 && /observed|intervention|literature|measured/.test(c.evidence || ''); }));
    F.feedback = { id: 'feedback', present: loops.signed.length > 0, n: loops.signed.length, level: cov(loops.signed.length, 1), evidence: loops.signed.map(function (l) { return l.polarity; }).join(', ') };
    f('choices', I.concat(rec.scenarios)); f('limits', N.concat(S.filter(function (s) { return /capacity|limit|предел|мощност/i.test(s.label || ''); })));
    f('interventions', I.filter(function (x) { return x.evidence === 'intervention'; })); f('norms', N); f('objective', G); f('evaluator', G.filter(function (g) { return g.stakeholder; }));
    f('stakes', E.filter(function (x) { return hasRole([x], /cost|loss|затрат|потер|издерж|штраф|риск/i).length; }));
    var byVar = {}; N.forEach(function (n) { if (n.variable) byVar[n.variable] = (byVar[n.variable] || 0) + 1; });
    F.conflicting_norms = { id: 'conflicting_norms', present: Object.keys(byVar).some(function (k) { return byVar[k] >= 2; }), n: Object.keys(byVar).filter(function (k) { return byVar[k] >= 2; }).length, level: 0, evidence: '' };
    F.conflicting_norms.level = F.conflicting_norms.present ? lvl(N, 1) : 0;
    F.interests = { id: 'interests', present: new Set(G.map(function (g) { return g.stakeholder; }).filter(Boolean)).size >= 2, n: new Set(G.map(function (g) { return g.stakeholder; }).filter(Boolean)).size, level: G.length ? lvl(G, 2) : 0, evidence: '' };
    F.problem_statement = { id: 'problem_statement', present: G.length > 0 || !!rec.title, n: G.length, level: G.length ? lvl(G, 1) : 0.3, evidence: '' };
    f('data', data); f('observations', S.filter(function (s) { return s.status === 'measured' || s.status === 'observed'; }));
    F.uncertainty = { id: 'uncertainty', present: rec.epistemics.uncertainty.length > 0, n: rec.epistemics.uncertainty.length, level: rec.epistemics.uncertainty.length ? Math.min(1, 0.5 + 0.25 * rec.epistemics.uncertainty.length) : 0, evidence: rec.epistemics.uncertainty.join(', ') };
    F.levels = { id: 'levels', present: rec.boundary.levels.length >= 2, n: rec.boundary.levels.length, level: rec.boundary.levels.length ? Math.min(1, rec.boundary.levels.length / 2) : 0, evidence: rec.boundary.levels.join(' → ') };
    F.spatial = { id: 'spatial', present: !!rec.boundary.spatial, n: rec.boundary.spatial ? 1 : 0, level: rec.boundary.spatial ? 1 : 0, evidence: '' };
    f('contradictions', rec.contradictions.filter(function (x) { return x.status === 'confirmed'; }));
    var D = OPE.dimLevels(rec);
    return { schema: OPE.schemas.signature, features: F, dims: D, klir: OPE.klir(rec, D), time: rec.time.kind, uncertainty: rec.epistemics.uncertainty.length ? 'prob' : 'det' };
  };

  /* loops in the causal graph (signed); sign 0 edges make a loop unsigned */
  OPE.loops = function (rec) {
    var adj = {}; rec.causes.forEach(function (c) { if (c.from && c.to) (adj[c.from] = adj[c.from] || []).push({ to: c.to, sign: c.sign, id: c.id }); });
    rec.relations.forEach(function (r) { if (r.kind === 'AFFECTS' && r.from && r.to && r.sign) (adj[r.from] = adj[r.from] || []).push({ to: r.to, sign: r.sign, id: r.id }); });
    var seen = {}, out = [], nodes = Object.keys(adj).sort();
    nodes.forEach(function (start) { (function dfs(u, path, ids) { if (out.length >= 60) return; (adj[u] || []).forEach(function (e) { if (out.length >= 60) return; if (e.to === start && path.length >= 1) { var key = ids.slice().sort().join('|'); if (!seen[key]) { seen[key] = 1; var prod = 1, unsigned = false; ids.forEach(function (id) { var c = rec.causes.filter(function (x) { return x.id === id; })[0] || rec.relations.filter(function (x) { return x.id === id; })[0]; if (!c || c.sign === 0) unsigned = true; else prod *= c.sign; }); out.push({ nodes: path.concat(u), edges: ids.slice(), length: path.length + 1, sign: unsigned ? 0 : prod, polarity: unsigned ? 'unsigned' : prod > 0 ? 'reinforcing' : 'balancing' }); } } else if (ids.indexOf(e.id) < 0 && path.length < 7) dfs(e.to, path.concat(u), ids.concat(e.id)); }); })(start, [], []); });
    return { all: out, signed: out.filter(function (l) { return l.sign !== 0; }), reinforcing: out.filter(function (l) { return l.sign > 0; }), balancing: out.filter(function (l) { return l.sign < 0; }), unsigned: out.filter(function (l) { return l.sign === 0; }) };
  };

  /* ---------------- OP-4 alignment ---------------- */
  function timeMatch(rt, tt) {
    if (tt === 'none') return { v: 1, ok: true, note: 'теория не зависит от времени' };
    if (rt === 'unknown') return { v: 0.6, ok: null, note: 'класс времени записи неизвестен — H1 не проверена' };
    if (rt === tt) return { v: 1, ok: true, note: 'классы совпадают' };
    if ({ 'static|discrete': 1, 'discrete|static': 1, 'discrete|hybrid': 1, 'hybrid|discrete': 1, 'continuous|hybrid': 1, 'hybrid|continuous': 1 }[rt + '|' + tt]) return { v: 0.6, ok: null, note: 'классы совместимы, нужно обоснование (' + TM[rt] + ' → ' + TM[tt] + ')' };
    return { v: 0, ok: false, note: 'H1: запись — ' + TM[rt] + ', теория — ' + TM[tt] };
  }
  var HFIX = { H2: 'Нужно вмешательство с доказательством типа intervention (что будет, если изменить X?), эксперимент или механизм из литературы.', H3: 'У каждой числовой величины должна быть единица; без этого размерный анализ и проверка однородности невозможны.', H6: 'Кто оценивает исход и с какой шкалой? Для оптимизации и теории игр нужен оцениватель (сторона) и направление цели.' };
  var HDIM = { H1: 'D4', H2: 'D5', H3: 'D2', H4: 'D8', H6: 'D7' };
  function altTheories(reg, t, rt) { return reg.ufkb.theories.filter(function (x) { return x.id !== t.id && x.pattern === t.pattern && (x.time === rt || x.time === 'none'); }).map(function (x) { return x.id; }); }
  OPE.align = function (rec, sig, reg) {
    var F = sig.features, D = sig.dims, TH = {}; reg.ufkb.theories.forEach(function (t) { TH[t.id] = t; });
    var patOut = reg.patterns.map(function (p) {
      var req = p.predicates_v02.required, forb = p.predicates_v02.forbidden;
      var missing = req.filter(function (f) { return !F[f] || !F[f].present; }); var fh = forb.filter(function (f) { return F[f] && F[f].present; });
      var score = req.length ? (req.length - missing.length) / req.length : 0;
      return { id: p.id, name: p.name, status: fh.length ? 'EXCLUDED' : missing.length ? 'PARTIAL' : 'MATCHED', score: r2(score), missing: missing, forbidden_hit: fh, theories: p.theories, klir_min: p.klir_min, questions: p.questions };
    });
    var untyped = rec.entities.filter(function (e) { return e.status === 'untyped'; }).length;
    var EVAL_PATTERNS = { DECISION: 1, GAME: 1, OPT: 1, ALLOC: 1 }, UNIT_PATTERNS = { PHYS: 1, ECON: 1, CAPACITY: 1, EST: 1, IDENT: 1, FORECAST: 1, RISK: 1 };
    var unitless = rec.states.filter(function (s) { return s.scale === 'numeric' && !s.unit; }).length;
    var thOut = reg.ufkb.theories.map(function (t) {
      var p = patOut.filter(function (x) { return x.id === t.pattern; })[0] || { status: 'PARTIAL', score: 0, missing: [] };
      var reqLv = {}; var onto = 0, none = [];
      t.requires.forEach(function (d) { reqLv[d] = r2(D[d] || 0); onto += Math.min(1, (D[d] || 0) / 0.75); if (!(D[d] >= 0.3 - 1e-9)) none.push(d); });
      onto = t.requires.length ? onto / t.requires.length : 0;
      var tm = timeMatch(sig.time, t.time);
      var unc = t.uncertainty === 'det' ? 1 : (sig.uncertainty === t.uncertainty ? 1 : (sig.uncertainty === 'det' ? 0.5 : 0.75));
      var kl = sig.klir >= t.klir_min ? 1 : Math.max(0, sig.klir / Math.max(1, t.klir_min));
      var dataLv = t.requires.filter(function (d) { return d === 'D8' || d === 'D4'; }).map(function (d) { return D[d] || 0; }); var data = dataLv.length ? Math.min.apply(null, dataLv) : (D.D8 || 0);
      var hard = [];
      hard.push({ id: 'H1', name: 'Несовпадение класса времени', ok: tm.ok, detail: tm.note });
      if (t.id === 'S.CAUSAL' || t.pattern === 'CAUSAL') hard.push({ id: 'H2', name: 'Причинный вопрос без do-семантики', ok: F.interventions.present ? true : false, detail: F.interventions.present ? 'есть вмешательство с доказательством' : 'нет вмешательства с доказательством типа intervention — причинный вывод по наблюдениям невозможен' });
      if (UNIT_PATTERNS[t.pattern] && /[ATOMC]/.test(t.families)) hard.push({ id: 'H3', name: 'Размерная неоднородность', ok: unitless === 0, detail: unitless ? unitless + ' числовых величин без единицы' : 'у всех числовых величин есть единицы' });
      hard.push({ id: 'H4', name: 'Недостаточный уровень знания (Клир)', ok: sig.klir >= t.klir_min, detail: 'у записи ' + sig.klir + ', теории нужно ≥ ' + t.klir_min });
      if (EVAL_PATTERNS[t.pattern]) hard.push({ id: 'H6', name: 'Неизвестный оцениватель', ok: F.evaluator.present, detail: F.evaluator.present ? 'у цели есть сторона' : 'нет цели с заинтересованной стороной' });
      if (t.pattern === 'EST' || t.pattern === 'IDENT') hard.push({ id: 'H5', name: 'Неидентифицируемость', ok: null, detail: 'проверяется ядром синтеза (ранг якобиана), не онтологическим слоем' });
      var failed = hard.filter(function (h) { return h.ok === false; });
      var fits = { onto: r2(onto), struct: p.score, time: r2(tm.v), unc: r2(unc), klir: r2(kl), data: r2(data) };
      var score = r2(FIT_W.onto * fits.onto + FIT_W.struct * fits.struct + FIT_W.time * fits.time + FIT_W.unc * fits.unc + FIT_W.klir * fits.klir + FIT_W.data * fits.data);
      var status, k = 0;
      if (p.status === 'EXCLUDED' || failed.length) status = 'INCOMPATIBLE';
      else { if (p.status === 'MATCHED') k = 1; else k = 0; if (k === 1 && rec.confirmations.assumptions[t.id] === true) k = 2; if (k === 2 && t.requires.every(function (d) { return (D[d] || 0) >= 0.75; })) k = 3; if (k === 3 && rec.confirmations.models.built.indexOf(t.id) >= 0) k = 4; if (k === 4 && rec.confirmations.models.validated.indexOf(t.id) >= 0) k = 5; if (k === 5 && rec.confirmations.models.context.indexOf(t.id) >= 0) k = 6; status = STATUSES[k]; }
      return { id: t.id, name: t.name, pattern: t.pattern, families: t.families, time: t.time, uncertainty: t.uncertainty, klir_min: t.klir_min, requires: reqLv, missing_dims: none, fits: fits, score: score, hard: hard, status: status, rank: status === 'INCOMPATIBLE' ? -1 : k, answers: t.answers, assumptions: t.assumptions, limitations: t.limitations, composable_with: t.composable_with };
    });
    // composition: best non-incompatible theory per pattern; patterns ranked by match and by domain prior (share in the Atlas formula census)
    var PRIOR = {}; reg.patterns.forEach(function (p) { PRIOR[p.id] = (p.atlas_share || 0) / 100; });
    var best = {}; thOut.forEach(function (t) { if (t.status === 'INCOMPATIBLE') return; var b = best[t.pattern]; if (!b || t.rank > b.rank || (t.rank === b.rank && (t.score > b.score || (t.score === b.score && t.id < b.id)))) best[t.pattern] = t; });
    var prel = function (id) { var p = patOut.filter(function (x) { return x.id === id; })[0]; return (p.status === 'MATCHED' ? 2 : 1) + (PRIOR[id] || 0); };
    var selected = Object.keys(best).sort(function (a, b) { return prel(b) - prel(a) || best[b].score - best[a].score || a.localeCompare(b); }).slice(0, 5).map(function (k) { return best[k]; });
    var conflicts = [], undeclared = [], reconciliations = [];
    for (var i = 0; i < selected.length; i++) for (var j = i + 1; j < selected.length; j++) { var a = selected[i], b = selected[j];
      if (a.composable_with.indexOf(b.id) < 0 && b.composable_with.indexOf(a.id) < 0) undeclared.push({ kind: 'UNDECLARED', a: a.id, b: b.id, detail: 'совместимость не объявлена ни в одном паспорте — требуется обоснование инженером' });
      if (a.time !== b.time && a.time !== 'none' && b.time !== 'none') reconciliations.push({ kind: 'TIME', a: a.id, b: b.id, detail: TM[a.time] + ' vs ' + TM[b.time] + ': нужен интерфейс (например, сценарии из дискретной модели → вход статической)' });
      if (a.uncertainty !== b.uncertainty) reconciliations.push({ kind: 'UNCERTAINTY', a: a.id, b: b.id, detail: UN[a.uncertainty] + ' vs ' + UN[b.uncertainty] + ': нужна схема передачи неопределённости' }); }
    var maxRank = selected.reduce(function (m, t) { return Math.max(m, t.rank); }, -1);
    return { schema: OPE.schemas.alignment, patterns: patOut.sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); }), theories: thOut.sort(function (a, b) { return b.rank - a.rank || b.score - a.score || a.id.localeCompare(b.id); }),
      composition: { selected: selected.map(function (t) { return t.id; }), patterns: selected.map(function (t) { return t.pattern; }), conflicts: conflicts, reconciliations: reconciliations, undeclared: undeclared, status: selected.length ? 'COMPOSED' : 'NO_MODEL', note: reconciliations.length ? 'композиция предложена; ' + reconciliations.length + ' развязок времени/неопределённости требует обоснования' : 'композиция предложена без развязок' },
      ladder: { max: maxRank >= 0 ? STATUSES[maxRank] : null, counts: STATUSES.map(function (s, i) { return [s, thOut.filter(function (t) { return t.status === s; }).length]; }) },
      fit_weights: FIT_W, summary: { incompatible: thOut.filter(function (t) { return t.status === 'INCOMPATIBLE'; }).length, candidates: thOut.filter(function (t) { return t.status !== 'INCOMPATIBLE'; }).length, patterns_matched: patOut.filter(function (p) { return p.status === 'MATCHED'; }).length, patterns_partial: patOut.filter(function (p) { return p.status === 'PARTIAL'; }).length } };
  };

  /* ---------------- OP-5 DDD detector ---------------- */
  OPE.detectDDD = function (rec) {
    var out = [], L = OPE.loops(rec), label = {}; rec.entities.forEach(function (e) { label[e.id] = e.label; }); rec.states.forEach(function (s) { label[s.id] = s.label || s.variable; });
    function names(ids) { return (ids || []).map(function (id) { return label[id] || id || '?'; }).join(' → '); }
    function add(rule, type, name, participants, extra) { out.push(Object.assign({ id: 'ddd:' + type.toLowerCase() + ':' + (out.length + 1), rule: rule, type: type, name: name, participants: participants || [], status: 'detected', mechanism: '', evidence: [] }, extra || {})); }
    L.signed.forEach(function (l) { if (l.sign > 0) add('DDD-R1', 'TENSION', 'Усиливающий цикл', l.nodes, { mechanism: 'произведение знаков по циклу = +1', evidence: l.edges });
      else { var agents = l.nodes.filter(function (id) { var e = byId(rec.entities)[id]; return e && e.kind === 'AGENT'; }); var iv = rec.interventions.some(function (x) { return (x.affects || []).some(function (a) { return l.nodes.indexOf(a) >= 0; }); });
        if (agents.length && iv) add('DDD-R3', 'ADAPTATION', 'Балансирующий цикл с агентом', l.nodes, { mechanism: 'произведение знаков = −1, в цикле есть агент и вмешательство', evidence: l.edges }); else add('DDD-R2', 'TRADE_OFF', 'Балансирующий цикл без агента', l.nodes, { mechanism: 'произведение знаков = −1', evidence: l.edges }); } });
    L.unsigned.forEach(function (l) { add('DDD-R11', 'UNSIGNED_LOOP', 'Цикл с неизвестными знаками', l.nodes, { mechanism: 'есть связь со знаком 0', evidence: l.edges }); });
    var byVar = {}; rec.norms.forEach(function (n) { if (n.variable) (byVar[n.variable] = byVar[n.variable] || []).push(n); });
    Object.keys(byVar).forEach(function (v) { var ns = byVar[v]; for (var i = 0; i < ns.length; i++) for (var j = i + 1; j < ns.length; j++) { var a = ns[i], b = ns[j]; if (a.value == null || b.value == null) continue;
      var bad = (a.op === '<=' && b.op === '>=' && b.value > a.value) || (a.op === '>=' && b.op === '<=' && a.value > b.value) || (a.op === '=' && b.op === '=' && a.value !== b.value) || (a.op === '=' && ((b.op === '<=' && a.value > b.value) || (b.op === '>=' && a.value < b.value))) || (b.op === '=' && ((a.op === '<=' && b.value > a.value) || (a.op === '>=' && b.value < a.value)));
      if (bad) add('DDD-R4', 'CONTRADICTION', 'Несовместные нормы на одну величину', [v], { mechanism: a.op + ' ' + a.value + ' и ' + b.op + ' ' + b.value + ' не пересекаются', evidence: [a.id, b.id] }); } });
    // goals through causal chains (single-edge and path up to 3)
    var gv = rec.goals.map(function (g) { return { g: g, v: g.variable }; }).filter(function (x) { return x.v; });
    var edges = rec.causes.filter(function (c) { return c.from && c.to && c.sign !== 0; });
    function paths(u, v, depth) { if (depth === 0) return []; var res = []; edges.forEach(function (e) { if (e.from !== u) return; if (e.to === v) res.push([e]); else paths(e.to, v, depth - 1).forEach(function (p) { res.push([e].concat(p)); }); }); return res; }
    for (var i = 0; i < gv.length; i++) for (var j = 0; j < gv.length; j++) { if (i === j) continue; var A = gv[i], B = gv[j]; if (A.g.direction === 'min') continue; var ps = paths(A.v, B.v, 3); if (!ps.length) continue; var prod = 1; ps[0].forEach(function (e) { prod *= e.sign; }); var bWorsens = (B.g.direction === 'max' && prod < 0) || (B.g.direction === 'min' && prod > 0);
      if (bWorsens) add('DDD-R5', 'TRADE_OFF', 'Цель против цели через причинную цепочку', [A.v, B.v], { mechanism: 'улучшение «' + (A.g.phrase || label[A.v] || '') .slice(0, 40) + '» через ' + ps[0].length + ' связ' + (ps[0].length === 1 ? 'ь' : 'и') + ' ухудшает «' + (B.g.phrase || label[B.v] || '').slice(0, 40) + '»', evidence: ps[0].map(function (e) { return e.id; }) }); }
    rec.norms.filter(function (n) { return n.critical; }).forEach(function (n) { add('DDD-R6', 'THRESHOLD', 'Критическая норма-порог', [n.variable], { mechanism: 'норма «' + (n.issuer || '') + '» отмечена как критическая', evidence: [n.id] }); });
    rec.relations.filter(function (r) { return r.nonlinear; }).forEach(function (r) { add('DDD-R6', 'THRESHOLD', 'Нелинейная (кусочная) связь', [r.from, r.to], { mechanism: 'связь «' + (r.note || r.kind) + '» нелинейна', evidence: [r.id] }); });
    rec.causes.filter(function (c) { return c.conditions && c.conditions.length && c.from && c.to; }).forEach(function (c) { add('DDD-R6', 'THRESHOLD', 'Условная причинная связь', [c.from, c.to], { mechanism: 'связь действует при условии: ' + c.conditions.join(', '), evidence: [c.id] }); });
    var dyn = rec.time.kind === 'continuous' || rec.time.kind === 'hybrid';
    rec.states.filter(function (s) { return /degrad|износ|деград|старен|wear/i.test((s.roles || []).join(' ') + ' ' + (s.label || '')) && dyn && byVar[s.id]; }).forEach(function (s) { add('DDD-R7', 'DEGRADATION', 'Деградация во времени', [s.id], { mechanism: 'состояние «' + s.label + '» теряется со временем при наличии нормы', evidence: [s.id] }); });
    rec.interventions.filter(function (x) { return x.structural; }).forEach(function (x) { add('DDD-R8', 'TRANSFORMATION', 'Структурная перестройка', x.affects, { mechanism: 'вмешательство «' + (x.what || '') + '» меняет множество отношений', evidence: [x.id] }); });
    var hasThreshold = out.some(function (o) { return o.type === 'THRESHOLD'; });
    rec.interventions.filter(function (x) { return x.regime && hasThreshold; }).forEach(function (x) { add('DDD-R9', 'TRANSITION', 'Смена режима', x.affects, { mechanism: 'вмешательство «' + (x.what || '') + '» переводит систему через порог', evidence: [x.id] }); });
    if (rec.boundary.levels.length >= 2) { var lv = {}; rec.entities.forEach(function (e) { if (e.level != null) lv[e.id] = e.level; }); rec.relations.forEach(function (r) { if (r.kind !== 'PART_OF') return; var a = lv[r.from], b = lv[r.to]; if (a != null && b != null && Math.abs(a - b) === 1 && rec.states.some(function (s) { return s.of === r.from && s.emergent; })) add('DDD-R10', 'EMERGENCE', 'Эмерджентное свойство уровня', [r.from, r.to], { status: 'weak', mechanism: 'состояние уровня ' + a + ' связано только с уровнем ' + b, evidence: [r.id] }); }); }
    return { schema: OPE.schemas.ddd, objects: out, loops: { reinforcing: L.reinforcing.length, balancing: L.balancing.length, unsigned: L.unsigned.length }, by_type: out.reduce(function (m, o) { m[o.type] = (m[o.type] || 0) + 1; return m; }, {}) };
  };

  /* ---------------- OP-6 questions ---------------- */
  OPE.questions = function (rec, sig, al, ddd, diag, reg) {
    var F = sig.features, TH = {}; reg.ufkb.theories.forEach(function (t) { TH[t.id] = t; }); var FR = {}; reg.features.forEach(function (f) { FR[f.id] = f; });
    var out = [], seen = {};
    function q(trigger, text, target, unlocks, extra) { var key = trigger + '|' + target + '|' + text.slice(0, 40); if (seen[key]) return; seen[key] = 1; out.push(Object.assign({ id: 'q' + (out.length + 1), trigger: trigger, text: text, target: target, unlocks: unlocks.slice().sort(), priority: 0 }, extra || {})); }
    function unlockCount(ids) { return ids.reduce(function (s, id) { var t = al.theories.filter(function (x) { return x.id === id; })[0]; return s + (t ? Math.max(0.2, t.score) : 0); }, 0); }
    al.patterns.filter(function (p) { return p.status === 'PARTIAL' && p.score >= 0.5; }).forEach(function (p) { p.missing.forEach(function (f) { var fr = FR[f] || {}; q('predicate_missing', 'В записи нет признака «' + (fr.name || f) + '» (' + (fr.rule || '') + '). Паттерн «' + p.name + '» откроет теории: ' + p.theories.join(', ') + '. ' + p.questions, f, p.theories, { rule: fr.rule, dim: fr.dim }); }); });
    DIMS.forEach(function (d) { var others = al.theories.filter(function (x) { return x.status !== 'INCOMPATIBLE' && x.missing_dims.indexOf(d) >= 0; }); if (!others.length || (sig.dims[d] || 0) >= 0.3) return;
      q('dimension_gap', 'Измерение ' + d + ' («' + DIMNAME[d] + '») заполнено на уровне ' + r2(sig.dims[d] || 0) + ' — его требуют теории: ' + others.slice(0, 8).map(function (x) { return x.id; }).join(', ') + (others.length > 8 ? ' и ещё ' + (others.length - 8) : '') + '. Что известно о ' + DIMNAME[d] + ' в этой проблеме?', d, others.map(function (x) { return x.id; }), { rule: '', dim: d }); });
    // every blocking hard check becomes one aggregated question listing the theories it blocks
    var HDIMQ = { H1: 'D4', H2: 'D5', H3: 'D2', H4: 'D8', H6: 'D7' };
    ['H1', 'H2', 'H3', 'H4', 'H6'].forEach(function (hid) { var blk = al.theories.filter(function (x) { return x.status === 'INCOMPATIBLE' && x.hard.some(function (y) { return y.id === hid && y.ok === false; }); }); if (!blk.length) return;
      var detail = blk[0].hard.filter(function (y) { return y.id === hid; })[0].detail; var alts = hid === 'H1' ? altTheories(reg, TH[blk[0].id], sig.time) : [];
      var text = 'Проверка «' + blk[0].hard.filter(function (y) { return y.id === hid; })[0].name + '» блокирует ' + blk.length + ' теорий: ' + blk.slice(0, 7).map(function (x) { return x.id; }).join(', ') + (blk.length > 7 ? '…' : '') + '. ' + (HFIX[hid] || '') + (alts.length ? ' Альтернативы с классом времени записи: ' + alts.join(', ') + '.' : '') + ' Пример: ' + detail + '.';
      q(hid.toLowerCase() + '_blocked', text, hid, blk.map(function (x) { return x.id; }), { rule: hid, dim: HDIMQ[hid] }); });
    al.theories.filter(function (t) { return t.rank === 1; }).forEach(function (t) { q('assumption', 'Предпосылки теории ' + t.id + ': ' + t.assumptions + '. Подтверждаются ли они для вашей системы? Если нет — теория неприменима.', t.id, [t.id]); });
    ddd.objects.forEach(function (o) { var names = o.participants.map(function (id) { var e = byId(rec.entities)[id] || byId(rec.states)[id]; return e ? e.label : id; }).join(' → '); var rule = (reg.prb.ddd_rules.filter(function (r) { return r.id === o.rule; })[0] || {}); q('ddd_confirm', 'Обнаружен объект «' + o.type + '» — ' + o.name + ' (' + (rule.condition || '') + ') между: ' + names + '. Прочтение: ' + (rule.reading || '') + '. Подтвердите, отвергните или уточните участников.', o.type, [], { ddd: o.id }); });
    diag.filter(function (d) { return d.severity !== 'info'; }).forEach(function (d) { var rule = reg.prb.typing_rules_executable.filter(function (r) { return r.id === d.rule; })[0]; q('validator', (rule ? rule.fix : '') + ' (' + d.msg + ')', d.rule, []); });
    al.composition.conflicts.concat(al.composition.reconciliations || []).forEach(function (c) { q('composition_' + c.kind.toLowerCase(), 'Теории ' + c.a + ' и ' + c.b + ' различаются по ' + c.kind + ': ' + c.detail + '. Как они соединяются в одной модели?', c.kind, [c.a, c.b]); });
    out.forEach(function (x) { x.priority = r2(unlockCount(x.unlocks)); });
    out.sort(function (a, b) { return b.priority - a.priority || a.id.localeCompare(b.id); });
    return { schema: OPE.schemas.questions, questions: out, count: out.length };
  };

  /* ---------------- OP-7 audit (bulk, counterfactual unlock) ---------------- */
  OPE.audit = function (nodes, reg) {
    var blocks = {}, layers = {}, agg = {}; var reachTotal = 0, klirHist = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    var unlockAgg = {}; var n = nodes.length;
    function reach(dims, time) { return reg.ufkb.theories.filter(function (t) { return t.requires.every(function (d) { return (dims[d] || 0) > 0.3; }) && (t.time === 'none' || time === 'unknown' || t.time === time || (time === 'discrete' && t.time === 'hybrid') || (time === 'continuous' && t.time === 'hybrid')); }).map(function (t) { return t.id; }); }
    nodes.forEach(function (nd) {
      var dims = nd.dims || {}; var lv = {}; DIMS.forEach(function (d) { lv[d] = dims[d] === 2 ? 1 : dims[d] === 1 ? 0.5 : 0; });
      var R0 = reach(lv, nd.time); reachTotal += R0.length; klirHist[nd.klir == null ? 0 : nd.klir]++;
      var b = blocks[nd.b || '—'] = blocks[nd.b || '—'] || { n: 0, dims: DIMS.map(function () { return [0, 0, 0]; }), reach: 0, unlock: {} }; b.n++; b.reach += R0.length;
      var L = layers[nd.y || '—'] = layers[nd.y || '—'] || { n: 0, dims: DIMS.map(function () { return [0, 0, 0]; }) }; L.n++;
      DIMS.forEach(function (d, i) { var v = dims[d] || 0; b.dims[i][v]++; L.dims[i][v]++; var a = agg[d] = agg[d] || [0, 0, 0]; a[v]++; });
      // counterfactual: if an empty dimension were weak (0.5), which theories become reachable?
      DIMS.forEach(function (d) { if ((dims[d] || 0) !== 0) return; var lv2 = Object.assign({}, lv); lv2[d] = 0.5; var R1 = reach(lv2, nd.time); var gain = R1.filter(function (t) { return R0.indexOf(t) < 0; }); b.unlock[d] = (b.unlock[d] || 0) + gain.length; var ua = unlockAgg[d] = unlockAgg[d] || { gain: 0, nodes: 0, theories: {} }; ua.gain += gain.length; if (gain.length) ua.nodes++; gain.forEach(function (t) { ua.theories[t] = (ua.theories[t] || 0) + 1; }); });
    });
    var unlock = DIMS.filter(function (d) { return unlockAgg[d]; }).map(function (d) { var u = unlockAgg[d]; return { dim: d, name: DIMNAME[d], avg_gain: r2(u.gain / n), nodes_with_gain: u.nodes, top_theories: Object.keys(u.theories).sort(function (a, b) { return u.theories[b] - u.theories[a]; }).slice(0, 6).map(function (t) { return [t, u.theories[t]]; }) }; }).sort(function (a, b) { return b.avg_gain - a.avg_gain; });
    return { schema: OPE.schemas.audit, n: n, dims: DIMS, aggregate: agg, blocks: Object.keys(blocks).sort(function (a, b) { return blocks[b].n - blocks[a].n; }).map(function (k) { var b = blocks[k]; return { block: k, n: b.n, dims: b.dims, avg_reach: r2(b.reach / b.n), unlock: DIMS.reduce(function (m, d) { m[d] = b.unlock[d] || 0; return m; }, {}) }; }), layers: Object.keys(layers).map(function (k) { return { layer: k, n: layers[k].n, dims: layers[k].dims }; }), avg_reach: r2(reachTotal / n), klir_hist: klirHist, unlock: unlock };
  };

  /* ---------------- positioning pipeline ---------------- */
  OPE.position = function (rec, reg) {
    var diag = OPE.validate(rec, reg), sig = OPE.signature(rec), ddd = OPE.detectDDD(rec), al = OPE.align(rec, sig, reg), qs = OPE.questions(rec, sig, al, ddd, diag, reg);
    var errors = diag.filter(function (d) { return d.severity === 'error'; }).length;
    return { schema: 'ope.positioning/0.1', record_id: rec.id, title: rec.title, diagnostics: diag, errors: errors, signature: sig, ddd: ddd, alignment: al, questions: qs, status: errors ? 'NEEDS_RECONSTRUCTION' : 'POSITIONED', engine: 'ope/' + OPE.version };
  };

  /* Markdown fragment for a ТЗ */
  OPE.toTZ = function (rec, pos) {
    var L = []; L.push('## Онтологическое позиционирование: ' + (rec.title || rec.id), '');
    L.push('Статус: **' + pos.status + '** (ошибок типизации: ' + pos.errors + '; уровень Клира: ' + pos.signature.klir + '; класс времени: ' + (TM[pos.signature.time] || pos.signature.time) + ')', '');
    L.push('### Измерения проблемы'); L.push('| Измерение | Уровень | Что известно |'); L.push('|---|---|---|');
    DIMS.forEach(function (d) { var v = pos.signature.dims[d] || 0; L.push('| ' + d + ' ' + DIMNAME[d] + ' | ' + r2(v) + ' | ' + (v >= 0.75 ? 'сильное' : v > 0.3 ? 'слабое' : 'пусто — вопрос к инженеру') + ' |'); });
    L.push(''); L.push('### Паттерны'); L.push('| Паттерн | Статус | Нет признаков | Теории |'); L.push('|---|---|---|---|');
    pos.alignment.patterns.filter(function (p) { return p.status !== 'EXCLUDED'; }).slice(0, 10).forEach(function (p) { L.push('| ' + p.name + ' | ' + p.status + ' | ' + (p.missing.join(', ') || '—') + ' | ' + p.theories.slice(0, 4).join(', ') + ' |'); });
    L.push(''); L.push('### Теории-кандидаты'); L.push('| Теория | Статус | Соответствие | Блокирует | Отвечает на вопрос |'); L.push('|---|---|---|---|---|');
    pos.alignment.theories.filter(function (t) { return t.status !== 'INCOMPATIBLE'; }).slice(0, 8).forEach(function (t) { L.push('| ' + t.id + ' ' + t.name + ' | ' + t.status + ' | ' + t.score + ' | — | ' + t.answers + ' |'); });
    L.push(''); L.push('### Противоречия (ДДД)'); if (!pos.ddd.objects.length) L.push('Не обнаружены на текущей записи.'); else pos.ddd.objects.forEach(function (o) { L.push('- **' + o.type + '** — ' + o.name + '; участники: ' + o.participants.join(' → ') + '; ' + o.mechanism + ' (' + o.status + ')'); });
    L.push(''); L.push('### Вопросы к инженеру (по приоритету)'); pos.questions.questions.slice(0, 12).forEach(function (q, i) { L.push((i + 1) + '. ' + q.text + (q.unlocks.length ? ' _(открывает: ' + q.unlocks.slice(0, 5).join(', ') + ')_' : '')); });
    L.push(''); L.push('### Измерения и эксперименты'); var meas = pos.questions.questions.filter(function (q) { return q.trigger === 'dimension_gap' && (q.target === 'D8' || q.target === 'D4'); }).slice(0, 5);
    if (!meas.length) L.push('- Данных достаточно для текущего уровня; следующий шаг — проверка предпосылок теорий (ASSUMPTIONS_CHECKED).'); else meas.forEach(function (q) { L.push('- ' + q.text + ' Критерий остановки: если измерение не подтверждает наличие ' + DIMNAME[q.target] + ', теории из списка исключаются.'); });
    return L.join('\n');
  };
  OPE._const = { DIMS: DIMS, DIMNAME: DIMNAME, TM: TM, UN: UN, STATUSES: STATUSES };
  return OPE;
});

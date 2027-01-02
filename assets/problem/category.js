/* U3VE POEE — category layer for the problem basket.
   Objects carry typed port interfaces. Morphisms are declared structural
   refinements, not causal claims. A functor is accepted only when its object
   and morphism maps preserve source/target, ports, identity and sampled
   composition. Universal constructions are candidates unless a machine-checked
   universal witness exists; the UI must show that distinction. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var VERSION = "POEE-CAT-0.1";
  var SCHEMA = "u3ve.problem-category/1.0";
  var MORPHISM_KINDS = ["REFINEMENT", "EMBEDDING", "TRANSLATION", "REDUCTION", "MODEL_MAP", "COMPATIBILITY", "STRUCTURAL"];
  var STATUS = ["declared", "confirmed", "proposed", "rejected"];

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function clone(v) { return v == null ? null : JSON.parse(JSON.stringify(v)); }
  function byId(list) { var o = Object.create(null); arr(list).forEach(function (x) { if (x && x.id) o[x.id] = x; }); return o; }
  function uid(prefix, n) { return prefix + ":" + n; }
  function morphismId(prefix, n, src, dst) { return prefix + ":" + n + ":" + src + "->" + dst; }
  function issue(code, message, locus) { return { code: code, severity: "error", message: message, locus: locus || "", blocking: true }; }
  function warn(code, message, locus) { return { code: code, severity: "warning", message: message, locus: locus || "", blocking: false }; }

  function normalizeObject(input) {
    input = input || {};
    var c = PS.Ports ? PS.Ports.component({ id: str(input.id), label: str(input.label || input.id), kind: str(input.kind || "PROBLEM"),
      ports: arr(input.ports), meta: input.meta, provenance: input.provenance }) : { id: str(input.id), label: str(input.label || input.id), ports: arr(input.ports), meta: input.meta || {}, diagnostics: [] };
    return { id: c.id, label: c.label, kind: str(input.kind || c.kind || "PROBLEM"), ports: c.ports,
      signature: clone(input.signature || null), meta: clone(c.meta || {}), diagnostics: c.diagnostics,
      provenance: clone(c.provenance || { source: "engineer", ref: "" }) };
  }

  function normalizeMorphism(input) {
    input = input || {};
    var src = str(input.src || input.source), dst = str(input.dst || input.target);
    var kind = str(input.kind || "STRUCTURAL").toUpperCase();
    var diagnostics = [];
    if (!src || !dst) diagnostics.push(issue("CAT-MORPHISM", "Морфизм без src/dst", input.id));
    if (MORPHISM_KINDS.indexOf(kind) < 0) diagnostics.push(issue("CAT-MORPHISM", "Неизвестный вид морфизма: " + kind, input.id));
    return { id: str(input.id || morphismId("m", 0, src, dst)), src: src, dst: dst, kind: kind,
      portMap: clone(input.portMap || null), status: STATUS.indexOf(input.status) >= 0 ? input.status : "declared",
      provenance: clone(input.provenance || { source: "engineer", ref: "" }), diagnostics: diagnostics };
  }

  function category(input) {
    input = input || {};
    var objects = [], morphisms = [], diagnostics = [], seenO = Object.create(null), seenM = Object.create(null);
    arr(input.objects).forEach(function (o) { var x = normalizeObject(o); if (!x.id) return; if (seenO[x.id]) { diagnostics.push(issue("CAT-OBJECT", "Объект повторяется: " + x.id)); return; } seenO[x.id] = 1; objects.push(x); });
    arr(input.morphisms).forEach(function (m) { var x = normalizeMorphism(m); if (!x.id) return; if (seenM[x.id]) { diagnostics.push(issue("CAT-MORPHISM", "Морфизм повторяется: " + x.id)); return; } seenM[x.id] = 1; morphisms.push(x); });
    return { schema: SCHEMA, version: VERSION, id: str(input.id || "C"), label: str(input.label || input.id || "C"),
      objects: objects, morphisms: morphisms, diagnostics: diagnostics, meta: clone(input.meta || {}) };
  }

  function identity(cat, objId) {
    if (!byId(cat.objects)[objId]) return null;
    return { id: "id:" + objId, src: objId, dst: objId, kind: "IDENTITY", path: [], identity: true, status: "confirmed" };
  }

  function resolveMorphism(cat, m) {
    if (!m) return null;
    if (typeof m === "string") return byId(cat.morphisms)[m] || null;
    return m;
  }

  function compose(cat, a, b) {
    a = resolveMorphism(cat, a); b = resolveMorphism(cat, b);
    if (!a || !b) return { ok: false, error: "CAT-MORPHISM", message: "Морфизм не найден" };
    if (a.dst !== b.src) return { ok: false, error: "CAT-COMPOSE", message: "Не совпадают src/dst: " + a.dst + " != " + b.src };
    var path = (a.identity ? [] : arr(a.path && a.path.length ? a.path : [a.id]))
      .concat(b.identity ? [] : arr(b.path && b.path.length ? b.path : [b.id]));
    return { ok: true, morphism: { id: "compose:" + a.id + ";" + b.id, src: a.src, dst: b.dst,
      kind: "COMPOSITION", path: path, identity: path.length === 0, status: [a.status, b.status].indexOf("proposed") >= 0 ? "proposed" : "confirmed" } };
  }

  function sampleTriples(morphisms) {
    var out = [], limit = 1200;
    for (var i = 0; i < morphisms.length && out.length < limit; i++) {
      for (var j = 0; j < morphisms.length && out.length < limit; j++) {
        if (morphisms[i].dst !== morphisms[j].src) continue;
        for (var k = 0; k < morphisms.length && out.length < limit; k++) {
          if (morphisms[j].dst !== morphisms[k].src) continue;
          out.push([morphisms[i], morphisms[j], morphisms[k]]);
        }
      }
    }
    return out;
  }

  function check(cat) {
    cat = cat || category({});
    var O = byId(cat.objects), diagnostics = arr(cat.diagnostics).slice();
    var cycles = 0;
    arr(cat.morphisms).forEach(function (m) {
      if (!O[m.src]) diagnostics.push(issue("CAT-SRC", "Нет объекта src: " + m.src, m.id));
      if (!O[m.dst]) diagnostics.push(issue("CAT-DST", "Нет объекта dst: " + m.dst, m.id));
      if (m.src === m.dst) cycles++;
    });
    var identityOk = true, assocOk = true, closureOk = true;
    arr(cat.morphisms).forEach(function (m) {
      var left = compose(cat, identity(cat, m.src), m);
      var right = compose(cat, m, identity(cat, m.dst));
      if (!left.ok || !right.ok || left.morphism.path.join("|") !== arr(m.path && m.path.length ? m.path : [m.id]).join("|") || right.morphism.path.join("|") !== arr(m.path && m.path.length ? m.path : [m.id]).join("|")) identityOk = false;
    });
    var triples = sampleTriples(cat.morphisms);
    triples.forEach(function (t) {
      var a = compose(cat, t[0], t[1]), b = compose(cat, t[1], t[2]);
      if (!a.ok || !b.ok) { closureOk = false; return; }
      var l = compose(cat, a.morphism, t[2]), r = compose(cat, t[0], b.morphism);
      if (!l.ok || !r.ok || l.morphism.path.join("|") !== r.morphism.path.join("|")) assocOk = false;
    });
    var ok = diagnostics.filter(function (d) { return d.severity === "error"; }).length === 0 && identityOk && assocOk && closureOk;
    return { schema: "u3ve.problem-category-check/1.0", ok: ok, objects: cat.objects.length, morphisms: cat.morphisms.length,
      laws: { identity: identityOk, associativity: assocOk, closure: closureOk },
      cycles: cycles, sampleTriples: triples.length, diagnostics: diagnostics,
      note: "Проверяются только объявленные морфизмы; свободная категория не доказывает причинность." };
  }

  function fromPortfolio(pf, index, opts) {
    opts = opts || {};
    if (!PS.Ports) return category({ id: "C.problem", objects: [], morphisms: [], meta: { error: "Ports module is not loaded" } });
    var ported = PS.Ports.fromPortfolio(pf, index, opts);
    var objects = ported.components.map(function (c) {
      var inst = arr(pf && pf.instances).filter(function (x) { return "problem:" + x.id === c.id; })[0];
      return normalizeObject({ id: c.id, label: c.label, kind: c.kind, ports: c.ports, meta: c.meta,
        signature: inst && inst.profile ? { profile: clone(inst.profile), mat: clone(inst.mathReadiness || null) } : null,
        provenance: c.provenance });
    });
    var morphisms = ported.connections.filter(function (e) { return e.status === "confirmed"; }).map(function (e, i) {
      return normalizeMorphism({ id: "m:" + str(e.relationType || "PORT") + ":" + i, src: e.from.component, dst: e.to.component,
        kind: "REFINEMENT", status: "confirmed", portMap: { from: e.from.port, to: e.to.port, domain: e.domain },
        provenance: e.provenance });
    });
    var cat = category({ id: "C.problem", label: "Problem basket", objects: objects, morphisms: morphisms, meta: { source: "portfolio" } });
    var v = check(cat);
    cat.check = v;
    return { category: cat, check: v, ports: ported, diagnostics: v.diagnostics.concat(ported.mapping || []) };
  }

  function fromTheories(theories, opts) {
    opts = opts || {};
    var objects = arr(theories).map(function (t) { return normalizeObject(PS.Ports ? PS.Ports.fromTheory(t) : { id: "theory:" + t.id, label: t.name, ports: [], meta: { passport: t } }); });
    var morphisms = arr(opts.morphisms).map(normalizeMorphism);
    var cat = category({ id: "D.formal", label: "Formal models", objects: objects, morphisms: morphisms, meta: { source: "ufkb" } });
    cat.check = check(cat);
    return cat;
  }

  function image(map, id) {
    if (!map) return null;
    var v = map[id];
    if (v == null) return null;
    if (typeof v === "string") return { target: v, portMap: null };
    return { target: str(v.target || v.id), portMap: v.portMap || null };
  }

  function portPreserved(sourcePort, targetPort, mapping) {
    if (!sourcePort || !targetPort) return { ok: false, code: "CAT-PORT-MISSING", message: "Порт не найден в образе" };
    if (sourcePort.domain !== targetPort.domain) return { ok: false, code: "CAT-PORT-DOMAIN", message: sourcePort.domain + " -> " + targetPort.domain };
    if (sourcePort.kind !== targetPort.kind) return { ok: false, code: "CAT-PORT-KIND", message: sourcePort.kind + " -> " + targetPort.kind };
    if (sourcePort.unit !== targetPort.unit) {
      var Units = U.IRMI && U.IRMI.units;
      if (!Units || !Units.compatible(sourcePort.unit, targetPort.unit)) return { ok: false, code: "CAT-PORT-UNIT", message: sourcePort.unit + " -> " + targetPort.unit };
    }
    return { ok: true, code: "", message: "" };
  }

  function checkFunctor(f) {
    f = f || {};
    var S = f.source, T = f.target, O = byId(S && S.objects), TO = byId(T && T.objects), M = byId(S && S.morphisms), TM = byId(T && T.morphisms);
    var missingObjects = [], missingMorphisms = [], errors = [], warnings = [], checked = [];
    arr(S && S.objects).forEach(function (o) {
      var im = image(f.objectMap, o.id);
      if (!im || !im.target || !TO[im.target]) { missingObjects.push(o.id); return; }
      if (im.portMap) {
        Object.keys(im.portMap).forEach(function (fromPort) {
          var a = PS.Ports ? PS.Ports.findPort(o, fromPort) : null, b = PS.Ports ? PS.Ports.findPort(TO[im.target], im.portMap[fromPort]) : null;
          var p = portPreserved(a, b, im.portMap);
          if (!p.ok) errors.push(issue(p.code, p.message + " (" + o.id + "." + fromPort + ")", "objectMap"));
        });
      }
      checked.push(o.id);
    });
    arr(S && S.morphisms).filter(function (m) { return m.status !== "proposed" && m.status !== "rejected"; }).forEach(function (m) {
      var im = image(f.morphismMap, m.id);
      if (!im || !im.target || !TM[im.target]) { missingMorphisms.push(m.id); return; }
      var target = TM[im.target];
      var srcImage = image(f.objectMap, m.src), dstImage = image(f.objectMap, m.dst);
      if (!srcImage || !dstImage || target.src !== srcImage.target || target.dst !== dstImage.target) {
        errors.push(issue("CAT-FUNCTOR", "Морфизм не сохраняет src/dst: " + m.id, "morphismMap"));
      }
      if (im.portMap) {
        var a = PS.Ports ? PS.Ports.findPort(O[m.src], im.portMap.from) : null;
        var b = PS.Ports ? PS.Ports.findPort(TO[target.src], im.portMap.to) : null;
        var p = portPreserved(a, b, im.portMap);
        if (!p.ok) errors.push(issue(p.code, p.message + " (" + m.id + ")", "morphismMap"));
      }
      checked.push(m.id);
    });
    var confirmed = arr(S && S.morphisms).filter(function (m) { return m.status !== "proposed" && m.status !== "rejected"; });
    var pairs = [];
    confirmed.forEach(function (a) {
      confirmed.forEach(function (b) {
        if (a.dst !== b.src) return;
        if (!image(f.morphismMap, a.id) || !image(f.morphismMap, b.id)) return;
        pairs.push([a, b]);
      });
    });
    pairs.slice(0, 300).forEach(function (p) {
      var sComp = compose(S, p[0], p[1]);
      if (!sComp.ok) return;
      var ia = image(f.morphismMap, p[0].id), ib = image(f.morphismMap, p[1].id);
      var tComp = compose(T, TM[ia.target], TM[ib.target]);
      if (!tComp.ok || tComp.morphism.path.join("|") !== sComp.morphism.path.join("|")) {
        errors.push(issue("CAT-FUNCTOR", "Композиция не сохраняется: " + p[0].id + " ; " + p[1].id, "composition"));
      }
    });
    if (missingObjects.length) warnings.push(warn("CAT-PARTIAL", "Нет образа объекта: " + missingObjects.length, "objectMap"));
    if (missingMorphisms.length) warnings.push(warn("CAT-PARTIAL", "Нет образа морфизма: " + missingMorphisms.length, "morphismMap"));
    var status = errors.length ? "NOT_FUNCTOR" : (missingObjects.length || missingMorphisms.length ? "PARTIAL_FUNCTOR" : "FUNCTOR");
    return { schema: "u3ve.problem-functor-check/1.0", status: status, errors: errors, warnings: warnings,
      missingObjects: missingObjects, missingMorphisms: missingMorphisms, checked: checked,
      note: "Функтор — не ярлык: объектная и морфизмная части должны сохранять src/dst, порты, identity и композицию." };
  }

  function functor(input) {
    input = input || {};
    return { id: str(input.id || "F"), source: input.source, target: input.target,
      objectMap: clone(input.objectMap || {}), morphismMap: clone(input.morphismMap || {}),
      provenance: clone(input.provenance || { source: "engineer", ref: "" }) };
  }

  function naturalTransformation(input) {
    input = input || {};
    return { id: str(input.id || "eta"), sourceFunctor: input.sourceFunctor, targetFunctor: input.targetFunctor,
      components: clone(input.components || {}), provenance: clone(input.provenance || { source: "engineer", ref: "" }) };
  }

  function checkNaturality(nat) {
    nat = nat || {};
    var S = nat.sourceFunctor && nat.sourceFunctor.source, T = nat.sourceFunctor && nat.sourceFunctor.target;
    var F = nat.sourceFunctor || {}, G = nat.targetFunctor || {};
    if (!S || !T) return { schema: "u3ve.problem-naturality/1.0", status: "UNCHECKED", squares: [], errors: [issue("CAT-NAT", "Нет исходной категории")], note: "Естественность не проверена." };
    var TO = byId(T.objects), TM = byId(T.morphisms), squares = [], errors = [], missing = [];
    arr(S.objects).forEach(function (o) {
      var c = nat.components[o.id];
      if (!c) { missing.push(o.id); return; }
      var imgF = image(F.objectMap, o.id), imgG = image(G.objectMap, o.id);
      var m = TM[typeof c === "string" ? c : (c.target || c.id)];
      if (!m || !imgF || !imgG || m.src !== imgF.target || m.dst !== imgG.target) errors.push(issue("CAT-NAT", "Компонента не соединяет F(" + o.id + ") и G(" + o.id + ")", o.id));
    });
    arr(S.morphisms).filter(function (m) { return m.status !== "proposed" && m.status !== "rejected"; }).forEach(function (f) {
      var fs = image(F.morphismMap, f.id), gs = image(G.morphismMap, f.id);
      var a = nat.components[f.src], b = nat.components[f.dst];
      if (!fs || !gs || !a || !b) return;
      var fm = TM[fs.target], gm = TM[gs.target];
      var etaA = TM[typeof a === "string" ? a : a.target], etaB = TM[typeof b === "string" ? b : b.target];
      if (!fm || !gm || !etaA || !etaB) { missing.push(f.id); return; }
      var left = compose(T, etaB, fm), right = compose(T, gm, etaA);
      if (!left.ok || !right.ok) { missing.push(f.id); return; }
      squares.push({ morphism: f.id, left: left.morphism.path, right: right.morphism.path, ok: left.morphism.path.join("|") === right.morphism.path.join("|") });
      if (left.morphism.path.join("|") !== right.morphism.path.join("|")) errors.push(issue("CAT-NAT", "Квадрат не коммутирует: " + f.id, f.id));
    });
    var status = errors.length ? "NATURALITY_FAILED" : (missing.length ? "UNCHECKED" : "NATURAL");
    return { schema: "u3ve.problem-naturality/1.0", status: status, squares: squares, errors: errors, missing: missing,
      note: "Естественное преобразование сравнивает две модели покомпонентно; отсутствие квадрата не объявляется естественностью." };
  }

  function portKey(p) { return [p.sem_type, p.domain, p.direction, p.kind].join("|"); }
  function mergePorts(a, b) {
    var out = [], by = Object.create(null), conflicts = [];
    arr(a).concat(arr(b)).forEach(function (p) {
      var k = portKey(p);
      if (!by[k]) { by[k] = clone(p); out.push(by[k]); return; }
      if (String(by[k].unit) !== String(p.unit)) conflicts.push({ key: k, left: by[k].unit, right: p.unit });
    });
    return { ports: out, conflicts: conflicts };
  }
  function mergeSignature(a, b) {
    a = clone(a) || {}; b = clone(b) || {};
    var out = { dims: {}, sources: [a, b] }, conflicts = [];
    var da = a.dims || {}, db = b.dims || {};
    Object.keys(da).forEach(function (k) { out.dims[k] = { value: da[k], status: "left" }; });
    Object.keys(db).forEach(function (k) {
      if (!out.dims[k]) out.dims[k] = { value: db[k], status: "right" };
      else if (JSON.stringify(out.dims[k].value) !== JSON.stringify(db[k])) {
        out.dims[k] = { value: null, status: "conflict", left: out.dims[k].value, right: db[k] };
        conflicts.push(k);
      } else out.dims[k].status = "shared";
    });
    return { signature: out, conflicts: conflicts };
  }

  function pushout(left, right, opts) {
    opts = opts || {};
    var L = normalizeObject(left), R = normalizeObject(right);
    var merged = mergePorts(L.ports, R.ports);
    var sig = mergeSignature(L.signature, R.signature);
    var conflicts = merged.conflicts.concat(sig.conflicts.map(function (k) { return { key: "signature:" + k }; }));
    var outId = str(opts.id || "pushout:" + L.id + "+" + R.id);
    var out = { id: outId, label: str(opts.label || "(" + L.label + " ⊔ " + R.label + ")"),
      kind: "PUSHOUT", ports: merged.ports, signature: sig.signature, sources: [L.id, R.id],
      universal: false, status: "CANDIDATE", conflicts: conflicts,
      diagnostics: conflicts.map(function (c) { return issue("CAT-PUSHOUT", "Конфликт общего интерфейса: " + str(c.key), outId); }),
      note: "Кандидат pushout: общий интерфейс склеен, но универсальное свойство не доказано." };
    return out;
  }

  function pullback(left, right, opts) {
    opts = opts || {};
    var L = normalizeObject(left), R = normalizeObject(right);
    var by = Object.create(null);
    arr(R.ports).forEach(function (p) { by[portKey(p)] = p; });
    var shared = arr(L.ports).filter(function (p) { return !!by[portKey(p)]; });
    return { id: str(opts.id || "pullback:" + L.id + "+" + R.id), label: str(opts.label || "(" + L.label + " × " + R.label + ")"),
      kind: "PULLBACK", ports: shared, signature: { dims: {}, sources: [L.signature, R.signature] },
      sources: [L.id, R.id], universal: false, status: "CANDIDATE",
      diagnostics: [], note: "Кандидат pullback: общий интерфейс выделен; универсальное свойство не доказано." };
  }

  function unit() { return normalizeObject({ id: "basket:unit", label: "∅", kind: "UNIT", ports: [], signature: { dims: {} } }); }
  function parallel(a, b) { return pushout(a, b, { id: "basket:parallel", label: "(" + str(a.id || a) + " ∥ " + str(b.id || b) + ")" }); }
  function checkMonoid(a, b, c) {
    var u = unit();
    var left = parallel(a, b), right = parallel(b, a);
    var assocL = parallel(parallel(a, b), c || unit()), assocR = parallel(a, parallel(b, c || unit()));
    function keys(o) { return arr(o.ports).map(portKey).sort().join(";"); }
    return { schema: "u3ve.problem-monoid/1.0",
      unitLeft: keys(parallel(u, a)) === keys(a), unitRight: keys(parallel(a, u)) === keys(a),
      commutativeOnPorts: keys(left) === keys(right), associativeOnPorts: keys(assocL) === keys(assocR),
      status: "CHECKED_ON_INTERFACES", note: "Проверены только интерфейсы и выбранные уравнения; когерентность моноидальной категории не доказана." };
  }

  PS.Category = { VERSION: VERSION, SCHEMA: SCHEMA, MORPHISM_KINDS: MORPHISM_KINDS,
    category: category, object: normalizeObject, morphism: normalizeMorphism, identity: identity, compose: compose, check: check,
    fromPortfolio: fromPortfolio, fromTheories: fromTheories, functor: functor, checkFunctor: checkFunctor,
    naturalTransformation: naturalTransformation, checkNaturality: checkNaturality,
    pushout: pushout, pullback: pullback, unit: unit, parallel: parallel, checkMonoid: checkMonoid,
    portKey: portKey, mergePorts: mergePorts, mergeSignature: mergeSignature };
})(typeof window !== "undefined" ? window : globalThis);

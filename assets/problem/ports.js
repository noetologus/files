/* U3VE POEE — typed port discipline for the problem basket.
   A port is not a label: direction, semantic domain, kind, unit, scope and
   cardinality decide whether two problem/model interfaces may be connected.
   No default value, unit or adapter is invented; every refusal is retained in
   an unresolved ledger. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var VERSION = "POEE-PORTS-0.1";
  var SCHEMA = "u3ve.problem-ports/1.0";
  var DIRECTIONS = ["IN", "OUT"];
  var KINDS = ["VALUE", "SERIES", "CONSTRAINT", "OBJECTIVE"];
  var CARDINALITY = ["ONE", "MANY"];
  var DOMAINS = {
    ENTITY: "сущность / роль",
    STATE: "состояние / величина",
    RELATION: "отношение / структура",
    TIME: "время / горизонт",
    CAUSE: "причина / механизм",
    MODALITY: "модальность / условие",
    GOAL: "цель / функция",
    NORM: "норма / долженствование",
    CONSTRAINT: "ограничение допустимого",
    EVIDENCE: "свидетельство / обоснование",
    DATA: "данные / наблюдения",
    MODEL: "модель / формальная структура",
    QUANTITY: "количественная величина",
    DECISION: "решение / управление",
    RISK: "риск / неопределённость"
  };
  var ROLES = ["FLOW", "SOURCE", "SINK", "BUS", "POTENTIAL", "CONSTRAINT", "EVIDENCE", "MODEL", "DECISION"];
  var STATUS = ["declared", "confirmed", "proposed", "rejected"];

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function clone(v) { return v == null ? null : JSON.parse(JSON.stringify(v)); }
  function issue(code, message, locus, next) {
    return { code: code, severity: "error", message: message, locus: locus || "", next_action: next || "Исправить интерфейс или добавить проверенный адаптер", blocking: true };
  }
  function warn(code, message, locus, next) {
    return { code: code, severity: "warning", message: message, locus: locus || "", next_action: next || "Проверить интерфейс", blocking: false };
  }
  function prefix(semType) { return str(semType).split(".")[0].toUpperCase(); }
  function inferDomain(semType) {
    var p = prefix(semType);
    return DOMAINS[p] ? p : "";
  }
  function fnv(v) {
    return U.FNV1a && U.FNV1a.hex64 ? "fnv64:" + U.FNV1a.hex64(JSON.stringify(v)) : "fnv64:0000000000000000";
  }

  function normalizePort(input, fallback) {
    input = input || {}; fallback = fallback || {};
    var id = str(input.id || input.name || fallback.id);
    var sem = str(input.sem_type || input.semType || id);
    var domain = str(input.domain || fallback.domain || inferDomain(sem)).toUpperCase();
    var direction = str(input.direction || input.dir || fallback.direction || "IN").toUpperCase();
    var kind = str(input.kind || fallback.kind || "VALUE").toUpperCase();
    var role = str(input.role || fallback.role || (kind === "CONSTRAINT" ? "CONSTRAINT" : "FLOW")).toUpperCase();
    var unit = input.unit == null ? (fallback.unit == null ? (domain === "QUANTITY" ? "unknown" : "1") : fallback.unit) : str(input.unit);
    var cardinality = str(input.cardinality || fallback.cardinality || "ONE").toUpperCase();
    var diagnostics = [];
    if (!id) diagnostics.push(issue("PORT-ID", "Порт без id/name", "port"));
    if (DIRECTIONS.indexOf(direction) < 0) diagnostics.push(issue("PORT-DIRECTION", "Неизвестное направление: " + direction, id));
    if (KINDS.indexOf(kind) < 0) diagnostics.push(issue("PORT-KIND", "Неизвестный kind: " + kind, id));
    if (!DOMAINS[domain]) diagnostics.push(issue("PORT-DOMAIN", "Неизвестный domain: " + domain, id));
    if (CARDINALITY.indexOf(cardinality) < 0) diagnostics.push(issue("PORT-CARDINALITY", "Неизвестная cardinality: " + cardinality, id));
    if (ROLES.indexOf(role) < 0) diagnostics.push(issue("PORT-ROLE", "Неизвестная role: " + role, id));
    if (domain === "QUANTITY" && (!unit || unit === "unknown")) diagnostics.push(issue("PORT-UNIT", "Для QUANTITY нужен явный unit", id));
    return {
      id: id, name: id, label: str(input.label || id), direction: direction, kind: kind,
      sem_type: sem, domain: domain, role: role, unit: unit, cardinality: cardinality,
      required: input.required == null ? false : !!input.required,
      scope: clone(input.scope || fallback.scope || {}),
      uncertainty: clone(input.uncertainty || { type: "NONE", payload: null }),
      provenance: clone(input.provenance || fallback.provenance || { source: "engineer", ref: "" }),
      status: STATUS.indexOf(input.status) >= 0 ? input.status : "declared",
      diagnostics: diagnostics
    };
  }

  function component(input) {
    input = input || {};
    var ports = [], seen = Object.create(null), diagnostics = [];
    arr(input.ports).forEach(function (p) {
      var n = normalizePort(p);
      if (!n.id) return;
      if (seen[n.id]) { diagnostics.push(issue("PORT-DUPLICATE", "Порт повторяется: " + n.id, input.id + "." + n.id)); return; }
      seen[n.id] = 1; ports.push(n);
    });
    return { id: str(input.id), label: str(input.label || input.id), kind: str(input.kind || "PROBLEM"),
      ports: ports, meta: clone(input.meta || {}), provenance: clone(input.provenance || { source: "engineer", ref: "" }), diagnostics: diagnostics };
  }

  function findComponent(components, id) { return arr(components).filter(function (c) { return c.id === id; })[0] || null; }
  function findPort(comp, id) {
    if (!comp) return null;
    return arr(comp.ports).filter(function (p) { return p.id === id || p.name === id; })[0] || null;
  }
  function endpoint(x) {
    if (!x) return null;
    if (typeof x === "string") {
      var at = x.lastIndexOf(".");
      return at < 1 ? null : { component: x.slice(0, at), port: x.slice(at + 1) };
    }
    return { component: str(x.component || x.model), port: str(x.port || x.name) };
  }
  function portKey(compId, portId) { return compId + "." + portId; }

  function scopeConflict(a, b) {
    a = a || {}; b = b || {};
    if (a.spatial && b.spatial && a.spatial !== b.spatial) return "spatial: " + a.spatial + " vs " + b.spatial;
    if (a.dt != null && b.dt != null && Number(a.dt) !== Number(b.dt)) return "dt: " + a.dt + " vs " + b.dt;
    if (a.horizon != null && b.horizon != null && Number(a.horizon) !== Number(b.horizon)) return "horizon: " + a.horizon + " vs " + b.horizon;
    var ar = arr(a.assumptions_ref), br = arr(b.assumptions_ref);
    var conflict = ar.filter(function (x) { return /^conflict:/.test(x) && br.indexOf(x) < 0; });
    if (conflict.length) return "assumption: " + conflict.join(", ");
    return "";
  }

  function unitCheck(a, b) {
    if (a.unit === b.unit) return { ok: true, error: "" };
    var Units = U.IRMI && U.IRMI.units;
    if (!Units) return { ok: false, error: "units: " + a.unit + " vs " + b.unit };
    if (!Units.known(a.unit) || !Units.known(b.unit)) return { ok: false, error: "unknown unit: " + (!Units.known(a.unit) ? a.unit : b.unit) };
    return Units.compatible(a.unit, b.unit) ? { ok: true, error: "" } : { ok: false, error: "unit: " + a.unit + " vs " + b.unit };
  }

  function compatible(from, to, opts) {
    opts = opts || {};
    var errors = [], warnings = [];
    if (!from || !to) return { ok: false, errors: [issue("PORT-REF", "Порт не найден", "")], warnings: [] };
    var a = normalizePort(from), b = normalizePort(to);
    if (a.status === "rejected" || b.status === "rejected") errors.push(issue("PORT-STATUS", "Отклонённый порт нельзя соединять", a.id + " -> " + b.id));
    if (a.direction !== "OUT" || b.direction !== "IN") errors.push(issue("PORT-DIRECTION", "Соединение требует OUT -> IN", a.id + " (" + a.direction + ") -> " + b.id + " (" + b.direction + ")"));
    if (a.domain !== b.domain) errors.push(issue("PORT-DOMAIN", "Домены не совпадают: " + a.domain + " -> " + b.domain, a.id + " -> " + b.id));
    if (a.kind !== b.kind) errors.push(issue("PORT-KIND", "Типы не совпадают: " + a.kind + " -> " + b.kind, a.id + " -> " + b.id));
    if (a.role === "BUS" && b.role === "BUS") errors.push(issue("PORT-BUS", "Шина не соединяется напрямую с шиной", a.id + " -> " + b.id));
    var u = unitCheck(a, b);
    if (!u.ok) errors.push(issue("PORT-UNIT", u.error, a.id + " -> " + b.id));
    var sc = scopeConflict(a.scope, b.scope);
    if (sc) errors.push(issue("PORT-SCOPE", "Scope несовместим: " + sc, a.id + " -> " + b.id));
    if (opts.adapter) {
      var ad = opts.adapter;
      if (ad.status !== "TESTED" && ad.status !== "VALIDATED") errors.push(issue("PORT-ADAPTER", "Адаптер не проверен: " + str(ad.id), a.id + " -> " + b.id));
      if (!arr(ad.tests).length) errors.push(issue("PORT-ADAPTER", "Адаптер без тестов: " + str(ad.id), a.id + " -> " + b.id));
      if (ad.lossy) warnings.push(warn("PORT-LOSSY", "Адаптер теряет информацию: " + str(ad.loss_note || ad.id), a.id + " -> " + b.id));
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings, from: a, to: b };
  }

  function connectionId(n, from, to) { return "conn:" + n + ":" + from.component + "." + from.port + "->" + to.component + "." + to.port; }

  function connect(components, fromRef, toRef, opts) {
    opts = opts || {};
    var from = endpoint(fromRef), to = endpoint(toRef);
    if (!from || !to) return { ok: false, diagnostics: [issue("PORT-REF", "Некорректная ссылка на порт", "")] };
    if (from.component === to.component && from.port === to.port) return { ok: false, diagnostics: [issue("PORT-SELF", "Порт не соединяется сам с собой", portKey(from.component, from.port))] };
    var aComp = findComponent(components, from.component), bComp = findComponent(components, to.component);
    if (!aComp || !bComp) return { ok: false, diagnostics: [issue("PORT-COMPONENT", "Компонент не найден", from.component + " / " + to.component)] };
    var a = findPort(aComp, from.port), b = findPort(bComp, to.port);
    if (!a || !b) return { ok: false, diagnostics: [issue("PORT-REF", "Порт не найден", from.component + "." + from.port + " / " + to.component + "." + to.port)] };
    var c = compatible(a, b, opts);
    if (!c.ok) return { ok: false, diagnostics: c.errors.concat(c.warnings) };
    var conn = { id: opts.id || connectionId(opts.index == null ? 0 : opts.index, from, to),
      from: from, to: to, domain: a.domain, kind: a.kind, unit: a.unit,
      status: STATUS.indexOf(opts.status) >= 0 ? opts.status : "declared",
      feedback: !!opts.feedback, adapter: opts.adapter ? str(opts.adapter.id) : "",
      lossy: !!(opts.adapter && opts.adapter.lossy),
      relationType: str(opts.relationType || ""), provenance: clone(opts.provenance || { source: "engineer", ref: "" }),
      diagnostics: c.warnings };
    return { ok: true, connection: conn, diagnostics: c.warnings };
  }

  function portPairs(component) {
    var out = [];
    arr(component.ports).forEach(function (p) {
      arr(component.ports).forEach(function (q) {
        if (p.id === q.id) return;
        if (p.direction === "OUT" && q.direction === "IN" && compatible(p, q).ok) out.push({ from: p.id, to: q.id, domain: p.domain });
      });
    });
    return out;
  }

  function cycles(components, connections) {
    var adj = Object.create(null), state = Object.create(null), found = [];
    arr(components).forEach(function (c) { adj[c.id] = []; });
    arr(connections).forEach(function (e) { if (adj[e.from.component]) adj[e.from.component].push(e); });
    function visit(id, stack) {
      state[id] = 1;
      adj[id].forEach(function (e) {
        var to = e.to.component;
        if (state[to] === 1) {
          var at = stack.findIndex(function (x) { return x.component === to; });
          var cyc = (at >= 0 ? stack.slice(at) : []).concat([e]);
          if (cyc.length && !cyc.every(function (x) { return x.feedback; })) found.push(cyc);
        } else if (!state[to]) visit(to, stack.concat([e]));
      });
      state[id] = 2;
    }
    Object.keys(adj).forEach(function (id) { if (!state[id]) visit(id, []); });
    return found;
  }

  function assemble(components, connections, opts) {
    opts = opts || {};
    var comps = arr(components).map(component), diagnostics = [], conns = [], seen = Object.create(null);
    comps.forEach(function (c) { diagnostics = diagnostics.concat(c.diagnostics); });
    var targets = Object.create(null), sources = Object.create(null);
    arr(connections).forEach(function (input, i) {
      var r = connect(comps, input.from, input.to, Object.assign({}, opts, input, { index: i }));
      diagnostics = diagnostics.concat(r.diagnostics);
      if (!r.ok) return;
      var key = r.connection.from.component + "." + r.connection.from.port + "->" + r.connection.to.component + "." + r.connection.to.port;
      if (seen[key]) { diagnostics.push(issue("PORT-DUPLICATE", "Соединение уже существует", key)); return; }
      seen[key] = 1;
      var target = findPort(findComponent(comps, r.connection.to.component), r.connection.to.port);
      if (target && target.cardinality === "ONE" && targets[portKey(r.connection.to.component, target.id)] > 0) {
        diagnostics.push(issue("PORT-CARDINALITY", "Вход принимает только одно соединение", key));
        return;
      }
      targets[portKey(r.connection.to.component, r.connection.to.port)] = (targets[portKey(r.connection.to.component, r.connection.to.port)] || 0) + 1;
      sources[portKey(r.connection.from.component, r.connection.from.port)] = (sources[portKey(r.connection.from.component, r.connection.from.port)] || 0) + 1;
      conns.push(r.connection);
    });
    cycles(comps, conns).forEach(function (cyc, i) {
      diagnostics.push(issue("PORT-CYCLE", "Цикл без явной обратной связи: " + cyc.map(function (e) { return e.from.component + "->" + e.to.component; }).join(" "), "cycle[" + i + "]"));
    });
    var balances = [];
    comps.forEach(function (c) {
      arr(c.ports).forEach(function (p) {
        if (p.role !== "BUS") return;
        var incoming = conns.filter(function (e) { return e.to.component === c.id && e.to.port === p.id; });
        balances.push({ bus: portKey(c.id, p.id), domain: p.domain, unit: p.unit, operation: p.meta && p.meta.operation || "sum",
          contributions: incoming.map(function (e) { return e.from; }), status: incoming.length ? "declared" : "unresolved" });
      });
    });
    var errors = diagnostics.filter(function (d) { return d.severity === "error"; });
    var warnings = diagnostics.filter(function (d) { return d.severity !== "error"; });
    var status = errors.length ? "BLOCKED" : (warnings.length ? "PARTIAL" : "COMPLETE");
    var payload = { schema: SCHEMA, version: VERSION, status: status, components: comps, connections: conns,
      balances: balances, diagnostics: diagnostics, errors: errors, warnings: warnings, unresolved: errors.concat(warnings) };
    payload.hash = fnv(payload);
    return payload;
  }

  function pair(domain, id, direction, kind, role, required) {
    if (role === "BUS" && direction === "IN") role = "SINK";
    return { id: id + (direction === "IN" ? "_in" : "_out"), name: id + (direction === "IN" ? "_in" : "_out"),
      label: DOMAINS[domain] + " · " + (direction === "IN" ? "вход" : "выход"), direction: direction, kind: kind,
      sem_type: id + "." + direction.toLowerCase(), domain: domain, role: role || "FLOW", unit: "1",
      cardinality: domain === "EVIDENCE" || domain === "DATA" ? "MANY" : "ONE", required: !!required,
      scope: {}, uncertainty: { type: "NONE", payload: null }, provenance: { source: "schema", ref: id } };
  }

  function problemPorts() {
    var out = [];
    [["ENTITY", "entity", "VALUE", "FLOW", false], ["STATE", "state", "VALUE", "FLOW", true],
     ["RELATION", "relation", "VALUE", "FLOW", true], ["TIME", "time", "VALUE", "FLOW", false],
     ["CAUSE", "cause", "VALUE", "SOURCE", true], ["MODALITY", "modality", "VALUE", "FLOW", false],
     ["GOAL", "goal", "OBJECTIVE", "BUS", true], ["NORM", "norm", "CONSTRAINT", "CONSTRAINT", true],
     ["CONSTRAINT", "constraint", "CONSTRAINT", "CONSTRAINT", true], ["EVIDENCE", "evidence", "SERIES", "EVIDENCE", false],
     ["DATA", "data", "SERIES", "SINK", true], ["MODEL", "model", "VALUE", "MODEL", false]].forEach(function (x) {
      var a = pair(x[0], x[1], "IN", x[2], x[3], x[4]);
      var b = pair(x[0], x[1], "OUT", x[2], x[3], x[4]);
      a.cardinality = b.cardinality = x[1] === "time" ? "ONE" : "MANY";
      out.push(a); out.push(b);
    });
    return out;
  }

  function fromReality(record, opts) {
    record = record || {}; opts = opts || {};
    return component({ id: "problem:" + str(record.id || "record"), label: str(record.title || "Проблема"),
      kind: "PROBLEM", ports: problemPorts(),
      meta: { recordId: str(record.id), signature: clone(record.signature || null), level: clone(record.level || null) },
      provenance: { source: "reality", ref: str(record.id), confidence: 1 } });
  }

  function fromProblem(instance, node, opts) {
    instance = instance || {}; opts = opts || {};
    return component({ id: "problem:" + str(instance.id || "instance"), label: str(instance.title || instance.id || "Проблема"),
      kind: "PROBLEM", ports: problemPorts(),
      meta: { instanceId: str(instance.id), canonicalNodeIds: arr(instance.canonicalNodeIds).slice(),
        profile: clone(instance.profile || {}), basis: clone(instance.basis || null), node: str(node && node.id) },
      provenance: { source: "portfolio", ref: str(instance.id), confidence: 1 } });
  }

  function fromTheory(theory, opts) {
    theory = theory || {}; opts = opts || {};
    return component({ id: "theory:" + str(theory.id || "theory"), label: str(theory.name || theory.id), kind: "THEORY",
      ports: [
        { id: "objects_in", name: "objects_in", label: "формальные объекты", direction: "IN", kind: "VALUE", sem_type: "object.set", domain: "ENTITY", role: "FLOW", unit: "1", cardinality: "MANY", required: true },
        { id: "relations_in", name: "relations_in", label: "отношения", direction: "IN", kind: "VALUE", sem_type: "relation.set", domain: "RELATION", role: "FLOW", unit: "1", cardinality: "MANY", required: true },
        { id: "assumptions_in", name: "assumptions_in", label: "предпосылки", direction: "IN", kind: "VALUE", sem_type: "modality.assumption", domain: "MODALITY", role: "FLOW", unit: "1", cardinality: "MANY", required: true },
        { id: "data_in", name: "data_in", label: "данные", direction: "IN", kind: "SERIES", sem_type: "data.series", domain: "DATA", role: "SINK", unit: "1", cardinality: "MANY", required: false },
        { id: "objective_in", name: "objective_in", label: "цель", direction: "IN", kind: "OBJECTIVE", sem_type: "goal.objective", domain: "GOAL", role: "SINK", unit: "1", cardinality: "ONE", required: false },
        { id: "model_out", name: "model_out", label: "модель", direction: "OUT", kind: "VALUE", sem_type: "model.formal", domain: "MODEL", role: "MODEL", unit: "1", cardinality: "MANY", required: false },
        { id: "result_out", name: "result_out", label: "результат", direction: "OUT", kind: "VALUE", sem_type: "quantity.result", domain: "QUANTITY", role: "SOURCE", unit: "1", cardinality: "MANY", required: false },
        { id: "constraint_out", name: "constraint_out", label: "ограничения", direction: "OUT", kind: "CONSTRAINT", sem_type: "constraint.set", domain: "CONSTRAINT", role: "CONSTRAINT", unit: "1", cardinality: "MANY", required: false }
      ],
      meta: { theoryId: str(theory.id), level: str(theory.level), family: str(theory.family), passport: clone(theory) },
      provenance: { source: "ufkb", ref: str(theory.id), confidence: 1 } });
  }

  function fromModelSpec(spec, opts) {
    spec = spec || {}; opts = opts || {};
    return component({ id: "model:" + str(spec.id || "model"), label: str(spec.label || spec.id), kind: "MODEL",
      ports: arr(spec.ports).map(function (p) {
        return normalizePort({ id: p.name || p.id, name: p.name || p.id, direction: p.direction, kind: p.kind,
          sem_type: p.sem_type, unit: p.unit, domain: p.domain, role: p.role, cardinality: p.cardinality,
          required: p.required, scope: p.scope, uncertainty: p.uncertainty, provenance: p.provenance });
      }),
      meta: { modelId: str(spec.id), version: str(spec.version), family: str(spec.family), status: str(spec.status) },
      provenance: { source: "model-spec", ref: str(spec.id), confidence: 1 } });
  }

  var REL_PORT = {
    CAUSES: ["cause_out", "cause_in"], CONSTRAINS: ["constraint_out", "constraint_in"],
    EVIDENCED_BY: ["evidence_out", "evidence_in"], MODELED_BY: ["model_out", "model_in"],
    DEPENDS_ON: ["relation_out", "relation_in"], REQUIRES: ["relation_out", "relation_in"],
    PART_OF: ["entity_out", "entity_in"], IS_A: ["entity_out", "entity_in"],
    SPECIALIZES: ["entity_out", "entity_in"], INSTANCE_OF: ["entity_out", "entity_in"],
    CONTRIBUTES_TO: ["goal_out", "goal_in"], ASSOCIATED_WITH: ["relation_out", "relation_in"]
  };

  function fromPortfolio(pf, index, opts) {
    opts = opts || {};
    var components = arr(pf && pf.instances).filter(function (x) { return x.status !== "rejected"; }).map(function (x) {
      var node = index && index.byId && (x.canonicalNodeIds || []).map(function (id) { return index.byId[id]; }).filter(Boolean)[0];
      return fromProblem(x, node, opts);
    });
    var byId = Object.create(null); components.forEach(function (c) { byId[c.id] = c; });
    var connections = [], mapping = [];
    arr(pf && pf.relations).forEach(function (r) {
      var map = REL_PORT[r.type];
      if (!map) return;
      var from = byId["problem:" + r.source], to = byId["problem:" + r.target];
      if (!from || !to) { mapping.push(issue("PORT-MAPPING", "Связь ссылается на отсутствующий экземпляр", r.id)); return; }
      var a = findPort(from, map[0]), b = findPort(to, map[1]);
      if (!a || !b) { mapping.push(issue("PORT-MAPPING", "Нет портов для " + r.type, r.id)); return; }
      var result = connect(components, { component: from.id, port: a.id }, { component: to.id, port: b.id },
        { status: r.status === "confirmed" ? "confirmed" : "proposed", relationType: r.type, provenance: { source: "portfolio", ref: r.id } });
      if (result.ok) connections.push(result.connection);
      else mapping = mapping.concat(result.diagnostics);
    });
    var assembly = assemble(components, connections, opts);
    assembly.mapping = mapping;
    assembly.unresolved = assembly.diagnostics.concat(mapping);
    if (mapping.some(function (x) { return x.severity === "error"; })) assembly.status = "BLOCKED";
    else if (mapping.length && assembly.status === "COMPLETE") assembly.status = "PARTIAL";
    return { schema: SCHEMA, version: VERSION, components: components, connections: connections, assembly: assembly, mapping: mapping };
  }

  PS.Ports = { VERSION: VERSION, SCHEMA: SCHEMA, DOMAINS: DOMAINS, ROLES: ROLES, KINDS: KINDS,
    DIRECTIONS: DIRECTIONS, CARDINALITY: CARDINALITY, normalizePort: normalizePort, component: component,
    compatible: compatible, connect: connect, assemble: assemble, cycles: cycles,
    fromReality: fromReality, fromProblem: fromProblem, fromTheory: fromTheory, fromModelSpec: fromModelSpec,
    fromPortfolio: fromPortfolio, portPairs: portPairs, findPort: findPort, findComponent: findComponent,
    issue: issue, warn: warn, fnv: fnv };
})(typeof window !== "undefined" ? window : globalThis);

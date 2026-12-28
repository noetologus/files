/* UOEE Atlas v2.0 — валидация: 13 правил, 4 группы. Без DOM. */
import { XSD, errText, loc, shortIri } from "./10_core.js";
import { ancestors } from "./30_model.js";

const GROUP_BY_PREFIX = { S: "structural", L: "logical", C: "constraint", D: "data" };
const SEVERITY = {
  "V-S01": "warn", "V-S02": "warn", "V-S03": "warn", "V-S04": "error", "V-S05": "warn",
  "V-L01": "error", "V-L02": "error", "V-L03": "error", "V-L04": "warn",
  "V-C01": "error", "V-C02": "error", "V-D01": "error", "V-D02": "warn",
};

const DATATYPE_PATTERNS = {
  "int": /^[+-]?\d+$/, "integer": /^[+-]?\d+$/, "long": /^[+-]?\d+$/, "short": /^[+-]?\d+$/,
  "decimal": /^[+-]?\d+(\.\d+)?$/, "double": /^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/,
  "float": /^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/, "boolean": /^(true|false|1|0)$/,
  "date": /^\d{4}-\d{2}-\d{2}$/, "dateTime": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
  "anyURI": /^[a-zA-Z][a-zA-Z0-9+.-]*:/, "nonNegativeInteger": /^\+?\d+$/,
};

function problem(code, iri, extra) {
  const prefix = code.charAt(2);
  return {
    code, iri, severity: SEVERITY[code] || "info", group: GROUP_BY_PREFIX[prefix] || "structural",
    message: errText(code), ...(extra || {}),
  };
}

function cycleNodes(model, predicateField, kinds) {
  const grey = new Set();
  const black = new Set();
  const offenders = new Set();
  const allowed = (iri) => !kinds || kinds.includes(model.entities[iri]?.kind);
  const visit = (iri, path) => {
    if (black.has(iri) || !allowed(iri)) return;
    if (grey.has(iri)) {
      const start = path.indexOf(iri);
      for (const node of path.slice(start >= 0 ? start : 0)) offenders.add(node);
      offenders.add(iri);
      return;
    }
    grey.add(iri);
    path.push(iri);
    const raw = model.entities[iri]?.[predicateField];
    const next = raw == null ? [] : (Array.isArray(raw) ? raw : [raw]);
    for (const target of next) {
      if (model.entities[target]) visit(target, path);
    }
    path.pop();
    grey.delete(iri);
    black.add(iri);
  };
  for (const iri of Object.keys(model.entities)) visit(iri, []);
  return offenders;
}

function labelKey(text) {
  return String(text || "").toLowerCase().replace(/ё/g, "е").trim();
}

export function validate(model, options) {
  const opts = options || {};
  const problems = [];
  const entities = Object.values(model.entities || {});
  const labels = new Map();

  for (const entity of entities) {
    const label = loc(entity.label, opts.lang || "ru");
    if (!label) {
      if (entity.kind === "class" || entity.kind.endsWith("Property")) problems.push(problem("V-S01", entity.iri, { field: "label" }));
    } else {
      const key = `${entity.kind}:${labelKey(label)}`;
      if (labels.has(key) && labels.get(key) !== entity.iri) {
        problems.push(problem("V-S03", entity.iri, { field: "label", other: labels.get(key), label }));
      } else {
        labels.set(key, entity.iri);
      }
    }
    if (entity.kind === "objectProperty" || entity.kind === "datatypeProperty") {
      if (!(entity.domain || []).length || !(entity.range || []).length) {
        problems.push(problem("V-S02", entity.iri, { field: "domain|range" }));
      }
    }
    if (entity.kind === "datatypeProperty") {
      for (const iri of entity.range || []) {
        if (!iri.startsWith(XSD)) problems.push(problem("V-S04", entity.iri, { field: "range", iris: iri }));
      }
    }
    if (entity.kind === "individual" && !(entity.individualTypes || []).length) {
      problems.push(problem("V-S05", entity.iri, { field: "type" }));
    }
  }

  for (const iri of cycleNodes(model, "sub", ["class"])) problems.push(problem("V-L01", iri, { field: "sub" }));
  for (const iri of cycleNodes(model, "sub", ["objectProperty", "datatypeProperty", "annotationProperty"])) {
    problems.push(problem("V-L02", iri, { field: "sub" }));
  }

  for (const entity of entities) {
    if (!(entity.disjoint || []).length) continue;
    const parents = ancestors(model, entity.iri);
    for (const other of entity.disjoint) {
      if (parents.has(other) || (model.entities[other] && ancestors(model, other).has(entity.iri))) {
        problems.push(problem("V-L03", entity.iri, { field: "disjoint", other }));
      }
    }
  }

  for (const entity of entities) {
    if (!entity.inverse) continue;
    const back = model.entities[entity.inverse];
    if (!back) continue;
    if (back.inverse !== entity.iri) problems.push(problem("V-L04", entity.iri, { field: "inverse", other: entity.inverse }));
  }

  const typesOf = (iri) => new Set([...(model.entities[iri]?.individualTypes || []), ...(model.entities[iri]?.sub || [])]);
  const inClosure = (types, target) => {
    for (const type of types) {
      if (type === target) return true;
      if (ancestors(model, type).has(target)) return true;
    }
    return false;
  };
  for (const relation of model.relations || []) {
    const predicate = model.entities[relation.p];
    if (!predicate) continue;
    const subject = model.entities[relation.s];
    if (subject && subject.kind === "individual" && (predicate.domain || []).length) {
      const types = typesOf(relation.s);
      if (types.size && !(predicate.domain || []).some((domain) => inClosure(types, domain))) {
        problems.push(problem("V-C01", relation.s, { field: "relation", predicate: relation.p, other: (predicate.domain || [])[0] }));
      }
    }
    if (subject && subject.kind === "individual" && (predicate.range || []).length) {
      const object = model.entities[relation.o];
      const types = object && object.kind === "individual" ? typesOf(relation.o) : new Set([relation.o]);
      if (types.size && !(predicate.range || []).some((range) => inClosure(types, range) || types.has(range))) {
        problems.push(problem("V-C02", relation.s, { field: "relation", predicate: relation.p, other: relation.o }));
      }
    }
  }

  for (const entity of entities) {
    if (entity.kind !== "individual" || (entity.individualTypes || []).length < 2) continue;
    const types = entity.individualTypes;
    for (let i = 0; i < types.length; i += 1) {
      for (let j = i + 1; j < types.length; j += 1) {
        const left = model.entities[types[i]];
        const right = model.entities[types[j]];
        const disjoint = (left?.disjoint || []).includes(types[j]) || (right?.disjoint || []).includes(types[i]);
        if (disjoint) problems.push(problem("V-D01", entity.iri, { field: "type", other: types[j] }));
      }
    }
  }

  for (const extra of model.extras || []) {
    const [, , object] = extra;
    if (!object || object.t !== "lit" || !object.dt) continue;
    const local = shortIri(object.dt);
    const pattern = DATATYPE_PATTERNS[local];
    if (pattern && !pattern.test(String(object.v))) {
      problems.push(problem("V-D02", extra[0].v, { field: "literal", other: object.v, datatype: local }));
    }
  }

  const groups = { structural: [], logical: [], constraint: [], data: [] };
  for (const item of problems) (groups[item.group] || groups.structural).push(item);
  const counts = { error: 0, warn: 0, info: 0 };
  for (const item of problems) counts[item.severity] = (counts[item.severity] || 0) + 1;
  return { problems, groups, counts, total: problems.length };
}

/** Отчёт о потерях: пустой отчёт — условие чистого round-trip. */
export function lossReport(original, roundtrip) {
  const before = new Set(Object.keys(original.entities));
  const after = new Set(Object.keys(roundtrip.entities));
  const missing = [...before].filter((iri) => !after.has(iri));
  const extra = [...after].filter((iri) => !before.has(iri));
  const lost = {
    labels: 0, comments: 0, domains: 0, ranges: 0, hierarchy: 0, unsupported: (roundtrip.loss || {}).unsupported || 0,
  };
  for (const iri of before) {
    const left = original.entities[iri];
    const right = roundtrip.entities[iri];
    if (!right) continue;
    if (Object.keys(left.label || {}).length && !Object.keys(right.label || {}).length) lost.labels += 1;
    if (Object.keys(left.comment || {}).length && !Object.keys(right.comment || {}).length) lost.comments += 1;
    if ((left.domain || []).length && !(right.domain || []).length) lost.domains += 1;
    if ((left.range || []).length && !(right.range || []).length) lost.ranges += 1;
    if ((left.sub || []).length && !(right.sub || []).length) lost.hierarchy += 1;
  }
  const total = missing.length + extra.length + Object.values(lost).reduce((sum, value) => sum + value, 0);
  return { missing, extra, ...lost, total, clean: total === 0 };
}

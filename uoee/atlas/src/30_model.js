/* UOEE Atlas v2.0 — модель, команды (undo/redo), инварианты. Без DOM. */
import {
  RDF_TYPE, RDFS_LABEL, RDFS_COMMENT, RDFS_DOMAIN, RDFS_RANGE, RDFS_SUBCLASS,
  RDFS_SUBPROPERTY, OWL_DISJOINT, OWL_INVERSE, OWL_EQUIVALENT_CLASS, SKOS_PREF,
  SKOS_DEF, OWL_CLASS, OWL_OBJECT_PROPERTY, OWL_DATATYPE_PROPERTY,
  OWL_ANNOTATION_PROPERTY, OWL_NAMED_INDIVIDUAL, KIND_TITLE, clone, hash32, loc,
  shortIri,
} from "./10_core.js";

const TYPE_TO_KIND = {
  [OWL_CLASS]: "class",
  "http://www.w3.org/2000/01/rdf-schema#Class": "class",
  [OWL_OBJECT_PROPERTY]: "objectProperty",
  [OWL_DATATYPE_PROPERTY]: "datatypeProperty",
  [OWL_ANNOTATION_PROPERTY]: "annotationProperty",
  [OWL_NAMED_INDIVIDUAL]: "individual",
  "http://www.w3.org/2000/01/rdf-schema#Datatype": "datatype",
  "http://www.w3.org/2002/07/owl#FunctionalProperty": "objectProperty",
  "http://www.w3.org/2002/07/owl#InverseFunctionalProperty": "objectProperty",
  "http://www.w3.org/2002/07/owl#TransitiveProperty": "objectProperty",
  "http://www.w3.org/2002/07/owl#SymmetricProperty": "objectProperty",
};

const HIERARCHY_PREDICATES = new Set([RDFS_SUBCLASS, RDFS_SUBPROPERTY]);
const ENTITY_PREDICATES = new Set([
  RDF_TYPE, RDFS_LABEL, RDFS_COMMENT, SKOS_PREF, SKOS_DEF, RDFS_DOMAIN, RDFS_RANGE,
  RDFS_SUBCLASS, RDFS_SUBPROPERTY, OWL_DISJOINT, OWL_INVERSE, OWL_EQUIVALENT_CLASS,
]);

export function emptyModel(options) {
  const opts = options || {};
  return {
    id: opts.id || `m${hash32(String(opts.label || "model") + String(opts.seed || ""))}`,
    label: opts.label || "Новая модель",
    source: opts.source || "user",
    createdAt: opts.createdAt || "1970-01-01T00:00:00.000Z",
    ns: {
      rdfs: "http://www.w3.org/2000/01/rdf-schema#",
      owl: "http://www.w3.org/2002/07/owl#",
      xsd: "http://www.w3.org/2001/XMLSchema#",
      ex: "http://example.org/atlas#",
      ...(opts.ns || {}),
    },
    entities: {},
    relations: [],
    extras: [],
    revision: 1,
  };
}

function ensureEntity(model, iri, kind) {
  if (model.entities[iri]) return model.entities[iri];
  const entity = {
    iri, kind: kind || "class", label: {}, comment: {}, domain: [], range: [], sub: [],
    disjoint: [], inverse: null, same: [], individualTypes: [], deprecated: false,
    provenance: { source: model.source },
  };
  model.entities[iri] = entity;
  return entity;
}

/** Сборка модели из триплетов: сущности, иерархия, связи, остатки для round-trip. */
export function fromTriples(triples, ns, options) {
  const model = emptyModel({ ...(options || {}), ns: ns || {} });
  const loss = { namespaces: 0, labels: 0, comments: 0, domains: 0, ranges: 0, hierarchy: 0, individuals: 0, literals: 0, unsupported: 0 };
  const typeIndex = {};
  for (const triple of triples) {
    if (triple.p.v !== RDF_TYPE) continue;
    if (triple.s.t === "bnode" || triple.o.t !== "iri") continue;
    (typeIndex[triple.s.v] ||= []).push(triple.o.v);
  }
  for (const [subject, types] of Object.entries(typeIndex)) {
    if (subject.startsWith("_:")) continue;
    const kind = types.map((type) => TYPE_TO_KIND[type]).find(Boolean);
    if (!kind) continue;
    const entity = ensureEntity(model, subject, kind);
    entity.individualTypes = types.filter((type) => !TYPE_TO_KIND[type]);
  }
  for (const triple of triples) {
    const { s, p, o } = triple;
    if (s.t !== "iri" || p.t !== "iri") continue;
    const entity = model.entities[s.v];
    if (!entity) { model.extras.push([s, p, o]); continue; }
    const predicate = p.v;
    if (predicate === RDFS_LABEL || predicate === SKOS_PREF) {
      if (o.t === "lit") entity.label[o.lang || "und"] = o.v;
      else loss.labels += 1;
      continue;
    }
    if (predicate === RDFS_COMMENT || predicate === SKOS_DEF) {
      if (o.t === "lit") entity.comment[o.lang || "und"] = o.v;
      else loss.comments += 1;
      continue;
    }
    if (predicate === RDFS_DOMAIN) {
      if (o.t === "iri") { entity.domain.push(o.v); ensureEntity(model, o.v, "class"); }
      else loss.domains += 1;
      continue;
    }
    if (predicate === RDFS_RANGE) {
      if (o.t === "iri") {
        entity.range.push(o.v);
        if (!o.v.startsWith("http://www.w3.org/2001/XMLSchema#")) ensureEntity(model, o.v, "class");
      } else loss.ranges += 1;
      continue;
    }
    if (HIERARCHY_PREDICATES.has(predicate)) {
      if (o.t === "iri") { entity.sub.push(o.v); ensureEntity(model, o.v, entity.kind === "class" ? "class" : "objectProperty"); }
      else loss.hierarchy += 1;
      continue;
    }
    if (predicate === OWL_DISJOINT) {
      if (o.t === "iri") { entity.disjoint.push(o.v); ensureEntity(model, o.v, "class"); }
      continue;
    }
    if (predicate === OWL_INVERSE) {
      if (o.t === "iri") entity.inverse = o.v;
      continue;
    }
    if (predicate === OWL_EQUIVALENT_CLASS) {
      if (o.t === "iri") { entity.same.push(o.v); }
      continue;
    }
    if (predicate === RDF_TYPE) continue;
    if (o.t === "lit") loss.literals += 1;
    model.extras.push([s, p, o]);
  }
  for (const entity of Object.values(model.entities)) {
    if (!Object.keys(entity.label).length) loss.labels += 0;
    if (entity.kind === "individual" && !entity.individualTypes.length) loss.individuals += 0;
    entity.domain = [...new Set(entity.domain)];
    entity.range = [...new Set(entity.range)];
    entity.sub = [...new Set(entity.sub)];
    entity.disjoint = [...new Set(entity.disjoint)];
    entity.same = [...new Set(entity.same)];
  }
  const known = new Set(Object.keys(model.entities));
  for (const triple of triples) {
    if (triple.s.t !== "iri" || triple.p.t !== "iri") continue;
    if (!known.has(triple.s.v) || ENTITY_PREDICATES.has(triple.p.v)) continue;
    if (triple.p.v === RDF_TYPE) continue;
    if (!model.entities[triple.o.v]) continue;
    const relation = { s: triple.s.v, p: triple.p.v, o: triple.o.v };
    const exists = model.relations.some((item) => item.s === relation.s && item.p === relation.p && item.o === relation.o);
    if (!exists) model.relations.push(relation);
  }
  model.loss = loss;
  return model;
}

/** Модель из пакета библиотеки. */
export function modelFromPack(pack, options) {
  const opts = options || {};
  const model = emptyModel({ label: pack.title, source: `library:${pack.id}`, ns: pack.ns, id: opts.id });
  const language = opts.lang || "ru";
  for (const term of pack.terms) {
    const entity = ensureEntity(model, term.i, term.k);
    if (term.l) entity.label = { ...term.l };
    if (term.c) entity.comment[term.l && term.l.ru ? "ru" : (term.l ? Object.keys(term.l)[0] : language)] = term.c;
    if (term.d) entity.domain = [...term.d];
    if (term.r) entity.range = [...term.r];
    if (term.s) entity.sub = [...term.s];
    if (term.x) entity.disjoint = [...term.x];
    if (term.v) entity.inverse = term.v;
    entity.provenance = { source: `library:${pack.id}`, pack: pack.id };
  }
  for (const entity of Object.values(model.entities)) {
    for (const iri of [...entity.domain, ...entity.range, ...entity.sub, ...entity.disjoint]) {
      if (!model.entities[iri] && !/^http:\/\/www\.w3\.org\/2001\/XMLSchema#/.test(iri)) {
        const parent = ensureEntity(model, iri, entity.kind === "class" ? "class" : "class");
        if (!Object.keys(parent.label).length) parent.label = { en: shortIri(iri) };
      }
    }
  }
  return model;
}

export function entitiesOf(model, kind) {
  const list = Object.values(model.entities);
  return kind ? list.filter((entity) => entity.kind === kind) : list;
}

export function labelOf(model, iri, lang) {
  const entity = model.entities[iri];
  if (!entity) return shortIri(iri);
  return loc(entity.label, lang || "ru") || shortIri(iri);
}

export function commentOf(model, iri, lang) {
  const entity = model.entities[iri];
  return entity ? loc(entity.comment, lang || "ru") : "";
}

export function kindTitle(kind) {
  return KIND_TITLE[kind] || kind;
}

export function stats(model) {
  const counts = { total: 0, relations: (model.relations || []).length, extras: (model.extras || []).length };
  for (const entity of Object.values(model.entities || {})) {
    counts.total += 1;
    counts[entity.kind] = (counts[entity.kind] || 0) + 1;
  }
  counts.labels = Object.values(model.entities || {}).filter((entity) => Object.keys(entity.label || {}).length).length;
  return counts;
}

/** Проверка целостности: ссылки на отсутствующие термины. */
export function integrity(model) {
  const issues = [];
  const known = new Set(Object.keys(model.entities));
  for (const entity of Object.values(model.entities)) {
    for (const [field, list] of Object.entries({ domain: entity.domain, range: entity.range, sub: entity.sub, disjoint: entity.disjoint, same: entity.same })) {
      for (const iri of list || []) {
        if (!known.has(iri) && !iri.startsWith("http://www.w3.org/2001/XMLSchema#")) {
          issues.push({ code: "M-DETACH", entity: entity.iri, field, iri });
        }
      }
    }
    if (entity.inverse && !known.has(entity.inverse)) issues.push({ code: "M-DETACH", entity: entity.iri, field: "inverse", iri: entity.inverse });
  }
  for (const relation of model.relations || []) {
    if (!known.has(relation.s)) issues.push({ code: "M-DETACH", entity: relation.s, field: "relation.s" });
    if (!known.has(relation.p)) issues.push({ code: "M-DETACH", entity: relation.p, field: "relation.p" });
    if (!known.has(relation.o)) issues.push({ code: "M-DETACH", entity: relation.o, field: "relation.o" });
  }
  return issues;
}

/** Путь от термина вверх по иерархии. */
export function ancestors(model, iri) {
  const seen = new Set();
  const stack = [...(model.entities[iri]?.sub || [])];
  while (stack.length) {
    const current = stack.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    for (const parent of model.entities[current]?.sub || []) stack.push(parent);
  }
  return seen;
}

export function wouldCycle(model, childIri, parentIri) {
  if (childIri === parentIri) return true;
  return ancestors(model, parentIri).has(childIri);
}

/* ---------- Команды: каждая мутация обратима ---------- */

export function command(name, apply, revert, meta) {
  return { name, apply, revert, meta: meta || {} };
}

export class Store {
  constructor(model) {
    this.model = model;
    this.undoStack = [];
    this.redoStack = [];
    this.history = [];
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(kind) {
    for (const listener of this.listeners) listener(kind);
  }

  run(cmd) {
    const result = cmd.apply(this.model);
    if (result && result.ok === false) return result;
    this.undoStack.push(cmd);
    this.redoStack.length = 0;
    this.history.push({ name: cmd.name, at: (cmd.meta && cmd.meta.at) || null, seq: this.history.length + 1 });
    if (this.history.length > 200) this.history.shift();
    this.model.revision = (this.model.revision || 1) + 1;
    this.emit("run");
    return result || { ok: true };
  }

  undo() {
    const cmd = this.undoStack.pop();
    if (!cmd) return { ok: false, code: "U-STATE" };
    cmd.revert(this.model);
    this.redoStack.push(cmd);
    this.history.push({ name: `undo:${cmd.name}`, seq: this.history.length + 1 });
    this.model.revision = (this.model.revision || 1) + 1;
    this.emit("undo");
    return { ok: true, name: cmd.name };
  }

  redo() {
    const cmd = this.redoStack.pop();
    if (!cmd) return { ok: false, code: "U-STATE" };
    cmd.apply(this.model);
    this.undoStack.push(cmd);
    this.history.push({ name: `redo:${cmd.name}`, seq: this.history.length + 1 });
    this.model.revision = (this.model.revision || 1) + 1;
    this.emit("redo");
    return { ok: true, name: cmd.name };
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
}

export function cmdAddEntity(data) {
  const snapshot = clone(data.entity);
  return command(`добавить ${data.entity.kind}`, (model) => {
    if (model.entities[data.entity.iri]) return { ok: false, code: "M-DUP" };
    model.entities[data.entity.iri] = clone(snapshot);
    return { ok: true };
  }, (model) => {
    delete model.entities[data.entity.iri];
    model.relations = model.relations.filter((relation) => relation.s !== data.entity.iri && relation.o !== data.entity.iri);
  });
}

export function cmdUpdateEntity(iri, patch) {
  let previous = null;
  return command("правка термина", (model) => {
    const entity = model.entities[iri];
    if (!entity) return { ok: false, code: "M-NOENT" };
    previous = clone(entity);
    Object.assign(entity, clone(patch));
    return { ok: true };
  }, (model) => {
    if (previous) model.entities[iri] = previous;
  });
}

export function cmdRemoveEntity(iri) {
  let removed = null;
  let removedRelations = [];
  let touched = {};
  return command("удалить термин", (model) => {
    if (!model.entities[iri]) return { ok: false, code: "M-NOENT" };
    removed = clone(model.entities[iri]);
    removedRelations = model.relations.filter((relation) => relation.s === iri || relation.o === iri || relation.p === iri);
    touched = {};
    delete model.entities[iri];
    model.relations = model.relations.filter((relation) => !removedRelations.includes(relation));
    for (const entity of Object.values(model.entities)) {
      const before = { sub: [...(entity.sub || [])], domain: [...(entity.domain || [])], range: [...(entity.range || [])], disjoint: [...(entity.disjoint || [])], same: [...(entity.same || [])], inverse: entity.inverse };
      entity.sub = before.sub.filter((item) => item !== iri);
      entity.domain = before.domain.filter((item) => item !== iri);
      entity.range = before.range.filter((item) => item !== iri);
      entity.disjoint = before.disjoint.filter((item) => item !== iri);
      entity.same = before.same.filter((item) => item !== iri);
      if (entity.inverse === iri) entity.inverse = null;
      if (entity.sub.length !== before.sub.length || entity.domain.length !== before.domain.length
        || entity.range.length !== before.range.length || entity.disjoint.length !== before.disjoint.length
        || entity.same.length !== before.same.length || before.inverse === iri) {
        touched[entity.iri] = before;
      }
    }
    return { ok: true };
  }, (model) => {
    if (removed) model.entities[iri] = removed;
    model.relations = [...model.relations, ...removedRelations];
    for (const [target, before] of Object.entries(touched)) {
      const entity = model.entities[target];
      if (!entity) continue;
      entity.sub = before.sub;
      entity.domain = before.domain;
      entity.range = before.range;
      entity.disjoint = before.disjoint;
      entity.same = before.same;
      entity.inverse = before.inverse;
    }
  });
}

export function cmdLink(childIri, parentIri) {
  return command("связь иерархии", (model) => {
    const child = model.entities[childIri];
    if (!child) return { ok: false, code: "M-NOENT" };
    if (wouldCycle(model, childIri, parentIri)) return { ok: false, code: "M-CYCLE" };
    if (!model.entities[parentIri]) ensureEntity(model, parentIri, "class");
    child.sub = [...new Set([...(child.sub || []), parentIri])];
    return { ok: true };
  }, (model) => {
    const child = model.entities[childIri];
    if (child) child.sub = (child.sub || []).filter((iri) => iri !== parentIri);
  });
}

export function cmdUnlink(childIri, parentIri) {
  return command("снять иерархию", (model) => {
    const child = model.entities[childIri];
    if (!child) return { ok: false, code: "M-NOENT" };
    child.sub = (child.sub || []).filter((iri) => iri !== parentIri);
    return { ok: true };
  }, (model) => {
    const child = model.entities[childIri];
    if (child) child.sub = [...new Set([...(child.sub || []), parentIri])];
  });
}

export function cmdAddRelation(relation) {
  return command("связь между терминами", (model) => {
    if (!model.entities[relation.s] || !model.entities[relation.p]) return { ok: false, code: "M-NOENT" };
    const exists = model.relations.some((item) => item.s === relation.s && item.p === relation.p && item.o === relation.o);
    if (exists) return { ok: false, code: "M-DUP" };
    model.relations.push({ ...relation });
    return { ok: true };
  }, (model) => {
    const index = model.relations.findIndex((item) => item.s === relation.s && item.p === relation.p && item.o === relation.o);
    if (index >= 0) model.relations.splice(index, 1);
  });
}

export function cmdRemoveRelation(relation) {
  return command("удалить связь", (model) => {
    const index = model.relations.findIndex((item) => item.s === relation.s && item.p === relation.p && item.o === relation.o);
    if (index < 0) return { ok: false, code: "M-NOENT" };
    model.relations.splice(index, 1);
    return { ok: true };
  }, (model) => {
    model.relations.push({ ...relation });
  });
}

export function cmdMergeModel(other, ids) {
  const suffix = ids || "";
  return command("установка из библиотеки", (model) => {
    for (const [iri, entity] of Object.entries(other.entities)) {
      if (model.entities[iri]) continue;
      model.entities[iri] = clone(entity);
      if (suffix) model.entities[iri].provenance = { ...(entity.provenance || {}), batch: suffix };
    }
    for (const relation of other.relations || []) {
      const exists = model.relations.some((item) => item.s === relation.s && item.p === relation.p && item.o === relation.o);
      if (!exists) model.relations.push({ ...relation });
    }
    return { ok: true };
  }, (model) => {
    for (const iri of Object.keys(other.entities)) {
      if (model.entities[iri] && model.entities[iri].provenance && model.entities[iri].provenance.batch === suffix) delete model.entities[iri];
    }
  });
}

export function snapshot(model, at) {
  const copy = clone(model);
  return { id: `s${hash32(Object.keys(model.entities).join("|") + String(model.revision))}`, at: at || "1970-01-01T00:00:00.000Z", revision: model.revision, model: copy };
}

export function fingerprint(model) {
  const keys = Object.keys(model.entities).sort();
  return hash32(keys.join("|") + ":" + keys.length).toString(16);
}

/* UOEE Atlas v2.0 — дифф ревизий и интеграционный счёт. Без DOM. */
import { loc, shortIri } from "./10_core.js";

const FIELDS = ["label", "comment", "domain", "range", "sub", "disjoint", "inverse", "same", "individualTypes", "kind"];

function valueOf(entity, field) {
  const value = entity[field];
  if (value == null) return "";
  if (Array.isArray(value)) return [...value].sort().join("|");
  if (typeof value === "object") return Object.entries(value).sort().map(([key, item]) => `${key}=${item}`).join("|");
  return String(value);
}

/** Сравнение двух моделей: ключи, поля, связи. */
export function diffModels(base, target, options) {
  const opts = options || {};
  const baseKeys = Object.keys(base.entities || {});
  const targetKeys = Object.keys(target.entities || {});
  const baseSet = new Set(baseKeys);
  const targetSet = new Set(targetKeys);
  const added = targetKeys.filter((iri) => !baseSet.has(iri));
  const removed = baseKeys.filter((iri) => !targetSet.has(iri));
  const changed = [];
  const renamed = [];
  const moved = [];
  for (const iri of baseKeys) {
    if (!targetSet.has(iri)) continue;
    const left = base.entities[iri];
    const right = target.entities[iri];
    const fields = [];
    for (const field of FIELDS) {
      if (valueOf(left, field) !== valueOf(right, field)) fields.push(field);
    }
    if (!fields.length) continue;
    const entry = { iri, fields, previous: {}, current: {} };
    for (const field of fields) {
      entry.previous[field] = left[field];
      entry.current[field] = right[field];
    }
    changed.push(entry);
    if (fields.includes("label")) {
      renamed.push({ iri, before: loc(left.label, opts.lang || "ru"), after: loc(right.label, opts.lang || "ru") });
    }
    if (fields.some((field) => ["sub", "domain", "range"].includes(field))) {
      moved.push({ iri, fields: fields.filter((field) => ["sub", "domain", "range"].includes(field)) });
    }
  }
  const key = (relation) => `${relation.s}\u0000${relation.p}\u0000${relation.o}`;
  const baseRelations = new Set((base.relations || []).map(key));
  const targetRelations = new Set((target.relations || []).map(key));
  const relationsAdded = (target.relations || []).filter((relation) => !baseRelations.has(key(relation)));
  const relationsRemoved = (base.relations || []).filter((relation) => !targetRelations.has(key(relation)));
  return {
    added: added.map((iri) => ({ iri, label: labelFor(target, iri, opts.lang) })),
    removed: removed.map((iri) => ({ iri, label: labelFor(base, iri, opts.lang) })),
    changed, renamed, moved,
    relations: { added: relationsAdded, removed: relationsRemoved },
    counts: {
      added: added.length, removed: removed.length, changed: changed.length,
      relationsAdded: relationsAdded.length, relationsRemoved: relationsRemoved.length,
    },
  };
}

function labelFor(model, iri, lang) {
  const entity = model.entities[iri];
  return entity ? loc(entity.label, lang || "ru") || shortIri(iri) : shortIri(iri);
}

/** Интеграционный счёт 0–100: покрытие метками, домен/диапазон, ацикличность, дизъюнкции, сопоставления. */
export function integrationScore(model, validation) {
  const entities = Object.values(model.entities || {});
  const total = Math.max(1, entities.length);
  const withLabel = entities.filter((entity) => Object.keys(entity.label || {}).length).length;
  const properties = entities.filter((entity) => entity.kind === "objectProperty" || entity.kind === "datatypeProperty");
  const withBounds = properties.filter((entity) => (entity.domain || []).length && (entity.range || []).length).length;
  const mapped = entities.filter((entity) => (entity.same || []).length).length;
  const problems = validation ? validation.problems : [];
  const cycles = problems.filter((item) => item.code === "V-L01" || item.code === "V-L02").length;
  const disjointIssues = problems.filter((item) => item.code === "V-L03" || item.code === "V-D01").length;
  const labelScore = Math.round((withLabel / total) * 30);
  const boundsScore = properties.length ? Math.round((withBounds / Math.max(1, properties.length)) * 20) : 20;
  const cycleScore = cycles ? 0 : 15;
  const disjointScore = disjointIssues ? Math.max(0, 15 - disjointIssues * 3) : 15;
  const mapScore = Math.round((mapped / total) * 20);
  const totalScore = Math.max(0, Math.min(100, labelScore + boundsScore + cycleScore + disjointScore + mapScore));
  return {
    total: totalScore,
    parts: { labels: labelScore, bounds: boundsScore, cycles: cycleScore, disjoint: disjointScore, mapping: mapScore },
    details: { withLabel, withBounds, properties: properties.length, mapped, cycles, disjointIssues },
  };
}

/** Семантический дифф в виде Markdown — для отчёта и экспорта. */
export function diffMarkdown(diff, title) {
  const lines = [`## ${title || "Сравнение ревизий"}`, ""];
  lines.push(`- добавлено: ${diff.counts.added}`);
  lines.push(`- удалено: ${diff.counts.removed}`);
  lines.push(`- изменено: ${diff.counts.changed}`);
  lines.push(`- связей добавлено: ${diff.counts.relationsAdded}, удалено: ${diff.counts.relationsRemoved}`);
  if (diff.renamed.length) {
    lines.push("", "### Переименования", "");
    for (const item of diff.renamed) lines.push(`- ${item.before} → ${item.after} (\`${item.iri}\`)`);
  }
  if (diff.moved.length) {
    lines.push("", "### Перемещения", "");
    for (const item of diff.moved) lines.push(`- \`${item.iri}\`: ${item.fields.join(", ")}`);
  }
  return lines.join("\n");
}

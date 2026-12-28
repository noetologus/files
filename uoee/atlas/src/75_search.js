/* UOEE Atlas v2.0 — поиск: нормализация, транслит, триграммы, ранжирование. Без DOM. */
import { loc, norm, shortIri, similarity, translit, trigrams } from "./10_core.js";

/** Индекс модели: ключи по меткам, локальным именам, транслиту и триграммам. */
export function buildIndex(model, options) {
  const opts = options || {};
  const entries = [];
  for (const entity of Object.values(model.entities || {})) {
    const label = loc(entity.label, opts.lang || "ru");
    const local = shortIri(entity.iri);
    const ru = (entity.label && entity.label.ru) || "";
    const en = (entity.label && entity.label.en) || "";
    const keys = new Set([norm(label), norm(local), norm(ru), norm(en), translit(label), translit(ru)]);
    for (const key of [...keys]) keys.add(`#${key}`);
    entries.push({
      iri: entity.iri, kind: entity.kind, label: label || local,
      keys: [...keys].filter(Boolean),
      grams: trigrams(`${label} ${local} ${ru} ${en}`),
    });
  }
  entries.sort((a, b) => a.iri.localeCompare(b.iri));
  return { entries, size: entries.length };
}

function scoreEntry(entry, query, grams) {
  const q = norm(query);
  if (!q) return 0;
  let best = 0;
  for (const key of entry.keys) {
    const plain = key.startsWith("#") ? key.slice(1) : key;
    if (!plain) continue;
    if (plain === q) best = Math.max(best, 100);
    else if (plain.startsWith(q)) best = Math.max(best, 80);
    else if (plain.includes(q)) best = Math.max(best, 58);
  }
  if (best) return best;
  if (grams) {
    let hit = 0;
    for (const gram of grams) if (entry.grams.has(gram)) hit += 1;
    if (hit) return Math.min(54, Math.round((hit / Math.max(1, grams.size)) * 60));
  }
  return 0;
}

export function searchIndex(index, query, limit) {
  const q = String(query || "").trim();
  if (!q) return [];
  const grams = trigrams(q);
  const results = [];
  for (const entry of index.entries) {
    const score = scoreEntry(entry, q, grams.size > 1 ? grams : null);
    if (score > 0) results.push({ iri: entry.iri, kind: entry.kind, label: entry.label, score });
  }
  results.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  return results.slice(0, limit || 40);
}

/** Поиск по библиотеке: метки пакетов и терминов. */
export function searchLibrary(packs, query, lang, limit) {
  const q = norm(query);
  const results = [];
  for (const pack of packs) {
    const haystack = [pack.title, pack.domain, pack.summary, pack.id, ...(pack.tags || [])].join(" ");
    let score = 0;
    if (!q) score = 1;
    else if (norm(pack.title).includes(q)) score = 90;
    else if (norm(haystack).includes(q)) score = 60;
    else if (similarity(q, pack.title) > 0.45) score = 40;
    let termHits = 0;
    const examples = [];
    if (q) {
      for (const term of pack.terms) {
        const label = (term.l && (term.l[lang] || term.l.en || term.l.ru)) || shortIri(term.i);
        if (norm(label).includes(q) || norm(shortIri(term.i)).includes(q)) {
          termHits += 1;
          if (examples.length < 3) examples.push(label);
        }
      }
      if (termHits) score = Math.max(score, 70);
    }
    if (score > 0) results.push({ pack, score: score + Math.min(20, termHits), termHits, examples });
  }
  results.sort((a, b) => b.score - a.score || a.pack.title.localeCompare(b.pack.title));
  return results.slice(0, limit || 24);
}

/** Термины библиотеки, встречающиеся в тексте; кандидаты — новые многословные имена. */
export function extractTerms(packs, text, lang) {
  const normalized = norm(text);
  const found = [];
  const seen = new Set();
  for (const pack of packs) {
    for (const term of pack.terms) {
      const label = (term.l && (term.l[lang] || term.l.en || term.l.ru)) || "";
      const local = shortIri(term.i).replace(/[_-]+/g, " ");
      for (const candidate of [label, local]) {
        const probe = norm(candidate);
        if (probe.length < 4 || seen.has(term.i)) continue;
        if (normalized.includes(probe)) {
          seen.add(term.i);
          found.push({ iri: term.i, kind: term.k, label: label || local, pack: pack.id, match: candidate });
          break;
        }
      }
    }
  }
  const stop = new Set(["который", "которая", "которые", "этого", "этому", "также", "между", "после", "перед", "через", "чтобы", "может", "должен", "система", "данные", "модель", "например"]);
  const candidates = [];
  const wordPattern = /([А-ЯЁA-Z][\wА-Яа-яЁё-]{2,}(?:\s+[А-Яа-яЁёA-Z][\wА-Яа-яЁё-]{2,})?)/g;
  const counts = new Map();
  for (const match of text.matchAll(wordPattern)) {
    const phrase = match[1].trim();
    if (stop.has(phrase.toLowerCase())) continue;
    counts.set(phrase, (counts.get(phrase) || 0) + 1);
  }
  const known = new Set(found.map((item) => norm(item.label)));
  for (const [phrase, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    if (known.has(norm(phrase))) continue;
    if (count < 2 && phrase.split(" ").length === 1) continue;
    candidates.push({ label: phrase, count });
    if (candidates.length >= 40) break;
  }
  return { found, candidates };
}

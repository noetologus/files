import test from "node:test";
import assert from "node:assert/strict";

import {
  esc, hash32, loc, norm, nsOf, pct, percentile, rng, shortIri, similarity, translit, trigrams, uniq,
} from "../src/10_core.js";
import { parseRdf, toCsv, toJsonLd, toNTriples, toTurtle, termKey } from "../src/20_rdf.js";
import {
  Store, cmdAddEntity, cmdAddRelation, cmdLink, cmdMergeModel, cmdRemoveEntity, cmdRemoveRelation,
  cmdUnlink, cmdUpdateEntity, emptyModel, fromTriples, integrity, labelOf, modelFromPack, stats,
  wouldCycle,
} from "../src/30_model.js";
import { fitView, hitTest, labelsFor, layoutModel, lodLevel, nodesInFrame, nodesInPolygon, pointInPolygon, screenToWorld, worldToScreen } from "../src/40_layout.js";
import { lossReport, validate } from "../src/60_validate.js";
import { diffMarkdown, diffModels, integrationScore } from "../src/70_diff.js";
import { buildIndex, extractTerms, searchIndex, searchLibrary } from "../src/75_search.js";
import { DICT, HELP, LANGS, THEMES, TOUR, missingKeys, t } from "../src/80_i18n.js";

const TURTLE = `@prefix ex: <http://example.org/t#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

ex:A a owl:Class ; rdfs:label "Альфа"@ru , "Alpha"@en ; rdfs:comment "Первое"@ru .
ex:B a owl:Class ; rdfs:label "Бета"@ru ; rdfs:subClassOf ex:A .
ex:p a owl:ObjectProperty ; rdfs:label "связь"@ru ; rdfs:domain ex:A ; rdfs:range ex:B .
ex:d a owl:DatatypeProperty ; rdfs:label "дата"@ru ; rdfs:domain ex:A ; rdfs:range xsd:date .
ex:i a owl:NamedIndividual ; rdfs:label "экземпляр"@ru .
ex:A owl:disjointWith ex:B .
ex:i ex:p ex:i .
`;

function modelFromTurtle(text) {
  const parsed = parseRdf(text);
  return { model: fromTriples(parsed.triples, parsed.ns, { label: "test" }), parsed };
}

function entity(iri, kind, extra) {
  return {
    iri, kind, label: { ru: iri.split("#").pop() }, comment: {}, domain: [], range: [], sub: [],
    disjoint: [], inverse: null, same: [], individualTypes: [], deprecated: false, provenance: {}, ...(extra || {}),
  };
}

test("core: нормализация и транслит", () => {
  assert.equal(norm("Ёлка — Дом"), "елка - дом");
  assert.equal(norm("  A   B  "), "a b");
  assert.equal(translit("Онтология"), "ontologiya");
  assert.ok(trigrams("онтология").size > 3);
  assert.ok(similarity("Организация", "организация") > 0.99);
  assert.ok(similarity("Организация", "Клиент") < 0.3);
});

test("core: утилиты", () => {
  assert.equal(shortIri("http://a/b#c"), "c");
  assert.equal(shortIri("http://a/b/c"), "c");
  assert.equal(nsOf("http://a/b#c"), "http://a/b#");
  assert.equal(esc("<a&b>"), "&lt;a&amp;b&gt;");
  assert.equal(loc({ en: "x", ru: "у" }, "ru"), "у");
  assert.equal(loc({ en: "x" }, "ru"), "x");
  assert.equal(pct(1, 4), "25 %");
  assert.equal(percentile([1, 2, 3, 4, 5], 0.95), 5);
  assert.equal(uniq([1, 1, 2]).length, 2);
  assert.equal(hash32("a"), hash32("a"));
  assert.notEqual(hash32("a"), hash32("b"));
  const first = rng(7); const second = rng(7);
  assert.equal(first(), second());
});

test("rdf: Turtle — префиксы, литералы, иерархия", () => {
  const { model, parsed } = modelFromTurtle(TURTLE);
  assert.equal(parsed.format, "turtle");
  assert.equal(parsed.errors.length, 0);
  assert.ok(parsed.triples.length >= 12);
  assert.equal(model.entities["http://example.org/t#A"].kind, "class");
  assert.equal(loc(model.entities["http://example.org/t#A"].label, "ru"), "Альфа");
  assert.equal(loc(model.entities["http://example.org/t#A"].label, "en"), "Alpha");
  assert.deepEqual(model.entities["http://example.org/t#B"].sub, ["http://example.org/t#A"]);
  assert.deepEqual(model.entities["http://example.org/t#p"].domain, ["http://example.org/t#A"]);
  assert.equal(model.entities["http://example.org/t#i"].kind, "individual");
  assert.deepEqual(model.entities["http://example.org/t#A"].disjoint, ["http://example.org/t#B"]);
});

test("rdf: N-Triples и пустые узлы", () => {
  const text = '<http://e#A> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .\n'
    + '<http://e#A> <http://www.w3.org/2000/01/rdf-schema#label> "A"@ru .\n'
    + '<http://e#B> <http://www.w3.org/2000/01/rdf-schema#subClassOf> [ <http://www.w3.org/2000/01/rdf-schema#label> "anon" ] .\n';
  const parsed = parseRdf(text);
  assert.ok(parsed.triples.length >= 3);
  assert.ok(parsed.triples.some((triple) => triple.o.t === "bnode"));
});

test("rdf: JSON-LD", () => {
  const text = JSON.stringify({
    "@context": { "rdfs": "http://www.w3.org/2000/01/rdf-schema#", "ex": "http://e#" },
    "@graph": [
      { "@id": "ex:A", "@type": "http://www.w3.org/2002/07/owl#Class", "rdfs:label": "Альфа" },
      { "@id": "ex:B", "@type": "http://www.w3.org/2002/07/owl#Class", "rdfs:label": "Бета", "rdfs:subClassOf": { "@id": "ex:A" } },
    ],
  });
  const parsed = parseRdf(text);
  const model = fromTriples(parsed.triples, parsed.ns, { label: "test" });
  assert.equal(parsed.format, "jsonld");
  assert.ok(Object.keys(model.entities).length >= 2);
});

test("rdf: ошибки синтаксиса не роняют разбор", () => {
  const parsed = parseRdf("@prefix ex: <http://e#> .\nex:A ex:p \"unterminated .\n");
  assert.ok(Array.isArray(parsed.errors));
  assert.equal(typeof parsed.loss, "object");
});

test("rdf: сериализация и round-trip", () => {
  const { model } = modelFromTurtle(TURTLE);
  for (const [format, text] of [["turtle", toTurtle(model)], ["nt", toNTriples(model)], ["jsonld", toJsonLd(model)]]) {
    const back = fromTriples(parseRdf(text).triples, parseRdf(text).ns, { label: "back" });
    const before = Object.keys(model.entities).sort();
    const after = Object.keys(back.entities).sort();
    assert.deepEqual(after, before, `round-trip ${format}`);
  }
  assert.ok(toCsv(model).includes("relation") || toCsv(model).includes("hierarchy"));
  assert.equal(termKey({ t: "lit", v: "x", lang: "ru" }), '"x"@ru');
});

test("model: статистика, целостность, подписи", () => {
  const { model } = modelFromTurtle(TURTLE);
  const info = stats(model);
  assert.ok(info.total >= 5);
  assert.equal(info.relations, 1);
  assert.equal(labelOf(model, "http://example.org/t#A", "ru"), "Альфа");
  assert.equal(labelOf(model, "http://example.org/t#Unknown", "ru"), "Unknown");
  assert.deepEqual(integrity(model), []);
});

test("model: команды — добавление, правка, удаление, отмена", () => {
  const model = emptyModel({ label: "t" });
  const store = new Store(model);
  store.run(cmdAddEntity({ entity: entity("http://e#A", "class") }));
  store.run(cmdAddEntity({ entity: entity("http://e#B", "class") }));
  store.run(cmdLink("http://e#B", "http://e#A"));
  assert.deepEqual(model.entities["http://e#B"].sub, ["http://e#A"]);
  store.run(cmdUpdateEntity("http://e#A", { label: { ru: "Новая" } }));
  assert.equal(model.entities["http://e#A"].label.ru, "Новая");
  store.undo();
  assert.equal(model.entities["http://e#A"].label.ru, "A");
  store.redo();
  assert.equal(model.entities["http://e#A"].label.ru, "Новая");
  const removed = store.run(cmdRemoveEntity("http://e#A"));
  assert.ok(removed.ok);
  assert.equal(model.entities["http://e#A"], undefined);
  assert.deepEqual(model.entities["http://e#B"].sub, []);
  store.undo();
  assert.ok(model.entities["http://e#A"]);
  assert.deepEqual(model.entities["http://e#B"].sub, ["http://e#A"]);
});

test("model: цикл иерархии запрещён", () => {
  const model = emptyModel({ label: "t" });
  for (const iri of ["a", "b", "c"]) model.entities[iri] = entity(iri, "class");
  const store = new Store(model);
  assert.ok(store.run(cmdLink("a", "b")).ok);
  assert.ok(store.run(cmdLink("b", "c")).ok);
  const result = store.run(cmdLink("c", "a"));
  assert.equal(result.ok, false);
  assert.equal(result.code, "M-CYCLE");
  assert.equal(wouldCycle(model, "c", "a"), true);
  assert.ok(store.run(cmdUnlink("b", "c")).ok);
});

test("model: связи и их отмена", () => {
  const model = emptyModel({ label: "t" });
  model.entities.a = entity("a", "class");
  model.entities.p = entity("p", "objectProperty");
  model.entities.i = entity("i", "individual");
  const store = new Store(model);
  const relation = { s: "i", p: "p", o: "i" };
  assert.ok(store.run(cmdAddRelation(relation)).ok);
  assert.equal(model.relations.length, 1);
  assert.equal(store.run(cmdAddRelation(relation)).code, "M-DUP");
  assert.ok(store.run(cmdRemoveRelation(relation)).ok);
  assert.equal(model.relations.length, 0);
  store.undo();
  assert.equal(model.relations.length, 1);
});

test("model: слияние пакета и отмена слияния", () => {
  const model = emptyModel({ label: "t" });
  const other = emptyModel({ label: "pack" });
  other.entities.x = entity("x", "class");
  other.relations.push({ s: "x", p: "x", o: "x" });
  const store = new Store(model);
  store.run(cmdMergeModel(other, "batch-1"));
  assert.ok(model.entities.x);
  assert.equal(model.relations.length, 1);
  store.undo();
  assert.equal(model.entities.x, undefined);
});

test("layout: детерминизм и усечение", () => {
  const model = emptyModel({ label: "t" });
  for (let i = 0; i < 40; i += 1) model.entities[`n${i}`] = entity(`n${i}`, "class", i ? { sub: ["n0"] } : {});
  const first = layoutModel(model, { width: 800, height: 600, iterations: 60 });
  const second = layoutModel(model, { width: 800, height: 600, iterations: 60 });
  assert.deepEqual(
    Object.keys(first.positions).sort(),
    Object.keys(second.positions).sort(),
  );
  for (const [iri, point] of Object.entries(first.positions)) {
    assert.equal(point.x, second.positions[iri].x);
  }
  const limited = layoutModel(model, { width: 800, height: 600, iterations: 10, maxNodes: 15 });
  assert.equal(limited.nodes.length, 15);
  assert.equal(limited.hidden, 25);
  assert.ok(first.edges.length > 0);
  assert.equal(typeof first.edges[0][0], "string");
});

test("layout: вид, попадание, лассо", () => {
  const layout = { positions: { a: { x: 10, y: 10 }, b: { x: 100, y: 100 } }, nodes: ["a", "b"], edges: [] };
  const view = { x: 0, y: 0, k: 1 };
  assert.equal(hitTest(layout, view, 11, 11, 8), "a");
  assert.equal(hitTest(layout, view, 50, 50, 8), null);
  const world = screenToWorld(view, 10, 10);
  assert.deepEqual(worldToScreen(view, world.x, world.y), { x: 10, y: 10 });
  const fitted = fitView(layout, 400, 300);
  assert.ok(fitted.k > 0);
  assert.equal(pointInPolygon([[0, 0], [20, 0], [20, 20], [0, 20]], 10, 10), true);
  assert.equal(pointInPolygon([[0, 0], [20, 0], [20, 20], [0, 20]], 40, 10), false);
  assert.equal(nodesInPolygon(layout, view, [[0, 0], [200, 0], [200, 200], [0, 200]]).length, 2);
  assert.equal(nodesInFrame(layout, view, 50, 50), 1);
  assert.equal(lodLevel(0.2), "dots");
  assert.equal(lodLevel(0.6), "classes");
  assert.equal(lodLevel(1.5), "full");
});

test("layout: бюджет подписей", () => {
  const model = emptyModel({ label: "t" });
  for (let i = 0; i < 200; i += 1) model.entities[`n${i}`] = entity(`n${i}`, "class");
  const layout = { positions: {}, nodes: Object.keys(model.entities), edges: [] };
  for (const iri of layout.nodes) layout.positions[iri] = { x: 0, y: 0, d: 1 };
  const labels = labelsFor(model, layout, { k: 1.2 }, ["n1"], 20);
  assert.equal(labels.has("n1"), true);
  assert.equal(labels.size, 20);
});

test("validate: 13 кодов — положительные и отрицательные случаи", () => {
  const clean = emptyModel({ label: "t" });
  clean.entities.A = entity("A", "class", { label: { ru: "А" } });
  clean.entities.p = entity("p", "objectProperty", { label: { ru: "п" }, domain: ["A"], range: ["A"] });
  assert.equal(validate(clean).total, 0);

  const dirty = emptyModel({ label: "t" });
  dirty.entities.NoLabel = entity("NoLabel", "class", { label: {} });
  dirty.entities.dt = entity("dt", "datatypeProperty", { label: { ru: "д" }, domain: ["NoLabel"], range: ["NoLabel"] });
  dirty.entities.dup1 = entity("dup1", "class", { label: { ru: "Одинаково" } });
  dirty.entities.dup2 = entity("dup2", "class", { label: { ru: "одинаково" } });
  dirty.entities.ind = entity("ind", "individual", { label: { ru: "и" } });
  dirty.entities.x = entity("x", "class", { label: { ru: "х" }, sub: ["y"] });
  dirty.entities.y = entity("y", "class", { label: { ru: "у" }, sub: ["x"] });
  dirty.entities.q1 = entity("q1", "objectProperty", { label: { ru: "к1" }, inverse: "q2" });
  dirty.entities.q2 = entity("q2", "objectProperty", { label: { ru: "к2" }, inverse: "q1" });
  dirty.entities.dj1 = entity("dj1", "class", { label: { ru: "д1" }, disjoint: ["dj2"] });
  dirty.entities.dj2 = entity("dj2", "class", { label: { ru: "д2" }, sub: ["dj1"] });
  dirty.extras.push([{ t: "iri", v: "NoLabel" }, { t: "iri", v: "http://e#count" }, { t: "lit", v: "много", dt: "http://www.w3.org/2001/XMLSchema#int" }]);
  const codes = new Set(validate(dirty).problems.map((item) => item.code));
  for (const code of ["V-S01", "V-S02", "V-S03", "V-S04", "V-S05", "V-L01", "V-L03", "V-D02"]) {
    assert.ok(codes.has(code), `ожидался ${code}`);
  }
  assert.equal(codes.has("V-L02"), false, "inverseOf-цикл не должен срабатывать на симметричной паре");
});

test("validate: домен и диапазон связи", () => {
  const model = emptyModel({ label: "t" });
  model.entities.Org = entity("Org", "class");
  model.entities.Person = entity("Person", "class");
  model.entities.works = entity("works", "objectProperty", { domain: ["Org"], range: ["Person"] });
  model.entities.p1 = entity("p1", "individual", { individualTypes: ["Person"] });
  model.entities.o1 = entity("o1", "individual", { individualTypes: ["Org"] });
  model.relations.push({ s: "p1", p: "works", o: "o1" });
  const codes = new Set(validate(model).problems.map((item) => item.code));
  assert.ok(codes.has("V-C01"), "субъект вне домена");
  assert.ok(codes.has("V-C02"), "объект вне диапазона");
});

test("validate: дизъюнкция типов индивида", () => {
  const model = emptyModel({ label: "t" });
  model.entities.A = entity("A", "class", { disjoint: ["B"] });
  model.entities.B = entity("B", "class");
  model.entities.i = entity("i", "individual", { individualTypes: ["A", "B"] });
  assert.ok(validate(model).problems.some((item) => item.code === "V-D01"));
});

test("validate: отчёт о потерях", () => {
  const { model } = modelFromTurtle(TURTLE);
  const same = fromTriples(parseRdf(toTurtle(model)).triples, parseRdf(toTurtle(model)).ns, { label: "back" });
  assert.equal(lossReport(model, same).clean, true);
  const broken = emptyModel({ label: "empty" });
  const report = lossReport(model, broken);
  assert.equal(report.clean, false);
  assert.ok(report.missing.length >= 5);
});

test("diff: добавлено, удалено, изменено, переименовано", () => {
  const base = emptyModel({ label: "base" });
  base.entities.a = entity("a", "class", { label: { ru: "А" } });
  base.entities.b = entity("b", "class", { label: { ru: "Б" } });
  const target = emptyModel({ label: "target" });
  target.entities.a = entity("a", "class", { label: { ru: "Альфа" } });
  target.entities.c = entity("c", "class", { label: { ru: "В" } });
  const diff = diffModels(base, target, { lang: "ru" });
  assert.equal(diff.counts.added, 1);
  assert.equal(diff.counts.removed, 1);
  assert.equal(diff.counts.changed, 1);
  assert.equal(diff.renamed[0].after, "Альфа");
  assert.ok(diffMarkdown(diff).includes("Переименования"));
});

test("diff: интеграционный счёт растёт с полнотой модели", () => {
  const poor = emptyModel({ label: "poor" });
  poor.entities.a = entity("a", "class", { label: {} });
  const rich = emptyModel({ label: "rich" });
  rich.entities.a = entity("a", "class", { label: { ru: "А" }, same: ["http://x#A"] });
  rich.entities.p = entity("p", "objectProperty", { label: { ru: "п" }, domain: ["a"], range: ["a"] });
  const low = integrationScore(poor, validate(poor));
  const high = integrationScore(rich, validate(rich));
  assert.ok(high.total > low.total);
  assert.ok(high.total <= 100);
});

test("search: индекс, ранжирование, нормализация", () => {
  const { model } = modelFromTurtle(TURTLE);
  const index = buildIndex(model, { lang: "ru" });
  assert.equal(index.size, Object.keys(model.entities).length);
  assert.equal(searchIndex(index, "альфа")[0].iri, "http://example.org/t#A");
  assert.equal(searchIndex(index, "alpha")[0].iri, "http://example.org/t#A");
  assert.ok(searchIndex(index, "alfa").length > 0);
  assert.ok(searchIndex(index, "бета")[0].score >= 80);
  assert.equal(searchIndex(index, "").length, 0);
});

test("search: библиотека и извлечение терминов", () => {
  const packs = [
    { id: "prov", title: "PROV-O", domain: "provenance", summary: "происхождение", tags: ["w3c"], terms: [{ i: "http://www.w3.org/ns/prov#Entity", k: "class", l: { ru: "Сущность", en: "Entity" } }] },
    { id: "org", title: "ORG", domain: "org", summary: "организации", tags: [], terms: [{ i: "http://www.w3.org/ns/org#Organization", k: "class", l: { ru: "Организация", en: "Organization" } }] },
  ];
  assert.equal(searchLibrary(packs, "prov", "ru")[0].pack.id, "prov");
  assert.ok(searchLibrary(packs, "Организация", "ru")[0].termHits >= 1);
  const text = "Организация владеет сущностью. Организация хранит данные. Процесс согласования документов.";
  const result = extractTerms(packs, text, "ru");
  assert.ok(result.found.some((item) => item.pack === "org"));
  assert.ok(result.candidates.some((item) => item.label.includes("Процесс") || item.label.includes("Организация")));
});

test("model: пакет библиотеки → модель", () => {
  const pack = {
    id: "p", title: "Пакет", domain: "d", summary: "", licence: "MIT", licence_url: "", homepage: "", tier: "seed",
    ns: { ex: "http://e#" },
    terms: [
      { i: "http://e#A", k: "class", l: { ru: "А" }, c: "определение" },
      { i: "http://e#B", k: "class", l: { ru: "Б" }, s: ["http://e#A"] },
      { i: "http://e#p", k: "objectProperty", l: { ru: "п" }, d: ["http://e#A"], r: ["http://e#B"] },
    ],
  };
  const model = modelFromPack(pack, { lang: "ru" });
  assert.equal(Object.keys(model.entities).length, 3);
  assert.equal(model.entities["http://e#p"].kind, "objectProperty");
  assert.deepEqual(model.entities["http://e#B"].sub, ["http://e#A"]);
  assert.equal(model.source, "library:p");
});

test("i18n: паритет и полнота", () => {
  assert.deepEqual(missingKeys("en").missing, []);
  assert.deepEqual(missingKeys("en").extra, []);
  for (const key of Object.keys(DICT.ru)) {
    assert.notEqual(t(key, "ru"), key, `нет перевода: ${key}`);
    assert.notEqual(t(key, "en"), key, `нет перевода en: ${key}`);
  }
  assert.equal(LANGS.length, 2);
  assert.equal(THEMES.length, 5);
});

test("help: темы, языки, экраны", () => {
  assert.ok(HELP.length >= 22);
  const screens = new Set(HELP.map((topic) => topic.screen));
  for (const screen of ["home", "library", "import", "workbench", "extraction", "mapping", "validation", "diff", "export", "settings", "help"]) {
    assert.ok(screens.has(screen), `нет темы для экрана ${screen}`);
  }
  for (const topic of HELP) {
    assert.ok(topic.ru.title && topic.ru.body && topic.en.title && topic.en.body);
    assert.ok(topic.id.startsWith("help."));
  }
  assert.ok(TOUR.length >= 6);
});

test("rdf: реальные онтологии библиотеки читаются сборкой", async () => {
  const { readFileSync } = await import("node:fs");
  const url = new URL("../data/library.json", import.meta.url);
  const bundle = JSON.parse(readFileSync(url, "utf-8"));
  assert.equal(bundle.schema, "uoee.library/2.0");
  assert.ok(bundle.packs.length >= 20);
  assert.ok(bundle.terms >= 4000);
  for (const pack of bundle.packs) {
    assert.ok(pack.terms.length > 0, `пустой пакет ${pack.id}`);
    const model = modelFromPack(pack, { lang: "ru" });
    assert.ok(Object.keys(model.entities).length >= pack.terms.length);
    const roundtrip = fromTriples(parseRdf(toTurtle(model)).triples, parseRdf(toTurtle(model)).ns, { label: "rt" });
    const missing = Object.keys(model.entities).filter((iri) => !roundtrip.entities[iri]);
    assert.deepEqual(missing, [], `round-trip потерял термины в ${pack.id}`);
  }
});

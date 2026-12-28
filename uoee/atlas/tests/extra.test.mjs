import test from "node:test";
import assert from "node:assert/strict";

import { median, nowIso, pct, percentile, rng, similarity, translit } from "../src/10_core.js";
import { parseRdf, toCsv, toJsonLd, toNTriples, toTurtle } from "../src/20_rdf.js";
import {
  Store, ancestors, cmdAddEntity, cmdAddRelation, cmdLink, cmdMergeModel, cmdRemoveRelation,
  cmdUpdateEntity, emptyModel, fingerprint, fromTriples, integrity, labelOf, modelFromPack, stats,
  wouldCycle,
} from "../src/30_model.js";
import { fitView, labelsFor, layoutModel, lodLevel, nodesInFrame, nodesInPolygon, nodesInRect } from "../src/40_layout.js";
import { lossReport, validate } from "../src/60_validate.js";
import { diffMarkdown, diffModels, integrationScore } from "../src/70_diff.js";
import { buildIndex, extractTerms, searchIndex, searchLibrary } from "../src/75_search.js";
import { DICT, HELP, TOUR, missingKeys, t } from "../src/80_i18n.js";

function entity(iri, kind, extra) {
  return {
    iri, kind, label: { ru: iri.split("#").pop() }, comment: {}, domain: [], range: [], sub: [],
    disjoint: [], inverse: null, same: [], individualTypes: [], deprecated: false, provenance: {}, ...(extra || {}),
  };
}

test("core: медиана, перцентиль, форматирование", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([]), 0);
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
  assert.equal(pct(0, 0), "0 %");
  assert.equal(nowIso(() => 0), "1970-01-01T00:00:00.000Z");
  const random = rng(42);
  const values = new Set([random(), random(), random()]);
  assert.equal(values.size, 3);
});

test("rdf: точка в префиксе, base, комментарии", () => {
  const text = `# комментарий
@base <http://base.example/onto/> .
@prefix v: <http://vocab.example/ns#> .
<relative> a <http://www.w3.org/2002/07/owl#Class> ; <http://www.w3.org/2000/01/rdf-schema#label> "Относительный"@ru .
v:Thing a <http://www.w3.org/2002/07/owl#Class> .
`;
  const parsed = parseRdf(text);
  const model = fromTriples(parsed.triples, parsed.ns, { label: "t" });
  assert.ok(Object.keys(model.entities).some((iri) => iri.startsWith("http://base.example/onto/")));
  assert.ok(Object.keys(model.entities).includes("http://vocab.example/ns#Thing"));
});

test("rdf: экранирование литералов", () => {
  const text = '@prefix ex: <http://e#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\nex:A rdfs:label "Строка с \\"кавычками\\" и \\n переводом"@ru .\n';
  const parsed = parseRdf(text);
  const label = parsed.triples[0].o.v;
  assert.ok(label.includes('"кавычками"'));
  assert.ok(label.includes("\n"));
});

test("rdf: CSV и Markdown содержат связи", () => {
  const model = emptyModel({ label: "t" });
  model.entities.a = entity("a", "class");
  model.entities.b = entity("b", "class", { sub: ["a"] });
  model.entities.p = entity("p", "objectProperty", { domain: ["a"], range: ["b"] });
  model.relations.push({ s: "a", p: "p", o: "b" });
  const csv = toCsv(model);
  assert.ok(csv.includes("hierarchy"));
  assert.ok(csv.includes("domain"));
  assert.ok(csv.includes("relation"));
  const jsonld = JSON.parse(toJsonLd(model));
  assert.equal(jsonld["@graph"].length, 3);
  assert.ok(toNTriples(model).includes("subClassOf"));
  assert.ok(toTurtle(model).includes("@prefix"));
});

test("model: placeholder для отсутствующих родителей", () => {
  const pack = { id: "p", title: "P", domain: "d", summary: "", licence: "MIT", licence_url: "", homepage: "", tier: "seed", ns: {}, terms: [
    { i: "http://e#Child", k: "class", l: { ru: "Ребёнок" }, s: ["http://e#Parent"] },
  ] };
  const model = modelFromPack(pack, { lang: "ru" });
  assert.ok(model.entities["http://e#Parent"], "родитель-заглушка не создан");
  assert.equal(labelOf(model, "http://e#Parent", "ru"), "Parent");
});

test("model: слияние идемпотентно", () => {
  const model = emptyModel({ label: "t" });
  const other = emptyModel({ label: "p" });
  other.entities.x = entity("x", "class");
  const store = new Store(model);
  store.run(cmdMergeModel(other, "b1"));
  store.run(cmdMergeModel(other, "b2"));
  assert.equal(Object.keys(model.entities).length, 1);
  assert.equal(model.entities.x.provenance.batch, "b1");
});

test("model: предки и отпечаток", () => {
  const model = emptyModel({ label: "t" });
  model.entities.a = entity("a", "class");
  model.entities.b = entity("b", "class", { sub: ["a"] });
  model.entities.c = entity("c", "class", { sub: ["b"] });
  assert.deepEqual([...ancestors(model, "c")].sort(), ["a", "b"]);
  assert.equal(wouldCycle(model, "a", "c"), true);
  assert.equal(typeof fingerprint(model), "string");
  assert.equal(integrity(model).length, 0);
});

test("model: правка полей и отмена", () => {
  const model = emptyModel({ label: "t" });
  model.entities.a = entity("a", "class");
  const store = new Store(model);
  store.run(cmdUpdateEntity("a", { domain: ["x"], range: ["y"] }));
  assert.deepEqual(model.entities.a.domain, ["x"]);
  store.undo();
  assert.deepEqual(model.entities.a.domain, []);
  assert.equal(store.run(cmdUpdateEntity("missing", { label: {} })).code, "M-NOENT");
});

test("model: связь на отсутствующем термине отклонена", () => {
  const model = emptyModel({ label: "t" });
  model.entities.a = entity("a", "class");
  const store = new Store(model);
  assert.equal(store.run(cmdAddRelation({ s: "a", p: "p", o: "a" })).code, "M-NOENT");
  assert.equal(store.run(cmdLink("a", "missing")).ok, true);
  assert.equal(store.run(cmdRemoveRelation({ s: "a", p: "p", o: "a" })).code, "M-NOENT");
});

test("layout: рамка и бюджет подписей на большом графе", () => {
  const layout = { positions: { a: { x: 10, y: 10 }, b: { x: 200, y: 200 }, c: { x: 300, y: 50 } }, nodes: ["a", "b", "c"], edges: [] };
  const view = { x: 0, y: 0, k: 1 };
  assert.deepEqual(nodesInRect(layout, view, 0, 0, 100, 100), ["a"]);
  assert.deepEqual(nodesInRect(layout, view, 100, 100, 0, 0), ["a"]);
  assert.equal(nodesInPolygon(layout, view, [[0, 0], [150, 0], [150, 150], [0, 150]]).length, 1);
  assert.equal(nodesInFrame(layout, view, 100, 100), 1);
  assert.equal(lodLevel(0.44), "dots");
});

test("layout: усечение и degraded-флаг", () => {
  const model = emptyModel({ label: "t" });
  for (let i = 0; i < 30; i += 1) model.entities[`n${i}`] = entity(`n${i}`, "class");
  const layout = layoutModel(model, { width: 600, height: 400, iterations: 30, maxNodes: 10, clock: () => 0, budgetMs: 1 });
  assert.equal(layout.nodes.length, 10);
  assert.equal(layout.hidden, 20);
  assert.equal(typeof layout.ms, "number");
});

test("validate: цикл подсвойств (V-L02) и асимметрия inverseOf (V-L04)", () => {
  const model = emptyModel({ label: "t" });
  model.entities.a = entity("a", "objectProperty", { inverse: "b", domain: ["a"], range: ["a"] });
  model.entities.b = entity("b", "objectProperty", { inverse: "a", domain: ["a"], range: ["a"] });
  let codes = new Set(validate(model).problems.map((item) => item.code));
  assert.equal(codes.has("V-L02"), false, "симметричная пара inverseOf — не цикл");
  assert.equal(codes.has("V-L04"), false, "симметричная пара не нарушает V-L04");
  model.entities.a.sub = ["b"];
  model.entities.b.sub = ["a"];
  codes = new Set(validate(model).problems.map((item) => item.code));
  assert.ok(codes.has("V-L02"), "цикл subPropertyOf должен ловиться");
  model.entities.a.sub = [];
  model.entities.b.sub = [];
  model.entities.b.inverse = "a";
  model.entities.c = entity("c", "objectProperty", { inverse: "b", domain: ["a"], range: ["a"] });
  codes = new Set(validate(model).problems.map((item) => item.code));
  assert.ok(codes.has("V-L04"), "несимметричный inverseOf должен ловиться");
});

test("validate: литералы и отчёт о потерях по разделам", () => {
  const model = emptyModel({ label: "t" });
  model.extras.push([{ t: "iri", v: "a" }, { t: "iri", v: "http://e#n" }, { t: "lit", v: "abc", dt: "http://www.w3.org/2001/XMLSchema#int" }]);
  model.extras.push([{ t: "iri", v: "a" }, { t: "iri", v: "http://e#ok" }, { t: "lit", v: "42", dt: "http://www.w3.org/2001/XMLSchema#int" }]);
  const codes = validate(model).problems.map((item) => item.code);
  assert.equal(codes.filter((code) => code === "V-D02").length, 1);
  const empty = emptyModel({ label: "e" });
  const report = lossReport(model, empty);
  for (const key of ["labels", "comments", "domains", "ranges", "hierarchy", "unsupported"]) {
    assert.equal(typeof report[key], "number", key);
  }
});

test("diff: связи и markdown", () => {
  const base = emptyModel({ label: "b" });
  base.entities.a = entity("a", "class");
  base.entities.p = entity("p", "objectProperty");
  const target = emptyModel({ label: "t" });
  target.entities.a = entity("a", "class");
  target.entities.p = entity("p", "objectProperty");
  target.relations.push({ s: "a", p: "p", o: "a" });
  const diff = diffModels(base, target);
  assert.equal(diff.counts.relationsAdded, 1);
  assert.ok(diffMarkdown(diff).includes("связей"));
  const score = integrationScore(target, validate(target));
  assert.ok(score.parts.labels <= 30 && score.parts.bounds <= 20);
});

test("search: стоп-слова и ранжирование библиотеки", () => {
  const packs = [
    { id: "a", title: "Альфа", domain: "alpha", summary: "первый", tags: ["x"], terms: [{ i: "http://a#One", k: "class", l: { ru: "Первый" } }] },
    { id: "b", title: "Бета", domain: "beta", summary: "второй", tags: [], terms: [{ i: "http://b#Two", k: "class", l: { ru: "Второй" } }] },
  ];
  assert.equal(searchLibrary(packs, "", "ru", 5).length, 2);
  assert.equal(searchLibrary(packs, "бета", "ru")[0].pack.id, "b");
  const extraction = extractTerms(packs, "Система должна хранить первый документ, который также важен.", "ru");
  assert.ok(extraction.found.length >= 1);
  assert.ok(!extraction.candidates.some((item) => item.label.toLowerCase() === "система"));
});

test("i18n: параметры и тур", () => {
  assert.equal(t("missing.key", "ru"), "missing.key");
  assert.equal(t("screen.home", "ru"), "Обзор");
  assert.equal(t("screen.home", "en"), "Overview");
  assert.ok(TOUR.every((step) => DICT.ru[`screen.${step.screen}`]));
  assert.ok(HELP.every((topic) => DICT.ru[`screen.${topic.screen}`]));
  assert.deepEqual(missingKeys("ru"), { missing: [], extra: [] });
});

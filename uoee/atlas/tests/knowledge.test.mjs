import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

import {
  KNOW_SCHEMA, buildKnow, knowBranch, knowJson, knowMarkdown, knowPath, knowRows, knowSearch,
  knowStats, quizAnswerIsRight, quizProgress, sanitizeHtml,
} from "../src/86_knowledge.js";

const RAW = {
  schema: KNOW_SCHEMA,
  meta: { tcode: { root: "R", domain: "D", atom: "A" } },
  nodeFields: ["i", "t", "l", "p", "c", "g", "a", "z", "m", "t2", "doc", "y", "hub", "qid", "nq", "qs"],
  linkFields: ["s", "t", "w", "k", "d"],
  nodes: [
    ["ROOT", "R", "Корень", "", "<p>корень</p>", "", 0],
    ["D1", "D", "Домен один", "ROOT", "<p>домен</p>", "head", 1],
    ["D2", "D", "Домен два", "ROOT", "", "head", 1],
    ["A1", "A", "Атом закалки", "D1", "<b>стекло</b>", "fact", 2],
    ["A2", "A", "Атом печи", "D1", "", "fact", 2],
    ["A3", "A", "Атом риска", "D2", "", "fact", 2],
  ],
  links: [
    ["A1", "A2", 92, "ref", "ссылка"],
    ["A1", "A3", 10, "cooc", "совместно"],
    ["A2", "A1", 5, "degen", ""],
  ],
  quiz: [
    { id: "Q1", node_id: "A1", kind: "choice", q: "Сколько?", options: ["1", "2"], answer: "2", explanation: "эталон" },
    { id: "Q2", node_id: "A3", kind: "open", q: "Почему?", options: [], answer: "потому что риск", explanation: "" },
  ],
  lex: [["Закалка", "A1", 98]],
};

test("buildKnow: индекс, дети, связи, корень", () => {
  const kb = buildKnow(RAW);
  assert.equal(kb.nodes.length, 6);
  assert.equal(kb.root.id, "ROOT");
  assert.equal(kb.children.get("ROOT").length, 2);
  assert.deepEqual(kb.children.get("ROOT").map((node) => node.id), ["D2", "D1"]);
  assert.equal(kb.outLinks.get("A1").length, 2);
  assert.equal(kb.inLinks.get("A1").length, 1);
  assert.equal(kb.quizByNode.get("A1")[0].id, "Q1");
  assert.equal(kb.byId.get("D1").parent, "ROOT");
});

test("buildKnow: чужая схема отвергается", () => {
  assert.throws(() => buildKnow({ ...RAW, schema: "other/1.0" }), /E-KNOW-SCHEMA/);
});

test("knowStats: считает семантические связи отдельно от cooc", () => {
  const kb = buildKnow(RAW);
  const stats = knowStats(kb);
  assert.equal(stats.nodes, 6);
  assert.equal(stats.links, 3);
  assert.equal(stats.semantic, 2);
  assert.equal(stats.leaves, 3);
  assert.equal(stats.withHtml, 3);
  assert.equal(stats.byType.A, 3);
});

test("knowSearch: от двух символов, по подстроке, с ограничением", () => {
  const kb = buildKnow(RAW);
  assert.deepEqual(knowSearch(kb, "а"), []);
  const hits = knowSearch(kb, "закал");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, "A1");
  assert.equal(knowSearch(kb, "домен", 1).length, 1);
});

test("knowPath: путь от корня до узла", () => {
  const kb = buildKnow(RAW);
  assert.deepEqual(knowPath(kb, "A1").map((node) => node.id), ["ROOT", "D1", "A1"]);
  assert.deepEqual(knowPath(kb, "нет-такого"), []);
});

test("knowRows: раскрытие, фильтры, поиск", () => {
  const kb = buildKnow(RAW);
  const closed = knowRows(kb, { expanded: new Set(), autoDepth: 0 });
  assert.deepEqual(closed.map((row) => row.node.id), ["ROOT"]);
  const open = knowRows(kb, { expanded: new Set(["ROOT"]), autoDepth: 0 });
  assert.deepEqual(open.map((row) => row.node.id), ["ROOT", "D2", "D1"]);
  const deep = knowRows(kb, { expanded: new Set(["ROOT", "D1"]), autoDepth: 0 });
  assert.deepEqual(deep.map((row) => row.node.id), ["ROOT", "D2", "D1", "A1", "A2"]);
  const onlyAtoms = knowRows(kb, { expanded: new Set(["ROOT", "D1"]), type: "A", autoDepth: 0 });
  assert.deepEqual(onlyAtoms.map((row) => row.node.id), ["A3", "A1", "A2"]);
  const searched = knowRows(kb, { matches: ["A3"] });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].depth, 2);
});

test("ветка: Markdown, JSON и усечение", () => {
  const kb = buildKnow(RAW);
  const md = knowMarkdown(kb, "D1");
  assert.match(md, /^# Домен один/);
  assert.match(md, /- Атом закалки _\(A\)_/);
  const json = knowJson(kb, "ROOT");
  assert.equal(json.schema, "u3ve.knowledge.branch/1.0");
  assert.equal(json.root.children.length, 2);
  assert.equal(json.truncated, false);
  const limited = knowBranch(kb, "ROOT", { limit: 2 });
  assert.equal(limited.nodes.length, 2);
  assert.equal(limited.truncated, true);
});

test("квиз: выбор и открытый ответ", () => {
  const kb = buildKnow(RAW);
  assert.equal(quizAnswerIsRight(kb.quiz[0], "2"), true);
  assert.equal(quizAnswerIsRight(kb.quiz[0], "1"), false);
  assert.equal(quizAnswerIsRight(kb.quiz[1], "Потому что риск!"), true);
  assert.equal(quizAnswerIsRight(kb.quiz[1], "нет"), false);
  const progress = quizProgress(kb, { Q1: true });
  assert.deepEqual(progress, { total: 2, answered: 1, percent: 50 });
});

test("sanitizeHtml: убирает скрипты, обработчики и javascript:", () => {
  const dirty = '<p onclick="x()">ok<script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:alert(3)">j</a><a href="https://e.org">e</a></p>';
  const clean = sanitizeHtml(dirty);
  assert.ok(!/script/i.test(clean));
  assert.ok(!/onerror|onclick/i.test(clean));
  assert.ok(!/javascript:/i.test(clean));
  assert.ok(clean.includes('href="https://e.org"'));
  assert.ok(clean.startsWith("<p>"));
  assert.equal(sanitizeHtml(""), "");
});

test("реальные данные: контракт u3ve.knowledge/1.0 на 35 782 узла", () => {
  const path = new URL("../data/knowledge.json", import.meta.url);
  if (!existsSync(path)) return;
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const kb = buildKnow(raw);
  assert.equal(kb.nodes.length, 35782);
  assert.equal(kb.quiz.length, 2330);
  assert.equal(kb.links.length, 8352);
  assert.equal(kb.lex.length, 1500);
  assert.ok(kb.root);
  const stats = knowStats(kb);
  assert.equal(stats.nodes, 35782);
  assert.equal(stats.semantic, 8352 - 5200);
  const hits = knowSearch(kb, "закалк", 20);
  assert.ok(hits.length > 0);
  const md = knowMarkdown(kb, kb.root.id, { limit: 200 });
  assert.ok(md.length > 100);
});

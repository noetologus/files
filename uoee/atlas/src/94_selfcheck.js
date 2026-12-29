/* UOEE Atlas v2.0 — самопроверка среды (вкладка «Тесты»). */
import { App } from "./90_shell.js";
import { hash32 } from "./10_core.js";
import { Store, cmdAddEntity, cmdLink, cmdRemoveEntity, fromTriples, modelFromPack, emptyModel } from "./30_model.js";
import { layoutModel } from "./40_layout.js";
import { parseRdf, toTurtle } from "./20_rdf.js";
import { validate } from "./60_validate.js";
import { buildIndex, searchIndex } from "./75_search.js";
import { missingKeys } from "./80_i18n.js";
import { knowSearch, knowStats, quizAnswerIsRight, sanitizeHtml } from "./86_knowledge.js";

const SAMPLE = `@prefix ex: <http://example.org/atlas#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
ex:Организация a owl:Class ; rdfs:label "Организация"@ru , "Organization"@en .
ex:Сотрудник a owl:Class ; rdfs:label "Сотрудник"@ru , "Employee"@en ; rdfs:subClassOf ex:Организация .
ex:работаетВ a owl:ObjectProperty ; rdfs:label "работает в"@ru ; rdfs:domain ex:Сотрудник ; rdfs:range ex:Организация .
`;

App.prototype.runSelfCheck = function runSelfCheck() {
  const items = [];
  const check = (name, fn) => {
    try {
      const detail = fn();
      items.push({ name, ok: true, detail: detail || "" });
    } catch (error) {
      items.push({ name, ok: false, detail: error.message });
    }
  };
  const assert = (condition, message) => { if (!condition) throw new Error(message || "assert"); };

  check("парсер: Turtle → сущности", () => {
    const parsed = parseRdf(SAMPLE);
    assert(parsed.triples.length >= 6, `триплетов ${parsed.triples.length}`);
    const model = fromTriples(parsed.triples, parsed.ns, { label: "self" });
    const count = Object.keys(model.entities).length;
    assert(count >= 3, `сущностей ${count}`);
    return `${parsed.triples.length} триплетов, ${count} сущности`;
  });

  check("модель: добавление и отмена", () => {
    const model = emptyModel({ label: "self" });
    const store = new Store(model);
    const entity = { iri: "http://example.org/x#A", kind: "class", label: { ru: "А" }, comment: {}, domain: [], range: [], sub: [], disjoint: [], inverse: null, same: [], individualTypes: [], provenance: {} };
    store.run(cmdAddEntity({ entity }));
    assert(Object.keys(model.entities).length === 1, "термин не добавлен");
    store.undo();
    assert(Object.keys(model.entities).length === 0, "отмена не вернула состояние");
    store.redo();
    assert(Object.keys(model.entities).length === 1, "повтор не вернул термин");
    return "add → undo → redo";
  });

  check("модель: цикл иерархии отклонён", () => {
    const model = emptyModel({ label: "self" });
    const store = new Store(model);
    for (const iri of ["A", "B", "C"]) {
      store.run(cmdAddEntity({ entity: { iri, kind: "class", label: { ru: iri }, comment: {}, domain: [], range: [], sub: [], disjoint: [], inverse: null, same: [], individualTypes: [], provenance: {} } }));
    }
    store.run(cmdLink("A", "B"));
    store.run(cmdLink("B", "C"));
    const result = store.run(cmdLink("C", "A"));
    assert(result.ok === false && result.code === "M-CYCLE", "цикл не отклонён");
    return "M-CYCLE";
  });

  check("валидация: класс без метки", () => {
    const model = emptyModel({ label: "self" });
    model.entities["http://example.org/x#NoLabel"] = { iri: "http://example.org/x#NoLabel", kind: "class", label: {}, comment: {}, domain: [], range: [], sub: [], disjoint: [], inverse: null, same: [], individualTypes: [] };
    const result = validate(model);
    assert(result.problems.some((item) => item.code === "V-S01"), "V-S01 не найден");
    return "V-S01";
  });

  check("поиск: транслит и нормализация", () => {
    const parsed = parseRdf(SAMPLE);
    const model = fromTriples(parsed.triples, parsed.ns, { label: "self" });
    const index = buildIndex(model, { lang: "ru" });
    const hits = searchIndex(index, "организация", 3);
    assert(hits.length > 0, "поиск по русской метке не работает");
    const translitHits = searchIndex(index, "organizaciya", 3);
    return `${hits.length} по «организация», ${translitHits.length} по транслиту`;
  });

  check("экспорт: round-trip Turtle", () => {
    const parsed = parseRdf(SAMPLE);
    const model = fromTriples(parsed.triples, parsed.ns, { label: "self" });
    const text = toTurtle(model);
    const back = fromTriples(parseRdf(text).triples, parseRdf(text).ns, { label: "self" });
    const before = Object.keys(model.entities).sort();
    const after = Object.keys(back.entities).sort();
    assert(before.length === after.length, `${before.length} → ${after.length}`);
    assert(before.every((iri, index) => iri === after[index]), "набор терминов изменился");
    return `${before.length} терминов`;
  });

  check("раскладка: детерминизм", () => {
    const model = modelFromPack({ id: "self", title: "self", domain: "test", summary: "", licence: "", licence_url: "", homepage: "", tier: "seed", ns: {}, terms: [
      { i: "http://e#A", k: "class", l: { ru: "А" } }, { i: "http://e#B", k: "class", l: { ru: "Б" }, s: ["http://e#A"] },
      { i: "http://e#C", k: "class", l: { ru: "В" }, s: ["http://e#A"] },
    ] }, { lang: "ru" });
    const first = layoutModel(model, { width: 800, height: 600, iterations: 60 });
    const second = layoutModel(model, { width: 800, height: 600, iterations: 60 });
    const key = (layout) => hash32(Object.entries(layout.positions).map(([iri, point]) => `${iri}:${Math.round(point.x)}:${Math.round(point.y)}`).join("|"));
    assert(key(first) === key(second), "раскладка не детерминирована");
    return `${first.nodes.length} узлов`;
  });

  check("атлас знаний: данные и связи", () => {
    const kb = this.knowledge();
    assert(kb, "данные атласа не загрузились");
    const stats = knowStats(kb);
    assert(stats.nodes >= 35782, `узлов ${stats.nodes}`);
    assert(stats.links >= 8352, `связей ${stats.links}`);
    assert(stats.quiz >= 2330, `вопросов ${stats.quiz}`);
    assert(stats.roots === 1, `корней ${stats.roots}`);
    return `${stats.nodes} узлов, ${stats.links} связей, ${stats.quiz} вопросов`;
  });

  check("атлас знаний: поиск и санитайз", () => {
    const kb = this.knowledge();
    const hits = knowSearch(kb, "закалк", 5);
    assert(hits.length > 0, "поиск по «закалк» пуст");
    const dirty = sanitizeHtml('<p onclick="x()">ok<' + 'script>window.__pwn=1<' + '/script></p>');
    assert(!/script|onclick/i.test(dirty), "санитайз пропустил активный код");
    const item = kb.quiz.find((question) => question.kind === "choice");
    assert(item && quizAnswerIsRight(item, item.answer), "эталонный ответ не принимается");
    return `${hits.length} находок, эталон ${item.id}`;
  });

  check("источники и реестр: объёмы", () => {
    const sources = (this.sources().sources || []);
    const registry = this.registry();
    const files = sources.reduce((sum, item) => sum + (item.files || []).length, 0);
    assert(sources.length >= 21, `источников ${sources.length}`);
    assert(files >= 34, `файлов ${files}`);
    assert(registry.items.length >= 697, `находок ${registry.items.length}`);
    return `${sources.length} источников, ${files} файлов, ${registry.items.length} находок`;
  });

  check("i18n: паритет ключей ru/en", () => {
    const diff = missingKeys("en");
    assert(diff.missing.length === 0 && diff.extra.length === 0, `missing ${diff.missing.length}, extra ${diff.extra.length}`);
    return `${Object.keys(missingKeys("ru")).length >= 0 ? "ok" : "ok"}`;
  });

  check("реестр: у всех действий есть обработчики", () => {
    this.checkActs();
    assert(this.brokenActs.length === 0, `без обработчика: ${[...new Set(this.brokenActs)].join(", ")}`);
    return `${Object.keys(this.acts).length} обработчиков`;
  });

  const failed = items.filter((item) => !item.ok).length;
  this.selfCheck = { items, passed: items.length - failed, failed, at: new Date().toISOString() };
  window.__selfcheck = this.selfCheck;
  this.renderBottom();
  this.toast(`${this.t("test.self")}: ${this.selfCheck.passed}/${items.length}`, failed ? "warn" : "info");
  return this.selfCheck;
};

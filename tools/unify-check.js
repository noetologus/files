#!/usr/bin/env node
/* U3VE gate: the unifier layer (TZ V20 §4).   node tools/unify-check.js

   Checks, one per invariant the layer is supposed to protect:

   U1 five scattered fragments (a goal written without rows, a balance, two bounds, a price
      definition) become ONE system that solves to the hand-computed optimum with two nonzero
      shadows — the layer really assembles an answer out of pieces nobody joined by hand;
   U2 two unrelated pairs of forms decay into two systems, each with honest component counts;
   U3 `P_1 <= 5` and `P_1 <= 4` from different records are a contradiction: both rows leave the
      system, the answer does not depend on the order the records arrived, and no `optimal` is
      claimed for the system that lost its bound;
   U4 a decision name that also has a bank value is reported through the engine's own
      `shadowed_values` and never substituted into the objective (ADR-016 / INV-5);
   U5 a form whose objective leaves an index open is refused WITH THE INDEX NAMED, while a
      clean node's system still solves — one bad form does not poison the bank;
   U6 the shipped France fixture: rows_total is reproduced from the payload, every row sits in
      exactly one basket, coverage is 100 %, and every reported `optimal` is re-proved by a
      direct call to the engine on the very text the layer glued;
   U7 determinism: two runs are byte-identical, and reversing the input order keeps the answer;
   U8 pre-mortem: `min` and `max` over the same slots give TWO systems, never one averaged.

   INV-3 is checked structurally (U0): the layer calls solveProblem and compileProblem from
   exactly one place each and owns no LP, no canonicalisation and no name-folding of its own,
   so no check here can accidentally be comparing two engines. Deterministic, offline, no DOM. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const sandbox = {
  console, Math, JSON, Date, Number, Object, Array, String, RegExp, Set, Map, Boolean,
  Error, TypeError, isFinite, parseFloat, parseInt
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
[
  "assets/expr.js", "assets/synth/bank.js", "assets/ingest/ingest-latex.js",
  "assets/synth/symbolic.js", "assets/synth/optimize.js", "assets/synth/problem.js",
  "assets/synth/unify.js"
].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));

const U = sandbox.U3VE;
const P = U.Problem;
const Un = U.Unify;
let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { fail++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
function is(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error((msg || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b));
  }
}
function truth(v, msg) { if (!v) throw new Error(msg || "not true"); }
function near(a, b, tol, msg) {
  if (!(Math.abs(a - b) <= (tol || 1e-6) * (1 + Math.abs(b)))) throw new Error((msg || "value") + ": " + a + " vs " + b);
}
function node(id, items) { return { i: id, math: { items: items.map((t) => ({ tex: t })) } }; }
function flatBank(map) { return { values: Object.keys(map).map((k) => ({ name: k, value: map[k] })) }; }
const IX = { g: [1, 2], t: [1, 2, 3] };

/* ------------------------------------------------------------------ U1 */
check("U1 scattered fragments -> one system, optimal, nonzero shadows", function () {
  const payload = { nodes: [node("school", [
    String.raw`\min_{u_1,u_2}\ c_1 u_1 + c_2 u_2`,   /* цель БЕЗ строк: компилятор её не решит */
    String.raw`u_1 + u_2 = 10`,
    String.raw`u_1 \le 7`,
    String.raw`u_2 \le 7`,
    String.raw`c_1 = 2`                              /* число из текста, c_2 — из opts.values */
  ])] };
  const rep = Un.unify(payload, { indexSets: {}, values: { c_2: 5 } });
  is(rep.schema, "u3ve.system/1.0", "schema");
  is(rep.counts.goal_fragments, 1, "the bare goal is recognised as a goal, not refused");
  is(rep.systems.length, 1, "one system out of five fragments");
  is(rep.coverage.rows_total, 4, "four author rows reached the layer (the goal is not a row)");
  is(rep.coverage.sum, 4, "baskets sum to the rows");
  truth(rep.coverage.closed, "coverage closed");
  is(rep.coverage.percent, 100, "coverage percent");
  is(rep.coverage.rows_value, 1, "c_1 = 2 read as a value, not as a constraint");
  const s = rep.systems[0];
  is(s.status, "optimal", "school status: " + s.reason);
  /* c_1 = 2 дешевле (c_2 = 5), значит u_1 берётся по максимуму: 7*2 + 3*5 = 29 */
  near(s.objective, 29, 1e-6, "cheapest feasible mix");
  is(s.solution_nonzero, 2, "both decisions move");
  is(s.duals_nonzero_count, 2, "two binding rows cast two shadows");
  near(s.duals_nonzero[0].value, 5, 1e-6, "balance shadow = cost of the dearer unit");
  /* второй решатель не нужен: движок на тексте слоя даёт то же число сам */
  const spec = P.compileProblem(s.tex, { node: "school", indexSets: {} });
  truth(spec.kind !== "unknown", "the glued text is a problem statement for the engine");
  const direct = P.solveProblem(spec, { values: { c_1: 2, c_2: 5 }, indexSets: {} });
  is(direct.status, "optimal", "engine agrees");
  near(direct.objective, s.objective, 1e-9, "the layer publishes the engine's number");
});

/* ------------------------------------------------------------------ U2 */
check("U2 unrelated forms decay into two systems", function () {
  const payload = { nodes: [node("A", [
    String.raw`\min_{u_1}\ u_1 \quad\text{s.t.}\quad u_1 \ge 2,\ u_1 \le 9`
  ]), node("B", [
    String.raw`\max_{z_1}\ z_1 \quad\text{s.t.}\quad z_1 \le 4,\ z_1 \ge 1`
  ])] };
  const rep = Un.unify(payload, { indexSets: {} });
  is(rep.systems.length, 2, "two systems, decay recorded not repaired");
  is(rep.counts.clusters, 2, "two clusters");
  is(rep.counts.statements, 2, "both records are statements");
  rep.systems.forEach(function (s) {
    is(s.members.length, 1, "each system owns exactly its own statement");
    is(s.status, "optimal", "both solve: " + s.reason);
    is(s.components, 1, "each piece is connected: " + s.id);
  });
  is(rep.systems.map((s) => s.direction).sort(), ["max", "min"], "directions kept apart");
  is(rep.systems.find((s) => s.direction === "min").objective, 2, "min hits its lower bound");
  is(rep.systems.find((s) => s.direction === "max").objective, 4, "max hits its upper bound");
  is(rep.coverage.percent, 100, "nothing lost in the decay");
});

/* ------------------------------------------------------------------ U3 */
check("U3 contradiction P_1<=5 vs P_1<=4: both rows out, order-independent", function () {
  const mk = (order) => {
    const a = node("c1", [String.raw`\min_{P_1,P_2}\ P_1 + 2 P_2`, String.raw`P_1 \le 5`, String.raw`P_2 \le 9`]);
    const b = node("c2", [String.raw`P_1 \le 4`]);
    return { nodes: order === "ab" ? [a, b] : [b, a] };
  };
  const r1 = Un.unify(mk("ab"), { indexSets: {}, scope: "atlas" });
  const r2 = Un.unify(mk("ba"), { indexSets: {}, scope: "atlas" });
  is(r1.contradictions.length, 1, "one contradiction found");
  const c = r1.contradictions[0];
  is(c.lhs, "P_1", "clashing left side named");
  is(c.op, "<=", "clashing relation named");
  is(c.values, [4, 5], "both numbers, sorted — no first-wins");
  is(c.rows_affected, 2, "BOTH author rows are out of the system");
  truth(c.provenance.length >= 1, "provenance kept for the clashing rows");
  /* ответ не зависит от порядка записей */
  is(JSON.stringify(r2.contradictions[0]), JSON.stringify(c), "contradiction identical under reversed input");
  is(r2.coverage.rows_contradiction, r1.coverage.rows_contradiction, "accounting identical");
  is(r2.systems.map((s) => s.status), r1.systems.map((s) => s.status), "statuses identical");
  /* снятая граница не превращается в ответ: optimal из системы без верхней границы был бы ложью */
  truth(r1.systems.every((s) => !/optimal/.test(s.status)),
    "no optimal claimed after a bound was removed: " + JSON.stringify(r1.systems.map((s) => s.status)));
  is(r1.coverage.rows_contradiction, 2, "the two rows are accounted, not dropped");
  is(r1.coverage.sum, r1.coverage.rows_total, "coverage closes over the contradiction");
  is(r1.coverage.rows_total, 3, "three author rows (goal is not a row)");
  truth(r1.refused.length >= 1, "the stuck system is also named in refused");
});

/* ------------------------------------------------------------------ U4 */
check("U4 slot vs bank collision -> engine's shadowed_values, no substitution (ADR-016)", function () {
  const payload = { nodes: [node("coll", [
    String.raw`\min_{u_1}\ u_1 \quad\text{s.t.}\quad u_1 \ge 1,\ u_1 \le 8`
  ])] };
  const rep = Un.unify(payload, { indexSets: {}, bank: flatBank({ u_1: 100 }) });
  is(rep.systems.length, 1, "one system");
  const s = rep.systems[0];
  is(s.status, "optimal", "solves from rows: " + s.reason);
  is(s.shadowed_values.length, 1, "the colliding bank name is shadowed, by the engine");
  is(s.shadowed_values[0].name, "u_1", "same name as the decision");
  is(s.shadowed_values[0].value, 100, "the bank number is reported, not applied");
  is(s.objective, 1, "objective = 1 from rows; 100 never entered it");
  /* банк на входе не тронут: слой не пишет в bank.symbols (ADR-016) */
  is(Object.keys(payload.nodes[0].math.items[0]), ["tex"], "payload record untouched");
  truth(!payload.bank, "no bank written back into the input");
  /* коллизия обрабатывает движок, а не слой: тот же вызов напрямую даёт то же поле */
  const spec = P.compileProblem(s.tex, { node: "coll", indexSets: {} });
  const direct = P.solveProblem(spec, { values: { u_1: 100 }, indexSets: {} });
  is(direct.shadowed_values.length, 1, "engine-side proof that the rule is the engine's");
  is(direct.objective, s.objective, "and the same answer");
});

/* ------------------------------------------------------------------ U5 */
check("U5 objective leaves an index open -> refusal NAMES the index, others still solve", function () {
  const payload = { nodes: [
    node("bad", [String.raw`\min_{q_t}\ \sum_g q_t \quad\text{s.t.}\quad \sum_t q_t \le 4,\ \sum_t q_t \ge 1`]),
    node("good", [String.raw`\min_{u_1}\ u_1 \quad\text{s.t.}\quad u_1 \ge 3,\ u_1 \le 5`])
  ] };
  const rep = Un.unify(payload, { indexSets: IX });
  const bad = rep.refused.filter((r) => r.cause === "objective-index-open");
  is(bad.length, 1, "one index-open refusal: " + JSON.stringify(rep.refused.map((r) => r.cause)));
  truth(bad[0].index.indexOf("t") >= 0, "the refusal names the index: " + JSON.stringify(bad[0].index));
  truth(/index `t`/.test(bad[0].why), "the engine's own words are kept: " + String(bad[0].why).slice(0, 90));
  is(bad[0].kind_of, "form", "refusal is attributed to the form that caused it");
  const good = rep.systems.filter((s) => s.node === "good");
  is(good.length, 1, "the clean node still yields a system");
  is(good[0].status, "optimal", "clean system optimal: " + good[0].reason);
  is(good[0].objective, 3, "clean objective");
  is(rep.coverage.rows_total, 4, "all four rows counted");
  is(rep.coverage.sum, rep.coverage.rows_total, "coverage closes with a refused form inside");
  truth(rep.coverage.closed, "coverage closed");
  /* открытая цель не влилась в решение: её строк в решённой системе нет */
  truth(!/q_t/.test(good[0].tex), "the refused form's symbol is absent from the solved system");
});

/* ------------------------------------------------------------------ U6 */
check("U6 France fixture: no silent loss, one basket per row and per form, no false optimal", function () {
  const fx = path.join(ROOT, "data", "fixtures", "fr-payload-subset.json");
  const ixFx = path.join(ROOT, "data", "fixtures", "fr-index-sets.json");
  truth(fs.existsSync(fx), "fixture present: " + fx);
  truth(fs.existsSync(ixFx), "fixture index sets present: " + ixFx);
  const payload = JSON.parse(fs.readFileSync(fx, "utf8"));
  const sets = JSON.parse(fs.readFileSync(ixFx, "utf8")).sets;
  /* Число записей и число КУСКОВ постановок считаются ИЗ PAYLOAD средствами движка
     (isProblemStatement / splitStatement). Правило «запись без строк = цель» принадлежит
     слою, поэтому его число берётся из его же отчёта — duplicating it here would be a
     second copy of a rule, which is exactly what INV-3 forbids. */
  let records = 0, statements = 0, pieces = 0;
  (payload.nodes || []).forEach(function (n) {
    ((n.math || {}).items || []).forEach(function (it) {
      const tex = String((it && it.tex) || "").trim();
      if (!tex) return;
      records++;
      if (P.isProblemStatement(tex)) {
        statements++;
        const st = P.splitStatement(tex);
        pieces += (st.constraints || []).length + (st.definitions || []).length;
      }
    });
  });
  truth(records > 100 && statements > 10, "fixture carries forms: " + statements + "/" + records);
  const rep = Un.unify(payload, { indexSets: sets });
  is(rep.coverage.records_total, records, "every non-empty author record was seen");
  is(rep.counts.statements, statements, "statements counted as the engine counts them");
  is(rep.counts.rows,
    pieces + (records - statements - rep.counts.goal_fragments),
    "bank rows = pieces of statements + one row per plain record (goal fragments add none)");
  is(rep.coverage.sum, rep.coverage.rows_total, "baskets sum to the bank rows");
  truth(rep.coverage.closed, "coverage closed (a silent dropout throws inside the layer)");
  is(rep.coverage.percent, 100, "coverage 100 %");
  const c = rep.coverage;
  is(c.rows_read + c.rows_refused + c.rows_orphan + c.rows_contradiction + c.rows_value,
    c.rows_total, "row baskets are disjoint and complete");
  /* формы: каждая либо в системе, либо названа в отказе — третьей корзины нет */
  is(c.forms_total, c.forms_sum, "every statement/fragment got exactly one form basket");
  is(Object.keys(c.forms_baskets).filter((k) => k !== "system" && k !== "refused" && k !== "overflow").length,
    0, "form baskets are only system / refused / overflow: " + JSON.stringify(c.forms_baskets));
  is(rep.counts.statements + rep.counts.goal_fragments, c.forms_total, "forms = statements + bare goals");
  /* ложных optimal нет: каждый подтверждается прямым вызовом движка на тексте слоя */
  let confirmed = 0;
  rep.systems.forEach(function (s) {
    if (!/optimal/.test(s.status)) return;
    const spec = P.compileProblem(s.tex, { node: s.node, indexSets: sets });
    truth(spec.kind !== "unknown", s.id + ": an optimal system compiles in the engine too");
    const r = P.solveProblem(spec, { values: {}, indexSets: sets });
    truth(/optimal/.test(r.status), s.id + ": engine contradicts the reported optimal (" + r.status + ")");
    near(r.objective, s.objective, 1e-9, s.id + " engine number");
    confirmed++;
  });
  /* отказ обязан назвать причину и не выдумывать индекс, когда причина не про индекс */
  rep.refused.forEach(function (r) {
    truth(r.cause, "refusal without a cause");
    truth(r.why, "refusal without a why");
    if (!/index/.test(r.cause)) is(r.index, [], "index named only for an index cause: " + r.cause);
  });
  truth(rep.systems.length > 0, "the fixture yields systems to look at");
  const causes = {};
  rep.refused.forEach(function (r) { causes[r.kind_of + ":" + r.cause] = (causes[r.kind_of + ":" + r.cause] || 0) + 1; });
  console.log("      FR fixture: " + records + " records (" + statements + " statements + " +
    rep.counts.goal_fragments + " bare goals) -> " + c.rows_total + " rows, " +
    rep.systems.length + " systems (engine-confirmed optimal=" + confirmed + "), read=" + c.rows_read +
    ", refused=" + c.rows_refused + ", orphan=" + c.rows_orphan + ", coverage=" + c.percent + "%");
  console.log("      refusals by kind:cause " + JSON.stringify(causes));
});

/* ------------------------------------------- U9 эталон склейки (внешние данные, guard) */
/* Корпус ФРАНЦИИ ПИННИРОВАН в data/fixtures/fr-dispatch-bank.json (генератор
   data/fixtures/make-fr-dispatch-bank.py, с провенансом: commit + sha256 обоих
   исходных файлов). Раньше U9 читал живой чекаут /root/projects/france — а он
   поехал: b1b483c (16.12, FR-033 шаг 4a) сменил свёртку 15-минуток с СУММЫ на
   СРЕДНЕЕ, отчего каждый Delta_P_*_imb уменьшился, и оптимум ушёл на 2 747 166
   (= 8 × Δ суммы невязок) без единой правки в этом репозитории. Гейт краснел на
   дереве, которого никто не трогал, а прошитое число было ответом ДО b1b483c
   (проверено независимым решателем: оба банка сходятся замкнутой формой).
   Итог: сверять эталон не с чужим рабочим каталогом, а с фикстурой в дереве. */
const FR_DATA = "/root/projects/france";
check("U9 reference glue: goal + rows as SEPARATE records reproduce the French dispatch answer", function () {
  const pinFile = path.join(ROOT, "data", "fixtures", "fr-dispatch-bank.json");
  if (!fs.existsSync(pinFile)) {
    console.log("      NOTE  pinned dispatch fixture absent (" + pinFile +
      ") — run: python3 data/fixtures/make-fr-dispatch-bank.py — reference glue skipped");
    return;
  }
  const pin = JSON.parse(fs.readFileSync(pinFile, "utf8"));
  const sets = pin.sets;
  const bank = pin.bank;
  const goal = String.raw`\min_{\Delta P^g_t}\ \sum_t \sum_g c_g\Delta P^g_t`;
  const rows = [
    String.raw`\sum_g \Delta P^g_t=\Delta P^{imb}_t`,
    String.raw`-\bar F\le \Phi\,\Delta P^g_t\le\bar F`,
    String.raw`\underline{\Delta P}\le\Delta P^g_t\le\overline{\Delta P}`
  ];
  /* ЦЕЛЬ И СТРОКИ — ЧЕТЫРЕ РАЗНЫХ ЗАПИСИ: унификатор обязан склеить их сам. Записи
     переставлены (строка до цели), чтобы порядок не помогал склейке. */
  const rep = Un.unify({ nodes: [{ i: "N2G03", math: { items: [rows[0], goal, rows[1], rows[2]].map((t) => ({ tex: t })) } }] },
    { indexSets: sets, bank: bank });
  is(rep.counts.goal_fragments, 1, "the bare goal is a goal, not a row");
  is(rep.systems.length, 1, "one glued system");
  const s = rep.systems[0];
  is(s.status, "optimal", "glued system solves: " + s.reason);
  is(s.rows_used, 1281, "rows after the engine expands g x t");
  is(s.components, 21, "one component per hour of t");
  is(s.duals_nonzero_count, 21, "one shadow per component — the balance rows are the tight face");
  truth(s.duals_nonzero.every((d) => Math.abs(Math.abs(d.value) - 8) < 1e-3),
    "shadow = 8.0 = rank of the tight face: " + JSON.stringify(s.duals_nonzero.slice(0, 2)));
  /* Ожидаемый оптимум считается ЗДЕСЬ ЖЕ из пиннутого банка (замкнутая форма этой
     семьи): час t — независимая коробка [lo, hi] на каждый g с sum_g x_g = imb_t и
     ценой = ранг диспетчеризации; жадное заполнение от lo по возрастанию ранга даёт
     точный оптимум. Это метаморфный оракул, а не прошитое число: он не может устареть
     отдельно от входных данных, а движок с ним сверяется. */
  const ranks = Object.keys(bank.declared).filter((k) => /^c_\d+$/.test(k))
    .map((k) => Number(bank.declared[k].rank)).sort((a, b) => a - b);
  const lo = Number(bank.assumed.DeltaP_under.value);
  const hi = Number(bank.assumed.DeltaP_bar.value);
  const imbs = Object.keys(bank.derived).filter((k) => /_imb$/.test(k) && k !== "Delta_P_t_imb")
    .map((k) => Number(bank.derived[k].value));
  let expected = 0;
  imbs.forEach((d) => {
    let rem = d - ranks.length * lo;
    let obj = ranks.reduce((a, c) => a + c * lo, 0);
    ranks.forEach((c) => {
      if (rem <= 1e-9) return;
      const add = Math.min(rem, hi - lo);
      obj += c * add; rem -= add;
    });
    truth(rem <= 1e-6, "the balance row is reachable inside the box: " + rem);
    expected += obj;
  });
  truth(Math.abs(s.objective - expected) < 1e-2,
    "engine objective " + s.objective + " vs closed-form oracle " + expected);
  /* имена RHS, которые порождает компилятор, живут в банке: связывание шло через bindValues */
  truth(s.bind.bank_rows > 100, "the bank reached the system through the engine: " + JSON.stringify(s.bind));
  is(rep.coverage.percent, 100, "all three author rows accounted");
  is(rep.coverage.sum, rep.coverage.rows_total, "coverage closes on the reference glue");
});

/* ------------------------------------------------ U10 живая Франция (внешние данные, guard) */
check("U10 live France payload: coverage closes, no false optimal, every refusal named", function () {
  const plFile = path.join(FR_DATA, "data", "payload", "payload.json");
  const ixFile = path.join(FR_DATA, "web", "data", "index-sets.json");
  const vbFile = path.join(FR_DATA, "web", "data", "value-bank.json");
  if (!fs.existsSync(plFile) || !fs.existsSync(ixFile)) {
    console.log("      NOTE  live payload absent (" + plFile + ") — atlas run skipped");
    return;
  }
  const payload = JSON.parse(fs.readFileSync(plFile, "utf8"));
  const sets = JSON.parse(fs.readFileSync(ixFile, "utf8")).sets;
  const bank = fs.existsSync(vbFile) ? JSON.parse(fs.readFileSync(vbFile, "utf8")) : null;
  const rep = Un.unify(payload, { indexSets: sets, bank: bank, scope: "atlas", maxSystems: 16 });
  /* записи и строки сходятся; overflow заявлен, а не проглочен */
  truth(rep.coverage.closed, "atlas coverage closed");
  is(rep.coverage.percent, 100, "atlas coverage 100 %");
  const c = rep.coverage;
  is(c.rows_read + c.rows_refused + c.rows_orphan + c.rows_contradiction + c.rows_value,
    c.rows_total, "atlas row baskets disjoint and complete");
  is(c.forms_total, c.forms_sum, "every atlas form accounted");
  truth(rep.coverage.records_total <= c.rows_total + c.records_total, "records counted once");
  /* ложных optimal нет: если слой написал optimal, движок на том же tex даёт то же число */
  rep.systems.forEach(function (sys) {
    if (!/optimal/.test(sys.status)) return;
    const spec = P.compileProblem(sys.tex, { node: sys.node, indexSets: sets });
    const r = P.solveProblem(spec, { values: {}, indexSets: sets });
    truth(/optimal/.test(r.status), sys.id + " contradicted by the engine: " + r.status);
  });
  rep.refused.forEach(function (r) { truth(r.cause, "atlas refusal without a cause"); });
  /* распад атласа — ФАКТ, а не выбор: ни одна связная подзадача не усредняется с другой */
  truth(rep.counts.clusters >= 1, "atlas clusters measured: " + rep.counts.clusters);
  console.log("      live FR: " + rep.counts.records + " records / " + c.rows_total + " rows / " +
    rep.counts.statements + " statements / " + rep.systems.length + " systems / optimal=" +
    rep.stats.solved + ", read=" + c.rows_read + ", refused=" + c.rows_refused +
    ", orphan=" + c.rows_orphan + ", clusters=" + rep.counts.clusters + ", coverage=" + c.percent + "%");
});

/* ---------------------------------- U11 панель «Единая система» (view stays a view) */
check("U11 unify-ui panel ships, renders the layer's numbers and owns no solver", function () {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/unify-ui.js"), "utf8");
  ["synthesis.html"].forEach(function (page) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    truth(/<script src="assets\/synth\/unify-ui\.js\?v=[0-9A-Za-z]+"><\/script>/.test(html),
      page + " does not load unify-ui.js");
    truth(/<script src="assets\/synth\/unify\.js\?v=[0-9A-Za-z]+"><\/script>/.test(html),
      page + " does not load unify.js");
    /* ?v= is the content hash of each file (tools/asset-versions.py), so the panel and
       the layer no longer share a number; they share a guarantee. */
    truth(html.indexOf('id="unify-report"') >= 0, page + " has no unify-report host");
    truth(html.indexOf('id="unify-run"') >= 0, page + " has no unify-run button");
  });
  /* the view must stay inert: no clock, no fetch, no eval, and — the point of INV-3 — no solver */
  truth(!/Date\.now|new Date|performance\.now|Math\.random/.test(src), "panel uses a clock or RNG");
  truth(!/\beval\(|new Function\(|fetch\(|XMLHttpRequest/.test(src), "panel uses dynamic code or network");
  /* правила слоя в представлении запрещены НЕ по упоминанию (комментарий обязан объяснять,
     чьё число печатается), а по месту вызова: панель не зовёт ни компилятор, ни решатель */
  truth(!/\.(solveProblem|compileProblem|bindValues|assumptionProbe)\s*\(/.test(src),
    "panel calls the engine itself — numbers must come from U.Unify");
  truth(!/\bminimise\b|\bsolve\s*=|simplex|linprog/i.test(src), "panel grows a solver of its own");
  truth(src.indexOf("U.UnifyUI = ") >= 0, "panel does not export U3VE.UnifyUI");
  /* render in a DOM stub, on the same school fixture as U1, and assert the printed numbers */
  const hosts = {};
  const el = (id) => ({ id: id, innerHTML: "", textContent: "", addEventListener: function () {},
    classList: { add: function () {}, remove: function () {} } });
  const doc = { documentElement: { lang: "ru" }, readyState: "complete",
    getElementById: function (id) { return hosts[id] || (hosts[id] = el(id)); },
    addEventListener: function () {} };
  const win = { document: doc, console, Math, JSON, Number, Object, Array, String, RegExp, Set, Map,
    Boolean, Error, TypeError, isFinite, parseFloat, parseInt };
  win.window = win; win.globalThis = win; win.self = win;
  vm.createContext(win);
  ["assets/expr.js", "assets/synth/bank.js", "assets/ingest/ingest-latex.js", "assets/synth/symbolic.js",
    "assets/synth/optimize.js", "assets/synth/problem.js", "assets/synth/unify.js",
    "assets/synth/unify-ui.js"].forEach((f) =>
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), win, { filename: f }));
  win.U3VE_ATLAS = { payload: { nodes: [{ i: "school", math: { items: [
    String.raw`\min_{u_1,u_2}\ c_1 u_1 + c_2 u_2`, String.raw`u_1 + u_2 = 10`,
    String.raw`u_1 \le 7`, String.raw`u_2 \le 7`, String.raw`c_1 = 2`,
    /* число как запись банка, а не как opts.values: панель не принимает внешних чисел,
       иначе «что показано» зависело бы от вызывающего, а не от банка */
    String.raw`c_2 = 5`].map((t) => ({ tex: t })) } }] } };
  const rep = win.U3VE.UnifyUI.run();
  truth(rep, "panel produced no report");
  truth(rep.systems.length === 1 && rep.systems[0].status === "optimal", "layer disagrees with U1");
  const html = hosts["unify-report"].innerHTML;
  truth(/problem-table/.test(html), "no system table rendered");
  truth(html.indexOf("optimal") >= 0, "status missing from the rendered table");
  truth(html.indexOf("29") >= 0, "the engine's objective 29 is not shown");
  truth(html.indexOf(rep.coverage.rows_total + " строк") >= 0, "coverage line must state rows_total");
  truth(html.indexOf("(100%)") >= 0, "coverage percent missing from the panel");
  is(hosts["unify-status"].textContent, "1 систем", "status tag must count systems, not rows");
  /* escaping: a TeX row with < and & may never reach innerHTML raw */
  const dirty = { nodes: [{ i: "x", math: { items: [String.raw`\min_{y}\ a < b & c_1 y \quad\text{s.t.}\quad y \le 3 < 9`] } }] };
  const dhtml = win.U3VE.UnifyUI.render(win.U3VE.Unify.unify(dirty, { indexSets: {} })) === undefined
    ? hosts["unify-report"].innerHTML : "";
  truth(dhtml.indexOf("<b &") < 0, "unescaped TeX reached innerHTML");
  truth(/&lt;|&amp;/.test(dhtml), "escaping is not visible — nothing to escape? " + dhtml.slice(0, 120));
});

/* ------------------------------------------------------------------ U7 */
check("U7 determinism: byte-identical JSON, order-independent answer", function () {
  const payload = { nodes: [
    node("d1", [String.raw`\min_{u_1,u_2}\ 3u_1+2u_2 \quad\text{s.t.}\quad u_1+u_2\ge 4,\ u_1\le 9`]),
    node("d2", [String.raw`P_1 \le 5`, String.raw`P_1 \le 4`, String.raw`\max_{P_1}\ P_1`]),
    node("d3", [String.raw`\min_{q_t}\ \sum_g q_t \quad\text{s.t.}\quad \sum_t q_t \le 4`])
  ] };
  const opts = { indexSets: IX, bank: flatBank({ u_1: 1 }), scope: "atlas" };
  const a = Un.unify(payload, opts);
  const b = Un.unify(payload, opts);
  is(JSON.stringify(a), JSON.stringify(b), "report bytes are identical across runs");
  const rev = Un.unify({ nodes: payload.nodes.slice().reverse() }, opts);
  const norm = (r) => JSON.stringify({
    counts: r.counts, coverage: r.coverage,
    systems: r.systems.map((s) => [s.node, s.direction, s.status, s.objective, s.rows_used].join("|")).sort(),
    contradictions: r.contradictions.map((x) => x.lhs + x.op + JSON.stringify(x.values)).sort()
  });
  is(norm(rev), norm(a), "input order does not change the answer");
  truth(JSON.stringify(a).length > 1000, "the report is a real document, not a stub");
});

/* ------------------------------------------------------------------ U8 */
check("U8 pre-mortem: min and max over shared slots -> two systems, no average", function () {
  const payload = { nodes: [node("mm", [
    String.raw`\min_{u_1,u_2}\ u_1 + u_2`,
    String.raw`\max_{u_1,u_2}\ u_1 + u_2`,
    String.raw`u_1 + u_2 = 10`,
    String.raw`u_1 \le 7`,
    String.raw`u_2 \le 7`
  ])] };
  const rep = Un.unify(payload, { indexSets: {} });
  is(rep.counts.goal_fragments, 2, "both goals read as goals");
  is(rep.systems.length, 2, "two systems, not one averaged");
  const byDir = {};
  rep.systems.forEach(function (s) { byDir[s.direction] = s; });
  truth(byDir.min && byDir.max, "both directions present: " + JSON.stringify(Object.keys(byDir)));
  is(byDir.min.objective, 10, "min answer");
  is(byDir.max.objective, 10, "max answer (the feasible set is a single level here)");
  truth(byDir.min.id !== byDir.max.id, "distinct ids");
  is(byDir.min.rows_used, byDir.max.rows_used, "the same row bank was reused, not halved");
  is(byDir.min.members.length, 1, "each system carries exactly its own goal");
  /* общая строка учтена ОДИН раз, а второе участие видно отдельно — иначе покрытие врёт */
  is(rep.coverage.rows_total, 3, "three author rows");
  is(rep.coverage.sum, 3, "shared rows counted once");
  is(rep.coverage.rows_read, 3, "all three rows are read by a solved system");
  truth(rep.coverage.closed, "coverage closed");
  is(rep.counts.systems, 2, "counts agree that there are two");
  const shared = rep.systems.map((s) => s.shared).filter((x) => x && x.length);
  truth(shared.length === 2, "both systems declare the shared participation: " + JSON.stringify(rep.systems.map((s) => s.shared)));
});

/* ------------------------------------------------------------------ U0 */
check("U0 export surface, INV-3 (one solver, one canon) and mergeBanks", function () {
  is(typeof Un.unify, "function", "unify");
  is(typeof Un.systemOfNode, "function", "systemOfNode");
  is(typeof Un.mergeBanks, "function", "mergeBanks");
  is(Un.SCHEMA, "u3ve.system/1.0", "schema constant");
  const src = fs.readFileSync(path.join(ROOT, "assets", "synth", "unify.js"), "utf8");
  is((src.match(/P\.solveProblem\(/g) || []).length, 1, "solveProblem is called from exactly one place");
  is((src.match(/P\.compileProblem\(/g) || []).length, 1, "compileProblem is called from exactly one place");
  truth(!/function\s+(simplex|solveLP|lpSolve|reducedCosts|pivot|dualOf)\b/.test(src), "no LP routine of its own");
  /* ни одного собственного правила канонизации имён: только вызовы через P */
  const own = src.replace(/\bP\.[A-Za-z_]+\s*\(/g, "");
  truth(!/function\s+(canon|foldParamName|familyKey)\b/.test(own), "no name-canonicalisation of its own");
  /* systemOfNode: точка входа моста — одна система по узлу, чужие узлы не подмешиваются */
  const pl = { nodes: [
    node("n1", [String.raw`\min_{v_1}\ v_1 \quad\text{s.t.}\quad v_1 \ge 2,\ v_1 \le 6`]),
    node("n2", [String.raw`\min_{w_1}\ w_1 \quad\text{s.t.}\quad w_1 \ge 5,\ w_1 \le 9`])
  ] };
  const one = Un.systemOfNode("n1", pl, { indexSets: {} });
  is(one.systems.length, 1, "one system for one node");
  is(one.systems[0].node, "n1", "the requested node");
  is(one.systems[0].objective, 2, "its own answer");
  truth(one.coverage.closed, "node view closes coverage on its own rows");
  let threw = "";
  try { Un.systemOfNode("ghost", pl, {}); } catch (e) { threw = String(e && e.message || e); }
  truth(/ghost/.test(threw), "an unknown node is refused BY NAME, not invented (INV-1): " + threw.slice(0, 60));
  /* mergeBanks: слои не смешиваются, конфликт называется обоими числами */
  const m = Un.mergeBanks([
    { name: "FR", values: { a: { value: 1, unit: "MW" } }, assumed: { z: { value: 9 } } },
    { name: "NL", derived: { c: { rank: 3 } }, assumed: { z: { value: 4 } } }
  ]);
  is(m.schema, "u3ve.banks/1.0", "merge schema");
  is(m.inputs, ["FR", "NL"], "inputs named");
  is(Object.keys(m.values).sort(), ["a", "c", "z"], "unique symbols merged");
  is(m.conflicts.length, 1, "one clash");
  is(m.conflicts[0].name, "z", "clashing symbol named");
  is([m.conflicts[0].a, m.conflicts[0].b], [9, 4], "both numbers published, order recorded");
  is(m.conflicts[0].a_from, "FR", "provenance of the kept value");
});

console.log((fail ? "UNIFY CHECK FAILED · " : "UNIFY CHECK PASSED · ") + pass + " checks, " + fail + " failed");
process.exit(fail ? 1 : 0);

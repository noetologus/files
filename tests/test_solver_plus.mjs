import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
for (const file of ["assets/expr.js", "assets/synth/linalg.js", "assets/synth/bank.js", "assets/solver/solver-core.js", "assets/solver/solver-handoff.js"]) {
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}

const adapterPath = "../assets/engines/highs/highs-adapter.mjs";
if (!fs.existsSync(new URL(adapterPath, import.meta.url))) {
  console.log("solver plus: SKIP base archive has no HiGHS adapter payload");
  process.exit(0);
}
const adapter = (await import(adapterPath)).default;
const ready = await adapter.init({});
assert.equal(ready.id, "highs");
assert.equal(ready.version, "1.16.1");
assert.ok(ready.capabilities.includes("lp"));
assert.ok(ready.capabilities.includes("mip"));
assert.ok(ready.capabilities.includes("qp"));

function solve(text) {
  return adapter.solve(U3VE.SolverCore.parseProblem(text, { mode: "optimize" }), {});
}

const lp = await solve("maximize 3*x + 2*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]");
assert.equal(lp.ok, true);
assert.equal(lp.status, "optimal");
assert.equal(lp.objective, 30);
assert.equal(lp.values.x, 10);
assert.equal(lp.duals.c1, 2);
assert.equal(Math.abs(lp.reducedCosts.y), 0);

const infeasible = await solve("maximize x\nconstraint x <= 1\nconstraint x >= 2\nx in [0,10]");
assert.equal(infeasible.ok, false);
assert.equal(infeasible.status, "infeasible");
assert.deepEqual(infeasible.values, {});
assert.ok(infeasible.diagnostics.some((d) => d.code === "engine.status"));

const mip = await solve("maximize 5*x + 4*y\nconstraint 6*x + 4*y <= 24\nconstraint x + 2*y <= 6\n@integer x [0,10]\n@integer y [0,10]");
assert.equal(mip.ok, true);
assert.equal(mip.objective, 20);
assert.ok(Number.isInteger(mip.values.x));
assert.ok(Number.isInteger(mip.values.y));
assert.equal(mip.mip.integerViolations, 0);

const eq = await solve("minimize x + y\nconstraint x + y = 4\nx in [0,10]\ny in [0,10]");
assert.equal(eq.ok, true);
assert.ok(Math.abs(eq.objective - 4) < 1e-6);
assert.ok(Math.abs(eq.values.x + eq.values.y - 4) < 1e-6);

const qp = await solve("minimize x^2 + y^2\nconstraint x + y >= 5\nx in [-10,10]\ny in [-10,10]");
assert.equal(qp.ok, true);
assert.ok(Math.abs(qp.objective - 12.5) < 1e-6);

const nonconvex = await solve("maximize 3*x*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]");
assert.equal(nonconvex.status, "unsupported");
assert.equal(nonconvex.ok, false);

const previousEngines = U3VE.SolverEngines;
U3VE.SolverEngines = { solve: async () => ({ status: "unsupported", engine: { id: "highs", version: "1.16.1" } }) };
const fallback = await U3VE.SolverCore.runAsync(
  U3VE.SolverCore.parseProblem("maximize 3*x*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]", { mode: "optimize" }),
  { engine: "highs" }
);
U3VE.SolverEngines = previousEngines;
assert.equal(fallback.engine.id, "builtin");
assert.equal(fallback.engine.fallbackFrom, "highs");
assert.ok(fallback.diagnostics.some((d) => d.code === "engine.fallback"));

const modelText = U3VE.SolverHandoff.fromModel({
  family: "optimization",
  formulaText: "min (x−1)²+(y−1)²  s.t.  x+y ≤ 1",
  exprs: { f: "(x-1)^2+(y-1)^2", constraint: "x+y-1" },
  domain: { x: [-3, 3], y: [-3, 3] }
});
assert.ok(modelText.includes("minimize (x-1)^2+(y-1)^2"));
assert.ok(modelText.includes("constraint x+y-1 <= 0"));
assert.ok(modelText.includes("x in [-3, 3]"));

const stored = new Map();
globalThis.localStorage = {
  setItem: (k, v) => stored.set(k, v),
  getItem: (k) => stored.get(k) || null,
  removeItem: (k) => stored.delete(k)
};
const offered = U3VE.SolverHandoff.offer(modelText, { mode: "optimize", engine: "highs", title: "Constrained quadratic" });
assert.equal(offered.ok, true);
const consumed = U3VE.SolverHandoff.consume();
assert.equal(consumed.schema, U3VE.SolverHandoff.schema);
assert.equal(consumed.meta.engine, "highs");
assert.equal(consumed.text, modelText);
assert.equal(U3VE.SolverHandoff.consume(), null, "handoff is consumed exactly once");

console.log("solver plus: LP, MIP, QP, infeasible, nonconvex rejection and handoff passed");

/* Handoff 2.2: the class list travels with the task and lands in the certificate. */
const bankWithEntities = {
  schema: "u3ve.bank/1.2", symbols: { x: { role: "independent", min: 0, max: 10 }, y: { role: "independent", min: 0, max: 10 } },
  equations: [], constraints: [], objective: "x + y", objectiveSense: "max",
  entities: [{ name: "котёл", class: "object", reason: "default_object" },
             { name: "влажность", class: "attribute", reason: "property_prefix" }]
};
const carried = U3VE.SolverHandoff.entitiesOf(bankWithEntities);
assert.equal(carried.length, 2);
assert.equal(carried[1].reason, "property_prefix");
U3VE.SolverHandoff.offer(U3VE.SolverHandoff.fromBank(bankWithEntities), { mode: "optimize", entities: carried });
const withClasses = U3VE.SolverHandoff.consume();
assert.equal(withClasses.meta.entities.length, 2);
const certified = U3VE.SolverCore.run(U3VE.SolverCore.parseProblem(withClasses.text, { mode: "optimize", entities: withClasses.meta.entities }), { mode: "optimize" });
assert.equal(certified.certificate.entities.length, 2);
assert.equal(certified.certificate.entities[0].class, "object");
const plain = U3VE.SolverCore.run(U3VE.SolverCore.parseProblem(withClasses.text, { mode: "optimize" }), { mode: "optimize" });
assert.notEqual(plain.certificate.digest, certified.certificate.digest, "the digest binds the entity classes");
console.log("solver plus: certificate carries entity classes with the rule behind each class");

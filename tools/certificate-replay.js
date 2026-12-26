#!/usr/bin/env node
/* v32 §9 R-5.7 (L4): certificate replay.
 *
 * SolverCore.verify() recomputes a certificate from a problem and a result, and
 * the certificate carries a digest. What no gate proved before is that the
 * replay is *identical on two machines*: a verdict that depends on the order
 * keys were inserted or on floating point formatting is not a certificate, it
 * is a coincidence. This tool builds two independent sandboxes (separate vm
 * contexts, fresh module state, loaded in a different order on the second
 * machine), solves the same problem in each, and requires:
 *
 *   - the same status, objective and values;
 *   - the certificate's canonical JSON byte-identical across the two machines;
 *   - the certificate digest equal, and verify() re-deriving the same verdict;
 *   - a rejected run to stay rejected when replayed (no verdict is reproducible
 *     by copying it: verify() recomputes).
 *
 * Canonical JSON comes from assets/hash.js — the same canonicaliser the
 * workbench stateHash uses, so "identical" means one identity, not two.
 *
 * Deterministic, offline, no DOM, no clock. Exit 0 on PASS, 1 on FAIL. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");

/* The same load list tools/solver-check.js uses; the *order* is a parameter so
   the second machine cannot share insertion-order luck with the first. */
const MODULES = [
  "assets/expr.js", "assets/synth/linalg.js", "assets/synth/bank.js",
  "assets/synth/solver.js", "assets/synth/optimize.js", "assets/synth/ode.js",
  "assets/solver/solver-core.js", "assets/hash.js"
];

function machine(order) {
  const ctx = {
    console, Math, JSON, Date, Number, Object, Array, String, RegExp, Set, Map,
    Boolean, Error, TypeError, isFinite, parseFloat, parseInt, Promise
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  (order || MODULES).forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), ctx, { filename: rel });
  });
  return ctx;
}

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: String(detail == null ? "" : detail) });
  return !!ok;
}

/* Four shapes: a linear system, an LP with an objective, a nonlinear problem
   and an infeasible one. The last one is the adversarially important case: a
   rejected verdict must reproduce as rejected, not become "verified". */
const CASES = [
  { id: "linear", text: "x + y = 10\n2*x - y = 2", mode: "solve" },
  { id: "lp", text: "maximize 3*x + 2*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]", mode: "optimize" },
  { id: "nlp", text: "maximize 3*x*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]", mode: "optimize" },
  { id: "infeasible", text: "maximize x\nconstraint x <= 1\nconstraint x >= 2\nx in [0,10]", mode: "optimize" }
];

const orderA = MODULES.slice();
const orderB = MODULES.slice().reverse();
const A = machine(orderA);
const B = machine(orderB);

const replay = { schema: "u3ve.certificate-replay/1.0", cases: [] };

CASES.forEach((c) => {
  const runOn = (ctx) => {
    const C = ctx.U3VE.SolverCore;
    const p = C.parseProblem(c.text, { mode: c.mode });
    const r = C.run(p, { mode: c.mode });
    const canon = ctx.U3VE.Hash.canonical;
    const cert = r.certificate;
    const v = C.verify(p, r);
    return {
      status: r.status,
      objective: (r.objective == null ? null : r.objective),
      values: r.values || null,
      certCanon: canon(cert),
      certDigest: cert && cert.digest,
      certVerdict: cert && cert.verdict,
      verifyVerdict: v && v.verdict
    };
  };
  const a = runOn(A);
  const b = runOn(B);

  const sameStatus = a.status === b.status;
  const sameObjective = a.objective === b.objective;
  const sameValues = JSON.stringify(a.values) === JSON.stringify(b.values);
  const sameCert = a.certCanon === b.certCanon;
  const sameDigest = a.certDigest === b.certDigest;
  const verifyMatchesCert = a.verifyVerdict === a.certVerdict && b.verifyVerdict === b.certVerdict;
  const rejectedStaysRejected = c.id !== "infeasible" ? true : (a.certVerdict === "rejected" && b.certVerdict === "rejected");

  check(`status-identical · ${c.id}`, sameStatus, `${a.status} vs ${b.status}`);
  check(`objective-identical · ${c.id}`, sameObjective, `${a.objective} vs ${b.objective}`);
  check(`values-identical · ${c.id}`, sameValues, JSON.stringify(a.values));
  check(`certificate-identical · ${c.id}`, sameCert,
    sameCert ? `digest ${a.certDigest}` : `canonical JSON differs (${a.certCanon.length} vs ${b.certCanon.length} bytes)`);
  check(`digest-identical · ${c.id}`, sameDigest, `${a.certDigest} vs ${b.certDigest}`);
  check(`verify-matches-certificate · ${c.id}`, verifyMatchesCert,
    `${a.verifyVerdict}/${a.certVerdict} and ${b.verifyVerdict}/${b.certVerdict}`);
  if (c.id === "infeasible") check("rejected-stays-rejected", rejectedStaysRejected, `${a.certVerdict} / ${b.certVerdict}`);

  replay.cases.push({
    id: c.id, mode: c.mode, status: a.status, objective: a.objective,
    verdict: a.certVerdict, digest: a.certDigest,
    identical: sameStatus && sameObjective && sameValues && sameCert && sameDigest && verifyMatchesCert
  });
});

const failed = checks.filter((x) => !x.ok);
fs.mkdirSync(path.join(ROOT, "artifacts"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "artifacts", "certificate-replay.json"),
  JSON.stringify(Object.assign({ at: new Date().toISOString(), checks: checks.length, failed: failed.length }, replay), null, 2) + "\n");

checks.forEach((x) => console.log(`${x.ok ? "ok  " : "FAIL"} ${x.name}${x.detail ? " :: " + x.detail : ""}`));
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) { console.log("CERTIFICATE REPLAY FAILED"); process.exit(1); }
console.log("CERTIFICATE REPLAY PASSED · identical verdicts on two machines · artifacts/certificate-replay.json");

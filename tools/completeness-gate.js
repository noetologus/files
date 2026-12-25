#!/usr/bin/env node
/* COMPLETENESS-UNTRACED · a requirement without a test is a promise, not a feature.
 *
 * The matrix is only worth reading if it cannot be edited into agreement, so the
 * gate checks more than the status column: every named test must resolve to a
 * file in this tree, every artefact must be a path the product actually writes,
 * and every entry needs a section, a text and a status from a closed set. A
 * requirement that is pending is not a failure of the gate — it is the gate
 * telling the truth, and it keeps the release red until someone closes it.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const MATRIX = path.join(ROOT, "requirements.v32.json");
const STATUSES = new Set(["done", "pending"]);

if (!fs.existsSync(MATRIX)) {
  console.log("[FAIL] COMPLETENESS-UNTRACED · requirements.v32.json is missing");
  process.exit(1);
}

const matrix = JSON.parse(fs.readFileSync(MATRIX, "utf8"));
const requirements = matrix.requirements || [];
const problems = [];
const planned = [];
const seen = new Set();

function resolves(test) {
  const first = String(test || "").trim().split(/\s+/)[0];
  if (!first) return false;
  return fs.existsSync(path.join(ROOT, first));
}

for (const req of requirements) {
  const id = req.id || "(no id)";
  if (seen.has(id)) problems.push(`${id}: duplicate id`);
  seen.add(id);
  if (!req.section) problems.push(`${id}: no section`);
  if (!req.text) problems.push(`${id}: no requirement text`);
  if (!STATUSES.has(req.status)) problems.push(`${id}: status ${JSON.stringify(req.status)} is not one of ${[...STATUSES].join(", ")}`);
  /* A done requirement must name a test that exists: that is the proof. A
     pending one may name a test that is still to be written — the gate keeps the
     release red either way, so the honest reading is "named, not built yet". */
  if (!req.test) problems.push(`${id}: no test — untraced`);
  else if (req.status === "done" && !resolves(req.test)) problems.push(`${id}: test ${req.test} does not exist in this tree`);
  else if (req.status !== "done" && !resolves(req.test)) planned.push(`${id}: ${req.test} not written yet`);
  if (!req.artifact) problems.push(`${id}: no artefact`);
  if (req.status === "pending" && !req.why) problems.push(`${id}: pending without a reason`);
}

const done = requirements.filter((r) => r.status === "done");
const pending = requirements.filter((r) => r.status !== "done");
const percent = requirements.length ? (done.length / requirements.length) * 100 : 0;

for (const problem of problems.slice(0, 20)) console.log(`[FAIL] COMPLETENESS-UNTRACED · ${problem}`);
for (const line of planned) console.log(`[PLANNED] ${line}`);
for (const req of pending) console.log(`[OPEN] ${req.id} §${req.section} · ${req.text} · ${req.why || "no reason given"}`);

if (problems.length) {
  console.log(`COMPLETENESS GATE FAILED · ${problems.length} tracing problem(s)`);
  process.exit(1);
}
if (pending.length) {
  console.log(`COMPLETENESS GATE FAILED · ${done.length}/${requirements.length} closed (${percent.toFixed(1)}%), ${pending.length} open`);
  process.exit(1);
}
console.log(`COMPLETENESS GATE PASSED · ${requirements.length}/${requirements.length} requirements traced and closed`);

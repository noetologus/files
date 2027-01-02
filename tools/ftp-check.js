#!/usr/bin/env node
/* FTP/1.0 browser mirror: parser, align, compose and the demo certificate.
   The JS engine must reproduce the Python certificate, not merely render it. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
global.window = global;
vm.runInThisContext(fs.readFileSync(path.join(root, "assets/problem/ftp.js"), "utf8"), { filename: "ftp.js" });
const F = global.U3VE.ProblemSpace.FTP;
const registry = JSON.parse(fs.readFileSync(path.join(root, "ftp/atlas.ftp-1.0.json"), "utf8"));
const fixture = JSON.parse(fs.readFileSync(path.join(root, "ftp/fixtures/atlas-demo.json"), "utf8"));
F.setData(registry, fixture);
const by = F.patternById(registry);
let questions = 0, conditional = 0, strict = 0, mr2 = 0, rejected = 0;
for (const entry of fixture.instances) {
  if (entry.rejected) { rejected++; continue; }
  const v = F.align(entry, by[entry.pattern], registry);
  const qs = F.allQuestions(v), cs = F.allConditional(v);
  questions += qs.length; conditional += cs.length;
  strict += v.violated.length + v.forced.reduce((a, x) => a + x.violated.length, 0);
  if (v.mr >= 2) mr2++;
  if (!v.missing.includes("gap_mask") && entry.id === "EP-001") throw new Error("EP-001 missing gap_mask");
}
if (questions !== 40) throw new Error("questions " + questions + " != 40");
if (conditional !== 6) throw new Error("conditional " + conditional + " != 6");
if (strict !== 0) throw new Error("strict " + strict + " != 0");
if (mr2 !== 0) throw new Error("mr2 " + mr2 + " != 0");
if (rejected !== 1) throw new Error("rejected " + rejected + " != 1");
const aggregate = F.ev3("has(gap_mask) && gap_mask.resolution=='aggregate_only'",
  { atoms: { gap_mask: { present: true, resolution: "aggregate_only" } }, claims: {} });
if (aggregate !== F.TRUE) throw new Error("ev3 TRUE failed");
if (F.ev3("has(gap_mask)", { atoms: {}, claims: {} }) !== F.UNKNOWN) throw new Error("missing != UNKNOWN");
const unit = F.compose({ id: "A", ports: [{ name: "p", unit: "kW", scale: "min15", role: "out" }] },
  { id: "B", ports: [{ name: "p", unit: "kWh", scale: "min15", role: "in" }] });
if (unit.status !== "UNIT-CONFLICT") throw new Error("UNIT-CONFLICT not reproduced");
console.log("FTP JS CHECK PASSED · 40 questions · 6 conditional · 0 strict · MR-2 0/9 · UNIT-CONFLICT reproduced");

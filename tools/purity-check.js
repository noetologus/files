#!/usr/bin/env node
/* v30 purity gate: pipeline modules must run in Node and in a Worker with no
   DOM, clock, network or dynamic code. */
"use strict";
const fs = require("fs");
const path = require("path");
const H = require("./lib/workbench");
const checks = [];
const ROOT = path.resolve(__dirname, "..");
const PURE = [
  "assets/lib/ast.js", "assets/lib/graph.js", "assets/hash.js", "assets/refine.js",
  "assets/gates.js", "assets/aggregate.js", "assets/xray.js", "assets/reactive.js",
  "assets/report.js", "assets/worker.js"
];
const FORBIDDEN = [
  [/\bdocument\s*\./, "DOM"],
  [/\blocalStorage\b|\bsessionStorage\b/, "storage"],
  [/\bfetch\s*\(/, "network"],
  [/\beval\s*\(|new\s+Function\s*\(/, "dynamic-code"],
  [/\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML/, "html-injection"]
];
PURE.forEach((rel) => {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  FORBIDDEN.forEach(([re, name]) => checks.push(H.check(`pure:${rel}:${name}`, !re.test(src))));
});
["assets/aggregate.js", "assets/xray.js", "assets/reactive.js", "assets/refine.js", "assets/gates.js", "assets/hash.js", "assets/lib/ast.js", "assets/lib/graph.js"].forEach((rel) => {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  checks.push(H.check(`pure:${rel}:no-clock`, !/Date\.now|new Date|Math\.random/.test(src)));
});
const U = H.load();
checks.push(H.check("pure:aggregate-loaded", !!U.Aggregate && !!U.Xray && !!U.Reactive && !!U.WorkerPipeline));
const p = U.Journal.blank({ title: "Purity", snapshot: U.NexusPresets.get("microgrid") });
const g = U.Gates.run(p);
checks.push(H.check("pure:gates-node", !!g && /^sha256:/.test(g.stateHash)));
H.report("purity", checks);

#!/usr/bin/env node
/* MOD-04: the v30 wrapper stays a wrapper. Core modules are not counted here;
   this budget covers the project/journal/store/gates/aggregate/xray shell. */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const FILES = [
  "shell.js", "aggregate.js", "xray.js", "reactive.js", "worker.js", "journal.js",
  "store.js", "gates.js", "refine.js", "migrate.js", "report.js", "hash.js",
  "lib/ast.js", "lib/graph.js"
];
const LIMIT = 4800;
let total = 0;
const rows = [];
FILES.forEach((rel) => {
  const p = path.join(ROOT, "assets", rel);
  if (!fs.existsSync(p)) return;
  const n = fs.readFileSync(p, "utf8").split(/\r?\n/).length;
  total += n; rows.push(`${rel}:${n}`);
});
console.log(`LOC wrapper ${total} / ${LIMIT} · ${rows.join(" ")}`);
if (total > LIMIT) { console.log(`LOC BUDGET FAILED · ${total} > ${LIMIT}`); process.exit(1); }
console.log("LOC BUDGET PASSED");

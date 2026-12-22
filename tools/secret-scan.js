#!/usr/bin/env node
/* CODE-04: no live credential in a shipped file. Placeholders such as "sk-…"
   are allowed; a token-shaped string is not. Keys belong in a profile slot. */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const PATTERNS = [
  ["private-key", /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/],
  ["openai", /\bsk-(?!\.\.\.)[A-Za-z0-9_-]{20,}\b/],
  ["anthropic", /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ["aws", /\bAKIA[0-9A-Z]{16}\b/],
  ["google", /\bAIza[0-9A-Za-z_-]{30,}\b/],
  ["github", /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ["slack", /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/],
  ["bearer", /\bBearer\s+[A-Za-z0-9._-]{30,}\b/]
];
const roots = ["assets", "workbench.html", "index.html", "mathesis.html", "synthesis.html", "solver.html", "nexus.html", "atlas.html"];
const problems = [];
function scan(file) {
  const src = fs.readFileSync(file, "utf8");
  PATTERNS.forEach(([id, re]) => {
    const m = re.exec(src);
    if (m) problems.push(`${path.relative(ROOT, file)}: ${id} token-shaped string`);
  });
}
function walk(p) {
  if (!fs.existsSync(p)) return;
  const st = fs.statSync(p);
  if (st.isDirectory()) {
    for (const ent of fs.readdirSync(p, { withFileTypes: true })) {
      if (ent.name === "vendor" || ent.name === "engines") continue;
      walk(path.join(p, ent.name));
    }
  } else if (/\.(?:js|html|json|md|txt)$/i.test(p)) scan(p);
}
roots.forEach((r) => walk(path.join(ROOT, r)));
if (problems.length) {
  problems.slice(0, 30).forEach((p) => console.log("[FAIL] CODE-04 " + p));
  console.log(`SECRET SCAN FAILED · ${problems.length} problem(s)`);
  process.exit(1);
}
console.log("SECRET SCAN PASSED · no token-shaped secrets in shipped files");

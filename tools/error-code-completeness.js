#!/usr/bin/env node
/* ERROR-CODE-COMPLETENESS · a documented code nobody raises is a lie, and a
 * raised code nobody documented is a mystery at 3am.
 *
 * registry.json owns the vocabulary. This gate walks the shipped code for
 * `H-xx` literals and checks the two directions plus the numbering: a gap in
 * H-01…H-nn means a code was deleted without renumbering, which breaks every
 * log line ever written.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REGISTRY = path.join(ROOT, "registry.json");
const CODE_DIRS = ["assets", "tools", "server", "s2m_atlas", "tests"];
const EXTS = new Set([".js", ".mjs", ".py"]);
const CODE_RE = /\bH-(\d{2})\b/g;

function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", "vendor", "highs", "__pycache__", "build", ".git"].includes(entry.name)) continue;
      walk(full, out);
    } else if (EXTS.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

const registry = JSON.parse(fs.readFileSync(REGISTRY, "utf8"));
const documented = new Map();
for (const [code, text] of Object.entries(registry.errors || {})) {
  if (/^H-\d{2}$/.test(code)) documented.set(code, text);
}

const raised = new Map();        // shipped code: the vocabulary that must be documented
const raisedInTests = new Map(); // a test may name a sentinel like H-99 to prove the fallback
for (const dir of CODE_DIRS) {
  for (const file of walk(path.join(ROOT, dir), [])) {
    const rel = path.relative(ROOT, file);
    if (rel === "tools/error-code-completeness.js") continue; // this file names codes as data
    const bucket = rel.startsWith("tests/") ? raisedInTests : raised;
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(CODE_RE)) {
      const code = `H-${match[1]}`;
      if (!bucket.has(code)) bucket.set(code, new Set());
      bucket.get(code).add(rel);
    }
  }
}

const problems = [];
for (const [code, where] of [...raised].sort()) {
  if (!documented.has(code)) problems.push(`${code}: raised in ${[...where].slice(0, 3).join(", ")} but missing from registry.json`);
}
for (const [code, text] of [...documented].sort()) {
  if (!raised.has(code) && !raisedInTests.has(code)) problems.push(`${code} (${text}): documented but never raised`);
}

const numbers = [...documented.keys()].map((c) => Number(c.slice(2))).sort((a, b) => a - b);
for (let i = 0; i < numbers.length; i += 1) {
  if (i && numbers[i] !== numbers[i - 1] + 1) problems.push(`H-${String(numbers[i - 1]).padStart(2, "0")} → H-${String(numbers[i]).padStart(2, "0")}: gap in the sequence`);
}

for (const problem of problems.slice(0, 25)) console.log(`[FAIL] ERROR-CODE · ${problem}`);
if (problems.length) {
  console.log(`ERROR CODE GATE FAILED · ${problems.length} problem(s) · ${documented.size} documented, ${raised.size} raised`);
  process.exit(1);
}
const sentinels = [...raisedInTests.keys()].filter((c) => !documented.has(c));
console.log(`ERROR CODE GATE PASSED · ${documented.size} codes documented and raised · no gaps in H-01…H-${String(numbers[numbers.length - 1]).padStart(2, "0")}`
  + (sentinels.length ? ` · test sentinels outside the vocabulary: ${sentinels.join(", ")}` : ""));

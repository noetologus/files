#!/usr/bin/env node
/* UNCOVERED-MODULE · a module nothing loads is a module nothing tests.
 *
 * Reachability starts at the root pages and follows <script src>, <link href>,
 * ES import/export-from and dynamic import(). A file under assets/ that no page
 * and no other reached module pulls in is dead weight: it ships in every
 * archive, it is scanned by every linter, and no user ever executes it.
 *
 * Vendor and engine payloads are excluded: HiGHS is fetched lazily by design.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SKIP_DIRS = new Set(["node_modules", "vendor", "highs", "dist", "releases", "__pycache__", "build", "venvs"]);
const SKIP_PREFIX = ["assets/engines/highs/"];

function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
      walk(path.join(dir, entry.name), out);
    } else {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

const roots = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"));
const assets = walk(path.join(ROOT, "assets"), [])
  .map((f) => path.relative(ROOT, f))
  .filter((rel) => /\.(js|mjs)$/.test(rel) && !SKIP_PREFIX.some((p) => rel.startsWith(p)));

const seen = new Set();
const queue = [];

function resolveRef(fromRel, ref) {
  const clean = ref.split("?")[0].split("#")[0];
  if (!clean || /^(https?:|data:|blob:|mailto:)/.test(clean)) return null;
  const base = clean.startsWith("/") ? path.join(ROOT, clean) : path.resolve(ROOT, path.dirname(fromRel), clean);
  const rel = path.relative(ROOT, base);
  return rel.startsWith("..") ? null : rel;
}

function enqueue(fromRel, ref) {
  const rel = resolveRef(fromRel, ref);
  if (!rel || seen.has(rel)) return;
  seen.add(rel);
  if (/\.(js|mjs|css|html)$/.test(rel)) queue.push(rel);
}

const REF_RE = [
  /<script[^>]+src=["']([^"']+)["']/g,
  /<link[^>]+href=["']([^"']+)["']/g,
  /(?:^|[\s;])(?:import|export)\s[^;]*?from\s*["']([^"']+)["']/g,
  /import\s*\(\s*["']([^"']+)["']\s*\)/g,
  /new\s+Worker\s*\(\s*["']([^"']+)["']/g,
  /new\s+URL\s*\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g,
  /* A quoted path to a module counts even when it is wrapped in a helper:
     `new Worker(absolute("assets/engines/engine-worker.js?v=..."))`. */
  /["']([\w./-]+\.(?:js|mjs))\?[^"']*["']/g,
  /["']((?:\.\.?\/|[\w-]+\/)[\w./-]+\.(?:js|mjs))["']/g,
];

for (const page of roots) {
  seen.add(page);
  queue.push(page);
}

/* A module that no page loads can still be alive: tools and tests load it in
   Node, and the embed/standalone builders concatenate it into an artefact. Both
   count as a consumer, because the claim this gate makes is "nothing ships that
   nothing exercises" — not "every file is a page dependency". */
const consumers = [
  ...walk(path.join(ROOT, "tools"), []),
  ...walk(path.join(ROOT, "tests"), []),
].map((f) => path.relative(ROOT, f)).filter((rel) => /\.(js|mjs|py)$/.test(rel));
for (const rel of consumers) {
  if (seen.has(rel)) continue;
  seen.add(rel);
  queue.push(rel);
}

while (queue.length) {
  const rel = queue.shift();
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) continue;
  if (!/\.(html|js|mjs|py)$/.test(rel)) continue;
  const text = fs.readFileSync(full, "utf8");
  for (const re of REF_RE) {
    re.lastIndex = 0;
    for (const match of text.matchAll(re)) enqueue(rel, match[1]);
  }
}

/* Tools load modules in ways a regex should not try to model (require, Python
   imports, string-built paths). For whatever the graph left behind, ask the
   blunt question: does any tool or test mention this file at all? */
const consumerText = consumers.map((rel) => {
  const full = path.join(ROOT, rel);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
}).join("\n");
const toolingOnly = assets.filter((rel) => !seen.has(rel) && consumerText.includes(path.basename(rel)));
const uncovered = assets.filter((rel) => !seen.has(rel) && !toolingOnly.includes(rel)).sort();
const ratio = assets.length ? ((assets.length - uncovered.length) / assets.length) * 100 : 100;

for (const rel of uncovered.slice(0, 30)) console.log(`[DEAD] UNCOVERED-MODULE · ${rel} is not reachable from any root page`);
if (uncovered.length) {
  console.log(`UNCOVERED MODULE GATE FAILED · ${uncovered.length} of ${assets.length} modules unreachable (${ratio.toFixed(1)}% covered)`);
  process.exit(1);
}
console.log(`UNCOVERED MODULE GATE PASSED · ${assets.length}/${assets.length} modules reachable · ${roots.length} root pages`
  + (toolingOnly.length ? ` · tooling-only: ${toolingOnly.join(", ")}` : ""));

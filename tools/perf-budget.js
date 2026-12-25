#!/usr/bin/env node
/* PERF-BUDGET · the NFR budgets in the ТЗ are numbers, so they get measured.
 *
 * For every root page: the bytes a first visit actually pulls — its local
 * <script src> and <link href> — uncompressed and gzipped. Budgets live in
 * perf-budget.json and are a ceiling, not a wish: the first run records the
 * measurement plus headroom, and every later run fails if a page grows past it.
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.resolve(__dirname, "..");
const BUDGETS = path.join(ROOT, "perf-budget.json");
const HEADROOM = 1.05;
const REF_RE = [/<script[^>]+src=["']([^"']+)["']/g, /<link[^>]+href=["']([^"']+)["']/g];

function local(rel) {
  const clean = rel.split("?")[0].split("#")[0];
  if (!clean || /^(https?:|data:|blob:|mailto:|\/\/)/.test(clean)) return null;
  const full = clean.startsWith("/") ? path.join(ROOT, clean) : path.resolve(ROOT, clean);
  const relPath = path.relative(ROOT, full);
  if (relPath.startsWith("..") || !fs.existsSync(full)) return null;
  return { rel: relPath, full };
}

function measure(page) {
  const text = fs.readFileSync(path.join(ROOT, page), "utf8");
  const files = new Set();
  for (const re of REF_RE) {
    re.lastIndex = 0;
    for (const match of text.matchAll(re)) {
      const hit = local(match[1]);
      if (hit) files.add(hit.rel);
    }
  }
  let raw = 0;
  let gz = 0;
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    raw += buf.length;
    gz += zlib.gzipSync(buf, { level: 9 }).length;
  }
  return { page, files: files.size, raw, gz };
}

const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();
const rows = pages.map(measure);
const budget = fs.existsSync(BUDGETS) ? JSON.parse(fs.readFileSync(BUDGETS, "utf8")) : null;

if (!budget) {
  const out = {
    schema: "u3ve.perf-budget/1.0",
    note: "Ceilings recorded from a measurement, plus 5% headroom. Lower them deliberately when a page gets slimmer; never raise them to make a run pass.",
    pages: Object.fromEntries(rows.map((r) => [r.page, { raw: Math.ceil(r.raw * HEADROOM), gz: Math.ceil(r.gz * HEADROOM) }])),
  };
  fs.writeFileSync(BUDGETS, JSON.stringify(out, null, 2) + "\n");
  for (const r of rows) console.log(`[BASE] ${r.page.padEnd(34)} ${String(r.files).padStart(3)} files · ${(r.raw / 1024).toFixed(1)} KiB raw · ${(r.gz / 1024).toFixed(1)} KiB gzip`);
  console.log(`PERF BUDGET RECORDED · ${rows.length} pages · ceilings in perf-budget.json`);
  process.exit(0);
}

const problems = [];
for (const r of rows) {
  const cap = budget.pages[r.page];
  if (!cap) { problems.push(`${r.page}: no ceiling recorded`); continue; }
  if (r.raw > cap.raw) problems.push(`${r.page}: ${(r.raw / 1024).toFixed(1)} KiB raw > ceiling ${(cap.raw / 1024).toFixed(1)} KiB`);
  if (r.gz > cap.gz) problems.push(`${r.page}: ${(r.gz / 1024).toFixed(1)} KiB gzip > ceiling ${(cap.gz / 1024).toFixed(1)} KiB`);
}
for (const problem of problems) console.log(`[FAIL] PERF-BUDGET · ${problem}`);
if (problems.length) {
  console.log(`PERF BUDGET GATE FAILED · ${problems.length} page(s) over ceiling`);
  process.exit(1);
}
const heaviest = rows.slice().sort((a, b) => b.raw - a.raw)[0];
console.log(`PERF BUDGET GATE PASSED · ${rows.length} pages within ceiling · heaviest ${heaviest.page} ${(heaviest.raw / 1024).toFixed(1)} KiB raw / ${(heaviest.gz / 1024).toFixed(1)} KiB gzip`);

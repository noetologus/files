#!/usr/bin/env node
/* DIST-STALE · the deploy tree must be a build of the current root, not a memory of one.
 *
 * dist/ used to be committed, so it drifted: v32.2 shipped a dist/ without the
 * CAL modules because .gitignore had ignored them since they were added. This
 * check makes that impossible: every asset a root page references must exist in
 * dist, the modules the product depends on are named explicitly, and a fresh
 * build must reproduce dist byte for byte. Byte equality belongs to
 * deploy-fresh-check.py because deploy-site sanitises builder paths, so dist is
 * deliberately not a copy of root.
 *
 * dist/ is generated. Nothing here reads git history: the files on disk are the
 * only input, so a stale copy cannot hide behind a commit.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

/* Named on purpose: these are the modules whose absence from a release was a
   real defect, not an accident of globbing. */
const REQUIRED = [
  "assets/semantic.js",
  "assets/adequacy.js",
  "assets/llm-quality.js",
  "assets/nexus-embed.js",
  "assets/nexus-edit-map.js",
  "assets/quality.js",
  "assets/ui/llm-connections.js",
  "assets/data/concepts.js",
  "assets/tabs.css",
  "assets/tabs.js",
  "assets/shell.js",
  "assets/version.js"
];

const problems = [];
const sha = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function pages() {
  return fs.readdirSync(ROOT).filter((name) => name.endsWith(".html")).sort();
}

function refs(html) {
  const text = fs.readFileSync(path.join(ROOT, html), "utf8");
  const out = new Set();
  const re = /(?:src|href)="([^"?#]+)(?:\?[^"]*)?"/g;
  let m;
  while ((m = re.exec(text))) {
    const ref = m[1];
    if (/^(https?:)?\/\//.test(ref) || ref.startsWith("data:") || ref.startsWith("#") || ref.startsWith("mailto:")) continue;
    if (!/\.(js|css|json|svg|png|woff2?|csv|md)$/i.test(ref)) continue;
    out.add(ref.replace(/^\.\//, ""));
  }
  return [...out];
}

if (!fs.existsSync(DIST)) {
  console.log("[FAIL] DIST-STALE · dist/ does not exist — run python3 tools/deploy-site.py --dest dist --force");
  process.exit(1);
}

for (const rel of REQUIRED) {
  const rootFile = path.join(ROOT, rel);
  const distFile = path.join(DIST, rel);
  if (!fs.existsSync(rootFile)) { problems.push(`DIST-STALE · root is missing ${rel}`); continue; }
  if (!fs.existsSync(distFile)) problems.push(`DIST-STALE · dist is missing ${rel}`);
}

let referenced = 0;
for (const page of pages()) {
  for (const ref of refs(page)) {
    const rootFile = path.join(ROOT, ref);
    if (!fs.existsSync(rootFile)) continue; // the reference linter owns missing targets
    referenced += 1;
    const distFile = path.join(DIST, ref);
    if (!fs.existsSync(distFile)) problems.push(`DIST-STALE · ${page} references ${ref}, dist has no such file`);
  }
}

/* The whole tree, not just the referenced parts: a fresh build must reproduce it. */
try {
  const out = execFileSync("python3", [path.join(ROOT, "tools", "deploy-fresh-check.py")], { cwd: ROOT, encoding: "utf8" });
  if (!/PASSED/.test(out)) problems.push(`DIST-STALE · fresh build does not reproduce dist: ${out.trim().split("\n").pop()}`);
} catch (error) {
  const out = String(error.stdout || error.stderr || error.message).trim();
  problems.push(`DIST-STALE · fresh build does not reproduce dist: ${out.split("\n").pop()}`);
}

const distHash = sha(path.join(DIST, "deploy-manifest.json"));
if (problems.length) {
  for (const line of problems.slice(0, 20)) console.log(`[FAIL] ${line}`);
  console.log(`DIST PARITY FAILED · ${problems.length} problem(s) · dist manifest ${distHash.slice(0, 12)}`);
  process.exit(1);
}
console.log(`DIST PARITY PASSED · ${REQUIRED.length} named modules, ${referenced} referenced assets, fresh build identical · dist manifest ${distHash.slice(0, 12)}`);

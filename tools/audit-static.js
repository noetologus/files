#!/usr/bin/env node
/* U3VE static product audit — the checks a syntax linter cannot make.
   Deterministic, offline, no dependencies. Exit 1 only for high-confidence defects;
   the rest is printed as WARN so the audit stays useful instead of becoming noise. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", "vendor", "ui-audit-v9", "source-docs", "research"]);
const findings = [];
let pass = 0, fail = 0, warn = 0;

function add(level, code, message, file, line) {
  const rec = { level, code, message, file, line };
  findings.push(rec);
  if (level === "FAIL") fail++; else if (level === "WARN") warn++; else pass++;
}
function ok(code, message, file) { add("PASS", code, message, file); }
function bad(code, message, file, line) { add("FAIL", code, message, file, line); }
function caution(code, message, file, line) { add("WARN", code, message, file, line); }
function rel(p) { return path.relative(ROOT, p).split(path.sep).join("/"); }
function walk(dir, out) {
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) { if (!SKIP_DIRS.has(name)) walk(p, out); }
    else out.push(p);
  }
  return out;
}
const files = walk(ROOT, []);
const htmlFiles = files.filter((p) => p.endsWith(".html"));
const jsFiles = files.filter((p) => p.endsWith(".js") && !p.endsWith("vendor/three.min.js") && !p.endsWith("katex.min.js"));
const mdFiles = files.filter((p) => p.endsWith(".md"));

/* ---------- 1. syntax + JSON ---------- */
for (const p of jsFiles) {
  const src = fs.readFileSync(p, "utf8");
  try { new vm.Script(src, { filename: rel(p) }); ok("syntax", "parses", rel(p)); }
  catch (e) { bad("syntax", e.message, rel(p), e.lineNumber); }
}
for (const p of files.filter((x) => x.endsWith(".json"))) {
  try { JSON.parse(fs.readFileSync(p, "utf8")); ok("json", "parses", rel(p)); }
  catch (e) { bad("json", e.message, rel(p)); }
}

/* ---------- 1b. served files are world-readable ---------- */
/* A static stand is served by a process that does not own the tree (nginx,
   Apache, a systemd unit). A module written with mode 0600 returns 403, the
   page loses that script and every feature behind it dies silently — the
   v29.4 Mathesis LLM panel shipped this way: no provider list, an inert Test
   button, nothing saved. The mode is the defect, so the mode is the gate. */
const SERVED = /\.(?:html|js|mjs|css|json|wasm|svg|png|woff2?|ttf|ico|webmanifest)$/i;
for (const p of files) {
  const relPath = rel(p);
  if (!SERVED.test(relPath)) continue;
  if (!/^(?:assets|dist|data|contracts|tools|s2m_atlas|server)\//.test(relPath) && !/^[^/]+\.html$/.test(relPath)) continue;
  const mode = fs.statSync(p).mode & 0o777;
  if ((mode & 0o444) !== 0o444) bad("deploy.mode", "served file is not world-readable (" + mode.toString(8) + ")", relPath);
}
ok("deploy.mode", "every served file is world-readable", "assets/, dist/, *.html");

/* ---------- 1c. every mutable asset reference carries its content hash ---------- */
/* nginx serves JS with a 7-day cache. Three releases in a row shipped a changed
   asset behind an unversioned <script src>: the server had the new bytes, the
   browser kept the old ones, and the fix looked like it had never been made.
   A reference without ?v=, or with a ?v= that is not the file's own hash, is a
   defect in the build — not something a proxy should paper over. */
const ASSET_REF = /\b(?:src|href)=["']((?!https?:|data:|#|\/\/)[^"'?#]*\.(?:js|css))(?:\?v=([0-9A-Za-z]*))?["']/g;
for (const p of htmlFiles) {
  const html = fs.readFileSync(p, "utf8");
  const page = rel(p);
  for (const m of html.matchAll(ASSET_REF)) {
    const ref = m[1];
    if (!ref.startsWith("assets/")) continue;
    const target = path.resolve(path.dirname(p), ref);
    if (!fs.existsSync(target)) continue;
    const want = crypto.createHash("sha256").update(fs.readFileSync(target)).digest("hex").slice(0, 10);
    const report = page.startsWith("legacy/") ? caution : bad;
    if (!m[2]) report("deploy.versioned", "asset referenced without ?v= — a 7-day cache would serve stale bytes (" + ref + ")", page);
    else if (m[2] !== want) report("deploy.versioned", "?v=" + m[2] + " but the file hashes to " + want + " (" + ref + ")", page);
  }
}
ok("deploy.versioned", "every HTML asset reference carries its content hash", "*.html");

/* ---------- 2. page references, duplicate scripts, CSP ---------- */
const LOCAL = /^(?!https?:|data:|mailto:|tel:|javascript:|#|\/\/)([^?#]+)(?:[?#].*)?$/;
for (const p of htmlFiles) {
  const html = fs.readFileSync(p, "utf8");
  const page = rel(p);
  const dom = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  if (!/<html[^>]*\blang=/i.test(html)) caution("a11y.lang", "html element has no lang", page);
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) caution("a11y.viewport", "missing viewport meta", page);
  if (!/Content-Security-Policy/i.test(html)) {
    if (page.startsWith("legacy/")) caution("security.csp", "legacy page has no CSP meta", page);
    else bad("security.csp", "page has no CSP meta", page);
  }
  const refs = [...html.matchAll(/<(?:script|link|img|iframe|source)[^>]+(?:src|href)=["']([^"']+)["']/gi)].map((m) => m[1]);
  const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
  const seen = new Map();
  for (const s of scripts) {
    const clean = s.split(/[?#]/)[0];
    if (!clean) continue;
    if (seen.has(clean)) bad("arch.duplicate-script", `${clean} is loaded more than once (${seen.get(clean)} and later)`, page);
    else seen.set(clean, "first");
  }
  for (const ref of refs) {
    if (!LOCAL.test(ref) || ref.startsWith("about:")) continue;
    const clean = ref.split(/[?#]/)[0];
    if (!clean || clean === "" || clean.startsWith("//")) continue;
    const target = path.resolve(path.dirname(p), clean);
    if (!fs.existsSync(target)) bad("ref.missing", `${ref} does not exist`, page);
  }
  const ids = [...dom.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) bad("dom.duplicate-id", `duplicate id(s): ${[...new Set(dup)].join(", ")}`, page);
  if (/<img\b(?![^>]*\balt=)/i.test(dom)) caution("a11y.img-alt", "img without alt", page);
  if (/<button\b[^>]*>\s*<\/button>/i.test(dom)) caution("a11y.empty-button", "empty button without aria-label", page);
  if (/target=["']_blank["'](?![^>]*rel=["'][^"']*noopener)/i.test(dom)) caution("security.blank", "target=_blank without rel=noopener", page);
  if (/on(?:click|load|error|change|input|submit|keydown)=/i.test(dom)) caution("security.inline-handler", "inline event handler", page);
  if (/javascript:/i.test(dom)) bad("security.javascript-url", "javascript: URL", page);
}

/* ---------- 3. JS security and unsafe HTML ---------- */
for (const p of jsFiles) {
  const src = fs.readFileSync(p, "utf8");
  const page = rel(p);
  const lines = src.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/\beval\s*\(/.test(line) && !/^\s*\/\//.test(line) && !/gate-only/.test(line) && !page.startsWith("tools/")) bad("security.eval", "eval()", page, i + 1);
    if (/\bnew\s+Function\s*\(/.test(line) && !page.startsWith("tools/")) bad("security.function", "new Function()", page, i + 1);
    if (/\bdocument\.write\s*\(/.test(line) && !page.startsWith("tools/")) caution("security.document-write", "document.write()", page, i + 1);
    if (/\bdebugger\b/.test(line) && !page.startsWith("tools/")) caution("quality.debugger", "debugger statement", page, i + 1);
    if (/\bconsole\.(log|debug)\s*\(/.test(line) && !/tools\//.test(page)) caution("quality.console", "console log in product code", page, i + 1);
    if (/postMessage\s*\([^)]*,\s*["']\*["']\s*\)/.test(line)) caution("security.postmessage-wildcard", "postMessage targetOrigin is *", page, i + 1);
    if (/addEventListener\s*\(\s*["']message["']/.test(line)) {
      const window = lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 8)).join("\n");
      if (!/e\.origin|event\.origin|origin\s*[!=]==/.test(window)) caution("security.message-origin", "message listener without an origin check nearby", page, i + 1);
    }
  });
  if (/\.innerHTML\s*=/.test(src)) {
    const unsafe = lines.filter((l) => /\.innerHTML\s*=/.test(l) && /\+/.test(l) && !/\besc\s*\(|\bencodeURIComponent\s*\(|\bString\s*\(/.test(l));
    if (unsafe.length) caution("security.html-interpolation", `${unsafe.length} innerHTML line(s) concatenate without an obvious escaper`, page);
  }
}

/* ---------- 4. architecture: reachability, size, layer leaks ---------- */
const loaded = new Set();
for (const p of htmlFiles) {
  const html = fs.readFileSync(p, "utf8");
  for (const m of html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)) loaded.add(m[1].split(/[?#]/)[0]);
}
const watched = files.filter((p) => /assets\/(?:app|engine|render|ui|synth|nexus|mathesis|atlas|data|ingest|integration|contracts|gaps|models)\//.test(rel(p)) && p.endsWith(".js"));
for (const p of watched) {
  const r = rel(p);
  /* dist/ mirrors assets/ for deployment. Its modules are reachable through
     dist pages, not the root pages; counting them as root orphans is noise. */
  if (r.startsWith("dist/")) continue;
  if (!loaded.has(r) && !/u3ve-(?:embed|bridge|universal)\.js$/.test(r)) caution("arch.orphan", "module is not loaded by any page", r);
  const src = fs.readFileSync(p, "utf8");
  const size = src.length;
  const lines = src.split(/\r?\n/).length;
  if (size > 220000 || lines > 5000) caution("arch.file-size", `${(size / 1024).toFixed(0)} KiB / ${lines} lines`, r);
  if (/assets\/nexus\//.test(r) && /U3VE\.(?:AtlasSynth|Problem|Mathesis)/.test(src)) caution("arch.layer-leak", "nexus reaches into synthesis layer", r);
  if (/assets\/mathesis\//.test(r) && /U3VE\.(?:AtlasSynth|ProblemLift)/.test(src)) caution("arch.layer-leak", "mathesis reaches into atlas layer", r);
}

/* ---------- 5. docs and memory ---------- */
const agents = path.join(ROOT, "AGENTS.md");
if (fs.existsSync(agents)) {
  const src = fs.readFileSync(agents, "utf8").trim();
  if (!src) bad("docs.agents", "AGENTS.md is empty", "AGENTS.md");
  else if (/^\/root\/|^\/home\//.test(src)) bad("docs.agents", "AGENTS.md is an absolute path, not repository memory", "AGENTS.md");
  else ok("docs.agents", "AGENTS.md is local memory", "AGENTS.md");
} else caution("docs.agents", "no AGENTS.md", "AGENTS.md");
for (const p of mdFiles) {
  const src = fs.readFileSync(p, "utf8");
  for (const m of src.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const ref = m[1].split("#")[0];
    if (!ref || /^(https?:|mailto:|#|data:)/.test(ref)) continue;
    if (!fs.existsSync(path.resolve(path.dirname(p), ref))) caution("docs.link", `broken link: ${ref}`, rel(p));
  }
  if (/\bv15\b/.test(src) && /DELIVERY|REPORT/.test(path.basename(p)) && !/TZ_MATHESIS|REPORT_MATHESIS|REPORT_V15/.test(path.basename(p))) {
    caution("docs.version-drift", "delivery/report doc still names v15", rel(p));
  }
}

/* ---------- 6. test-suite health ---------- */
const tools = files.filter((p) => /tools\/.*\.(?:js|py)$/.test(rel(p)) && !/audit-static/.test(p));
for (const p of tools) {
  const src = fs.readFileSync(p, "utf8");
  const checks = (src.match(/\bcheck\s*\(/g) || []).length + (src.match(/\bassert\b/g) || []).length +
    (src.match(/\bthrow new Error\b/g) || []).length + (src.match(/\bfailures\.append\s*\(/g) || []).length +
    (src.match(/\bok\s*\(/g) || []).length;
  if (checks === 0 && !/build-|package|set_version|standalone_lib|watch-children|ui-audit|ui-theme|scroll-tex|scroll-e2e|lint|index-sets-measure/.test(path.basename(p))) {
    caution("tests.no-assertions", "tool has no visible assertions", rel(p));
  }
  if (/process\.exit\(0\)/.test(src) && /SKIP/.test(src) && !/optional|not installed|not available|not in the working tree|absent in this checkout/.test(src)) {
    caution("tests.skip", "silent SKIP without an explicit optionality reason", rel(p));
  }
}

/* ---------- report ---------- */
const byCode = new Map();
for (const f of findings) if (f.level !== "PASS") byCode.set(f.code, (byCode.get(f.code) || 0) + 1);
console.log("U3VE STATIC AUDIT");
console.log(`  files: ${files.length} · html ${htmlFiles.length} · js ${jsFiles.length} · md ${mdFiles.length}`);
console.log(`  checks: ${pass + fail + warn} · pass ${pass} · warn ${warn} · fail ${fail}`);
for (const f of findings.filter((x) => x.level !== "PASS")) {
  console.log(`[${f.level}] ${f.code} · ${f.file}${f.line ? ":" + f.line : ""} — ${f.message}`);
}
if (fail) { console.log("STATIC AUDIT FAILED · " + fail + " high-confidence defect(s)"); process.exit(1); }
console.log("STATIC AUDIT PASSED · " + warn + " warning(s) recorded for the audit");

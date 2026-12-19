#!/usr/bin/env node
/* Security contract for the shipped browser product.
   Not a substitute for a pentest: it pins the invariants this static product can prove
   offline — no dynamic code execution, no secret in the payload, no remote script, and
   every postMessage surface visible in the audit. Exit 1 on a hard violation. */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const SKIP = new Set([".git", "node_modules", "vendor", "legacy", "source-docs", "research", "tools"]);
const findings = [];
let pass = 0, fail = 0, warn = 0;
function add(level, code, msg, file, line) {
  findings.push({ level, code, msg, file, line });
  if (level === "FAIL") fail++; else if (level === "WARN") warn++; else pass++;
}
function walk(dir, out) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n), st = fs.statSync(p);
    if (st.isDirectory()) { if (!SKIP.has(n)) walk(p, out); }
    else out.push(p);
  }
  return out;
}
function rel(p) { return path.relative(ROOT, p).split(path.sep).join("/"); }
const files = walk(ROOT, []);
if (!files.length) throw new Error("security gate scanned no files");
const js = files.filter((p) => p.endsWith(".js") && !/vendor|katex|three\.min/.test(rel(p)));
const html = files.filter((p) => p.endsWith(".html") && !/legacy\//.test(rel(p)));

for (const p of js) {
  const src = fs.readFileSync(p, "utf8"), page = rel(p);
  const lines = src.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/\beval\s*\(/.test(line) && !/^\s*\/\//.test(line)) add("FAIL", "SEC-EVAL", "eval() in shipped code", page, i + 1);
    if (/\bnew\s+Function\s*\(/.test(line)) add("FAIL", "SEC-FUNCTION", "new Function() in shipped code", page, i + 1);
    if (/\bdocument\.write\s*\(/.test(line)) add("FAIL", "SEC-DOCWRITE", "document.write()", page, i + 1);
    if (/postMessage\s*\([^)]*,\s*["']\*["']\s*\)/.test(line)) add("WARN", "SEC-POSTMSG", "postMessage targetOrigin *", page, i + 1);
    if (/\.innerHTML\s*=/.test(line) && /\+/.test(line)) {
      /* A concatenation often spans several lines; check the whole statement,
         not just the assignment line, so an escaper on the next line counts. */
      let stmt = line;
      for (let j = i; j < Math.min(lines.length, i + 24); j++) {
        if (j > i) stmt += "\n" + lines[j];
        if (/;\s*$/.test(lines[j])) break;
      }
      if (!/\besc\s*\(|\bescape(?:Html|HTML)\s*\(|\bencodeURIComponent\s*\(|\bString\s*\(/.test(stmt)) {
        add("WARN", "SEC-HTML", "innerHTML concatenation without an obvious escaper", page, i + 1);
      }
    }
    if (/addEventListener\s*\(\s*["']message["']/.test(line)) {
      /* The handler can be a named method defined further down (bridge), so
         inspect a wider window. SEC-ORIGIN is a hard failure: a listener with
         no origin check is a command channel, not a cosmetic warning. */
      const win = lines.slice(Math.max(0, i - 1), i + 60).join("\n");
      if (!/\.origin|targetOrigin|origin\s*[!=]==/.test(win)) {
        add("FAIL", "SEC-ORIGIN", "message listener without an origin check nearby", page, i + 1);
      }
    }
  });
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(src)) add("FAIL", "SEC-KEY", "private key material", page);
  if (/\bAKIA[0-9A-Z]{16}\b/.test(src) || /\bsk-[A-Za-z0-9]{20,}\b/.test(src)) add("FAIL", "SEC-TOKEN", "cloud token pattern", page);
  if (/fetch\s*\(\s*["']https?:\/\//.test(src)) add("WARN", "SEC-REMOTE", "hardcoded remote fetch", page);
}
for (const p of html) {
  const src = fs.readFileSync(p, "utf8"), page = rel(p);
  if (!/Content-Security-Policy/i.test(src)) add("FAIL", "SEC-CSP", "no CSP meta", page);
  if (/<script[^>]+src=["']https?:\/\//i.test(src)) add("FAIL", "SEC-REMOTE-SCRIPT", "remote script", page);
  if (/<link[^>]+href=["']http:\/\//i.test(src)) add("FAIL", "SEC-MIXED", "http:// stylesheet", page);
  if (/target=["']_blank["'](?![^>]*rel=["'][^"']*noopener)/i.test(src)) add("WARN", "SEC-BLANK", "target=_blank without noopener", page);
  if (/javascript:/i.test(src)) add("FAIL", "SEC-JSURL", "javascript: URL", page);
}
console.log("U3VE SECURITY CHECK");
console.log(`  shipped js ${js.length} · pages ${html.length} · pass ${pass} · warn ${warn} · fail ${fail}`);
for (const f of findings.filter((x) => x.level !== "PASS")) {
  console.log(`[${f.level}] ${f.code} · ${f.file}${f.line ? ":" + f.line : ""} — ${f.msg}`);
}
if (fail) { console.log("SECURITY CHECK FAILED"); process.exit(1); }
console.log("SECURITY CHECK PASSED · " + warn + " reviewable warning(s)");

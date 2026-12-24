#!/usr/bin/env node
/* v31 §8 DEP-04: one version, everywhere.
   The v30.4 tree shipped version.json release:"v29" next to version:"30.4.0",
   so provenance, the archive name and the live wordmark disagreed. */
"use strict";

const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const json = (rel) => JSON.parse(read(rel));
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail) });

const version = json("version.json");
const full = String(version.version || "");
const [maj, min] = full.split(".");
const short = `${maj}.${min}`;

check("version-semver", /^\d+\.\d+\.\d+$/.test(full), full);
check("release-field", version.release === `v${maj}`, `release=${version.release} expected v${maj}`);

const runtime = read("assets/version.js");
check("runtime-text", new RegExp(`text:\\s*"${short.replace(".", "\\.")}"`).test(runtime), short);
check("runtime-full", new RegExp(`full:\\s*"${full.replace(/\./g, "\\.")}"`).test(runtime), full);

const pkg = json("package.json");
check("package-json", pkg.version === full, pkg.version);
if (fs.existsSync(path.join(ROOT, "s2m_atlas/version.json"))) {
  const engine = json("s2m_atlas/version.json");
  check("engine-version", engine.version === full, engine.version);
}

// Only real carriers count: the page title, the wordmark element and the
// MATHESIS studio label. Decorative strings such as "U3VE v2.0 · SYSTEM" inside
// the stand are content, not a version claim.
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html") && !/-standalone\.html$/.test(f));
const stale = [];
pages.forEach((page) => {
  const text = read(page);
  const seen = new Set();
  for (const m of text.matchAll(/<title>U3VE v(\d+\.\d+)/g)) seen.add(m[1]);
  for (const m of text.matchAll(/U3VE <span>v(\d+\.\d+)<\/span>/g)) seen.add(m[1]);
  for (const m of text.matchAll(/MATHESIS <span>v(\d+)/g)) seen.add(m[1]);
  seen.forEach((v) => { if (v !== short && v !== maj) stale.push(`${page}=${v}`); });
});
check("page-wordmarks", stale.length === 0, stale.slice(0, 4).join(", "));

const standalone = fs.readdirSync(ROOT).filter((f) => /^u3ve-.*-standalone\.html$/.test(f));
const staleArtifacts = standalone.filter((f) => {
  const texts = [...read(f).matchAll(/text: "(\d+\.\d+)"/g)].map((m) => m[1]);
  return !texts.length || texts.some((v) => v !== short);
});
check("standalone-wordmarks", staleArtifacts.length === 0, staleArtifacts.slice(0, 3).join(", "));

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("VERSION PARITY FAILED"); process.exitCode = 1; }
else console.log(`VERSION PARITY PASSED · ${full} (release v${maj})`);

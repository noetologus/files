#!/usr/bin/env node
/* Structural lint for the stand. It is intentionally dependency-free so it can
   run in the packaged deliverable and in CI without an npm install. */
"use strict";
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var cp = require("child_process");

var root = path.resolve(__dirname, "..");
var failures = [];
function fail(msg) { failures.push(msg); console.error("FAIL " + msg); }
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
function exists(rel) { return fs.existsSync(path.join(root, rel)); }
function walk(dir, out) {
  out = out || [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (e) {
    if (e.name === "node_modules" || e.name === ".git" || e.name === "__pycache__" || e.name === "vendor") return;
    var full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out); else out.push(full);
  });
  return out;
}

/* 1. JavaScript syntax */
var jsFiles = walk(path.join(root, "assets")).filter(function (f) { return /\.js$/.test(f); })
  .concat(walk(path.join(root, "tools")).filter(function (f) { return /\.js$/.test(f); }))
  .concat(fs.readdirSync(root).filter(function (f) { return /\.js$/.test(f); }).map(function (f) { return path.join(root, f); }));
jsFiles.forEach(function (file) {
  try { cp.execFileSync(process.execPath, ["--check", file], { stdio: "pipe" }); }
  catch (e) { fail(path.relative(root, file) + " does not parse"); }
});

/* 2. JSON — every committed .json in the tree, not a curated list.

   Why this was widened (measured, not theoretical): a merge of nl-audit-v15 left conflict markers in
   assets-manifest.json and this gate stayed GREEN — it only ever checked universal.config.json and
   manifest.json, so the corruption was caught later by tools/package.py --check, after the commit. The
   generated manifest and the fixtures are load-bearing for the other gates (index-sets, gaps, kernel
   read them from the tree), so an unparseable one must fail as early as an unparseable .js does.
   Skipped: anything under node_modules/.git, and the vendor directory (KaTeX ships its own JSON). */
(function jsonSweep() {
  var SKIP = ["node_modules", ".git", "assets/vendor", ".agent_tmp", "work"];
  var seen = 0;
  (function walk(dir) {
    var ents;
    try { ents = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch (e) { return; }
    ents.forEach(function (ent) {
      var rel = dir ? dir + "/" + ent.name : ent.name;
      if (ent.isDirectory()) { if (!SKIP.some(function (s) { return rel === s || rel.indexOf(s + "/") === 0; })) walk(rel); return; }
      if (!/\.json$/.test(ent.name)) return;
      seen++;
      var text = read(rel);
      try { JSON.parse(text); } catch (e) { fail(rel + " is not valid JSON: " + e.message); return; }
      /* a parsed file can still be a merge conflict that happens to look like JSON; markers never are,
         so this check is cheap and catches the exact shape the commit above took */
      if (/^<{7}\s|^>{7}\s|^={7}$/m.test(text)) fail(rel + " contains unresolved merge markers");
    });
  })("");
  if (!seen) fail("no JSON files found — the sweep is not running");
})();

/* 2b. Unresolved merge markers in ANY tracked-source text file. A conflict commit is the worst kind
   of green: the syntax check passes because the file is not parsed, and the artifact ships broken. */
(function markerSweep() {
  var files = ["index.html", "atlas.html", "synthesis.html", "nexus.html", "mathesis.html", "solver.html",
    "problem.html", "universal-demo.html", "integration-demo.html", "data-demo.html", "tools/gates.sh",
    "tools/package.py", "tools/lint.js", "assets/style.css", "assets/scroll.css"];
  files.forEach(function (rel) {
    if (!exists(rel)) return;
    if (/^<{7}\s|>{7}\s/m.test(read(rel))) fail(rel + " contains unresolved merge markers");
  });
})();

/* 3. Local HTML references */
["index.html", "atlas.html", "universal-demo.html", "integration-demo.html", "data-demo.html", "synthesis.html", "nexus.html", "mathesis.html", "solver.html", "problem.html"].forEach(function (rel) {
  if (!exists(rel)) return;
  var html = read(rel);
  var re = /(?:src|href)="([^"]+)"/g, m;
  while ((m = re.exec(html))) {
    var url = m[1];
    if (/^(https?:|data:|mailto:|about:|#|\/\/)/.test(url)) continue;
    var local = url.split("?")[0].split("#")[0];
    if (!exists(local)) fail(rel + " references missing " + local);
  }
});

/* 4. CSS braces */
["assets/style.css", "assets/themes.css", "assets/synth/synth.css", "assets/nexus/nexus.css",
 "assets/mathesis/mathesis.css", "assets/atlas/atlas.css", "assets/atlas/spec3d.css", "assets/solver/solver.css",
 "assets/problem/problem.css"]
  .filter(function (rel) { return exists(rel); })
  .forEach(function (rel) {
    var css = read(rel).replace(/\/\*[\s\S]*?\*\//g, "");
    var open = (css.match(/{/g) || []).length, close = (css.match(/}/g) || []).length;
    if (open !== close) fail(rel + " braces are unbalanced (" + open + " vs " + close + ")");
    /* @media/@supports/@keyframes nest a rule inside an at-rule, which is legal; a selector nested
       inside a plain declaration block is not. That is how ".synth-small" got swallowed by
       ".synth-diagnosis" in the shipped v14 archive, and no gate noticed: only assets/style.css was
       checked, and only for brace counts. So: strip at-rule blocks first, then demand zero nesting. */
    var stripped = css, guard = 0;
    while (guard++ < 6) {
      var before = stripped;
      stripped = stripped.replace(/@(media|supports|layer|keyframes|-webkit-keyframes)[^{;]*\{(?:[^{}]|\{[^{}]*\})*\}/g, "");
      if (stripped === before) break;
    }
    var m = /\{[^{}]*\{/.exec(stripped);
    if (m) {
      var line = css.slice(0, m.index + 1).split("\n").length;
      fail(rel + ":" + line + " nests a selector inside a rule body: " +
        m[0].slice(0, 24).replace(/\s+/g, " ") + " … " +
        (stripped.slice(m.index, m.index + 90).replace(/\s+/g, " ").slice(0, 90)));
    }
  });

/* 5. i18n parity and HTML keys */
global.window = global;
vm.runInThisContext(read("assets/i18n.js"), { filename: "assets/i18n.js" });
var dict = global.U3VE && global.U3VE.I18N && global.U3VE.I18N.dict;
if (!dict) fail("i18n dictionary did not load");
else {
  var base = Object.keys(dict.en).sort();
  Object.keys(dict).forEach(function (lang) {
    var keys = Object.keys(dict[lang] || {}).sort();
    var missing = base.filter(function (k) { return keys.indexOf(k) < 0; });
    var extra = keys.filter(function (k) { return base.indexOf(k) < 0; });
    if (missing.length) fail("i18n " + lang + " is missing: " + missing.join(", "));
    if (extra.length) fail("i18n " + lang + " has unknown keys: " + extra.join(", "));
  });
  ["index.html", "atlas.html", "integration-demo.html", "universal-demo.html"].forEach(function (page) {
    var html = read(page);
    var re = /data-i18n(?:-placeholder|-aria|-title)?="([^"]+)"/g, m, used = {};
    while ((m = re.exec(html))) used[m[1]] = 1;
    Object.keys(used).forEach(function (k) { if (!dict.en[k]) fail(page + " uses unknown i18n key " + k); });
  });
}

/* 6. Version consistency.
   The authority is NAME in tools/package.py, not a literal in this file: hardcoding the
   expected version here meant that bumping the package without bumping the pages (or vice
   versa) turned green red and, worse, that a bump required editing the gate itself.
   Observed 2026-12-14: only package.py was moved to v17, and lint reported
   "package is u3ve-model-stand-v17 but pages are U3VE v16". tools/set_version.py exists to
   make the whole sweep atomic; this block only verifies the result. */
var pack = read("tools/package.py");
var pkgName = /NAME = "u3ve-model-stand-v(\d+)"/.exec(pack);
var pkgVer = /VERSION = "(\d+\.\d+)"/.exec(pack);
if (!pkgName || !pkgVer) fail("package version is missing from tools/package.py");
else if (pkgName[1] !== pkgVer[1].split(".")[0]) fail("package NAME v" + pkgName[1] + " contradicts VERSION " + pkgVer[1]);
else {
  /* Полная версия берётся из VERSION, а не сочиняется из мажора: иначе минорный
     религ (17.1) физически не проходит гейт, и единственная «починка» — откатить минор. */
  var want = pkgVer[1];
  var index = read("index.html");
  if (index.indexOf("U3VE <span>v" + want + "</span>") < 0) fail("index.html wordmark is not v" + want);
  if (index.indexOf("U3VE v" + want + " · universal runtime") < 0) fail("index.html footer is not v" + want);
  ["synthesis.html", "nexus.html"].forEach(function (page) {
    if (read(page).indexOf(want) < 0) fail(page + " does not carry v" + want);
  });
  /* MATHESIS prints an integer wordmark; it shipped as "MATHESIS v15" inside a v17 stand */
  var mth = ((/MATHESIS <span>v(\d+)/).exec(read("mathesis.html")) || [])[1];
  if (mth !== pkgName[1]) fail("mathesis.html wordmark is v" + mth + ", stand is v" + pkgName[1]);
  var app = read("assets/app.js");
  if (app.indexOf('version: "' + want + '"') < 0) fail("app ready payload is not v" + want);
  if (app.indexOf('generatedBy: "U3VE v' + want + '"') < 0) fail("app provenance is not v" + want);
  if (app.indexOf('runtime: "u3ve/' + want + '"') < 0) fail("app runtime tag is not v" + want);
  var bridge = read("assets/integration/u3ve-bridge.js");
  if (bridge.indexOf('var VERSION = "' + want + '"') < 0) fail("bridge version is not v" + want);
  var universal = read("assets/integration/u3ve-universal.js");
  if (universal.indexOf('version: "' + want + '"') < 0) fail("universal version is not v" + want);
  /* 29 locales repeat the footer; a partial sweep is the classic defect, so count them */
  var i18n = read("assets/i18n.js");
  var stamps = (i18n.match(/"footer\.text":"U3VE v[0-9.]+/g) || []).length;
  var current = i18n.split('"footer.text":"U3VE v' + want).length - 1;
  if (stamps && current !== stamps)
    fail("i18n footer carries v" + want + " in " + current + " of " + stamps + " locales");
}
var themes = read("assets/themes.css");
if ((themes.match(/:root\[data-theme="/g) || []).length !== 9 || themes.indexOf("--bg:#071018") < 0) fail("themes.css must define the midnight base plus 9 themed variants");
["index.html", "atlas.html", "integration-demo.html", "universal-demo.html", "synthesis.html", "nexus.html", "mathesis.html", "solver.html", "problem.html"].forEach(function (page) {
  if (read(page).indexOf("data-theme-select") < 0) fail(page + " has no theme selector");
});
if (read("assets/theme.js").indexOf('id: "neon-magenta"') < 0) fail("theme.js is missing neon themes");
if (read("assets/theme-boot.js").indexOf('"lilac"') < 0) fail("theme-boot.js is missing light themes");
["index.html", "atlas.html", "data-demo.html", "integration-demo.html", "universal-demo.html", "synthesis.html", "nexus.html", "mathesis.html", "solver.html", "problem.html"].forEach(function (page) {
  if (read(page).indexOf("Content-Security-Policy") < 0) fail(page + " has no Content-Security-Policy");
});

/* 7. No dynamic code execution in the shipped app (vendor is excluded above). */
["assets/app.js", "assets/engine/runtime-sim.js", "assets/engine/runtime2.js", "assets/models/catalog.js"].forEach(function (rel) {
  var code = read(rel);
  if (/\beval\s*\(/.test(code) || /new\s+Function\s*\(/.test(code)) fail(rel + " uses eval/new Function");
});

if (failures.length) {
  console.error("\n" + failures.length + " lint failure(s)");
  process.exit(1);
}
console.log("LINT PASSED · syntax, JSON, HTML refs, CSS, i18n, versions, code execution");

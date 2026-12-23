#!/usr/bin/env node
/* Deploy manifest gate: every local <script src> and <link href> in the served
   tree must exist, and a ?v= token must describe the bytes the server answers
   with. The v29.7 release failed exactly here: mathesis.html referenced
   llm-client.js/llm-ui.js, the deployed tree did not carry them, and the panel
   stayed empty. A link check is cheap; a silent 404 is not.

   Usage: node tools/deploy-check.js [dir]   (default: dist)
*/
"use strict";
var fs = require("fs");
var path = require("path");
var crypto = require("crypto");

var ROOT = path.resolve(__dirname, "..");
var args = process.argv.slice(2);
var LIVE = null;
for (var ai = 0; ai < args.length; ai++) {
  if (args[ai] === "--live") { LIVE = args[++ai] || null; }
}
var DIR = path.resolve(ROOT, args.filter(function (a, i) { return a !== "--live" && args[i - 1] !== "--live"; })[0] || "dist");
var TOKEN_LEN = 10;
var REF = /\b(?:src|href)=["']([^"']+)["']/g;
var EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|data:)/i;
var problems = [];
var checked = 0;

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
    var p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (ent.isFile() && /\.html$/i.test(ent.name)) out.push(p);
  });
  return out;
}
function rel(p) { return path.relative(DIR, p).replace(/\\/g, "/"); }
function token(p) { return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex").slice(0, TOKEN_LEN); }
function fail(where, message) { problems.push(where + ": " + message); }

if (!fs.existsSync(DIR) || !fs.statSync(DIR).isDirectory()) {
  console.error("[FAIL] deploy tree not found: " + DIR);
  process.exit(1);
}

var pages = walk(DIR, []);
if (!pages.length) fail(rel(DIR), "no HTML pages in the deploy tree");

pages.forEach(function (page) {
  var html = fs.readFileSync(page, "utf8");
  var m;
  REF.lastIndex = 0;
  while ((m = REF.exec(html))) {
    var ref = m[1].trim();
    if (!ref || EXTERNAL.test(ref)) continue;
    if (ref.charAt(0) === "/") continue; // absolute API path, resolved by the browser
    var q = ref.split("?")[0].split("#")[0];
    if (!q || /\/$/.test(q)) continue;
    var target = path.resolve(page, "..", q);
    checked++;
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      fail(rel(page), "missing local asset " + ref);
      continue;
    }
    /* Pages are served no-cache and carry cross-page ?v= for historical
       reasons; only asset bytes are content-addressed. */
    var version = /[?&]v=([0-9A-Za-z]+)/.exec(ref);
    if (version && !/\.html$/i.test(q) && version[1] !== token(target)) {
      fail(rel(page), ref + " has ?v=" + version[1] + " but the file is " + token(target));
    }
    var mode = fs.statSync(target).mode & 0o777;
    if ((mode & 0o444) !== 0o444) fail(rel(page), q + " is not world-readable (" + mode.toString(8) + ")");
  }
});

/* The connector is the feature this gate was written for: prove all three
   files travel with the site, not just the two the page names. */
["assets/mathesis/llm-client.js", "assets/mathesis/llm-ui.js", "llm-selftest.html"].forEach(function (p) {
  var f = path.join(DIR, p);
  if (!fs.existsSync(f)) fail("deploy tree", "LLM connector file is not shipped: " + p);
  else {
    var mode = fs.statSync(f).mode & 0o777;
    if ((mode & 0o444) !== 0o444) fail("deploy tree", p + " is not world-readable (" + mode.toString(8) + ")");
  }
});

var manifestPath = path.join(DIR, "deploy-manifest.json");
if (!fs.existsSync(manifestPath)) fail("deploy tree", "deploy-manifest.json is missing");
else {
  var manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); }
  catch (e) { fail("deploy-manifest.json", "unreadable (" + e.message + ")"); manifest = null; }
  if (manifest) {
    var listed = manifest.sha256 || {};
    Object.keys(listed).forEach(function (p) {
      var f = path.join(DIR, p);
      if (!fs.existsSync(f)) { fail("deploy-manifest.json", "lists " + p + " which is not in the tree"); return; }
      if (token(f) !== String(listed[p]).slice(0, TOKEN_LEN)) fail("deploy-manifest.json", p + " hash does not match the file");
    });
    var onDisk = [];
    (function all(dir) {
      fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
        var p = path.join(dir, ent.name);
        if (ent.isDirectory()) all(p);
        else if (ent.isFile() && ent.name !== "deploy-manifest.json") onDisk.push(rel(p));
      });
    })(DIR);
    onDisk.forEach(function (p) { if (!Object.prototype.hasOwnProperty.call(listed, p)) fail("deploy-manifest.json", "does not list " + p); });
    if (manifest.tree && manifest.tree !== "dist") fail("deploy-manifest.json", "tree is " + manifest.tree + ", expected dist");
  }
}

function finish() {
  if (problems.length) {
    problems.forEach(function (p) { console.log("[FAIL] " + p); });
    console.log("DEPLOY CHECK FAILED - " + problems.length + " problem(s)");
    process.exit(1);
  }
  console.log("DEPLOY CHECK PASSED · " + checked + " local references, " + pages.length + " page(s), manifest complete" + (LIVE ? ", live parity" : ""));
}

async function liveCheck(base) {
  if (typeof fetch !== "function") { fail("live", "Node has no fetch(); use Node 18+"); return; }
  var root = String(base).replace(/\/+$/, "") + "/";
  var wanted = new Set();
  pages.forEach(function (page) {
    var html = fs.readFileSync(page, "utf8");
    var m; REF.lastIndex = 0;
    while ((m = REF.exec(html))) {
      var ref = m[1].trim();
      if (!ref || EXTERNAL.test(ref) || ref.charAt(0) === "/") continue;
      var q = ref.split("?")[0].split("#")[0];
      if (!q || /\/$/.test(q)) continue;
      var relPath = path.relative(DIR, path.resolve(page, "..", q)).replace(/\\/g, "/");
      if (!relPath.startsWith("..")) wanted.add(relPath);
    }
  });
  wanted.add("deploy-manifest.json");
  for (var relPath of wanted) {
    var url = root + relPath.split("/").map(encodeURIComponent).join("/");
    try {
      var res = await fetch(url, { redirect: "follow" });
      if (res.status !== 200) { fail("live", url + " answered HTTP " + res.status); continue; }
      var buf = Buffer.from(await res.arrayBuffer());
      var local = path.join(DIR, relPath);
      if (fs.existsSync(local) && crypto.createHash("sha256").update(buf).digest("hex") !== crypto.createHash("sha256").update(fs.readFileSync(local)).digest("hex")) {
        fail("live", url + " bytes differ from the deploy tree");
      }
    } catch (e) { fail("live", url + " failed: " + (e && e.message || e)); }
  }
}

(async function () {
  if (LIVE) await liveCheck(LIVE);
  finish();
})();

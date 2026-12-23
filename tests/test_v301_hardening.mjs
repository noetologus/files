/* v30.1 release hardening: the deployment, visibility and LLM doctor claims
   are checked as one contract instead of being inferred from prose. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
let passed = 0;
function check(name, fn) { fn(); passed++; console.log("  ok " + name); }
function run(rel) { return execFileSync(process.execPath, [resolve(root, rel)], { cwd: root, encoding: "utf8" }); }
function runPy(rel) { return execFileSync("python3", [resolve(root, rel)], { cwd: root, encoding: "utf8" }); }

check("deploy tree passes", () => assert.match(run("tools/deploy-check.js"), /DEPLOY CHECK PASSED/));
check("architecture deps pass", () => assert.match(run("tools/arch-deps.js"), /ARCH DEPS PASSED/));
check("no import cycles", () => assert.match(run("tools/arch-cycles.js"), /ARCH CYCLES PASSED/));
check("no token-shaped secrets", () => assert.match(run("tools/secret-scan.js"), /SECRET SCAN PASSED/));
check("wrapper LOC budget", () => assert.match(run("tools/loc-budget.js"), /LOC BUDGET PASSED/));
check("root and dist manifests are identical", () => {
  assert.equal(readFileSync(resolve(root, "deploy-manifest.json"), "utf8"), readFileSync(resolve(root, "dist/deploy-manifest.json"), "utf8"));
});
check("manifest names its tree and hashes the Workbench stylesheet", () => {
  const manifest = JSON.parse(readFileSync(resolve(root, "deploy-manifest.json"), "utf8"));
  assert.equal(manifest.tree, "dist");
  assert.match(manifest.sha256["workbench.html"], /^[0-9a-f]{64}$/);
  assert.match(manifest.sha256["assets/workbench.css"], /^[0-9a-f]{64}$/);
});
check("archives carry a complete dist and Workbench", () => assert.match(runPy("tools/archive-check.py"), /ARCHIVE CHECK PASSED/));
const workbench = ["shell", "journal", "store", "gates", "aggregate", "xray", "reactive", "worker", "hash", "migrate", "report", "refine", "lib/ast", "lib/graph"];
check("dist carries every Workbench module", () => {
  for (const name of workbench) assert.ok(existsSync(resolve(root, "dist/assets", name + ".js")), name);
  assert.ok(existsSync(resolve(root, "dist/workbench.html")));
  assert.ok(existsSync(resolve(root, "dist/assets/workbench.css")));
});
check("every studio links to Workbench", () => {
  for (const page of ["index.html", "synthesis.html", "mathesis.html", "solver.html", "nexus.html", "atlas.html"]) {
    assert.match(readFileSync(resolve(root, page), "utf8"), /workbench\.html/, page);
  }
});
check("LLM UI exposes an inline doctor", () => {
  const ui = readFileSync(resolve(root, "assets/mathesis/llm-ui.js"), "utf8");
  assert.match(ui, /function diagnose\s*\(/);
  assert.match(ui, /LLM-PNA/);
  assert.match(readFileSync(resolve(root, "mathesis.html"), "utf8"), /id="mg-llm-diagnose"/);
});
console.log(`V30.1 HARDENING · ${passed} checks passed`);

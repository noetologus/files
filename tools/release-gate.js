#!/usr/bin/env node
/* RELEASE-RED-GATE / RELEASE-NO-PROOF · one path to a release, and it is green.
 *
 * v32.2 shipped with `pre-release` red: the gate detected the defect and the
 * archive was built anyway. The lesson is not "write more gates" but "make the
 * archive depend on the gates". This tool is that dependency:
 *
 *   - it aggregates the suite report and the strict checks the suite does not
 *     own (crawl target, dist parity, complexity ratchet, completeness, tree);
 *   - it writes artifacts/release-proof.json with a token over every verdict,
 *     the commit and the dist hash;
 *   - build-release.py refuses to build without a token that still matches.
 *
 * A red gate cannot be bypassed by running the build script directly, because
 * the build script is the thing that checks.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const ARTIFACTS = path.join(ROOT, "artifacts");
const PROOF = path.join(ARTIFACTS, "release-proof.json");
const args = process.argv.slice(2);
const REUSE = args.includes("--reuse");
const SELF = new Set(["pre-release", "checkpoint", "release-gate"]);

const checks = [];
function record(name, ok, detail, code) {
  checks.push({ name, status: ok ? "PASS" : "FAIL", detail: String(detail || "").slice(0, 300), code: ok ? null : code || null });
  return ok;
}

function run(name, cmd, argv, code) {
  try {
    const out = execFileSync(cmd, argv, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const tail = out.trim().split("\n").pop();
    return record(name, true, tail);
  } catch (error) {
    const out = String(error.stdout || "") + String(error.stderr || "");
    const tail = out.trim().split("\n").filter(Boolean).pop() || error.message;
    return record(name, false, tail, code);
  }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

/* The page set belongs to the product, not to the run: an artefact written before
   the crawler recorded `pagesRequested` still has to be judged against every page
   the crawler is meant to open. Read the default from its source, one owner. */
function crawlerPages() {
  try {
    const src = fs.readFileSync(path.join(ROOT, "tools", "dead-node-crawl.py"), "utf8");
    const m = src.match(/U3VE_CRAWL_PAGES",\s*"([^"]+)"/);
    return m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
  } catch { return []; }
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/* 1. The suite itself. Re-running is the honest default; --reuse exists for a
 *    second look at a report that was produced moments ago by this tree. */
if (!REUSE) {
  console.log("· running the gate suite (this is the long step)");
  run("gates-suite", "bash", [path.join(ROOT, "tools", "gates.sh")], "RELEASE-RED-GATE");
} else {
  record("gates-suite", true, "reused artifacts/gates-report.json");
}

const report = readJson(path.join(ARTIFACTS, "gates-report.json"));
if (!report) {
  record("gates-report", false, "artifacts/gates-report.json is missing", "RELEASE-RED-GATE");
} else {
  /* A report older than the newest source file proves nothing about this tree.
     Commit time is the wrong clock: the run writes its own artefacts, and the
     commit that stores them lands seconds after the report. File mtimes are the
     real question — did any input change after the suite looked at it? */
  let newest = 0;
  try {
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
    for (const rel of tracked) {
      /* Evidence and prose are not gate inputs: a screenshot, a report or a
         release note cannot change a verdict. Code, assets and tools can. */
      if (rel.startsWith("artifacts/") || rel.startsWith("ui-audit-v9/") || rel.startsWith("dist/")) continue;
      if (rel.endsWith(".md")) continue;
      /* deploy-manifest.json is written by deploy-site.py on every build. */
      if (rel === "deploy-manifest.json") continue;
      try { newest = Math.max(newest, fs.statSync(path.join(ROOT, rel)).mtimeMs / 1000); } catch { /* deleted since */ }
    }
  } catch { newest = 0; }
  const reported = Date.parse(report.at || "") / 1000;
  record("gates-report-fresh", !newest || reported >= newest,
    `report ${report.at || "undated"} vs newest source ${newest ? new Date(newest * 1000).toISOString() : "unknown"}`,
    "RELEASE-RED-GATE");
  const failed = (report.gates || []).filter((g) => g.status !== "PASS" && !SELF.has(g.gate)).map((g) => g.gate);
  const skipped = (report.gates || []).filter((g) => g.status === "SKIP" || g.skipped).map((g) => g.gate);
  record("gates-report", failed.length === 0 && Number(report.skipped || 0) === 0,
    failed.length ? `failed: ${failed.join(", ")}` : `${(report.gates || []).length} gates, 0 failed, ${skipped.length} skipped`,
    "RELEASE-RED-GATE");
}

/* 2. The crawl must have clicked everything, not "everything it managed". */
const crawl = readJson(path.join(ARTIFACTS, "ui-crawl.json"));
if (!crawl) {
  record("crawl-target", false, "artifacts/ui-crawl.json is missing", "CRAWL-BELOW-TARGET");
} else {
  const act = crawl.actionable || {};
  const btn = crawl.buttons || {};
  const coverage = Number(act.coverage || 0);
  const buttons = Number(btn.coverage || 0);
  const uncoveredButtons = (btn.total || 0) - (btn.clicked || 0);
  /* The aggregate is a sum over the rows that are present. A run scoped to one
     page can therefore read 100% while the rest were never opened, so the
     artefact has to say it covered every requested page before the sums count. */
  const expected = Array.isArray(crawl.pagesRequested) && crawl.pagesRequested.length
    ? crawl.pagesRequested : crawlerPages();
  const seen = new Set((crawl.pages || []).map((p) => p.page));
  const missing = expected.filter((p) => !seen.has(p));
  record("crawl-pages-complete", expected.length > 0 && missing.length === 0 && crawl.complete !== false,
    missing.length ? `missing pages: ${missing.join(", ")}`
      : expected.length ? `${seen.size}/${expected.length} pages crawled`
        : "no page list to verify against",
    "CRAWL-INCOMPLETE");
  record("crawl-actionable-target", coverage >= 0.98,
    `${(coverage * 100).toFixed(1)}% of ${act.total || 0} actionable (target 98%)`, "CRAWL-BELOW-TARGET");
  record("crawl-buttons-target", buttons >= 1.0,
    `${(buttons * 100).toFixed(1)}% of ${btn.total || 0} buttons, ${uncoveredButtons} unexercised (target 100%)`,
    "CRAWL-UNCOVERED-BUTTON");
  record("crawl-live-nodes", !(crawl.dead || []).length && !(crawl.console || []).length && !(crawl.failedRequests || []).length,
    `dead ${(crawl.dead || []).length}, console ${(crawl.console || []).length}, failed requests ${(crawl.failedRequests || []).length}`,
    "DEAD-CONTROL");
  record("crawl-not-shallow", !(crawl.shallow || []).length, `shallow: ${(crawl.shallow || []).join(", ") || "none"}`);
}

/* 3. The checks the suite does not own yet. */
run("dist-parity", "node", [path.join(ROOT, "tools", "dist-parity.js")], "DIST-STALE");
run("complexity-ratchet", "node", [path.join(ROOT, "tools", "complexity-ratchet.js")], "COMPLEXITY-RATCHET");
run("completeness", "node", [path.join(ROOT, "tools", "completeness-gate.js")], "COMPLETENESS-UNTRACED");
run("checkpoint", "bash", [path.join(ROOT, "tools", "checkpoint-gate.sh")], "RELEASE-RED-GATE");

/* 4. The proof. A token binds the verdicts to this commit and this dist. */
let commit = "";
try { commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(); } catch { commit = "unknown"; }
const distManifest = path.join(ROOT, "dist", "deploy-manifest.json");
const distHash = fs.existsSync(distManifest) ? sha256File(distManifest) : "no-dist";

const allGreen = checks.every((c) => c.status === "PASS");
const token = crypto.createHash("sha256")
  .update(JSON.stringify({ checks: checks.map((c) => `${c.name}:${c.status}`), commit, distHash }))
  .digest("hex");

const proof = {
  schema: "u3ve.release-proof/1.0",
  at: new Date().toISOString(),
  commit,
  distHash,
  allGreen,
  checks,
  failed: checks.filter((c) => c.status !== "PASS").map((c) => c.name),
  crawl: crawl ? { actionable: (crawl.actionable || {}).coverage, buttons: (crawl.buttons || {}).coverage } : null,
  token
};
fs.mkdirSync(ARTIFACTS, { recursive: true });
fs.writeFileSync(PROOF, JSON.stringify(proof, null, 2) + "\n");

for (const check of checks) {
  console.log(`${check.status === "PASS" ? "[PASS]" : "[FAIL]"} ${check.name} · ${check.detail}`);
}
console.log(`RELEASE GATE ${allGreen ? "GREEN" : "RED"} · ${checks.filter((c) => c.status === "PASS").length}/${checks.length} · `
  + `proof ${token.slice(0, 12)} · ${path.relative(ROOT, PROOF)}`);
if (!allGreen) {
  console.log(`[RELEASE-RED-GATE] no archive may be built from this tree: ${proof.failed.join(", ")}`);
  process.exit(1);
}

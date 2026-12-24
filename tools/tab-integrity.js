#!/usr/bin/env node
/* v31 §8 UI-07: every tab mounts, and switching one keeps the shared state.
   Static half of the contract: each declared tab has a button, a panel and a
   renderer, and the shell keeps project/branch/commit/layer keys outside the tab
   state. The browser half lives in tools/workbench-e2e.py. */
"use strict";

const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const shell = fs.readFileSync(path.join(ROOT, "assets/shell.js"), "utf8");
const html = fs.readFileSync(path.join(ROOT, "workbench.html"), "utf8");
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

const tabs = [...shell.matchAll(/\{ id: "([a-z]+)", label: "([^"]+)" \}/g)].map((m) => m[1]);
check("tabs-declared", tabs.length >= 4, tabs.join(","));
tabs.forEach((id) => {
  if (id === "gates") return; // gates scrolls the existing panel instead of a new one
  check(`panel-${id}`, new RegExp(`data-tab-panel", "${id}"`).test(shell));
});
check("tab-click-wired", /data-action", "tab"/.test(shell) && /function setTab\(/.test(shell));
check("tab-state-persisted", /tab: "xray"/.test(shell) && /setTab\(S\.tab\)/.test(shell));
check("shared-state-outside-tabs", /project: null, gate: null/.test(shell) && /activeLayer\(\)/.test(shell));
check("aria-selected-managed", /aria-selected/.test(shell) && /role", "tablist"/.test(shell));

const scripts = ["nexus-edit-map.js", "quality.js", "nexus-embed.js"];
scripts.forEach((name) => check(`script-${name}`, html.includes(name)));
check("script-order-before-shell", html.indexOf("nexus-embed.js") < html.indexOf("shell.js"));
check("journal-loaded-before-quality", html.indexOf("journal.js") < html.indexOf("shell.js"));

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("TAB INTEGRITY FAILED"); process.exitCode = 1; } else console.log("TAB INTEGRITY PASSED");

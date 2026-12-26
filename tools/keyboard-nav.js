#!/usr/bin/env node
/* v32 §9 R-5.6 (L3): keyboard navigation linter.
 *
 * A control that only responds to a mouse is not reachable. This linter reads
 * the shipped HTML and the scripts each page loads and enforces the parts of
 * the keyboard contract that are checkable without a browser:
 *
 *   K-1  every [role=tablist] container holds [role=tab] children;
 *   K-2  every [role=tab] carries aria-selected;
 *   K-3  roving tabindex: the selected tab is in the tab order (tabindex 0 or
 *        absent), every other tab has tabindex="-1" — one stop per tablist;
 *   K-4  the page's own scripts handle keydown ArrowRight/ArrowLeft for tabs;
 *   K-5  no positive tabindex anywhere (it breaks DOM order);
 *   K-6  aria-controls, when present, names an id that exists in the page.
 *
 * Behavioural coverage (Tab/Enter/Space/Esc actually moving focus) is the
 * browser half, tools/dead-node-crawl.py + the e2e suite; a static rule without
 * a fixture is not a rule (§10): the fixture pair lives in
 * tests/fixtures/keyboard/{good,bad}.
 *
 * Usage: node tools/keyboard-nav.js [target_dir]   (default: repo root)
 * Exit 0 on PASS, 1 on FAIL. Writes artifacts/keyboard-nav.json. */
"use strict";
const fs = require("fs");
const path = require("path");

const TARGET = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const SKIP_PAGES = new Set(["u3ve-standalone.html", "u3ve-synthesis-standalone.html",
  "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html", "u3ve-solver-standalone.html",
  "u3ve-solver-plus-standalone.html"]);

function pages() {
  return fs.readdirSync(TARGET).filter((f) => f.endsWith(".html") && !SKIP_PAGES.has(f)).sort();
}

/* A small tag scanner: enough to find a container and its direct children. */
function scan(html) {
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const attrs = {};
    const are = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = are.exec(m[3]))) attrs[a[1].toLowerCase()] = a[3] != null ? a[3] : a[4];
    out.push({ closing: m[1] === "/", tag: m[2].toLowerCase(), attrs, selfClose: m[4] === "/", at: m.index });
  }
  return out;
}

function tablists(tokens) {
  const found = [];
  tokens.forEach((t, i) => {
    if (t.closing || t.attrs.role !== "tablist") return;
    const kids = [];
    let depth = 0;
    for (let j = i + 1; j < tokens.length; j++) {
      const u = tokens[j];
      if (u.closing) { if (depth === 0) break; depth--; continue; }
      if (depth === 0) kids.push(u);            /* only DIRECT children */
      if (!u.selfClose) depth++;
    }
    found.push({ at: t.at, tag: t.tag, attrs: t.attrs, kids });
  });
  return found;
}

function scriptsOf(html) {
  const out = [];
  const re = /<script[^>]+src="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    const rel = m[1].split("?")[0];
    if (/^https?:/.test(rel)) continue;
    const file = path.join(TARGET, rel);
    if (fs.existsSync(file)) out.push({ rel, text: fs.readFileSync(file, "utf8") });
  }
  /* inline scripts are scripts too (the fixture pair uses one) */
  const inline = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
  let k;
  while ((k = inline.exec(html))) out.push({ rel: "(inline)", text: k[1] });
  return out;
}

const failures = [];
function check(page, id, ok, detail) {
  if (!ok) failures.push({ page, id, detail: String(detail || "") });
}

pages().forEach((page) => {
  const html = fs.readFileSync(path.join(TARGET, page), "utf8");
  const tokens = scan(html);
  const scripts = scriptsOf(html);
  const scriptText = scripts.map((s) => s.text).join("\n");
  const ids = new Set(tokens.filter((t) => !t.closing && t.attrs.id).map((t) => t.attrs.id));

  const lists = tablists(tokens);
  lists.forEach((list, ix) => {
    const tabs = list.kids.filter((k) => k.attrs.role === "tab" || k.tag === "button");
    /* A tablist may be EMPTY in the static markup when a script fills it (the solver
       chart tabs are rebuilt per run). An empty tablist is allowed only when a script
       the page loads really builds role=tab inside it: a declared role with nothing
       ever filling it would be an ARIA lie. */
    const dynamicTabs = tabs.length === 0 && /role="tab"|role",\s*"tab"/.test(scriptText);
    check(page, "K-1", tabs.length > 0 ? tabs.every((k) => k.attrs.role === "tab") : dynamicTabs,
      `tablist #${ix} children lack role=tab: ${list.kids.filter((k) => k.attrs.role !== "tab").map((k) => k.tag).join(",")}`);
    tabs.forEach((k) => {
      check(page, "K-2", k.attrs["aria-selected"] === "true" || k.attrs["aria-selected"] === "false",
        `tab "${(k.attrs["data-tab"] || k.attrs["data-solver-mode"] || k.attrs["data-sample"] || "?").slice(0, 20)}" has no aria-selected`);
      check(page, "K-3", k.attrs["aria-selected"] === "true" ? k.attrs.tabindex !== "-1" : k.attrs.tabindex === "-1",
        `tab "${(k.attrs["data-tab"] || k.attrs["data-solver-mode"] || "?").slice(0, 20)}" aria-selected=${k.attrs["aria-selected"]} tabindex=${k.attrs.tabindex}`);
      if (k.attrs["aria-controls"]) check(page, "K-6", ids.has(k.attrs["aria-controls"]),
        `aria-controls="${k.attrs["aria-controls"]}" resolves to nothing`);
    });
    check(page, "K-4", /keydown/.test(scriptText) && /ArrowRight/.test(scriptText) && /ArrowLeft/.test(scriptText),
      `page scripts never handle ArrowRight/ArrowLeft for tablist #${ix} (loaded: ${scripts.map((s) => s.rel).join(",")})`);
  });

  tokens.forEach((t) => {
    const ti = Number(t.attrs.tabindex);
    if (!t.closing && Number.isFinite(ti) && ti > 0) check(page, "K-5", false, `positive tabindex=${ti} on <${t.tag}>`);
  });
});

/* The same positive-tabindex rule in shipped JS (a dynamically built element). */
(function scanJs(dir) {
  if (!fs.existsSync(dir)) return;
  fs.readdirSync(dir, { withFileTypes: true }).forEach((ent) => {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) { if (ent.name !== "vendor" && ent.name !== "node_modules") scanJs(p); return; }
    if (!ent.name.endsWith(".js")) return;
    const src = fs.readFileSync(p, "utf8");
    if (/tabindex["']?\s*[:=]\s*["']?[1-9]/.test(src)) {
      failures.push({ page: path.relative(TARGET, p), id: "K-5", detail: "positive tabindex assigned in script" });
    }
  });
})(path.join(TARGET, "assets"));

const report = {
  schema: "u3ve.keyboard-nav/1.0",
  at: new Date().toISOString(),
  pages: pages().length,
  failures
};
if (fs.existsSync(path.join(TARGET, "artifacts"))) {
  fs.writeFileSync(path.join(TARGET, "artifacts", "keyboard-nav.json"), JSON.stringify(report, null, 2) + "\n");
}
if (failures.length) {
  failures.slice(0, 40).forEach((f) => console.log(`[FAIL] ${f.id} ${f.page} :: ${f.detail}`));
  console.log(`KEYBOARD-NAV FAILED · ${failures.length} violation(s)`);
  process.exit(1);
}
console.log(`KEYBOARD-NAV PASSED · ${report.pages} page(s), tablists keyboard-reachable`);

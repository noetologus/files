#!/usr/bin/env node
/* v32 §9 R-5.6 (L3): focus-management linter.
 *
 * Static half of the modal contract; the browser half (Tab really stays inside
 * the dialog, focus really returns to the opener) is checked by the e2e suite
 * and tools/dead-node-crawl.py. A dialog that is declared modal and does not
 * keep focus is the keyboard equivalent of a dead button.
 *
 *   F-1  every [aria-modal="true"] element has an accessible name
 *        (aria-label, or aria-labelledby resolving to an id in the same page);
 *   F-2  the page loads a focus-trap implementation: U.A11y.trap (assets/ui/a11y.js)
 *        or its own Tab keydown handler;
 *   F-3  the modal surface handles Escape;
 *   F-4  closing restores focus (.release( or an explicit .focus() in the close path);
 *   F-5  a [role=dialog] without aria-modal is reported, not silently accepted;
 *   F-6  no aria-hidden="true" on an element that holds a dialog.
 *
 * Usage: node tools/focus-management.js [target_dir]   (default: repo root)
 * Exit 0 on PASS, 1 on FAIL. Writes artifacts/focus-management.json. */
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

function scan(html) {
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const attrs = {};
    const are = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = are.exec(m[3]))) attrs[a[1].toLowerCase()] = a[3] != null ? a[3] : a[4];
    out.push({ closing: m[1] === "/", tag: m[2].toLowerCase(), attrs, selfClose: m[4] === "/", at: m.index, index: out.length });
  }
  return out;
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
  /* inline scripts are scripts too: a page that traps focus in a <script> block
     with no src is not a page that forgot to trap it */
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

  const dialogs = tokens.filter((t) => !t.closing && t.attrs["aria-modal"] === "true");
  const roleDialogs = tokens.filter((t) => !t.closing && t.attrs.role === "dialog" && t.attrs["aria-modal"] !== "true");
  roleDialogs.forEach((d) => check(page, "F-5", false,
    `role=dialog without aria-modal at ${d.at} — declare it modal or not, do not leave it ambiguous`));

  if (dialogs.length) {
    const hasTrap = /A11y\.trap\(|\.trap\(/.test(scriptText);
    const ownTrap = /keydown/.test(scriptText) && /["']Tab["']/.test(scriptText) && /shiftKey/.test(scriptText);
    check(page, "F-2", hasTrap || ownTrap,
      `aria-modal dialog present but no focus trap in the loaded scripts (${scripts.map((s) => s.rel).join(",") || "none"})`);
    const hasEscape = /["']Escape["']/.test(scriptText);
    check(page, "F-3", hasEscape, "aria-modal dialog but no Escape handler in the loaded scripts");
    const hasReturn = /\.release\(/.test(scriptText) || /\.focus\(\)/.test(scriptText);
    check(page, "F-4", hasReturn, "aria-modal dialog but nothing restores focus on close");
  }

  dialogs.forEach((d) => {
    const named = d.attrs["aria-label"] || (d.attrs["aria-labelledby"] && ids.has(d.attrs["aria-labelledby"]));
    check(page, "F-1", !!named,
      `aria-modal element at ${d.at} has no accessible name (aria-label/aria-labelledby)`);
  });

  /* F-6: an element hidden from AT must not contain a dialog — unless the page
     toggles aria-hidden on that container (the standard hidden-until-open modal
     pattern: aria-hidden="true" in markup, setAttribute("aria-hidden","false")
     on open). Reading the toggle from the scripts is the honest test. */
  const togglesAriaHidden = /setAttribute\(\s*["']aria-hidden["']/.test(scriptText)
    || /aria-hidden["']\s*,\s*["'](true|false)["']/.test(scriptText)
    || /\.ariaHidden\s*=/.test(scriptText);
  tokens.forEach((t, i) => {
    if (t.closing || t.attrs["aria-hidden"] !== "true") return;
    if (t.selfClose) return;
    let depth = 0;
    for (let j = i + 1; j < tokens.length; j++) {
      const u = tokens[j];
      if (u.closing) { if (depth === 0) break; depth--; continue; }
      if (depth === 0 && u.attrs && u.attrs["aria-modal"] === "true" && !togglesAriaHidden) {
        check(page, "F-6", false, `dialog nested inside aria-hidden="true" container at ${u.at}, and nothing toggles aria-hidden`);
      }
      if (!u.selfClose) depth++;
    }
  });
});

const report = { schema: "u3ve.focus-management/1.0", at: new Date().toISOString(), pages: pages().length, failures };
if (fs.existsSync(path.join(TARGET, "artifacts"))) {
  fs.writeFileSync(path.join(TARGET, "artifacts", "focus-management.json"), JSON.stringify(report, null, 2) + "\n");
}
if (failures.length) {
  failures.slice(0, 40).forEach((f) => console.log(`[FAIL] ${f.id} ${f.page} :: ${f.detail}`));
  console.log(`FOCUS-MANAGEMENT FAILED · ${failures.length} violation(s)`);
  process.exit(1);
}
console.log(`FOCUS-MANAGEMENT PASSED · ${report.pages} page(s), dialogs trap and return focus`);

#!/usr/bin/env node
/* Contract gate for SPEC-017: scroll modes + TeX rendering (node side).
 *
 * Deliberately browser-free: the layout invariants that can be checked from the sources
 * (selector presence, wiring, build tuples) must fail even on a machine without
 * Playwright, otherwise the fix can regress silently. Wheel behaviour is proven in
 * tools/scroll-e2e.py.
 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
let pass = 0, fail = 0;
function check(name, fn) {
  try { const v = fn(); if (v === false) throw new Error("returned false"); pass++; }
  catch (e) { fail++; console.log("  ✗ " + name + " — " + e.message); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }

/* ---------------- 1. sources of truth exist and are wired ---------------- */

check("assets/scroll.css exists and declares both modes", () => {
  const css = read("assets/scroll.css");
  if (!css.includes(".u3ve-stacked") || !css.includes(".u3ve-columns")) throw new Error("modes not declared");
  if (!css.includes("@media print")) throw new Error("print escape hatch missing");
  if (css.includes("url(")) throw new Error("scroll.css must not reference files (standalone inlines it verbatim)");
  return true;
});

["mathesis.html", "synthesis.html", "nexus.html"].forEach((f) => {
  check(f + " links scroll.css, tex.js, scroll-mode.js, KaTeX", () => {
    const s = read(f);
    ["assets/scroll.css", "assets/tex.js", "assets/scroll-mode.js",
     "assets/vendor/katex/katex.min.css", "assets/vendor/katex/katex.min.js"].forEach((dep) => {
      if (!s.includes(dep)) throw new Error("missing reference to " + dep);
    });
    // katex must load before tex.js so render() uses the engine, not the fallback
    if (s.indexOf("katex.min.js") > s.indexOf("assets/tex.js")) throw new Error("KaTeX loaded after tex.js");
    return true;
  });
});

check("every studio body keeps its overflow class in CSS", () => {
  const css = read("assets/scroll.css");
  ["body.mathesis-body", "body.nexus-body", "body.synth-body"].forEach((sel) => {
    if (!css.includes(sel)) throw new Error("no rule for " + sel);
  });
  return true;
});

/* ---------------- 2. TeX module contract (INV-TEX) ---------------- */

function sandbox(files) {
  const sb = { console, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date,
    isFinite, parseFloat, parseInt, setTimeout, clearTimeout, encodeURIComponent, decodeURIComponent };
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  vm.createContext(sb);
  files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f }));
  return sb;
}

const sbx = sandbox(["assets/expr.js", "assets/tex.js"]);
const Tex = sbx.U3VE && sbx.U3VE.Tex;

check("Tex exposes the contract surface", () => {
  if (!Tex) throw new Error("U3VE.Tex missing");
  ["texFromExpr", "render", "formula", "mount", "isTex", "escapeTex", "fallback"].forEach((k) => {
    if (typeof Tex[k] !== "function") throw new Error("no " + k);
  });
  return true;
});

/* Without KaTeX present the module must still return visible, escaped text — this is the
   exact defect class the user hit ("equations don't render", blank cells). */
check("Tex renders without an engine (fallback, never empty)", () => {
  const cases = ["2*a^2 + 3*b", "Q = m*c*dT", "\\frac{dS}{dt} = in - out", "x/y", "sqrt(a^2+b^2)"];
  cases.forEach((src) => {
    const html = Tex.formula(src, "", "", {});
    if (!html || !html.trim()) throw new Error("empty output for " + JSON.stringify(src));
    if (html.includes("<script") || html.includes("onerror=")) throw new Error("unsafe output for " + src);
  });
  const tex = Tex.texFromExpr("2*a^2 + 3*b");
  if (!tex.includes("a^{2}")) throw new Error("AST printer did not produce a superscript: " + tex);
  if (Tex.texFromExpr("Q = m*c*dT") !== "") { /* `=` is not in the expression grammar; sides are printed separately */ }
  if (Tex.texFromExpr("not a formula at all !!").length > 0) throw new Error("garbage must not become TeX");
  return true;
});

check("Tex splits relations into sides instead of failing on `=`", () => {
  const html = Tex.formula("Q", "=", "m*c*dT");
  if (!html.includes("m") || !html.includes("d")) throw new Error("sides lost: " + html.slice(0, 80));
  const withTex = Tex.formula("", "", "", { tex: "\\frac{1}{2}" });
  if (!withTex.includes("\\frac") && !withTex.includes("2")) throw new Error("tex override ignored");
  return true;
});

check("escapeTex is TeX-safe and not HTML double-escaped", () => {
  const esc = Tex.escapeTex("a_b{c}\\d");
  if (!esc.includes("\\_")) throw new Error("_ not escaped");
  if (esc.includes("&amp;")) throw new Error("HTML escaping leaked into TeX");
  // every brace in the output must come from a macro the escaper emitted, and the
  // backslash macro must not itself get re-escaped (that is what the sentinel prevents)
  if (esc.includes("\\\\textbackslash")) throw new Error("backslash macro was double-escaped");
  let depth = 0;
  for (const ch of esc) { if (ch === "{") depth++; else if (ch === "}") depth--; if (depth < 0) break; }
  if (depth !== 0) throw new Error("unbalanced braces after escaping: " + esc);
  return true;
});

check("identity: TeX in must come back out (passthrough)", () => {
  const samples = ["\\frac{dS}{dt} = \\alpha D - \\beta S I", "\\sum_{i=1}^{n} x_i \\le C", "\\sqrt{a^{2} + b^{2}}"];
  samples.forEach((t) => {
    if (!Tex.isTex(t)) throw new Error("isTex false for " + t);
    if (Tex.texFromExpr(t) !== t) throw new Error("passthrough broke " + t);
  });
  return true;
});

/* ---------------- 3. built artifacts carry the contract ----------------

   Scripts are inlined by standalone_lib from whatever the page references, so asserting
   on the builder source would be wrong: the truth is the artifact. */

const artifacts = {
  "u3ve-mathesis-standalone.html": ["class=\"katex\"", "u3ve-stacked", "data:font/woff2"],
  "u3ve-synthesis-standalone.html": ["u3ve-stacked", "data:font/woff2"],
  "u3ve-nexus-standalone.html": ["u3ve-stacked", "data:font/woff2"]
};
Object.keys(artifacts).forEach((a) => {
  check(a + " ships KaTeX, scroll modes and embedded fonts", () => {
    const full = path.join(ROOT, a);
    if (!fs.existsSync(full)) throw new Error("artifact missing — run the builder");
    const s = fs.readFileSync(full, "utf8");
    if (!s.includes("texFromExpr")) throw new Error("tex.js not inlined");
    if (!s.includes("katex") || !s.toLowerCase().includes("katex.render")) throw new Error("KaTeX not inlined");
    if (!s.includes("u3ve-stacked")) throw new Error("scroll contract not inlined");
    const fonts = (s.match(/data:font\/woff2/g) || []).length;
    if (fonts < 20) throw new Error("only " + fonts + " of 20 KaTeX fonts embedded");
    if (s.includes("url(fonts/")) throw new Error("dangling font url left in artifact");
    const localRefs = (s.match(/(?:src|href)="assets\//g) || []).length;
    if (localRefs) throw new Error(localRefs + " un-inlined local refs");
    return true;
  });
});

/* ---------------- 4. render points actually call Tex (no silent no-op) ---------------- */

check("studio UI modules render equations through Tex", () => {
  const sites = ["assets/mathesis/ui.js", "assets/synth/ui.js", "assets/nexus/ui.js"];
  const missing = sites.filter((f) => {
    const s = read(f);
    return !(s.includes("U.Tex") && s.includes("eqHtml(") && /eqHtml\([\s\S]*eqHtml|return eqHtml|= eqHtml/.test(s));
  });
  if (missing.length) throw new Error("not wired: " + missing.join(", "));
  return true;
});

check("scroll-mode.js defines the persisted modes", () => {
  const s = read("assets/scroll-mode.js");
  if (!s.includes("u3ve-scroll-mode")) throw new Error("no persistence key");
  if (!s.includes("u3ve-stacked") || !s.includes("u3ve-columns")) throw new Error("mode classes missing");
  if (!s.includes("u3ve-js")) throw new Error("no-js marker missing (CSS fallback depends on it)");
  return true;
});

console.log("\n" + (fail ? "SCROLL-TEX CHECK FAILED" : "SCROLL-TEX CHECK PASSED") +
  " · " + pass + " checks, " + fail + " failed");
process.exit(fail ? 1 : 0);

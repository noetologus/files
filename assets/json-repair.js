/* U3VE JSON repair for LLM output (v32.5 §3.1).
 *
 * An LLM answer is not a JSON document: it arrives inside markdown fences, with
 * // comments, trailing commas, raw newlines inside strings, and — the common
 * case on a large multi-node task — cut off at the output-token limit in the
 * middle of an array. Throwing SyntaxError throws away every equation the model
 * did produce. This module cleans the text and, when it is truncated, keeps the
 * last complete element and closes the structure it was in, marking the result
 * with _repaired: true.
 *
 * Pure: no DOM, no clock, no network, no eval. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function fail(message, snippet) {
    var e = new Error(message + (snippet ? ": " + snippet : ""));
    e.code = "JSON-REPAIR-FAILED";
    return e;
  }

  /* Drop the text around the value and the markdown fences. */
  function stripFences(raw) {
    var s = String(raw == null ? "" : raw).replace(/^\uFEFF/, "");
    s = s.replace(/^\s*```[a-zA-Z0-9_-]*\s*/m, "").replace(/\s*```\s*$/m, "");
    s = s.replace(/```[a-zA-Z0-9_-]*/g, "");
    var a = s.search(/[{[]/);
    if (a < 0) throw fail("no JSON object or array in the answer", s.slice(0, 60));
    s = s.slice(a);
    var b = Math.max(s.lastIndexOf("}"), s.lastIndexOf("]"));
    if (b >= 0) {
      // trailing prose after the value is dropped, but a comma or a colon
      // followed by an unfinished element is still INSIDE the structure: a
      // truncated answer ends there and closePrefix() can close it whole.
      var tail = s.slice(b + 1).trim();
      if (!/^[,:]/.test(tail)) s = s.slice(0, b + 1);
    }
    return s;
  }

  var CTRL = { "\n": "\\n", "\r": "\\r", "\t": "\\t" };
  /* One character inside a string: escape raw control chars, track escapes. */
  function stringChar(c, st) {
    if (st.esc) { st.esc = false; return c; }
    if (c === "\\") { st.esc = true; return c; }
    if (c === '"') { st.inStr = false; return c; }
    return CTRL[c] || c;
  }
  /* Strip comments and escape raw control characters inside strings, one pass. */
  function stripComments(s) {
    var out = "", st = { inStr: false, esc: false };
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (st.inStr) { out += stringChar(c, st); continue; }
      if (c === '"') { st.inStr = true; out += c; continue; }
      if (c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; out += "\n"; continue; }
      if (c === "/" && s[i + 1] === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++; i++; out += " "; continue; }
      out += c;
    }
    return out;
  }

  /* Clean: fences and prose, comments, raw newlines in strings, trailing commas. */
  function clean(raw) {
    return stripComments(stripFences(raw)).replace(/,\s*([}\]])/g, "$1");
  }

  /* Close the structure a truncated prefix is inside: every open [ or { gets its
     closer, a string cut mid-value gets its quote, a dangling escape is dropped. */
  function closePrefix(prefix) {
    var stack = [], inStr = false, esc = false;
    for (var i = 0; i < prefix.length; i++) {
      var c = prefix[i];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (c === "\\") { esc = true; continue; }
        if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') { inStr = true; continue; }
      if (c === "{" ) stack.push("}");
      else if (c === "[") stack.push("]");
      else if (c === "}" || c === "]") stack.pop();
    }
    var out = prefix;
    if (esc) out = out.slice(0, -1);
    if (inStr) out += '"';
    out = out.replace(/[\s,]+$/, "");
    out = out.replace(/:\s*$/, "");
    while (stack.length) out += stack.pop();
    return out;
  }

  function lastElement(text) {
    // The last array/object element that was complete: cut back to the last
    // comma (or the start) and try to close what is left.
    var cuts = [];
    var inStr = false, esc = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (c === ",") cuts.push(i);
    }
    for (var k = cuts.length - 1; k >= 0 && k >= cuts.length - 60; k--) {
      var closed = closePrefix(text.slice(0, cuts[k]));
      // a dangling key with no value ({"a": 1, "b") will not parse; try the
      // earlier comma instead
      try { return { ok: true, value: JSON.parse(closed), text: closed }; } catch (e) { /* keep walking back */ }
    }
    return { ok: false };
  }

  /* Clean → parse → if truncated, close the open structure (which keeps the
     last partial element when its own shape is sound); only when that does not
     parse, drop the partial element and keep the last complete one. */
  function sanitizeAndRepairJson(raw) {
    var text = clean(raw);
    try {
      var v = JSON.parse(text);
      if (v && typeof v === "object") setFlag(v, false);
      return v;
    } catch (first) {
      try {
        var closed = JSON.parse(closePrefix(text));
        if (closed && typeof closed === "object") setFlag(closed, true);
        return closed;
      } catch (e2) { /* the partial element itself is broken: walk back a comma */ }
      var last = lastElement(text);
      if (last.ok) {
        if (last.value && typeof last.value === "object") setFlag(last.value, true);
        return last.value;
      }
      throw fail("JSON could not be repaired (" + first.message + ")", String(raw).slice(0, 120).replace(/\s+/g, " "));
    }
  }

  function setFlag(v, repaired) {
    try {
      Object.defineProperty(v, "_repaired", { value: !!repaired, enumerable: true, configurable: true, writable: true });
    } catch (e) { /* frozen object: leave it */ }
  }

  U.sanitizeAndRepairJson = sanitizeAndRepairJson;
  U.JsonRepair = { sanitize: sanitizeAndRepairJson, sanitizeAndRepairJson: sanitizeAndRepairJson, clean: clean, closePrefix: closePrefix };
  /* The TZ names both namespaces; U is the same object when no host defined one. */
  if (!global.U) global.U = U;
  global.U.sanitizeAndRepairJson = sanitizeAndRepairJson;
})(typeof window !== "undefined" ? window : globalThis);

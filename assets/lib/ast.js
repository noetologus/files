/* Small AST utilities for the v30 workbench.

   expr.js parses and evaluates, but it deliberately has no printer. Aggregation
   needs a printer because a child fragment must be renamed without touching
   strings or function names, and the result must still parse. This module is
   pure: it never evaluates an expression and never touches the DOM. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function clone(n) {
    if (n == null || typeof n !== "object") return n;
    if (Array.isArray(n)) return n.map(clone);
    var out = {};
    Object.keys(n).forEach(function (k) { out[k] = clone(n[k]); });
    return out;
  }

  function serialize(node) {
    if (!node || typeof node !== "object") throw new TypeError("ast: node expected");
    var t = node.t;
    if (t === "num") {
      if (typeof node.v !== "number" || !isFinite(node.v)) throw new TypeError("ast: non-finite number");
      return String(Number(node.v.toPrecision(12)));
    }
    if (t === "str") return JSON.stringify(String(node.v == null ? "" : node.v));
    if (t === "var") return String(node.name);
    if (t === "call") {
      return String(node.name) + "(" + (node.args || []).map(serialize).join(",") + ")";
    }
    if (t === "un") return "(" + String(node.op) + serialize(node.a) + ")";
    if (t === "bin" || t === "cmp" || t === "logic") {
      return "(" + serialize(node.a) + String(node.op) + serialize(node.b) + ")";
    }
    throw new TypeError("ast: unknown node " + t);
  }

  function print(node) {
    var s = serialize(node);
    while (s.length > 1 && s[0] === "(" && s[s.length - 1] === ")") {
      var depth = 0, wraps = true;
      for (var i = 0; i < s.length; i++) {
        if (s[i] === "(") depth++;
        else if (s[i] === ")") depth--;
        if (depth === 0 && i < s.length - 1) { wraps = false; break; }
      }
      if (!wraps) break;
      s = s.slice(1, -1);
    }
    return s;
  }

  function rename(node, fn) {
    var n = clone(node);
    function walk(x) {
      if (!x || typeof x !== "object") return x;
      if (x.t === "var") x.name = fn(String(x.name), "var") || x.name;
      else if (x.t === "call") {
        x.name = fn(String(x.name), "call") || x.name;
        (x.args || []).forEach(walk);
      } else {
        if (x.a) walk(x.a);
        if (x.b) walk(x.b);
      }
      return x;
    }
    return walk(n);
  }

  function vars(node) {
    var out = Object.create(null);
    function walk(x) {
      if (!x || typeof x !== "object") return;
      if (x.t === "var") out[x.name] = (out[x.name] || 0) + 1;
      else if (x.t === "call") (x.args || []).forEach(walk);
      else { if (x.a) walk(x.a); if (x.b) walk(x.b); }
    }
    walk(node);
    return Object.keys(out).sort();
  }

  function parse(src) {
    if (!global.Expr || typeof global.Expr.parse !== "function") {
      return { ok: false, ast: null, error: "Expr parser is not loaded" };
    }
    try { return { ok: true, ast: global.Expr.parse(String(src)), error: null }; }
    catch (e) { return { ok: false, ast: null, error: String(e && e.message || e) }; }
  }

  function rewrite(src, fn) {
    var p = parse(src);
    if (!p.ok) return { ok: false, text: String(src), ast: null, error: p.error };
    var ast = rename(p.ast, fn);
    return { ok: true, text: print(ast), ast: ast, error: null };
  }

  U.Ast = { clone: clone, serialize: serialize, print: print, rename: rename, vars: vars, parse: parse, rewrite: rewrite };
})(typeof window !== "undefined" ? window : globalThis);

/* Canonical JSON: the only serializer used for handoff checksums.
   Keys are sorted lexicographically at every depth, whitespace is removed,
   undefined/function values are omitted and non-finite numbers are rejected.
   Input: any JSON-compatible value. Output: string or throws TypeError. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function isFiniteNumber(v) { return typeof v === "number" && isFinite(v); }

  function stringify(value) {
    var seen = [];
    function walk(v) {
      if (v === null) return "null";
      var t = typeof v;
      if (t === "boolean") return v ? "true" : "false";
      if (t === "number") {
        if (!isFiniteNumber(v)) throw new TypeError("canonical-json: non-finite number");
        return String(v);
      }
      if (t === "string") return JSON.stringify(v);
      if (t === "undefined" || t === "function" || t === "symbol") return undefined;
      if (t !== "object") throw new TypeError("canonical-json: unsupported " + t);
      if (seen.indexOf(v) >= 0) throw new TypeError("canonical-json: circular reference");
      if (typeof v.toJSON === "function") return walk(v.toJSON());
      seen.push(v);
      var out;
      if (Array.isArray(v)) {
        out = "[" + v.map(function (x) {
          var s = walk(x);
          return s === undefined ? "null" : s;
        }).join(",") + "]";
      } else {
        var keys = Object.keys(v).filter(function (k) {
          var x = v[k];
          return x !== undefined && typeof x !== "function" && typeof x !== "symbol";
        }).sort();
        out = "{" + keys.map(function (k) {
          var s = walk(v[k]);
          return s === undefined ? null : JSON.stringify(k) + ":" + s;
        }).filter(Boolean).join(",") + "}";
      }
      seen.pop();
      return out;
    }
    var result = walk(value);
    return result === undefined ? "null" : result;
  }

  U.CanonicalJSON = { stringify: stringify };
})(typeof window !== "undefined" ? window : globalThis);

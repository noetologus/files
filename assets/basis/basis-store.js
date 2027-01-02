/* Basis storage adapter — localStorage in the browser, an injected fake in
   tests. The core never touches storage; this file is the only writer. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var S = {};
  var KEY = "u3ve.basis.v1";
  var LEGACY = ["u3ve.basis.v0", "u3ve.basis.pending"];
  var MAX_BYTES = 4 * 1024 * 1024;

  function store(opts) {
    if (opts && opts.storage) return opts.storage;
    if (U.LocalStoragePort) return U.LocalStoragePort.create();
    try { return global.localStorage || null; } catch (e) { return null; }
  }
  function get(st, k) {
    try {
      if (!st) return null;
      if (typeof st.get === "function") return st.get(k);
      return st.getItem(k);
    } catch (e) { return null; }
  }
  function set(st, k, v) {
    try {
      if (!st) return false;
      if (typeof st.set === "function") return st.set(k, v) !== false;
      st.setItem(k, v);
      return true;
    } catch (e) { return false; }
  }
  function remove(st, k) {
    try {
      if (!st) return true;
      if (typeof st.remove === "function") return st.remove(k) !== false;
      st.removeItem(k);
      return true;
    } catch (e) { return false; }
  }
  function byteLength(s) {
    if (U.FNV1a && U.FNV1a.utf8Bytes) return U.FNV1a.utf8Bytes(s).length;
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s).length;
    return unescape(encodeURIComponent(s)).length;
  }
  function fail(code, message) { return { ok: false, code: code, message: message }; }

  S.create = function (opts) {
    opts = opts || {};
    var st = store(opts);
    if (st && st.available === false) st = null;
    var core = U.BasisCore;
    function now() { return opts.now ? opts.now() : (opts.clock && opts.clock.now ? String(opts.clock.now()) : new Date().toISOString()); }
    function load() {
      if (!st) return fail("E-STORE", "Storage is unavailable");
      var raw = get(st, KEY);
      if (!raw) {
        for (var i = 0; i < LEGACY.length; i++) {
          var old = get(st, LEGACY[i]);
          if (old) { raw = old; break; }
        }
      }
      if (!raw) return { ok: false, code: "E-EMPTY", message: "No saved basis" };
      var parsed;
      try { parsed = JSON.parse(raw); } catch (e) { return fail("E-SCHEMA", "Saved basis is not JSON"); }
      var mig = core.migrate(parsed);
      if (!mig.ok) return mig;
      var val = core.validateShape(mig.basket);
      if (!val.ok) return fail("E-SCHEMA", val.errors.join("; "));
      if (mig.basket.digest && !core.verifyDigest(mig.basket)) return fail("E-DIGEST", "Saved basis digest does not match");
      return { ok: true, basket: mig.basket, warnings: mig.warnings || [] };
    }
    function save(basket) {
      if (!st) return fail("E-STORE", "Storage is unavailable");
      var raw;
      try { raw = JSON.stringify(basket); } catch (e) { return fail("E-STORE", "Basis is not serializable"); }
      if (byteLength(raw) > MAX_BYTES) return fail("E-STORE", "Basis is larger than " + (MAX_BYTES / 1048576) + " MiB");
      if (!set(st, KEY, raw)) return fail("E-STORE", "Storage refused the write (quota?)");
      return { ok: true, bytes: byteLength(raw), at: now() };
    }
    function clear() { remove(st, KEY); LEGACY.forEach(function (k) { remove(st, k); }); return { ok: true }; }
    function exportText(basket) { return JSON.stringify(basket, null, 2); }
    function importText(text) {
      var parsed;
      try { parsed = JSON.parse(String(text || "")); } catch (e) { return fail("E-SCHEMA", "Import is not JSON"); }
      var mig = core.migrate(parsed);
      if (!mig.ok) return mig;
      var val = core.validateShape(mig.basket);
      if (!val.ok) return fail("E-SCHEMA", val.errors.join("; "));
      if (mig.basket.digest && !core.verifyDigest(mig.basket)) return fail("E-DIGEST", "Digest does not match");
      return { ok: true, basket: mig.basket, warnings: mig.warnings || [] };
    }
    return { key: KEY, available: !!st, load: load, save: save, clear: clear, exportText: exportText, importText: importText, now: now };
  };

  S.KEY = KEY;
  S.MAX_BYTES = MAX_BYTES;
  U.BasisStore = S;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);

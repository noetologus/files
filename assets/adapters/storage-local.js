/* Browser storage port. UI code asks for a Storage object, never for
   window.localStorage directly; the bootstrap below is the one allowed read. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var JOURNAL_KEY = "u3ve.handoff.journal";

  function browser() {
    try { return global.localStorage || null; } catch (e) { return null; }
  }
  function create(raw) {
    var store = raw || browser();
    function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
    return {
      available: !!store,
      get: function (k) { return safe(function () { return store ? store.getItem(k) : null; }, null); },
      set: function (k, v) { return safe(function () { store.setItem(k, v); return true; }, false); },
      remove: function (k) { return safe(function () { store.removeItem(k); return true; }, false); },
      getJSON: function (k, fb) { var raw = this.get(k); if (!raw) return fb; return safe(function () { return JSON.parse(raw); }, fb); },
      setJSON: function (k, v) { return this.set(k, JSON.stringify(v)); },
      lastImported: function (id) { return this.getJSON("u3ve.handoff.last", {})[id] || null; },
      setLastImported: function (id, ts) {
        var m = this.getJSON("u3ve.handoff.last", {});
        m[id] = ts; this.setJSON("u3ve.handoff.last", m);
      },
      journal: function () { var j = this.getJSON(JOURNAL_KEY, []); return Array.isArray(j) ? j : []; },
      log: function (entry) {
        var j = this.journal();
        j.push(entry);
        while (j.length > 20) j.shift();
        this.setJSON(JOURNAL_KEY, j);
        return j;
      },
      clearJournal: function () { this.remove(JOURNAL_KEY); }
    };
  }
  U.LocalStoragePort = { create: create, JOURNAL_KEY: JOURNAL_KEY };
})(typeof window !== "undefined" ? window : globalThis);

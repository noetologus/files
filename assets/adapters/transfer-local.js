/* LocalStorageTransfer: one registry key per handshake. All checks live in
   Handoff; this adapter only moves bytes and translates storage exceptions. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function create(opts) {
    opts = opts || {};
    var storage = opts.storage, key = opts.key, clock = opts.clock;
    function available() {
      try { return !!storage && typeof storage.getItem === "function"; } catch (e) { return false; }
    }
    function offer(env) {
      if (!available()) return U.Handoff.fail("H-10", { reason: "localStorage" });
      var raw;
      try { raw = JSON.stringify(env); } catch (e) { return U.Handoff.fail("H-05", { field: "envelope" }); }
      var size = U.Handoff.utf8Length ? U.Handoff.utf8Length(raw) : raw.length;
      if (size > U.Handoff.MAX_BYTES) return U.Handoff.fail("H-11");
      try { storage.setItem(key, raw); }
      catch (e) { return U.Handoff.fail("H-11"); }
      return { ok: true, key: key, envelope: env };
    }
    function read(now) {
      if (!available()) return U.Handoff.fail("H-10", { reason: "localStorage" });
      var raw;
      try { raw = storage.getItem(key); } catch (e) { return U.Handoff.fail("H-10", { reason: "localStorage" }); }
      return U.Handoff.read(raw, now, { clock: clock });
    }
    function consume() {
      if (!available()) return U.Handoff.fail("H-10", { reason: "localStorage" });
      try { storage.removeItem(key); } catch (e) { return U.Handoff.fail("H-10", { reason: "localStorage" }); }
      return { ok: true };
    }
    function clear() { return consume(); }
    return { key: key, available: available, offer: offer, read: read, consume: consume, clear: clear };
  }

  U.TransferLocal = { create: create };
})(typeof window !== "undefined" ? window : globalThis);

/* Telemetry port: a bounded in-memory event log, optionally mirrored to the
   browser console. It never sends data over the network. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  function create(opts) {
    opts = opts || {};
    var events = [];
    return {
      event: function (name, data) {
        var e = { name: String(name), data: data || {}, ts: opts.clock && opts.clock.now ? opts.clock.now() : 0 };
        events.push(e);
        while (events.length > 100) events.shift();
        if (opts.console && global.console && console.info) console.info("[u3ve]", name, e.data);
        return e;
      },
      list: function () { return events.slice(); },
      clear: function () { events = []; }
    };
  }
  U.ConsoleTelemetry = { create: create };
})(typeof window !== "undefined" ? window : globalThis);

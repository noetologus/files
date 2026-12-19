/* Clock port: the only place the product reads wall time. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  U.BrowserClock = {
    now: function () { return Math.floor(Date.now() / 1000); },
    iso: function () { return new Date().toISOString(); }
  };
})(typeof window !== "undefined" ? window : globalThis);

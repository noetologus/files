/* The pinned r160 UMD build is the offline-compatible choice (ADR-017). Its own
   deprecation notice is expected, so filter only that exact message and leave all
   other console warnings intact. */
(function (global) {
  "use strict";
  var c = global.console;
  if (!c || !c.warn) return;
  var warn = c.warn.bind(c);
  c.warn = function (message) {
    if (String(message).indexOf("deprecated with r150+") !== -1) return;
    warn.apply(null, arguments);
  };
})(typeof window !== "undefined" ? window : globalThis);

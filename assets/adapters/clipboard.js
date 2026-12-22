/* Clipboard adapter.
 *
 * navigator.clipboard.writeText rejects on a page without the clipboard
 * permission, on an insecure origin, and inside a cross-origin iframe.  A bare
 * call therefore turns a copy button into an unhandled rejection in the console.
 * Every copy goes through U.copyText, which falls back to the selection
 * command and reports whether the text really reached the clipboard. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function legacyCopy(text) {
    if (typeof document === "undefined") return false;
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    var ok = false;
    try {
      area.select();
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  U.copyText = function (text) {
    var value = String(text == null ? "" : text);
    return new Promise(function (resolve) {
      var nav = global.navigator;
      if (nav && nav.clipboard && nav.clipboard.writeText) {
        nav.clipboard.writeText(value).then(function () { resolve(true); }, function () {
          resolve(legacyCopy(value));
        });
        return;
      }
      resolve(legacyCopy(value));
    });
  };
})(typeof window !== "undefined" ? window : globalThis);

/* Small, dependency-free focus management for U3VE dialogs.
   Keeps Tab inside an open dialog, closes it on Escape, and restores the
   element that opened it. This is intentionally UI-only: no data logic. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var active = null;

  var SELECTOR = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])"
  ].join(",");

  function visible(el) {
    if (!el || el.hidden) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function focusables(root) {
    if (!root) return [];
    return Array.prototype.filter.call(root.querySelectorAll(SELECTOR), function (el) {
      return visible(el) && !el.closest("[hidden]");
    });
  }

  function release(modal, silent) {
    if (!modal || !modal._a11yHandler) return;
    document.removeEventListener("keydown", modal._a11yHandler, true);
    var previous = modal._a11yPrevious;
    modal._a11yHandler = null;
    modal._a11yPrevious = null;
    if (active === modal) active = null;
    if (!silent && previous && typeof previous.focus === "function") {
      try { previous.focus(); } catch (e) {}
    }
  }

  function trap(modal, opts) {
    if (!modal) return;
    opts = opts || {};
    var previous = document.activeElement;
    if (active && active !== modal) release(active, true);
    release(modal, true);
    active = modal;
    modal._a11yPrevious = previous;
    modal.setAttribute("tabindex", "-1");

    modal._a11yHandler = function (e) {
      if (active !== modal) return;
      if (e.key === "Escape") {
        if (opts.onClose) {
          e.preventDefault();
          e.stopPropagation();
          opts.onClose();
        }
        return;
      }
      if (e.key !== "Tab") return;
      var list = focusables(modal);
      if (!list.length) {
        e.preventDefault();
        modal.focus();
        return;
      }
      var first = list[0], last = list[list.length - 1];
      var inside = modal.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", modal._a11yHandler, true);
    setTimeout(function () {
      if (active !== modal) return;
      var list = focusables(modal);
      var target = opts.initial || list[0] || modal;
      try { target.focus(); } catch (e) { modal.focus(); }
    }, 0);
  }

  U.A11y = { trap: trap, release: release, focusables: focusables };
})(window);

/* Shared tab bar for the studio pages.
   The Workbench builds its tabs in JS; Synthesis and Solver need the same
   behaviour on static markup: a `role=tablist` bar of `[data-tab]` buttons and
   `[data-tab-panel]` panels, where a panel may answer to several tabs
   (`data-tab-panel="task run"`). The pure helpers are tested in Node; `init`
   touches the DOM only when a page calls it. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function ids(bar) {
    if (!bar || !bar.children) return [];
    return Array.prototype.map.call(bar.children, function (child) {
      return child.getAttribute ? child.getAttribute("data-tab") : null;
    }).filter(Boolean);
  }

  function resolve(list, id) {
    if (!list || !list.length) return null;
    return list.indexOf(id) >= 0 ? id : list[0];
  }

  function step(list, id, delta) {
    if (!list || !list.length) return null;
    var at = list.indexOf(resolve(list, id));
    var next = (at + (delta || 0)) % list.length;
    if (next < 0) next += list.length;
    return list[next];
  }

  function tokens(value) {
    return String(value == null ? "" : value).split(/\s+/).filter(Boolean);
  }

  function visible(panelTokens, active) {
    return tokens(panelTokens).indexOf(active) >= 0;
  }

  /* `?tabs=all` (or the stored mode) shows every panel at once: print, screen
     readers and the browser gates all need the whole page in one document. */
  function fullPage(storage) {
    try {
      if (typeof URLSearchParams === "function") {
        var query = new URLSearchParams(global.location ? global.location.search : "");
        if (query.get("tabs") === "all") return true;
      }
      var store = storage || global.localStorage;
      return !!store && store.getItem("u3ve.tabs.mode") === "all";
    } catch (e) { return false; }
  }

  function init(opts) {
    opts = opts || {};
    var bar = opts.bar;
    var panels = opts.panels || [];
    var list = ids(bar);
    if (!list.length) return null;
    var storage = opts.storage || null;
    var key = opts.key || "";
    var active = list[0];
    if (storage && key) {
      try { active = resolve(list, storage.getItem(key)); } catch (e) { active = list[0]; }
    }

    function apply(id, silent) {
      active = resolve(list, id);
      Array.prototype.forEach.call(bar.children, function (button) {
        if (!button.getAttribute) return;
        var on = button.getAttribute("data-tab") === active;
        button.setAttribute("aria-selected", on ? "true" : "false");
        button.setAttribute("tabindex", on ? "0" : "-1");
        if (button.classList) button.classList.toggle("is-active", on);
      });
      var all = fullPage(storage);
      panels.forEach(function (panel) {
        panel.hidden = all ? false : !visible(panel.getAttribute("data-tab-panel"), active);
      });
      if (storage && key) {
        try { storage.setItem(key, active); } catch (e) {}
      }
      if (!silent && typeof opts.onChange === "function") opts.onChange(active);
    }

    bar.addEventListener("click", function (ev) {
      var button = ev.target && ev.target.closest ? ev.target.closest("[data-tab]") : null;
      if (button && bar.contains(button)) apply(button.getAttribute("data-tab"));
    });

    bar.addEventListener("keydown", function (ev) {
      var delta = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
      var target = null;
      if (delta) target = step(list, active, delta);
      else if (ev.key === "Home") target = list[0];
      else if (ev.key === "End") target = list[list.length - 1];
      if (!target) return;
      ev.preventDefault();
      apply(target);
      var next = bar.querySelector('[data-tab="' + target + '"]');
      if (next && next.focus) next.focus();
    });

    apply(active, true);
    return {
      ids: list,
      active: function () { return active; },
      show: apply
    };
  }

  U.Tabs = { ids: ids, resolve: resolve, step: step, tokens: tokens, visible: visible, fullPage: fullPage, init: init };
})(typeof window !== "undefined" ? window : globalThis);

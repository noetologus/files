/* U3VE studio scroll mode (SPEC-017 R1/R3).
   Two legitimate answers to "where does the wheel go" and they are not compatible
   on the same screen: columns (each panel owns a scroll path) or stacked (the page
   owns one). The user asked for three autonomous scrolls *and* one common scroll,
   so the mode is a control, not a guess: columns on wide viewports, stacked below
   the column budget, and a button to force either. The choice persists.

   No framework, no build step: a body class plus one localStorage key. With JS off
   the CSS media query already picks the safe default (stacked below 1180 px). */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var KEY = "u3ve-scroll-mode";
  var BREAK = 1180;

  function stored() {
    try { return global.localStorage.getItem(KEY) || "auto"; } catch (e) { return "auto"; }
  }
  function remember(mode) {
    try { global.localStorage.setItem(KEY, mode); } catch (e) { /* private mode */ }
  }
  function stackedForced() { return stored() === "stacked"; }

  function apply(doc) {
    var body = doc.body;
    if (doc.documentElement) doc.documentElement.classList.add("u3ve-js");
    if (!body) return "auto";
    /* Mathesis already owns its columns in mathesis.css (grid + .mg-pane overflow) and
       locks the viewport; re-implementing it here would fight it and could clip content.
       The toggle therefore only governs the pages this file was written for. */
    if (body.classList.contains("mathesis-body")) {
      var mbtn = doc.querySelector("[data-scroll-mode]");
      if (mbtn) {
        mbtn.hidden = true;
        mbtn.textContent = "⤢ Columns";
        mbtn.setAttribute("aria-label", "Scroll mode is native on this page");
      }
      return "native";
    }
    var mode = stored();
    var narrow = (global.innerWidth || 1920) < BREAK;
    var stacked = mode === "stacked" || (mode === "auto" && narrow);
    body.classList.toggle("u3ve-stacked", stacked);
    body.classList.toggle("u3ve-columns", !stacked);
    var btn = doc.querySelector("[data-scroll-mode]");
    if (btn) {
      btn.textContent = stacked ? "⤢ Columns" : "⤓ Whole page";
      btn.setAttribute("title", stacked
        ? "Switch to columns: every panel scrolls on its own"
        : "Switch to one page scroll: panels stack in a single flow");
      btn.setAttribute("aria-pressed", stacked ? "true" : "false");
      btn.setAttribute("aria-label", stacked
        ? "Switch to columns: every panel scrolls on its own"
        : "Switch to one page scroll: panels stack in a single flow");
    }
    return stacked ? "stacked" : "columns";
  }

  function label(mode) { return mode === "stacked" ? "⤓ Whole page" : "⤢ Columns"; }

  function init(doc) {
    doc = doc || global.document;
    if (!doc || !doc.body) return;
    apply(doc);

    /* The button lives in the topbar; add it if the page forgot to. */
    var btn = doc.querySelector("[data-scroll-mode]");
    if (!btn) {
      var host = doc.querySelector(".top-actions") || doc.querySelector(".topbar");
      if (!host) return;
      btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "btn ghost";
      btn.setAttribute("data-scroll-mode", "1");
      host.insertBefore(btn, host.firstChild);
      apply(doc);
    }
    btn.addEventListener("click", function () {
      var current = doc.body.classList.contains("u3ve-stacked") ? "columns" : "stacked";
      remember(current);
      apply(doc);
      var pane = doc.querySelector(".mg-pane, .nexus-center, .synth-panel");
      if (pane && pane.scrollIntoView) pane.scrollIntoView({ block: "nearest" });
    });

    var t = null;
    global.addEventListener("resize", function () {
      if (t) clearTimeout(t);
      t = setTimeout(function () { apply(doc); }, 140);
    });
  }

  /* INV-SCROLL-3: a control that changes state must show its consequence. After
     Run/Solve the result block is often below the fold; bring it into view. */
  function reveal(doc, selector) {
    doc = doc || global.document;
    var el = doc.querySelector(selector);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return !!el;
  }

  U.Scroll = { init: init, apply: apply, label: label, reveal: reveal, KEY: KEY, BREAK: BREAK };

  if (global.document) {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", function () { init(global.document); });
    } else { init(global.document); }
  }
})(typeof window !== "undefined" ? window : this);

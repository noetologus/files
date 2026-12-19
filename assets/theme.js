(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var KEY = "u3ve.theme";
  var THEMES = [
    { id: "midnight", name: "Midnight", mode: "dark" },
    { id: "neon-cyan", name: "Neon Cyan", mode: "dark" },
    { id: "neon-magenta", name: "Neon Magenta", mode: "dark" },
    { id: "neon-emerald", name: "Neon Emerald", mode: "dark" },
    { id: "neon-solar", name: "Neon Solar", mode: "dark" },
    { id: "graphite", name: "Graphite", mode: "dark" },
    { id: "paper", name: "Paper", mode: "light" },
    { id: "arctic", name: "Arctic", mode: "light" },
    { id: "sand", name: "Sand", mode: "light" },
    { id: "lilac", name: "Lilac", mode: "light" }
  ];
  var byId = {};
  THEMES.forEach(function (t) { byId[t.id] = t; });
  var current = "midnight";
  var listeners = [];

  function valid(id) { return !!(id && byId[id]); }
  function systemDefault() {
    try { return global.matchMedia("(prefers-color-scheme: light)").matches ? "paper" : "midnight"; }
    catch (e) { return "midnight"; }
  }
  function saved() {
    try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; }
  }
  function urlTheme() {
    try {
      var q = new URLSearchParams(location.search).get("theme");
      if (valid(q)) return q;
      var h = (location.hash || "").replace(/^#/, "");
      if (h.indexOf("theme=") >= 0) {
        var hp = new URLSearchParams(h).get("theme");
        if (valid(hp)) return hp;
      }
    } catch (e) {}
    return "";
  }
  function initial() {
    var u = urlTheme();
    if (valid(u)) return u;
    var attr = document.documentElement.getAttribute("data-theme");
    if (valid(attr)) return attr;
    var s = saved();
    return valid(s) ? s : systemDefault();
  }
  function readTokens() {
    var css = getComputedStyle(document.documentElement);
    function v(name) { return css.getPropertyValue(name).trim(); }
    var theme = byId[current] || byId.midnight;
    return {
      theme: current,
      mode: theme.mode,
      bg: v("--bg"), bg2: v("--bg2"), panel: v("--panel"), panel2: v("--panel2"),
      panel3: v("--panel3"), field: v("--field"), ink: v("--ink"),
      muted: v("--muted"), dim: v("--dim"), cyan: v("--cyan"), accent: v("--cyan"),
      amber: v("--amber"), accent2: v("--amber"), green: v("--green"),
      pink: v("--pink"), violet: v("--violet"), line: v("--line"), line2: v("--line2"),
      neonCore: v("--neon-core"), neonColor: v("--neon-color"), neonHalo: v("--neon-halo")
    };
  }
  function apply(id, opts) {
    opts = opts || {};
    if (!valid(id)) id = systemDefault();
    current = id;
    var root = document.documentElement;
    var theme = byId[id];
    root.setAttribute("data-theme", id);
    root.setAttribute("data-theme-mode", theme.mode);
    root.style.colorScheme = theme.mode;
    if (opts.persist !== false) {
      try { localStorage.setItem(KEY, id); } catch (e) {}
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", getComputedStyle(root).getPropertyValue("--bg").trim());
    document.querySelectorAll("[data-theme-select]").forEach(function (s) {
      if (s.value !== id) s.value = id;
    });
    if (!opts.silent) {
      var tokens = readTokens();
      listeners.slice().forEach(function (fn) { try { fn(id, tokens); } catch (e) {} });
      try { document.dispatchEvent(new CustomEvent("u3ve:theme", { detail: tokens })); } catch (e) {}
    }
    return id;
  }
  function populate(select) {
    if (!select || select.getAttribute("data-theme-ready") === "1") return;
    select.innerHTML = "";
    THEMES.forEach(function (t) {
      var o = document.createElement("option");
      o.value = t.id;
      o.textContent = t.name;
      select.appendChild(o);
    });
    select.value = current;
    select.setAttribute("data-theme-ready", "1");
    select.setAttribute("aria-label", select.getAttribute("aria-label") || "Theme");
  }
  function init(opts) {
    opts = opts || {};
    current = initial();
    apply(current, { persist: false, silent: true });
    var selects = opts.selects ? document.querySelectorAll(opts.selects) : document.querySelectorAll("[data-theme-select]");
    selects.forEach(function (s) {
      populate(s);
      s.addEventListener("change", function () {
        apply(s.value, { persist: true });
        if (opts.onChange) opts.onChange(s.value, readTokens());
      });
    });
    if (opts.onChange) listeners.push(opts.onChange);
    global.addEventListener("storage", function (e) {
      if (e.key !== KEY || !valid(e.newValue)) return;
      apply(e.newValue, { persist: false });
    });
    try {
      global.matchMedia("(prefers-color-scheme: light)").addEventListener("change", function () {
        if (!valid(saved())) apply(systemDefault(), { persist: false });
      });
    } catch (e) {}
    return current;
  }
  function onChange(fn) { if (typeof fn === "function") listeners.push(fn); }

  U.Theme = {
    THEMES: THEMES, KEY: KEY,
    list: function () { return THEMES.slice(); },
    current: function () { return current; },
    valid: valid,
    initial: initial,
    apply: apply,
    set: apply,
    init: init,
    onChange: onChange,
    tokens: readTokens,
    hostTokens: function (id) {
      var prev = current;
      if (valid(id)) apply(id, { persist: false, silent: true });
      var out = readTokens();
      if (valid(id)) apply(prev, { persist: false, silent: true });
      return out;
    }
  };
})(window);

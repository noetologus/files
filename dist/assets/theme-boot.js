/* Runs before the stylesheet: choose a valid theme without a flash. */
(function () {
  "use strict";
  var known = ["midnight", "neon-cyan", "neon-magenta", "neon-emerald", "neon-solar", "graphite", "paper", "arctic", "sand", "lilac"];
  var saved = "";
  try { saved = localStorage.getItem("u3ve.theme") || ""; } catch (e) {}
  try {
    var q = new URLSearchParams(location.search).get("theme");
    var h = (location.hash || "").replace(/^#/, "");
    var hp = h.indexOf("theme=") >= 0 ? new URLSearchParams(h).get("theme") : "";
    if (known.indexOf(q) >= 0) saved = q;
    else if (known.indexOf(hp) >= 0) saved = hp;
  } catch (e) {}
  if (known.indexOf(saved) < 0) {
    var light = false;
    try { light = window.matchMedia("(prefers-color-scheme: light)").matches; } catch (e) {}
    saved = light ? "paper" : "midnight";
  }
  var root = document.documentElement;
  root.setAttribute("data-theme", saved);
  root.setAttribute("data-theme-mode", saved === "paper" || saved === "arctic" || saved === "sand" || saved === "lilac" ? "light" : "dark");
  root.style.colorScheme = root.getAttribute("data-theme-mode");
})();

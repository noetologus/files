/* Optional deep-analysis bridge. The offline Mathesis result is always kept:
 * a missing backend only adds a status line, it never blocks the local run. */
(function (root) {
  "use strict";
  var U = root.U3VE = root.U3VE || {};
  var API = root.MATHESIS_API_BASE ||
    (root.location && new URLSearchParams(root.location.search).get("api")) || "/api";

  function $(selector) { return document.querySelector(selector); }
  function status(text, kind) {
    var node = $("#mg-deep-status");
    if (!node) return;
    node.textContent = text;
    node.setAttribute("data-kind", kind || "muted");
  }
  function toast(text) {
    if (U.MathesisUI && U.MathesisUI.toast) U.MathesisUI.toast(text);
  }
  function language() {
    var node = $("#mg-lang");
    return node ? node.value : "auto";
  }

  function request(path, body) {
    return fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) {
          var detail = data && data.detail;
          var message = typeof detail === "string" ? detail : (detail && detail.message) || ("HTTP " + response.status);
          throw new Error(message);
        }
        return data;
      });
    });
  }

  function runDeep() {
    if (!U.MathesisUI) { toast("Mathesis UI is not ready"); return; }
    var report = U.MathesisUI.getReport();
    var text = U.MathesisUI.getText();
    if (!report) { toast("Run Mathesis first"); return; }
    var bank = U.Mathesis.toBank ? U.Mathesis.toBank(report) : null;
    var button = $("#mg-deep");
    if (button) button.disabled = true;
    status("deep parse · " + language() + " · contacting backend", "busy");
    probeHealth().then(function (ready) {
      if (!ready) {
        if (button) button.disabled = false;
        toast("Deep backend is not reachable; the offline bank is unchanged");
        return;
      }
      sendDeep({ text: text, report: report, bank: bank, button: button });
    });
  }

  function sendDeep(input) {
    var text = input.text, report = input.report, bank = input.bank, button = input.button;
    request("/enrich", {
      text: text,
      lang: language(),
      report: report,
      bank: bank,
      save: true,
      client_version: (U.VERSION && U.VERSION.full) || "29.7"
    }).then(function (data) {
      if (data.report) U.MathesisUI.setReport(data.report);
      else if (data.bank && U.Mathesis.fromBank) U.MathesisUI.setReport(U.Mathesis.fromBank(data.bank));
      var summary = data.summary || {};
      var validation = data.validation || {};
      var units = validation.units || {};
      var parts = [
        "deep · " + (data.lang || "?"),
        (summary.terms || 0) + " terms",
        (summary.relations || 0) + " relations",
        "units " + (units.consistent === false ? "conflict" : "consistent"),
        (validation.conflicts || []).length + " conflicts"
      ];
      status(parts.join(" · "), validation.ok === false ? "warn" : "ok");
      toast("Deep parse: " + (data.lang || "?") + " · " + (summary.terms || 0) + " terms · " +
        ((validation.conflicts || []).length ? "conflict check failed" : "bank verified"));
    }).catch(function (error) {
      status("deep unavailable · offline result kept · " + String(error.message || error), "warn");
      toast("Deep backend unavailable; the offline bank is unchanged");
    }).finally(function () {
      if (button) button.disabled = false;
    });
  }

  var health = null;

  /* The pages are static: asking for /health at load puts a 404 in the console of
     every visitor who has no backend.  Probe once, on the first deep request. */
  function probeHealth() {
    if (health) return health;
    health = fetch(API + "/health").then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).then(function (data) {
      if (!data.ok) { status("deep · backend degraded", "warn"); return false; }
      var models = data.models || {};
      var present = Object.keys(models).filter(function (key) { return models[key].present; });
      status("deep · ready · " + (present.join(", ") || "no models"), "ok");
      return true;
    }).catch(function () {
      status("deep · server unavailable · the local LLM connector is unaffected", "muted");
      return false;
    });
    return health;
  }

  function init() {
    var button = $("#mg-deep");
    if (!button) return;
    button.addEventListener("click", runDeep);
    status("deep · server path idle · LLM connector below", "muted");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window !== "undefined" ? window : globalThis);

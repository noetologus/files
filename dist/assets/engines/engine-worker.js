/* Worker host for optional solver engines.
   The base Solver Workbench never imports this file. A page creates the worker
   only after the user asks for an engine; the worker then imports the pinned
   adapter and keeps WASM off the main thread. */
"use strict";

importScripts("../expr.js?v=34b3fd80d1", "../synth/linalg.js?v=d73b93f89c", "../synth/bank.js?v=d808344479");

var adapter = null;
var engineId = null;
var cancelled = Object.create(null);

function post(message) {
  self.postMessage(message);
}
function error(requestId, code, message, detail) {
  post({ type: "error", requestId: requestId || null, code: code, message: String(message || code), detail: detail || null });
}
function serialiseError(err) {
  return {
    name: err && err.name || "Error",
    message: String(err && err.message || err),
    stack: String(err && err.stack || "").split("\n").slice(0, 8).join("\n")
  };
}

self.onmessage = async function (event) {
  var msg = event.data || {};
  try {
    if (msg.type === "init") {
      engineId = msg.engineId || "highs";
      var mod = await import(msg.adapterUrl);
      adapter = mod.default || mod;
      if (!adapter || typeof adapter.init !== "function") throw new Error("engine adapter has no init()");
      var ready = await adapter.init({
        wasmSha256: msg.wasmSha256 || "",
        moduleSha256: msg.moduleSha256 || "",
        baseUrl: msg.baseUrl || ""
      });
      post({ type: "ready", engineId: engineId, engine: ready });
      return;
    }
    if (msg.type === "probe") {
      if (!adapter) throw new Error("engine is not initialised");
      post({ type: "probe", requestId: msg.requestId, engine: await adapter.probe() });
      return;
    }
    if (msg.type === "solve") {
      if (!adapter) throw new Error("engine is not initialised");
      var requestId = msg.requestId;
      if (cancelled[requestId]) { error(requestId, "engine.cancelled", "The request was cancelled before it started."); return; }
      var result = await adapter.solve(msg.problem, msg.options || {});
      if (cancelled[requestId]) return;
      post({ type: "result", requestId: requestId, result: result });
      return;
    }
    if (msg.type === "cancel") {
      cancelled[msg.requestId] = 1;
      return;
    }
    if (msg.type === "dispose") {
      if (adapter && typeof adapter.dispose === "function") adapter.dispose();
      adapter = null;
      return;
    }
    error(msg.requestId, "engine.protocol", "Unknown worker message: " + String(msg.type));
  } catch (err) {
    error(msg.requestId, "engine.load", err && err.message || err, serialiseError(err));
  }
};

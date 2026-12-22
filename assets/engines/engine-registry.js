/* Optional engine registry and worker client.
   The base solver works without this file. A page that wants Solver Plus loads
   it and asks for an engine explicitly; no engine is fetched until then. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var state = {
    registry: null,
    registryUrl: null,
    engines: Object.create(null),
    mainAdapters: Object.create(null),
    pending: Object.create(null),
    blobUrls: [],
    nextId: 1
  };
  var LOAD_TIMEOUT = 20000;

  function absolute(path, base) {
    try { return new URL(path, base || (global.document && global.document.baseURI) || global.location.href).href; }
    catch (e) { return path; }
  }
  function currentScriptUrl() {
    try {
      if (global.document && global.document.currentScript && global.document.currentScript.src) return global.document.currentScript.src;
    } catch (e) {}
    return absolute("assets/engines/registry" + ".json");
  }
  function fail(code, message, detail) {
    var err = new Error(message || code);
    err.code = code;
    err.detail = detail || null;
    return err;
  }
  function clone(value) {
    try { return JSON.parse(JSON.stringify(value)); }
    catch (e) { return value; }
  }
  function embedConfig() {
    return global.U3VE_ENGINE_EMBED || null;
  }
  function installRegistry(data, target) {
    if (!data || data.schema !== "u3ve.solver.engine-registry/1.0" || !Array.isArray(data.engines)) {
      throw fail("engine.registry", "Invalid engine registry schema.");
    }
    state.registry = data;
    state.registryUrl = target;
    data.engines.forEach(function (e) {
      state.engines[e.id] = { spec: e, status: "idle", worker: null, ready: null, error: null };
    });
    return data;
  }

  async function loadRegistry(url) {
    if (state.registry) return state.registry;
    var embed = embedConfig();
    if (embed && embed.registry) {
      return installRegistry(embed.registry, (global.location && global.location.href) || "embedded");
    }
    var target = url || currentScriptUrl().replace(/engine-registry\.js(?:\?.*)?$/, "registry.json");
    var res = await fetch(target, { credentials: "same-origin", cache: "no-cache" });
    if (!res.ok) throw fail("engine.registry", "Could not load engine registry: HTTP " + res.status);
    var data = await res.json();
    return installRegistry(data, target);
  }

  function list() {
    if (!state.registry) return [];
    return state.registry.engines.map(function (e) {
      var s = state.engines[e.id] || {};
      return {
        id: e.id, version: e.version, license: e.license, sizeBytes: e.sizeBytes,
        capabilities: (e.capabilities || []).slice(), status: s.status || "idle",
        transport: s.transport || null, error: s.error || null
      };
    });
  }

  function spec(id) {
    var s = state.engines[id];
    return s && s.spec || null;
  }

  function createWorker(id) {
    var rec = state.engines[id];
    if (!rec) return Promise.reject(fail("engine.unavailable", "Unknown engine: " + id));
    if (embedConfig()) {
      rec.status = "ready";
      rec.error = null;
      rec.engine = {
        id: id, version: rec.spec.version, adapterVersion: rec.spec.adapterVersion,
        capabilities: (rec.spec.capabilities || []).slice(),
        wasmSha256: rec.spec.wasmSha256 || "", moduleSha256: rec.spec.moduleSha256 || "",
        embedded: true
      };
      rec.ready = Promise.resolve(rec.engine);
      return rec.ready;
    }
    if (rec.worker) return rec.ready;
    rec.status = "loading";
    rec.error = null;
    var worker = new Worker(absolute("assets/engines/engine-worker.js?v=7dd49a87ab"), { name: "u3ve-engine-" + id });
    rec.worker = worker;
    rec.ready = new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        rec.status = "error"; rec.error = "load timeout";
        try { worker.terminate(); } catch (e) {}
        reject(fail("engine.timeout", "Engine " + id + " did not become ready within " + (LOAD_TIMEOUT / 1000) + " s."));
      }, LOAD_TIMEOUT);
      function done(engine) {
        clearTimeout(timer);
        rec.status = "ready";
        rec.transport = "worker";
        rec.engine = engine;
        resolve(engine);
      }
      worker.onmessage = function (event) {
        var msg = event.data || {};
        if (msg.type === "ready") { done(msg.engine || {}); return; }
        if (msg.type === "probe") {
          var pp = state.pending[msg.requestId];
          if (pp) { delete state.pending[msg.requestId]; pp.resolve(msg.engine); }
          return;
        }
        if (msg.type === "result") {
          var rp = state.pending[msg.requestId];
          if (rp) { delete state.pending[msg.requestId]; rp.resolve(msg.result); }
          return;
        }
        if (msg.type === "error") {
          var ep = msg.requestId && state.pending[msg.requestId];
          var err = fail(msg.code || "engine.error", msg.message || "Engine error", msg.detail);
          if (ep) { delete state.pending[msg.requestId]; ep.reject(err); }
          else if (!msg.requestId) {
            clearTimeout(timer); rec.status = "error"; rec.error = err.message;
            reject(err);
          }
          return;
        }
      };
      worker.onerror = function (event) {
        var err = fail("engine.load", event.message || "Engine worker failed");
        rec.status = "error"; rec.error = err.message;
        clearTimeout(timer);
        reject(err);
      };
      var spec = rec.spec;
      adapterUrlForWorker(id).then(function (adapterUrl) {
        worker.postMessage({
          type: "init", engineId: id,
          adapterUrl: adapterUrl,
          wasmSha256: spec.wasmSha256 || "",
          moduleSha256: spec.moduleSha256 || "",
          baseUrl: state.registryUrl
        });
      }).catch(function (err) {
        clearTimeout(timer); rec.status = "error"; rec.error = err.message;
        reject(err);
      });
    }).catch(function (err) {
      rec.status = "error"; rec.error = err.message;
      try { if (rec.worker) rec.worker.terminate(); } catch (e) {}
      rec.worker = null;
      throw err;
    });
    return rec.ready;
  }

  function request(id, type, payload, timeoutMs) {
    var rec = state.engines[id];
    if (!rec || !rec.worker) return Promise.reject(fail("engine.unavailable", "Engine " + id + " is not loaded."));
    var requestId = "r" + (state.nextId++);
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        if (state.pending[requestId]) {
          delete state.pending[requestId];
          reject(fail("engine.timeout", "Engine " + id + " request timed out."));
        }
      }, timeoutMs || 60000);
      state.pending[requestId] = {
        worker: rec.worker, resolve: function (v) { clearTimeout(timer); resolve(v); },
        reject: function (e) { clearTimeout(timer); reject(e); }
      };
      rec.worker.postMessage(Object.assign({ type: type, requestId: requestId }, payload || {}));
    });
  }

  /* A host that serves `.mjs` as octet-stream blocks the dynamic import with
     "Failed to load module script ... Strict MIME type checking". That failure
     also prints to the console and no catch can silence it, so the Blob route
     goes first: fetch ignores the MIME type and the source is imported from a
     Blob that declares text/javascript. Relative specifiers are resolved
     against the real URL and their own sources are blob-imported too, so the
     adapter still reaches highs.mjs; `import.meta.url` is pinned to the origin
     URL so the WASM keeps resolving from the host. Nested blobs are not
     revoked: the adapter imports highs.mjs lazily inside init(). */
  async function blobModuleUrl(url, seen) {
    seen = seen || {};
    var res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) throw fail("engine.fetch", "Engine module is not served: " + url + " (HTTP " + res.status + ").", { url: url });
    var source = await res.text();
    if (/^\s*</.test(source)) throw fail("engine.fetch", "The host answered " + url + " with HTML, not JavaScript. Serve .mjs as application/javascript.", { url: url });
    var nested = [];
    var rebased = source.replace(/(["'])\.\/([^"']+)\1/g, function (_, q, rel) {
      var abs = new URL(rel, url).href;
      nested.push(abs);
      return q + abs + q;
    });
    for (var i = 0; i < nested.length; i++) {
      var child = nested[i];
      if (seen[child]) continue;
      seen[child] = true;
      var childText = await (await fetch(child, { cache: "force-cache" })).text();
      if (!childText || /^\s*</.test(childText)) continue;
      var childUrl = URL.createObjectURL(new Blob([childText.replace(/import\.meta\.url/g, JSON.stringify(child))], { type: "text/javascript" }));
      state.blobUrls.push(childUrl);
      rebased = rebased.split(JSON.stringify(child)).join(JSON.stringify(childUrl));
    }
    var blobUrl = URL.createObjectURL(new Blob([rebased.replace(/import\.meta\.url/g, JSON.stringify(url))], { type: "text/javascript" }));
    state.blobUrls.push(blobUrl);
    return blobUrl;
  }

  async function blobImport(url) {
    return import(await blobModuleUrl(url, {}));
  }

  /* Blob first on every host: on a correct host it costs one extra small fetch,
     on an octet-stream host it avoids a console error that cannot be caught.
     The direct import stays for a CSP that blocks fetch but serves modules. */
  async function importModule(url) {
    try { return await blobImport(url); }
    catch (err) { return import(url); }
  }

  /* The worker cannot import an octet-stream module either, so the page
     prepares the Blob URL (children already rebased) and hands it over. Blob
     URLs are origin-scoped, so a same-origin worker imports it directly. */
  async function adapterUrlForWorker(id) {
    var abs = absolute(state.engines[id].spec.adapter, state.registryUrl);
    try { return await blobModuleUrl(abs, {}); }
    catch (err) { return abs; }
  }

  /* A Worker cannot start when the host refuses the module (wrong MIME, a
     CSP that blocks workers, an old browser). That must not hide the engine:
     the adapter is loaded and initialised on the main thread instead, and the
     registry records the transport so the UI can say which one ran. */
  async function loadMainThread(id) {
    var rec = state.engines[id];
    if (!rec) throw fail("engine.unavailable", "Unknown engine: " + id);
    var adapter = state.mainAdapters[id];
    if (!adapter) {
      var spec = rec.spec;
      var mod;
      var embed = embedConfig();
      if (embed && embed.adapterSource) {
        var adapterUrl = URL.createObjectURL(new Blob([embed.adapterSource], { type: "text/javascript" }));
        try { mod = await import(adapterUrl); }
        finally { URL.revokeObjectURL(adapterUrl); }
      } else {
        mod = await importModule(absolute(spec.adapter, state.registryUrl));
      }
      adapter = mod.default || mod;
      if (!adapter || typeof adapter.init !== "function") throw fail("engine.adapter", "Engine " + id + " has no adapter.");
      await adapter.init({ wasmSha256: spec.wasmSha256 || "", moduleSha256: spec.moduleSha256 || "", baseUrl: state.registryUrl });
      state.mainAdapters[id] = adapter;
    }
    rec.status = "ready";
    rec.transport = "main-thread";
    rec.engine = typeof adapter.probe === "function" ? await adapter.probe() : { id: id, version: adapter.version || "" };
    return rec.engine;
  }

  async function load(id, opts) {
    opts = opts || {};
    await loadRegistry(opts.registryUrl);
    try {
      return await createWorker(id);
    } catch (err) {
      if (opts.allowMainThread === false) throw err;
      return loadMainThread(id);
    }
  }

  async function solveMainThread(id, problem, opts) {
    await loadMainThread(id);
    return state.mainAdapters[id].solve(problem, opts);
  }
  async function solve(problem, opts) {
    opts = opts || {};
    var id = opts.engine || "highs";
    try {
      await load(id, opts);
      var rec = state.engines[id];
      if (!rec || rec.status !== "ready") throw fail("engine.unavailable", "Engine " + id + " is not ready.");
      if (rec.transport === "main-thread" || embedConfig()) return await solveMainThread(id, problem, opts);
      return await request(id, "solve", {
        problem: clone(problem),
        options: {
          tolerance: opts.tolerance, maxIterations: opts.maxIterations,
          seed: opts.seed, gapTolerance: opts.gapTolerance,
          nodeLimit: opts.nodeLimit, timeLimitMs: opts.timeLimitMs,
          defaultBound: opts.defaultBound
        }
      }, opts.timeoutMs || (opts.timeLimitMs ? opts.timeLimitMs + 15000 : 120000));
    } catch (err) {
      if (opts.allowMainThread === false) throw err;
      if (err && (err.code === "engine.protocol" || err.code === "engine.cancelled")) throw err;
      return solveMainThread(id, problem, opts);
    }
  }

  function cancel(id, requestId) {
    var rec = state.engines[id];
    if (rec && rec.worker && requestId) rec.worker.postMessage({ type: "cancel", requestId: requestId });
  }
  function unload(id) {
    var rec = state.engines[id];
    if (!rec) return;
    try { if (rec.worker) rec.worker.terminate(); } catch (e) {}
    rec.worker = null; rec.ready = null; rec.status = "idle"; rec.error = null;
  }
  function status(id) {
    var rec = state.engines[id];
    return rec ? { id: id, status: rec.status, transport: rec.transport || null, error: rec.error || null, engine: rec.engine || null } : null;
  }

  U.SolverEngines = {
    version: "u3ve.solver.engines/1.0",
    loadRegistry: loadRegistry, list: list, spec: spec, load: load, solve: solve,
    request: request, cancel: cancel, unload: unload, status: status
  };
})(typeof window !== "undefined" ? window : globalThis);

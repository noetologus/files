/* Per-module LLM bindings.
   Mathesis and the Workbench may talk to different models at the same time, so a
   single "active profile" is not enough. This module owns the mapping
   module → profileId; the profiles themselves (endpoint, model, keyRef) stay in
   `U.MathesisLLM`. A key never enters a binding, an export or a handoff: only the
   profileId travels. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SCHEMA = "u3ve.llm.bindings/1.0";
  var KEY = "u3ve.llm.bindings";
  var MODULES = ["mathesis", "workbench", "solver", "nexus"];
  var LABELS = { mathesis: "Mathesis", workbench: "Workbench", solver: "Solver", nexus: "Nexus" };

  function empty() {
    var items = {};
    MODULES.forEach(function (id) { items[id] = ""; });
    return { schema: SCHEMA, items: items };
  }

  function doc(storage) {
    var out = empty();
    if (!storage) return out;
    var raw = null;
    try { raw = storage.getItem(KEY); } catch (e) { return out; }
    if (!raw) return out;
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return out; }
    if (!parsed || parsed.schema !== SCHEMA || !parsed.items) return out;
    MODULES.forEach(function (id) {
      var value = parsed.items[id];
      if (typeof value === "string") out.items[id] = value;
    });
    return out;
  }

  function save(storage, next) {
    if (!storage) return { ok: false, code: "BIND-NO-STORAGE" };
    try { storage.setItem(KEY, JSON.stringify(next)); }
    catch (e) { return { ok: false, code: "BIND-WRITE" }; }
    return { ok: true, doc: next };
  }

  function known(moduleId) { return MODULES.indexOf(moduleId) >= 0; }

  function profiles(storage) {
    var client = U.MathesisLLM;
    if (!client || typeof client.listProfiles !== "function") return [];
    try {
      var list = client.listProfiles(storage) || [];
      return list.map(function (p) {
        return typeof p === "string" ? { name: p, id: p } : { name: p.name || p.id, id: p.id || p.name, profile: p };
      });
    } catch (e) { return []; }
  }

  /* Read through listProfiles: loadProfile switches the active profile as a side
     effect, and a lookup must not change which connection the page is using. */
  function profileNamed(storage, name) {
    var client = U.MathesisLLM;
    if (!name || !client || typeof client.listProfiles !== "function") return null;
    try {
      var hit = (client.listProfiles(storage) || []).filter(function (p) {
        return (p.name || p.id) === name;
      })[0];
      return hit ? Object.assign({ name: hit.name || hit.id }, hit) : null;
    } catch (e) { return null; }
  }

  /* A binding may name a profile that was deleted. That is not a crash: the
     module falls back to the active profile and says so. */
  function bindingFor(moduleId, storage) {
    if (!known(moduleId)) return { ok: false, code: "BIND-UNKNOWN-MODULE", module: moduleId };
    var current = doc(storage).items[moduleId] || "";
    return { ok: true, module: moduleId, profileId: current, missing: !!current && !profileNamed(storage, current) };
  }

  function bind(moduleId, profileId, storage) {
    if (!known(moduleId)) return { ok: false, code: "BIND-UNKNOWN-MODULE" };
    if (profileId && !profileNamed(storage, profileId)) return { ok: false, code: "BIND-NO-PROFILE", profileId: profileId };
    var next = doc(storage);
    next.items[moduleId] = profileId || "";
    return save(storage, next);
  }

  function unbind(moduleId, storage) { return bind(moduleId, "", storage); }

  function resolve(moduleId, storage) {
    var bound = bindingFor(moduleId, storage);
    if (!bound.ok) return { ok: false, code: bound.code };
    var profile = bound.profileId ? profileNamed(storage, bound.profileId) : null;
    var source = "binding";
    if (!profile) {
      var client = U.MathesisLLM;
      try { profile = client && typeof client.loadConfig === "function" ? client.loadConfig(storage) : null; } catch (e) { profile = null; }
      source = "active";
    }
    if (!profile) return { ok: false, code: "BIND-NO-PROFILE", module: moduleId };
    return { ok: true, module: moduleId, source: source, profileId: bound.profileId || profile.name || "",
             profile: profile };
  }

  function describe(storage) {
    return MODULES.map(function (id) {
      var resolved = resolve(id, storage);
      var p = resolved.ok ? resolved.profile : null;
      var keyPresent = false;
      var client = U.MathesisLLM;
      if (p && client && typeof client.loadKey === "function") {
        try { keyPresent = !!client.loadKey(storage, null, p); } catch (e) { keyPresent = false; }
      }
      return {
        module: id, label: LABELS[id],
        profileId: resolved.ok ? resolved.profileId : "",
        source: resolved.ok ? resolved.source : "none",
        provider: p ? p.provider || "" : "",
        model: p ? p.model || "" : "",
        needsKey: p ? !!(client && client.proxyRequired ? false : false) : false,
        keyPresent: keyPresent,
        code: resolved.ok ? "" : resolved.code
      };
    });
  }

  /* Export carries endpoints and model ids, never a key: the key lives in its own
     storage slot and is re-entered by the user who owns it. */
  function exportDoc(storage) {
    var current = doc(storage);
    var profilesOut = {};
    var client = U.MathesisLLM;
    var source = [];
    if (client && typeof client.exportProfiles === "function") {
      try { source = client.exportProfiles(storage).items || {}; } catch (e) { source = {}; }
    }
    Object.keys(source).forEach(function (name) {
      var copy = Object.assign({}, source[name]);
      delete copy.key; delete copy.apiKey; delete copy.token;
      profilesOut[name] = copy;
    });
    return { schema: "u3ve.llm.bindings-export/1.0", bindings: current.items, profiles: profilesOut };
  }

  function importDoc(input, storage) {
    var src = input && typeof input === "object" ? input : {};
    if (src.schema && src.schema !== "u3ve.llm.bindings-export/1.0") return { ok: false, code: "BIND-SCHEMA" };
    var bindings = src.bindings || {};
    var applied = [];
    var refused = [];
    var next = doc(storage);
    MODULES.forEach(function (id) {
      var wanted = bindings[id];
      if (wanted === undefined) return;
      if (!wanted) { next.items[id] = ""; applied.push(id); return; }
      next.items[id] = String(wanted);
      applied.push(id);
    });
    var saved = save(storage, next);
    if (!saved.ok) return saved;
    Object.keys(bindings || {}).forEach(function (id) { if (!known(id)) refused.push(id); });
    return { ok: true, applied: applied, refused: refused, doc: next };
  }

  /* What a handoff envelope may carry: the profile identity, never the secret. */
  function handoffMeta(moduleId, storage) {
    var resolved = resolve(moduleId, storage);
    if (!resolved.ok) return { profileId: "", provider: "", model: "" };
    return {
      profileId: resolved.profileId,
      provider: resolved.profile.provider || "",
      model: resolved.profile.model || ""
    };
  }

  U.LLMConnections = {
    SCHEMA: SCHEMA, KEY: KEY, MODULES: MODULES, LABELS: LABELS,
    empty: empty, doc: doc, bindingFor: bindingFor, bind: bind, unbind: unbind,
    resolve: resolve, describe: describe, profiles: profiles,
    exportDoc: exportDoc, importDoc: importDoc, handoffMeta: handoffMeta
  };
})(typeof window !== "undefined" ? window : globalThis);

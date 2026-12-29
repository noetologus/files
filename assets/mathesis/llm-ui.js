/* Mathesis LLM panel: the only place that touches a browser API for the BYOK
   connector. Configuration, the key and the request live here; the gate that
   decides what a model answer may become lives in llm-client.js.

   The panel must never fail silently. If the connector module did not load —
   a 403 on a served tree is the classic cause — the panel says so instead of
   leaving an empty provider list and a button that does nothing. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var LS = null, SS = null;
  try { LS = global.localStorage; } catch (e) { LS = null; }
  try { SS = global.sessionStorage; } catch (e) { SS = null; }

  var lastProvider = null;
  var offlineReport = null;

  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function toast(text) { if (U.MathesisUI && U.MathesisUI.toast) U.MathesisUI.toast(text); }
  function status(text, kind, target) {
    var node = $(target || "#mg-llm-status");
    if (!node) return;
    node.textContent = text;
    node.setAttribute("data-kind", kind || "muted");
  }
  function deepStatus(text, kind) { status(text, kind, "#mg-deep-status"); }
  /* The active route is part of the connection's identity: a Token Plan key
     works only through the relay, and a saved profile that forgets its proxy
     is a profile that fails after a reload. */
  function routeLine(text, kind) {
    var node = $("#mg-llm-route");
    if (!node) return;
    node.textContent = text;
    node.setAttribute("data-kind", kind || "muted");
  }
  function paintRoute(cfg) {
    var r = U.MathesisLLM.routeOf(cfg);
    routeLine("route · " + r.label + (r.mode === "relay"
      ? " · the browser calls the relay, which forwards to the Base URL"
      : " · the browser calls the Base URL directly"), r.mode === "relay" ? "ok" : "muted");
    return r;
  }
  /* No request may start against a relay the page never checked: a dead
     relay must name itself, not look like a bad key or a CORS black hole. */
  function relayReady(cfg) {
    var LLM = U.MathesisLLM;
    if (!cfg.proxy) return Promise.resolve(true);
    status("checking " + cfg.proxy + " · GET /__relay", "busy");
    return LLM.relayProbe(cfg, { timeoutMs: 3000 }).then(function (p) {
      if (p.ok) {
        status("relay alive · " + p.label + " · " + p.latencyMs + " ms", "ok");
        return true;
      }
      status(p.code + " · " + p.message + (p.hint ? " · " + p.hint : ""), "error");
      return false;
    });
  }

  function config() {
    var LLM = U.MathesisLLM;
    var draft = LLM.normalizeConfig({
      name: $("#mg-llm-name") ? $("#mg-llm-name").value : "",
      provider: $("#mg-llm-provider") ? $("#mg-llm-provider").value : "openai",
      baseUrl: $("#mg-llm-base") ? $("#mg-llm-base").value : "",
      model: $("#mg-llm-model") ? $("#mg-llm-model").value : "",
      key: $("#mg-llm-key") ? $("#mg-llm-key").value : "",
      proxy: $("#mg-llm-proxy") ? $("#mg-llm-proxy").value : "",
      remember: $("#mg-llm-remember") ? $("#mg-llm-remember").checked : false,
      jsonMode: $("#mg-llm-json-mode") ? $("#mg-llm-json-mode").value : "auto",
      contextWindow: $("#mg-llm-context") ? $("#mg-llm-context").value : ""
    });
    /* An empty field is not "no key": the profile's own slot may still hold
       one. This is what makes a saved connection work in a new tab. */
    if (!draft.key) draft.key = LLM.loadKey(LS, SS, draft);
    return LLM.normalizeConfig(draft);
  }
  /* Switching provider fills the fields with that provider's defaults, but it
     must not throw away an endpoint the user typed. Only a field that is empty
     or still holds the previous provider's default is replaced. */
  function paintProvider(id, keep) {
    var LLM = U.MathesisLLM;
    var p = LLM.provider(id) || LLM.provider("openai");
    var prev = keep && lastProvider ? LLM.provider(lastProvider) : null;
    var base = $("#mg-llm-base"), model = $("#mg-llm-model"), list = $("#mg-llm-models"), note = $("#mg-llm-note");
    var hints = p.modelsHint || p.models || [];
    if (base && (!keep || !base.value || (prev && base.value === prev.baseUrl))) base.value = p.baseUrl;
    if (model && (!keep || !model.value || (prev && prev.models.indexOf(model.value) >= 0))) model.value = hints[0] || "";
    if (list) list.innerHTML = hints.map(function (m) { return '<option value="' + esc(m) + '"></option>'; }).join("");
    var jsonSel = $("#mg-llm-json-mode");
    if (jsonSel && !keep && p.jsonMode) jsonSel.value = p.jsonMode;
    if (note) {
      var text = p.note || "The key stays in this browser and goes only to the endpoint above.";
      if (/^https:/.test(global.location && global.location.protocol) && /localhost|127\.0\.0\.1|\[::1\]/.test(p.baseUrl)) {
        text += " Chrome blocks a public https page from calling localhost (PNA); open the stand from http://localhost:8080 for a local model.";
      }
      if (p.needsProxy) text += " This provider needs a proxy/relay; a direct browser call fails CORS.";
      note.textContent = text;
    }
    var ctx = $("#mg-llm-context");
    if (ctx) ctx.placeholder = p.contextWindow ? String(p.contextWindow) : "model preset";
    lastProvider = p.id;
  }
  function paintProfiles(selected) {
    var LLM = U.MathesisLLM;
    var list = $("#mg-llm-saved");
    if (!list) return;
    var rows = LLM.listProfiles(LS);
    var value = selected == null ? list.value : selected;
    list.innerHTML = '<option value="">— saved connections —</option>' + rows.map(function (r) {
      return '<option value="' + esc(r.name) + '">' + esc(r.name) + " · " + esc(r.model) + "</option>";
    }).join("");
    if (value && rows.some(function (r) { return r.name === value; })) list.value = value;
    var del = $("#mg-llm-delete");
    if (del) del.disabled = !list.value;
  }
  function load() {
    var LLM = U.MathesisLLM;
    var select = $("#mg-llm-provider");
    if (select && !select.options.length) {
      select.innerHTML = LLM.PROVIDERS.map(function (p) { return '<option value="' + p.id + '">' + esc(p.label) + "</option>"; }).join("");
    }
    var cfg = LLM.loadConfig(LS);
    var key = LLM.loadKey(LS, SS, cfg);
    var name = $("#mg-llm-name");
    if (name) name.value = cfg.name || "";
    if (select) select.value = cfg.provider;
    paintProvider(cfg.provider);
    var base = $("#mg-llm-base"), model = $("#mg-llm-model"), keyEl = $("#mg-llm-key"), remember = $("#mg-llm-remember");
    var jsonSel = $("#mg-llm-json-mode"), ctxEl = $("#mg-llm-context"), proxyEl = $("#mg-llm-proxy");
    if (base) base.value = cfg.baseUrl;
    if (proxyEl) proxyEl.value = cfg.proxy || "";
    if (model) model.value = cfg.model;
    if (jsonSel) jsonSel.value = cfg.jsonMode || "auto";
    if (ctxEl) ctxEl.value = cfg.contextWindow && cfg.contextWindow !== (LLM.provider(cfg.provider) || {}).contextWindow ? String(cfg.contextWindow) : "";
    if (keyEl) { keyEl.value = key; keyEl.placeholder = key ? LLM.maskKey(key) : "sk-… (kept in this tab only)"; }
    if (remember) remember.checked = !!cfg.remember;
    paintProfiles(cfg.name);
    paintRoute(cfg);
    status(key ? "key loaded for this connection · " + LLM.maskKey(key) : "no key · offline only", key ? "ok" : "muted");
  }

  /* v32.5 §3.2: on a public host a relay at http://localhost:8787 is a dead end
     (it is the visitor's machine, not the server). Switch the route to a direct
     call and say so before the request goes out. */
  function isLocalHost(h) { return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(String(h || "")); }
  function guardLocalRelay(cfg) {
    var loc = global.location || {};
    var proxy = String(cfg && cfg.proxy || "").trim();
    if (!proxy) return null;
    var m = /^https?:\/\/([^/:]+)/i.exec(proxy);
    if (!m || !isLocalHost(m[1]) || isLocalHost(loc.hostname)) return null;
    cfg.proxy = "";
    return "LLM-PROXY-LOCAL · " + proxy + " is this computer's relay, not the server's; switched to a direct call to " + (cfg.baseUrl || "the Base URL");
  }
  function persist(skipKey) {
    var LLM = U.MathesisLLM, cfg = config();
    if (!cfg.name) cfg.name = LLM.connectionName(cfg);
    var name = $("#mg-llm-name");
    if (name && !name.value) name.value = cfg.name;
    LLM.saveConfig(LS, cfg);
    if (!skipKey) {
      cfg.keyRef = LLM.saveKey(LS, SS, cfg);
      LLM.saveConfig(LS, cfg);
    }
    var proxyNote = guardLocalRelay(cfg);
    if (proxyNote) {
      var proxyEl = $("#mg-llm-proxy"); if (proxyEl) proxyEl.value = "";
      status(proxyNote, "warn");
    }
    var key = $("#mg-llm-key");
    if (key) key.placeholder = cfg.key ? LLM.maskKey(cfg.key) : "sk-… (kept in this tab only)";
    var baseEl = $("#mg-llm-base");
    if (baseEl && LLM.isTokenPlanHost(baseEl.value) && baseEl.value !== cfg.baseUrl) {
      baseEl.value = cfg.baseUrl;
      routeLine("route · alias " + LLM.TOKEN_PLAN_ALIASES.join("/") + " rewritten to " + LLM.TOKEN_PLAN_HOST +
        " (the alias has no DNS record)", "warn");
    }
    return cfg;
  }

  function paintModelList(models) {
    var list = $("#mg-llm-models");
    if (list && (models || []).length) {
      list.innerHTML = models.map(function (m) { return '<option value="' + esc(m) + '"></option>'; }).join("");
    }
  }
  function test() {
    var LLM = U.MathesisLLM, cfg = persist();
    var button = $("#mg-llm-test");
    if (!cfg.baseUrl) { status("Base URL is empty", "error"); return; }
    if (LLM.provider(cfg.provider).needsKey && !cfg.key) { status("This provider needs a key", "error"); return; }
    var blocked = LLM.proxyRequired(cfg);
    if (blocked) { status(blocked.code + " · " + blocked.message + " · " + blocked.hint, "error"); return; }
    var route = paintRoute(cfg);
    if (button) button.disabled = true;
    relayReady(cfg).then(function (ready) {
      if (!ready) { if (button) button.disabled = false; return null; }
      status("testing " + cfg.name + " · " + route.label + " · chat ping, JSON probe, model list", "busy");
      return LLM.testConnection(cfg, { timeoutMs: 30000 });
    }).then(function (res) {
      if (!res) return;
      if (button) button.disabled = false;
      if (!res.ok) {
        paintModelList(res.models);
        var trail = (res.steps || []).map(function (s) {
          return s.id + ":" + (s.ok ? "ok" : ((s.error && (s.error.code || s.error.message)) || "fail"));
        }).join(" · ");
        status((res.error.code || "error") + " · " + (res.error.message || "") + (res.error.hint ? " · " + res.error.hint : "") + (trail ? " · " + trail : ""), "error");
        return;
      }
      cfg.jsonMode = res.jsonMode;
      cfg.lastTest = res.lastTest;
      cfg.keyRef = cfg.keyRef || LLM.keyRefFor(cfg);
      LLM.saveConfig(LS, cfg);
      LLM.saveProfile(LS, cfg);
      paintProfiles(cfg.name);
      var jsonSel = $("#mg-llm-json-mode");
      if (jsonSel) jsonSel.value = res.jsonMode;
      paintModelList(res.models);
      var models = (res.models || []).length;
      status("CONNECTED · " + cfg.name + " · " + route.label + " · " + Math.round(res.latencyMs) + " ms · json " + res.jsonMode +
        (models ? " · " + models + " model(s)" : " · no /models endpoint") + " · connection saved", "ok");
      toast("LLM connected and saved: " + cfg.name + " · " + route.label + " · JSON " + res.jsonMode);
    });
  }

  function verify() {
    var LLM = U.MathesisLLM, cfg = persist();
    var button = $("#mg-llm-verify"), modelEl = $("#mg-llm-model");
    if (button) button.disabled = true;
    relayReady(cfg).then(function (ready) {
      if (!ready) { if (button) button.disabled = false; return null; }
      status("verifying model id against /models · " + LLM.routeOf(cfg).label, "busy");
      return LLM.verifyModel(cfg, { timeoutMs: 30000 });
    }).then(function (res) {
      if (!res) return;
      if (button) button.disabled = false;
      if (modelEl) modelEl.setAttribute("data-model-state", res.ok ? "ok" : "bad");
      if (!res.ok) {
        var e = res.error || res.validation || {};
        status((res.code || e.code || "LLM-MODEL-UNKNOWN") + " · " + (e.message || "model verification failed") + (e.hint ? " · " + e.hint : ""), "error");
        return;
      }
      var check = res.validation || {};
      paintModelList(res.models);
      status("MODEL OK · " + cfg.model + " · " + (res.models || []).length + " model(s) · " + Math.round(res.latencyMs || 0) + " ms" +
        (check.code === "LLM-MODELS-UNAVAILABLE" ? " · /models unavailable, chat accepted the id" : ""), "ok");
    }).catch(function (e) { if (button) button.disabled = false; status("LLM-MODEL-UNKNOWN · " + (e && e.message || e), "error"); });
  }

  function diagnose() {
    var LLM = U.MathesisLLM, cfg = config();
    var url = null;
    try { url = new URL(cfg.baseUrl); } catch (e) { url = null; }
    if (!url || !/^https?:$/.test(url.protocol)) {
      status("LLM-CONFIG · Base URL must be an absolute http(s) URL", "error");
      return;
    }
    var blocked = LLM.proxyRequired(cfg);
    if (blocked) {
      status(blocked.code + " · " + blocked.message + " · " + blocked.hint, "error");
      return;
    }
    if (global.location && global.location.protocol === "https:" && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)) {
      status("LLM-PNA · a public https page cannot call " + url.origin +
        " · open the stand from http://localhost:8080 (python3 -m http.server 8080) or use a proxy with Access-Control-Allow-Private-Network: true", "error");
      return;
    }
    var button = $("#mg-llm-diagnose");
    if (button) button.disabled = true;
    status("diagnosing " + cfg.name + " · DNS/TLS → CSP → preflight → chat → JSON → /models", "busy");
    LLM.testConnection(cfg, { timeoutMs: 30000 }).then(function (res) {
      if (button) button.disabled = false;
      var trail = (res.steps || []).map(function (s) {
        return s.id + ":" + (s.ok ? "ok" : ((s.error && (s.error.code || s.error.message)) || "fail"));
      }).join(" · ");
      if (!res.ok) {
        var e = res.error || {};
        status((e.code || "LLM-NETWORK") + " · " + (e.message || "request failed") + (e.hint ? " · " + e.hint : "") + (trail ? " · " + trail : ""), "error");
        return;
      }
      status("DIAGNOSIS OK · " + cfg.name + " · " + Math.round(res.latencyMs) + " ms · JSON " + res.jsonMode +
        " · " + (res.models || []).length + " model(s) · " + trail, "ok");
    }).catch(function (e) { if (button) button.disabled = false; status("LLM-NETWORK · " + (e && e.message || e), "error"); });
  }

  function save() {
    var LLM = U.MathesisLLM, cfg = persist();
    var out = LLM.saveProfile(LS, cfg);
    paintProfiles(out.name);
    paintRoute(cfg);
    status("saved · " + out.name + " · " + LLM.routeOf(cfg).label, "ok");
    toast("Connection saved: " + out.name);
  }
  function use() {
    var LLM = U.MathesisLLM;
    var list = $("#mg-llm-saved");
    if (!list || !list.value) { status("pick a saved connection first", "warn"); return; }
    var got = LLM.loadProfile(LS, list.value);
    if (!got.ok) { status(got.code + " · " + got.name, "error"); return; }
    var cfg = got.config;
    var name = $("#mg-llm-name"), select = $("#mg-llm-provider"), base = $("#mg-llm-base"), model = $("#mg-llm-model"), remember = $("#mg-llm-remember");
    var jsonSel = $("#mg-llm-json-mode"), ctxEl = $("#mg-llm-context"), proxyEl = $("#mg-llm-proxy");
    if (name) name.value = cfg.name;
    if (select) select.value = cfg.provider;
    paintProvider(cfg.provider);
    if (base) base.value = cfg.baseUrl;
    if (proxyEl) proxyEl.value = cfg.proxy || "";
    if (model) model.value = cfg.model;
    if (remember) remember.checked = !!cfg.remember;
    if (jsonSel) jsonSel.value = cfg.jsonMode || "auto";
    if (ctxEl) ctxEl.value = String(cfg.contextWindow || "");
    var key = LLM.loadKey(LS, SS, cfg);
    var keyEl = $("#mg-llm-key");
    if (keyEl) keyEl.value = key;
    /* Save the selection, but do not overwrite this profile's key slot with an
       empty field: "Use" must never erase the key it just failed to find. */
    LLM.saveConfig(LS, cfg);
    paintProfiles(cfg.name);
    paintRoute(cfg);
    status("loaded · " + cfg.name + " · " + LLM.routeOf(cfg).label + (key ? " · key present" : " · enter the key for this connection"),
      key ? "ok" : (LLM.provider(cfg.provider).needsKey ? "warn" : "muted"));
  }
  function remove() {
    var LLM = U.MathesisLLM;
    var list = $("#mg-llm-saved");
    if (!list || !list.value) return;
    var gone = list.value;
    var prof = LLM.loadProfile(LS, gone);
    LLM.deleteProfile(LS, gone);
    if (prof.ok) LLM.forgetKey(LS, SS, prof.config);
    paintProfiles("");
    status("deleted · " + gone + " · its key slot was cleared", "muted");
  }

  function forget() {
    var LLM = U.MathesisLLM, cfg = config();
    LLM.forgetKey(LS, SS, cfg);
    var key = $("#mg-llm-key");
    if (key) { key.value = ""; key.placeholder = "sk-… (kept in this tab only)"; }
    var remember = $("#mg-llm-remember");
    if (remember) remember.checked = false;
    status("key forgotten for this connection · offline only", "muted");
  }
  function exportConnections() {
    var LLM = U.MathesisLLM;
    var doc = LLM.exportProfiles(LS);
    var blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "u3ve-llm-connections.json";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    status("exported " + Object.keys(doc.items || {}).length + " connection(s) without keys", "ok");
  }
  function importConnections(file) {
    var LLM = U.MathesisLLM;
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var parsed;
      try { parsed = JSON.parse(String(reader.result || "")); }
      catch (e) { status("import · the file is not JSON", "error"); return; }
      var out = LLM.importProfiles(LS, parsed, { merge: true });
      paintProfiles("");
      status("imported " + out.added + " connection(s)" + (out.refused.length ? " · " + out.refused.length + " refused" : ""), out.refused.length ? "warn" : "ok");
    };
    reader.readAsText(file);
  }

  /* The pipeline the button promises, in order. Every step after the request is
     local and deterministic: the model only supplies the formal draft, and the
     local gates decide which level it earns. */
  function steps() {
    var labels = (U.MathesisLLM && U.MathesisLLM.GATE_LABELS) || ["Evidence", "Terms", "Sorts", "Semantic graph", "Polarities", "Dimensions", "Laws", "System", "Validation", "Twin"];
    return labels.map(function (label, i) { return "L" + i + " " + label; });
  }
  /* What the local run already knows is what makes the request specific: the
     model is told where the ladder stopped and which rows exist. */
  function ladderContext() {
    var report = U.MathesisUI && U.MathesisUI.getReport ? U.MathesisUI.getReport() : null;
    var artifacts = report && report.understanding && report.understanding.artifacts;
    var eqs = (report && report.phases && report.phases.model && report.phases.model.equations && report.phases.model.equations.equations) || [];
    return {
      ladder: report ? report.ladder : null,
      terms: artifacts && artifacts.terms ? artifacts.terms.terms : [],
      quantities: artifacts && artifacts.quantities ? artifacts.quantities.quantities : [],
      equations: eqs,
      artifacts: artifacts
    };
  }
  function setRestore(show) {
    var b = $("#mg-llm-restore");
    if (b) b.hidden = !show;
  }
  function restore() {
    if (!offlineReport) { deepStatus("deep · no offline run to restore", "warn"); return; }
    U.MathesisUI.setReport(offlineReport);
    setRestore(false);
    deepStatus("deep · offline report restored · LLM draft discarded", "muted");
  }

  function runDeep(focusLevel) {
    var LLM = U.MathesisLLM;
    if (!U.MathesisUI) { toast("Mathesis UI is not ready"); return; }
    var text = U.MathesisUI.getText();
    if (!text || !text.trim()) { toast("Paste domain text first."); return; }
    var cfg = persist();
    var p = LLM.provider(cfg.provider);
    if (p.needsKey && !cfg.key) { status("This provider needs a key", "error"); deepStatus("deep · LLM needs a key", "warn"); return; }
    var blocked = LLM.proxyRequired(cfg);
    if (blocked) { status(blocked.code + " · " + blocked.message + " · " + blocked.hint, "error"); deepStatus("deep · " + blocked.code + " · start the relay or use the server proxy", "warn"); return; }
    var route = paintRoute(cfg);
    var focus = typeof focusLevel === "number" ? focusLevel : null;
    var button = focus == null ? $("#mg-deep-llm") : $("#mg-llm-gate");
    if (button) button.disabled = true;
    relayReady(cfg).then(function (ready) {
      if (!ready) { if (button) button.disabled = false; deepStatus("deep · " + (LLM.routeOf(cfg).label) + " is not answering · offline report kept", "warn"); return null; }
      return deepRequest(cfg, text, focus, button, route);
    });
  }

  function deepRequest(cfg, text, focus, button, route) {
    var LLM = U.MathesisLLM;
    var ctx = ladderContext();
    var before = ctx.ladder;
    if (focus == null && before) focus = before.level;
    var gate = LLM.gateTask(focus);
    offlineReport = offlineReport || (U.MathesisUI.getReport ? U.MathesisUI.getReport() : null);
    deepStatus("deep · " + cfg.name + " · " + (route ? route.label : "direct") + " · local frontier " + (before ? "L" + before.level : "—") +
      (gate ? " · asking for L" + gate.level + " " + gate.label : "") + " · waiting for the draft", "busy");
    status("request sent · " + cfg.name + " · " + (route ? route.label : "direct") + (gate ? " · focus L" + gate.level : ""), "busy");
    /* v32.5 §3.2: a long task (> 1000 chars) is staged L0–L3 → L4–L6 → L7–L9
       with maxOutputTokens >= 8192 instead of one shot that the token limit cuts. */
    var run = (LLM.runAuto || LLM.runTask)(cfg, { text: text, context: ctx, focusLevel: focus, timeoutMs: 180000,
      at: new Date().toISOString(), stamp: String(Date.now()) });
    run.then(function (res) {
      if (button) button.disabled = false;
      if (!res.ok) {
        status((res.error.code || "error") + " · " + (res.error.message || "") + (res.error.hint ? " · " + res.error.hint : ""), "error");
        deepStatus("deep · LLM failed · the offline report is unchanged", "warn");
        return;
      }
      var norm = res.norm;
      if (!norm || !norm.ok) {
        status("LLM-SCHEMA · the answer has no symbols and no equations", "error");
        deepStatus("deep · LLM answer is empty · offline report kept", "warn");
        return;
      }
      var built = LLM.buildReport(res.payload, {
        provider: cfg.provider, model: cfg.model, connection: cfg.name,
        latencyMs: res.latencyMs, usage: res.usage,
        at: new Date().toISOString(), text: text, stamp: String(Date.now()),
        base: ctx.artifacts, baseLadder: before, evidence: norm.evidence
      });
      if (!built.report) {
        status("the draft could not be turned into a report", "error");
        return;
      }
      U.MathesisUI.setReport(built.report);
      setRestore(!!offlineReport);
      var rejected = (res.diagnostics || []).filter(function (d) { return d.code === "LLM-SYNTAX-REJECTED"; }).length;
      var warned = (res.diagnostics || []).filter(function (d) { return d.severity === "warn"; }).length;
      var ladder = built.report.ladder || {};
      var delta = (built.report.llm && built.report.llm.delta) || { closed: [], opened: [] };
      var closed = delta.closed.map(function (c) { return "L" + c.level; });
      var opened = delta.opened.map(function (c) { return "L" + c.level; });
      var ev = norm.evidence || { verified: 0, unverified: 0 };
      status("LLM CONNECTED · " + cfg.name + " · " + (route ? route.label : "direct") + " · " + Math.round(res.latencyMs) + " ms" +
        (res.chunks > 1 ? " · " + res.chunks + " chunk(s)" : "") +
        (res.repaired ? " · repair round" : "") +
        " · " + ev.verified + " quote(s) verified" +
        (ev.unverified ? " · " + ev.unverified + " unverified" : "") +
        (rejected ? " · " + rejected + " row(s) refused" : "") + (warned ? " · " + warned + " warning(s)" : ""),
        ev.verified ? "ok" : "warn");
      deepStatus("deep · " + (before ? "L" + before.level : "—") + " → L" + ladder.level + " " + (ladder.label || "") +
        (closed.length ? " · closed " + closed.join(",") : " · no level closed") +
        (opened.length ? " · ⚠ answer would open " + opened.join(",") + " (monotone merge kept the base pass)" : "") +
        (ev.verified ? " · " + ev.verified + " quote(s) verified" : " · no verified quotes: rows carry no evidence"),
        closed.length ? "ok" : "warn");
      toast("LLM draft: " + Object.keys(built.bank.symbols || {}).length + " symbols · " +
        (built.bank.equations || []).length + " equations · L" + ladder.level +
        (closed.length ? " (+" + closed.length + ")" : ""));
    });
  }
  function askGate() {
    var ctx = ladderContext();
    runDeep(ctx.ladder ? ctx.ladder.level : 0);
  }

  function init() {
    var panel = $("#mg-llm-panel");
    if (!panel) return;
    /* The one failure that used to be invisible: the module did not load. */
    if (!U.MathesisLLM) {
      status("connector not loaded · run node tools/deploy-check.js; if it passes, open llm-selftest.html", "error");
      deepStatus("deep · LLM connector missing · offline only", "warn");
      ["#mg-llm-test", "#mg-llm-verify", "#mg-llm-save", "#mg-llm-use", "#mg-llm-delete", "#mg-deep-llm", "#mg-llm-gate"].forEach(function (sel) {
        var b = $(sel); if (b) b.disabled = true;
      });
      return;
    }
    load();
    var select = $("#mg-llm-provider");
    if (select) select.addEventListener("change", function () { paintProvider(select.value, true); persist(); });
    ["#mg-llm-base", "#mg-llm-model", "#mg-llm-key", "#mg-llm-proxy", "#mg-llm-remember", "#mg-llm-name", "#mg-llm-json-mode", "#mg-llm-context"].forEach(function (sel) {
      var el = $(sel);
      if (el) el.addEventListener("change", function () { persist(); });
    });
    var saved = $("#mg-llm-saved");
    if (saved) saved.addEventListener("change", function () {
      var del = $("#mg-llm-delete"); if (del) del.disabled = !saved.value;
      var us = $("#mg-llm-use"); if (us) us.disabled = !saved.value;
    });
    var t = $("#mg-llm-test"); if (t) t.addEventListener("click", test);
    var v = $("#mg-llm-verify"); if (v) v.addEventListener("click", verify);
    var dg = $("#mg-llm-diagnose"); if (dg) dg.addEventListener("click", diagnose);
    var s = $("#mg-llm-save"); if (s) s.addEventListener("click", save);
    var u = $("#mg-llm-use"); if (u) u.addEventListener("click", use);
    var d0 = $("#mg-llm-delete"); if (d0) d0.addEventListener("click", remove);
    var f = $("#mg-llm-clear"); if (f) f.addEventListener("click", forget);
    var d = $("#mg-deep-llm"); if (d) d.addEventListener("click", function () { runDeep(); });
    var g = $("#mg-llm-gate"); if (g) g.addEventListener("click", askGate);
    var ex = $("#mg-llm-export"); if (ex) ex.addEventListener("click", exportConnections);
    var im = $("#mg-llm-import"), file = $("#mg-llm-import-file");
    if (im && file) im.addEventListener("click", function () { file.click(); });
    if (file) file.addEventListener("change", function () { importConnections(file.files && file.files[0]); file.value = ""; });
    var r = $("#mg-llm-restore"); if (r) r.addEventListener("click", restore);
    /* A new offline run is the new reference point for the LLM delta, so the
       snapshot taken by an earlier deep parse must not survive it. */
    var run = $("#mg-run");
    if (run) run.addEventListener("click", function () { offlineReport = null; setRestore(false); });
    /* Another tab may save or delete a connection; the list is shared storage,
       so the panel follows it instead of showing a stale menu. */
    if (typeof global.addEventListener === "function") {
      global.addEventListener("storage", function (ev) {
        if (!ev || (ev.key !== U.MathesisLLM.PROFILES_KEY && ev.key !== U.MathesisLLM.CONFIG_KEY)) return;
        paintProfiles(saved ? saved.value : "");
        status("connections changed in another tab", "muted");
      });
    }
    /* The page guard watches for this: a panel that initialised must be able to
       say so, otherwise "ready" and "silently dead" look identical. */
    try { document.dispatchEvent(new CustomEvent("u3ve:llm-ready", { detail: { providers: select ? select.options.length : 0 } })); } catch (e) {}
  }

  U.MathesisLLMUI = { init: init, runDeep: runDeep, askGate: askGate, test: test, verify: verify, diagnose: diagnose, config: config, forget: forget, load: load, persist: persist,
    save: save, use: use, remove: remove, restore: restore, ladderContext: ladderContext, steps: steps,
    exportConnections: exportConnections, importConnections: importConnections };
  /* A UI module is inert without a document: the domain tests load every
     mathesis/*.js file into a bare context. */
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})(typeof window !== "undefined" ? window : globalThis);

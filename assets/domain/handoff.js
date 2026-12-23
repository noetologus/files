/* HandoffEnvelope contract (TZ v27 §4). A sealed artifact is self-describing:
   schema, kind, origin, payload, checksum, tier and TTL. This module is pure:
   clock and storage are injected. Errors are returned as {ok:false, code:"H-xx"};
   expected refusals never throw. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.handoff/2.2";
  var TTL = 86400;
  var MAX_BYTES = 32768;

  /* assets/version.js owns the number; "unknown" is honest when a page forgets it. */
  function appVersion() { return (U.VERSION && U.VERSION.text) || "unknown"; }
  var KINDS = { bank: 1, mir: 1, evidence: 1, "solver-task": 1, "model-spec": 1, report: 1 };
  var PAGES = { mathesis: 1, synthesis: 1, nexus: 1, atlas: 1, index: 1, solver: 1, pipeline: 1, workbench: 1 };
  /* The product calls index.html "the stand" and the solver button passes that
     word, so one page had two names and seal() refused the second with H-07.
     The set stays closed: a caller's alias is rewritten, never added. */
  var PAGE_ALIASES = { stand: "index" };
  function canonicalPage(page) { return PAGE_ALIASES[page] || page; }
  var TIERS = { A: 1, B: 1, C: 1 };
  /* 2.2: a bank may carry the participant class and the rule behind it, so the
     receiving page can show why a name is an object and not a measurement. */
  var ENTITY_CLASSES = {
    object: 1, attribute: 1, place: 1, source: 1, medium: 1, process: 1,
    container: 1, gloss: 1, ordinal_instance: 1, "stable_id": 1
  };
  var ACTIONS = {
    "send-bank": 1, "send-bank-node": 1, "send-bank-back": 1, "open-in-stand": 1, "export-file": 1,
    "import-file": 1, "export-url": 1, "import-url": 1, "copy-bank": 1,
    "send-to-solver": 1, "return-to-mathesis": 1, "import-task": 1,
    "export-mir": 1, "import-mir": 1, "export-evidence": 1, "import-evidence": 1,
    "journal": 1, "send-task": 1
  };
  var MESSAGES = {
    "H-01": "Перенос не найден. Нажмите «Отправить» в студии-источнике.",
    "H-02": "Версия формата не поддерживается: {schema}. Обновите стенд или страницу-источник.",
    "H-03": "Конверт повреждён ({envelopeId}). Отправьте банк заново.",
    "H-04": "Срок переноса истёк (24 ч). Отправьте банк заново.",
    "H-05": "Банк не прошёл проверку: {field}. Проверьте черновик.",
    "H-06": "Неизвестный тип переноса: {kind}.",
    "H-07": "Действие источника не зарегистрировано: {action}.",
    "H-08": "Конверт не читается. Отправьте банк заново.",
    "H-09": "Этот перенос уже применён.",
    "H-10": "Хранилище недоступно ({reason}). Используйте экспорт в файл.",
    "H-11": "Конверт слишком велик для канала — используйте файл.",
    "H-12": "Ссылка переноса некорректна.",
    "H-13": "Проверка целостности не пройдена: ожидался {expected}, получен {actual}.",
    "H-14": "В конверте отсутствует обязательное поле: {field}.",
    "H-15": "Старый ключ перенесён: {key}."
  };

  function message(code, params) {
    var s = MESSAGES[code] || "Ошибка переноса " + code;
    Object.keys(params || {}).forEach(function (k) { s = s.replace(new RegExp("\\{" + k + "\\}", "g"), String(params[k])); });
    return s;
  }
  function fail(code, params) { return { ok: false, code: code, message: message(code, params) }; }
  function nowOf(clock) { return clock && typeof clock.now === "function" ? Number(clock.now()) : 0; }

  function canonical(payload) {
    if (!U.CanonicalJSON) throw new Error("handoff: canonical-json.js is not loaded");
    return U.CanonicalJSON.stringify(payload);
  }
  function utf8Length(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(String(str)).length;
    if (!U.FNV1a || typeof U.FNV1a.utf8Bytes !== "function") throw new Error("handoff: fnv1a.js is not loaded");
    return U.FNV1a.utf8Bytes(str).length;
  }
  /* JSON has no NaN/Infinity. A bank may leave an output range open; sealing
     must not fail merely because such a placeholder exists. Convert only the
     values JSON cannot carry, leaving every real measurement untouched. */
  function jsonSafe(value, seen) {
    seen = seen || [];
    if (value === null) return null;
    var t = typeof value;
    if (t === "number") return isFinite(value) ? value : null;
    if (t === "string" || t === "boolean") return value;
    if (t === "undefined" || t === "function" || t === "symbol") return undefined;
    if (t !== "object") return value;
    if (seen.indexOf(value) >= 0) throw new TypeError("handoff: circular payload");
    seen.push(value);
    var out;
    if (Array.isArray(value)) {
      out = value.map(function (x) { var v = jsonSafe(x, seen); return v === undefined ? null : v; });
    } else {
      out = {};
      Object.keys(value).forEach(function (k) {
        var v = jsonSafe(value[k], seen);
        if (v !== undefined) out[k] = v;
      });
    }
    seen.pop();
    return out;
  }
  function checksum(payload) {
    if (!U.FNV1a || typeof U.FNV1a.hex64 !== "function") throw new Error("handoff: fnv1a.js is not loaded");
    return "fnv1a-64:" + U.FNV1a.hex64(canonical(payload));
  }
  /* Identity binds both payload and origin, so two sends of the same bank
     from different pages (or at different times) are distinct envelopes. */
  function envelopeId(payload, origin) {
    if (!U.FNV1a || typeof U.FNV1a.hex64 !== "function") throw new Error("handoff: fnv1a.js is not loaded");
    var hex = U.FNV1a.hex64(canonical({ payload: payload, origin: origin || {} }));
    return "he-" + hex.slice(0, 12);
  }

  function validatePayload(kind, payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, field: "payload" };
    if (kind === "bank") {
      if (!payload.schema || !/^u3ve\.bank\/1\.[0-9]+$/.test(String(payload.schema))) return { ok: false, field: "schema" };
      if (!payload.symbols || typeof payload.symbols !== "object") return { ok: false, field: "symbols" };
      if (!Array.isArray(payload.equations)) return { ok: false, field: "equations" };
      if (!Array.isArray(payload.constraints)) return { ok: false, field: "constraints" };
      if (payload.entities != null) {
        if (!Array.isArray(payload.entities)) return { ok: false, field: "entities" };
        for (var i = 0; i < payload.entities.length; i++) {
          var row = payload.entities[i];
          if (!row || typeof row !== "object" || !String(row.name || "").trim()) return { ok: false, field: "entities.name" };
          if (!ENTITY_CLASSES[String(row["class"] || "")]) return { ok: false, field: "entities.class" };
        }
      }
      return { ok: true };
    }
    if (kind === "mir") {
      if (!payload.schema && !payload.project_id) return { ok: false, field: "schema" };
      return { ok: true };
    }
    if (kind === "evidence") {
      if (!Array.isArray(payload.items)) return { ok: false, field: "items" };
      return { ok: true };
    }
    if (kind === "solver-task") {
      if (!payload.task && !payload.bank && !payload.text) return { ok: false, field: "task" };
      return { ok: true };
    }
    if (kind === "model-spec") {
      if (!payload.id) return { ok: false, field: "id" };
      if (!payload.formulaText && !(payload.synth && payload.synth.bank)) return { ok: false, field: "formulaText" };
      return { ok: true };
    }
    if (kind === "report") {
      if (!Array.isArray(payload.journal)) return { ok: false, field: "journal" };
      return { ok: true };
    }
    return { ok: false, field: "kind" };
  }

  function seal(kind, payload, meta) {
    meta = meta || {};
    if (!KINDS[kind]) return fail("H-06", { kind: kind });
    var action = (meta.origin && meta.origin.action) || meta.action || "send-bank";
    if (!ACTIONS[action]) return fail("H-07", { action: action });
    var page = canonicalPage((meta.origin && meta.origin.page) || meta.page || "mathesis");
    if (!PAGES[page]) return fail("H-07", { action: page });
    var tier = String(meta.tier || "B");
    if (!TIERS[tier]) return fail("H-14", { field: "tier" });
    var safe;
    try { safe = jsonSafe(payload); } catch (e) { return fail("H-05", { field: "payload" }); }
    var pv = validatePayload(kind, safe);
    if (!pv.ok) return fail("H-05", { field: pv.field });
    var body;
    try { body = canonical(safe); } catch (e) { return fail("H-05", { field: "payload" }); }
    if (utf8Length(body) > MAX_BYTES) return fail("H-11");
    var ts = Number(meta.ts);
    if (!isFinite(ts) || ts <= 0) ts = nowOf(meta.clock);
    var origin = {
      page: page,
      action: action,
      ts: ts,
      appVersion: String(meta.appVersion || appVersion())
    };
    var sum = checksum(safe);
    var env = {
      schema: SCHEMA,
      kind: kind,
      origin: origin,
      payload: safe,
      checksum: sum,
      tier: tier,
      expiresAt: ts + Number(meta.ttl || TTL),
      envelopeId: envelopeId(safe, origin)
    };
    return { ok: true, envelope: env };
  }

  function validate(env, now, opts) {
    opts = opts || {};
    if (!env || typeof env !== "object") return fail("H-08");
    var schema = String(env.schema || "");
    var m = /^u3ve\.handoff\/(\d+)\.(\d+)$/.exec(schema);
    if (!m) return fail("H-02", { schema: schema || "—" });
    if (Number(m[1]) !== 2) return fail("H-02", { schema: schema });
    if (!KINDS[env.kind]) return fail("H-06", { kind: env.kind });
    if (!env.tier || !TIERS[env.tier]) return fail("H-14", { field: "tier" });
    if (!env.origin || typeof env.origin !== "object" || !env.origin.page || !env.origin.action) {
      return fail("H-05", { field: "origin" });
    }
    if (!PAGES[canonicalPage(env.origin.page)]) return fail("H-07", { action: env.origin.page });
    if (!ACTIONS[env.origin.action]) return fail("H-07", { action: env.origin.action });
    var pv = validatePayload(env.kind, env.payload);
    if (!pv.ok) return fail("H-05", { field: pv.field });
    var expected;
    try { expected = checksum(env.payload); } catch (e) { return fail("H-03", { envelopeId: env.envelopeId || "—" }); }
    if (String(env.checksum) !== expected) return fail("H-03", { envelopeId: env.envelopeId || "—" });
    var wantId = envelopeId(env.payload, env.origin || {});
    if (String(env.envelopeId) !== wantId) return fail("H-13", { expected: wantId, actual: env.envelopeId });
    var t = Number(now);
    if (!isFinite(t)) t = nowOf(opts.clock);
    if (Number(env.expiresAt) <= t) return fail("H-04");
    if (opts.seen && opts.seen[env.envelopeId]) {
      return { ok: false, code: "H-09", message: message("H-09"), duplicate: true, envelope: env };
    }
    return { ok: true, code: null, envelope: env, payload: env.payload, warning: null };
  }

  function read(raw, now, opts) {
    if (raw == null || raw === "") return fail("H-01");
    var env;
    try { env = typeof raw === "string" ? JSON.parse(raw) : raw; }
    catch (e) { return fail("H-08"); }
    return validate(env, now, opts);
  }

  function make(meta) {
    var ts = nowOf(meta && meta.clock);
    return { schema: SCHEMA, kind: null, origin: { page: (meta && meta.page) || "index", action: (meta && meta.action) || "send-bank", ts: ts, appVersion: appVersion() }, payload: null, checksum: "", tier: (meta && meta.tier) || "B", expiresAt: ts + TTL, envelopeId: "" };
  }

  /* Migrate v20 keys. Returns the artifacts it found; the caller owns removal. */
  function legacy(storage) {
    var out = { bank: null, modelSpec: null, solverTask: null, removed: [], errors: [] };
    if (!storage) return out;
    try {
      var b = storage.getItem("u3ve.mathgen.pending");
      if (b) {
        var bank = JSON.parse(b);
        if (bank && bank.schema && /^u3ve\.bank\/1\.[012]$/.test(bank.schema)) out.bank = bank;
        else out.errors.push({ key: "u3ve.mathgen.pending", code: "H-05" });
        out.removed.push("u3ve.mathgen.pending");
      }
    } catch (e) { out.errors.push({ key: "u3ve.mathgen.pending", code: "H-08" }); out.removed.push("u3ve.mathgen.pending"); }
    try {
      var s = storage.getItem("u3ve.synth.pending");
      if (s) {
        var model = JSON.parse(s);
        if (model && model.id) out.modelSpec = model;
        else out.errors.push({ key: "u3ve.synth.pending", code: "H-05" });
        out.removed.push("u3ve.synth.pending");
      }
    } catch (e) { out.errors.push({ key: "u3ve.synth.pending", code: "H-08" }); out.removed.push("u3ve.synth.pending"); }
    try {
      var t = storage.getItem("u3ve.solver.pending");
      if (t) {
        var task = JSON.parse(t);
        if (task && (task.task || task.bank)) out.solverTask = task;
        else out.errors.push({ key: "u3ve.solver.pending", code: "H-05" });
        out.removed.push("u3ve.solver.pending");
      }
    } catch (e) { out.errors.push({ key: "u3ve.solver.pending", code: "H-08" }); out.removed.push("u3ve.solver.pending"); }
    return out;
  }

  function sweep(storage, keys, now, journal) {
    var out = { removed: [], kept: [], errors: [] };
    if (!storage) return out;
    (keys || []).forEach(function (key) {
      var raw;
      try { raw = storage.getItem(key); } catch (e) { out.errors.push({ key: key, code: "H-10" }); return; }
      if (raw == null) return;
      var res = read(raw, now);
      if (res.ok && res.code !== "H-09") { out.kept.push(key); return; }
      if (res.code === "H-09") { out.kept.push(key); return; }
      try { storage.removeItem(key); } catch (e2) { out.errors.push({ key: key, code: "H-10" }); return; }
      out.removed.push(key);
      if (journal) journal.push({ ts: Number(now) || 0, key: key, code: res.code, channel: "localStorage" });
    });
    return out;
  }

  U.Handoff = {
    SCHEMA: SCHEMA, TTL: TTL, MAX_BYTES: MAX_BYTES, KINDS: KINDS, ACTIONS: ACTIONS, MESSAGES: MESSAGES,
    message: message, fail: fail, canonical: canonical, checksum: checksum, envelopeId: envelopeId,
    utf8Length: utf8Length, validatePayload: validatePayload, seal: seal, validate: validate, read: read,
    make: make, legacy: legacy, sweep: sweep
  };
})(typeof window !== "undefined" ? window : globalThis);

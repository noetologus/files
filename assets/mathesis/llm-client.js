/* BYOK LLM connector for Mathesis: a provider-neutral client, the task contract
   that goes out, and the gate that decides what may come back.
   It is a domain/application module — no DOM, no clock of its own, no storage
   of its own: the caller injects fetch, storage and clock. Nothing here
   executes model text: every equation goes through the same safe AST parser as
   the rest of the stand, and a row that does not parse is refused, never
   "repaired".

   v30 contract (this file owns it):
   - the request is a task envelope (`u3ve.mathesis.llm-task/1.1`) that carries
     the text, the local ladder state and the rows the local pipeline already
     found, so the model completes a known gap instead of re-inventing a model;
   - the answer is `u3ve.mathesis.llm-payload/1.2` where every row may carry a
     `quote`, and a quote is checked against the text. A quote that is really
     there becomes an evidence fact with a real span (that is what the L0 gate
     reads); a paraphrase is kept but marked unverified and earns no level;
   - dimensional homogeneity is computed here by the unit algebra, never taken
     from the model's word;
   - the model's rows are merged into the local artifacts, so it can only add
     evidence, never erase what the deterministic pipeline already proved. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var CONFIG_KEY = "u3ve.mathesis.llm";
  var PROFILES_KEY = "u3ve.mathesis.llm.profiles";
  /* The legacy single slot is read once for migration and then removed; every
     new key is addressed by the profile it belongs to. */
  var KEY_KEY = "u3ve.mathesis.llm.key";
  var KEY_PREFIX = "u3ve.mathesis.llm.keys.";
  var SCHEMA = "u3ve.mathesis.llm/1.2";
  var TASK_SCHEMA = "u3ve.mathesis.llm-task/1.1";
  var PAYLOAD_SCHEMA = "u3ve.mathesis.llm-payload/1.2";
  var LEGACY_PAYLOAD_SCHEMAS = ["u3ve.mathesis.llm-payload/1.0", "u3ve.mathesis.llm-payload/1.1"];
  var PROFILES_SCHEMA = "u3ve.mathesis.llm-profiles/1.1";

  /* `kind` is the wire protocol, not the vendor: five of these speak the OpenAI
     chat-completions dialect, which is why one builder covers them. */
  /* The handoff validator refuses any entity class outside this set, so the
     connector maps an unknown class to `object` and says so, instead of letting
     a model's vocabulary break the envelope at the far end. */
  var ENTITY_CLASSES = ["object", "attribute", "place", "source", "medium", "process", "container", "gloss", "ordinal_instance", "stable_id"];
  /* The sort a symbol may claim. The L2 gate reads these; a symbol that claims
     none counts as an untyped violation, which is the honest reading. */
  var SORTS = ["quantity", "asset", "process", "entity", "place"];
  var LAW_KINDS = ["balance", "closure", "constitutive", "definition", "constraint"];
  var ROLES = ["independent", "output", "parameter", "constant"];

  var PROVIDERS = [
    { id: "openai", label: "OpenAI", kind: "openai", baseUrl: "https://api.openai.com/v1", models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"], needsKey: true, contextWindow: 128000,
      note: "Browser calls with your own key; the key is billed to you." },
    { id: "anthropic", label: "Anthropic Claude", kind: "anthropic", baseUrl: "https://api.anthropic.com/v1", models: ["claude-sonnet-4-5", "claude-haiku-4-5"], needsKey: true, contextWindow: 200000,
      note: "Needs the direct-browser-access header, which the client sends." },
    { id: "gemini", label: "Google Gemini", kind: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", models: ["gemini-2.5-flash", "gemini-2.5-pro"], needsKey: true, contextWindow: 1000000,
      note: "The key travels in the query string, as the API requires." },
    { id: "openrouter", label: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", models: ["openai/gpt-4o-mini", "anthropic/claude-3.5-sonnet"], needsKey: true, contextWindow: 128000 },
    { id: "deepseek", label: "DeepSeek", kind: "openai", baseUrl: "https://api.deepseek.com/v1", models: ["deepseek-chat"], needsKey: true, contextWindow: 64000 },
    { id: "qwen", label: "Qwen · DashScope (direct)", kind: "openai",
      baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
      baseUrlVariants: [
        "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        "https://dashscope.aliyuncs.com/compatible-mode/v1"
      ],
      models: ["qwen-flash", "qwen-plus", "qwen-turbo", "qwen-max", "qwen3-32b", "qwen3-235b-a22b"],
      modelsHint: ["qwen-flash", "qwen-plus", "qwen-turbo", "qwen-max", "qwen3-32b", "qwen3-235b-a22b"],
      needsKey: true, jsonMode: "prompt", contextWindow: 131072,
      note: "DashScope International answers browser CORS preflights, so this preset calls the model directly with your key. Verify the exact model id via /models. A Token Plan key belongs to the separate Token Plan preset." },
    { id: "qwen-token-plan", label: "Qwen · Token Plan (proxy required)", kind: "openai",
      baseUrl: "https://token-plan.maas.qwencloudapi.com/compatible-mode/v1",
      baseUrlVariants: ["https://token-plan.maas.qwencloudapi.com/compatible-mode/v1"],
      models: ["qwen-flash", "qwen-plus", "qwen-turbo", "qwen-max", "qwen3-32b", "qwen3-235b-a22b"],
      modelsHint: ["qwen-flash", "qwen-plus", "qwen-turbo", "qwen-max", "qwen3-32b", "qwen3-235b-a22b"],
      needsKey: true, needsProxy: true, jsonMode: "prompt", contextWindow: 131072,
      note: "The Token Plan host does not send Access-Control-Allow-Origin. Use tools/llm-relay.py (loopback) or the host /llm-proxy/qwen/ route; for a direct browser call switch to the DashScope direct preset." },
    { id: "ollama", label: "Ollama (local)", kind: "openai", baseUrl: "http://localhost:11434/v1", models: ["llama3.1", "qwen2.5", "mistral"], needsKey: false, contextWindow: 8192,
      note: "Start it with OLLAMA_ORIGINS set to this page's origin." },
    { id: "lmstudio", label: "LM Studio (local)", kind: "openai", baseUrl: "http://localhost:1234/v1", models: ["local-model"], needsKey: false, contextWindow: 8192 },
    { id: "custom", label: "Custom endpoint", kind: "openai", baseUrl: "", models: [""], needsKey: false, contextWindow: 32000,
      note: "Any OpenAI-compatible base URL, including a gateway in front of a local model." }
  ];

  function provider(id) {
    for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i];
    return null;
  }
  var TOKEN_PLAN_HOST = "token-plan.maas.qwencloudapi.com";
  /* `qwencloudapi.com` is the host that resolves. `qwencodeapi.com` is the
     spelling people copy from notes and it has no DNS record, so it is
     canonicalised to the resolvable host once, visibly, instead of surfacing
     as an unreachable endpoint. */
  var TOKEN_PLAN_ALIASES = ["token-plan.maas.qwencodeapi.com"];
  function hostOf(value) {
    try { return new URL(str(value)).hostname.toLowerCase(); } catch (e) { return ""; }
  }
  function isTokenPlanHost(value) {
    var h = hostOf(value);
    return h === TOKEN_PLAN_HOST || TOKEN_PLAN_ALIASES.indexOf(h) >= 0;
  }
  function canonicalTokenPlan(value) {
    var u = str(value);
    if (!isTokenPlanHost(u)) return u;
    var h = hostOf(u);
    if (h === TOKEN_PLAN_HOST) return u;
    return u.replace(/token-plan\.maas\.qwencodeapi\.com/i, TOKEN_PLAN_HOST);
  }
  function isDashscopeHost(value) {
    var h = hostOf(value);
    return ["dashscope-intl.aliyuncs.com","dashscope.aliyuncs.com"].includes(h);
  }
  function str(v) { return String(v == null ? "" : v).trim(); }
  function num(v) { return typeof v === "number" && isFinite(v); }
  function trimSlash(u) { return str(u).replace(/\/+$/, ""); }
  function asArray(v) { return Array.isArray(v) ? v : []; }

  function defaults() {
    return {
      schema: SCHEMA, name: "", provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini",
      key: "", keyRef: "", proxy: "", remember: false, temperature: 0, maxTokens: 8000, contextWindow: 0,
      jsonMode: "auto", lastTest: null
    };
  }
  function cleanKey(value) {
    return str(value).replace(/^Bearer\s+/i, "").replace(/^["']|["']$/g, "").trim();
  }
  /* Users paste the endpoint they copied from a provider's docs, which is
     often the full method URL, not the base. Strip the method tail and the
     known version-less origins so the client does not append a second path. */
  function cleanBaseUrl(value, p) {
    var u = trimSlash(str(value));
    u = u.replace(/\/(chat\/completions|completions|messages|models)$/i, "");
    if (p && p.kind === "gemini") u = u.replace(/\/models\/[^/]+(:generateContent)?$/i, "");
    if (p && p.id === "openai" && /^https?:\/\/api\.openai\.com$/i.test(u)) u += "/v1";
    if (p && p.id === "anthropic" && /^https?:\/\/api\.anthropic\.com$/i.test(u)) u += "/v1";
    if (p && p.id === "deepseek" && /^https?:\/\/api\.deepseek\.com$/i.test(u)) u += "/v1";
    if (p && p.id === "openrouter" && /^https?:\/\/openrouter\.ai$/i.test(u)) u += "/api/v1";
    if (p && p.id === "gemini" && /^https?:\/\/generativelanguage\.googleapis\.com$/i.test(u)) u += "/v1beta";
    if (p && (["qwen","qwen-token-plan"].includes(p.id)) && /^https?:\/\/(dashscope-intl\.aliyuncs\.com|dashscope\.aliyuncs\.com|token-plan\.maas\.qwencloudapi\.com|token-plan\.maas\.qwencodeapi\.com)$/i.test(u)) u += "/compatible-mode/v1";
    if (p && (["qwen","qwen-token-plan"].includes(p.id))) u = canonicalTokenPlan(u);
    return u;
  }
  function normalizeConfig(input) {
    var base = defaults(), out = Object.assign(base, input && typeof input === "object" ? input : {});
    var p = provider(out.provider);
    if (!p) { out.provider = base.provider; p = provider(base.provider); }
    /* A saved v30.1 `qwen` profile may point at the Token Plan host. Treat that
       as the proxy-required preset instead of letting it attempt a direct call
       that the browser will block. The inverse keeps a pasted DashScope URL on
       the direct preset. */
    if (p.id === "qwen" && isTokenPlanHost(out.baseUrl)) { out.provider = "qwen-token-plan"; p = provider(out.provider); }
    else if (p.id === "qwen-token-plan" && isDashscopeHost(out.baseUrl)) { out.provider = "qwen"; p = provider(out.provider); }
    if (!str(out.baseUrl)) out.baseUrl = p.baseUrl;
    out.baseUrl = cleanBaseUrl(out.baseUrl, p);
    out.model = str(out.model) || (p.models[0] || "");
    if (p.kind === "gemini") out.model = out.model.replace(/^models\//i, "");
    out.key = cleanKey(out.key);
    out.name = str(out.name);
    out.keyRef = str(out.keyRef);
    out.proxy = trimSlash(str(out.proxy));
    out.temperature = num(Number(out.temperature)) ? Number(out.temperature) : 0;
    out.maxTokens = num(Number(out.maxTokens)) ? Math.max(64, Math.min(32000, Number(out.maxTokens))) : 8000;
    out.contextWindow = num(Number(out.contextWindow)) && Number(out.contextWindow) > 0
      ? Math.max(2048, Math.min(2000000, Number(out.contextWindow)))
      : (p.contextWindow || 32000);
    out.jsonMode = /^(auto|json_object|prompt)$/.test(str(out.jsonMode)) ? str(out.jsonMode) : "auto";
    out.remember = !!out.remember;
    out.lastTest = out.lastTest && typeof out.lastTest === "object" ? out.lastTest : null;
    return out;
  }
  /* The storage slot is derived from the connection, not from the vendor: two
     OpenAI profiles may hold two different keys. A rename keeps the slot the
     profile was saved under, so "Use" never picks up a neighbour's secret. */
  function keyRefFor(cfg) {
    var c = normalizeConfig(cfg);
    if (c.keyRef) return c.keyRef;
    var seed = c.name || (c.provider + "-" + c.model);
    var ref = seed.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
    return ref || "default";
  }
  function keySlot(cfg) { return KEY_PREFIX + keyRefFor(cfg); }
  /* A connection is a name, an endpoint and a model. The name is what the user
     sees in the panel and in the report; without it a saved endpoint is an
     anonymous row that nobody can pick again. */
  function connectionName(cfg) {
    var c = normalizeConfig(cfg);
    if (c.name) return c.name;
    var p = provider(c.provider);
    return (p ? p.label : c.provider) + (c.model ? " · " + c.model : "");
  }
  /* Storage is a port: the page passes localStorage, a test passes a map. A key
     is only written when the user asked to remember it; otherwise it lives in
     the panel for this tab only. */
  function loadConfig(storage) {
    try {
      var raw = storage && storage.getItem(CONFIG_KEY);
      if (!raw) return defaults();
      return normalizeConfig(JSON.parse(raw));
    } catch (e) { return defaults(); }
  }
  function saveConfig(storage, cfg) {
    var clean = normalizeConfig(cfg);
    /* The secret belongs to its slot, never to the connection record. Keeping
       it here leaked the key into localStorage even when the user asked for a
       tab-only session, and made export/report scrubbing depend on every
       caller remembering to strip it. */
    var stored = Object.assign({}, clean, { key: "" });
    try { if (storage) storage.setItem(CONFIG_KEY, JSON.stringify(stored)); } catch (e) {}
    return clean;
  }
  function clearConfig(storage) { try { if (storage) storage.removeItem(CONFIG_KEY); } catch (e) {} }

  /* Named profiles: what "the connection is saved" means. The secret is never in
     here — profiles hold the endpoint, the model and the name; the key is a
     separate slot (tab-only unless the user asked to remember it). */
  function emptyProfiles() { return { schema: PROFILES_SCHEMA, active: "", items: {} }; }
  function profilesDoc(storage) {
    try {
      var raw = storage && storage.getItem(PROFILES_KEY);
      var doc = raw ? JSON.parse(raw) : null;
      if (!doc || typeof doc !== "object") return emptyProfiles();
      doc.schema = PROFILES_SCHEMA;
      doc.items = doc.items && typeof doc.items === "object" ? doc.items : {};
      doc.active = str(doc.active);
      return doc;
    } catch (e) { return emptyProfiles(); }
  }
  function writeProfiles(storage, doc) {
    try { if (storage) storage.setItem(PROFILES_KEY, JSON.stringify(doc)); } catch (e) {}
    return doc;
  }
  function publicProfile(cfg) {
    var c = normalizeConfig(cfg);
    return {
      provider: c.provider, baseUrl: c.baseUrl, model: c.model, temperature: c.temperature,
      maxTokens: c.maxTokens, contextWindow: c.contextWindow, jsonMode: c.jsonMode,
      remember: c.remember, keyRef: keyRefFor(c), lastTest: c.lastTest || null, proxy: c.proxy || ""
    };
  }
  function listProfiles(storage) {
    var doc = profilesDoc(storage);
    return Object.keys(doc.items).sort().map(function (name) {
      var p = doc.items[name] || {};
      return {
        name: name, provider: p.provider || "", baseUrl: p.baseUrl || "", model: p.model || "",
        proxy: p.proxy || "",
        keyRef: p.keyRef || keyRefFor({ name: name, provider: p.provider, model: p.model }),
        lastTest: p.lastTest || null, active: doc.active === name
      };
    });
  }
  function saveProfile(storage, cfg) {
    var c = normalizeConfig(cfg);
    var name = c.name || connectionName(c);
    var doc = profilesDoc(storage);
    doc.items[name] = publicProfile(Object.assign({}, c, { name: name }));
    doc.active = name;
    writeProfiles(storage, doc);
    return { ok: true, name: name, keyRef: doc.items[name].keyRef, profiles: listProfiles(storage) };
  }
  function loadProfile(storage, name) {
    var doc = profilesDoc(storage);
    var p = doc.items[str(name)];
    if (!p) return { ok: false, code: "LLM-PROFILE-NOT-FOUND", name: str(name) };
    doc.active = str(name);
    writeProfiles(storage, doc);
    return { ok: true, name: str(name), keyRef: p.keyRef || keyRefFor({ name: str(name) }), config: normalizeConfig(Object.assign({ name: str(name) }, p)) };
  }
  function deleteProfile(storage, name) {
    var doc = profilesDoc(storage);
    var had = !!doc.items[str(name)];
    delete doc.items[str(name)];
    if (doc.active === str(name)) doc.active = "";
    writeProfiles(storage, doc);
    return { ok: had, name: str(name), profiles: listProfiles(storage) };
  }
  /* Export/import carry endpoints and names, never a secret. */
  function exportProfiles(storage) {
    var doc = profilesDoc(storage);
    var items = {};
    Object.keys(doc.items).forEach(function (name) {
      var p = Object.assign({}, doc.items[name]);
      delete p.key;
      items[name] = p;
    });
    return { schema: "u3ve.mathesis.llm-profiles-export/1.0", active: doc.active, items: items };
  }
  function importProfiles(storage, input, opts) {
    opts = opts || {};
    var src = input && typeof input === "object" ? input : {};
    var items = src.items && typeof src.items === "object" ? src.items : src;
    var doc = profilesDoc(storage), added = 0, refused = [];
    Object.keys(items || {}).forEach(function (name) {
      var p = items[name];
      if (!p || typeof p !== "object") { refused.push({ name: name, reason: "not an object" }); return; }
      if (p.key) { refused.push({ name: name, reason: "contains a key; keys are never imported" }); return; }
      var clean = normalizeConfig(Object.assign({}, p, { name: name, key: "", keyRef: p.keyRef || keyRefFor({ name: name, provider: p.provider, model: p.model }) }));
      if (!provider(clean.provider)) { refused.push({ name: name, reason: "unknown provider" }); return; }
      if (!clean.baseUrl) { refused.push({ name: name, reason: "empty base URL" }); return; }
      doc.items[name] = publicProfile(clean);
      added++;
    });
    if (!opts.merge) doc.active = doc.active || str(src.active);
    writeProfiles(storage, doc);
    return { ok: true, added: added, refused: refused, profiles: listProfiles(storage) };
  }

  /* The key slot: sessionStorage by default (gone when the tab closes), the
     local one only when the user ticked "remember". A named connection owns a
     slot; the legacy global key is only used by a caller that supplies no
     connection at all, so migration and old tests keep working. */
  function slotFor(cfg) {
    var raw = cfg && typeof cfg === "object" ? cfg : {};
    return keySlot(raw);
  }
  function saveKey(browserStorage, session, cfg) {
    var c = normalizeConfig(cfg);
    var slot = slotFor(cfg);
    try {
      if (!session) return c.keyRef || keyRefFor(c);
      if (c.remember) {
        if (browserStorage) browserStorage.setItem(slot, c.key);
        session.removeItem(slot);
      } else {
        if (c.key) session.setItem(slot, c.key); else session.removeItem(slot);
        if (browserStorage) browserStorage.removeItem(slot);
      }
      if (slot !== KEY_KEY) {
        if (browserStorage) browserStorage.removeItem(KEY_KEY);
        session.removeItem(KEY_KEY);
      }
    } catch (e) {}
    return keyRefFor(c);
  }
  function loadKey(browserStorage, session, cfg) {
    var slot = slotFor(cfg);
    try {
      var k = (session && session.getItem(slot)) || (browserStorage && browserStorage.getItem(slot)) || "";
      /* Legacy fallback only for a pre-profile config. A named connection
         must never read the old global slot: that is how OpenAI's key was
         sent to Anthropic. */
      if (!k && !str(cfg && cfg.name) && !str(cfg && cfg.keyRef)) {
        k = (session && session.getItem(KEY_KEY)) || (browserStorage && browserStorage.getItem(KEY_KEY)) || "";
      }
      return str(k);
    } catch (e) { return ""; }
  }
  function forgetKey(browserStorage, session, cfg) {
    var slot = slotFor(cfg);
    try { if (browserStorage) browserStorage.removeItem(slot); } catch (e) {}
    try { if (session) session.removeItem(slot); } catch (e) {}
    if (slot !== KEY_KEY) {
      try { if (browserStorage) browserStorage.removeItem(KEY_KEY); } catch (e) {}
      try { if (session) session.removeItem(KEY_KEY); } catch (e) {}
    }
  }
  function maskKey(key) {
    var k = str(key);
    if (!k) return "";
    if (k.length <= 8) return "•".repeat(k.length);
    return k.slice(0, 3) + "•".repeat(Math.min(12, k.length - 7)) + k.slice(-4);
  }

  /* ---- the task that goes out -------------------------------------------- */
  /* The model is asked to fill a named gap, not to imagine a model. The
     envelope carries what the local pipeline already knows, so the answer can
     be checked against it row by row. */
  function systemPrompt() {
    return [
      "You turn engineering prose into a formal system. You are a compiler, not a writer.",
      "Rules, in order of precedence:",
      "1. Use only what the text states. Never invent a number, a unit or an equation.",
      "2. A value the text does not give is null, not a guess.",
      "3. Every equation must parse as arithmetic: identifiers [A-Za-z_][A-Za-z0-9_]*, operators + - * / ^, parentheses, numbers with a dot.",
      "4. A relation the text states in words (increases, reduces, limits) becomes an equation only if the form is explicit; otherwise record it in `relations` with a sign.",
      "5. Units come from the text or are empty. Do not convert them.",
      "6. Every row must carry `quote`: the exact substring of the text that justifies it. A row whose quote is not in the text is discarded by the local gate.",
      "7. If the text does not decide something, do not decide it: put it in `refusals` with the question an engineer must answer.",
      "8. For every symbol fill `sort` (quantity|asset|process|entity|place), `pos` (noun|verb|adjective|adverb) and `unit`.",
      "9. If the text gives no unit for a symbol, set `unit:\"\"` and `unit_known:false`. Never guess a unit and never convert one.",
      "10. A relation gets `sign:1` or `sign:-1` only when the text's own verb states direction; otherwise `sign:null` and `kind:\"relates\"`.",
      "11. Answer with one JSON object and nothing else."
    ].join("\n");
  }
  function outputShape() {
    return {
      schema: PAYLOAD_SCHEMA,
      entities: [{ name: "GT1", "class": ENTITY_CLASSES.join("|"), quote: "exact text span", reason: "why it is a participant" }],
      symbols: [{ id: "P_gas", label: "gas power", unit: "MW", unit_known: true, role: ROLES.join("|"), sort: SORTS.join("|"), pos: "noun", domain: [0, 18], value: null, discrete: false, quote: "exact text span" }],
      relations: [{ from: "price", to: "cost", sign: "1|-1|null", kind: "increases|decreases|limits|relates", quote: "exact text span" }],
      equations: [{ id: "e1", lhs: "P_total", rhs: "P_wind + P_gas - P_load", law: LAW_KINDS.join("|"), quote: "exact text span" }],
      constraints: [{ id: "c1", lhs: "P_gas", op: "<=", rhs: "18", quote: "exact text span" }],
      objective: { sense: "min|max", expr: "25 * P_gas", quote: "exact text span" },
      series: [{ id: "P_load", unit: "MW", x: [1, 2, 3], y: [10.1, 12.4, 11.9], quote: "exact text span" }],
      refusals: [{ code: "TEXT-AMBIGUOUS", construct: "efficiency", why: "the text gives no curve", unlock: "what is eta at part load?" }],
      notes: ["what the text left open"]
    };
  }
  /* One addressable task per gate. A model that is asked to "close L4" returns
     signed relations; the same model asked for "a model" returns prose-shaped
     JSON that the gates then refuse. The label list mirrors ladder.js. */
  var GATE_LABELS = ["Evidence", "Terms", "Sorts", "Semantic graph", "Polarities", "Dimensions", "Laws", "System", "Validation", "Twin"];
  var GATE_TASKS = [
    { level: 0, label: GATE_LABELS[0], ask: "Give every row an exact `quote` from the text; a quote that is not a substring earns nothing." },
    { level: 1, label: GATE_LABELS[1], ask: "Name at least five terms with `pos`; include the verbs the text uses." },
    { level: 2, label: GATE_LABELS[2], ask: "Give every symbol a `sort` from the closed list; leave none untyped." },
    { level: 3, label: GATE_LABELS[3], ask: "Connect the symbols with relations and equations; at least three edges, few isolated symbols." },
    { level: 4, label: GATE_LABELS[4], ask: "Give at least three relations a `sign` of 1 or -1, each justified by a verb in the text." },
    { level: 5, label: GATE_LABELS[5], ask: "Give every quantity its `unit` from the text and make every equation dimensionally homogeneous; use `unit_known:false` when the text gives none." },
    { level: 6, label: GATE_LABELS[6], ask: "Give at least one balance or closure law, with its `law` kind and a quote." },
    { level: 7, label: GATE_LABELS[7], ask: "Close the degrees of freedom: declare the numbers the text gives as parameters and add the equations that define the outputs." },
    { level: 8, label: GATE_LABELS[8], ask: "Extract a measured series (at least six x/y pairs) and the equation that predicts it, so a holdout fit is possible." },
    { level: 9, label: GATE_LABELS[9], ask: "Describe the observation, the estimator and which parameters it updates; do not invent measurements." }
  ];
  function gateTask(level) {
    var n = Number(level);
    if (!isFinite(n)) return null;
    n = Math.max(0, Math.min(9, Math.round(n)));
    return GATE_TASKS[n];
  }
  /* `ctx` is the local state: the ladder frontier and the rows already found.
     Sending it is what turns "write me a model" into "close this specific
     gate", and it is also what lets the answer be diffed against the truth. */
  function taskEnvelope(text, ctx) {
    ctx = ctx || {};
    var ladder = ctx.ladder || null;
    var terms = asArray(ctx.terms).slice(0, 60).map(function (t) { return { lemma: str(t.lemma), pos: str(t.pos), count: t.count || 1 }; });
    var quantities = asArray(ctx.quantities).slice(0, 60).map(function (q) { return { name: str(q.name || q.lemma), unit: str(q.unit), unit_known: q.unit_known !== false }; });
    var equations = asArray(ctx.equations).slice(0, 40).map(function (e) { return { lhs: str(e.lhs), rhs: str(e.rhs) }; });
    var focusLevel = ctx.focusLevel == null ? (ladder ? ladder.level : null) : ctx.focusLevel;
    var focus = gateTask(focusLevel);
    return {
      schema: TASK_SCHEMA,
      task: "bank-draft",
      text: str(text),
      ladder: ladder ? { level: ladder.level, label: ladder.label || "", missing: asArray(ladder.missing), action: ladder.action || "" } : null,
      focus: focus ? { level: focus.level, label: focus.label, ask: focus.ask } : null,
      known: { terms: terms, quantities: quantities, equations: equations },
      rules: {
        evidence: "every row carries `quote`, an exact substring of `text`",
        units: "from the text or empty; never converted; `unit_known:false` when absent",
        sorts: "`sort`, `pos` and `unit` on every symbol",
        signs: "`sign` 1 or -1 only from an explicit verb in the text",
        numbers: "null when the text does not state them",
        refusals: "list what the text leaves open instead of deciding it"
      },
      output: outputShape()
    };
  }
  function userPrompt(text, ctx) {
    var focus = gateTask(ctx && ctx.focusLevel != null ? ctx.focusLevel : (ctx && ctx.ladder ? ctx.ladder.level : null));
    return [
      focus ? ("Close ladder gate L" + focus.level + " · " + focus.label + ": " + focus.ask) : "Close the open ladder gates for this text. Use only what it states.",
      "Task envelope (JSON):",
      JSON.stringify(taskEnvelope(text, ctx), null, 1),
      "Return one JSON object of the shape in `output` and nothing else."
    ].join("\n");
  }
  function messagesFor(text, ctx) {
    return [{ role: "user", content: userPrompt(text, ctx) }];
  }

  /* One builder for three dialects. Anthropic keeps the system prompt outside
     `messages` and needs the browser-access header; Gemini puts the model and
     the key in the path and asks for JSON in generationConfig. OpenAI's
     reasoning family rejects `temperature` and `max_tokens`; it wants
     `max_completion_tokens` and a developer message. A gateway that speaks the
     same dialect may still be old enough to reject `response_format`. The
     fallback in `send()` retries with the opposite choice, but the first
     request should already fit the model the user picked. */
  function isReasoningModel(model) {
    return /^(o\d|o\d-|o\d\.|gpt-5|gpt-5-|gpt-5\.|o3|o4)/i.test(str(model)) || /reason/i.test(str(model));
  }
  function isSameOriginProxy(baseUrl) {
    var u = str(baseUrl);
    if (/\/llm-proxy\//i.test(u)) return true;
    try {
      var parsed = new URL(u);
      return !!(global.location && parsed.origin === global.location.origin);
    } catch (e) { return false; }
  }
  /* A stand that claims to work offline must not send an unauthenticated
     request to a third party: the 401 from api.anthropic.com that the crawl
     caught proves the request left the machine, which is the one thing a
     missing key is supposed to prevent. */
  function keyRequired(cfg) {
    var c = normalizeConfig(cfg), p = provider(c.provider);
    /* keyRef is always set by normalizeConfig — it names the slot a key would
       live in, it is not a key. Only a resolved key counts. */
    if (!p || p.needsKey === false || c.key) return null;
    if (isLoopback(c.baseUrl) || isSameOriginProxy(c.baseUrl)) return null;
    return { code: "LLM-NO-KEY", status: 0, reason: "auth",
      message: "No API key for " + p.label + "; nothing was sent.",
      hint: "Paste a key in the panel, or pick a local preset (Ollama, LM Studio) that needs none.",
      unlock: "Save a key, then Test again." };
  }

  function proxyRequired(cfg) {
    var c = normalizeConfig(cfg), p = provider(c.provider);
    if (!p) return null;
    var tokenPlan = p.id === "qwen-token-plan" || isTokenPlanHost(c.baseUrl);
    if (!(p.needsProxy || tokenPlan) || c.proxy || isLoopback(c.baseUrl) || isSameOriginProxy(c.baseUrl)) return null;
    var target = (isTokenPlanHost(c.baseUrl) ? c.baseUrl : (p.baseUrl || c.baseUrl)).replace(/\/compatible-mode\/v1$/i, "");
    return { code: "LLM-CORS-PROXY-REQUIRED", status: 0,
      message: tokenPlan
        ? "The Qwen Token Plan endpoint does not send Access-Control-Allow-Origin; a browser cannot call it directly."
        : p.label + " does not send Access-Control-Allow-Origin; a browser cannot call it directly.",
      hint: tokenPlan
        ? "Switch to the Qwen · DashScope (direct) preset with https://dashscope-intl.aliyuncs.com/compatible-mode/v1 for a direct browser call, or run `RELAY_TARGET=" + target + " python3 tools/llm-relay.py` and set Proxy to http://localhost:8787. The host /llm-proxy/qwen/ route also works."
        : "Run `RELAY_TARGET=" + target + " python3 tools/llm-relay.py`, set Base URL to http://localhost:8787/compatible-mode/v1, or ask the host owner to enable /llm-proxy/qwen/. The Proxy field also accepts a loopback bridge.",
      unlock: tokenPlan
        ? "Use the direct DashScope preset, or start the relay / same-origin proxy; the key and model stay unchanged."
        : "Start the relay or use the same-origin proxy; the key and model stay unchanged." };
  }
  /* The proxy field names a real relay, not a hint. The panel asks it whether
     it is alive before a request, so a relay that was never started says so
     instead of looking like a provider outage or a silent CORS failure. */
  function routeOf(cfg) {
    var c = normalizeConfig(cfg);
    return c.proxy
      ? { mode: "relay", proxy: c.proxy, label: "relay " + c.proxy }
      : { mode: "direct", proxy: "", label: "direct" };
  }
  function relayHint(cfg) {
    var c = normalizeConfig(cfg);
    var target = canonicalTokenPlan(trimSlash(c.baseUrl) || ((provider(c.provider) || {}).baseUrl || ""));
    return "Start it in a terminal: RELAY_TARGET=" + target + " python3 tools/llm-relay.py, then keep Proxy at " + (c.proxy || "http://localhost:8787") + ".";
  }
  /* GET <proxy>/__relay: the liveness contract of tools/llm-relay.py. */
  function relayProbe(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg);
    var fetchImpl = opts.fetch || (typeof global.fetch === "function" ? global.fetch.bind(global) : null);
    var clock = opts.clock || { now: function () { return Date.now(); } };
    if (!c.proxy) return Promise.resolve({ ok: null, code: "LLM-RELAY-NONE", relay: "", target: c.baseUrl,
      message: "No proxy configured; the request goes to the endpoint directly." });
    var started = clock.now();
    if (!fetchImpl) return Promise.resolve({ ok: false, code: "LLM-NO-FETCH", relay: c.proxy, target: c.baseUrl, latencyMs: 0,
      message: "This environment has no fetch.", hint: relayHint(c) });
    var url = trimSlash(c.proxy) + "/__relay";
    var controller = typeof global.AbortController === "function" ? new global.AbortController() : null;
    var timer = null;
    if (controller && typeof global.setTimeout === "function") {
      timer = global.setTimeout(function () { try { controller.abort(); } catch (e) {} }, opts.timeoutMs || 3000);
    }
    var init = { method: "GET" };
    if (controller) init.signal = controller.signal;
    return Promise.resolve(fetchImpl(url, init)).then(function (res) {
      if (timer) global.clearTimeout(timer);
      return res.text().then(function (body) {
        var parsed = {};
        try { parsed = JSON.parse(body) || {}; } catch (e) { parsed = {}; }
        var latencyMs = Math.round(clock.now() - started);
        if (!res.ok || parsed.ok !== true) {
          return { ok: false, code: "LLM-RELAY-UNKNOWN", relay: c.proxy, target: c.baseUrl, latencyMs: latencyMs,
            message: "Something answers at " + c.proxy + ", but it is not the U3VE relay (GET /__relay did not confirm).",
            hint: "Use tools/llm-relay.py, or point Proxy at the root of that relay." };
        }
        return { ok: true, code: "LLM-RELAY-OK", relay: c.proxy, relayId: str(parsed.relay) || "u3ve.llm-relay",
          target: str(parsed.target) || c.baseUrl, latencyMs: latencyMs };
      });
    }).catch(function (err) {
      if (timer) global.clearTimeout(timer);
      return { ok: false, code: "LLM-RELAY-DEAD", relay: c.proxy, target: c.baseUrl,
        latencyMs: Math.round(clock.now() - started),
        error: { code: "LLM-RELAY-DEAD", message: String(err && err.message || err) },
        message: "Nothing answers at " + c.proxy + " (the relay is not running, or it is on another port).",
        hint: relayHint(c) };
    });
  }
  function requestBase(cfg) {
    var c = normalizeConfig(cfg);
    return c.proxy ? trimSlash(c.proxy) : trimSlash(c.baseUrl);
  }
  function buildRequest(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg);
    var p = provider(c.provider) || provider("openai");
    var messages = opts.messages || messagesFor(opts.text || "", opts.context);
    var maxTokens = num(opts.maxTokens) ? opts.maxTokens : c.maxTokens;
    var temperature = num(opts.temperature) ? opts.temperature : c.temperature;
    var system = opts.system == null ? systemPrompt() : opts.system;
    var json = opts.json !== false;
    var reasoning = isReasoningModel(c.model);
    var maxField = opts.maxTokensField || (reasoning ? "max_completion_tokens" : "max_tokens");
    var omitTemperature = opts.omitTemperature == null ? reasoning : !!opts.omitTemperature;
    var systemRole = opts.systemRole || (reasoning ? "developer" : "system");
    var jsonMode = opts.jsonMode || c.jsonMode || "auto";
    var wantFormat = json && jsonMode !== "prompt" && opts.responseFormat !== "none";
    var base = requestBase(c), url, headers = { "Content-Type": "application/json" }, body;
    if (c.proxy) headers["X-LLM-Target"] = trimSlash(c.baseUrl);
    if (p.kind === "anthropic") {
      url = base + "/messages";
      if (c.key) headers["x-api-key"] = c.key;
      headers["anthropic-version"] = "2023-06-01";
      headers["anthropic-dangerous-direct-browser-access"] = "true";
      body = { model: c.model, max_tokens: maxTokens, system: system, messages: messages };
      if (!omitTemperature) body.temperature = temperature;
    } else if (p.kind === "gemini") {
      url = base + "/models/" + encodeURIComponent(c.model) + ":generateContent" + (c.key ? "?key=" + encodeURIComponent(c.key) : "");
      body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map(function (m) { return { role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content || "") }] }; }),
        generationConfig: { maxOutputTokens: maxTokens, responseMimeType: wantFormat ? "application/json" : "text/plain" }
      };
      if (!omitTemperature) body.generationConfig.temperature = temperature;
    } else {
      url = base + "/chat/completions";
      if (c.key) headers.Authorization = "Bearer " + c.key;
      body = { model: c.model, messages: [{ role: systemRole, content: system }].concat(messages) };
      body[maxField] = maxTokens;
      if (!omitTemperature) body.temperature = temperature;
      if (wantFormat) body.response_format = { type: "json_object" };
    }
    return { url: url, init: { method: "POST", headers: headers, body: JSON.stringify(body) } };
  }

  function extractText(cfg, raw) {
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return { ok: false, error: "The endpoint returned no JSON: " + str(raw).slice(0, 160) }; }
    var p = provider(normalizeConfig(cfg).provider) || provider("openai");
    var text = null, usage = null;
    if (p.kind === "anthropic") {
      var block = (parsed.content || []).filter(function (b) { return b && b.type === "text"; })[0];
      text = block && block.text;
      usage = parsed.usage || null;
    } else if (p.kind === "gemini") {
      var cand = (parsed.candidates || [])[0] || {};
      var part = ((cand.content || {}).parts || [])[0] || {};
      text = part.text;
      usage = parsed.usageMetadata || null;
      if (!text && cand.finishReason) return { ok: false, error: "Gemini finished with " + cand.finishReason + " and no text." };
    } else {
      var choice = (parsed.choices || [])[0] || {};
      text = (choice.message || {}).content;
      usage = parsed.usage || null;
    }
    if (typeof text !== "string" || !text.trim()) {
      var finish = p.kind === "anthropic" ? parsed.stop_reason
        : p.kind === "gemini" ? ((parsed.candidates || [])[0] || {}).finishReason
        : ((parsed.choices || [])[0] || {}).finish_reason;
      if (/max_tokens|max_output|length/i.test(str(finish))) {
        return { ok: false, error: "The model hit the token limit before it wrote text (" + finish + "). Raise Max tokens or pick a non-reasoning model." };
      }
      return { ok: false, error: "The answer carried no text." };
    }
    return { ok: true, text: text, usage: usage };
  }

  function httpError(status, body, cfg) {
    var hint = "", reason = "", providerCode = "";
    var message = str(body).slice(0, 240);
    try {
      var j = JSON.parse(body);
      message = (j.error && (j.error.message || j.error.type)) || message;
      providerCode = str(j.error && j.error.code);
    } catch (e) {}
    /* The relay answers in JSON with its own code when the upstream, not the
       browser, is the problem. Passing that through as a bare LLM-HTTP 502
       hid the difference between "the relay is down" and "the provider is". */
    if (providerCode === "LLM-RELAY-NETWORK") {
      return { code: "LLM-RELAY-UPSTREAM", status: status, message: message, reason: "relay",
        hint: "The relay reached the endpoint and got a network error. Check RELAY_TARGET and this machine's access to the provider; the proxy itself is running." };
    }
    if (providerCode === "LLM-RELAY-HOST") {
      return { code: "LLM-RELAY-HOST", status: status, message: message, reason: "relay",
        hint: "The relay refused that host. Pass X-LLM-Target only for an allowlisted provider, or start the relay with RELAY_TARGET set to the Token Plan base." };
    }
    var text = str(message).toLowerCase();
    if ([401,403].includes(status)) {
      reason = "auth";
      hint = "Check the API key for this provider. A key saved for another provider returns 401 here.";
    } else if (status === 404) {
      reason = "endpoint";
      hint = "Check the Base URL and the model name. A local server also needs the /v1 path.";
    } else if (/api key|incorrect api key|invalid.*key|authentication|unauthorized|credential/.test(text)) {
      reason = "auth";
      hint = "Check the API key for this provider. A key saved for another provider returns 401 here.";
    } else if (status === 429) {
      reason = "rate";
      hint = "Rate limit or quota. Wait, or pick another model.";
    } else if (status >= 500) {
      reason = "provider";
      hint = "The provider is failing; retry or switch provider.";
    } else if ([400,422].includes(status)) {
      if (/response_format|json_object|json mode/.test(text)) {
        reason = "json-mode";
        hint = "This endpoint rejects response_format; retry with prompt-only JSON.";
      } else if (/max_completion_tokens|max_tokens/.test(text)) {
        reason = "tokens-field";
        hint = "This model wants the other token field; the client retries automatically.";
      } else if (/temperature/.test(text)) {
        reason = "temperature";
        hint = "This model rejects temperature; the client retries without it.";
      } else if (/developer|system/.test(text)) {
        reason = "system-role";
        hint = "This model wants the other system role; the client retries automatically.";
      } else {
        reason = "request";
        hint = "The endpoint rejected the request shape; the message above names the field.";
      }
    }
    return { code: "LLM-HTTP", status: status, message: message, hint: hint, reason: reason };
  }
  function isLoopback(url) {
    return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(str(url));
  }
  function networkError(err, cfg, url) {
    var message = String(err && err.message || err);
    if (err && (err.name === "AbortError" || /abort/i.test(message))) {
      return { code: "LLM-TIMEOUT", message: "No answer within the timeout.", hint: "A local model may still be loading." };
    }
    if (/content security policy|csp/i.test(message)) {
      return { code: "LLM-CSP", message: message, hint: "CSP blocked the origin. Add it to connect-src (localhost and 127.0.0.1 are allowed by the shipped pages)." };
    }
    if (/mixed content/i.test(message)) {
      return { code: "LLM-MIXED-CONTENT", message: message, hint: "An https page cannot call a plain http endpoint unless the browser treats it as localhost." };
    }
    if (isLoopback(url) && global.location && global.location.protocol === "https:") {
      return { code: "LLM-PNA", message: message,
        hint: "Chrome blocks a public https page from calling localhost (Private Network Access). Open the stand from http://localhost:8080, or run a local proxy that sends Access-Control-Allow-Private-Network: true." };
    }
    /* A loopback proxy that does not answer is a dead relay, whatever the
       browser calls it: CORS, refused connection or an aborted preflight. */
    if (cfg && cfg.proxy && isLoopback(cfg.proxy) && /failed to fetch|networkerror|load failed|fetch failed|econnrefused|aborted|cors/i.test(message)) {
      return { code: "LLM-RELAY-DEAD", status: 0,
        message: "The relay at " + cfg.proxy + " did not answer (" + message + ").",
        hint: relayHint(cfg) };
    }
    if (/cors|failed to fetch|networkerror|load failed/i.test(message)) {
      var blocked = proxyRequired(cfg);
      if (blocked) return blocked;
      return { code: "LLM-NETWORK", message: message, hint: "CORS, an unreachable host, or an offline page. For Ollama set OLLAMA_ORIGINS to this page's origin; for Qwen use the DashScope direct preset, or a relay/proxy for Token Plan." };
    }
    return { code: "LLM-NETWORK", message: message, hint: "The browser refused the request: CORS, an unreachable host, or an offline page." };
  }
  /* A 400 from an OpenAI-compatible gateway usually names one field. Retrying
     once with that field removed is cheaper than asking the user to become an
     expert in every gateway's dialect. */
  function fallbackOptions(opts, error) {
    if (!error || error.code !== "LLM-HTTP" || (![400,422].includes(error.status))) return null;
    var next = Object.assign({}, opts);
    if (error.reason === "json-mode") next.jsonMode = "prompt";
    else if (error.reason === "tokens-field") next.maxTokensField = opts.maxTokensField === "max_completion_tokens" ? "max_tokens" : "max_completion_tokens";
    else if (error.reason === "temperature") next.omitTemperature = true;
    else if (error.reason === "system-role") next.systemRole = opts.systemRole === "developer" ? "system" : "developer";
    else return null;
    next.__fallback = true;
    return next;
  }

  /* `fetch`, `clock` and `timeoutMs` are injected so a test drives a real HTTP
     server deterministically, and a page passes only the config. */
  function send(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg);
    var fetchImpl = opts.fetch || (typeof global.fetch === "function" ? global.fetch.bind(global) : null);
    var clock = opts.clock || { now: function () { return Date.now(); } };
    if (!fetchImpl) return Promise.resolve({ ok: false, error: { code: "LLM-NO-FETCH", message: "This environment has no fetch." } });
    var blocked = keyRequired(c) || proxyRequired(c);
    if (blocked) return Promise.resolve({ ok: false, error: blocked, latencyMs: 0, url: c.baseUrl, jsonMode: c.jsonMode });
    var started = clock.now();
    var timeoutMs = num(opts.timeoutMs) ? opts.timeoutMs : 120000;
    function attempt(useOpts) {
      var req = buildRequest(c, useOpts);
      var pageHttps = global.location && global.location.protocol === "https:";
      if (pageHttps && /^http:\/\//i.test(req.url) && !isLoopback(req.url)) {
        return Promise.resolve({ ok: false, error: { code: "LLM-MIXED-CONTENT",
          message: "An https page cannot call " + req.url + ".",
          hint: "Use https for the endpoint, or serve this stand from http://localhost." }, latencyMs: clock.now() - started, url: req.url, jsonMode: useOpts.jsonMode || c.jsonMode || "auto" });
      }
      var controller = typeof global.AbortController === "function" ? new global.AbortController() : null;
      var timer = null;
      if (controller && typeof global.setTimeout === "function") {
        timer = global.setTimeout(function () { try { controller.abort(); } catch (e) {} }, timeoutMs);
      }
      var init = Object.assign({}, req.init);
      if (controller) init.signal = controller.signal;
      function done(r) {
        if (timer) global.clearTimeout(timer);
        r.latencyMs = clock.now() - started;
        r.url = req.url;
        r.jsonMode = useOpts.jsonMode || c.jsonMode || "auto";
        return r;
      }
      return Promise.resolve(fetchImpl(req.url, init)).then(function (res) {
        return res.text().then(function (body) { return { res: res, body: body }; });
      }).then(function (r) {
        if (!r.res.ok) return done({ ok: false, error: httpError(r.res.status, r.body, c) });
        var out = extractText(c, r.body);
        if (!out.ok) return done({ ok: false, error: { code: "LLM-SHAPE", message: out.error } });
        return done({ ok: true, text: out.text, usage: out.usage });
      }).catch(function (err) {
        return done({ ok: false, error: networkError(err, c, req.url) });
      });
    }
    return attempt(opts).then(function (res) {
      if (res.ok) return res;
      var next = fallbackOptions(opts, res.error);
      if (!next) return res;
      return attempt(next).then(function (retry) {
        retry.fallback = true;
        retry.fallbackFrom = res.error.reason || "request";
        retry.attempts = 2;
        return retry;
      });
    });
  }

  /* Optional `/models` probe. A provider that does not expose it is not a
     failure: the chat ping is the connection test, this is extra evidence. */
  function listModels(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg);
    var p = provider(c.provider) || provider("openai");
    var fetchImpl = opts.fetch || (typeof global.fetch === "function" ? global.fetch.bind(global) : null);
    if (!fetchImpl) return Promise.resolve({ ok: false, code: "LLM-NO-FETCH", models: [] });
    var blocked = keyRequired(c) || proxyRequired(c);
    if (blocked) return Promise.resolve({ ok: false, code: blocked.code, error: blocked, models: [] });
    var base = requestBase(c), headers = {}, url;
    if (c.proxy) headers["X-LLM-Target"] = trimSlash(c.baseUrl);
    if (p.kind === "anthropic") {
      url = base + "/models";
      if (c.key) headers["x-api-key"] = c.key;
      headers["anthropic-version"] = "2023-06-01";
      headers["anthropic-dangerous-direct-browser-access"] = "true";
    } else if (p.kind === "gemini") {
      url = base + "/models" + (c.key ? "?key=" + encodeURIComponent(c.key) : "");
    } else {
      url = base + "/models";
      if (c.key) headers.Authorization = "Bearer " + c.key;
    }
    var controller = typeof global.AbortController === "function" ? new global.AbortController() : null;
    var timer = null;
    if (controller && typeof global.setTimeout === "function") timer = global.setTimeout(function () { try { controller.abort(); } catch (e) {} }, opts.timeoutMs || 10000);
    var init = { method: "GET", headers: headers };
    if (controller) init.signal = controller.signal;
    return Promise.resolve(fetchImpl(url, init)).then(function (res) {
      if (timer) global.clearTimeout(timer);
      if (!res.ok) return { ok: false, status: res.status, models: [] };
      return res.text().then(function (body) {
        var parsed = {};
        try { parsed = JSON.parse(body); } catch (e) { return { ok: false, models: [] }; }
        var rows = asArray(parsed.data || parsed.models);
        return { ok: true, models: rows.map(function (r) {
          var id = str(r && (r.id || r.name));
          return p.kind === "gemini" ? id.replace(/^models\//i, "") : id;
        }).filter(Boolean) };
      });
    }).catch(function (err) {
      if (timer) global.clearTimeout(timer);
      return { ok: false, code: networkError(err, c, url).code, models: [] };
    });
  }

  function validateModel(cfg, models) {
    var c = normalizeConfig(cfg), list = asArray(models).map(str).filter(Boolean);
    if (!c.model) return { ok: false, code: "LLM-MODEL-UNKNOWN", model: "", models: list,
      message: "No model id is set.", hint: "Pick a model from /models or enter the exact id." };
    if (!list.length) return { ok: null, code: "LLM-MODELS-UNAVAILABLE", model: c.model, models: [],
      message: "The endpoint did not return /models; the id cannot be verified here.",
      hint: "Run `curl <base>/models -H \"Authorization: Bearer KEY\"` and paste an id from the answer." };
    if (list.indexOf(c.model) >= 0) return { ok: true, code: "LLM-MODEL-OK", model: c.model, models: list };
    return { ok: false, code: "LLM-MODEL-UNKNOWN", model: c.model, models: list,
      message: "Model id `" + c.model + "` is not in /models.",
      hint: "Typical ids: " + list.slice(0, 8).join(", ") + ". A prefix such as openai/ is not part of the id." };
  }
  function verifyModel(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg), clock = opts.clock || { now: function () { return Date.now(); } };
    return listModels(c, { fetch: opts.fetch, timeoutMs: opts.timeoutMs || 15000 }).then(function (models) {
      var check = validateModel(c, models.models || []);
      check.models = models.models || [];
      check.modelsOk = !!models.ok;
      if (check.ok === false) return { ok: false, code: check.code, error: check, validation: check, models: check.models };
      return send(c, {
        messages: [{ role: "user", content: "Reply with the single word ready." }],
        json: false, maxTokens: 2048, timeoutMs: opts.timeoutMs || 30000, fetch: opts.fetch, clock: clock
      }).then(function (ping) {
        if (!ping.ok) return { ok: false, code: (ping.error && ping.error.code) || "LLM-NETWORK", error: ping.error, validation: check, models: check.models };
        return { ok: true, code: check.code, validation: check, models: check.models, latencyMs: ping.latencyMs, text: ping.text };
      });
    });
  }

  /* The test matrix: a tiny chat ping, a tiny JSON-mode probe, and an optional
     model list. The verdict is stored on the profile so the panel can say
     "connected, prompt-mode JSON" instead of re-discovering it every time. */
  function testConnection(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg);
    var clock = opts.clock || { now: function () { return Date.now(); } };
    var steps = [];
    var started = clock.now();
    /* A 16-token cap is enough for "ready" on a plain chat model, but Gemini
       2.5 and OpenAI's reasoning family spend output tokens on thinking
       first; a small cap returns an empty answer and looks like a dead key. */
    return send(c, {
      messages: [{ role: "user", content: "Reply with the single word ready." }],
      json: false, maxTokens: 2048, timeoutMs: opts.timeoutMs || 30000, fetch: opts.fetch, clock: clock
    }).then(function (ping) {
      steps.push({ id: "chat", ok: !!ping.ok, latencyMs: ping.latencyMs, error: ping.error || null });
      if (!ping.ok) {
        /* OpenAI's chat 401 omits `Access-Control-Allow-Origin`, so a wrong key
           reaches the browser as "Failed to fetch". Its /models 401 does carry
           the header. Probe that before reporting a network failure. */
        return listModels(c, { fetch: opts.fetch, timeoutMs: 10000 }).then(function (models) {
          var error = ping.error;
          if (models && ([401,403].includes(models.status))) {
            error = httpError(models.status, "", c);
            error.message = "The key was rejected by the provider's /models endpoint (the chat error is hidden by CORS).";
            error.hint = "Check the API key for this provider. A key saved for another provider returns 401 here.";
            error.reason = "auth";
          }
          steps.push({ id: "models", ok: !!models.ok, count: (models.models || []).length, error: models.ok ? null : (models.code || ("HTTP " + models.status)) });
          return { ok: false, steps: steps, error: error, latencyMs: clock.now() - started };
        });
      }
      return send(c, {
        messages: [{ role: "user", content: "Return exactly {\"ok\":true} and nothing else." }],
        json: true, maxTokens: 4096, timeoutMs: opts.timeoutMs || 30000, fetch: opts.fetch, clock: clock
      }).then(function (probe) {
        var jsonMode = probe.ok ? (probe.fallback ? "prompt" : "json_object") : "prompt";
        steps.push({ id: "json", ok: !!probe.ok, jsonMode: jsonMode, error: probe.error || null });
        return listModels(c, { fetch: opts.fetch, timeoutMs: 10000 }).then(function (models) {
          steps.push({ id: "models", ok: !!models.ok, count: (models.models || []).length, error: models.ok ? null : (models.code || ("HTTP " + models.status)) });
          /* The chat can answer "ready" while the requested id is not actually
             in /models (a typo, or a token-plan alias). The connection is not
             usable for a deep run until the id is real, so the test fails with
             the exact code instead of saving a green profile. */
          var modelCheck = validateModel(c, models.models || []);
          if (modelCheck.ok === false) {
            return { ok: false, code: modelCheck.code, error: modelCheck, validation: modelCheck,
              steps: steps, models: modelCheck.models, latencyMs: Math.round(clock.now() - started) };
          }
          var lastTest = { ok: true, at: opts.at || (typeof Date !== "undefined" ? new Date().toISOString() : ""), latencyMs: Math.round(clock.now() - started), jsonMode: jsonMode, models: (models.models || []).slice(0, 40) };
          return { ok: true, steps: steps, jsonMode: jsonMode, models: models.models || [], latencyMs: lastTest.latencyMs, lastTest: lastTest, usage: ping.usage || null };
        });
      });
    });
  }

  function parseJson(text) {
    var raw = str(text);
    /* v32.5 §3.1: an LLM answer is not a JSON document — fences, comments,
       trailing commas, raw newlines and a half-written last element after a
       token-limit cut. U.sanitizeAndRepairJson cleans and closes it; the
       object keeps _repaired:true when the tail had to be closed. */
    if (U.sanitizeAndRepairJson) {
      try { return { ok: true, value: U.sanitizeAndRepairJson(raw) }; }
      catch (e) { /* fall through to the plain path with its own message */ }
    }
    var fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) raw = fence[1];
    var start = raw.indexOf("{"), end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return { ok: false, error: "No JSON object in the answer." };
    try { return { ok: true, value: JSON.parse(raw.slice(start, end + 1)) }; }
    catch (e) { return { ok: false, error: "JSON does not parse: " + (e && e.message || e) }; }
  }

  /* ---- context guard and chunking --------------------------------------- */
  function estimateTokens(value) { return Math.ceil(str(value).length / 3.5); }
  function contextWindow(cfg) {
    var c = normalizeConfig(cfg);
    return c.contextWindow || (provider(c.provider) || {}).contextWindow || 32000;
  }
  function envelopeBudget(cfg, ctx) {
    var shell = taskEnvelope("", Object.assign({}, ctx || {}, { focusLevel: ctx && ctx.focusLevel }));
    var overhead = estimateTokens(JSON.stringify(shell)) + estimateTokens(systemPrompt()) + 800;
    return Math.max(1200, Math.floor(contextWindow(cfg) * 0.6) - overhead);
  }
  function chunkText(text, cfg, ctx) {
    var raw = str(text);
    var maxChars = Math.max(2000, Math.floor(envelopeBudget(cfg, ctx) * 3.5));
    if (raw.length <= maxChars) return [{ text: raw, index: 0, start: 0, end: raw.length }];
    var parts = raw.split(/(\n\s*\n|(?<=[.!?])\s+)/);
    var chunks = [], buf = "", start = 0, cursor = 0;
    function flush() {
      if (!buf.trim()) { buf = ""; return; }
      chunks.push({ text: buf, index: chunks.length, start: start, end: start + buf.length });
      var tail = buf.slice(Math.max(0, buf.length - 300));
      buf = tail; start = start + buf.length - tail.length;
    }
    parts.forEach(function (part) {
      if (buf.length + part.length > maxChars) flush();
      if (!buf.length) start = cursor;
      buf += part;
      cursor += part.length;
    });
    if (buf.trim()) chunks.push({ text: buf, index: chunks.length, start: start, end: start + buf.length });
    return chunks.length ? chunks : [{ text: raw, index: 0, start: 0, end: raw.length }];
  }
  function payloadKey(kind, row, i) {
    if (kind === "symbols") return str(row.id);
    if (kind === "equations") return str(row.id) || (str(row.lhs) + "=" + str(row.rhs));
    if (kind === "constraints") return str(row.id) || (str(row.lhs) + str(row.op) + str(row.rhs));
    if (kind === "relations") return str(row.from) + "->" + str(row.to) + ":" + str(row.kind);
    if (kind === "series") return str(row.id) || ("series" + i);
    if (kind === "entities") return str(row.name);
    if (kind === "refusals") return str(row.code) + ":" + str(row.construct);
    return String(i);
  }
  function mergePayloads(list) {
    var out = { schema: PAYLOAD_SCHEMA, entities: [], symbols: [], relations: [], equations: [], constraints: [], series: [], objective: null, refusals: [], notes: [] };
    list.forEach(function (payload) {
      if (!payload || typeof payload !== "object") return;
      ["entities", "symbols", "relations", "equations", "constraints", "series", "refusals", "notes"].forEach(function (kind) {
        asArray(payload[kind]).forEach(function (row, i) {
          if (!row) return;
          var key = payloadKey(kind, row, i);
          var at = out[kind].map(function (r, j) { return payloadKey(kind, r, j); }).indexOf(key);
          if (at >= 0) out[kind][at] = row; else out[kind].push(row);
        });
      });
      if (!out.objective && payload.objective) out.objective = payload.objective;
    });
    return out;
  }
  function repairPrompt(text, payload, rejects) {
    return [
      "The local gate refused part of your previous answer. Fix only the refused rows.",
      "Original JSON:",
      JSON.stringify(payload),
      "Refusals (code, construct, why):",
      JSON.stringify(rejects || []),
      "Return the complete corrected JSON object in the same shape. Keep every row that was accepted.",
      "Text:",
      text
    ].join("\n");
  }
  function collectRejects(norm, bank) {
    var out = [];
    asArray(norm && norm.problems).forEach(function (p) { out.push({ code: p.code, construct: p.message, why: "schema" }); });
    asArray(norm && norm.diagnostics).forEach(function (d) {
      if (["LLM-EVIDENCE","LLM-SORT"].includes(d.code)) out.push({ code: d.code, construct: d.construct || "", why: d.message });
    });
    asArray(bank && bank.diagnostics).forEach(function (d) {
      if (d.dropped || d.code === "LLM-SYNTAX-REJECTED" || d.code === "LLM-DIM-MISMATCH") out.push({ code: d.code, construct: d.message, why: "bank gate" });
    });
    return out;
  }

  /* One deep run: chunk if the text is too large, parse each answer, merge the
     payloads, then spend at most one repair request on rows the local gates
     refused. The model never gets a second chance to invent a level: every
     attempt is re-normalised and re-gated from scratch. */
  function runTask(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg);
    var clock = opts.clock || { now: function () { return Date.now(); } };
    var started = clock.now();
    var text = str(opts.text);
    var ctx = opts.context || {};
    var chunks = chunkText(text, c, ctx);
    var payloads = [], usages = [], raw = [], attempts = 0, firstError = null;
    function one(chunk) {
      attempts++;
      return send(c, {
        text: chunk.text, context: Object.assign({}, ctx, { focusLevel: opts.focusLevel }), json: true,
        maxTokens: opts.maxTokens || c.maxTokens, timeoutMs: opts.timeoutMs || 120000,
        fetch: opts.fetch, clock: clock, jsonMode: opts.jsonMode || c.jsonMode
      }).then(function (res) {
        if (!res.ok) { firstError = firstError || res.error; return null; }
        usages.push(res.usage || null);
        raw.push(res.text);
        var parsed = parseJson(res.text);
        if (!parsed.ok) { firstError = firstError || { code: "LLM-SHAPE", message: parsed.error }; return null; }
        return parsed.value;
      });
    }
    return chunks.reduce(function (chain, chunk) {
      return chain.then(function () { return one(chunk); }).then(function (payload) { if (payload) payloads.push(payload); });
    }, Promise.resolve()).then(function () {
      if (!payloads.length) return { ok: false, error: firstError || { code: "LLM-SHAPE", message: "The model returned no JSON." }, attempts: attempts, chunks: chunks.length, latencyMs: clock.now() - started };
      var payload = mergePayloads(payloads);
      var norm = normalizePayload(payload, { text: text });
      var bank = toBank(norm.payload, { provider: c.provider, model: c.model, at: opts.at || "", stamp: opts.stamp || String(started) });
      var rejects = collectRejects(norm, bank);
      if (!rejects.length || attempts >= 2 || opts.repair === false) {
        return { ok: true, payload: norm.payload, norm: norm, bank: bank, raw: raw, usage: usages[0] || null, attempts: attempts, chunks: chunks.length, latencyMs: clock.now() - started, diagnostics: (norm.diagnostics || []).concat(bank.diagnostics || []) };
      }
      attempts++;
      return send(c, {
        messages: [{ role: "user", content: repairPrompt(text, payload, rejects) }],
        json: true, maxTokens: opts.maxTokens || c.maxTokens, timeoutMs: opts.timeoutMs || 120000,
        fetch: opts.fetch, clock: clock, jsonMode: opts.jsonMode || c.jsonMode
      }).then(function (res) {
        if (!res.ok) return { ok: true, payload: norm.payload, norm: norm, bank: bank, raw: raw, usage: usages[0] || null, attempts: attempts, chunks: chunks.length, latencyMs: clock.now() - started, diagnostics: (norm.diagnostics || []).concat(bank.diagnostics || []), repairError: res.error };
        var parsed = parseJson(res.text);
        if (!parsed.ok) return { ok: true, payload: norm.payload, norm: norm, bank: bank, raw: raw, usage: usages[0] || null, attempts: attempts, chunks: chunks.length, latencyMs: clock.now() - started, diagnostics: (norm.diagnostics || []).concat(bank.diagnostics || []) };
        var repaired = mergePayloads([payload, parsed.value]);
        var norm2 = normalizePayload(repaired, { text: text });
        var bank2 = toBank(norm2.payload, { provider: c.provider, model: c.model, at: opts.at || "", stamp: opts.stamp || String(started) });
        return { ok: true, payload: norm2.payload, norm: norm2, bank: bank2, raw: raw.concat([res.text]), usage: usages[0] || null, attempts: attempts, chunks: chunks.length, latencyMs: clock.now() - started, repaired: true, diagnostics: (norm2.diagnostics || []).concat(bank2.diagnostics || []) };
      });
    });
  }

  /* v32.5 §3.2: a long task (> 1000 chars or a multi-node energy system) is
     generated in three stages instead of one shot: L0–L3 lexicon/ontology,
     L4–L6 graph/equations, L7–L9 validation/twin. Each stage asks the same
     envelope with its own focus level, and the payloads merge by key exactly as
     chunked answers do — so nothing already said is asked twice and the output
     token limit no longer cuts a whole answer in half. */
  var STAGES = [
    { from: 0, to: 3, label: "L0–L3 lexicon and ontology" },
    { from: 4, to: 6, label: "L4–L6 graph and equations" },
    { from: 7, to: 9, label: "L7–L9 validation and digital twin" }
  ];
  function runStaged(cfg, opts) {
    opts = opts || {};
    var c = normalizeConfig(cfg);
    var clock = opts.clock || { now: function () { return Date.now(); } };
    var started = clock.now();
    var text = str(opts.text);
    var ctx = opts.context || {};
    var maxTokens = Math.max(8192, Number(opts.maxTokens) || c.maxTokens || 8192);
    var payloads = [], usages = [], raw = [], attempts = 0, firstError = null, stages = [];
    var chain = Promise.resolve();
    STAGES.forEach(function (stage) {
      chain = chain.then(function () {
        attempts++;
        var focus = stage.from;
        return send(c, {
          text: text, context: Object.assign({}, ctx, { focusLevel: focus, stage: stage.label }), json: true,
          maxTokens: maxTokens, timeoutMs: opts.timeoutMs || 180000,
          fetch: opts.fetch, clock: clock, jsonMode: opts.jsonMode || c.jsonMode
        }).then(function (res) {
          if (!res.ok) { firstError = firstError || res.error; stages.push({ stage: stage.label, ok: false }); return null; }
          usages.push(res.usage || null);
          raw.push(res.text);
          var parsed = parseJson(res.text);
          if (!parsed.ok) { firstError = firstError || { code: "LLM-SHAPE", message: parsed.error }; stages.push({ stage: stage.label, ok: false }); return null; }
          stages.push({ stage: stage.label, ok: true, repaired: parsed.value && parsed.value._repaired === true });
          return parsed.value;
        });
      }).then(function (payload) { if (payload) payloads.push(payload); });
    });
    return chain.then(function () {
      if (!payloads.length) return { ok: false, error: firstError || { code: "LLM-SHAPE", message: "The model returned no JSON." }, attempts: attempts, stages: stages, latencyMs: clock.now() - started };
      var payload = mergePayloads(payloads);
      var norm = normalizePayload(payload, { text: text });
      var bank = toBank(norm.payload, { provider: c.provider, model: c.model, at: opts.at || "", stamp: opts.stamp || String(started) });
      return { ok: true, payload: norm.payload, norm: norm, bank: bank, raw: raw, usage: usages[0] || null,
        attempts: attempts, stages: stages, staged: true, maxTokens: maxTokens, latencyMs: clock.now() - started,
        diagnostics: (norm.diagnostics || []).concat(bank.diagnostics || []),
        repaired: stages.some(function (st) { return st.repaired; }) };
    });
  }
  /* The entry point the UI calls: one shot for a short task, three stages for a
     long one (the TZ names 1000 characters as the threshold). */
  function runAuto(cfg, opts) {
    var text = str(opts && opts.text);
    var long = text.length > 1000;
    return long ? runStaged(cfg, opts) : runTask(cfg, opts);
  }

  function finiteOrNull(v) {
    var n = typeof v === "number" ? v : (str(v) === "" ? NaN : Number(v));
    return isFinite(n) ? n : null;
  }

  /* ---- evidence: a quote is either in the text or it is not --------------- */
  function normalizeText(s) { return str(s).replace(/\s+/g, " "); }
  /* The span is computed on the normalised text, and the normalised text is
     what the report shows, so a span always addresses the string it came from. */
  function locateQuote(text, quote) {
    var hay = normalizeText(text), needle = normalizeText(quote);
    if (!needle || !hay) return { ok: false, reason: "empty quote" };
    var at = hay.indexOf(needle);
    if (at >= 0) return { ok: true, span: [at, at + needle.length], text: needle, folded: false };
    var lowHay = hay.toLowerCase(), lowNeedle = needle.toLowerCase();
    var at2 = lowHay.indexOf(lowNeedle);
    if (at2 >= 0) return { ok: true, span: [at2, at2 + lowNeedle.length], text: hay.slice(at2, at2 + needle.length), folded: true };
    return { ok: false, reason: "the quote is not in the text" };
  }

  function normalizePayload(input, opts) {
    opts = opts || {};
    var problems = [], diagnostics = [];
    var src = input && typeof input === "object" ? input : {};
    if (src.schema && src.schema !== PAYLOAD_SCHEMA && LEGACY_PAYLOAD_SCHEMAS.indexOf(src.schema) < 0) {
      problems.push({ code: "LLM-SCHEMA", message: "Payload schema " + src.schema + " is not " + PAYLOAD_SCHEMA + "." });
    }
    var text = opts.text == null ? "" : String(opts.text);
    var evidence = { verified: 0, unverified: 0, folded: 0, rows: 0 };
    function evidenceFor(row, kind, id) {
      evidence.rows++;
      var quote = str(row && row.quote);
      if (!quote) { evidence.unverified++; return { status: "none", span: null, quote: "" }; }
      var loc = locateQuote(text, quote);
      if (!loc.ok) {
        evidence.unverified++;
        diagnostics.push({ severity: "warn", code: "LLM-EVIDENCE", construct: kind + " " + id,
          message: kind + " " + id + " is kept but unverified: " + loc.reason });
        return { status: "unverified", span: null, quote: quote };
      }
      evidence.verified++;
      if (loc.folded) evidence.folded++;
      return { status: "verified", span: loc.span, quote: loc.text, folded: loc.folded };
    }

    var symbols = asArray(src.symbols).map(function (s, i) {
      if (!s || !str(s.id)) { problems.push({ code: "LLM-SYMBOL", message: "Symbol #" + (i + 1) + " has no id." }); return null; }
      var id = str(s.id).replace(/[^A-Za-z0-9_]/g, "_");
      var domain = asArray(s.domain).map(finiteOrNull);
      var sort = str(s.sort).toLowerCase();
      if (sort && SORTS.indexOf(sort) < 0) { diagnostics.push({ severity: "info", code: "LLM-SORT", message: "Symbol " + id + " claims an unknown sort '" + sort + "'." }); sort = ""; }
      var unit = str(s.unit);
      var unitKnown = s.unit_known !== false && !!unit;
      if (s.unit_known === false) unit = "";
      if (!unit) diagnostics.push({ severity: "info", code: "LLM-UNIT-UNKNOWN", message: "Symbol " + id + " has no unit; it is not counted as dimensionless." });
      return {
        id: id, label: str(s.label), unit: unit, unit_known: unitKnown, role: str(s.role).toLowerCase(), sort: sort, pos: str(s.pos).toLowerCase() || "noun",
        domain: domain.length === 2 && domain[0] != null && domain[1] != null ? [domain[0], domain[1]] : null,
        value: finiteOrNull(s.value), polarity: finiteOrNull(s.polarity), discrete: !!s.discrete,
        evidence: evidenceFor(s, "Symbol", id)
      };
    }).filter(Boolean);

    var equations = asArray(src.equations).map(function (e, i) {
      if (!e || !str(e.lhs) || !str(e.rhs)) { problems.push({ code: "LLM-EQUATION", message: "Equation #" + (i + 1) + " needs lhs and rhs." }); return null; }
      var id = str(e.id) || ("llm-e" + (i + 1));
      var law = str(e.law).toLowerCase();
      if (law && LAW_KINDS.indexOf(law) < 0) law = "";
      return { id: id, lhs: str(e.lhs), rhs: str(e.rhs), law: law, evidence: evidenceFor(e, "Equation", id) };
    }).filter(Boolean);

    var constraints = asArray(src.constraints).map(function (c, i) {
      if (!c || !str(c.lhs) || !str(c.rhs)) return null;
      var op = str(c.op);
      if (["<=", ">=", "=", "<", ">"].indexOf(op) < 0) op = "<=";
      var id = str(c.id) || ("llm-c" + (i + 1));
      return { id: id, lhs: str(c.lhs), op: op, rhs: str(c.rhs), evidence: evidenceFor(c, "Constraint", id) };
    }).filter(Boolean);

    var relations = asArray(src.relations).filter(function (r) { return r && str(r.from) && str(r.to); }).map(function (r) {
      var sign = finiteOrNull(r.sign);
      return { from: str(r.from), to: str(r.to), sign: sign === -1 ? -1 : (sign === 1 ? 1 : null), kind: str(r.kind),
        evidence: evidenceFor(r, "Relation", str(r.from) + "->" + str(r.to)) };
    });

    var series = asArray(src.series).map(function (s, i) {
      var x = asArray(s && s.x).map(finiteOrNull), y = asArray(s && s.y).map(finiteOrNull);
      if (!x.length || x.length !== y.length || x.some(function (v) { return v == null; }) || y.some(function (v) { return v == null; })) {
        problems.push({ code: "LLM-SERIES", message: "Series #" + (i + 1) + " needs equal-length finite x and y." });
        return null;
      }
      var id = str(s.id) || ("llm-data" + (i + 1));
      return { id: id, unit: str(s.unit), x: x, y: y, evidence: evidenceFor(s, "Series", id) };
    }).filter(Boolean);

    var entities = asArray(src.entities).filter(function (e) { return e && str(e.name); }).map(function (e) {
      return { name: str(e.name), "class": str(e["class"]) || "entity", reason: str(e.reason), evidence: evidenceFor(e, "Entity", str(e.name)) };
    });

    var refusals = asArray(src.refusals).filter(function (r) { return r && (str(r.code) || str(r.why)); }).map(function (r) {
      return { code: str(r.code) || "LLM-REFUSED", construct: str(r.construct), why: str(r.why), unlock: str(r.unlock) };
    });

    var objective = src.objective && str(src.objective.expr)
      ? { sense: /max/i.test(str(src.objective.sense)) ? "max" : "min", expr: str(src.objective.expr), evidence: evidenceFor(src.objective, "Objective", "objective") }
      : null;

    return {
      ok: equations.length > 0 || symbols.length > 0,
      problems: problems,
      diagnostics: diagnostics,
      evidence: evidence,
      payload: {
        schema: PAYLOAD_SCHEMA, entities: entities, symbols: symbols, equations: equations, constraints: constraints,
        relations: relations, series: series, objective: objective, refusals: refusals,
        notes: asArray(src.notes).map(str).filter(Boolean)
      }
    };
  }

  /* Every row crosses the same gate: `Expr.tryCompile` for syntax, the unit
     algebra for dimensions. A syntactically broken equation is dropped with a
     named diagnostic — the alternative is a bank that looks complete and fails
     somewhere far from the cause. A dimension mismatch is kept and reported,
     because the stand's own L5 gate must show it, not hide it. */
  function homogeneity(lhs, rhs, symbols) {
    var NU = U.NexusUnits, Expr = global.Expr;
    if (!NU || !NU.checkEquation) return null;
    /* No unit anywhere on either side means the algebra has nothing to compare:
       "dimensionless" and "not declared" are different claims, and only the
       first one is homogeneous. */
    var vars = [];
    try {
      if (Expr && Expr.parse) vars = (Expr.varsOf(Expr.parse(lhs)) || []).concat(Expr.varsOf(Expr.parse(rhs)) || []);
    } catch (e) { vars = []; }
    if (!vars.length || !vars.some(function (v) { return symbols[v] && symbols[v].unit; })) return null;
    try {
      var dim = NU.checkEquation(lhs, rhs, symbols);
      if (!dim) return null;
      if (dim.ok === false) return false;
      if (dim.unknown) return null;
      return true;
    } catch (e) { return null; }
  }

  function toBank(payload, opts) {
    opts = opts || {};
    var Expr = global.Expr, NU = U.NexusUnits;
    var diagnostics = [], symbols = Object.create(null), equations = [], constraints = [], datasets = [];
    var defined = Object.create(null);
    (payload.equations || []).forEach(function (e) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(e.lhs)) defined[e.lhs] = 1;
    });
    (payload.symbols || []).forEach(function (s) {
      var role = ROLES.indexOf(s.role) >= 0 ? s.role : "";
      if (!role) role = defined[s.id] ? "output" : (s.value != null ? "parameter" : "independent");
      if (defined[s.id] && role !== "output") role = "output";
      var row = { role: role, label: s.label || s.id, unit: s.unit_known === false ? "" : (s.unit || ""), range: role === "output" ? false : true };
      if (s.sort) row.sort = s.sort;
      if (s.pos) row.pos = s.pos;
      if (s.evidence) row.evidence = s.evidence;
      if (s.discrete) row.kind = s.domain && s.domain[0] === 0 && s.domain[1] === 1 ? "binary" : "integer";
      if (role === "output") {
        row.value = s.value == null ? 0 : s.value;
        row.min = s.domain ? s.domain[0] : 0;
        row.max = s.domain ? s.domain[1] : 1;
        row.given = false;
      } else if (role === "parameter") {
        var measured = s.value != null;
        row.value = measured ? s.value : (s.domain ? (s.domain[0] + s.domain[1]) / 2 : 1);
        row.min = s.domain ? s.domain[0] : Math.min(0, row.value);
        row.max = s.domain ? s.domain[1] : Math.max(1, row.value);
        /* `given` is what tells the stand a number is a measurement; a
           placeholder value must never close the symbol into a fixed input. */
        row.given = measured;
      } else {
        row.value = s.value == null ? (s.domain ? (s.domain[0] + s.domain[1]) / 2 : 0) : s.value;
        row.min = s.domain ? s.domain[0] : (role === "independent" ? -10 : 0);
        row.max = s.domain ? s.domain[1] : (role === "independent" ? 10 : 1);
        row.given = s.value != null;
      }
      if (row.kind === "binary") { row.min = 0; row.max = 1; row.range = false; row.value = 0; }
      symbols[s.id] = row;
    });
    function ensure(name) {
      if (!symbols[name]) symbols[name] = { role: "independent", label: name, unit: "", value: 0, min: -10, max: 10, range: true };
      return symbols[name];
    }
    function gate(kind, id, lhs, rhs) {
      if (!Expr || !Expr.tryCompile) return { ok: true, homogeneous: null };
      var l = Expr.tryCompile(lhs), r = Expr.tryCompile(rhs);
      if (!l.ok || !r.ok) {
        /* The row is dropped, so the bank stays consistent: a warning, not a
           bank error. Making it an error would fail the receiving page over a
           row that never entered the bank. */
        diagnostics.push({ severity: "warn", code: "LLM-SYNTAX-REJECTED", dropped: true,
          message: kind + " " + id + " refused: " + ((l.ok ? r.error : l.error) || "unparsable") + " (" + lhs + " = " + rhs + ")" });
        return { ok: false };
      }
      try { (Expr.varsOf ? Expr.varsOf(l.ast) : []).forEach(ensure); (Expr.varsOf ? Expr.varsOf(r.ast) : []).forEach(ensure); } catch (e) {}
      var dim = null;
      if (NU && NU.checkEquation) {
        try { dim = NU.checkEquation(lhs, rhs, symbols); } catch (e) { dim = null; }
        if (dim && dim.ok === false) {
          diagnostics.push({ severity: "warn", code: dim.code || "LLM-DIM-MISMATCH",
            message: kind + " " + id + " kept, but " + (dim.reason || "the dimensions disagree") });
        }
      }
      return { ok: true, homogeneous: homogeneity(lhs, rhs, symbols) };
    }
    (payload.equations || []).forEach(function (e) {
      var verdict = gate("Equation", e.id, e.lhs, e.rhs);
      if (!verdict.ok) return;
      var target = /^[A-Za-z_][A-Za-z0-9_]*$/.test(e.lhs) ? e.lhs : "";
      equations.push({ id: e.id, lhs: e.lhs, rhs: e.rhs, kind: target ? "assignment" : "equation", target: target,
        source: "llm", homogeneous: verdict.homogeneous, lawType: e.law || "", evidence: e.evidence || null,
        locator: e.evidence && e.evidence.span ? { span: e.evidence.span, sourceId: "llm" } : null });
    });
    (payload.constraints || []).forEach(function (c) {
      var verdict = gate("Constraint", c.id, c.lhs, c.rhs);
      if (!verdict.ok) return;
      constraints.push({ id: c.id, lhs: c.lhs, op: c.op, rhs: c.rhs, source: "llm", evidence: c.evidence || null });
    });
    (payload.series || []).forEach(function (s) {
      datasets.push({
        id: s.id, title: s.id, x: s.x, series: [{ data: s.y, unit: s.unit }],
        unit: s.unit, symbol: s.id, source: "llm", evidence: s.evidence || null,
        provenance: { provider: opts.provider || "llm", model: opts.model || "" }
      });
    });
    var bank = {
      schema: "u3ve.bank/1.2",
      id: opts.id || "mathesis-llm-" + (opts.stamp || "draft"),
      title: opts.title || "LLM-assisted draft",
      description: opts.description || "",
      symbols: symbols, equations: equations, constraints: constraints, datasets: datasets,
      entities: (payload.entities || []).map(function (e) {
        var cls = str(e["class"]).toLowerCase();
        if (ENTITY_CLASSES.indexOf(cls) < 0) {
          diagnostics.push({ severity: "info", code: "LLM-ENTITY-CLASS",
            message: "Entity " + e.name + " was classified as '" + (e["class"] || "none") + "'; the handoff contract only knows " + ENTITY_CLASSES.join(", ") + ", so it is carried as object." });
          cls = "object";
        }
        return { name: e.name, "class": cls, reason: e.reason, evidence: e.evidence || null };
      }),
      axes: {}, options: { resolution: 42, maxIterations: 40, tolerance: 1e-8 },
      diagnostics: diagnostics,
      provenance: { channel: "llm", provider: opts.provider || "", model: opts.model || "", at: opts.at || "" },
      meta: { llm: { provider: opts.provider || "", model: opts.model || "", notes: payload.notes || [], relations: payload.relations || [], refusals: payload.refusals || [], evidence: opts.evidence || null } }
    };
    if (payload.objective && payload.objective.expr) {
      bank.problems = [{
        id: "llm-objective", sense: payload.objective.sense, objective: payload.objective.expr,
        constraints: constraints.map(function (c) { return { id: c.id, lhs: c.lhs, op: c.op, rhs: c.rhs }; })
      }];
    }
    /* The bank normaliser fills its own homogeneity flag and drops the fields
       the bank schema does not know. Both would overwrite the verdict this
       module computed from the unit algebra, so the verdicts are re-applied to
       the normalised rows: a claim the model made must not survive as a fact. */
    var verdicts = Object.create(null);
    equations.forEach(function (e) { verdicts[e.id] = e; });
    var normalized = U.SynthesisBank ? U.SynthesisBank.normalize(bank) : bank;
    (normalized.equations || []).forEach(function (e) {
      var mine = verdicts[e.id];
      if (!mine) return;
      e.homogeneous = mine.homogeneous;
      e.lawType = mine.lawType;
      e.evidence = mine.evidence;
      e.locator = mine.locator;
    });
    normalized.diagnostics = diagnostics;
    return normalized;
  }

  /* L9 is only honest if the numbers come from a computation, so the holdout is
     a real fit on the first 70% of a measured series and a real error on the
     rest. With no series, or no equation to fit, there is no validation at all. */
  function holdout(bank, opts) {
    opts = opts || {};
    var SC = U.SolverCore, Expr = global.Expr;
    if (!SC || !SC.estimate || !Expr || !bank || !(bank.datasets || []).length) return null;
    var ds = bank.datasets[0];
    var x = ds.x || [], y = (ds.series && ds.series[0] && ds.series[0].data) || [];
    if (x.length < 6 || x.length !== y.length) return null;
    var cut = Math.max(4, Math.floor(x.length * 0.7));
    var lhsName = ds.symbol || ds.id;
    var eq = (bank.equations || []).filter(function (e) { return e.target === lhsName || e.lhs === lhsName; })[0];
    if (!eq) return null;
    var compiledRhs = Expr.tryCompile(eq.rhs);
    if (!compiledRhs.ok) return null;
    var paramNames = Object.keys(bank.symbols || {}).filter(function (k) {
      var row = bank.symbols[k];
      return row.role === "parameter" && num(row.value);
    });
    var arg = (Expr.varsOf(compiledRhs.ast) || []).filter(function (v) {
      return v !== lhsName && paramNames.indexOf(v) < 0;
    })[0];
    if (!arg) return null;
    /* The estimate mode reads its model and its two series from solver text,
       which is the same path the Solver page uses. */
    var problem = SC.parseProblem([
      lhsName + " = " + eq.rhs,
      "@data " + arg + " = " + x.slice(0, cut).join(", "),
      "@data " + lhsName + " = " + y.slice(0, cut).join(", ")
    ].join("\n"), { mode: "estimate" });
    var fit = SC.estimate(problem, { maxIterations: opts.maxIterations || 120 });
    if (!fit || !fit.ok || !fit.params) return null;
    var scope = {};
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (s.role === "parameter" && num(s.value)) scope[k] = s.value;
    });
    (fit.names || []).forEach(function (k, i) { scope[k] = fit.params[i]; });
    var compiled = compiledRhs;
    var pred = [], obs = [];
    for (var i = cut; i < x.length; i++) {
      var sc = Object.assign({}, scope);
      sc[arg] = x[i];
      var v = null;
      try { v = Expr.evaluate(compiled.ast, sc); } catch (e) { v = null; }
      if (num(v)) { pred.push(v); obs.push(y[i]); }
    }
    if (pred.length < 2) return null;
    var mean = obs.reduce(function (a, b) { return a + b; }, 0) / obs.length;
    var sse = 0, sst = 0;
    for (var j = 0; j < obs.length; j++) { sse += Math.pow(obs[j] - pred[j], 2); sst += Math.pow(obs[j] - mean, 2); }
    var r2 = sst > 0 ? 1 - sse / sst : 1;
    return {
      holdout: pred.length, method: "holdout", r2: r2, rmse: Math.sqrt(sse / pred.length),
      train: cut, series: ds.id, estimator: "levenberg-marquardt", parameters: fit.names || [], values: fit.params || [],
      /* `updates` is the number of parameters the estimator actually moved.
         Without it L9 could never pass: the twin gate reads this count. */
      updates: (fit.names || []).length,
      /* The intervals are the estimator's own standard errors, not a claim the
         model makes about itself. */
      intervals: (fit.names || []).map(function (k, i) {
        return { name: k, se: num(fit.se && fit.se[i]) ? fit.se[i] : null, ci95: num(fit.ci95 && fit.ci95[i]) ? fit.ci95[i] : null };
      }).filter(function (r) { return r.se != null; })
    };
  }

  /* ---- the ladder artifacts, merged, never invented ---------------------- */
  /* What the model may add: facts with real spans, typed terms, sorts, signed
     edges, quantities with units, equations with a computed homogeneity verdict,
     laws. What it may not do: erase a local fact, or turn an unchecked equation
     into a homogeneous one. */
  function artifactsFor(bank, payload, opts) {
    opts = opts || {};
    var base = opts.base && typeof opts.base === "object" ? opts.base : null;
    var symbols = (bank && bank.symbols) || {};
    var eqs = (bank && bank.equations) || [];
    var names = Object.keys(symbols).sort();
    /* The bank normaliser keeps only the fields the bank schema knows, so the
       sort/pos/unit a model claimed are read from the payload, not the bank. */
    var claim = Object.create(null);
    (payload.symbols || []).forEach(function (s) { claim[s.id] = { sort: s.sort || "", pos: s.pos || "noun", unit: s.unit || "", unit_known: s.unit_known !== false }; });
    function sortOf(k) { return (claim[k] && claim[k].sort) || symbols[k].sort || ""; }
    function posOf(k) { return (claim[k] && claim[k].pos) || symbols[k].pos || "noun"; }
    function unitOf(k) {
      var c = claim[k];
      if (c && c.unit_known === false) return "";
      return (c && c.unit) || symbols[k].unit || "";
    }

    var facts = asArray(base && base.evidence && base.evidence.facts).slice();
    var seen = Object.create(null);
    facts.forEach(function (f) { if (f && f.locator && f.locator.span) seen[f.locator.span.join(":")] = 1; });
    var quotes = 0;
    (payload.symbols || []).concat(payload.equations || []).concat(payload.relations || []).concat(payload.constraints || [])
      .forEach(function (row) {
        var ev = row && row.evidence;
        if (!ev || ev.status !== "verified" || !ev.span) return;
        var key = ev.span.join(":");
        if (seen[key]) return;
        seen[key] = 1; quotes++;
        facts.push({ id: "llm-fact-" + facts.length, kind: "quote", name: ev.quote,
          locator: { span: ev.span, sourceId: "llm:" + (opts.provider || "") + "/" + (opts.model || "") } });
      });
    var sources = asArray(base && base.evidence && base.evidence.sources).slice();
    if (quotes) sources.push({ id: "llm:" + (opts.provider || "") + "/" + (opts.model || ""), method: "model", at: opts.at || "" });

    var terms = asArray(base && base.terms && base.terms.terms).slice();
    var termSeen = Object.create(null);
    terms.forEach(function (t) { if (t && t.lemma) termSeen[t.lemma] = 1; });
    names.forEach(function (k) {
      if (termSeen[k]) return;
      termSeen[k] = 1;
      terms.push({ lemma: k, pos: posOf(k), count: 1, spec: 1, label: symbols[k].label || k, unit: unitOf(k), role: symbols[k].role || "" });
    });
    var verbs = (payload.relations || []).length + eqs.length;
    if (verbs && !termSeen.defines) {
      termSeen.defines = 1;
      terms.push({ lemma: "defines", pos: "verb", count: verbs, spec: 1, label: "defines", unit: "", role: "relation" });
    }

    var sorts = asArray(base && base.sorts && base.sorts.sorts).slice();
    var sortIds = Object.create(null);
    sorts.forEach(function (s) { if (s && s.id) sortIds[s.id] = 1; });
    var untyped = 0;
    names.forEach(function (k) {
      var kind = sortOf(k);
      if (!kind) { untyped++; return; }
      if (!sortIds[kind]) { sortIds[kind] = 1; sorts.push({ id: kind }); }
    });
    var baseChecks = (base && base.sorts && num(base.sorts.checks)) ? base.sorts.checks : 0;
    var baseViolations = (base && base.sorts && num(base.sorts.violations)) ? base.sorts.violations : 0;

    var relationRows = (payload.relations || []).map(function (r, i) {
      return { id: "llm-r" + (i + 1), subject: r.from, object: r.to, verb: r.kind || "relates",
        mechanism: "llm", polarity: r.sign, confidence: 1, evidence: (r.evidence && r.evidence.quote) || "" };
    });
    var baseEdges = asArray(base && base.graph && base.graph.hyperedges);
    var hyperedges = baseEdges.concat(relationRows);
    var edgeCount = hyperedges.length + eqs.length;
    var linked = Object.create(null);
    hyperedges.forEach(function (r) { if (r) { linked[r.subject] = 1; linked[r.object] = 1; } });
    eqs.forEach(function (e) {
      linked[e.target || e.lhs] = 1;
      var vars = [];
      try { if (global.Expr && global.Expr.parse) vars = global.Expr.varsOf(global.Expr.parse(String(e.rhs || ""))); } catch (err) { vars = []; }
      vars.forEach(function (v) { linked[v] = 1; });
    });
    var isol = names.filter(function (k) { return !linked[k]; });
    var signed = hyperedges.filter(function (r) { return r && (r.polarity === 1 || r.polarity === -1); }).length;

    var quantities = asArray(base && base.quantities && base.quantities.quantities).slice();
    var qSeen = Object.create(null);
    quantities.forEach(function (q) { if (q) qSeen[q.lemma || q.name] = 1; });
    names.forEach(function (k) {
      var unit = unitOf(k);
      if (qSeen[k] || !unit) return;
      qSeen[k] = 1;
      quantities.push({ lemma: k, unit: unit, unit_known: true });
    });
    var equations = asArray(base && base.equations && base.equations.equations).slice();
    var eqSeen = Object.create(null);
    equations.forEach(function (e) { if (e && e.id) eqSeen[e.id] = 1; });
    eqs.forEach(function (e) {
      if (eqSeen[e.id]) return;
      eqSeen[e.id] = 1;
      equations.push({ id: e.id, homogeneous: e.homogeneous === true });
    });
    var laws = asArray(base && base.laws && base.laws.laws).slice();
    var lawSeen = Object.create(null);
    laws.forEach(function (l) { lawSeen[String(l)] = 1; });
    eqs.forEach(function (e) {
      var kind = e.lawType || "definition";
      if (!lawSeen[kind]) { lawSeen[kind] = 1; laws.push(kind); }
    });

    /* The merged bank is the only authority for the system: inheriting the
       offline `dof` kept L7 blocked after the model had actually closed it. */
    var analysis = U.SynthesisBank ? U.SynthesisBank.analyze(bank) : null;
    var dof = analysis
      ? Math.max(0, (analysis.implicit && analysis.implicit.length ? analysis.unknowns.length - analysis.implicit.length : 0))
      : (base && base.system && num(base.system.dof) ? base.system.dof : names.length);
    var overConflicts = analysis
      ? analysis.diagnostics.filter(function (d) { return d.code === "system.shape" && d.severity === "error"; }).length +
        analysis.implicit.filter(function (e) { return e.status === "conflict"; }).length
      : ((base && base.system && base.system.overConflicts) || 0);
    var validation = (opts.validation && opts.validation.holdout > 0 && opts.validation.method && opts.validation.method !== "synthetic")
      ? opts.validation
      : ((base && base.validation) || { holdout: 0, method: "synthetic", intervals: [] });
    var updates = validation.updates != null ? validation.updates : (validation.parameters || []).length;

    return {
      evidence: { facts: facts, sources: sources, located: facts.filter(function (f) { return f && f.locator; }).length },
      terms: { terms: terms },
      /* Untyped symbols are a warning, not a taxonomy violation. Counting them
         as violations made L2 regress whenever the model added a symbol the
         local taxonomy had not seen. */
      sorts: { sorts: sorts, violations: baseViolations, untyped: untyped, checks: Math.max(baseChecks, names.length) },
      graph: { vertices: names.length, edges: edgeCount, hyperedges: hyperedges, isol: isol },
      signed: { signed: signed },
      quantities: { quantities: quantities, withUnit: quantities.filter(function (q) { return q && q.unit; }).length },
      equations: { equations: equations, homogeneous: equations.filter(function (e) { return e && e.homogeneous === true; }).length },
      laws: { laws: laws },
      system: { dof: dof, variables: names.length, overConflicts: overConflicts,
        blocks: (analysis && analysis.blocks) || (base && base.system && base.system.blocks) || 0 },
      validation: validation,
      twin: { observables: validation.holdout || 0, estimator: !!validation.estimator, updates: updates }
    };
  }

  function levelSummary(ladder) {
    return asArray(ladder && ladder.levels).map(function (l) {
      return { level: l.level, label: l.label, pass: !!l.pass, missing: l.missing || [] };
    });
  }
  /* The delta is the honest answer to "what did the model change": the levels
     that now pass and did not before, and the ones it left open. */
  function ladderDelta(before, after) {
    var b = levelSummary(before), a = levelSummary(after);
    var closed = [], opened = [];
    a.forEach(function (row) {
      var prev = b.filter(function (x) { return x.level === row.level; })[0];
      if (row.pass && (!prev || !prev.pass)) closed.push({ level: row.level, label: row.label });
      if (!row.pass && prev && prev.pass) opened.push({ level: row.level, label: row.label, missing: row.missing });
    });
    return { beforeLevel: before ? before.level : null, afterLevel: after ? after.level : null, closed: closed, opened: opened };
  }

  /* Monotone merge (default): a level the offline run already passed stays
     passed in the displayed ladder. The raw regression is still reported in
     `delta.opened`, so the panel can say "the answer would have opened L2"
     without silently lowering the frontier under the user. Strict mode
     (`{monotone:false}`) returns the raw ladder. */
  function applyMonotone(ladder, before) {
    if (!before || !before.levels || !ladder || !ladder.levels) return ladder;
    var levels = ladder.levels.map(function (l) { return Object.assign({}, l); });
    before.levels.forEach(function (b) {
      var m = levels[b.level];
      if (!m || !b.pass || m.pass) return;
      m.pass = true;
      m.score = Math.max(m.score || 0, b.score || 0);
      m.inherited = true;
    });
    var frontier = 0;
    while (frontier < levels.length && levels[frontier].pass) frontier++;
    var next = frontier < levels.length ? levels[frontier] : null;
    return Object.assign({}, ladder, {
      levels: levels, frontier: frontier, level: frontier,
      label: frontier >= levels.length ? "digital twin" : (next.label || GATE_LABELS[frontier]),
      missing: next ? (next.missing || []) : [],
      action: next ? (next.action || "") : "validated twin; keep monitoring",
      monotone: true
    });
  }

  function buildReport(payload, opts) {
    opts = opts || {};
    var bank = toBank(payload, opts);
    var validation = holdout(bank, opts);
    if (validation) bank.meta = Object.assign({}, bank.meta || {}, { validation: validation });
    var report = U.Mathesis && U.Mathesis.fromBank ? U.Mathesis.fromBank(bank, {
      envelope: { origin: { page: "llm", action: "deep-parse" }, envelopeId: opts.envelopeId || null },
      ts: opts.at || null
    }) : null;
    if (report) {
      var before = opts.baseLadder || (opts.base && opts.base.ladder) || null;
      var artifacts = artifactsFor(bank, payload, Object.assign({}, opts, { validation: validation }));
      var rawLadder = U.Ladder ? U.Ladder.evaluate(artifacts) : report.ladder;
      var ladder = opts.monotone === false ? rawLadder : applyMonotone(rawLadder, before);
      ladder.dataBound = (bank.datasets || []).length > 0;
      if (report.understanding) {
        report.understanding.artifacts = artifacts;
        report.understanding.ladder = ladder;
        if (U.Planner) report.understanding.plan = { action: (U.Planner.nextAction(ladder) || {}).action || null };
      }
      report.ladder = ladder;
      if (U.Planner) {
        var next = U.Planner.nextAction(ladder);
        report.plan = { schema: "u3ve.mathgen.plan/1.0", order: [], actions: [], summary: next && next.action ? next.action.name : "inspect the draft" };
      }
      report.llm = { provider: opts.provider || "", model: opts.model || "", connection: opts.connection || "",
        latencyMs: opts.latencyMs == null ? null : opts.latencyMs,
        notes: (payload && payload.notes) || [], relations: (payload && payload.relations) || [],
        refusals: (payload && payload.refusals) || [],
        usage: opts.usage || null, validation: validation || null,
        evidence: opts.evidence || null, delta: ladderDelta(before, rawLadder), levels: levelSummary(ladder),
        monotone: opts.monotone !== false, rawLevel: rawLadder.level, artifacts: artifacts };
      report.text = opts.text || report.text;
    }
    return { bank: bank, report: report, validation: validation, diagnostics: bank.diagnostics || [] };
  }

  U.MathesisLLM = {
    SCHEMA: SCHEMA, TASK_SCHEMA: TASK_SCHEMA, PAYLOAD_SCHEMA: PAYLOAD_SCHEMA, PROFILES_SCHEMA: PROFILES_SCHEMA,
    CONFIG_KEY: CONFIG_KEY, PROFILES_KEY: PROFILES_KEY, KEY_KEY: KEY_KEY, KEY_PREFIX: KEY_PREFIX,
    PROVIDERS: PROVIDERS, GATE_TASKS: GATE_TASKS, GATE_LABELS: GATE_LABELS,
    ENTITY_CLASSES: ENTITY_CLASSES, SORTS: SORTS, LAW_KINDS: LAW_KINDS, ROLES: ROLES,
    provider: provider, providers: function () { return PROVIDERS.slice(); },
    defaults: defaults, normalizeConfig: normalizeConfig, connectionName: connectionName,
    keyRefFor: keyRefFor, keySlot: keySlot,
    loadConfig: loadConfig, saveConfig: saveConfig, clearConfig: clearConfig,
    profilesDoc: profilesDoc, listProfiles: listProfiles, loadProfiles: listProfiles,
    saveProfile: saveProfile, loadProfile: loadProfile, deleteProfile: deleteProfile,
    exportProfiles: exportProfiles, importProfiles: importProfiles,
    saveKey: saveKey, loadKey: loadKey, forgetKey: forgetKey, maskKey: maskKey,
    systemPrompt: systemPrompt, userPrompt: userPrompt, messagesFor: messagesFor, taskEnvelope: taskEnvelope, outputShape: outputShape,
    gateTask: gateTask,
    isReasoningModel: isReasoningModel, buildRequest: buildRequest, extractText: extractText, parseJson: parseJson,
    locateQuote: locateQuote, normalizeText: normalizeText,
    normalizePayload: normalizePayload, toBank: toBank, homogeneity: homogeneity, holdout: holdout,
    artifactsFor: artifactsFor, applyMonotone: applyMonotone, ladderDelta: ladderDelta, levelSummary: levelSummary,
    buildReport: buildReport, send: send, listModels: listModels, testConnection: testConnection,
    validateModel: validateModel, verifyModel: verifyModel, proxyRequired: proxyRequired,
    TOKEN_PLAN_HOST: TOKEN_PLAN_HOST, TOKEN_PLAN_ALIASES: TOKEN_PLAN_ALIASES,
    isTokenPlanHost: isTokenPlanHost, canonicalTokenPlan: canonicalTokenPlan,
    routeOf: routeOf, relayProbe: relayProbe, relayHint: relayHint,
    estimateTokens: estimateTokens, contextWindow: contextWindow, chunkText: chunkText,
    mergePayloads: mergePayloads, runTask: runTask, runStaged: runStaged, runAuto: runAuto, STAGES: STAGES
  };
})(typeof window !== "undefined" ? window : globalThis);

/* U3VE binding confirmation panel (S6).
   The loop the kernel was built for: a formula bank proposes, the USER decides, and the
   decision becomes declared evidence for every later run.

   Why this file is UI-only and never touches assets/synth/*.js or atlas-synth.js:
   Bindings/AtlasSynth semantics (one row = one indexed family, evidence ranks, ledger →
   declaration) are contract-tested by tools/atlas-synth-check.js, tools/graph-check.js and by
   parallel sessions editing ident.js/symbolic.js. A UI module may add convenience wrappers; it
   may not add a second opinion about which series a symbol means.

   The one asymmetry the panel has to handle, because the core resolves it by key order:
   applyLedger() stamps a row with the FIRST ledger key that names it, so two confirmations onto
   the same dataset silently leaves the second symbol unbound. Rather than patch the kernel,
   confirm() here moves the claim (drops the previous symbol for that row) and says so in the UI.

   Persistence is per node — u3ve.bindings.<nodeId> — because a confirmation is an assertion
   about one node's formulas, not a global rename of a series. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.ledger/1.0";
  var PREFIX = "u3ve.bindings.";
  var MAX_KEYS = 200;

  /* ------------------------------------------------------------------ i18n
     Panel strings live with the panel. The shared dictionary in assets/i18n.js is guarded by a
     29-language parity check (tools/lint.js): adding keys there without translating all 29
     locales fails the gate, and U.I18N.add() at runtime would produce exactly the asymmetric
     dictionary that gate exists to forbid. So: local table, U.I18N.lang() as the selector,
     English as the fallback — the same behaviour the rest of the stand shows for a missing key. */
  var STR = {
    en: {
      eyebrow: "07 · DATA BINDING", title: "Which series feeds which symbol",
      lead: "The bank proposes, you decide. A confirmation becomes a declared symbol, so the formula, the system and the solution all read the same row from now on.",
      nodeLabel: "Atlas node", loadNode: "Reload node bank",
      bound: "linked", confirm: "needs confirmation", ambiguous: "ambiguous",
      accept: "Accept", unbind: "Unlink", move: "Reassign",
      length: "len", score: "score",
      noRows: "No indexed symbol was found in this bank: nothing to confirm.",
      notAtlas: "The bank in the studio is not an Atlas node bank (its formulas and series were pasted). Pick a node below to work on a real payload.",
      delta: "after confirmation", unknowns: "unknowns", rank: "ident rank",
      fit: "fit", trusted: "trusted", untrusted: "not trusted",
      export: "Export ledger", import: "Import ledger", clear: "Clear ledger",
      saved: "ledger saved for {node}",
      imported: "ledger imported: {n} confirmation(s)", cleared: "ledger cleared",
      badJson: "import rejected: not valid JSON",
      badShape: "import rejected: expected an object of symbol → dataset id",
      badKey: "import rejected: {n} key(s) are not strings",
      tooMany: "import rejected: {n} keys exceed the limit of {max}",
      emptyLedger: "no confirmations yet", ledgerSize: "{n} in ledger",
      shadow: "row already claimed by {sym}",
      stored: "restored {n} confirmation(s) from this browser",
      movedFrom: "{ds} was claimed by {sym}; the confirmation was moved here",
      unboundNote: "no row carries enough evidence; the symbol stays an unknown",
      observations: "observations", verdictWord: "structure",
      notStudio: "Studio shows {node}. Press Reload node bank to move this node into panels 01–04.",
      notStudioNew: "This bank is not the one in the studio. Press Reload node bank to load it there.",
    },
    ru: {
      eyebrow: "05 · ПРИВЯЗКА ДАННЫХ", title: "Какой ряд питает какой символ",
      lead: "Банк предлагает — решаете вы. Подтверждение становится объявленным символом: с этого момента формула, система и решение читают один и тот же ряд.",
      nodeLabel: "Узел атласа", loadNode: "Пересобрать банк узла",
      bound: "связано", confirm: "требует подтверждения", ambiguous: "неоднозначно",
      accept: "Принять", unbind: "Снять", move: "Переназначить",
      length: "длина", score: "вес",
      noRows: "В этом банке нет индексированных символов: подтверждать нечего.",
      notAtlas: "Банк в студии — не банк узла атласа (формулы и ряды вставлены вручную). Выберите узел ниже, чтобы работать с реальным payload.",
      delta: "после подтверждения", unknowns: "неизвестных", rank: "ранг идент.",
      fit: "оценка", trusted: "доверенная", untrusted: "не доверенная",
      export: "Экспорт ledger", import: "Импорт ledger", clear: "Очистить ledger",
      saved: "ledger сохранён для {node}",
      imported: "ledger импортирован: {n} подтверждений", cleared: "ledger очищен",
      badJson: "импорт отклонён: не корректный JSON",
      badShape: "импорт отклонён: ожидался объект символ → id ряда",
      badKey: "импорт отклонён: {n} ключей не являются строками",
      tooMany: "импорт отклонён: {n} ключей превышают лимит {max}",
      emptyLedger: "подтверждений пока нет", ledgerSize: "{n} в ledger",
      shadow: "ряд уже занят символом {sym}",
      stored: "восстановлено из браузера: {n} подтверждений",
      movedFrom: "{ds} был занят символом {sym}; подтверждение перенесено сюда",
      unboundNote: "ни один ряд не даёт достаточно оснований; символ остаётся неизвестным",
      observations: "наблюдений", verdictWord: "структура",
      notStudio: "В студии открыт {node}. Нажмите «Пересобрать банк узла», чтобы перенести этот узел в панели 01–04.",
      notStudioNew: "Это не тот банк, что в студии. Нажмите «Пересобрать банк узла», чтобы загрузить его туда.",
    },
    uk: {
      eyebrow: "05 · ПРИВʼЯЗКА ДАНИХ", title: "Який ряд живить який символ",
      lead: "Банк пропонує — рішення за вами. Підтвердження стає оголошеним символом: відтепер формула, система і розвʼязок читають той самий ряд.",
      nodeLabel: "Вузол атласу", loadNode: "Перебудувати банк вузла",
      bound: "повʼязано", confirm: "потребує підтвердження", ambiguous: "неоднозначно",
      accept: "Прийняти", unbind: "Зняти", move: "Перепризначити",
      length: "довжина", score: "вага",
      noRows: "У цьому банку немає індексованих символів: підтверджувати нічого.",
      notAtlas: "Банк у студії — не банк вузла атласу. Оберіть вузол нижче, щоб працювати з реальним payload.",
      delta: "після підтвердження", unknowns: "невідомих", rank: "ранг ідент.",
      fit: "оцінка", trusted: "довірена", untrusted: "не довірена",
      export: "Експорт ledger", import: "Імпорт ledger", clear: "Очистити ledger",
      saved: "ledger збережено для {node}",
      imported: "ledger імпортовано: {n} підтверджень", cleared: "ledger очищено",
      badJson: "імпорт відхилено: некоректний JSON",
      badShape: "імпорт відхилено: очікувався обʼєкт символ → id ряду",
      badKey: "імпорт відхилено: {n} ключів не є рядками",
      tooMany: "імпорт відхилено: {n} ключів перевищують ліміт {max}",
      emptyLedger: "підтверджень ще немає", ledgerSize: "{n} у ledger",
      shadow: "ряд уже зайнятий символом {sym}",
      stored: "відновлено з браузера: {n} підтверджень",
      movedFrom: "{ds} був зайнятий символом {sym}; підтвердження перенесено сюди",
      unboundNote: "жоден ряд не дає достатньо підстав; символ лишається невідомим",
      observations: "спостережень", verdictWord: "структура",
      notStudio: "У студії відкрито {node}. Натисніть «Перебудувати банк вузла», щоб перенести цей вузол у панелі 01–04.",
      notStudioNew: "Це не той банк, що в студії. Натисніть «Перебудувати банк вузла», щоб завантажити його туди.",
    }
  };

  /* Locale for this panel. Since v29.4 synthesis.html loads the shared dictionary for the page
     shell, but the panel keeps its own table: tools/lint.js requires every dictionary key to exist
     in all 29 locales, and 39 panel strings × 26 missing translations is not a price worth paying
     for a panel that already carries them. Resolution order: the dictionary when the page carries
     it, then ?locale / #locale, then the same localStorage key the stand writes (u3ve.locale). */
  var ALIAS = { ua: "uk", uaen: "uk" };
  function pick(code) {
    var raw = String(code || "").toLowerCase().replace(/_/g, "-");
    var key = raw.slice(0, 2);
    if (ALIAS[key]) key = ALIAS[key];
    return STR[key] ? key : "en";
  }
  /* Resolved per call rather than cached: the sources are a dictionary pointer, one query string
     and one storage read, and a cached value would go stale the moment the stand switches locale
     without telling us. */
  function localeCode() {
    var code = "";
    try { code = (U.I18N && U.I18N.lang && U.I18N.lang()) || ""; } catch (e) { code = ""; }
    if (!code) {
      try {
        var loc = global.location || {};
        var q = String(loc.search || "") + "&" + String(loc.hash || "").replace(/^#/, "&");
        var m = /[?&]locale=([A-Za-z-]+)/.exec(q);
        code = m ? m[1] : "";
      } catch (e) { code = ""; }
    }
    if (!code) { try { code = global.localStorage.getItem("u3ve.locale") || ""; } catch (e) { code = ""; } }
    return pick(code);
  }
  function lang() { return localeCode(); }
  function T(key, vars) {
    var table = STR[lang()] || STR.en;
    var s = table[key] != null ? table[key] : (STR.en[key] != null ? STR.en[key] : key);
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(String(vars[k])); });
    return s;
  }

  /* ------------------------------------------------------- evidence wording
     The kernel names its reasons in code terms; a user decides on meaning. Only the wording
     changes here — the ranking itself stays inside Bindings.propose, untouched. */
  var REASON = {
    "declared symbol": { en: "the row declares exactly this symbol", ru: "ряд объявляет ровно этот символ", uk: "ряд оголошує саме цей символ" },
    "declared base": { en: "the row declares this quantity name", ru: "ряд объявляет это имя величины", uk: "ряд оголошує це імʼя величини" },
    "name token": { en: "the quantity name is a whole word in the row name", ru: "имя величины — целое слово в названии ряда", uk: "імʼя величини — ціле слово в назві ряду" },
    "declared by node ds": { en: "the node itself ships this row (scope, not identity)", ru: "узел сам приносит этот ряд (область, а не личность)", uk: "вузол сам приносить цей ряд (область, а не тотожність)" }
  };
  function reasonText(reason) {
    var code = lang();
    var r = String(reason || "");
    if (REASON[r]) return REASON[r][code] || REASON[r].en;
    if (/^same index /.test(r)) return (code === "ru" ? "тот же индекс: " : code === "uk" ? "той самий індекс: " : "same index letter: ") + r.slice(11);
    if (/^unit /.test(r)) return (code === "ru" ? "та же единица: " : code === "uk" ? "та одна одиниця: " : "same unit: ") + r.slice(5);
    return r;
  }
  var HOW = {
    "declared-symbol": { en: "declared symbol", ru: "объявленный символ", uk: "оголошений символ" },
    "declared-base": { en: "declared base", ru: "объявленное имя", uk: "оголошене імʼя" },
    "name-token": { en: "name token", ru: "имя в названии", uk: "імʼя в назві" }
  };
  function howText(how) {
    var hit = HOW[String(how)];
    return hit ? (hit[lang()] || hit.en) : String(how || "");
  }

  /* ------------------------------------------------------------ ledger data */
  function storageKey(nodeId) { return PREFIX + String(nodeId); }

  /* A ledger is data, so it is validated as data: plain object, identifier keys, string values,
     a hard ceiling of MAX_KEYS entries. Anything else is rejected with a reason — a silently
     coerced import would put an unreviewable judgement into the evidence chain, which is the
     one thing this loop exists to prevent. Numbers and booleans are NOT coerced: "only strings". */
  function validateLedger(input, opts) {
    opts = opts || {};
    var out = { ok: false, ledger: {}, dropped: 0, errors: [] };
    if (input == null) { out.errors.push("shape"); return out; }
    if (typeof input !== "object" || Array.isArray(input)) { out.errors.push("shape"); return out; }
    var keys = Object.keys(input);
    if (keys.length > MAX_KEYS) { out.errors.push("limit:" + keys.length); return out; }
    var allow = opts.allowDatasetIds;
    keys.forEach(function (k) {
      var v = input[k];
      if (typeof k !== "string" || !k || k.length > 80 || !/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) { out.dropped++; return; }
      if (typeof v !== "string" || !v || v.length > 200) { out.dropped++; return; }
      if (allow && allow.length && allow.indexOf(v) < 0) { out.dropped++; return; }
      out.ledger[k] = v;
    });
    if (out.dropped) out.errors.push("keys:" + out.dropped);
    out.ok = out.errors.length === 0;
    return out;
  }

  /* Accepts a bare {sym: id} map or an envelope {schema, node, ledger}. */
  function parseLedger(text, opts) {
    var out = { ok: false, ledger: {}, errors: [] };
    var raw;
    try { raw = JSON.parse(String(text)); } catch (e) { out.errors.push("json"); return out; }
    if (raw && typeof raw === "object" && !Array.isArray(raw) && raw.ledger && typeof raw.ledger === "object") raw = raw.ledger;
    var v = validateLedger(raw, opts);
    out.ledger = v.ledger;
    out.errors = v.errors;
    out.ok = v.ok;
    return out;
  }

  function serializeLedger(ledger, meta) {
    meta = meta || {};
    return JSON.stringify({
      schema: SCHEMA,
      node: String(meta.node || ""),
      payload: String(meta.payload || "atlas-fr"),
      exported: new Date().toISOString(),
      ledger: ledger || {}
    }, null, 2);
  }

  function readStored(nodeId) {
    if (!nodeId) return {};
    var raw;
    try { raw = global.localStorage.getItem(storageKey(nodeId)); } catch (e) { return {}; }
    if (!raw) return {};
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return {}; }
    if (parsed && typeof parsed === "object" && parsed.ledger) parsed = parsed.ledger;
    return validateLedger(parsed).ledger;
  }
  function writeStored(nodeId, ledger) {
    if (!nodeId) return false;
    try {
      global.localStorage.setItem(storageKey(nodeId),
        JSON.stringify({ schema: SCHEMA, node: String(nodeId), ledger: ledger || {} }));
      return true;
    } catch (e) { return false; }
  }
  function dropStored(nodeId) {
    try { global.localStorage.removeItem(storageKey(nodeId)); } catch (e) {}
  }

  /* Where the loop was left off. A pointer, not a ledger: it lives under "<prefix>node", and
     readStored("node") still returns {} because the value is not a ledger shape — so the two
     namespaces cannot be confused. Losing the user's node on every reload would make a per-node
     ledger impossible to accumulate. */
  function nodeKey() { return PREFIX + "node"; }
  function readStoredNode() {
    try {
      var raw = global.localStorage.getItem(nodeKey());
      var v = raw ? JSON.parse(raw) : null;
      var id = v && typeof v.node === "string" ? v.node : "";
      return /^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : "";
    } catch (e) { return ""; }
  }
  function writeStoredNode(nodeId) {
    try { global.localStorage.setItem(nodeKey(), JSON.stringify({ schema: SCHEMA, node: String(nodeId) })); } catch (e) {}
  }

  /* Three groups = three different questions for the user. The kernel already separates them;
     this only buckets them so the panel never invents a fourth state. */
  function groupBindings(bindings) {
    var g = { bound: [], confirm: [], ambiguous: [], other: [] };
    (bindings || []).forEach(function (b) {
      if (!b || !b.symbol) { g.other.push(b); return; }
      if (b.bound) g.bound.push(b);
      else if (b.ambiguous) g.ambiguous.push(b);
      else if (b.needs_confirmation) g.confirm.push(b);
      else g.other.push(b);
    });
    return g;
  }

  /* The numbers whose movement proves the click did something. */
  function bankStats(bank, report) {
    var rep = report || {};
    var layers = rep.layers || {};
    var st = layers.structure || {}, id = layers.identifiability || {}, fit = layers.fit || {};
    var atlas = (bank && bank.meta && bank.meta.atlas) || {};
    return {
      unknowns: (st.unknowns || []).length,
      missing: (st.missing || []).length,
      equations: st.equations || 0,
      verdict: st.verdict || "",
      rank: id.rank == null ? null : id.rank,
      parameters: (id.parameters_used || []).length,
      observations: id.observations == null ? null : id.observations,
      ident: id.verdict || "",
      trusted: !!fit.trusted,
      rows: fit.rows_used == null ? null : fit.rows_used,
      ledgerSize: atlas.ledger_size || 0,
      bound: (atlas.bound || []).length,
      asks: (atlas.bindings || []).length
    };
  }
  function delta(before, after) {
    if (!before || !after) return null;
    return {
      unknowns: (before.unknowns || 0) - (after.unknowns || 0),
      rank: (after.rank || 0) - (before.rank || 0),
      observations: (after.observations || 0) - (before.observations || 0),
      trusted: !before.trusted && !!after.trusted,
      identChanged: before.ident !== after.ident
    };
  }

  /* Which row each confirmation occupies, and who owns a row. Needed because applyLedger stamps
     a row with ONE symbol (first key wins), so a stacked claim would look accepted and do nothing. */
  function claims(ledger) {
    var byRow = {};
    Object.keys(ledger || {}).forEach(function (sym) {
      var row = String(ledger[sym]);
      if (!byRow[row]) byRow[row] = [];
      byRow[row].push(sym);
    });
    return byRow;
  }
  function ownerOf(ledger, rowId) {
    var found = null;
    Object.keys(ledger || {}).forEach(function (sym) {
      if (String(ledger[sym]) === String(rowId) && !found) found = sym;
    });
    return found;
  }

  U.BindingLedger = {
    SCHEMA: SCHEMA, PREFIX: PREFIX, MAX_KEYS: MAX_KEYS,
    validate: validateLedger, parse: parseLedger, serialize: serializeLedger,
    storageKey: storageKey, readStored: readStored, writeStored: writeStored, dropStored: dropStored,
    nodeKey: nodeKey, readStoredNode: readStoredNode, writeStoredNode: writeStoredNode,
    group: groupBindings, stats: bankStats, delta: delta, claims: claims, ownerOf: ownerOf,
    reasonText: reasonText, howText: howText, T: T, lang: lang,
    version: "u3ve.binding-ui/1.0"
  };

  /* ------------------------------------------------------------------- DOM
     Everything below needs a document. Under node (tools/ui-binding-check.js) the module stops
     here with the data layer exported, so ledger semantics stay testable without a browser. */
  if (typeof global.document === "undefined") return;

  function $id(id) { return global.document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function toast(msg) {
    var t = $id("synth-toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove("show"); }, 2800);
  }
  /* Blob download, no eval, no server. */
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || "application/json" });
    var a = global.document.createElement("a");
    a.href = global.URL.createObjectURL(blob);
    a.download = name;
    global.document.body.appendChild(a);
    a.click();
    setTimeout(function () { global.URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }

  var state = {
    payload: null, node: "", bank: null, ledger: {},
    baselineCache: Object.create(null), note: ""
  };
  var suppressRun = false;   /* the panel drives loadBank itself; avoid a re-entrant sync */

  function payloadOf() {
    if (state.payload) return state.payload;
    var p = U.AtlasPayloadFR;
    state.payload = p && Array.isArray(p.nodes) && p.nodes.length ? p : null;
    return state.payload;
  }

  /* Only nodes whose bank actually asks a question are worth offering; an empty picker would
     advertise a loop that cannot be closed. The probe is cheap (bank build without a report). */
  function bindingNodes() {
    var payload = payloadOf();
    if (!payload || !U.AtlasSynth) return [];
    var out = [];
    (payload.nodes || []).forEach(function (n) {
      if (!n || n.i == null || !n.math || !(n.math.items || []).length) return;
      var bank;
      try { bank = U.AtlasSynth.bankForNode(payload, String(n.i), { ledger: {} }); } catch (e) { return; }
      var atlas = (bank.meta && bank.meta.atlas) || {};
      var asks = (atlas.bindings || []).length;
      if (!asks) return;
      out.push({
        id: String(n.i), label: String(n.l || n.fr_label || n.i),
        asks: asks, open: (atlas.needs_confirmation || []).length
      });
    });
    out.sort(function (a, b) { return b.asks - a.asks || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    return out;
  }

  /* Normalized on the way out. SynthUI.loadBank normalizes too (idempotently — verified in
     tools/ui-binding-check.js), so this is not a second opinion about the bank, it is the panel
     measuring through the same pipeline as panels 01–04 even when no studio is mounted: without it
     the page shows 34 unknowns and the headless gate shows 32, and the two cannot both be right. */
  function buildBank(nodeId, ledger) {
    var payload = payloadOf();
    if (!payload || !U.AtlasSynth) return null;
    try {
      var bank = U.AtlasSynth.bankForNode(payload, nodeId, { ledger: ledger || {} });
      return U.SynthesisBank && U.SynthesisBank.normalize ? U.SynthesisBank.normalize(bank) : bank;
    } catch (e) { return null; }
  }

  /* The "before" column: the same node with an empty ledger. Computed once per node and cached —
     recomputing it on every click would double a 200 ms diagnosis for no new information. */
  function baselineFor(nodeId) {
    if (state.baselineCache[nodeId]) return state.baselineCache[nodeId];
    var bank = buildBank(nodeId, {});   /* already normalized, see buildBank */
    if (!bank) return null;
    var rep = null;
    try { rep = U.SynthDiagnose && U.SynthDiagnose.report(bank, {}); } catch (e) { rep = null; }
    state.baselineCache[nodeId] = U.BindingLedger.stats(bank, rep);
    return state.baselineCache[nodeId];
  }

  /* Reuse the studio's report when it is the same bank object: the diagnosis block in panel 02
     and the numbers in panel 05 must not be two opinions about one bank. */
  /* SynthesisBank.normalize copies the meta object by reference, so meta identity — not bank
     identity — is the reliable "same content, possibly normalized" test: without it the panel
     would recompute a 200 ms report that panel 02 has already produced for the same bank. */
  function currentReport() {
    var ui = U.SynthUI && U.SynthUI.state;
    var same = ui && ui.bank && state.bank && (ui.bank === state.bank ||
      (ui.bank.meta && ui.bank.meta === state.bank.meta));
    if (same && ui.diagnosis) return ui.diagnosis;
    if (!state.bank || !U.SynthDiagnose) return null;
    try { return U.SynthDiagnose.report(state.bank, {}); } catch (e) { return null; }
  }

  function rowInfo(bank, datasetId) {
    var rows = (bank && bank.datasets) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i] && String(rows[i].id) === String(datasetId)) return rows[i];
    }
    return null;
  }
  function rowLength(row) {
    if (!row) return null;
    var vals = U.Bindings && U.Bindings.valuesOf ? U.Bindings.valuesOf(row) : null;
    if (Array.isArray(vals)) return vals.length;
    var s = (row.series || [])[0];
    return s && Array.isArray(s.data) ? s.data.length : null;
  }
  function rowLabel(row, id) {
    if (!row) return String(id);
    return String(row.title || row.id || id);
  }
  function rowUnit(row, cand) {
    if (row && row.unit) return row.unit;
    var s = row && (row.series || [])[0];
    if (s && s.unit) return s.unit;
    return cand && cand.unit ? cand.unit : "";
  }

  /* ---------------------------------------------------------- mutations */
  /* The single mutation point: ledger → storage → node bank → studio. The studio re-analyses and
     re-diagnoses from the new bank, so structure/fit/identifiability move on the spot instead of
     living in a second, contradicting view. */
  function applyDecision(nextLedger, note) {
    state.ledger = nextLedger || {};
    writeStored(state.node, state.ledger);
    /* a decision for this node IS the working position: remember it even when the panel entered
       the node by probing (no explicit user pick), so a reload returns to half-done work */
    writeStoredNode(state.node);
    state.note = note || "";
    var bank = buildBank(state.node, state.ledger);
    if (!bank) { render(); toast("could not rebuild the bank"); return; }
    state.bank = bank;
    if (U.SynthUI && U.SynthUI.loadBank) {
      suppressRun = true;
      try {
        U.SynthUI.loadBank(bank);
        /* loadBank normalizes; adopt the studio's own bank so the panel measures the very object
           panels 01–04 measure. Reporting a raw-bank figure against a normalized baseline would
           invent a two-unknown swing the user cannot see anywhere else on the page. */
        var ui = U.SynthUI.state;
        if (ui && ui.bank && ui.bank.meta && ui.bank.meta.atlas && ui.bank.meta.atlas.node === state.node) {
          state.bank = ui.bank;
        }
      } finally { suppressRun = false; }
    }
    render();
  }

  function confirmBinding(sym, rowId) {
    var owner = ownerOf(state.ledger, rowId);
    var next = {};
    Object.keys(state.ledger).forEach(function (k) {
      if (owner && k === owner && k !== sym) return;   /* move the claim; never stack it */
      next[k] = state.ledger[k];
    });
    next[sym] = String(rowId);
    var note = (owner && owner !== sym) ? T("movedFrom", { ds: rowId, sym: owner }) : "";
    applyDecision(next, note);
    toast(T("saved", { node: state.node }));
  }
  function unconfirmBinding(sym) {
    var next = {};
    Object.keys(state.ledger).forEach(function (k) { if (k !== sym) next[k] = state.ledger[k]; });
    applyDecision(next, "");
    toast(T("saved", { node: state.node }));
  }
  function clearLedger() {
    dropStored(state.node);
    applyDecision({}, "");
    toast(T("cleared"));
  }
  function exportLedger() {
    if (!state.node) return;
    download("u3ve-ledger-" + state.node + ".json",
      serializeLedger(state.ledger, { node: state.node, payload: "atlas-fr" }), "application/json");
  }
  /* File → text → validated ledger. Validation runs in parseLedger, so a hostile or sloppy file
     produces a stated refusal, never a partial apply. */
  function importLedger(file, done) {
    var reader = new global.FileReader();
    reader.onload = function () {
      var res = parseLedger(String(reader.result || ""));
      if (!res.ok) {
        var err = res.errors[0] || "json";
        var msg = err === "json" ? T("badJson")
          : err.indexOf("limit:") === 0 ? T("tooMany", { n: err.slice(6), max: MAX_KEYS })
          : err.indexOf("keys:") === 0 ? T("badKey", { n: err.slice(5) })
          : T("badShape");
        toast(msg);
        state.note = msg;
        render();
        if (done) done({ ok: false, error: msg });
        return;
      }
      applyDecision(res.ledger, T("imported", { n: Object.keys(res.ledger).length }));
      toast(T("imported", { n: Object.keys(res.ledger).length }));
      if (done) done({ ok: true, ledger: res.ledger });
    };
    reader.onerror = function () { toast(T("badJson")); if (done) done({ ok: false, error: "read" }); };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------ rendering */
  function candidateBlock(bank, cand, sym, claimer) {
    var row = rowInfo(bank, cand.dataset);
    var n = cand.n != null ? cand.n : rowLength(row);
    var busy = claimer && claimer !== sym;
    var reasons = (cand.reasons || []).map(function (r) {
      return '<span class="bind-reason">' + esc(reasonText(r)) + "</span>";
    }).join("");
    return '<div class="bind-cand' + (busy ? " busy" : "") + '">' +
      '<div class="bind-cand-main">' +
      '<b class="mono">' + esc(rowLabel(row, cand.dataset)) + "</b>" +
      '<span class="bind-meta">' + esc(T("length")) + " " + esc(n == null ? "—" : n) +
      " · " + esc(rowUnit(row, cand) || "—") +
      " · " + esc(T("score")) + " " + esc(cand.score) + "</span>" +
      '<span class="bind-reasons">' + reasons + "</span>" +
      (busy ? '<span class="bind-shadow">' + esc(T("shadow", { sym: claimer })) + "</span>" : "") +
      "</div>" +
      '<button class="btn primary bind-accept" type="button" data-confirm="' + esc(sym) +
      '" data-row="' + esc(cand.dataset) + '">' +
      esc(busy ? T("move") : T("accept")) + "</button></div>";
  }

  function bindingCard(bank, b, group, byRow) {
    var sym = b.symbol;
    var head = '<div class="bind-head"><b class="mono">' + esc(sym) + "</b>";
    if (group === "bound") {
      var row = rowInfo(bank, b.bound);
      var how = (b.reasons || []).length ? reasonText(b.reasons[0]) : "";
      return '<div class="bind-card bound">' + head +
        '<span class="synth-chip ok">' + esc(T("bound")) + "</span>" +
        '<span class="bind-meta mono">' + esc(rowLabel(row, b.bound)) + " · " +
        esc(T("length")) + " " + esc(rowLength(row)) + " · " + esc(how) + "</span>" +
        '<button class="btn ghost bind-unlink" type="button" data-unbind="' + esc(sym) + '">' +
        esc(T("unbind")) + "</button></div></div>";
    }
    var claimer = null;
    var cands = (b.candidates || []).slice(0, 3).map(function (c) {
      var list = byRow[c.dataset] || [];
      return candidateBlock(bank, c, sym, list[0] && list[0] !== sym ? list[0] : null);
    });
    var body = cands.length ? cands.join("") : '<div class="bind-empty">' + esc(T("unboundNote")) + "</div>";
    return '<div class="bind-card open">' + head +
      '<span class="synth-chip warn">' + esc(group === "ambiguous" ? T("ambiguous") : T("confirm")) + "</span>" +
      "</div>" +
      '<div class="bind-cands">' + body + "</div></div>";
  }
  function groupBlock(bank, list, group, byRow) {
    if (!list.length) return "";
    var title = group === "bound" ? T("bound") : group === "ambiguous" ? T("ambiguous") : T("confirm");
    return '<div class="bind-group ' + esc(group) + '" data-bind-group="' + esc(group) + '">' +
      '<div class="bind-group-head"><span>' + esc(title) + "</span><b>" + list.length + "</b></div>" +
      list.map(function (b) { return bindingCard(bank, b, group, byRow); }).join("") + "</div>";
  }

  function summaryLine(now, base, dl, ledgerSize) {
    var chips = [
      '<span class="synth-chip">' + esc(T("ledgerSize", { n: ledgerSize })) + "</span>",
      '<span class="synth-chip ' + (now.bound ? "ok" : "warn") + '">' + esc(T("bound")) + " " + now.bound + "</span>",
      (now.asks - now.bound > 0 ? '<span class="synth-chip warn">' + esc(T("confirm")) + " " + (now.asks - now.bound) + "</span>" : "")
    ].join("");
    var line = '<div class="bind-summary" id="binding-summary">' + chips + "</div>" +
      '<div class="synth-small" id="binding-stats">' +
      esc(T("unknowns")) + " " + now.unknowns +
      " · " + esc(T("rank")) + " " + (now.rank == null ? "—" : now.rank) + "/" + now.parameters +
      " · " + esc(T("observations")) + " " + (now.observations == null ? "—" : now.observations) +
      " · " + esc(T("verdictWord")) + " " + esc(now.verdict || "—") +
      " · " + esc(T("fit")) + " " + esc(now.trusted ? T("trusted") : T("untrusted")) + "</div>";
    if (dl && ledgerSize) {
      line += '<div class="bind-delta" id="binding-delta"><b>' + esc(T("delta")) + "</b> " +
        esc(T("unknowns")) + " " + (base ? base.unknowns : "—") + " → " + now.unknowns +
        (dl.unknowns ? " (" + (dl.unknowns > 0 ? "−" : "+") + Math.abs(dl.unknowns) + ")" : "") +
        " · " + esc(T("rank")) + " " + (base ? base.rank : "—") + "/" + (base ? base.parameters : "?") +
        " → " + now.rank + "/" + now.parameters +
        (dl.identChanged ? " · " + esc(base ? base.ident : "") + " → " + esc(now.ident) : "") +
        (dl.trusted ? " · " + esc(T("fit")) + " → " + esc(T("trusted")) : "") + "</div>";
    }
    return line;
  }

  /* Static chrome of the panel: the HTML ships readable English so the section is meaningful with
     JS disabled, and this rewrites the labels in the active locale. Keys come from STR, so the
     gate's parity check covers them exactly like the dynamic ones. */
  var STATIC = [
    ["binding-eyebrow", "eyebrow"], ["binding-title", "title"], ["binding-lead", "lead"],
    ["binding-node-label", "nodeLabel"], ["binding-reload", "loadNode"],
    ["binding-export", "export"], ["binding-import-label", "import"], ["binding-clear", "clear"]
  ];
  function localeChrome() {
    STATIC.forEach(function (pair) {
      var el = $id(pair[0]);
      if (el) el.textContent = T(pair[1]);
    });
    var sel = $id("binding-node");
    if (sel) sel.setAttribute("aria-label", T("nodeLabel"));
  }

  function render() {
    localeChrome();
    var host = $id("binding-body");
    if (!host) return;
    var bank = state.bank;
    var atlas = bank && bank.meta && bank.meta.atlas;
    var parts = [];
    if (!atlas || !atlas.node) {
      parts.push('<div class="synth-note">' + esc(T("notAtlas")) + "</div>");
    } else {
      var ui = U.SynthUI && U.SynthUI.state;
      var studioAtlas = ui && ui.bank && ui.bank.meta && ui.bank.meta.atlas;
      if (ui && ui.bank && (!studioAtlas || studioAtlas.node !== state.node)) {
        parts.push('<div class="synth-diag warn" id="binding-studio-note">' +
          esc(studioAtlas && studioAtlas.node
            ? T("notStudio", { node: studioAtlas.node })
            : T("notStudioNew")) + "</div>");
      }
      var bindings = atlas.bindings || [];
      var g = U.BindingLedger.group(bindings);
      var byRow = U.BindingLedger.claims(state.ledger);
      var rep = currentReport();
      var now = U.BindingLedger.stats(bank, rep);
      var base = baselineFor(state.node);
      var dl = U.BindingLedger.delta(base, now);
      parts.push(summaryLine(now, base, dl, Object.keys(state.ledger).length));
      if (state.note) parts.push('<div class="synth-diag warn" id="binding-note">' + esc(state.note) + "</div>");
      if (!bindings.length) parts.push('<div class="synth-note">' + esc(T("noRows")) + "</div>");
      parts.push(groupBlock(bank, g.bound, "bound", byRow));
      parts.push(groupBlock(bank, g.confirm, "confirm", byRow));
      parts.push(groupBlock(bank, g.ambiguous, "ambiguous", byRow));
    }
    host.innerHTML = parts.join("");
    var count = $id("binding-count");
    if (count) count.textContent = state.node
      ? state.node + " · " + Object.keys(state.ledger).length + " ✓"
      : T("emptyLedger");
    wire(host);
    fillNodeSelect();
  }

  function fillNodeSelect() {
    var sel = $id("binding-node");
    if (!sel || sel.dataset.filled === "1") return;
    var nodes = bindingNodes();
    sel.innerHTML = '<option value="">—</option>' + nodes.map(function (n) {
      return '<option value="' + esc(n.id) + '"' + (n.id === state.node ? " selected" : "") + ">" +
        esc(n.id) + " · " + esc(String(n.label).slice(0, 44)) + " · " + n.asks + "</option>";
    }).join("");
    if (nodes.length) sel.dataset.filled = "1";
  }

  function wire(host) {
    Array.prototype.forEach.call(host.querySelectorAll("[data-confirm]"), function (btn) {
      btn.addEventListener("click", function () {
        confirmBinding(btn.getAttribute("data-confirm"), btn.getAttribute("data-row"));
      });
    });
    Array.prototype.forEach.call(host.querySelectorAll("[data-unbind]"), function (btn) {
      btn.addEventListener("click", function () { unconfirmBinding(btn.getAttribute("data-unbind")); });
    });
  }

  /* ------------------------------------------------------- studio coupling */
  /* The studio owns the bank, and assets/synth/ui.js is not mine to edit: loadBank is wrapped,
     not replaced, so switching a preset or pasting a bank still moves this panel to the node
     that bank came from. A pasted (non-Atlas) bank leaves the panel on its last node bank. */
  function syncFromStudio() {
    var ui = U.SynthUI && U.SynthUI.state;
    if (!ui || !ui.bank) return;
    var atlas = ui.bank.meta && ui.bank.meta.atlas;
    if (!atlas || !atlas.node) return;
    /* The studio hands us its NORMALIZED bank (SynthesisBank.normalize runs inside loadBank): it
       carries the analysis and the first diagnosis, so adopting it keeps panel 02 and panel 05
       literally the same object rather than two recomputations that must agree. */
    if (atlas.node !== state.node) { state.node = atlas.node; state.ledger = readStored(state.node); }
    state.bank = ui.bank;
    render();
  }

  function setNode(nodeId, opts) {
    opts = opts || {};
    state.node = String(nodeId || "");
    if (state.node && opts.probe !== true) writeStoredNode(state.node);
    state.ledger = opts.ledger || readStored(state.node);
    var stored = Object.keys(state.ledger).length;
    state.note = stored ? T("stored", { n: stored }) : "";
    var ui = U.SynthUI && U.SynthUI.state;
    var studioAtlas = ui && ui.bank && ui.bank.meta && ui.bank.meta.atlas;
    /* If the studio already shows this node, adopt its bank instead of rebuilding an equivalent
       one: the studio bank is normalized and already analysed, and panel 05 must not present
       numbers that could differ from panel 02 for the same bank. opts.force re-enters the load
       path so the Reload button can re-push the stored ledger into the studio. */
    if (!opts.force && studioAtlas && studioAtlas.node === state.node) {
      state.bank = ui.bank;
      render();
      return state.bank;
    }
    state.bank = buildBank(state.node, state.ledger);
    /* Push into the studio BEFORE the first render: otherwise the page paints a "this is not the
       bank the studio shows" warning for a node the user has just selected and that is already on
       its way into panels 01–04 — a stale truth the user would have to click past. */
    if (state.bank && U.SynthUI && U.SynthUI.loadBank && !opts.quiet) {
      suppressRun = true;
      try { U.SynthUI.loadBank(state.bank); } finally { suppressRun = false; }
      var after = U.SynthUI.state;
      if (after && after.bank && after.bank.meta && after.bank.meta.atlas &&
          after.bank.meta.atlas.node === state.node) state.bank = after.bank;
    }
    render();
    return state.bank;
  }

  function init() {
    if (!$id("binding-panel")) return;
    var ui = U.SynthUI && U.SynthUI.state;
    var studio = (ui && ui.bank && ui.bank.meta && ui.bank.meta.atlas && ui.bank.meta.atlas.node) || "";
    if (studio) { setNode(studio, { quiet: true, probe: true }); }
    else {
      /* A node the user last worked on is worth restoring into the studio — that is the workspace
         they left. With no history the studio keeps whatever it booted with: panel 05 must not
         silently replace the demo bank on a page load nobody asked for. */
      var last = readStoredNode();
      var best = bindingNodes()[0];
      var node = last || (best ? best.id : "");
      if (node) setNode(node, { quiet: !last, probe: !last });
      else render();
    }

    var sel = $id("binding-node");
    if (sel) sel.addEventListener("change", function () { if (sel.value) setNode(sel.value); });
    var reload = $id("binding-reload");
    if (reload) reload.addEventListener("click", function () { if (state.node) setNode(state.node, { force: true }); });
    var exp = $id("binding-export");
    if (exp) exp.addEventListener("click", exportLedger);
    var clr = $id("binding-clear");
    if (clr) clr.addEventListener("click", clearLedger);
    var imp = $id("binding-import");
    if (imp) imp.addEventListener("change", function () {
      var f = imp.files && imp.files[0];
      if (f) importLedger(f);
      imp.value = "";
    });
    /* follow a locale change made anywhere in the stand, with or without assets/i18n.js */
    global.addEventListener("storage", function (e) {
      if (!e || e.key !== "u3ve.locale") return;
      fillNodeSelect();
      render();
    });
    if (U.SynthUI && U.SynthUI.loadBank) {
      var inner = U.SynthUI.loadBank;
      U.SynthUI.loadBank = function (bank, o) {
        var r = inner.call(U.SynthUI, bank, o);
        if (!suppressRun) syncFromStudio();
        return r;
      };
    }
  }

  U.BindingUI = {
    state: state, init: init, setNode: setNode, render: render, locale: localeCode,
    confirm: confirmBinding, unconfirm: unconfirmBinding, clear: clearLedger,
    exportLedger: exportLedger, importLedger: importLedger,
    bindingNodes: bindingNodes, baselineFor: baselineFor,
    version: "u3ve.binding-ui/1.0"
  };

  if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window !== "undefined" ? window : globalThis);

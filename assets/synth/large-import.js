/* Large Mathesis model import.
   A Mathesis report carries the full source text and every intermediate layer, so
   the exported JSON is often tens of megabytes while the bank Synthesis needs is
   small. Reading such a file with FileReader + JSON.parse would duplicate the whole
   document in memory and freeze the page. This module streams the file, watches for
   the bank object only, and parses that object once. It never evals and never keeps
   the source text. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var MAX_FILE = 512 * 1024 * 1024;
  var MAX_UNPACKED = 512 * 1024 * 1024;
  var MAX_BANK = 64 * 1024 * 1024;
  var CHUNK = 256 * 1024;
  var HEAD = 128 * 1024;
  var KEY_LIMIT = 64;
  var BANK_SCHEMA = /^u3ve\.bank\/1\.[012]$/;

  function fail(code, message, detail) {
    return { ok: false, code: code || "H-08", message: message || "The file could not be read.", detail: detail || null };
  }
  function reviver(key, value) {
    /* A model file is untrusted input. Never let a JSON key replace a prototype. */
    if (key === "__proto__" || key === "constructor" || key === "prototype") return undefined;
    return value;
  }
  function parseJson(text) { return JSON.parse(text, reviver); }

  function looksLikeBank(value) {
    return !!(value && typeof value === "object" && !Array.isArray(value) &&
      BANK_SCHEMA.test(String(value.schema || "")) &&
      value.symbols && typeof value.symbols === "object" &&
      Array.isArray(value.equations));
  }
  function looksLikeBareBank(value) {
    return !!(value && typeof value === "object" && !Array.isArray(value) &&
      value.symbols && typeof value.symbols === "object" &&
      (Array.isArray(value.equations) || Array.isArray(value.constraints)));
  }

  function nowSeconds(opts) {
    if (opts && typeof opts.now === "number") return opts.now;
    return Math.floor(Date.now() / 1000);
  }

  /* Find a bank inside every container Mathesis can emit: a direct bank, a handoff
     envelope, a report, or a ModelSpec. The search is deliberately additive: an
     unknown wrapper is not a reason to reject a valid bank one level below it. */
  function classify(value, opts, trail) {
    trail = trail || "file";
    if (!value || typeof value !== "object") return fail("H-05", "JSON does not contain an object.");
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) {
        var item = classify(value[i], opts, trail + "[" + i + "]");
        if (item.ok) return item;
      }
      return fail("H-05", "JSON array does not contain a model bank.");
    }
    if (value.schema && /^u3ve\.handoff\//.test(String(value.schema))) {
      if (U.Handoff) {
        var checked = U.Handoff.validate(value, nowSeconds(opts), {});
        if (!checked.ok) return fail(checked.code, checked.message || "Handoff envelope rejected.");
        return classify(checked.payload, opts, trail + ".payload");
      }
      if (value.payload) return classify(value.payload, opts, trail + ".payload");
      return fail("H-05", "Handoff envelope has no payload.");
    }
    if (looksLikeBank(value)) {
      return { ok: true, bank: value, kind: "bank", container: trail };
    }
    if (value.synth && value.synth.bank) {
      var synth = classify(value.synth.bank, opts, trail + ".synth.bank");
      if (synth.ok) return synth;
    }
    if (value.understanding && value.understanding.bank) {
      var understood = classify(value.understanding.bank, opts, trail + ".understanding.bank");
      if (understood.ok) return understood;
    }
    if (value.phases && value.phases.model && value.phases.model.equations && value.phases.model.equations.bank) {
      var phased = classify(value.phases.model.equations.bank, opts, trail + ".phases.model.equations.bank");
      if (phased.ok) return phased;
    }
    if (value.bank) {
      var nested = classify(value.bank, opts, trail + ".bank");
      if (nested.ok) return nested;
    }
    if (looksLikeBareBank(value)) {
      return { ok: true, bank: value, kind: "bank", container: trail + " (bare)" };
    }
    return fail("H-05", "JSON is neither a Mathesis report nor a u3ve.bank 1.x bank.");
  }

  function isTopObject(text) {
    var head = String(text || "").replace(/^\uFEFF/, "");
    if (!/^\s*\{/.test(head)) return false;
    if (/^\s*\{\s*"schema"\s*:\s*"u3ve\.bank\/1\.[012]"/.test(head)) return true;
    return /^\s*\{\s*"schema"\s*:\s*"u3ve\.handoff\//.test(head) &&
      /"kind"\s*:\s*"bank"/.test(head);
  }

  /* Incremental JSON scanner. It tracks strings so braces inside source prose are
     invisible, and captures only a value whose key is "bank" (or a top-level object
     already identified as a bank/envelope). Everything else is skipped, not stored. */
  function createScanner(opts) {
    opts = opts || {};
    var maxBank = opts.maxBank || MAX_BANK;
    var captureTop = !!opts.captureTop;
    var topPending = captureTop;
    var depth = 0;
    var inString = false, escape = false, str = "", strLen = 0, strTrunc = false;
    var lastString = null;
    var pendingKey = null, pendingDepth = 0, expectValueKey = null, expectValueDepth = 0;
    var topKind = null;
    var capture = null, capStart = 0;
    var result = null, error = null, candidates = 0, scanned = 0, diagnostics = [];

    function progressParse() {
      if (typeof opts.onProgress === "function") {
        try { opts.onProgress({ phase: "parse", candidates: candidates }); } catch (e) {}
      }
    }
    function startCapture(i, key, isTop) {
      capture = { depth: 1, parts: [], size: 0, key: key || "top", top: !!isTop };
      capStart = i;
      pendingKey = null;
      topPending = false;
    }
    function finishCapture(text, i) {
      capture.parts.push(text.slice(capStart, i + 1));
      capture.size += Math.max(0, i + 1 - capStart);
      var raw = capture.parts.join("");
      var wasTop = capture.top;
      var key = capture.key;
      capture = null;
      capStart = 0;
      if (raw.length > maxBank) {
        error = fail("H-11", "The bank object is larger than " + Math.round(maxBank / 1024 / 1024) + " MB. Export a compact bank without source text.", { bytes: raw.length });
        return;
      }
      candidates++;
      progressParse();
      var value;
      try { value = parseJson(raw); }
      catch (e) {
        diagnostics.push({ code: "H-08", message: "Candidate " + candidates + " is not valid JSON.", offset: scanned });
        return;
      }
      var found;
      try { found = classify(value, opts, wasTop ? "file" : key); }
      catch (e) { found = fail("H-08", "The bank container could not be validated: " + (e && e.message || e)); }
      if (found.ok) {
        found.candidateBytes = raw.length;
        found.candidates = candidates;
        result = found;
      } else if (found.code !== "H-05") {
        error = found;
      } else {
        diagnostics.push({ code: found.code, message: found.message });
      }
    }
    function assignTop(key, value, atDepth) {
      if (atDepth !== 1) return;
      if (key === "kind") topKind = value;
    }
    function feed(text) {
      if (result || error) return;
      scanned += text.length;
      var i = 0;
      for (; i < text.length; i++) {
        var ch = text.charAt(i);
        if (capture) {
          if (inString) {
            if (escape) escape = false;
            else if (ch === "\\") escape = true;
            else if (ch === '"') inString = false;
          } else {
            if (ch === '"') inString = true;
            else if (ch === "{") capture.depth++;
            else if (ch === "}") {
              capture.depth--;
              if (capture.depth === 0) {
                finishCapture(text, i);
                if (result || error) return;
              }
            }
          }
          continue;
        }
        if (topPending) {
          if (/\s/.test(ch) || ch === "\uFEFF") continue;
          if (ch === "{") { startCapture(i, "top", true); continue; }
          topPending = false;
        }
        if (inString) {
          if (escape) escape = false;
          else if (ch === "\\") escape = true;
          else if (ch === '"') {
            inString = false;
            if (expectValueKey) {
              assignTop(expectValueKey, str, expectValueDepth);
              expectValueKey = null;
            } else {
              lastString = strTrunc ? "" : str;
            }
          } else if (!strTrunc) {
            if (strLen < KEY_LIMIT) { str += ch; strLen++; }
            else strTrunc = true;
          }
          continue;
        }
        if (/\s/.test(ch)) continue;
        if (lastString !== null) {
          if (ch === ":") {
            pendingKey = lastString;
            pendingDepth = depth;
            lastString = null;
            continue;
          }
          lastString = null;
        }
        if (pendingKey) {
          if (ch === '"') {
            expectValueKey = pendingKey;
            expectValueDepth = pendingDepth;
            pendingKey = null;
            inString = true; str = ""; strLen = 0; strTrunc = false;
            continue;
          }
          if (ch === "{") {
            var key = pendingKey;
            pendingKey = null;
            if (key === "bank" || (key === "payload" && topKind === "bank")) {
              startCapture(i, key, false);
              continue;
            }
            depth++;
            continue;
          }
          pendingKey = null;
        }
        if (ch === '"') {
          inString = true; str = ""; strLen = 0; strTrunc = false;
          continue;
        }
        if (ch === "{" || ch === "[") depth++;
        else if (ch === "}" || ch === "]") depth--;
      }
      if (capture) {
        capture.parts.push(text.slice(capStart));
        capture.size += Math.max(0, text.length - capStart);
        capStart = 0;
        if (capture.size > maxBank) {
          error = fail("H-11", "The bank object is larger than " + Math.round(maxBank / 1024 / 1024) + " MB. Export a compact bank without source text.", { bytes: capture.size });
        }
      }
    }
    function finish() {
      if (error) return error;
      if (result) return result;
      if (capture) return fail("H-08", "The file ends inside the bank object; it is truncated or not valid JSON.");
      if (inString) return fail("H-08", "The file ends inside a JSON string; it is truncated or not valid JSON.");
      return fail("H-05", "No Mathesis model bank was found in the file. Expected a report, a bank, or a handoff envelope.", { diagnostics: diagnostics.slice(0, 5), candidates: candidates });
    }
    return { feed: feed, finish: finish, get result() { return result; }, get error() { return error; }, get candidates() { return candidates; }, get scanned() { return scanned; }, diagnostics: diagnostics };
  }

  function extractFromText(text, opts) {
    opts = opts || {};
    if (typeof text !== "string") return fail("H-08", "The file is not text.");
    text = text.replace(/^\uFEFF/, "");
    if (text.length > MAX_FILE) return fail("H-11", "The file is larger than 512 MB.");
    /* Small files can use the ordinary parser; this also accepts a bank whose schema
       is not the first key. The streaming path is used as soon as the file is large. */
    if (text.length <= 4 * 1024 * 1024) {
      try {
        var direct = classify(parseJson(text), opts, "file");
        if (direct.ok) { direct.candidateBytes = text.length; direct.candidates = 1; return direct; }
      } catch (e) { /* fall through to the scanner for a precise error */ }
    }
    var scanner = createScanner({ captureTop: isTopObject(text.slice(0, HEAD)), maxBank: opts.maxBank });
    scanner.feed(text);
    var out = scanner.finish();
    if (out.ok) { out.candidateBytes = out.candidateBytes || scanner.scanned; out.candidates = out.candidates || scanner.candidates; return out; }
    if (text.length <= MAX_BANK * 2) {
      try {
        var whole = classify(parseJson(text), opts, "file");
        if (whole.ok) { whole.candidateBytes = text.length; whole.candidates = 1; return whole; }
      } catch (e) { /* keep the scanner's more useful failure */ }
    }
    return out;
  }

  function rawStream(file) {
    if (file.stream) return file.stream();
    return new ReadableStream({
      start: function (controller) {
        var offset = 0;
        function next() {
          if (offset >= file.size) { controller.close(); return; }
          var end = Math.min(offset + CHUNK, file.size);
          file.slice(offset, end).arrayBuffer().then(function (buf) {
            controller.enqueue(new Uint8Array(buf));
            offset = end;
            next();
          }, function (e) { controller.error(e); });
        }
        next();
      }
    });
  }

  function isGzip(file) {
    return /\.gz$/i.test(String(file.name || "")) || /gzip/i.test(String(file.type || ""));
  }

  function yieldToUI() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }
  function abortError() {
    var e = new Error("Import cancelled.");
    e.name = "AbortError";
    e.code = "H-10";
    return e;
  }

  async function read(file, opts) {
    opts = opts || {};
    if (!file || typeof file.size !== "number") return fail("H-08", "No file was supplied.");
    if (file.size > MAX_FILE) return fail("H-11", "The file is larger than 512 MB.");
    var gzip = isGzip(file);
    if (!gzip && file.slice) {
      try {
        var magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
        if (magic.length === 2 && magic[0] === 0x1f && magic[1] === 0x8b) gzip = true;
      } catch (e) { /* extension detection is enough when a magic peek fails */ }
    }
    if (gzip && typeof DecompressionStream === "undefined") {
      return fail("H-08", "This browser cannot unpack .json.gz files. Unpack the file and import the JSON.");
    }
    var started = Date.now();
    var stream;
    try { stream = rawStream(file); }
    catch (e) { return fail("H-08", "The browser could not open the file."); }
    if (gzip) {
      try { stream = stream.pipeThrough(new DecompressionStream("gzip")); }
      catch (e) { return fail("H-08", "The .gz file could not be unpacked."); }
    }
    var reader = stream.getReader();
    var decoder = new TextDecoder("utf-8", { fatal: false });
    var scanner = null;
    var headText = "";
    var processed = 0;
    var chunks = 0;
    var lastProgress = 0;
    var total = gzip ? 0 : file.size;
    var stats = { bytes: file.size, scanned: 0, elapsed: 0, candidates: 0, gzip: gzip };
    function report(phase) {
      if (typeof opts.onProgress !== "function") return;
      var t = Date.now();
      if (phase === "read" && t - lastProgress < 90) return;
      lastProgress = t;
      var percent = total ? Math.min(99, Math.round(processed / total * 100)) : 0;
      try { opts.onProgress({ phase: phase, processed: processed, total: total, percent: percent, gzip: gzip }); } catch (e) {}
    }
    try {
      while (true) {
        if (opts.signal && opts.signal.aborted) throw abortError();
        var piece = await reader.read();
        if (piece.done) break;
        chunks++;
        processed += piece.value.byteLength;
        if (processed > MAX_UNPACKED) throw fail("H-11", "The unpacked model is larger than 512 MB.");
        var text = decoder.decode(piece.value, { stream: true });
        if (!scanner) {
          headText += text;
          if (headText.length >= HEAD || processed >= CHUNK) {
            scanner = createScanner({ captureTop: isTopObject(headText), maxBank: opts.maxBank, onProgress: opts.onProgress });
            scanner.feed(headText);
            headText = "";
          }
        } else {
          scanner.feed(text);
        }
        if (scanner && scanner.result) break;
        if (scanner && scanner.error) throw scanner.error;
        report("read");
        if (chunks % 8 === 0) await yieldToUI();
      }
      if (opts.signal && opts.signal.aborted) throw abortError();
      if (!scanner) {
        scanner = createScanner({ captureTop: isTopObject(headText), maxBank: opts.maxBank, onProgress: opts.onProgress });
        scanner.feed(headText);
      }
      var tail = decoder.decode();
      if (tail) scanner.feed(tail);
      var out = scanner.finish();
      if (!out.ok) {
        /* A bank whose schema is not at the front of the file can still be valid.
           Only pay for the whole-text fallback after the streaming path failed. */
        if (!gzip && file.size <= MAX_BANK * 2 && typeof file.text === "function") {
          try {
            var whole = extractFromText(await file.text(), opts);
            if (whole.ok) out = whole;
          } catch (e) { /* keep the streaming failure */ }
        }
      }
      if (!out.ok) return out;
      stats.scanned = scanner.scanned;
      stats.elapsed = Date.now() - started;
      stats.candidates = out.candidates || scanner.candidates;
      out.stats = stats;
      report("done");
      return out;
    } catch (e) {
      if (e && e.name === "AbortError") return fail("H-10", "Import cancelled.", { cancelled: true });
      return fail(e && e.code || "H-08", e && e.message || "The file could not be read.");
    } finally {
      try { await reader.cancel(); } catch (e) {}
    }
  }

  U.LargeBankImport = {
    MAX_FILE: MAX_FILE,
    MAX_UNPACKED: MAX_UNPACKED,
    MAX_BANK: MAX_BANK,
    read: read,
    extractFromText: extractFromText,
    classify: classify,
    isTopObject: isTopObject
  };
})(typeof window !== "undefined" ? window : globalThis);

/* Synthesis Studio UI. The UI is deliberately thin: parsing, analysis and
   solving live in bank.js / solver.js / synth.js. */
(function (global) {
  "use strict";
  var U = global.U3VE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(v, d) { return typeof v === "number" && isFinite(v) ? v.toFixed(d == null ? 3 : d) : "—"; }
  /* One equation renderer for every surface (INV-TEX). TeX from the fragment bank wins;
     otherwise the shared AST printer produces TeX; if neither works the raw text is shown,
     escaped. An equation must never disappear because rendering failed. */
  function eqHtml(lhs, rel, rhs, tex, opts) {
    var Tex = U && U.Tex;
    var o = opts || {};
    if (Tex && typeof Tex.formula === "function") {
      try {
        var out = Tex.formula(lhs, rel, rhs, { tex: tex || "", display: !!o.display, plain: false });
        if (out && out.trim()) return out;
      } catch (e) { /* fall through to text */ }
    }
    var raw = [lhs, rel, rhs].filter(function (v) { return v !== "" && v != null; }).join(" ").replace(/\s+/g, " ").trim();
    return "<code class=\"tex-raw\">" + esc(raw) + "</code>";
  }
  function toast(msg) {
    var t = $("#synth-toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._timer); t._timer = setTimeout(function () { t.classList.remove("show"); }, 2800);
  }
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(1) + " MB";
  }
  var importJob = null, importSeq = 0;
  function importResult(text, cls) {
    var el = $("#synth-import-result");
    if (!el) return;
    el.className = "synth-import-result" + (cls ? " " + cls : "");
    el.textContent = text;
  }
  function importBar(percent) {
    var bar = $("#synth-import-bar"), fill = bar && bar.firstElementChild;
    if (!bar || !fill) return;
    var p = Math.max(0, Math.min(100, Number(percent) || 0));
    fill.style.width = p + "%";
    bar.setAttribute("aria-valuenow", String(Math.round(p)));
  }
  function importStatus(text, percent) {
    var el = $("#synth-import-status");
    if (el) el.textContent = text;
    importBar(percent);
  }
  function cancelLargeImport() {
    if (importJob && importJob.ctrl) importJob.ctrl.abort();
  }
  function importLargeFile(file) {
    if (!U.LargeBankImport) { importResult("H-08 · The streaming importer is not loaded.", "error"); return; }
    if (!file) return;
    if (importJob && importJob.ctrl) importJob.ctrl.abort();
    var job = { id: ++importSeq, ctrl: typeof AbortController !== "undefined" ? new AbortController() : null };
    importJob = job;
    importResult("", "");
    $("#synth-import-progress").hidden = false;
    $("#synth-import-cancel").hidden = !job.ctrl;
    $("#synth-drop").classList.add("busy");
    importStatus("Opening " + (file.name || "file") + " · " + fmtBytes(file.size), 0);
    U.LargeBankImport.read(file, {
      signal: job.ctrl && job.ctrl.signal,
      onProgress: function (p) {
        if (importJob !== job) return;
        if (p.phase === "read") {
          var label = p.total ? fmtBytes(p.processed) + " / " + fmtBytes(p.total) : fmtBytes(p.processed) + " unpacked";
          importStatus("Reading " + label + (p.total ? " · " + p.percent + "%" : ""), p.percent || 0);
        } else if (p.phase === "parse") {
          importStatus("Bank found · parsing the bank object…", 96);
        }
      }
    }).then(function (res) {
      if (importJob !== job) return;
      importJob = null;
      $("#synth-import-progress").hidden = true;
      $("#synth-drop").classList.remove("busy");
      if (!res.ok) {
        var cancelled = !!(res.detail && res.detail.cancelled);
        importResult((cancelled ? "Import cancelled." : (res.code || "H-08") + " · " + (res.message || "The file could not be read.")), cancelled ? "warn" : "error");
        if (cancelled) toast("Import cancelled"); else toast((res.code || "H-08") + " · " + (res.message || "Import failed"));
        return;
      }
      importStatus("Validating the imported bank…", 99);
      var bank, previousBank = state.bank, previousText = $("#synth-text").value;
      try {
        bank = U.SynthesisBank.normalize(res.bank);
        var analysis = U.SynthesisBank.analyze(bank);
        if (!analysis.ok) {
          var first = (analysis.errors && analysis.errors[0]) || (analysis.diagnostics || []).filter(function (d) { return d.severity === "error"; })[0];
          throw new Error(first && (first.message || first.code) || "The bank has no solvable equations.");
        }
        loadBank(bank);
      } catch (e) {
        state.bank = previousBank;
        $("#synth-text").value = previousText;
        importResult("H-05 · The file contains a bank, but Synthesis cannot use it: " + (e && e.message || e), "error");
        toast("Imported bank rejected");
        return;
      }
      var st = res.stats || {};
      var detail = Object.keys(bank.symbols || {}).length + " symbols · " + (bank.equations || []).length + " equations";
      var timing = st.elapsed ? " · " + st.elapsed + " ms" : "";
      var packed = st.gzip ? " · gzip" : "";
      importResult("Imported " + (file.name || "file") + " · " + detail + " · " + fmtBytes(st.bytes || file.size) + timing + packed, "ok");
      $("#synth-status").textContent = "bank ready · " + (bank.equations || []).length + " equations";
      toast("Imported " + (file.name || "model") + " · " + detail);
      $("#synth-import-progress").hidden = true;
    }, function (e) {
      if (importJob !== job) return;
      importJob = null;
      $("#synth-import-progress").hidden = true;
      $("#synth-drop").classList.remove("busy");
      importResult("H-08 · " + (e && e.message || "The file could not be read."), "error");
      toast("Import failed");
    });
  }
  function pickLargeFile() {
    var input = $("#synth-import-input");
    if (!input) return;
    input.value = "";
    input.click();
  }
  function bindLargeImport() {
    var drop = $("#synth-drop"), input = $("#synth-import-input"), fileBtn = $("#sy-import-file");
    if (fileBtn) fileBtn.addEventListener("click", pickLargeFile);
    if (drop) {
      drop.addEventListener("click", pickLargeFile);
      drop.addEventListener("keydown", function (e) {
        if (["Enter"," "].includes(e.key)) { e.preventDefault(); pickLargeFile(); }
      });
      ["dragenter", "dragover"].forEach(function (t) {
        drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("over"); });
      });
      ["dragleave", "drop"].forEach(function (t) {
        drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("over"); });
      });
      drop.addEventListener("drop", function (e) {
        var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) importLargeFile(file);
      });
    }
    if (input) input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (file) importLargeFile(file);
    });
    var cancel = $("#synth-import-cancel");
    if (cancel) cancel.addEventListener("click", cancelLargeImport);
  }

  function symbolRange(s) {
    if (s.role === "constant") return fmt(s.value);
    if (s.range === false) return "—";
    if (isFinite(s.min) && isFinite(s.max)) return fmt(s.min) + " … " + fmt(s.max);
    return "—";
  }
  function bankToText(bank) {
    var lines = [];
    Object.keys(bank.symbols).forEach(function (k) {
      var s = bank.symbols[k];
      /* Only a genuine free input may be written as `k in [a, b]`. An
         intermediate/output is defined by its equation; emitting a range for
         it makes Synthesis hold a constant and derive the same symbol, which
         is the solution.conflict the exporter must never create. */
      if (s.range !== false && (["independent","parameter"].includes(s.role))) {
        lines.push(k + (s.unit ? " [" + s.unit + "]" : "") + " in [" + s.min + ", " + s.max + "]");
      } else if (s.role === "constant") {
        lines.push(k + " = " + s.value);
      }
    });
    (bank.equations || []).forEach(function (e) { lines.push(e.lhs + " = " + e.rhs); });
    (bank.constraints || []).forEach(function (c) { lines.push("constraint " + c.lhs + " " + c.op + " " + c.rhs); });
    return lines.join("\n");
  }

  /* LaTeX is a notation, not a different bank: fragments go through the same
     normalizer, so everything downstream (solver, graph, stand handoff) is unchanged. */
  function parseTextarea(text) {
    var raw = String(text == null ? "" : text);
    var trimmed = raw.trim();
    if (trimmed.charAt(0) === "{") {
      var parsed;
      try { parsed = JSON.parse(trimmed); }
      catch (e) { throw new Error("JSON does not parse at " + (e && e.message || "unknown position") + "; use the text bank format if this is not an envelope."); }
      if (parsed && parsed.schema && /^u3ve\.handoff\//.test(parsed.schema)) {
        var v = U.Handoff ? U.Handoff.validate(parsed, Math.floor(Date.now() / 1000)) : { ok: false, message: "Handoff module is not loaded" };
        if (!v.ok) throw new Error(v.message || v.code);
        parsed = v.payload;
      }
      if (parsed && parsed.schema && /^u3ve\.bank\/1\.[012]$/.test(parsed.schema)) {
        return U.SynthesisBank.normalize(parsed);
      }
      throw new Error("JSON is neither a u3ve.handoff envelope nor a u3ve.bank 1.x bank.");
    }
    var hasTex = /\\[a-zA-Z]+|\$|\\begin\{|\\frac|\\sum/.test(raw);
    if (!hasTex || !U.IngestLatex) return U.SynthesisBank.fromText(raw, { title: "Pasted fragment bank" });
    var lines = raw.split(/\r?\n/), frags = [], notes = [];
    var plain = [];
    lines.forEach(function (line, i) {
      if (/\\[a-zA-Z]/.test(line) || /[⟹→⇒↔]/.test(line)) {
        var eqs = U.IngestLatex.equations(line);
        var usable = U.IngestLatex.toBankFragments(line);
        var dropped = eqs.filter(function (e) { return ["display-only","rejected"].includes(e.status); });
        dropped.forEach(function (e) { notes.push({ severity: "warn", code: "latex." + e.status, message: (e.diagnostics[0] || {}).message || "display only", line: i + 1 }); });
        if (!usable.length && !dropped.length) plain.push(line);
        frags = frags.concat(usable.map(function (f) { return Object.assign({ line: i + 1 }, f); }));
      } else plain.push(line);
    });
    var bank = U.SynthesisBank.fromText(plain.join("\n"), { title: "Pasted fragment bank" });
    if (frags.length) {
      var extra = U.SynthesisBank.normalize({
        schema: U.SynthesisBank.SCHEMA, title: bank.title,
        symbols: Object.keys(bank.symbols).reduce(function (o, k) { o[k] = bank.symbols[k]; return o; }, {}),
        equations: bank.equations.concat(frags.filter(function (f) { return f.kind !== "constraint"; })),
        constraints: bank.constraints.concat(frags.filter(function (f) { return f.kind === "constraint"; })),
        datasets: bank.datasets, provenance: { channel: "latex", fragments: frags.length }
      });
      bank = extra;
    }
    var audit = U.IngestLatex.audit(lines.filter(function (l) { return /\\[a-zA-Z]/.test(l); }).map(function (t) { return { tex: t }; }));
    bank.meta = Object.assign({}, bank.meta || {}, { ingest: { tex_items: audit.items, coverage: audit.computable_pct, embedded: audit.embedded, computable: audit.computable, display_only: audit.display_only, rejected: audit.rejected } });
    bank.diagnostics = (bank.diagnostics || []).concat(notes);
    return bank;
  }

  var state = {
    bank: null, analysis: null, preview: null, scene3d: null,
    preset: "atlas-energy", node: (U.AtlasData && U.AtlasData.defaultNode) || null,
    overrides: {}, timer: null
  };

  function nodeOptions() {
    var nodes = (U.AtlasData && U.AtlasData.nodes) || [];
    return nodes.map(function (n) {
      var path = U.AtlasData.pathOf ? U.AtlasData.pathOf(n.id).map(function (p) { return p.label; }).join(" / ") : "";
      return '<option value="' + esc(n.id) + '"' + (n.id === state.node ? " selected" : "") + ">" + esc(n.label) + (path ? " · " + esc(path) : "") + "</option>";
    }).join("");
  }
  function presetOptions() {
    return (U.SynthesisPresets ? U.SynthesisPresets.presets : []).map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === state.preset ? " selected" : "") + ">" + esc(p.label) + "</option>";
    }).join("");
  }
  function initSelectors() {
    var preset = $("#synth-preset"); if (preset) preset.innerHTML = presetOptions();
    var node = $("#synth-node"); if (node) node.innerHTML = nodeOptions();
  }

  function loadPreset(id, nodeId) {
    state.preset = id || state.preset;
    if (nodeId) state.node = nodeId;
    var bank = U.SynthesisPresets ? U.SynthesisPresets.get(state.preset, state.node) : null;
    if (!bank) { toast("Preset could not be built"); return; }
    state.bank = bank;
    state.overrides = {};
    $("#synth-text").value = bankToText(bank);
    run();
  }

  function loadBank(bank) {
    state.bank = U.SynthesisBank.normalize(bank);
    state.overrides = {};
    /* A sender that ships its own fragment text (Mathesis) is quoted verbatim:
       regenerating it from the bank dropped the unit annotations the parser
       had already accepted. */
    var carried = state.bank.meta && typeof state.bank.meta.fragmentsText === "string" ? state.bank.meta.fragmentsText.trim() : "";
    $("#synth-text").value = carried || bankToText(state.bank);
    run();
  }

  function optionsFromUI() {
    return {
      x: $("#synth-x").value || undefined,
      y: $("#synth-y").value || undefined,
      z: $("#synth-z").value || undefined,
      resolution: parseInt($("#synth-resolution").value, 10) || 36,
      params: Object.assign({}, state.overrides)
    };
  }
  function selectedView() { return $("#synth-view").value || "surface3d"; }

  function fillSelect(sel, values, current, allowEmpty) {
    var el = $(sel); if (!el) return;
    var list = values.slice();
    if (allowEmpty) list.unshift("");
    el.innerHTML = list.map(function (v) {
      var label = v || "—";
      return '<option value="' + esc(v) + '"' + (v === current ? " selected" : "") + ">" + esc(label) + "</option>";
    }).join("");
    if (current && list.indexOf(current) < 0 && !allowEmpty) el.value = list[0] || "";
  }

  /* A class without its rule is an opinion.  The bank carries both, so the
     table shows both and a reader can argue with the rule, not the verdict. */
  function renderEntities(bank) {
    var host = $("#synth-entities");
    if (!host) return;
    var rows = (bank && bank.entities) || [];
    if (!rows.length) {
      host.innerHTML = '<div class="synth-empty">No entity classes in this bank. Mathesis sends them with handoff 2.2.</div>';
      return;
    }
    var body = rows.map(function (e) {
      return '<tr><td>' + esc(e.name) + '</td><td class="role">' + esc(e["class"] || "—") + '</td><td class="mono">' + esc(e.reason || "—") + '</td><td>' + esc(e.identity || "—") + '</td></tr>';
    }).join("");
    host.innerHTML = '<table class="synth-table"><thead><tr><th>entity</th><th>class</th><th>reason</th><th>identity</th></tr></thead><tbody>' + String(body) + '</tbody></table>';
  }

  function renderTables(a) {
    var symbols = Object.keys(a.bank.symbols).map(function (k) {
      var s = a.bank.symbols[k];
      return '<tr><td class="mono">' + esc(k) + '</td><td class="role ' + esc(s.role) + '">' + esc(s.role) + '</td><td class="mono">' + esc(symbolRange(s)) + '</td><td>' + esc(s.unit || "—") + '</td><td>' + esc(s.source || "—") + '</td></tr>';
    }).join("");
    $("#synth-symbols").innerHTML = '<table class="synth-table"><thead><tr><th>symbol</th><th>role</th><th>range / value</th><th>unit</th><th>source</th></tr></thead><tbody>' + String(symbols) + '</tbody></table>';
    renderEntities(a.bank);
    var eqs = a.equations.map(function (e) {
      return '<tr><td class="mono">' + esc(e.id) + '</td><td class="tex-cell">' + eqHtml(e.lhs, "=", e.rhs, e.tex || (e.provenance && e.provenance.tex)) + '</td><td>' + esc(e.status) + '</td><td>' + esc(e.source || "—") + '</td></tr>';
    }).join("");
    $("#synth-equations").innerHTML = '<table class="synth-table"><thead><tr><th>equation</th><th>expression</th><th>status</th><th>source</th></tr></thead><tbody>' + String(eqs) + '</tbody></table>';
    $("#synth-system-report").innerHTML =
      '<b>' + a.counts.symbols + '</b> symbols · <b>' + a.counts.equations + '</b> equations · <b>' + a.counts.unknowns + '</b> unknowns · <b>' + (a.bank.datasets || []).length + '</b> dataset(s) · method <b>' + esc(a.method) + '</b>' +
      (a.square ? " · square system" : " · <span style=\"color:var(--amber)\">non-square system</span>") +
      '<br>Suggested projection: <code>' + esc(a.suggested.x || "—") + " × " + esc(a.suggested.y || "—") + " → " + esc(a.suggested.z || "—") + "</code>" +
      diagnosisHtml();
    $("#system-method").textContent = a.method + " · " + (a.square ? "square" : "shape warning");
    var diags = (a.diagnostics || []).map(function (d) {
      return '<div class="synth-diag ' + esc(d.severity || "info") + '"><b>' + esc(d.code || "info") + '</b> · ' + esc(d.message) + (d.line ? " (line " + d.line + ")" : "") + "</div>";
    }).join("");
    $("#synth-diagnostics").innerHTML = diags;
    var err = (a.errors || []).length;
    $("#bank-count").textContent = a.counts.symbols + " symbols · " + a.counts.equations + " eq";
    $("#synth-status").textContent = err ? (err + " bank error(s)") : "bank ready · " + a.counts.equations + " equations";
  }

  /* The "why does it not solve" block: structural gap first, estimability second. */
  function diagnosisHtml() {
    if (!U.SynthDiagnose || !state.bank) return "";
    var rep;
    try { rep = U.SynthDiagnose.report(state.bank, { texItems: texItemsFromBank(state.bank) }); }
    catch (e) { return '<div class="synth-diag error"><b>diagnose.error</b> · ' + esc(e.message) + "</div>"; }
    state.diagnosis = rep;
    var st = rep.layers.structure || {}, id = rep.layers.identifiability || {};
    var chips = [];
    if (!st.error && st.verdict) chips.push('<span class="synth-chip ' + (st.verdict === "determined" ? "ok" : "warn") + '">' + esc(st.verdict) + "</span>");
    if (id.verdict) chips.push('<span class="synth-chip ' + (id.verdict === "identifiable" ? "ok" : id.verdict === "skipped" ? "info" : "warn") + '">' + esc(id.verdict) + "</span>");
    var acts = (rep.actions || []).map(function (x) {
      var cls = x.severity === "error" ? "error" : x.severity === "warn" ? "warn" : x.severity === "ok" ? "ok" : "info";
      return '<div class="synth-diag ' + cls + '"><b>' + esc(x.code) + "</b> · " + esc(x.message) + (x.fix ? ' <i>→ ' + esc(x.fix) + "</i>" : "") + "</div>";
    }).join("");
    var fit = rep.layers.fit || {};
    var fitLine = "";
    if (fit.values && fit.values.length && fit.trusted) {
      fitLine = '<div class="synth-small mono">fit → ' + esc(fit.values.map(function (v) {
        return v.symbol + " = " + (isFinite(v.value) ? Number(v.value.toFixed(6)) : "—");
      }).join(", ")) + " · rmse " + esc(isFinite(fit.rmse) ? Number(fit.rmse.toPrecision(4)) : "—") +
      " · " + esc(String(fit.rows_used)) + "/" + esc(String(fit.residuals)) + " rows</div>";
    } else if (fit.values && fit.values.length) {
      /* the numbers exist but must not be read as a solved system */
      fitLine = '<div class="synth-small">no trustworthy fit (' + esc(fit.why || fit.verdict || "not identifiable") + ')' +
        (fit.coverage_note ? " — " + esc(fit.coverage_note) : "") + "</div>";
    } else if (fit.why) {
      fitLine = '<div class="synth-small">nothing to fit: ' + esc(fit.why) + "</div>";
    }
    return '<div class="synth-diagnosis">' + chips.join(" ") + fitLine +
      '<div class="synth-small">' + esc(st.summary || "") + (id.summary ? " · " + esc(id.summary) : "") + "</div>" + acts + "</div>";
  }
  function texItemsFromBank(bank) {
    var out = [];
    (bank.equations || []).concat(bank.constraints || []).forEach(function (e) { if (e.tex) out.push({ tex: e.tex }); });
    return out;
  }

  function fillAxes(a) {
    var axes = a.axes || [];
    fillSelect("#synth-x", axes, $("#synth-x").value || a.suggested.x, false);
    fillSelect("#synth-y", axes, $("#synth-y").value || a.suggested.y, false);
    fillSelect("#synth-z", a.outputs || [], $("#synth-z").value || a.suggested.z, true);
    if ($("#synth-x").value === $("#synth-y").value && axes.length > 1) {
      $("#synth-y").value = axes.filter(function (v) { return v !== $("#synth-x").value; })[0];
    }
    if (!$("#synth-z").value && a.suggested.z) $("#synth-z").value = a.suggested.z;
  }

  function renderParams(a) {
    var x = $("#synth-x").value, y = $("#synth-y").value;
    var host = $("#synth-params");
    var rows = (a.axes || []).filter(function (k) { return k !== x && k !== y; }).map(function (k) {
      var s = a.bank.symbols[k];
      if (!s || !(s.max > s.min)) return "";
      var val = state.overrides[k] != null ? state.overrides[k] : s.value;
      return '<div class="synth-param"><label><span>' + esc(s.label || k) + '</span><b data-param-value="' + esc(k) + '">' + fmt(val) + '</b></label>' +
        '<input type="range" data-param="' + esc(k) + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + val + '" aria-label="' + esc(s.label || k) + '"/></div>';
    }).join("");
    host.innerHTML = rows || '<div class="synth-note">All bank axes are projected; no fixed parameters remain.</div>';
    $$("[data-param]", host).forEach(function (input) {
      input.addEventListener("input", function () {
        var k = input.getAttribute("data-param"), v = parseFloat(input.value);
        state.overrides[k] = v;
        var b = $('[data-param-value="' + k + '"]'); if (b) b.textContent = fmt(v);
        schedule();
      });
    });
  }

  function renderProjections(a) {
    var p = a.projections, top = p.items.slice(0, 14);
    $("#synth-projection-count").textContent = p.counts.pairs + " pairs · " + p.counts.orderedPairs + " oriented · " + p.counts.total + " full · " + p.counts.budget + " budget";
    $("#synth-projections").innerHTML =
      '<div class="synth-note" style="margin:0 0 6px">' + p.counts.axes + ' axis candidates · C(n,2) = ' + p.counts.pairs + ' pairs · ' + p.counts.outputs + ' outputs · ' + p.counts.views + ' views. Compact list: ' + p.counts.compact + '.</div>' +
      top.map(function (it) {
        return '<button class="synth-proj" data-proj="' + esc(it.id) + '"><b>' + esc(it.x) + " × " + esc(it.y) + "</b> → " + esc(it.z || "—") + " · " + esc(it.view) + "</button>";
      }).join("");
    $$("[data-proj]", $("#synth-projections")).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var it = p.items.filter(function (x) { return x.id === btn.getAttribute("data-proj"); })[0];
        if (!it) return;
        $("#synth-x").value = it.x; $("#synth-y").value = it.y;
        if (it.z) $("#synth-z").value = it.z;
        $("#synth-view").value = it.view === "surface3d" ? "surface3d" : it.view;
        renderParams(state.analysis); schedule();
      });
    });
  }

  function renderStats(p) {
    var s = p.sample;
    if (!s || s.error) {
      var direct = null;
      try { if (p.analysis && p.analysis.ok && U.SynthesisSolver) direct = U.SynthesisSolver.solve(p.analysis, {}, {}); } catch (e) { direct = null; }
      if (direct && direct.ok) {
        var values = Object.keys(direct.values).filter(function (k) { return isFinite(Number(direct.values[k])); });
        $("#synth-quality").textContent = "solved · point system";
        $("#synth-quality").className = "tag synth-quality";
        $("#synth-hud").textContent = values.length + " unknowns solved · no free axis to project";
        $("#synth-stats").innerHTML = values.map(function (k) {
          return '<div class="synth-stat">' + esc(k) + '<b>' + esc(fmt(direct.values[k], 6)) + '</b></div>';
        }).join("") || '<div class="synth-empty">The system is closed but has no numeric value.</div>';
        return;
      }
      $("#synth-stats").innerHTML = '<div class="synth-empty">' + esc(s && s.error || "No solution.") + '</div>';
      $("#synth-quality").textContent = "no solution"; $("#synth-quality").className = "tag synth-quality fail";
      return;
    }
    var st = s.stats;
    $("#synth-quality").textContent = st.failures ? "partial · " + st.failures + " hole(s)" : "solved";
    $("#synth-quality").className = "tag synth-quality " + (st.failures ? "warn" : "");
    $("#synth-hud").textContent = s.labels.x + " × " + s.labels.y + " → " + s.labels.z + " · " + s.xs.length + " × " + s.ys.length;
    $("#synth-stats").innerHTML = [
      ["finite", st.finite + " / " + st.points],
      ["solver failures", st.failures],
      ["feasible", (st.feasible == null ? st.points : st.feasible) + " / " + st.points],
      ["constraint violations", st.constraints || 0],
      ["max residual", fmt(st.residual, 6)],
      ["output range", fmt(s.domain.z[0]) + " … " + fmt(s.domain.z[1])],
      ["iterations", st.iterations],
      ["method", s.analysis.method]
    ].map(function (x) { return '<div class="synth-stat">' + esc(x[0]) + '<b>' + esc(x[1]) + '</b></div>'; }).join("");
  }

  function renderChart(p) {
    var host = $("#synth-chart"); if (!host) return;
    var view = selectedView();
    host.innerHTML = "";
    if (!p || !p.views || !p.views.length) { host.innerHTML = '<div class="synth-empty">No drawable view.</div>'; return; }
    if (view === "contour2d") {
      var cv = document.createElement("canvas");
      host.appendChild(cv);
      U.Canvas2D.draw(cv, p.views[1] || p.views[0]);
      return;
    }
    var v = p.views[0];
    if (view === "line2d") v = p.views[2] || v;
    else if (view === "parallel") v = p.views[3] || v;
    else if (["heatmap2d","surface3d"].includes(view)) v = p.views[0];
    U.Charts.render(host, v);
  }

  function renderBlockMap(a) {
    var host = $("#sy-blockmap"); if (!host) return;
    if (!U.DM || !a) { host.innerHTML = ""; return; }
    var vars = (a.unknowns || []).slice();
    var unknown = Object.create(null); vars.forEach(function (v) { unknown[v] = 1; });
    var eqs = (a.equations || []).map(function (e) {
      var vv = (e.vars || []).slice();
      if (e.target && vv.indexOf(e.target) < 0) vv.push(e.target);
      return { id: e.id, vars: vv, signature: (e.lhs + "=" + e.rhs) };
    }).filter(function (e) { return e.vars.some(function (v) { return unknown[v]; }); });
    if (!vars.length || !eqs.length) { host.innerHTML = '<div class="synth-empty">Explicit system: no implicit block.</div>'; return; }
    var dm = U.DM.decompose(eqs, vars);
    host.innerHTML = dm.blocks.length ? dm.blocks.map(function (b) {
      return '<div class="synth-block ' + esc(b.kind) + '"><div><b>' + esc(b.id) + '</b> · <span class="tag">' + esc(b.kind) + '</span></div>' +
        '<div class="synth-small">' + b.equations.length + ' eq · ' + b.variables.length + ' var · rank ' + b.rank +
        (b.free.length ? ' · free: <code>' + esc(b.free.join(", ")) + '</code>' : '') + '</div></div>';
    }).join("") : '<div class="synth-empty">No structural blocks yet.</div>';
  }

  function run() {
    if (!state.bank) return;
    var a = U.SynthesisBank.analyze(state.bank);
    state.analysis = a;
    renderTables(a);
    renderBlockMap(a);
    fillAxes(a);
    renderParams(a);
    renderProjections(a);
    if (!a.ok) {
      $("#synth-quality").textContent = "bank error"; $("#synth-quality").className = "tag synth-quality fail";
      $("#synth-stats").innerHTML = '<div class="synth-empty">Fix the bank diagnostics before synthesizing.</div>';
      $("#synth-chart").innerHTML = "";
      $("#synth-open").disabled = true;
      return;
    }
    $("#synth-open").disabled = false;
    try {
      var p = U.Synthesis.preview(state.bank, optionsFromUI());
      state.preview = p;
      if (state.scene3d) { state.scene3d.setScene(p.scene); state.scene3d.resize(); }
      renderChart(p);
      renderStats(p);
    } catch (e) {
      $("#synth-stats").innerHTML = '<div class="synth-empty">' + esc(e.message) + '</div>';
      $("#synth-quality").textContent = "error"; $("#synth-quality").className = "tag synth-quality fail";
    }
  }
  function schedule() {
    clearTimeout(state.timer);
    state.timer = setTimeout(run, 120);
  }

  function importPending() {
    if (!U.ImportBankFromMathesis || !U.TransferLocal || !U.Handoff) return { ok: false, code: "H-10", message: "Handoff layer is not loaded" };
    var ch = U.TransferLocal.create({ storage: localStorage, key: "u3ve.handoff.bank", clock: U.BrowserClock });
    var app = U.ImportBankFromMathesis.create({
      transfer: ch,
      storage: U.LocalStoragePort.create(),
      clock: U.BrowserClock,
      telemetry: U.ConsoleTelemetry.create({ clock: U.BrowserClock }),
      onApplied: function (bank) { loadBank(bank); },
      onError: function (code, msg) {
        if (code === "H-01") {
          importResult("H-01 · No transfer is waiting in this browser. Use “Upload model file” (JSON / .json.gz) or drop the file above.", "error");
          toast("No transfer found — use Upload model file");
        } else {
          toast(msg || code);
        }
        if (U.HandoffPanel) U.HandoffPanel.log(code, { channel: "localStorage" });
      }
    });
    var res = app.run();
    if (res.ok) {
      toast("Bank imported from " + (res.envelope.origin.page || "handoff") + " · " + Object.keys(res.bank.symbols).length + " symbols");
      if (U.HandoffPanel) U.HandoffPanel.log("ACCEPTED", { envelopeId: res.envelope.envelopeId, channel: "localStorage" });
    }
    return res;
  }
  function migrateLegacy() {
    if (!U.Handoff) return false;
    var out = U.Handoff.legacy(localStorage);
    out.removed.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    out.errors.forEach(function (e) { if (U.HandoffPanel) U.HandoffPanel.log(e.code, { key: e.key, channel: "localStorage" }); });
    if (out.bank) { loadBank(out.bank); toast("Legacy Mathesis bank migrated"); return true; }
    return false;
  }
  function showWaiting() {
    state.bank = null;
    $("#synth-text").value = "";
    $("#synth-status").textContent = "Waiting for transfer…";
    $("#synth-diagnostics").innerHTML = '<div class="synth-diag info"><b>H-01</b> · Waiting for a bank from Mathesis. Open the source studio and press “Send bank to Synthesis”, or use “Upload model file”.</div>';
    setTimeout(function () {
      if (!state.bank) toast("H-01 · Transfer not found. Press Send bank in the source studio.");
    }, 5000);
  }

  function init() {
    if (U.I18N) U.I18N.init({ select: "#locale-select" });
    initSelectors();
    state.scene3d = new Scene3D($("#synth-scene"), { auto: true, yaw: -0.62, pitch: 0.95 });
    if (U.HandoffPanel) U.HandoffPanel.sweep();
    var fromMathesis = /(?:^|[?&])from=mathesis(?:&|$)/.test(location.search);
    var migrated = migrateLegacy();
    var hasPending = false;
    try { hasPending = !!localStorage.getItem("u3ve.handoff.bank"); } catch (e) {}
    var imported = migrated ? true : (hasPending ? importPending().ok : false);
    if (!imported && U.TransferUrl && location.hash) {
      var fromUrl = U.TransferUrl.readHash(location.hash, Math.floor(Date.now() / 1000));
      if (fromUrl.ok) {
        loadBank(fromUrl.payload);
        U.TransferUrl.clearHash(history, location);
        toast("Bank imported from URL");
        imported = true;
      }
    }
    if (!imported) {
      if (fromMathesis) showWaiting();
      else loadPreset("atlas-energy", state.node);
    }
    $("#synth-preset").addEventListener("change", function (e) { loadPreset(e.target.value, state.node); });
    $("#synth-node").addEventListener("change", function (e) { state.node = e.target.value; loadPreset("atlas-energy", state.node); });
    /* v32.5 SYNTH-TEX-01: the LaTeX (v14) channel — TeX -> IngestLatex -> bank.
       Each line is a formula; the reported status names coverage and rejects. */
    var texParse = $("#synth-tex-parse");
    if (texParse) texParse.addEventListener("click", function () {
      var box = $("#synth-tex"), statusEl = $("#synth-tex-status");
      var raw = box ? box.value : "";
      if (!raw.trim()) { if (statusEl) statusEl.textContent = "Paste a LaTeX formula first."; return; }
      if (!U.IngestLatex) { if (statusEl) statusEl.textContent = "The LaTeX ingest module is not loaded."; return; }
      var frags = [], dropped = [];
      String(raw).split(/\r?\n/).forEach(function (line) {
        if (!line.trim()) return;
        frags = frags.concat(U.IngestLatex.toBankFragments(line));
        U.IngestLatex.equations(line).forEach(function (e) {
          if (["display-only", "rejected"].indexOf(e.status) >= 0) dropped.push(line.trim().slice(0, 30));
        });
      });
      if (!frags.length) {
        if (statusEl) statusEl.textContent = "No computable LaTeX formula (" + dropped.length + " dropped).";
        return;
      }
      var bank = U.SynthesisBank.fromText("", { title: "LaTeX channel" });
      bank = U.SynthesisBank.normalize({
        schema: U.SynthesisBank.SCHEMA, title: bank.title,
        symbols: bank.symbols || {}, equations: (bank.equations || []).concat(frags.filter(function (f) { return f.kind !== "constraint"; })),
        constraints: (bank.constraints || []).concat(frags.filter(function (f) { return f.kind === "constraint"; })),
        datasets: bank.datasets || [], provenance: { channel: "latex", fragments: frags.length }
      });
      loadBank(bank);
      if (statusEl) statusEl.textContent = "LaTeX → bank · " + frags.length + " formula(s)" + (dropped.length ? " · " + dropped.length + " dropped" : "");
      toast("LaTeX channel: " + frags.length + " formula(s) into the bank");
    });
    $("#synth-parse").addEventListener("click", function () {
      try {
        var bank = parseTextarea($("#synth-text").value);
        loadBank(bank);
        var ing = bank.meta && bank.meta.ingest;
        toast("Bank parsed: " + bank.equations.length + " equations" + (ing ? " · LaTeX " + ing.coverage + "% of " + ing.tex_items + " formula(s)" : ""));
      } catch (e) { toast("Parse failed: " + e.message); }
    });
    var importBtn = $("#sy-import-btn");
    if (importBtn) importBtn.addEventListener("click", function () { importPending(); });
    bindLargeImport();
    var sendBack = $("#sy-send-back");
    if (sendBack) sendBack.addEventListener("click", function () {
      if (!state.bank || !U.Handoff || !U.TransferLocal) return;
      var sealed = U.Handoff.seal("bank", state.bank, { origin: { page: "synthesis", action: "send-bank-back" }, clock: U.BrowserClock });
      if (!sealed.ok) { toast(sealed.message || sealed.code); return; }
      var ch = U.TransferLocal.create({ storage: localStorage, key: "u3ve.handoff.bank", clock: U.BrowserClock });
      var off = ch.offer(sealed.envelope);
      if (!off.ok) { toast(off.message || off.code); return; }
      location.href = "mathesis.html?from=synthesis";
    });
    $("#synth-reset").addEventListener("click", function () { loadPreset(state.preset, state.node); });
    $("#synth-solve").addEventListener("click", run);
    $("#synth-x").addEventListener("change", function () { renderParams(state.analysis); schedule(); });
    $("#synth-y").addEventListener("change", function () { renderParams(state.analysis); schedule(); });
    $("#synth-z").addEventListener("change", schedule);
    $("#synth-view").addEventListener("change", function () { renderChart(state.preview); });
    $("#synth-resolution").addEventListener("change", schedule);
    $("#synth-export").addEventListener("click", function () {
      if (!state.bank) return;
      download((state.bank.id || "bank") + ".json", JSON.stringify(state.bank, null, 2), "application/json");
    });
    $("#synth-copy").addEventListener("click", function () {
      if (!state.bank) return;
      try {
        var model = U.Synthesis.toModel(state.bank, optionsFromUI());
        navigator.clipboard.writeText(JSON.stringify(model, null, 2)).then(function () { toast("ModelSpec copied"); }, function () { toast("Clipboard unavailable"); });
      } catch (e) { toast(e.message); }
    });
    $("#synth-open").addEventListener("click", function () {
      if (!state.bank) return;
      try {
        U.Synthesis.openInStand(state.bank, optionsFromUI());
      } catch (e) { toast("Could not open in stand: " + e.message); }
    });
    var solverBtn = $("#synth-solver");
    if (solverBtn) solverBtn.addEventListener("click", function () {
      if (!state.bank) return;
      if (!U.SolverHandoff) { toast("Solver handoff is not loaded"); return; }
      var text = U.SolverHandoff.fromBank(state.bank);
      var mode = U.SolverHandoff.modeFor ? U.SolverHandoff.modeFor(state.bank) : (state.bank.objective ? "optimize" : "solve");
      var res = U.SolverHandoff.offer(text, {
        mode: mode,
        engine: mode === "optimize" ? "highs" : "builtin",
        title: state.bank.title || state.bank.id || "Synthesis bank",
        modelId: state.bank.id,
        node: state.node || null,
        entities: U.SolverHandoff.entitiesOf ? U.SolverHandoff.entitiesOf(state.bank) : [],
        source: "synthesis"
      });
      if (!res.ok) { toast(res.message || "Could not open Solver"); return; }
      location.href = "solver.html?from=synthesis";
    });
    /* v32.2 · the handoff tab. The old buttons keep working; the new ones delegate
       to them, so there is one implementation of each transfer, not two. */
    var ALIAS = {
      "sy-go-mathesis": "sy-send-back",
      "sy-go-solver": "synth-solver",
      "sy-go-stand": "synth-open",
      "sy-go-export": "synth-export",
      "sy-go-copy": "synth-copy",
      "sy-go-import": "sy-import-btn"
    };
    Object.keys(ALIAS).forEach(function (id) {
      var button = $("#" + id);
      if (!button) return;
      button.addEventListener("click", function () {
        var source = $("#" + ALIAS[id]);
        if (source) source.click();
        refreshTransfer();
      });
    });

    function transferText(id, text) {
      var node = $("#" + id);
      if (node) node.textContent = text;
    }

    function refreshTransfer() {
      var box = $("#synth-envelope");
      var targets = ["sy-target-mathesis", "sy-target-solver", "sy-target-stand"];
      if (!state.bank) {
        targets.forEach(function (id) { transferText(id, "bank not parsed yet"); });
        if (box) box.textContent = "Parse a bank on the Bank tab first; the envelope is built here.";
        return;
      }
      var lines = [];
      if (U.Handoff && U.BrowserClock) {
        var sealed = U.Handoff.seal("bank", state.bank, {
          origin: { page: "synthesis", action: "send-bank-back" }, clock: U.BrowserClock
        });
        if (sealed.ok) {
          var env = sealed.envelope;
          lines.push("schema: " + env.schema,
                     "kind: " + env.kind,
                     "origin: " + env.origin.page + " → " + env.origin.action,
                     "checksum: " + env.checksum,
                     "expiresAt: " + new Date(env.expiresAt * 1000).toISOString(),
                     "envelopeId: " + env.envelopeId,
                     "payload: " + (state.bank.equations || []).length + " equations, " +
                       (state.bank.symbols || []).length + " characters");
          transferText("sy-target-mathesis", "ready · " + String(env.checksum).slice(0, 20) + "…");
        } else {
          transferText("sy-target-mathesis", sealed.code || "not ready");
        }
      }
      if (U.SolverHandoff && U.SolverHandoff.fromBank) {
        try {
          var text = U.SolverHandoff.fromBank(state.bank);
          transferText("sy-target-solver", "ready · " + text.length + " model characters");
        } catch (e) { transferText("sy-target-solver", "not ready: " + e.message); }
      }
      if (U.Synthesis && U.Synthesis.toModel) {
        try {
          var model = U.Synthesis.toModel(state.bank, optionsFromUI());
          transferText("sy-target-stand", "ready · " + ((model.equations || []).length) + " equations");
        } catch (e) { transferText("sy-target-stand", "not ready: " + e.message); }
      }
      if (U.Handoff && U.TransferLocal && U.BrowserClock) {
        try {
          var incoming = U.TransferLocal.create({ storage: localStorage, key: "u3ve.handoff.bank", clock: U.BrowserClock })
            .read(Math.floor(Date.now() / 1000));
          if (incoming && incoming.ok) {
            lines.push("", "incoming: " + incoming.envelope.kind + " from " + incoming.envelope.origin.page +
              ", checksum " + incoming.envelope.checksum);
          }
        } catch (e) {}
      }
      if (box) box.textContent = lines.length ? lines.join("\n") : "The envelope was not built: no bank.";
    }
    U.SynthUI.refreshTransfer = refreshTransfer;
    if (U.Tabs) {
      U.Tabs.init({
        bar: $("#synth-tabs"),
        panels: Array.prototype.slice.call(document.querySelectorAll("[data-tab-panel]")),
        key: "u3ve.synth.tab",
        storage: localStorage,
        onChange: function (id) { if (id === "handoff") refreshTransfer(); }
      });
    }
    refreshTransfer();
    window.addEventListener("resize", function () { if (state.scene3d) state.scene3d.resize(); });
    setTimeout(function () { if (state.scene3d) state.scene3d.resize(); }, 60);
  }
  U.SynthUI = {
    state: state, loadBank: loadBank, loadPreset: loadPreset, run: run,
    /* The large-file path is also usable by a host page or an integration test. */
    importFile: importLargeFile, cancelImport: cancelLargeImport,
    /* Used by the Atlas pages: hand a payload + node id to the studio. */
    fromAtlas: function (payload, nodeId, opts) {
      if (!U.AtlasSynth) throw new Error("AtlasSynth is not loaded");
      var bank = nodeId ? U.AtlasSynth.bankForNode(payload, nodeId, opts || {}) : U.AtlasSynth.fromPayload(payload, opts || {});
      loadBank(bank);
      return bank;
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(window);

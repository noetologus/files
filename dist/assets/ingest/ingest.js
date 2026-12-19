/* U3VE intelligent model ingestion.
   Public API:
     U3VE.Ingest.analyze(text, opts) -> { ok, format, candidates, diagnostics, confidence }
     U3VE.Ingest.fromText(text, opts)
     U3VE.Ingest.fromFile(file, opts) -> Promise
     U3VE.Ingest.registerAdapter(adapter)
   The core is deterministic. OCR/LLM/PDF adapters can be registered by a host
   without changing the parser or the visualizer. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var VERSION = "7.0";
  var adapters = [];

  var FORMATS = [
    { id: "plain", label: "Plain text / Markdown", extensions: ["txt", "md", "text"], note: "equations, parameter tables, ranges" },
    { id: "latex", label: "LaTeX", extensions: ["tex", "latex"], note: "\\frac, \\sqrt, cases, align" },
    { id: "mathml", label: "MathML", extensions: ["mathml", "mml", "xml"], note: "presentation and content MathML" },
    { id: "asciimath", label: "AsciiMath", extensions: ["asciimath"], note: "sqrt, frac, plain notation" },
    { id: "json", label: "ModelSpec / JSON data", extensions: ["json"], note: "ModelSpec, models[], graph, matrix, rows" },
    { id: "csv", label: "CSV / TSV", extensions: ["csv", "tsv"], note: "time series, parameter tables" },
    { id: "python", label: "Python / SymPy", extensions: ["py"], note: "def/return, Eq(...), math/numpy names" },
    { id: "matlab", label: "MATLAB / Octave", extensions: ["m"], note: "function, .*, .^, %" },
    { id: "mathematica", label: "Wolfram Language", extensions: ["nb", "wl"], note: "Sin[x], Pi, D[...] fragments" },
    { id: "modelica", label: "Modelica", extensions: ["mo"], note: "parameter/Real/equation/der()" },
    { id: "sbml", label: "SBML", extensions: ["sbml", "xml"], note: "species, parameters, rules, reactions" },
    { id: "cellml", label: "CellML", extensions: ["cellml", "xml"], note: "variables and equation math" },
    { id: "ipynb", label: "Jupyter notebook", extensions: ["ipynb"], note: "markdown + code cells" },
    { id: "docx", label: "Word DOCX", extensions: ["docx"], note: "paragraph text and OMML runs" }
  ];

  function asDiagnostics(list) {
    return (list || []).map(function (d) {
      if (typeof d === "string") return { severity: "warn", code: "adapter.warning", message: d };
      return d;
    });
  }

  function normalizeCandidate(c, diags) {
    var model = Object.assign({}, c);
    if (!model.id) model.id = "ingest-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e4).toString(36);
    if (!model.title) model.title = model.id;
    try {
      if (U.Catalog && U.Catalog.normalize) model = U.Catalog.normalize(model);
    } catch (e) {
      diags.push({ severity: "error", code: "model.normalize", message: "Model normalization failed: " + e.message });
    }
    model.ingest = model.ingest || {};
    model.ingest.version = VERSION;
    if (model.ingest.confidence != null && model.ingest.confidence < 0.8) model.ingest.needsReview = true;
    model.ingest.diagnostics = (model.ingest.diagnostics || []).concat(diags.filter(function (d) { return d.severity === "error"; }));
    model.ingest.assumptions = diags.filter(function (d) {
      return d.code === "param.inferred" || d.code === "domain.inferred";
    }).map(function (d) { return d.message; });
    if (U.Analysis) {
      try {
        var a = U.Analysis.analyze(model);
        model.ingest.analysis = {
          family: a.family, familyLabel: a.familyLabel, parameters: a.parameters.length,
          independents: a.independents.length, warnings: a.warnings || [],
          assumptions: a.assumptions || [], confidence: a.confidence
        };
        if (!model.ingest.confidence) model.ingest.confidence = a.confidence;
      } catch (e) {
        model.ingest.analysis = { error: e.message };
        model.ingest.needsReview = true;
        diags.push({ severity: "error", code: "model.analyze", message: "Analysis failed: " + e.message });
      }
    }
    return model;
  }

  function analyzeText(text, opts) {
    opts = opts || {};
    var diags = [];
    var source = String(text == null ? "" : text).replace(/^\uFEFF/, "");
    if (!source.trim()) {
      diags.push({ severity: "error", code: "input.empty", message: "The input is empty." });
      return { ok: false, version: VERSION, format: "empty", candidates: [], diagnostics: diags, assumptions: [], needsReview: false, confidence: 0, text: source };
    }
    var format = opts.format || U.IngestParse.detectFormat(source, opts.name, opts.mime);
    if (format === "pdf") {
      diags.push({ severity: "error", code: "format.pdf", message: "PDF needs an OCR/text-extraction adapter. Paste the equations or register an adapter with U3VE.Ingest.registerAdapter()." });
      return { ok: false, version: VERSION, format: format, candidates: [], diagnostics: diags, assumptions: [], needsReview: false, confidence: 0, text: source };
    }
    var doc;
    try {
      doc = U.IngestParse.parseDocument(source, { format: format, name: opts.name, mime: opts.mime, title: opts.title });
    } catch (e) {
      diags.push({ severity: "error", code: "parse.fail", message: "Parser failed: " + e.message });
      return { ok: false, version: VERSION, format: format, candidates: [], diagnostics: diags, assumptions: [], needsReview: false, confidence: 0, text: source };
    }
    doc.text = source;
    doc.sourceName = opts.name || "";
    doc.meta = doc.meta || {};
    if (opts.title) doc.meta.title = opts.title;
    diags = diags.concat(asDiagnostics(doc.warnings));
    var inferred;
    try {
      inferred = U.IngestInfer.infer(doc, opts);
    } catch (e) {
      diags.push({ severity: "error", code: "infer.fail", message: "Inference failed: " + e.message });
      return { ok: false, version: VERSION, format: format, candidates: [], diagnostics: diags, assumptions: [], needsReview: false, confidence: 0, text: source };
    }
    diags = diags.concat(asDiagnostics(inferred.diagnostics));
    var candidates = (inferred.candidates || []).map(function (c) { return normalizeCandidate(c, diags); });
    var confidence = candidates.length ? Math.max.apply(null, candidates.map(function (c) {
      return (c.ingest && c.ingest.confidence) || 0;
    })) : 0;
    var assumptions = [];
    candidates.forEach(function (c) {
      ((c.ingest && c.ingest.assumptions) || []).forEach(function (a) { if (assumptions.indexOf(a) < 0) assumptions.push(a); });
    });
    return {
      ok: candidates.length > 0, version: VERSION, format: opts.sourceFormat || doc.format || format,
      detectedFormat: doc.format || format, candidates: candidates, diagnostics: diags,
      assumptions: assumptions,
      needsReview: candidates.some(function (c) { return c.ingest && c.ingest.needsReview; }),
      confidence: confidence, text: source, sourceName: opts.name || "",
      stats: {
        equations: (doc.equations || []).length,
        params: ((doc.declarations && doc.declarations.params) || []).length,
        domains: Object.keys((doc.declarations && doc.declarations.domains) || {}).length,
        candidates: candidates.length
      }
    };
  }

  function fromText(text, opts) { return analyzeText(text, opts); }

  function readArrayBuffer(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error("File read failed")); };
      reader.readAsArrayBuffer(file);
    });
  }
  function readText(file) {
    if (file.text) return file.text();
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(reader.error || new Error("File read failed")); };
      reader.readAsText(file);
    });
  }

  async function fromFile(file, opts) {
    opts = opts || {};
    if (!file) return { ok: false, format: "none", candidates: [], diagnostics: [{ severity: "error", code: "file.none", message: "No file was supplied." }], assumptions: [], needsReview: false, confidence: 0, text: "" };
    var name = file.name || "upload";
    var ext = name.toLowerCase().split(".").pop();
    var ctx = { name: name, mime: file.type || "", size: file.size || 0 };
    for (var i = 0; i < adapters.length; i++) {
      var a = adapters[i];
      try {
        if (a.detect && !a.detect(ctx)) continue;
        var custom = await a.parse(file, ctx);
        if (custom) return custom;
      } catch (e) {
        return { ok: false, format: a.id || "adapter", candidates: [], diagnostics: [{ severity: "error", code: "adapter.fail", message: (a.label || a.id) + ": " + e.message }], assumptions: [], needsReview: false, confidence: 0, text: "" };
      }
    }
    if (ext === "pdf" || ctx.mime === "application/pdf") {
      return analyzeText("%PDF", { name: name, format: "pdf" });
    }
    if (ext === "docx" || /wordprocessingml/.test(ctx.mime)) {
      try {
        var buf = await readArrayBuffer(file);
        var text = await U.IngestDocx.extract(buf);
        var result = analyzeText(text, { name: name, title: opts.title, format: "plain", sourceFormat: "docx" });
        result.format = "docx";
        result.detectedFormat = "docx";
        (result.candidates || []).forEach(function (c) { if (c.ingest) c.ingest.format = "docx"; });
        return result;
      } catch (e) {
        return { ok: false, format: "docx", candidates: [], diagnostics: [{ severity: "error", code: "docx.read", message: "DOCX read failed: " + e.message }], assumptions: [], needsReview: false, confidence: 0, text: "" };
      }
    }
    var text;
    try { text = await readText(file); }
    catch (e) { return { ok: false, format: ext, candidates: [], diagnostics: [{ severity: "error", code: "file.read", message: "File read failed: " + e.message }], assumptions: [], needsReview: false, confidence: 0, text: "" }; }
    return analyzeText(text, { name: name, title: opts.title, mime: ctx.mime, format: opts.format });
  }

  function registerAdapter(adapter) {
    if (!adapter || !adapter.id || typeof adapter.parse !== "function") throw new Error("Adapter needs id and parse(file, context).");
    adapters.push(adapter);
    return U.Ingest;
  }
  function listAdapters() { return adapters.map(function (a) { return { id: a.id, label: a.label || a.id, extensions: a.extensions || [] }; }); }

  function toModel(candidate) {
    if (!candidate) return null;
    var m = Object.assign({}, candidate);
    if (!m.id) m.id = "ingest-" + Date.now().toString(36);
    if (U.Catalog && U.Catalog.normalize) m = U.Catalog.normalize(m);
    return m;
  }

  U.Ingest = {
    version: VERSION, formats: FORMATS, analyze: analyzeText, fromText: fromText, fromFile: fromFile,
    registerAdapter: registerAdapter, listAdapters: listAdapters, toModel: toModel
  };
})(typeof window !== "undefined" ? window : globalThis);

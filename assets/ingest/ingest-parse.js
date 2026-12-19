/* Document detection and extraction.
   Every adapter returns the same document shape:
   { format, equations[], declarations{params,domains,initial,units}, data, meta, warnings }. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var S = U.IngestSyntax;

  function diag(list, severity, code, message, line) {
    list.push({ severity: severity, code: code, message: message, line: line || null });
  }

  function detectFormat(text, name, mime) {
    var s = String(text || "").trim();
    var ext = String(name || "").toLowerCase().split(".").pop();
    if (ext === "ipynb") return "ipynb";
    if (ext === "json") return "json";
    if (ext === "csv") return "csv";
    if (ext === "tsv") return "tsv";
    if (ext === "mathml" || ext === "mml") return "mathml";
    if (ext === "sbml") return "sbml";
    if (ext === "cellml") return "cellml";
    if (ext === "mo") return "modelica";
    if (ext === "py") return "python";
    if (ext === "m") return "matlab";
    if (ext === "tex" || ext === "latex") return "latex";
    if (ext === "nb" || ext === "wl" || ext === "wls") return "mathematica";
    if (ext === "docx") return "docx";
    if (ext === "pdf" || /^%PDF/.test(s)) return "pdf";
    if (/^[\[{]/.test(s)) {
      try { JSON.parse(s); return "json"; } catch (e) {}
    }
    if (/<(?:\w+:)?sbml\b/i.test(s)) return "sbml";
    if (/<(?:\w+:)?model\b/i.test(s) && /cellml/i.test(s)) return "cellml";
    if (/<(?:\w+:)?model\b/i.test(s) && /sbml/i.test(s)) return "sbml";
    if (/<(?:\w+:)?(?:math|semantics)\b/i.test(s)) return "mathml";
    if (/^\s*model\s+\w+/m.test(s) && /\bequation\b/.test(s)) return "modelica";
    if (/\\begin\{(?:equation|align|cases)\}|\\frac|\\sqrt|\\partial|\$[^$]+\$/i.test(s)) return "latex";
    if (/^\s*def\s+\w+\s*\(|^\s*import\s+\w+|^\s*from\s+\w+\s+import/m.test(s)) return "python";
    if (/^\s*function\s+.*=.*\(|^\s*%\s*|\.\*|\.\/|\.\^/m.test(s)) return "matlab";
    var probe = s.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 6);
    if (probe.some(function (l) { return /^\s*[A-Za-z_]\w*\s*=/.test(l); })) return "plain";
    if (probe.length >= 2) {
      for (var di = 0; di < [",", ";", "\t"].length; di++) {
        var d = [",", ";", "\t"][di], counts = probe.map(function (l) { return l.split(d).length; });
        if (counts[0] > 1 && counts.every(function (n) { return n === counts[0]; })) return d === "\t" ? "tsv" : "csv";
      }
    }
    if (/^\s*#|^\s*\|.*\|/m.test(s)) return "plain";
    if (mime === "text/csv") return "csv";
    return "plain";
  }

  function decodeText(bytes) {
    if (typeof bytes === "string") return bytes;
    try { return new TextDecoder("utf-8", { fatal: false }).decode(bytes); }
    catch (e) { return String(bytes || ""); }
  }

  function parseQuotedLine(line, delimiter) {
    var cells = [], cur = "", quote = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') {
        if (quote && line[i + 1] === '"') { cur += '"'; i++; }
        else quote = !quote;
      } else if (c === delimiter && !quote) { cells.push(cur.trim()); cur = ""; }
      else cur += c;
    }
    cells.push(cur.trim());
    return cells;
  }

  function sniffDelimiter(text) {
    var lines = String(text || "").split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 8);
    var best = ",", score = -1;
    [",", ";", "\t", "|"].forEach(function (d) {
      var counts = lines.map(function (l) { return l.split(d).length; });
      var min = Math.min.apply(null, counts), max = Math.max.apply(null, counts);
      var s = min > 1 ? min : 0;
      if (s > score && max - min <= 1) { score = s; best = d; }
    });
    return best;
  }

  function numberCell(cell, decimalComma) {
    if (cell == null) return NaN;
    var s = String(cell).trim().replace(/\s/g, "").replace(/[−–—]/g, "-");
    if (decimalComma) s = s.replace(/\./g, "").replace(",", ".");
    if (!s) return NaN;
    return parseFloat(s);
  }

  function looksLikeParameterTable(head) {
    var h = head.map(function (x) { return String(x).toLowerCase(); });
    var nameCol = h.indexOf("name") >= 0 || h.indexOf("parameter") >= 0 || h.indexOf("symbol") >= 0;
    return nameCol && (h.indexOf("value") >= 0 || h.indexOf("default") >= 0 || h.indexOf("start") >= 0) &&
      (h.indexOf("min") >= 0 || h.indexOf("max") >= 0 || h.indexOf("unit") >= 0 || h.indexOf("label") >= 0);
  }

  function parseCSV(text, opts) {
    opts = opts || {};
    var lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (lines.length < 2) return { format: "csv", warnings: ["CSV needs a header and at least one row."] };
    var delimiter = opts.delimiter || sniffDelimiter(text);
    var decimalComma = delimiter !== "," && /,\d/.test(text);
    var rows = lines.map(function (l) { return parseQuotedLine(l, delimiter); });
    var head = rows[0].map(function (h) { return h.replace(/^["']|["']$/g, "").trim(); });
    if (looksLikeParameterTable(head)) {
      var params = [];
      var idx = {};
      head.forEach(function (h, i) { idx[h.toLowerCase()] = i; });
      rows.slice(1).forEach(function (r) {
        var name = r[idx.name != null ? idx.name : (idx.parameter != null ? idx.parameter : idx.symbol)]; if (!name) return;
        var p = {
          name: name, label: r[idx.label] || name,
          value: numberCell(r[idx.value] != null ? r[idx.value] : (r[idx.default] != null ? r[idx.default] : r[idx.start]), decimalComma),
          unit: r[idx.unit] || ""
        };
        var mn = numberCell(r[idx.min], decimalComma), mx = numberCell(r[idx.max], decimalComma), st = numberCell(r[idx.step], decimalComma);
        if (isFinite(mn)) p.min = mn;
        if (isFinite(mx)) p.max = mx;
        if (isFinite(st)) p.step = st;
        params.push(p);
      });
      return { format: "csv", declarations: { params: params, domains: {}, initial: {}, units: {} }, equations: [], meta: { title: opts.title || "Parameter table" } };
    }
    var firstNumeric = rows.slice(1).every(function (r) { return isFinite(numberCell(r[0], decimalComma)); });
    var x = [], series = head.slice(1).map(function (h, i) { return { label: h || ("y" + (i + 1)), data: [] }; });
    rows.slice(1).forEach(function (r, i) {
      var xv = firstNumeric ? numberCell(r[0], decimalComma) : i;
      if (!isFinite(xv)) return;
      x.push(xv);
      series.forEach(function (s, j) { s.data.push(numberCell(r[j + 1], decimalComma)); });
    });
    series = series.filter(function (s) { return s.data.some(function (v) { return isFinite(v); }); });
    return {
      format: "csv", equations: [], declarations: { params: [], domains: {}, initial: {}, units: {} },
      data: { x: x, series: series, xLabel: firstNumeric ? (head[0] || "x") : "index", yLabel: "value" },
      meta: { title: opts.title || "Imported table" },
      warnings: series.length ? [] : ["No numeric series found in the table."]
    };
  }

  function parseMatrixText(text) {
    var s = String(text || "").trim();
    var m = /(?:^|\n)\s*(?:A\s*=\s*)?(\[\[[\s\S]*?\]\])\s*;?\s*$/.exec(s);
    if (m) {
      try {
        var rows = JSON.parse(m[1]);
        if (Array.isArray(rows) && rows.length && Array.isArray(rows[0])) return rows;
      } catch (e) {}
    }
    var m2 = /(?:^|\n)\s*(?:A\s*=\s*)?\[([^\[\]]+)\]\s*;?\s*$/.exec(s);
    if (m2) {
      var rows2 = m2[1].split(";").map(function (r) {
        return r.trim().split(/[,\s]+/).map(Number);
      });
      if (rows2.length && rows2.every(function (r) { return r.length && r.every(isFinite); })) return rows2;
    }
    return null;
  }

  function recordsToData(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    if (Array.isArray(rows[0])) {
      var width = rows[0].length;
      if (width < 2 || !rows.every(function (r) { return Array.isArray(r) && r.length >= width; })) return null;
      var series = [];
      for (var c = 1; c < width; c++) {
        series.push({ label: "y" + c, data: rows.map(function (r) { return Number(r[c]); }) });
      }
      return { x: rows.map(function (r) { return Number(r[0]); }), series: series, xLabel: "x", yLabel: "value" };
    }
    if (typeof rows[0] !== "object") {
      return { x: rows.map(function (_, i) { return i; }), series: [{ label: "y", data: rows.map(Number) }], xLabel: "index", yLabel: "value" };
    }
    var keys = Object.keys(rows[0]);
    var xKey = keys.filter(function (k) { return /^(t|time|x|index)$/i.test(k); })[0] || keys[0];
    var series2 = keys.filter(function (k) { return k !== xKey && rows.some(function (r) { return isFinite(Number(r[k])); }); })
      .map(function (k) { return { label: k, data: rows.map(function (r) { return Number(r[k]); }) }; });
    if (!series2.length) return null;
    return { x: rows.map(function (r) { return Number(r[xKey]); }), series: series2, xLabel: xKey, yLabel: "value" };
  }

  function parseJSON(text, opts) {
    var value;
    try { value = JSON.parse(String(text || "")); }
    catch (e) { return { format: "json", candidates: [], warnings: ["JSON parse: " + e.message] }; }
    var candidates = [];
    if (Array.isArray(value)) {
      if (value.length && value[0] && typeof value[0] === "object" && (value[0].family || value[0].exprs || value[0].formula)) candidates = value;
      else if (value.length === 2 && value.every(function (r) { return Array.isArray(r) && r.length === 2 && r.every(function (x) { return isFinite(Number(x)); }); })) {
        candidates = [{ id: "matrix", family: "matrix", matrix: value }];
      } else {
        var arrData = recordsToData(value);
        if (arrData) candidates = [{ id: "table", family: "data", data: arrData }];
      }
    } else if (value && typeof value === "object") {
      if (Array.isArray(value.models)) candidates = value.models;
      else if (value.model) candidates = [value.model];
      else if (value.family || value.exprs || value.formula || value.sim) candidates = [value];
      else if (value.data && Array.isArray(value.data.nodes) && Array.isArray(value.data.edges)) candidates = [{ id: "graph", family: "graph", data: value.data }];
      else if (value.data && Array.isArray(value.data.rows)) {
        var nestedData = recordsToData(value.data.rows);
        if (nestedData && Array.isArray(value.data.columns)) {
          nestedData.xLabel = value.data.columns[0] || nestedData.xLabel;
          nestedData.series.forEach(function (s, i) { s.label = value.data.columns[i + 1] || s.label; });
        }
        if (nestedData) candidates = [{ id: "table", family: "data", data: nestedData }];
      } else if (value.data && value.data.series) candidates = [{ id: "table", family: "data", data: value.data }];
      else if (value.data && !Array.isArray(value.data)) candidates = [value];
      else if (Array.isArray(value.nodes) && Array.isArray(value.edges)) candidates = [{ id: "graph", family: "graph", data: { nodes: value.nodes, edges: value.edges } }];
      else if (Array.isArray(value.matrix) || Array.isArray(value.A)) candidates = [{ id: "matrix", family: "matrix", matrix: value.matrix || value.A }];
      else if (Array.isArray(value.rows)) {
        var rowData = recordsToData(value.rows);
        if (rowData) candidates = [{ id: "table", family: "data", data: rowData }];
      } else if (Array.isArray(value.data)) {
        var valData = recordsToData(value.data);
        if (valData) candidates = [{ id: "table", family: "data", data: valData }];
      }
    }
    return { format: "json", candidates: candidates, meta: { title: opts.title || "Imported JSON" } };
  }

  function cleanEquationLine(line) {
    var raw = String(line || "").trim();
    var eq = S.splitEquationSides(raw);
    if (!eq) return null;
    return { lhs: eq.lhs, rhs: eq.rhs, raw: raw };
  }

  function extractMeta(lines) {
    var meta = {};
    lines.forEach(function (line) {
      var h = /^\s*#{1,4}\s+(.+)$/.exec(line);
      if (h && !meta.title) meta.title = h[1].trim();
      var t = /^\s*(?:title|model|name)\s*[:=]\s*(.+)$/i.exec(line);
      if (t && !meta.title) meta.title = t[1].replace(/^["']|["']$/g, "").trim();
      var d = /^\s*(?:description|about|summary)\s*[:=]\s*(.+)$/i.exec(line);
      if (d && !meta.description) meta.description = d[1].trim();
    });
    return meta;
  }

  function extractParams(lines) {
    var params = [], domains = {}, initial = {}, units = {};
    var seen = {};
    function add(p) {
      if (!p || !p.name || seen[p.name]) return;
      seen[p.name] = 1; params.push(p);
    }
    lines.forEach(function (line, lineNo) {
      var s = line.trim();
      if (!s || /^[#|]/.test(s)) return;
      s = s.replace(/^(\s*[A-Za-z_]\w*\s*[:=]\s*-?\d+),(\d+)(\s*(?:#.*)?)$/, "$1.$2$3");
      if (/^\|/.test(s) && /\|/.test(s.slice(1))) return;
      // name | value | min | max | unit | label
      var md = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|(?:\s*([^|]*?)\s*\|)?(?:\s*([^|]*?)\s*\|)?/.exec(s);
      if (md && !/^:?-+:?$/.test(md[1].trim())) {
        var val = parseFloat(md[2]);
        if (md[1].trim() && isFinite(val)) {
          add({ name: md[1].trim(), value: val, min: parseFloat(md[3]), max: parseFloat(md[4]), unit: (md[5] || "").trim(), label: (md[6] || md[1]).trim() });
        }
      }
      var range = /^\s*([A-Za-z_]\w*)\s*(?:∈|in|\\in)\s*\[\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*,\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*\]/.exec(s);
      if (!range) range = /^\s*([A-Za-z_]\w*)\s*(?:∈|in|\\in)\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*\.\.\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s);
      if (range) {
        var nm = range[1];
        if (/^(x|y|z|t|u|v|n)$/.test(nm)) domains[nm] = [parseFloat(range[2]), parseFloat(range[3])];
        else add({ name: nm, min: parseFloat(range[2]), max: parseFloat(range[3]), value: (parseFloat(range[2]) + parseFloat(range[3])) / 2 });
      }
      var assign = /^\s*([A-Za-z_]\w*)\s*(?:=|:)\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(?:\[([^\]]+)\])?\s*(?:#\s*(.+))?$/.exec(s);
      if (assign) {
        var name = assign[1];
        if (!/^(x|y|z|t|u|v)$/.test(name) && !/^d[A-Za-z]/.test(name)) {
          add({ name: name, value: parseFloat(assign[2]), unit: assign[3] || "", label: (assign[4] || name).trim() });
        }
      }
      var colon = /^\s*([A-Za-z_]\w*)\s*=\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*:\s*(?:(?:(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*:\s*)?(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?))\s*;?$/.exec(s);
      if (colon) {
        var cname = colon[1], cstart = parseFloat(colon[2]), cstep = colon[3] != null ? parseFloat(colon[3]) : 1;
        var cend = parseFloat(colon[4]);
        if (/^(x|y|z|t|u|v|n)$/.test(cname)) domains[cname] = [cstart, cend];
        else add({ name: cname, min: cstart, max: cend, step: cstep, value: cstart });
      }
      var init = /^\s*([A-Za-z_]\w*)\s*\(\s*0\s*\)\s*=\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s);
      if (init) initial[init[1]] = parseFloat(init[2]);
      var unit = /^\s*([A-Za-z_]\w*)\s*(?:\[([^\]]+)\]|\(([^)]+)\))\s*$/.exec(s);
      if (unit) units[unit[1]] = (unit[2] || unit[3] || "").trim();
      var dom = /^\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*<=\s*([A-Za-z_]\w*)\s*<=\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s);
      if (dom) {
        if (/^(x|y|z|t|u|v|n)$/.test(dom[2])) domains[dom[2]] = [parseFloat(dom[1]), parseFloat(dom[3])];
        else add({ name: dom[2], min: parseFloat(dom[1]), max: parseFloat(dom[3]), value: (parseFloat(dom[1]) + parseFloat(dom[3])) / 2 });
      }
      var dom2 = /^\s*([A-Za-z_]\w*)\s*(?:=|:)\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*\.\.\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s);
      if (dom2) {
        if (/^(x|y|z|t|u|v|n)$/.test(dom2[1])) domains[dom2[1]] = [parseFloat(dom2[2]), parseFloat(dom2[3])];
        else add({ name: dom2[1], min: parseFloat(dom2[2]), max: parseFloat(dom2[3]), value: (parseFloat(dom2[2]) + parseFloat(dom2[3])) / 2 });
      }
      var from = /^\s*([A-Za-z_]\w*)\s+from\s+(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s+to\s+(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)/i.exec(s);
      if (from) {
        if (/^(x|y|z|t|u|v|n)$/.test(from[1])) domains[from[1]] = [parseFloat(from[2]), parseFloat(from[3])];
        else add({ name: from[1], min: parseFloat(from[2]), max: parseFloat(from[3]), value: (parseFloat(from[2]) + parseFloat(from[3])) / 2 });
      }
    });
    return { params: params, domains: domains, initial: initial, units: units };
  }

  function parseTextDocument(text, opts) {
    opts = opts || {};
    var src = S.normalizeUnicode(String(text || ""));
    var format = opts.format || "plain";
    var mx = parseMatrixText(src);
    if (mx) return {
      format: format, equations: [], candidates: [{ id: "matrix", family: "matrix", matrix: mx, title: opts.title || "Imported matrix" }],
      meta: { title: opts.title || "Imported matrix" }, warnings: []
    };
    var lines = src.split(/\r?\n/);
    var meta = extractMeta(lines);
    if (!meta.title) {
      var titleLine = lines.filter(function (l) { return /^[A-Za-z][A-Za-z0-9 ,.'()\/-]{4,}$/.test(l.trim()) && !/[=+*^<>]/.test(l); })[0];
      if (titleLine) meta.title = titleLine.trim();
    }
    var statements = S.splitStatements(src);
    var decl = extractParams(lines.concat(statements));
    var equations = [], warnings = [];
    // \begin{cases} rows are statements too, but splitStatements removes the wrapper.
    S.splitCases(src).forEach(function (c) { if (statements.indexOf(c) < 0) statements.unshift(c); });
    statements.forEach(function (line) {
      line = line.replace(/^(\s*[A-Za-z_]\w*\s*[:=]\s*-?\d+),(\d+)(\s*(?:#.*)?)$/, "$1.$2$3");
      if (/^\s*(?:#|\/\/|%)/.test(line)) return;
      if (/^\s*\\(?:documentclass|usepackage|begin|end|title|author|date|maketitle|label|ref)\b/.test(line)) return;
      if (/^\s*\|/.test(line)) return;
      if (/^\s*(?:title|description|about|summary|model|name)\s*[:=]/i.test(line)) return;
      if (/^\s*[A-Za-z_]\w*\s*(?:=|:)\s*-?[\d.]+(?:[eE][+-]?\d+)?\s*(?:\[[^\]]+\])?\s*(?:#.*)?$/.test(line)) return;
      if (/^\s*[A-Za-z_]\w*\s*=\s*-?[\d.]+\s*:\s*(?:(?:-?[\d.]+\s*:\s*)?-?[\d.]+)\s*;?$/.test(line)) return;
      if (/^\s*[A-Za-z_]\w*\s*\(\s*0\s*\)\s*=/.test(line)) return;
      if (/(?:∈|\bin\b|<=|\.\.)/.test(line) && !/[+*^]/.test(line)) return;
      if (/^\s*[A-Za-z_]\w*\s+from\s+/i.test(line)) return;
      var optEq = /^\s*(?:min|max|minimize|maximize|optimize)\s+([A-Za-z_]\w*)\s*=\s*([\s\S]+)$/i.exec(line);
      if (optEq) { equations.push({ lhs: optEq[1], rhs: optEq[2], raw: line, optimization: true }); return; }
      var eq = cleanEquationLine(line);
      if (!eq) {
        if (!/[=+\-*/^()<>]/.test(line) && !/\b(?:sin|cos|tan|exp|log|ln|sqrt|abs|min|max)\b/i.test(line)) return;
        if (/^\s*(?:min|max|minimize|maximize|optimize)\b/i.test(line)) {
          eq = { lhs: "f", rhs: line.replace(/^\s*(?:min|max|minimize|maximize|optimize)\b\s*/i, ""), raw: line, optimization: true };
        } else if (/[A-Za-z]/.test(line) && !/^\s*(?:def|import|from|function|end)\b/.test(line)) {
          eq = { lhs: "z", rhs: line, raw: line, implicitOutput: true };
        }
      }
      if (!eq) return;
      // A numeric assignment is a declaration, not an equation.
      if (/^[A-Za-z_]\w*$/.test(eq.lhs) && /^-?[\d.]+(?:[eE][+-]?\d+)?$/.test(eq.rhs.trim()) &&
          !/^(x|y|z|t|u|v|f|F|map)$/.test(eq.lhs)) return;
      equations.push(eq);
    });
    return {
      format: opts.format || "plain", equations: equations,
      declarations: decl, meta: meta, warnings: warnings,
      sourceLines: lines
    };
  }

  function parseModelica(text, opts) {
    var src = String(text || "").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
    var meta = { title: "Modelica model" };
    var mm = /\bmodel\s+([A-Za-z_]\w*)/.exec(src);
    if (mm) meta.title = mm[1];
    var decl = { params: [], domains: {}, initial: {}, units: {} };
    var re = /\b(?:parameter\s+)?(?:Real|Integer|Boolean)\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*(?:=\s*([^;]+))?\s*;/g, m;
    while ((m = re.exec(src))) {
      var name = m[1], mods = m[2] || "", val = m[3] != null ? parseFloat(m[3]) : NaN;
      var unit = /unit\s*=\s*"([^"]*)"/.exec(mods);
      var start = /start\s*=\s*([^,)]+)/.exec(mods);
      if (/^parameter\b/.test(m[0])) {
        var pv = isFinite(val) ? val : (start ? parseFloat(start[1]) : 0);
        decl.params.push({ name: name, value: isFinite(pv) ? pv : 0, unit: unit ? unit[1] : "", label: name });
      }
      else {
        var iv = start ? parseFloat(start[1]) : (isFinite(val) ? val : NaN);
        if (isFinite(iv)) decl.initial[name] = iv;
      }
    }
    var body = /\bequation\b([\s\S]*?)(?:\b(?:algorithm|annotation|end)\b|$)/.exec(src);
    var equations = [];
    if (body) {
      body[1].split(";").forEach(function (line) {
        line = line.trim();
        if (!line) return;
        line = line.replace(/\bder\s*\(\s*([A-Za-z_]\w*)\s*\)/g, "d$1/dt");
        var eq = cleanEquationLine(line);
        if (eq) equations.push(eq);
      });
    }
    return { format: "modelica", equations: equations, declarations: decl, meta: meta, warnings: [] };
  }

  function parseIPYNB(text, opts) {
    var nb;
    try { nb = JSON.parse(String(text || "")); }
    catch (e) { return { format: "ipynb", equations: [], warnings: ["Notebook JSON parse: " + e.message] }; }
    var chunks = [];
    (nb.cells || []).forEach(function (cell) {
      var src = Array.isArray(cell.source) ? cell.source.join("") : String(cell.source || "");
      if (cell.cell_type === "code" || cell.cell_type === "markdown") chunks.push(src);
    });
    var doc = parseTextDocument(S.pythonToText(chunks.join("\n")), { format: "ipynb" });
    doc.meta = doc.meta || {};
    doc.meta.title = doc.meta.title || "Notebook model";
    return doc;
  }

  function parseDocument(text, opts) {
    opts = opts || {};
    text = String(text == null ? "" : text).replace(/^\uFEFF/, "");
    var format = opts.format || detectFormat(text, opts.name, opts.mime);
    if (format === "json") return parseJSON(text, opts);
    if (format === "csv" || format === "tsv") {
      if (format === "tsv") opts.delimiter = "\t";
      return parseCSV(text, opts);
    }
    if (format === "ipynb") return parseIPYNB(text, opts);
    if (format === "modelica") return parseModelica(text, opts);
    if (format === "plain" || format === "latex") {
      var mx = parseMatrixText(text);
      if (mx) return { format: format, equations: [], candidates: [{ id: "matrix", family: "matrix", matrix: mx, title: opts.title || "Imported matrix" }], meta: { title: opts.title || "Imported matrix" }, warnings: [] };
    }
    if (format === "mathml") return U.IngestXML.parseMathML(text);
    if (format === "sbml") return U.IngestXML.parseSBML(text);
    if (format === "cellml") return U.IngestXML.parseCellML(text);
    if (format === "python") return parseTextDocument(S.pythonToText(text), { format: "python" });
    if (format === "matlab") return parseTextDocument(S.matlabToText(text), { format: "matlab" });
    if (format === "mathematica") return parseTextDocument(S.mathematicaToText(text), { format: "mathematica" });
    if (format === "pdf") return { format: "pdf", equations: [], warnings: ["PDF is a binary layout format. Use the OCR adapter or paste extracted text."] };
    if (format === "docx") return { format: "docx", equations: [], warnings: ["DOCX must be read as a binary file by U3VE.Ingest.fromFile()."] };
    return parseTextDocument(text, { format: format });
  }

  U.IngestParse = {
    detectFormat: detectFormat, decodeText: decodeText, parseDocument: parseDocument,
    parseTextDocument: parseTextDocument, parseCSV: parseCSV, parseJSON: parseJSON,
    parseModelica: parseModelica, parseIPYNB: parseIPYNB, parseMatrixText: parseMatrixText,
    extractParams: extractParams, extractMeta: extractMeta, sniffDelimiter: sniffDelimiter
  };
})(typeof window !== "undefined" ? window : globalThis);

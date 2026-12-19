/* Text-level syntax normalisation for the model ingestion pipeline.
   This module knows notation, not models: it turns LaTeX, AsciiMath,
   Mathematica, MATLAB and Python fragments into the small expression language
   understood by assets/expr.js. It never evaluates anything. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var GREEK = {
    "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "epsilon",
    "ζ": "zeta", "η": "eta", "θ": "theta", "ι": "iota", "κ": "kappa",
    "λ": "lambda", "μ": "mu", "ν": "nu", "ξ": "xi", "ο": "omicron",
    "π": "pi", "ρ": "rho", "σ": "sigma", "τ": "tau", "υ": "upsilon",
    "φ": "phi", "χ": "chi", "ψ": "psi", "ω": "omega",
    "Γ": "Gamma", "Δ": "Delta", "Θ": "Theta", "Λ": "Lambda", "Ξ": "Xi",
    "Π": "Pi", "Σ": "Sigma", "Φ": "Phi", "Ψ": "Psi", "Ω": "Omega"
  };
  var SUP = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "+" };
  var SUB = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9" };
  var FUNCS = ["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh",
    "exp", "ln", "log", "log10", "log2", "sqrt", "cbrt", "abs", "floor", "ceil", "round",
    "sign", "min", "max", "pow", "mod", "clamp", "lerp", "smoothstep", "step", "fract",
    "hypot", "if", "select"];

  function isFunctionName(name) {
    return FUNCS.indexOf(String(name).toLowerCase()) >= 0;
  }

  function normalizeUnicode(src) {
    var s = String(src == null ? "" : src);
    s = s.replace(/\r\n?/g, "\n");
    s = s.replace(/[\u00a0\u2007\u202f]/g, " ");
    s = s.replace(/[−–—]/g, "-").replace(/[×·⋅∙]/g, "*").replace(/[÷∕]/g, "/");
    s = s.replace(/[≤]/g, "<=").replace(/[≥]/g, ">=").replace(/[≠]/g, "!=").replace(/[≈≃≅]/g, "=");
    s = s.replace(/[∞]/g, "1e9").replace(/[√]/g, "sqrt").replace(/[∛]/g, "cbrt");
    s = s.replace(/[“”„]/g, '"').replace(/[‘’]/g, "'");
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, function (m) {
      return "^" + m.split("").map(function (c) { return SUP[c] || ""; }).join("");
    });
    s = s.replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, function (m) {
      return "_" + m.split("").map(function (c) { return SUB[c] || ""; }).join("");
    });
    Object.keys(GREEK).forEach(function (g) { s = s.split(g).join(GREEK[g]); });
    return s;
  }

  function stripMathDelimiters(src) {
    var s = String(src || "").trim();
    s = s.replace(/^\$\$?/, "").replace(/\$\$?$/, "");
    s = s.replace(/^\\\[/, "").replace(/\\\]$/, "");
    s = s.replace(/^\\\(/, "").replace(/\\\)$/, "");
    s = s.replace(/^`+/, "").replace(/`+$/, "");
    return s.trim();
  }

  function readGroup(s, i) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (s[i] !== "{") return { value: s[i] || "", end: Math.min(s.length, i + 1) };
    var depth = 0, start = i + 1;
    for (; i < s.length; i++) {
      if (s[i] === "\\") { i++; continue; }
      if (s[i] === "{") depth++;
      else if (s[i] === "}") {
        depth--;
        if (depth === 0) return { value: s.slice(start, i), end: i + 1 };
      }
    }
    return { value: s.slice(start), end: s.length };
  }

  function readOptional(s, i) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (s[i] !== "[") return { value: null, end: i };
    var depth = 0, start = i + 1;
    for (; i < s.length; i++) {
      if (s[i] === "[") depth++;
      else if (s[i] === "]") {
        depth--;
        if (depth === 0) return { value: s.slice(start, i), end: i + 1 };
      }
    }
    return { value: s.slice(start), end: s.length };
  }

  var GREEK_CMD = {
    alpha: "alpha", beta: "beta", gamma: "gamma", delta: "delta", epsilon: "epsilon",
    zeta: "zeta", eta: "eta", theta: "theta", iota: "iota", kappa: "kappa",
    lambda: "lambda", mu: "mu", nu: "nu", xi: "xi", omicron: "omicron",
    pi: "pi", rho: "rho", sigma: "sigma", tau: "tau", upsilon: "upsilon",
    phi: "phi", chi: "chi", psi: "psi", omega: "omega",
    Gamma: "Gamma", Delta: "Delta", Theta: "Theta", Lambda: "Lambda", Xi: "Xi",
    Pi: "Pi", Sigma: "Sigma", Phi: "Phi", Psi: "Psi", Omega: "Omega"
  };
  var LATEX_FUNCS = {
    sin: "sin", cos: "cos", tan: "tan", cot: "cot", sec: "sec", csc: "csc",
    arcsin: "asin", arccos: "acos", arctan: "atan", sinh: "sinh", cosh: "cosh", tanh: "tanh",
    exp: "exp", ln: "ln", log: "log", lg: "log10", sqrt: "sqrt", abs: "abs",
    min: "min", max: "max"
  };

  function latexToText(src) {
    var s = String(src || "");
    function wordBoundary(out) { return out && /[A-Za-z0-9_]$/.test(out) ? " " : ""; }
    s = s.replace(/\\begin\{(?:aligned|align\*?|gathered|split)\}/g, "")
      .replace(/\\end\{(?:aligned|align\*?|gathered|split)\}/g, "")
      .replace(/\\begin\{(?:array|matrix|pmatrix|bmatrix)\}(?:\{[^}]*\})?/g, "")
      .replace(/\\end\{(?:array|matrix|pmatrix|bmatrix)\}/g, "")
      .replace(/\\\\/g, ";").replace(/&/g, "");
    var out = "", i = 0;
    while (i < s.length) {
      var c = s[i];
      if (c !== "\\") { out += c; i++; continue; }
      var m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
      if (!m) { i++; continue; }
      var name = m[1], next = i + m[0].length;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        var a = readGroup(s, next), b = readGroup(s, a.end);
        var an = latexToText(a.value).replace(/\s+/g, ""), bn = latexToText(b.value).replace(/\s+/g, "");
        if (/^d[A-Za-z_]\w*$/.test(an) && /^d[A-Za-z_]\w*$/.test(bn)) out += wordBoundary(out) + an + "/" + bn;
        else out += wordBoundary(out) + "((" + latexToText(a.value) + ")/(" + latexToText(b.value) + "))";
        i = b.end; continue;
      }
      if (name === "sqrt") {
        var opt = readOptional(s, next), g = readGroup(s, opt.end);
        var body = latexToText(g.value);
        out += wordBoundary(out) + (opt.value ? "(" + body + ")^(1/(" + latexToText(opt.value) + "))" : "sqrt(" + body + ")");
        i = g.end; continue;
      }
      if (["text", "textrm", "mathrm", "mathbf", "mathit", "mathsf", "mathtt", "operatorname", "mbox"].indexOf(name) >= 0) {
        var tg = readGroup(s, next);
        out += latexToText(tg.value);
        i = tg.end; continue;
      }
      if (["left", "right", "big", "Big", "bigg", "Bigg"].indexOf(name) >= 0) { i = next; continue; }
      if (name === "cdot" || name === "times" || name === "ast") { out += "*"; i = next; continue; }
      if (name === "div") { out += "/"; i = next; continue; }
      if (name === "le" || name === "leq") { out += "<="; i = next; continue; }
      if (name === "ge" || name === "geq") { out += ">="; i = next; continue; }
      if (name === "neq" || name === "ne") { out += "!="; i = next; continue; }
      if (name === "approx" || name === "simeq") { out += "="; i = next; continue; }
      if (GREEK_CMD[name]) { out += wordBoundary(out) + GREEK_CMD[name]; i = next; continue; }
      if (name === "infty") { out += "1e9"; i = next; continue; }
      if (name === "partial") { out += "d"; i = next; continue; }
      if (name === "dot") {
        var dg = readGroup(s, next); out += wordBoundary(out) + "d" + latexToText(dg.value).replace(/\s+/g, "") + "/dt"; i = dg.end; continue;
      }
      if (name === "hat" || name === "bar" || name === "vec" || name === "overline" || name === "underline") {
        var dg2 = readGroup(s, next); out += latexToText(dg2.value); i = dg2.end; continue;
      }
      if (name === "begin" || name === "end") {
        var eg = readGroup(s, next); i = eg.end; continue;
      }
      if (LATEX_FUNCS[name]) { out += wordBoundary(out) + LATEX_FUNCS[name]; i = next; continue; }
      if (/^[,;:! ]$/.test(name)) { out += " "; i = next; continue; }
      var ug = readGroup(s, next);
      if (ug.value) { out += latexToText(ug.value); i = ug.end; }
      else i = next;
    }
    return out.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
  }

  function splitCases(src) {
    var s = String(src || "");
    var re = /\\begin\{cases\}([\s\S]*?)\\end\{cases\}/g, out = [], m;
    while ((m = re.exec(s))) {
      m[1].split(/\\\\/).forEach(function (row) {
        var line = row.replace(/&/g, "").replace(/\\text\{[^}]*\}/g, "").trim();
        if (line) out.push(line);
      });
    }
    return out;
  }

  function asciiToText(src) {
    var s = String(src || "");
    s = s.replace(/\broot\s*\(([^)]*)\)\s*\(([^)]*)\)/g, "($2)^(1/($1))");
    s = s.replace(/\bfrac\s*\(([^)]*)\)\s*\(([^)]*)\)/g, "(($1)/($2))");
    s = s.replace(/\boo\b/g, "1e9").replace(/->/g, "=");
    var fn = "((?:sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|sqrt|exp|ln|log|abs|floor|ceil|min|max))";
    s = s.replace(new RegExp("\\b" + fn + "\\s*\\^\\s*(\\d+)\\s*([A-Za-z]\\w*|\\d+(?:\\.\\d+)?)", "g"), "($1($3))^$2");
    s = s.replace(new RegExp("\\b" + fn + "\\s+([A-Za-z]\\w*|\\d+(?:\\.\\d+)?)", "g"), "$1($2)");
    return s;
  }

  function pythonToText(src) {
    var s = String(src || "");
    var def = /def\s+[A-Za-z_]\w*\s*\([^)]*\)\s*:\s*([\s\S]*?)(?=\n\S|\n*$)/.exec(s);
    if (def) {
      var ret = /return\s+([^\n]+)/.exec(def[1]);
      if (ret) s = ret[1] + "\n" + s.slice(def.index + def[0].length);
    }
    s = s.replace(/\b(?:math|np|numpy|sympy)\./g, "");
    s = s.replace(/\*\*/g, "^").replace(/\/\//g, "/");
    s = s.replace(/\bTrue\b/g, "1").replace(/\bFalse\b/g, "0");
    s = s.replace(/\band\b/g, "&&").replace(/\bor\b/g, "||").replace(/\bnot\b/g, "!");
    s = s.replace(/\blambda\s+[^:]+:\s*/g, "");
    return s;
  }

  function matlabToText(src) {
    var s = String(src || "");
    s = s.replace(/%[^\n]*/g, " ");
    var fn = /function\s+(?:\[?[^\]=]*\]?\s*=\s*)?[A-Za-z_]\w*\s*\([^)]*\)\s*([\s\S]*?)\bend\b/.exec(s);
    if (fn) {
      var assign = /([A-Za-z_]\w*)\s*=\s*([^;]+);?/.exec(fn[1]);
      if (assign) s = assign[2] + "\n" + s.slice(fn.index + fn[0].length);
    }
    s = s.replace(/\.\*/g, "*").replace(/\.\//g, "/").replace(/\.\^/g, "^");
    s = s.replace(/~=/g, "!=");
    return s;
  }

  var MMA = {
    Sin: "sin", Cos: "cos", Tan: "tan", Cot: "cot", Sec: "sec", Csc: "csc",
    ArcSin: "asin", ArcCos: "acos", ArcTan: "atan", Sinh: "sinh", Cosh: "cosh", Tanh: "tanh",
    Exp: "exp", Log: "log", Sqrt: "sqrt", Abs: "abs", Min: "min", Max: "max",
    Power: "pow", Mod: "mod"
  };

  function mathematicaToText(src) {
    var s = String(src || "");
    s = s.replace(/\\\[([A-Za-z]+)\]/g, function (_, n) { return GREEK[n] || n; });
    var changed = true, guard = 0;
    while (changed && guard++ < 20) {
      changed = false;
      s = s.replace(/\b([A-Z][A-Za-z0-9]*)\s*\[([^\[\]]*)\]/g, function (m, name, args) {
        if (!MMA[name]) return m;
        changed = true;
        return MMA[name] + "(" + args + ")";
      });
    }
    s = s.replace(/\bPi\b/g, "pi").replace(/\bE\b/g, "e");
    s = s.replace(/\{\s*/g, "(").replace(/\s*\}/g, ")");
    s = s.replace(/==/g, "=").replace(/:=/g, "=");
    s = s.replace(/\b([A-Za-z]\w*)_\b/g, "$1");
    return s;
  }

  function tokenizeExpression(src) {
    var s = String(src || ""), toks = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      var num = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
      if (num) { toks.push({ t: "num", v: num[0] }); i += num[0].length; continue; }
      var id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
      if (id) { toks.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
      if (["<=", ">=", "==", "!=", "&&", "||"].indexOf(s.slice(i, i + 2)) >= 0) {
        toks.push({ t: "op", v: s.slice(i, i + 2) }); i += 2; continue;
      }
      toks.push({ t: "op", v: c }); i++;
    }
    return toks;
  }

  function valueLike(t) {
    return t && (t.t === "num" || t.t === "id" || (t.t === "op" && (t.v === ")" || t.v === "]")));
  }
  function startsValue(t) {
    return t && (t.t === "num" || t.t === "id" || (t.t === "op" && t.v === "("));
  }

  function insertImplicitMultiplication(src) {
    var toks = tokenizeExpression(src), out = [];
    for (var i = 0; i < toks.length; i++) {
      var cur = toks[i], prev = toks[i - 1];
      if (prev && valueLike(prev) && startsValue(cur)) {
        var functionCall = prev.t === "id" && isFunctionName(prev.v) && cur.t === "op" && cur.v === "(";
        if (!functionCall) out.push({ t: "op", v: "*" });
      }
      out.push(cur);
    }
    return out.map(function (t) { return t.v; }).join(" ");
  }

  function collapse(src) {
    return String(src || "")
      .replace(/\s+/g, " ")
      .replace(/\(\s+/g, "(").replace(/\s+\)/g, ")")
      .replace(/\s*,\s*/g, ", ")
      .replace(/\s*\^\s*/g, "^")
      .replace(/\s*([+\-*/=<>])\s*/g, " $1 ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanExpression(src, opts) {
    opts = opts || {};
    var s = stripMathDelimiters(String(src == null ? "" : src));
    s = normalizeUnicode(s);
    s = s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "");
    s = s.replace(/^\s*(?:eq(?:uation)?|formula|expression)\s*[:.]?\s*/i, "");
    s = latexToText(s);
    s = asciiToText(s);
    s = pythonToText(s);
    s = matlabToText(s);
    s = mathematicaToText(s);
    s = s.replace(/[;]$/, "").trim();
    s = insertImplicitMultiplication(s);
    s = collapse(s);
    return s;
  }

  function splitEquationSides(src) {
    var s = String(src || "");
    var m = /^\s*([^=<>!]+?)\s*(?:=|:=)\s*([\s\S]+)$/.exec(s);
    if (!m) return null;
    return { lhs: m[1].trim(), rhs: m[2].trim() };
  }

  function splitStatements(src) {
    var s = String(src || "").replace(/\r\n?/g, "\n");
    s = s.replace(/\\begin\{cases\}/g, "\n").replace(/\\end\{cases\}/g, "\n");
    s = s.replace(/\\begin\{(?:aligned|align\*?|gathered|split)\}/g, "\n")
      .replace(/\\end\{(?:aligned|align\*?|gathered|split)\}/g, "\n");
    s = s.replace(/\\\\/g, "\n");
    s = s.replace(/,\s*\\(?:quad|qquad|;|,)\s*/g, "\n");
    s = s.replace(/\\(?:quad|qquad)\b/g, "\n").replace(/\\;/g, "\n");
    s = s.replace(/,\s*(?=[A-Za-z_]\w*\s*(?:(?:=|:)\s*|(?:in\s+|∈\s*)))/g, "\n");
    var raw = s.split(/\n|;/).map(function (x) { return x.trim(); }).filter(Boolean);
    var out = [];
    raw.forEach(function (line) {
      line = line.replace(/&&/g, "\u0001").replace(/&/g, " ").replace(/\u0001/g, "&&");
      line = line.replace(/^\s*(?:[-*•]|\d+[.)]|\([0-9]+\))\s+/, "");
      line = line.replace(/^\s*(?:eq(?:uation)?|formula)\s*[:.]?\s*/i, "");
      line = line.replace(/\s+#.*$/, "").replace(/\s+\/\/.*$/, "");
      if (!line || /^[A-Za-z]+\s*:?\s*$/.test(line)) return;
      if (/^(?:begin|end)\b/i.test(line)) return;
      if (/^[|+\-: ]+$/.test(line)) return;
      out.push(line);
    });
    return out;
  }

  function slug(src, fallback) {
    var s = String(src || "").toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, "-").replace(/^-+|-+$/g, "");
    return s || fallback || "imported";
  }

  U.IngestSyntax = {
    FUNCS: FUNCS,
    isFunctionName: isFunctionName,
    normalizeUnicode: normalizeUnicode,
    stripMathDelimiters: stripMathDelimiters,
    latexToText: latexToText,
    splitCases: splitCases,
    asciiToText: asciiToText,
    pythonToText: pythonToText,
    matlabToText: matlabToText,
    mathematicaToText: mathematicaToText,
    insertImplicitMultiplication: insertImplicitMultiplication,
    cleanExpression: cleanExpression,
    splitEquationSides: splitEquationSides,
    splitStatements: splitStatements,
    slug: slug
  };
})(typeof window !== "undefined" ? window : globalThis);

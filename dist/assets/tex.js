/* U3VE formula presentation layer (SPEC-017 R4).
   Two deterministic jobs, one module:

     · fromAscii(src)  — turn a bank/equation expression (the stand's own ASCII
       syntax, parsed by U3VE.Expr) into canonical TeX. This is a printer over
       the same AST the evaluator uses, so `2*a^2` cannot render one thing and
       compute another.
     · render(tex)     — turn TeX into HTML with the vendored KaTeX engine, and
       degrade to escaped source when the engine is absent (INV-TEX).

   The module never invents math: a string it cannot parse is returned as
   escaped text, never as a guessed formula. It is display-only — no engine,
   bank or solver data passes through it in either direction. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var MAX_SRC = 400;          // one long pasted line must not blow up layout
  var MAX_OUT = 4000;         // TeX output guard

  /* ---------------- escaping ---------------- */

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------------- ASCII -> TeX ----------------
     Names are mapped by an explicit table, not by heuristics over letters: an
     energy model writes `dT`, `CO2`, `p0`, `eta`; a random identifier must keep
     its own spelling. Unknown names render as \mathrm{...}, which is honest. */

  var GREEK = {
    alpha: "\\alpha", beta: "\\beta", gamma: "\\gamma", delta: "\\delta",
    epsilon: "\\varepsilon", zeta: "\\zeta", eta: "\\eta", theta: "\\theta",
    iota: "\\iota", kappa: "\\kappa", lambda: "\\lambda", mu: "\\mu",
    nu: "\\nu", xi: "\\xi", rho: "\\rho", sigma: "\\sigma", tau: "\\tau",
    upsilon: "\\upsilon", phi: "\\phi", chi: "\\chi", psi: "\\psi", omega: "\\omega",
    Delta: "\\Delta", Sigma: "\\Sigma", Lambda: "\\Lambda", Theta: "\\Theta",
    Phi: "\\Phi", Psi: "\\Psi", Omega: "\\Omega", Gamma: "\\Gamma", Pi: "\\Pi",
    pi: "\\pi"
  };

  var FN = {
    min: "\\min", max: "\\max", exp: "\\exp", log: "\\log", ln: "\\ln",
    sin: "\\sin", cos: "\\cos", tan: "\\tan", abs: "\\left|", argmin: "\\arg\\min",
    sum: "\\sum", prod: "\\prod", sqrt: "\\sqrt", floor: "\\lfloor", ceil: "\\lceil"
  };

  var OPS = {
    "<=": "\\le", ">=": "\\ge", "<": "<", ">": ">", "==": "=", "!=": "\\ne", "=": "="
  };

  /* Chemical / unit-ish tokens that appear in the atlas and RTE payloads. */
  var LITERAL = {
    CO2: "\\mathrm{CO_2}", co2: "\\mathrm{CO_2}", SOC: "\\mathrm{SOC}",
    RES: "\\mathrm{RES}", EV: "\\mathrm{EV}", MPC: "\\mathrm{MPC}",
    WLS: "\\mathrm{WLS}", PTDF: "\\mathrm{PTDF}", CRPS: "\\mathrm{CRPS}",
    MAE: "\\mathrm{MAE}", RMSE: "\\mathrm{RMSE}", NRV: "\\mathrm{NRV}",
    COP: "\\mathrm{COP}", DSR: "\\mathrm{DSR}", STEP: "\\mathrm{STEP}"
  };

  var PREC = { logic: 1, cmp: 1, add: 2, mul: 3, un: 4, pow: 5, atom: 6, call: 6 };

  function precOf(node) {
    if (node.t === "bin") return (node.op === "+" || node.op === "-") ? 2 : 3;
    if (node.t === "un") return 4;
    if (node.t === "cmp" || node.t === "logic") return 1;
    if (node.t === "num" || node.t === "str" || node.t === "var") return 6;
    if (node.t === "call") return 6;
    return 6;
  }

  function number(v) {
    if (!isFinite(v)) return "\\infty";
    if (v === 0) return "0";
    var a = Math.abs(v);
    if (a !== 0 && (a < 1e-4 || a >= 1e6)) {
      var e = Math.floor(Math.log(a) / Math.LN10);
      var m = v / Math.pow(10, e);
      return trim(m) + " \\times 10^{" + e + "}";
    }
    return trim(v);
  }
  function trim(v) {
    var s = String(Math.round(v * 1e9) / 1e9);
    return s.indexOf("e") >= 0 ? String(v) : s;
  }

  /* A trailing digit group becomes a subscript (`p0` -> p_0); an internal
     capital marks a differentiated increment (`dT` -> dT with roman d);
     an underscore is an explicit subscript (`P_max` -> P_{max}). */
  function name(n) {
    var raw = String(n || "");
    if (LITERAL[raw]) return LITERAL[raw];
    if (GREEK[raw]) return GREEK[raw];
    var us = raw.indexOf("_");
    if (us > 0) {
      var head = raw.slice(0, us), tail = raw.slice(us + 1);
      return name(head) + "_{" + (/^[a-z]$/.test(tail) ? tail : "\\mathrm{" + tail.replace(/[\\{}]/g, "") + "}") + "}";
    }
    var m = /^([A-Za-z][A-Za-z]*?)(\d+)$/.exec(raw);
    if (m && !/^(dt|dv|dx|dy|dz|dp|dn)$/.test(raw)) return m[1] + "_{" + m[2] + "}";
    if (/^d[A-Z]/.test(raw)) return "\\mathrm{d}" + raw.slice(1);
    if (/^[a-z]$|^[A-Z]$/.test(raw)) return raw;
    if (/^[A-Za-z][A-Za-z0-9]*$/.test(raw) && raw.length > 1) {
      // multi-letter: keep as an upright identifier unless it is a known function
      if (FN[raw]) return FN[raw];
      return "\\mathrm{" + raw + "}";
    }
    return "\\mathrm{" + raw.replace(/[\\{}_]/g, "") + "}";
  }

  function wrap(s, node, min) {
    return precOf(node) < min ? "\\left(" + s + "\\right)" : s;
  }

  function print(node) {
    if (!node || typeof node !== "object") return "";
    switch (node.t) {
      case "num": return number(node.v);
      case "str": return "\\text{" + esc(String(node.v)).slice(0, 120) + "}";
      case "var": return name(node.name);
      case "un":
        if (node.op === "-") return "-" + print(node.a);
        if (node.op === "!") return "\\lnot " + print(node.a);
        return print(node.a);
      case "logic":
        return print(node.a) + " " + (node.op === "&&" ? "\\land" : "\\lor") + " " + print(node.b);
      case "cmp": {
        var rel = OPS[node.op] || node.op;
        return print(node.a) + " " + rel + " " + print(node.b);
      }
      case "bin": {
        if (node.op === "*") {
          var lhs = wrap(print(node.a), node.a, 3);
          var rhs = wrap(print(node.b), node.b, 3);
          // juxtapose identifiers, cdot when a number is involved
          var join = (/^\d|^\d?$/.test(lhs) || /^\d/.test(rhs)) ? " \\cdot " : " \\, ";
          return lhs + join + rhs;
        }
        if (node.op === "/") return "\\frac{" + print(node.a) + "}{" + print(node.b) + "}";
        if (node.op === "^") return wrap(print(node.a), node.a, 5) + "^{" + print(node.b) + "}";
        if (node.op === "%") return print(node.a) + " \\bmod " + print(node.b);
        if (node.op === "+" || node.op === "-") {
          return wrap(print(node.a), node.a, 2) + " " + node.op + " " + wrap(print(node.b), node.b, 2);
        }
        return print(node.a) + " " + node.op + " " + print(node.b);
      }
      case "call": {
        var args = (node.args || []).map(print);
        if (node.name === "sqrt" && args.length === 1) return "\\sqrt{" + args[0] + "}";
        if (node.name === "abs" && args.length === 1) return "\\left|" + args[0] + "\\right|";
        if (node.name === "floor" && args.length === 1) return "\\left\\lfloor " + args[0] + " \\right\\rfloor";
        if (node.name === "ceil" && args.length === 1) return "\\left\\lceil " + args[0] + " \\right\\rceil";
        var head = FN[node.name] || name(node.name);
        return head + "\\left(" + args.join(",\\, ") + "\\right)";
      }
      default: return "";
    }
  }

  function isTex(src) {
    return /\\[a-zA-Z]+|\$|\\begin\{|_\{|_\d/.test(String(src || ""));
  }

  function fromAscii(src) {
    var s = String(src == null ? "" : src).trim();
    if (!s) return "";
    if (s.length > MAX_SRC) s = s.slice(0, MAX_SRC);
    if (isTex(s)) return s;                       // already TeX — do not re-parse
    var Expr = U.Expr || global.Expr;
    if (!Expr || typeof Expr.parse !== "function") return "";
    try {
      var out = print(Expr.parse(s));
      return out && out.length <= MAX_OUT ? out : "";
    } catch (e) {
      return "";                                  // unparsable: caller shows text
    }
  }

  /* ---------------- TeX -> HTML ---------------- */

  function engine() {
    return (typeof global.katex !== "undefined" && global.katex && global.katex.renderToString)
      ? "katex" : "none";
  }

  function fallback(tex, cls) {
    var s = String(tex == null ? "" : tex);
    if (s.length > MAX_SRC) s = s.slice(0, MAX_SRC) + " …";
    return '<code class="tex-raw' + (cls ? " " + cls : "") + '" data-tex-raw="1">' + esc(s) + "</code>";
  }

  function render(tex, opts) {
    opts = opts || {};
    var src = String(tex == null ? "" : tex).trim();
    if (!src) return "";
    if (opts.raw) return fallback(src, opts.className);
    if (engine() !== "katex") return fallback(src, opts.className);
    try {
      return global.katex.renderToString(src, {
        displayMode: !!opts.display,
        throwOnError: false,
        strict: "ignore",
        trust: false,
        errorColor: "#c0504d",
        maxSize: 14,
        maxExpand: 200,
        output: "htmlAndMathml"
      });
    } catch (e) {
      return fallback(src, opts.className);
    }
  }

  /* One call site for the whole stand: given the pieces an equation row
     actually has (lhs, relation, rhs, optional original TeX), produce HTML.
     Each side is printed through the shared AST parser, because `=` is not part
     of that grammar — `Q = m*c*dT` must not fail to parse as one string.
     TeX wins when the fragment bank carried it; only then does anything reach
     KaTeX, and an unparsable side degrades to escaped text, never to nothing. */
  function relation(op) {
    var s = String(op == null ? "" : op).trim();
    return OPS[s] || esc(s);
  }

  /* TeX text-mode escaping. KaTeX already HTML-escapes the content of \text{…},
     so HTML-escaping here would double it (`&amp;` shown literally). The danger
     in text mode is TeX syntax: braces, math shift, accents, backslash.
     Order matters — the backslash is replaced first, so nothing it introduces
     is escaped a second time. */
  function texText(s) {
    // A sentinel stands in for backslash while specials are escaped, because the
    // macro that finally replaces it contains braces of its own.
    return String(s == null ? "" : s)
      .replace(/\\/g, "\u0000")
      .replace(/([_^$&%#{}])/g, "\\$1")
      .replace(/~/g, "\\textasciitilde{}")
      .replace(/\u0000/g, "\\textbackslash{}");
  }

  function sideOf(value) {
    var raw = String(value == null ? "" : value);
    var tex = fromAscii(raw);
    return tex || "\\text{" + texText(raw).slice(0, MAX_SRC * 2) + "}";
  }

  function formula(lhs, rel, rhs, opts) {
    opts = opts || {};
    var tex = opts.tex ? String(opts.tex).trim() : "";
    if (!tex) {
      var left = String(lhs == null ? "" : lhs);
      var right = String(rhs == null ? "" : rhs);
      var relationOp = rel == null || rel === "" ? "" : String(rel);
      if (!right && !relationOp) return render(fromAscii(left) || "", { display: opts.display, className: opts.className }) || fallback(left, opts.className);
      var printable = left.trim() !== "" && right.trim() !== "";
      if (!printable && !isTex(left + right)) {
        return fallback([left, relationOp, right].join(" ").replace(/\s+/g, " ").trim(), opts.className);
      }
      tex = sideOf(left) + " " + (relation(relationOp) || "=") + " " + sideOf(right);
    }
    return render(tex, opts);
  }

  /* Upgrade already-rendered markup: <span data-tex="..."> or <code data-tex>. */
  function mount(root, opts) {
    var n = 0;
    if (!root || !root.querySelectorAll) return 0;
    var list = root.querySelectorAll("[data-tex]");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute("data-tex-done") === "1") continue;
      var src = el.getAttribute("data-tex") || el.textContent;
      var html = render(src, Object.assign({ display: el.hasAttribute("data-tex-display") }, opts || {}));
      if (html) {
        el.innerHTML = html;
        el.setAttribute("data-tex-done", "1");
        n++;
      }
    }
    return n;
  }

  U.Tex = {
    version: "1.0.0",
    GREEK: GREEK,
    engine: engine,
    escape: esc,
    escapeTex: texText,
    isTex: isTex,
    texFromExpr: fromAscii,
    fromAscii: fromAscii,
    render: render,
    formula: formula,
    mount: mount,
    fallback: fallback
  };
})(typeof window !== "undefined" ? window : this);

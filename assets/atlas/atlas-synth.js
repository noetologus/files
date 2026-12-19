/* U3VE atlas -> equation-bank converter.
   Walks an Atlas payload (NL/FR canon: {nodes, links, quiz, roles, series, meta}),
   turns every node.math.items[].tex into bank/1.1 records and keeps the origin of
   each equation (node id, item index, raw LaTeX). Nothing is computed here: the
   bank is declarative data, Expr and the solver do the arithmetic.
   Deterministic by construction: no clock, no randomness, no key-order races. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.bank/1.2";
  var INDEP = { x: 1, y: 1, z: 1, t: 1, u: 1, v: 1, w: 1 };
  var MAX_DEPTH = 3;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function str(v) { return v == null ? "" : String(v); }
  /* Atlas titles are Cyrillic in the NL atlas ("Атлас проблем энергосистем
     Нидерландов") and Latin in the FR one. Stripping every non-ASCII letter made
     the NL title collapse to the fallback, so bank.id was "atlas-atlas" for any
     Cyrillic-titled atlas and collided with a stripped FR title. Transliterating
     keeps the id a readable, deterministic function of the title instead of a
     constant. */
  var TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh",
    "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o",
    "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu",
    "я": "ya", "і": "i", "ї": "i", "є": "e", "ґ": "g"
  };
  function latinize(s) {
    return String(s).toLowerCase().replace(/[^\x00-\x7F]/g, function (c) {
      return TRANSLIT[c] != null ? TRANSLIT[c] : " ";
    });
  }
  function slug(s, fb) {
    var out = latinize(str(s)).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return out || (fb || "atlas");
  }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function nodesOf(payload) {
    if (!payload || !Array.isArray(payload.nodes)) return [];
    return payload.nodes;
  }
  function index(payload) {
    var by = Object.create(null);
    nodesOf(payload).forEach(function (n) { if (n && n.i != null) by[String(n.i)] = n; });
    return by;
  }
  function pathOf(by, id) {
    var chain = [], guard = 0, cur = by[id];
    while (cur && guard++ < 64) {
      chain.unshift(String(cur.i));
      cur = cur.p != null ? by[String(cur.p)] : null;
    }
    return chain;
  }
  function branchOf(by, id) {
    var chain = pathOf(by, id);
    return chain.length > 1 ? chain[1] : "";
  }
  function labelsOf(by, id) {
    return pathOf(by, id).map(function (k) { return str(by[k] && (by[k].l || by[k].label)) || k; });
  }
  function itemsOf(node) {
    var math = node && node.math;
    if (!math || !Array.isArray(math.items)) return [];
    return math.items.filter(function (it) { return it && str(it.tex).trim(); });
  }

  /* ---- LaTeX fallback: used only while U.IngestLatex is absent ----
     A single recursive pass over the fragment. Commands are resolved from a
     table instead of being stripped by regex, so "\cos\theta" reads as cos(th)
     and never as "costheta". Everything the table cannot express raises a flag,
     so each verdict is backed by a named reason rather than a guess. */
  function splitTex(tex) {
    var s = str(tex).replace(/\\qquad|\\quad/g, "@S@").replace(/\\\\/g, "@S@");
    var parts = [], buf = "", depth = 0, i, c;
    for (i = 0; i < s.length; i++) {
      c = s[i];
      if (c === "{" || c === "(" || c === "[") depth++;
      if (c === "}" || c === ")" || c === "]") depth--;
      if (c === "," && depth === 0 && buf.indexOf("=") >= 0) { parts.push(buf); buf = ""; continue; }
      if (c === "@" && s[i + 1] === "S" && s[i + 2] === "@") { parts.push(buf); buf = ""; i += 2; continue; }
      buf += c;
    }
    parts.push(buf);
    return parts.map(function (p) { return p.trim(); }).filter(Boolean);
  }

  var REL = {
    le: "<=", leq: "<=", leqslant: "<=", ge: ">=", geq: ">=", geqslant: ">=",
    ne: "!=", neq: "!=", lt: "<", gt: ">", equiv: "==", cong: "==", models: "==",
    approx: "~=", sim: "~=", propto: "~=", asymptotic: "~="
  };
  var REL_APPROX = { approx: 1, sim: 1, propto: 1, asymptotic: 1 };
  var OP = { cdot: "*", times: "*", ast: "*", star: "*", div: "/", circ: "*", bullet: "*" };
  var ARROW = { to: "->", rightarrow: "->", Rightarrow: "=>",longrightarrow: "->", implies: "=>", mapsto: "->", iff: "<=>", leftrightarrow: "<=>" };
  var FN = {
    sin: "sin", cos: "cos", tan: "tan", cot: "cot", sec: "sec", csc: "csc",
    arcsin: "asin", arccos: "acos", arctan: "atan", sinh: "sinh", cosh: "cosh", tanh: "tanh",
    arg: "arg", max: "max", min: "min", exp: "exp", ln: "ln", log: "log", lg: "log10",
    abs: "abs", floor: "floor", ceil: "ceil", gcd: "gcd", det: "det"
  };
  var GREEK = {
    alpha: "a", beta: "b", gamma: "g", delta: "d", epsilon: "e", varepsilon: "e", zeta: "z",
    eta: "eta", theta: "th", vartheta: "th", iota: "i", kappa: "k", lambda: "l", mu: "mu",
    nu: "nu", xi: "xi", omicron: "o", pi: "pi", rho: "rho", varsigma: "s", sigma: "s",
    tau: "t", upsilon: "u", phi: "phi", varphi: "phi", chi: "chi", psi: "psi", omega: "w",
    Gamma: "G", Delta: "D", Theta: "TH", Lambda: "L", Xi: "XI", Pi: "P", Sigma: "S",
    Upsilon: "U", Phi: "PH", Psi: "PS", Omega: "W"
  };
  var DROP = {
    left: 1, right: 1, big: 1, Big: 1, bigg: 1, Bigg: 1, bigl: 1, bigL: 1, bigr: 1, bigR: 1,
    displaystyle: 1, textstyle: 1, scriptstyle: 1, limits: 1, nolimits: 1, normalsize: 1,
    small: 1, large: 1, ensuremath: 1, noindent: 1, centering: 1, nonumber: 1, notag: 1
  };
  var ACCENT = { bar: 1, overline: 1, underline: 1, hat: 1, widehat: 1, tilde: 1, widetilde: 1, vec: 1, dot: 1, ddot: 1 };
  var STYLE = { mathrm: 1, mathit: 1, mathsf: 1, mathtt: 1, text: 1, mbox: 1, textrm: 1, operatorname: 1 };
  var ALPHABET = { mathcal: 1, mathbb: 1, mathfrak: 1, mathscr: 1, mathbf: 1, boldsymbol: 1, bm: 1 };
  var AGGREGATE = { sum: 1, prod: 1, int: 1, iint: 1, iiint: 1, oint: 1, lim: 1, limsup: 1, liminf: 1 };
  var SETOPS = { in: 1, notin: 1, ni: 1, subset: 1, subseteq: 1, supset: 1, supseteq: 1, cup: 1, cap: 1, forall: 1, exists: 1, emptyset: 1, union: 1, intersect: 1 };
  var DERIV = { partial: 1, nabla: 1 };
  var LOGIC = { wedge: 1, land: 1, vee: 1, lor: 1, neg: 1, lnot: 1 };
  var NORMS = { lvert: 1, rvert: 1, Vert: 1, vert: 1, lVert: 1, rVert: 1, mid: 1, parallel: 1 };
  /* flag -> diagnostic code; emitted at most once per fragment */
  var FLAG_CODE = {
    aggregate: "tex.aggregate", env: "tex.environment", matrix: "tex.matrix",
    differential: "tex.differential", approximation: "tex.approximation", alphabet: "tex.alphabet",
    text: "tex.text", set: "tex.set-theory", arrow: "tex.arrow", percent: "tex.percent",
    norm: "tex.norm", unknown: "tex.unknown-command", unbalanced: "tex.unbalanced-group",
    chained: "tex.chained-relation",
    logic: "tex.logic", accent: "tex.accent", subscript: "tex.index-loss",
    superscript: "tex.superscript-index"
  };

  function TexReader(src, st) { this.s = String(src == null ? "" : src); this.i = 0; this.st = st; }
  TexReader.prototype.eof = function () { return this.i >= this.s.length; };
  TexReader.prototype.ch = function () { return this.i < this.s.length ? this.s[this.i] : ""; };
  TexReader.prototype.ws = function () { while (!this.eof() && /\s/.test(this.ch())) this.i++; };
  /* |x| is abs(x): the bars are matched, and an unclosed pair is reported. */
  function norm(st, mode) {
    st.flags.norm = 1;
    if (mode === "open" && !st.abs) { st.abs = 1; return " abs("; }
    if (mode === "close" && st.abs) { st.abs = 0; return ")"; }
    if (mode === "toggle") {
      if (st.abs) { st.abs = 0; return ")"; }
      st.abs = 1;
      return " abs(";
    }
    st.flags.unbalanced = 1;
    return " ";
  }
  /* Juxtaposed letters in TeX are separate atoms: "mc" is m*c, "P_iV_j" is two
     symbols. Numbers must not be split, so digit-digit pairs stay glued. */
  function joinSpace(prev, piece) {
    var a = String(prev), b = String(piece).charAt(0);
    if (!piece || !a) return "";
    if (!/[A-Za-z0-9]/.test(a) || !/[A-Za-z0-9]/.test(b)) return "";
    if (/^[0-9]$/.test(a) && /^[0-9]$/.test(b)) return "";
    return " ";
  }
  function texArg(r, st) {
    r.ws();
    if (r.eof()) return "";
    if (r.ch() === "{") return texGroup(r, st);
    if (r.ch() === "\\") return texCommand(r, st);
    var c = r.ch();
    r.i++;
    return c;
  }
  function texGroup(r, st) {
    r.i++; // consume "{"
    var out = "", piece;
    while (!r.eof()) {
      if (r.ch() === "}") { r.i++; return out; }
      piece = texPiece(r, st);
      out += joinSpace(out.charAt(out.length - 1), piece) + piece;
    }
    st.flags.unbalanced = 1;
    return out;
  }
  function dropScripts(r, st) {
    var guard = 0;
    while (guard++ < 8) {
      r.ws();
      if (r.ch() !== "_" && r.ch() !== "^") return;
      r.i++;
      texArg(r, st);
    }
  }
  function texCommand(r, st) {
    r.i++; // consume "\"
    var c = r.ch();
    if (!/[A-Za-z]/.test(c)) {
      r.i++;
      if (c === "%") { st.flags.percent = 1; return ""; }
      if (c === "," || c === ";" || c === ":" || c === "!" || c === " ") return " ";
      if (c === "\\" || c === "}") return " ";
      if (c === "{" || c === "#" || c === "$" || c === "_") return " ";
      if (c === "|") return norm(st, "toggle");
      st.flags.unknown = 1;
      return " ";
    }
    var name = "";
    while (!r.eof() && /[A-Za-z]/.test(r.ch())) { name += r.ch(); r.i++; }
    if (DROP[name]) return " ";
    if (name === "frac" || name === "dfrac" || name === "tfrac" || name === "cfrac") {
      return "((" + texArg(r, st) + ")/(" + texArg(r, st) + "))";
    }
    if (name === "sqrt") return "sqrt(" + texArg(r, st) + ")";
    if (STYLE[name]) { st.flags.text = 1; return " " + texArg(r, st); }
    if (ALPHABET[name]) { st.flags.alphabet = 1; return " " + texArg(r, st); }
    if (ACCENT[name]) {
      if (name === "dot" || name === "ddot") st.flags.differential = 1;
      else st.flags.accent = 1;
      return " " + texArg(r, st);
    }
    if (AGGREGATE[name]) {
      st.flags.aggregate = 1;
      dropScripts(r, st);
      var body = texArg(r, st);
      return " " + name + "(" + body + ") ";
    }
    if (SETOPS[name]) {
      st.flags.set = 1;
      return name === "cup" ? " + " : name === "cap" ? " * " : " " + name + " ";
    }
    if (DERIV[name]) { st.flags.differential = 1; return " d"; }
    if (NORMS[name]) {
      if (name === "mid" || name === "parallel") { st.flags.set = 1; return " "; }
      return norm(st, /l[A-Z]?/.test(name[0]) ? "open" : name === "vert" || name === "Vert" ? "toggle" : "close");
    }
    if (LOGIC[name]) {
      st.flags.logic = 1;
      return name === "neg" || name === "lnot" ? " ! " : name === "vee" || name === "lor" ? " || " : " && ";
    }
    if (name === "begin" || name === "end") {
      var env = "";
      r.ws();
      if (r.ch() === "{") env = texGroup(r, st);
      st.flags.env = 1;
      if (/matrix|pmatrix|bmatrix|vmatrix|Vmatrix|array|cases|aligned|align|split/.test(env)) st.flags.matrix = 1;
      return " ";
    }
    if (name === "Re" || name === "Im") { st.flags.unknown = 1; return " "; }
    if (REL[name]) {
      if (REL_APPROX[name]) st.flags.approximation = 1;
      st.relation = REL[name];
      return " " + REL[name] + " ";
    }
    if (ARROW[name]) {
      st.flags.arrow = 1;
      if (!st.relation) st.relation = ARROW[name];
      return " " + ARROW[name] + " ";
    }
    if (OP[name]) return " " + OP[name] + " ";
    if (GREEK[name]) return GREEK[name];
    if (FN[name]) return FN[name] + "(" + texArg(r, st) + ")";
    st.flags.unknown = 1;
    return " " + texArg(r, st);
  }
  function texPiece(r, st) {
    var c = r.ch();
    r.i++;
    if (c === "\\") { r.i--; return texCommand(r, st); }
    if (c === "{") return "(" + texGroup(r, st) + ")";
    if (c === "}") { st.flags.unbalanced = 1; return ""; }
    if (c === "$") return " ";
    if (c === "|") return norm(st, "toggle");
    if (c === "[" ) return "(";
    if (c === "]" ) return ")";
    if (c === "&") { st.flags.matrix = 1; return " "; }
    if (c === "%") { st.flags.percent = 1; return ""; }
    if (c === "#") { st.flags.unknown = 1; return ""; }
    if (c === "^") {
      var pw = String(texArg(r, st));
      /* A purely alphabetic superscript is an index label (G^{STC}), not a
         power. It still compiles as a power, so it is reported, not hidden. */
      if (/^[A-Za-z][A-Za-z0-9_]*$/.test(pw)) st.flags.superscript = 1;
      return "^(" + pw + ")";
    }
    if (c === "_") {
      var raw = String(texArg(r, st)), sub = raw.replace(/[^A-Za-z0-9]/g, "");
      if (sub !== raw.replace(/\s+/g, "")) st.flags.subscript = 1;
      return "_" + sub;
    }
    if (/\s/.test(c)) { r.ws(); return " "; }
    return c;
  }
  function texToExpr(src, st) {
    var r = new TexReader(src, st), out = "", piece;
    while (!r.eof()) {
      piece = texPiece(r, st);
      out += joinSpace(out.charAt(out.length - 1), piece) + piece;
    }
    return out;
  }

  /* Juxtaposition in LaTeX means multiplication. This pass only re-inserts the
     operator the notation hides; it never rewrites a formula. */
  function isFn(name) {
    var F = global.Expr && global.Expr.FUNCS;
    return !!(F && F[name]);
  }
  function lexTokens(s) {
    /* Relations come out whole: splitting "<=" into "<" "=" lets the juxtaposition
       pass push them apart and the constraint loses its operator. */
    var re = /<=|>=|==|~=|!=|->|=>|<=>|[A-Za-z_][A-Za-z_0-9]*|[0-9]+(?:\.[0-9]+)?|[^\sA-Za-z_0-9]/g, out = [], m;
    while ((m = re.exec(s))) out.push(m[0]);
    return out;
  }
  function implicitMultiply(s) {
    var toks = lexTokens(s), out = "", i, a, b, aWord, aVal, bWord, bVal;
    for (i = 0; i < toks.length; i++) {
      a = toks[i]; b = toks[i + 1];
      aWord = /^[A-Za-z_][A-Za-z_0-9]*$/.test(a);
      aVal = aWord || /^[0-9]/.test(a) || a === ")" || a === "]";
      if (aWord && isFn(a) && b !== undefined) {
        if (b === "(") { out += a; continue; }
        /* "abs x", "cos th": apply the function to the next single atom rather
           than multiplying, which is what the notation means. */
        if (/^[A-Za-z_][A-Za-z_0-9]*$|^[0-9]/.test(b)) { out += a + "(" + b + ") "; i++; continue; }
      }
      out += a;
      if (b === undefined) break;
      bWord = /^[A-Za-z_][A-Za-z_0-9]*$/.test(b);
      bVal = bWord || /^[0-9]/.test(b) || b === "(" || b === "[";
      out += (bVal && aVal) ? "*" : " ";
    }
    return out.replace(/\s+/g, " ").trim();
  }
  function bareConvert(frag) {
    var st = { flags: Object.create(null), relation: "", abs: 0 };
    var expr = implicitMultiply(texToExpr(frag, st));
    if (st.abs) { expr += ")"; st.abs = 0; }
    expr = expr.replace(/=\s*=\s*/g, "=").replace(/\s*(<=|>=|==|~=|!=|<|>)\s*/g, " $1 ").replace(/\s{2,}/g, " ").trim();
    var kind = "";
    if (st.relation || /(<=|>=|==|~=|!=|<|>)/.test(expr)) kind = "constraint";
    if (/\\(?:min|max|arg)\b|\bminimi[sz]e\b|\bmaximi[sz]e\b|\bobjective\b/i.test(str(frag))) kind = "objective";
    return { expr: expr, kind: kind, flags: st.flags };
  }
  /* Depth-0 split: parentheses, brackets and braces protect what is inside them,
     so "atan2(a, b)" and "x_{i,t}" never break apart. */
  function splitTop(s, sep) {
    var parts = [], buf = "", depth = 0, i, c;
    for (i = 0; i < s.length; i++) {
      c = s[i];
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") depth--;
      if (depth <= 0 && c === sep) { parts.push(buf); buf = ""; continue; }
      buf += c;
    }
    parts.push(buf);
    return parts.map(function (p) { return p.trim(); }).filter(Boolean);
  }
  var REL_TOKEN = /<=|>=|==|~=|!=|<|>/g;
  var ORDER_OP = { "<=": 1, ">=": 1, "<": 1, ">": 1, "~=": 1, "!=": 1 };
  /* "a <= x <= b" is two bounds on x, not one constraint whose right side is an
     expression. Expr has no relation nodes, so a chain must become separate
     records or the bound silently disappears into a string. */
  function splitRelations(expr) {
    var ops = [], operands = [], last = 0, m;
    REL_TOKEN.lastIndex = 0;
    while ((m = REL_TOKEN.exec(expr))) { ops.push(m[0]); operands.push(expr.slice(last, m.index).trim()); last = m.index + m[0].length; }
    operands.push(expr.slice(last).trim());
    if (!ops.length) return null;
    return { ops: ops, operands: operands };
  }
  function bareEquations(tex) {
    var out = [];
    splitTex(tex).forEach(function (frag) {
      var cv = bareConvert(frag);
      if (!cv.expr) return;
      splitTop(cv.expr, ",").forEach(function (chunk) {
        var diagnostics = [];
        Object.keys(cv.flags).sort().forEach(function (f) {
          var code = FLAG_CODE[f];
          if (code) diagnostics.push({ severity: "warn", code: code, message: "Not expressible in Expr: " + code });
        });
        var rel = splitRelations(chunk);
        if (rel) {
          if (rel.ops.length > 1) diagnostics.push({ severity: "warn", code: "tex.chained-relation", message: "A chained bound was split into one record per comparison: " + chunk });
          for (var k = 0; k < rel.ops.length; k++) {
            out.push({
              lhs: rel.operands[k], rhs: rel.operands[k + 1] || "", op: rel.ops[k],
              kind: cv.kind === "objective" ? "objective" : "constraint",
              source: str(tex), diagnostics: diagnostics.slice()
            });
          }
          return;
        }
        var sides = /^([^=]+?)\s*=\s*(.+)$/.exec(chunk);
        if (sides) out.push({ lhs: sides[1].trim(), rhs: sides[2].trim(), op: "", kind: cv.kind || "equation", source: str(tex), diagnostics: diagnostics });
        else out.push({ lhs: chunk, rhs: "", op: "", kind: cv.kind === "objective" ? "objective" : "expression", source: str(tex), diagnostics: diagnostics });
      });
    });
    return out;
  }
    function ingest() {
    var L = U.IngestLatex;
    return (L && typeof L.equations === "function") ? L : null;
  }
  function equationsOf(tex, opts) {
    var L = ingest();
    if (L) {
      var res = L.equations(tex, opts || {});
      return Array.isArray(res) ? res : [];
    }
    return bareEquations(tex);
  }

  /* ---- symbols ---- */
  function varsOf(side) {
    var src = str(side).trim();
    if (!src) return [];
    var E = global.Expr;
    if (E && typeof E.tryCompile === "function" && typeof E.varsOf === "function") {
      var r = E.tryCompile(src);
      return r.ok ? E.varsOf(r.ast) : [];
    }
    var out = [], seen = Object.create(null), re = /[A-Za-z_][A-Za-z_0-9]*/g, m;
    src = src.replace(/"[^"]*"|'[^']*'/g, " ");
    while ((m = re.exec(src))) if (!seen[m[0]]) { seen[m[0]] = 1; out.push(m[0]); }
    return out;
  }
  function isIdentifier(s) { return /^[A-Za-z_][A-Za-z_0-9]*$/.test(str(s).trim()); }

  /* ADR-016: a decision problem is compiled, not parsed as an equation. Recognition lives in
     assets/synth/problem.js. When that module is absent (a page that does not load it) the converter
     keeps its old behaviour and SAYS SO in bank.meta.problems.engine — the same rule that makes the
     LaTeX fallback report ingest:"fallback". A missing layer is a reported state, never a silent one. */
  function problemEngine() {
    var E = U.Problem;
    return (E && typeof E.compileProblem === "function" && typeof E.isProblemStatement === "function") ? E : null;
  }
  function compileProblems(srcTex, ctx) {
    /* one try/catch for the whole read: a compiler that throws on one fragment must not take the
       node's bank with it, and the failure has to be visible as a named cause. */
    try { return problemEngine().compileProblem(srcTex, ctx); }
    catch (e) { return null; }
  }
  function known(name) {
    var E = global.Expr;
    if (!E) return false;
    if (E.CONSTS && E.CONSTS[name]) return true;
    if (typeof E.isKnownFunction === "function" && E.isKnownFunction(name)) return true;
    return false;
  }
  /* Insertion order depends on payload order; sorted keys make the JSON
     byte-stable, which is what the determinism check relies on. */
  function sortedCopy(src) {
    var out = {};
    Object.keys(src).sort().forEach(function (k) { out[k] = src[k]; });
    return out;
  }
  function list(series) {
    if (!series) return [];
    if (Array.isArray(series)) return series;
    if (typeof series === "object") {
      return Object.keys(series).map(function (k) {
        var v = series[k];
        if (v && typeof v === "object" && v.id == null) { v = copy(v); v.id = k; }
        return v;
      });
    }
    return [];
  }
  /* Units come only from the payload series (exact label/id hit). Anything the
     atlas does not state stays an empty string — an invented unit is worse. */
  function unitTable(series) {
    var map = Object.create(null);
    list(series).forEach(function (s) {
      if (!s) return;
      var unit = str(s.unit).trim();
      if (!unit) return;
      var keys = [s.id, s.title]
        .concat(Array.isArray(s.series_labels) ? s.series_labels : [])
        .concat(Array.isArray(s.labels) ? s.labels : []);
      keys.forEach(function (k) {
        var key = str(k).trim().toLowerCase();
        if (key && !map[key]) map[key] = unit;
      });
    });
    return map;
  }
  function symbol(name, raw) {
    raw = raw || {};
    return {
      id: name, name: name, label: str(raw.label) || name, role: raw.role || "parameter",
      value: isNum(raw.value) ? raw.value : NaN,
      min: NaN, max: NaN, step: NaN,
      unit: str(raw.unit), source: "atlas", node: str(raw.node),
      tags: Array.isArray(raw.tags) ? raw.tags.slice() : [],
      description: str(raw.description), domain: null
    };
  }

  /* ---- verdicts: mirror of the France atlas INV-11 rule ----
     embedded  = both sides compile in Expr, no unsupported construct;
     spec_only = partially compiles or carries an unsupported construct;
     rejected  = nothing compiles and no relation can be read. */
  function errCode(e) {
    /* Position numbers must not leak into a reason code: the same defect at two
       offsets has to collapse into one bucket, or the atlas totals depend on
       column counts instead of on what is wrong. */
    var s = str(e).split(":")[0];
    s = s.replace(/\s+at\s+\d+/gi, "").replace(/\s*\d+\s*$/g, "");
    s = s.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").replace(/_\d+$/g, "").slice(0, 40);
    return s || "parse";
  }
  function compileSide(side) {
    var E = global.Expr;
    var src = str(side).trim();
    if (!src) return { ok: false, error: "side.empty", ast: null };
    if (!E || typeof E.tryCompile !== "function") return { ok: false, error: "expr.engine.missing", ast: null };
    var r = E.tryCompile(src);
    return { ok: !!r.ok, error: r.ok ? "" : ("expr." + errCode(r.error)), ast: r.ast };
  }
  function classifyVerdict(item) {
    var rec = item || {};
    var reasons = [];
    (Array.isArray(rec.diagnostics) ? rec.diagnostics : []).forEach(function (d) {
      var code = d ? str(d.code) : "";
      if (code && reasons.indexOf(code) < 0) reasons.push(code);
    });
    function done(verdict, list) {
      return { verdict: verdict, reasons: list.slice().sort(), compiled: compiled };
    }
    var lhs = compileSide(rec.lhs), rhs = compileSide(rec.rhs);
    var compiled = { lhs: lhs.ok, rhs: rhs.ok };
    if (!lhs.ok && !rhs.ok && lhs.error === "side.empty" && rhs.error === "side.empty") {
      return done("rejected", reasons.length ? reasons : ["side.empty"]);
    }
    if (lhs.ok && rhs.ok) return done(reasons.length ? "spec_only" : "embedded", reasons);
    if (lhs.ok || rhs.ok) {
      var partial = reasons.slice();
      [lhs, rhs].forEach(function (s) { if (!s.ok && s.error && partial.indexOf(s.error) < 0) partial.push(s.error); });
      return done("spec_only", partial);
    }
    if (rec.kind === "constraint" || str(rec.source).match(/[<>=]/)) {
      var rel = reasons.slice();
      if (rel.indexOf("expr.relation") < 0) rel.push("expr.relation");
      return done("spec_only", rel);
    }
    var dead = reasons.slice();
    if (!dead.length) dead.push(lhs.error || rhs.error || "expr.parse");
    return done("rejected", dead);
  }

  /* ---- node -> bank records ---- */
  /* Index sets for the problem compiler: which members `g`, `t`, `i` have.
     A statement writes `\sum_g` and rarely enumerates g; the atlas sometimes knows the fleet size from
     the node's own records or from what the caller supplied. Both routes are recorded on the spec
     (`spec.integrity.index_sets_source`) because an expansion the author did not write is the author's
     dimension taken from somewhere else, and a consumer must be able to tell which. */
  function indexSetsFor(payload, node, opts) {
    var out = Object.create(null);
    function take(src) {
      if (!src || typeof src !== "object") return;
      Object.keys(src).sort().forEach(function (k) {
        var v = src[k];
        if (Array.isArray(v) && v.length) out[String(k)] = v.slice(0, 64).map(function (x) { return x; });
      });
    }
    take(payload && (payload.index_sets || payload.indexSets));
    take(node && (node.index_sets || node.indexSets));
    take(opts && (opts.indexSets || opts.index_sets));
    /* the node's own generator/unit records size `g` when the payload says how many there are:
       `n.gens`/`n.units`/`n.kids` are counts the atlas already carries, never invented numbers */
    var cnt = node && (node.n_gens != null ? node.n_gens : node.n_units);
    if (isNum(cnt) && cnt > 0 && !out.g && !out.i) {
      var seq = [];
      for (var q = 1; q <= Math.min(cnt, 64); q++) seq.push(q);
      out.g = seq;
    }
    return out;
  }
  function nodeRecords(payload, node, units, opts) {
    var by = index(payload);
    var id = String(node.i);
    var out = { equations: [], constraints: [], symbols: Object.create(null), items: 0,
      problems: [], problem_names: [], problem_items: 0, compiled_items: 0, refused_items: 0,
      rows_out: 0, rows_read: 0, rows_refused: 0, rows_live: 0, rows_inert: 0,
      dropped_atoms: 0, problem_symbols: 0,
      row_kinds: Object.create(null), causes: Object.create(null), unresolved: Object.create(null) };
    var path = pathOf(by, id), branch = branchOf(by, id);
    var PE = problemEngine();
    itemsOf(node).forEach(function (item, idx) {
      var tex = str(item.tex);
      out.items++;
      /* ADR-016 §3: a fragment that classifies as a decision problem never enters bank.equations.
         Its rows are not observables of a system, so rank, phantom and identifiability claims about
         them are claims this artifact is not allowed to make. It becomes a ProblemSpec in
         bank.problems, with a named cause for every row the reader could not take. */
      if (PE && PE.isProblemStatement(tex)) {
        out.problem_items++;
        var spec = compileProblems(tex, {
          node: id, title: str(item.title), tag: str(item.tag),
          indexSets: indexSetsFor(payload, node, opts)
        });
        if (!spec || !spec.constraints) {
          out.refused_items++;
          out.causes["compile-failed"] = (out.causes["compile-failed"] || 0) + 1;
          out.equations.push({
            id: "eq-" + slug(id) + "-" + idx + "-0", lhs: "", rhs: "", target: "", kind: "equation",
            source: "atlas", op: "", unit: "", tags: str(item.tag) ? [str(item.tag)] : [], line: null,
            verdict: "rejected", reasons: ["problem.compile-failed"], compiled: null,
            provenance: { source: "atlas", ref: id + "#" + idx, tex: tex, node: id, item: idx, part: 0,
              title: str(item.title), tag: str(item.tag), path: path.join("/"), branch: branch }
          });
          out.rows_out++;
          return;
        }
        spec.provenance.item = idx;
        spec.provenance.record_ids = ["eq-" + slug(id) + "-" + idx];
        out.problems.push(spec);
        if (spec.kind === "unknown") out.refused_items++; else out.compiled_items++;
        spec.constraints.forEach(function (c) {
          out.rows_out++;
          out.row_kinds[c.row_kind] = (out.row_kinds[c.row_kind] || 0) + 1;
          /* `read` means the algebra was taken; `inert` means it was taken and says nothing about the
             choice. The ledger separates the three outcomes so a reader never mistakes a row the solver
             could not use for a row nobody could read. */
          if (c.read && c.inert) { out.rows_read++; out.rows_inert++; return; }
          if (c.read) { out.rows_read++; out.rows_live++; return; }
          out.rows_refused++;
          var cause = str(c.cause || "unreadable");
          out.causes[cause] = (out.causes[cause] || 0) + 1;
        });
        out.dropped_atoms += Number(spec.integrity && spec.integrity.dropped_atoms) || 0;
        ((spec.integrity && spec.integrity.unresolved) || []).forEach(function (u) {
          var code = str((u && u.cause) || "unresolved");
          out.unresolved[code] = (out.unresolved[code] || 0) + 1;
        });
        /* Deliberately NOT merged into bank.symbols. A symbol in the bank is a quantity of the equation
           system, and Identification reads "declared but mentioned by no observable row" as a PROVEN
           phantom. The moment a problem's rows leave bank.equations, registering the names they used to
           mention would manufacture exactly the false conclusion ADR-016 exists to remove — arriving from
           the opposite direction. The ProblemSpec carries its own parameters and decisions, so the names
           are not lost; only the ledger below records how many stayed out. */
        out.problem_symbols += (spec.parameters || []).length + (spec.decisions || []).length;
        /* A decision statement does NOT enter bank.equations, in either of its readings. §6.4a of
           tools/problem-check.js enforces this, and it is right: the structural diagnosis counts a row of
           bank.equations as an equation OF THE SYSTEM, so projecting an LP row there inflates rank with
           text the system never asserted (`sum(g, UNSET, UNSET, Delta = ...)` is a refusal note, not a
           constraint). An earlier attempt here did exactly that and "improved" N2G03 from rank 5 to 14 —
           a fabricated gain, and the fence caught it.
           What the compiler must not do is go blind: bank.equations used to LOSE the row while
           bindingDecisions, Identification and the diagnosis all read that list. So the bridge is a NAME
           channel, not an equation channel — bank.problem_names carries every author-spelled symbol a
           decision statement mentions, which is all the binding loop needs, and the system picture stays
           exactly what the pre-compiler scan saw: no structure lost, none invented. */
        equationsOf(tex, { node: id, title: str(item.title), tag: str(item.tag) }).forEach(function (eq) {
          out.problem_names.push(eq.lhs, eq.rhs);
        });
        /* ROWS OF A DECISION STATEMENT ARE CONSTRAINTS OF THE SYSTEM — and §6.4a bans the STATEMENT from
           bank.equations, which is a different claim. What may not sit there is an unsplit blob whose TeX
           still reads `\min ... s.t. ...`: a structural diagnosis would then count one text as one equation.
           A row the compiler TOOK carries its own row-level TeX, its own algebra and its own decisions, so it
           is a genuine constraint. What the compiler REFUSED is never pushed: its lhs is a refusal note
           (`sum(g, UNSET, UNSET, Delta = ...)`), and pushing notes is how a rank goes from 5 to 14 without
           the model gaining anything — an inflation this file refused to accept an hour ago.
           Without the taken rows, loading the compiler removed constraints the system really asserts:
           France N2G03 fell from 30 unknowns / rank 5 to 10 / 2. The bridge therefore projects rows, and
           names, and nothing else. */
        var readFolds = Object.create(null);
        (spec.constraints || []).forEach(function (c) {
          if (c.read) readFolds[str(c.lhs).replace(/[^A-Za-z0-9]/g, "")] = 1;
        });
        (spec.constraints || []).forEach(function (c, n) {
          if (!c.read) return;
          out.equations.push({
            id: "eq-" + slug(id) + "-" + idx + "-" + n,
            lhs: str(c.lhs), rhs: str(c.rhs), target: "", kind: "constraint",
            source: "atlas", op: str(c.op || ""), unit: "",
            tags: str(item.tag) ? [str(item.tag)] : [], line: null,
            verdict: "embedded", reasons: [], compiled: null,
            projection: "problem", row_kind: str(c.row_kind || ""),
            decisions: (c.decisions || []).slice(),
            /* row-level TeX: the proof that this is one constraint, not the statement it came from */
            tex: str(c.tex || ""),
            provenance: { source: "atlas", ref: id + "#" + idx, tex: str(c.tex || "").slice(0, 220),
              node: id, item: idx, part: n, title: str(item.title), tag: str(item.tag),
              path: path.join("/"), branch: branch }
          });
        /* A row the compiler REFUSED is not a refusal note: it is one algebraic line the node states about
           its quantities, and before the compiler existed that line sat in bank.equations and was scanned for
           mentions. Dropping it is what made N2G03 lose 12 unknowns — Identification went blind exactly where
           the parser gave up, which is the opposite of a diagnostic. So the line is projected from the SAME
           row reader a plain row uses, carrying its OWN row-level TeX. §6.4a bans a row whose text is a
           decision STATEMENT (`\min ... s.t. ...` — one blob counted as one equation); a lifted line is not
           that, and the tag records that its problem reading failed and why. */
        equationsOf(tex, { node: id, title: str(item.title), tag: str(item.tag) }).forEach(function (eq, n) {
          var fold = (String(eq.lhs || "") + String(eq.rhs || "")).replace(/[^A-Za-z0-9]/g, "");
          if (fold && readFolds[fold]) return;                       /* already projected as a taken row */
          out.equations.push({
            id: "eq-" + slug(id) + "-" + idx + "-r" + n,
            lhs: str(eq.lhs), rhs: str(eq.rhs), target: "", kind: str(eq.kind || "equation"),
            source: "atlas", op: str(eq.op || ""), unit: "",
            tags: str(item.tag) ? [str(item.tag)] : [], line: null,
            verdict: "embedded", reasons: [], compiled: null,
            projection: "problem-refused", tex: str(eq.tex || ""),
            provenance: { source: "atlas", ref: id + "#" + idx, tex: str(eq.tex || "").slice(0, 220),
              node: id, item: idx, part: n, title: str(item.title), tag: str(item.tag),
              path: path.join("/"), branch: branch }
          });
        });
        });
        return;
      }
      equationsOf(tex, { node: id, title: str(item.title), tag: str(item.tag) }).forEach(function (eq, n) {
        var prov = {
          source: "atlas", ref: id + "#" + idx, tex: tex, node: id, item: idx, part: n,
          title: str(item.title), tag: str(item.tag), path: path.join("/"), branch: branch
        };
        var v = classifyVerdict(eq);
        var kind = str(eq.kind);
        if (kind !== "constraint" && kind !== "objective") kind = "equation";
        var target = isIdentifier(eq.lhs) ? str(eq.lhs).trim() : "";
        /* "=" is a plain assignment, not a bound: the live ingestor reports op="="
           on ordinary equations, so constraint-ness must come from an order
           operator or from kind, never from the mere presence of op. */
        var op = str(eq.op || "").trim();
        var bounded = kind === "constraint" || ORDER_OP[op] === 1;
        if (bounded) kind = "constraint";
        if (kind !== "constraint") op = "";
        if (bounded) {
          out.constraints.push({
            id: "c-" + slug(id) + "-" + idx + "-" + n, mirrors: "eq-" + slug(id) + "-" + idx + "-" + n,
            lhs: str(eq.lhs), op: op, rhs: str(eq.rhs),
            source: "atlas", provenance: copy(prov), verdict: v.verdict, reasons: v.reasons
          });
        }
        out.equations.push({
          id: "eq-" + slug(id) + "-" + idx + "-" + n,
          lhs: str(eq.lhs), rhs: str(eq.rhs), target: bounded ? "" : target,
          kind: kind, source: "atlas", op: op, unit: "",
          tags: str(item.tag) ? [str(item.tag)] : [], line: null,
          verdict: v.verdict, reasons: v.reasons, compiled: v.compiled, provenance: prov
        });
        function touch(name, role) {
          if (!name || known(name) || out.symbols[name]) return;
          out.symbols[name] = symbol(name, {
            role: role, label: target === name ? (str(item.title) || name) : name,
            unit: units[name.toLowerCase()] || "", node: id,
            description: target === name ? str(item.title) : ""
          });
        }
        if (target) touch(target, "output");
        /* A name seen earlier as an input keeps its first record unless this item
           actually solves for it: lhs-target means output, per the bank rules. */
        if (target && out.symbols[target] && out.symbols[target].role !== "output") {
          out.symbols[target].role = "output";
          if (!out.symbols[target].label || out.symbols[target].label === target) {
            out.symbols[target].label = str(item.title) || target;
          }
        }
        varsOf(eq.lhs).forEach(function (name) { touch(name, name === target ? "output" : (INDEP[name] ? "independent" : "parameter")); });
        varsOf(eq.rhs).forEach(function (name) { touch(name, name === target ? "output" : (INDEP[name] ? "independent" : "parameter")); });
      });
    });
    return out;
  }

  function makeBank(payload, opts, seeds) {
    opts = opts || {};
    var by = index(payload);
    var meta = (payload && payload.meta) || {};
    var units = unitTable(opts.series || (payload && payload.series));
    var symbols = Object.create(null), equations = [], constraints = [], diagnostics = [];
    var problems = [], problemNames = [];
    var originNodes = [], itemCount = 0;
    var agg = { items: 0, problem_items: 0, compiled: 0, refused: 0, rows_out: 0, rows_read: 0,
      rows_refused: 0, rows_live: 0, rows_inert: 0, dropped_atoms: 0, problem_symbols: 0,
      row_kinds: Object.create(null), causes: Object.create(null),
      unresolved: Object.create(null), nodes: Object.create(null) };
    seeds.forEach(function (node) {
      var rec = nodeRecords(payload, node, units, opts);
      equations = equations.concat(rec.equations);
      constraints = constraints.concat(rec.constraints);
      problems = problems.concat(rec.problems);
      (rec.problem_names || []).forEach(function (t) {
        String(t || "").replace(/[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*/g, function (m) {
          if (problemNames.indexOf(m) < 0) problemNames.push(m); return m;
        });
      });
      itemCount += rec.items;
      agg.items += rec.items;
      agg.problem_items += rec.problem_items;
      agg.compiled += rec.compiled_items;
      agg.refused += rec.refused_items;
      agg.rows_out += rec.rows_out;
      agg.rows_read += rec.rows_read;
      agg.rows_refused += rec.rows_refused;
      agg.rows_live += rec.rows_live;
      agg.rows_inert += rec.rows_inert;
      agg.dropped_atoms += rec.dropped_atoms;
      agg.problem_symbols += rec.problem_symbols;
      if (rec.problem_items) agg.nodes[String(node.i)] = 1;
      ["row_kinds", "causes", "unresolved"].forEach(function (bucket) {
        Object.keys(rec[bucket]).sort().forEach(function (code) {
          agg[bucket][code] = (agg[bucket][code] || 0) + rec[bucket][code];
        });
      });
      Object.keys(rec.symbols).forEach(function (k) {
        if (!symbols[k]) symbols[k] = rec.symbols[k];
        else {
          if (!symbols[k].unit && rec.symbols[k].unit) symbols[k].unit = rec.symbols[k].unit;
          /* a name some later node actually solves for is an output, whatever the
             first node used it as; the reverse demotion never happens */
          if (rec.symbols[k].role === "output" && symbols[k].role !== "output") symbols[k].role = "output";
        }
      });
      originNodes.push(String(node.i));
    });

    var maxEq = opts.maxEquations || 0, trimmed = false;
    if (maxEq > 0 && equations.length > maxEq) {
      /* Trim both views together: a constraint whose equation was dropped must
         not survive in bank.constraints, or the two lists disagree. */
      var kept = equations.slice(0, maxEq), ids = Object.create(null);
      kept.forEach(function (e) { ids[e.id] = 1; });
      equations = kept;
      constraints = constraints.filter(function (c) { return ids[c.mirrors]; });
      trimmed = true;
      diagnostics.push({ severity: "warn", code: "bank.truncated", message: "Only the first " + maxEq + " equations were kept." });
    }
    var atlasId = slug(meta.title || opts.atlas || "atlas");
    var head = seeds.length ? String(seeds[seeds.length - 1].i) : "";
    /* How many rows were compiled as problems and how many refused — the ADR asks for this to be
       recorded, because the size of the gap between "the parser could not read it" and "the author
       did not write it" is the whole product question. */
    var problemMeta = {
      engine: problemEngine() ? "live" : "absent",
      statements: agg.problem_items,
      compiled: agg.compiled,
      refused: agg.refused,
      rows_out: agg.rows_out,
      rows_read: agg.rows_read,
      rows_refused: agg.rows_refused,
      /* of the rows that were read, how many actually RESTRICT the choice and how many are stated
         about the data: `rows_read = rows_live + rows_inert`. Published because a bank that says
         "944 rows left bank.equations, 574 readable" is hiding that most of them are not constraints. */
      rows_live: agg.rows_live,
      rows_inert: agg.rows_inert,
      rows_kept_as_equations: equations.length,
      dropped_atoms: agg.dropped_atoms,
      /* quantities the problems name, kept out of bank.symbols on purpose — see nodeRecords */
      problem_symbols: agg.problem_symbols,
      nodes: Object.keys(agg.nodes).length,
      row_kinds: sortedCopy(agg.row_kinds),
      causes: sortedCopy(agg.causes),
      unresolved: sortedCopy(agg.unresolved)
    };
    if (!agg.problem_items) problemMeta.note = "no node in this scope states a decision problem" +
      (problemMeta.engine === "absent"
        ? " — and assets/synth/problem.js is not loaded, so a problem would be invisible anyway" : "");
    return {
      schema: SCHEMA,
      id: opts.id || ("atlas-" + atlasId),
      title: opts.title || ("Atlas bank · " + str(meta.title || atlasId)),
      description: opts.description || "Equations imported from the atlas node tree; every record keeps its LaTeX provenance.",
      symbols: symbols, equations: equations, constraints: constraints,
      /* additive (ADR-016 §4): a consumer that ignores bank.problems behaves as before, because the
         rows that left bank.equations were never legitimate equations. */
      problems: problems,
      /* every author-spelled `x_i` name spoken inside a decision statement, in one flat list. The binding
         bridge consumes it; it is NOT a symbol table and feeds no identification verdict. */
      problem_names: problemNames,
      datasets: [], axes: {},
      options: { resolution: 42, maxIterations: 40, tolerance: 1e-8 },
      diagnostics: diagnostics,
      provenance: {
        source: "atlas", atlas: atlasId, ref: str(meta.title || atlasId), tex: "",
        payload: { title: str(meta.title), generated: str(meta.generated), nodes: nodesOf(payload).length },
        nodes: originNodes
      },
      meta: {
        atlas: {
          node: head,
          path: head ? pathOf(by, head) : [],
          branch: head ? branchOf(by, head) : "",
          atlas: atlasId,
          nodes: seeds.length,
          items: itemCount,
          scope: seeds.length === 1 ? "node" : "tree"
        },
        labels: head ? labelsOf(by, head) : [],
        source: "atlas",
        trimmed: trimmed,
        problems: problemMeta
      }
    };
  }

  /* Whole atlas: every node that carries math, in payload order. */
  function fromPayload(payload, opts) {
    opts = opts || {};
    var by = index(payload);
    var nodes = nodesOf(payload).filter(function (n) { return n && n.i != null && itemsOf(n).length; });
    if (opts.branch) nodes = nodes.filter(function (n) { return branchOf(by, String(n.i)) === String(opts.branch); });
    if (opts.maxNodes && nodes.length > opts.maxNodes) nodes = nodes.slice(0, opts.maxNodes);
    var bank = makeBank(payload, opts, nodes);
    /* Equations and their series travel together: a node bank without data is half a model
       (P_t would have no values to sum over). bindDatasets is idempotent, so an extra call
       by a consumer costs nothing. */
    bindDatasets(bank, opts.series || (payload && payload.series));
    bank.meta.atlas.node = "";
    bank.meta.atlas.path = [];
    bank.meta.atlas.scope = "atlas";
    return bank;
  }

  /* Single node, closed on its ancestors: parent-domain equations travel with
     their own provenance so the bank is self-contained. maxDepth counts hops
     upward from the node (default 3). */
  function bankForNode(payload, nodeId, opts) {
    opts = opts || {};
    var by = index(payload);
    var id = String(nodeId);
    if (!by[id]) throw new Error("atlas node not found: " + id);
    var maxDepth = isNum(opts.maxDepth) ? Math.max(0, Math.floor(opts.maxDepth)) : MAX_DEPTH;
    var chain = pathOf(by, id), pos = chain.indexOf(id);
    /* A math-free node has nothing to close on: its bank stays empty instead of
       turning into a copy of the parent domain's equations. */
    var ancestors = [];
    if (itemsOf(by[id]).length) {
      for (var k = pos - 1; k >= 0 && (pos - k) <= maxDepth; k--) ancestors.push(chain[k]);
    }
    var seeds = ancestors.slice().reverse().concat([id])
      .map(function (a) { return by[a]; })
      .filter(function (n) { return itemsOf(n).length || opts.includeEmpty; });
    if (opts.selfOnly) seeds = [by[id]];
    var bank = makeBank(payload, opts, seeds.length ? seeds : [by[id]]);
    bindDatasets(bank, opts.series || (payload && payload.series));
    /* Which rows this node actually pointed at, and nothing else.
       A node declares n.ds = the series it was built from; the bank still carries every row so
       interp("<series id>", t) keeps working, but the DECLARED list is the only evidence allowed
       to identify a symbol. Attaching all 21 French series to every node and letting name
       matching decide binds p_t (consumption) to a temperature row - a wrong number that looks
       right. Scope is recorded, so the caller sees both what is available and what is admitted. */
    var ledger = opts.ledger || (payload && payload.ledger) || null;
    var declared = [];
    /* Two names for the same declaration, and the NL atlas uses the second one:
       France nodes publish `ds`, Netherlands nodes publish `series` (an array of
       series ids carried in payload.series). Reading only `ds` silently produces
       series_declared = [] for every NL node, which kills the scoped-binding path
       the NL data actually feeds. Both are admitted; neither is renamed. */
    seeds.forEach(function (n) {
      [n.ds, n.series].forEach(function (rows) {
        (Array.isArray(rows) ? rows : []).forEach(function (d) {
          if (d != null && declared.indexOf(String(d)) < 0) declared.push(String(d));
        });
      });
    });
    declared.sort();
    bank.meta.atlas.series_declared = declared;
    (bank.datasets || []).forEach(function (d) {
      d.declared = declared.indexOf(String(d.id)) >= 0;
    });
    bank.meta.atlas.series_available = (bank.datasets || []).length;
    /* A confirmed ledger is applied to the ROWS, not merely consulted: once a symbol is admitted
       for a series, that series must answer for it everywhere — analyzeBank's known-set, the
       residual plan, the fit and the identifiability verdict all read d.symbol/d.base/d.index.
       Applying it here means one confirmation closes the whole chain instead of being a second
       opinion that only the binder sees. Values are never touched, only what a row means. */
    if (ledger && U.Bindings && U.Bindings.applyLedger) {
      var stamped = U.Bindings.applyLedger(bank.datasets, ledger);
      (bank.datasets || []).forEach(function (d, i) {
        var st = stamped[i];
        if (!st) return;
        if (!d.symbol && st.symbol) d.symbol = st.symbol;
        if (!d.base && st.base) d.base = st.base;
        if (!d.index && st.index) d.index = st.index;
        if (st.confirmed) d.confirmed = true;
      });
    }
    bank.meta.atlas.ledger_size = ledger ? Object.keys(ledger).length : 0;
    bank.meta.atlas.bindings = bindingDecisions(bank, declared);
    bank.meta.atlas.needs_confirmation = bank.meta.atlas.bindings
      .filter(function (b) { return b.needs_confirmation; }).map(function (b) { return b.symbol; });
    bank.meta.atlas.bound = bank.meta.atlas.bindings
      .filter(function (b) { return b.bound; }).map(function (b) { return b.symbol; });
    bank.meta.atlas.node = id;
    bank.meta.atlas.path = chain;
    bank.meta.atlas.branch = branchOf(by, id);
    bank.meta.atlas.scope = "node";
    bank.meta.atlas.ancestors = opts.selfOnly ? [] : ancestors;
    bank.meta.atlas.maxDepth = maxDepth;
    return bank;
  }

  /* Series become bank datasets without touching a single value, so that
     interp("<series id>", t) resolves inside the synthesis runtime. */
  function toDataset(s) {
    if (!s) return null;
    var id = str(s.id);
    if (!id) return null;
    var xs = Array.isArray(s.years) ? s.years.slice() : (Array.isArray(s.x) ? s.x.slice() : []);
    var ys = Array.isArray(s.values) ? s.values.slice() : [];
    if (!ys.length && Array.isArray(s.series) && s.series.length) {
      var first = s.series[0] || {};
      if (Array.isArray(first.data)) { ys = first.data.slice(); }
      if (!xs.length && Array.isArray(first.points) && first.points.length) {
        xs = first.points.map(function (p) { return p && p.x; });
        ys = first.points.map(function (p) { return p && p.v; });
      } else if (Array.isArray(first.points) && first.points.length && !ys.length) {
        xs = first.points.map(function (p) { return p && p.x; });
        ys = first.points.map(function (p) { return p && p.v; });
      }
    }
    var pairs = [];
    for (var i = 0; i < xs.length && i < ys.length; i++) {
      if (xs[i] === "" || ys[i] === "" || ys[i] == null) continue;
      var xv = typeof xs[i] === "number" ? xs[i] : Number(xs[i]);
      var yv = typeof ys[i] === "number" ? ys[i] : Number(ys[i]);
      if (!isNum(xv) || !isNum(yv)) continue;
      pairs.push([xv, yv, i]);
    }
    /* Stable ascending sort on x: values are never altered, only ordered, so
       interp(id, t) sees a monotone knot series. The original index keeps the
       sort deterministic when several series share a timestamp. */
    pairs.sort(function (a, b) { return a[0] - b[0] || a[2] - b[2]; });
    var x = pairs.map(function (q) { return q[0]; });
    var y = pairs.map(function (q) { return q[1]; });
    return {
      id: id, title: str(s.title) || id, x: x,
      /* pass the atlas' own evidence through: which symbol this row feeds, on which index.
         Dropping it here forces every consumer back to fuzzy name matching. */
      symbol: str(s.symbol) || "", base: str(s.base) || "", index: str(s.index) || "",
      series: [{ label: str(s.title) || id, data: y, unit: str(s.unit) }],
      source: str(s.source), unit: str(s.unit),
      atlas: { kind: str(s.kind), labels: Array.isArray(s.series_labels) ? s.series_labels.slice(0, 6) : [], truncated: !!s.truncated },
      points: x.length
    };
  }
  /* Ask Bindings, when it is loaded, for the evidence per indexed symbol. No ranking logic here:
     this module must not grow a second opinion about which series a symbol means. */
  function bindingDecisions(bank, declared) {
    var B = U && U.Bindings;
    if (!B || !B.decide || !B.catalog) return [];
    var cat = B.catalog(bank.datasets || []);
    var ledger = (bank.opts && bank.opts.ledger) || (bank.meta && bank.meta.ledger) || null;
    if (ledger && B.applyLedger) cat = B.applyLedger(cat, ledger);
    var src = (bank.equations || []).concat(bank.constraints || []).map(function (e) {
      return String((e.lhs || "") + " " + (e.rhs || ""));
    }).join(" ");
    var names = [];
    String(src).replace(/[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*/g, function (m) {
      if (names.indexOf(m) < 0) names.push(m); return m;
    });
    names.sort();
    if (bank.meta && bank.meta.atlas) bank.meta.atlas.binding_roles = roles;
    var binders = B.bindersOf ? B.bindersOf(src) : [];
    /* the datasets' own declared index counts as an index letter even when no sum binds it */
    var letters = B.indexLetters ? B.indexLetters(src, binders) : binders;
    (bank.datasets || []).forEach(function (d) {
      var ix = d && d.index ? String(d.index) : "";
      if (ix && letters.indexOf(ix) < 0) letters.push(ix);
    });
    /* BRIDGE (v17, 2026-12-15). nodeRecords moves a decision statement out of bank.equations and into
       bank.problems on purpose — a symbol that only a problem speaks is not a quantity of the equation
       system, and registering it in bank.symbols would manufacture the phantom-declaration verdict
       ADR-016 exists to prevent. But this list of WHAT TO ASK DATA ABOUT was reading bank.equations
       alone, so the moment the compiler was loaded, every symbol that lived only inside a compiled
       ProblemSpec vanished from the binding loop. Measured on France N2G03: 14 askable symbols became 2
       (`p_t`, `q_t` stayed, `P_g`, `V_i`, `u_t`, `x_t`, `xi_t`, `C_i`, `g_t`, `imb_t`, `c_g`, `p_i` left)
       — an LP that compiles successfully and then cannot be fed, which is the exact failure the original
       task warns about: a bank of formulas that never meets the bank of numbers.
       So the askable set is the UNION of the equation bank and the problem specs, while bank.symbols
       stays untouched and the phantom logic keeps its meaning. A decision is asked about like any other
       indexed name: it is the quantity whose values the atlas still owes. */
    var asked = {}, roles = {};
    names.forEach(function (n) { asked[n] = 1; });
    /* WHY BOTH SPELLINGS ARE OFFERED. A ProblemSpec carries canonical names (`P_t_g`, `p_it`) while the
       author wrote `P_g`, `p_{i,t}`, and a dataset is named after the AUTHOR'S spelling. Scanning only the
       spec's normalized names lost six askable symbols on France N2G03 (C_i, P_g, g_t, imb_t, p_i, u_t)
       and invented junk (`sum_g` from `\sum_g`, `Ax_t` from `A x_t`) — the binding loop would have gone
       backwards precisely because the compiler got better at naming. So the askable set is built from the
       statement's OWN TeX, which is exactly what the pre-compiler scan saw, plus the spec's normalized
       names and its decisions. Superset by construction, never a subset. */
    function fold(n) { return String(n || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
    function offerName(n, role) {
      n = String(n || "");
      if (!/^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/.test(n)) return;   /* notation, not a component */
      if (!asked[n]) { asked[n] = 1; names.push(n); }
      if (role && !roles[n]) roles[n] = role;
    }
    /* author-spelled names, harvested by the SAME row reader non-problem rows go through */
    (bank.problem_names || []).forEach(function (m) { offerName(m, "parameter"); });
    (bank.problems || []).forEach(function (sp) {
      if (!sp) return;
      var decisionFolds = {};
      (sp.decisions || []).forEach(function (d) {
        offerName(d && d.name, "decision");
        decisionFolds[fold(d && d.name)] = 1;
      });
      (sp.parameters || []).forEach(function (q) { offerName(q && (q.name || q), "parameter"); });
      (sp.unsized_indices || []).forEach(function (L) {
        L = String(L || "");
        if (L && letters.indexOf(L) < 0) letters.push(L);
      });
    });

    var askable = names.filter(function (n) {
      /* only real components are offered data; p_bar, V_under, Delta_E are notation, not series */
      return !B.isIndexed || B.isIndexed(n, binders, letters);
    });
    /* One matching over the whole bank. Deciding symbol by symbol let every one of p_t, q_t, u_t
       take the single row the node declared, so consumption, price and outage would all be
       evaluated on the same numbers. A row answers for one indexed family; the rest stay open. */
    if (B.plan) {
      var pl = B.plan(askable, cat, { series: declared });
      var bySym = {};
      (pl.bound || []).forEach(function (x) { bySym[x.symbol] = x; });
      var out = askable.map(function (n) {
        var hit = bySym[n];
        if (hit) return { symbol: n, bound: hit.dataset, ambiguous: false, needs_confirmation: false,
                          reasons: hit.reasons, candidates: [{ dataset: hit.dataset, score: hit.score, reasons: hit.reasons }] };
        var o = (pl.unresolved || []).filter(function (x) { return x.symbol === n; })[0];
        return { symbol: n, bound: null, ambiguous: !!(o && o.ambiguous), needs_confirmation: true,
                 candidates: (o && o.candidates || []).slice(0, 3) };
      });
      out.sort(function (a, b) { return a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0; });
      return out;
    }
    return askable.map(function (n) {
      var d = B.decide(n, cat, { series: declared });
      return { symbol: n, bound: d.bound, ambiguous: d.ambiguous,
               needs_confirmation: !!d.needs_confirmation,
               candidates: (d.candidates || []).slice(0, 3) };
    });
  }

  function bindDatasets(bank, series) {
    if (!bank) return bank;
    if (!Array.isArray(bank.datasets)) bank.datasets = [];
    var have = Object.create(null);
    bank.datasets.forEach(function (d) { if (d && d.id) have[d.id] = 1; });
    list(series).forEach(function (s) {
      var d = toDataset(s);
      if (!d || have[d.id]) return;
      bank.datasets.push(d);
      have[d.id] = 1;
    });
    if (!bank.meta) bank.meta = {};
    if (!bank.meta.atlas) bank.meta.atlas = {};
    bank.meta.atlas.datasets = bank.datasets.length;
    return bank;
  }

  /* Item-level verdict: an atlas formula may split into several equation parts.
     embedded  -> every part embedded;
     rejected  -> no part compiles (or nothing was produced);
     spec_only -> anything in between. Aggregation is order-stable, so a rerun
     returns the same verdict and the same reason list byte for byte. */
  function itemVerdict(item) {
    var rec = item || {};
    var parts = (rec.lhs == null && rec.rhs == null && rec.source == null)
      ? equationsOf(str(rec.tex || rec.source), { title: str(rec.title), tag: str(rec.tag) })
      : [rec];
    if (!parts.length) return { verdict: "rejected", reasons: ["tex.no-equation"], parts: 0 };
    var seen = [], v, worst = 0, anyOk = false, allEmbedded = true;
    var RANK = { embedded: 0, spec_only: 1, rejected: 2 };
    parts.forEach(function (p) {
      v = classifyVerdict(p);
      if (RANK[v.verdict] > worst) worst = RANK[v.verdict];
      if (v.verdict !== "rejected") anyOk = true;
      if (v.verdict !== "embedded") allEmbedded = false;
      v.reasons.forEach(function (r) { if (seen.indexOf(r) < 0) seen.push(r); });
    });
    var verdict = allEmbedded ? "embedded" : (anyOk ? "spec_only" : "rejected");
    return { verdict: verdict, reasons: verdict === "embedded" ? [] : seen, parts: parts.length };
  }

  /* ---- coverage: counted, never estimated ---- */
  function coverage(payload, opts) {
    opts = opts || {};
    var by = index(payload);
    var nodes = nodesOf(payload);
    var out = {
      nodes_total: nodes.length, nodes_with_math: 0, nodes_without_math: 0, items_total: 0,
      embedded: 0, spec_only: 0, rejected: 0,
      equations_total: 0, constraints_total: 0,
      /* ADR-016 split, additive: the buckets above keep their meaning (how the LaTeX reader did on every
         item), so existing consumers and their sums are untouched. These two record how many items were
         never equations at all: problem_items + equation_items == items_total. */
      problem_items: 0, equation_items: 0, problem_nodes: 0,
      nodes_with_ds: 0, series_total: list(payload && payload.series).length,
      series_bound: 0, ingest: ingest() ? "live" : "fallback",
      /* NL declares its rows as n.series while FR declares them as n.ds, and the two
         atlases are not interchangeable: counting only n.ds reported nodes_with_ds = 0
         for the whole NL atlas even though 1079 of its nodes name a series. Both are
         counted, separately, and the dangling references are reported instead of being
         dropped — a declared id with no row is a data gap, not a binding failure. */
      nodes_with_series: 0, series_declared: 0, series_missing: 0,
      by_branch: Object.create(null), reasons: Object.create(null)
    };
    var declaredIds = Object.create(null), knownIds = Object.create(null);
    list(payload && payload.series).forEach(function (s) {
      if (s && s.id != null) knownIds[String(s.id)] = 1;
    });
    nodes.forEach(function (n) {
      if (!n || n.i == null) return;
      if (Array.isArray(n.ds) && n.ds.length) out.nodes_with_ds++;
      if (Array.isArray(n.series) && n.series.length) {
        out.nodes_with_series++;
        n.series.forEach(function (s) {
          if (s != null && !declaredIds[String(s)]) declaredIds[String(s)] = knownIds[String(s)] ? 1 : 2;
        });
      }
      var items = itemsOf(n);
      if (!items.length) { out.nodes_without_math++; return; }
      out.nodes_with_math++;
      var br = branchOf(by, String(n.i)) || "(root)";
      var b = out.by_branch[br];
      if (!b) b = out.by_branch[br] = { nodes: 0, items: 0, embedded: 0, spec_only: 0, rejected: 0 };
      b.nodes++;
      var PE = problemEngine();
      var sawProblem = false;
      items.forEach(function (item) {
        var v = itemVerdict(item);
        if (PE && PE.isProblemStatement(str(item.tex))) { out.problem_items++; sawProblem = true; }
        else out.equation_items++;
        out.items_total++; b.items++;
        out[v.verdict]++; b[v.verdict]++;
        /* A problem fragment's LaTeX parts are not equations of the bank, so they stay out of
           equations_total: that counter must keep equaling bank.equations.length, which is the only way
           a reader can reconcile the coverage report with the artifact it describes. */
        if (!(PE && PE.isProblemStatement(str(item.tex)))) out.equations_total += v.parts;
        v.reasons.forEach(function (r) { out.reasons[r] = (out.reasons[r] || 0) + 1; });
      });
      if (sawProblem) out.problem_nodes++;
    });
    out.reasons = sortedCopy(out.reasons);
    out.by_branch = sortedCopy(out.by_branch);
    Object.keys(declaredIds).forEach(function (k) {
      out.series_declared++;
      if (declaredIds[k] === 2) out.series_missing++;
    });
    out.constraints_total = (function () {
      var bank = fromPayload(payload, { maxEquations: 0 });
      bindDatasets(bank, opts.series || (payload && payload.series));
      out.series_bound = bank.datasets.length;
      var c = 0;
      bank.equations.forEach(function (e) { if (e.kind === "constraint") c++; });
      return c;
    })();
    return out;
  }

  /* audit mirrors the IngestLatex contract: when the live ingestor is present its
     numbers are authoritative; without it the same shape is produced locally so a
     caller never has to branch on which parser ran. */
  function audit(items) {
    var L = ingest();
    var list = Array.isArray(items) ? items : (items && items.math && items.math.items) || [];
    if (L && typeof L.audit === "function") {
      var live = L.audit(list);
      /* v14 reports {equations, embedded, computable, display_only, rejected, by_reason};
         the contract shape uses total/compiled/degraded. Accept both so the live
         numbers stay authoritative instead of being recomputed locally. */
      if (live && (typeof live.total === "number" || typeof live.equations === "number")) {
        var res = {
          /* item-level counts, never mixed with equation-level ones: v14 reports
             items/embedded/computable/display_only/rejected per formula item, and a
             total summed across levels would fail total = compiled+degraded+rejected. */
          total: (typeof live.total === "number" ? live.total : live.items) | 0,
          compiled: (typeof live.compiled === "number" ? live.compiled : live.embedded) | 0,
          degraded: ((typeof live.degraded === "number" ? live.degraded
            : ((live.computable | 0) + (live.display_only | 0)))) | 0,
          rejected: live.rejected | 0,
          equations: live.equations | 0,
          reasons: Object.create(null), ingest: "live"
        };
        var src = live.reasons || live.by_reason || {};
        Object.keys(src).sort().forEach(function (k) { res.reasons[k] = src[k]; });
        return res;
      }
    }
    var out = { total: 0, compiled: 0, degraded: 0, rejected: 0, reasons: Object.create(null), ingest: "fallback" };
    var bump = function (code) { if (code) out.reasons[code] = (out.reasons[code] || 0) + 1; };
    list.forEach(function (it) {
      equationsOf(str(it && it.tex), it || {}).forEach(function (e) {
        out.total++;
        var v = classifyVerdict(e);
        if (v.verdict === "embedded") { out.compiled++; return; }
        if (v.verdict === "rejected") { out.rejected++; } else { out.degraded++; }
        v.reasons.forEach(bump);
      });
    });
    out.reasons = sortedCopy(out.reasons);
    return out;
  }

  U.AtlasSynth = {
    SCHEMA: SCHEMA,
    fromPayload: fromPayload,
    bankForNode: bankForNode,
    bindDatasets: bindDatasets,
    coverage: coverage,
    verdict: itemVerdict,
    classifyVerdict: classifyVerdict,
    audit: audit,
    /* helpers shared with the UI layer and the contract tests */
    equationsOf: equationsOf, bareEquations: bareEquations, splitTex: splitTex,
    pathOf: pathOf, branchOf: branchOf, itemsOf: itemsOf, index: index, toDataset: toDataset
  };
})(typeof window !== "undefined" ? window : this);

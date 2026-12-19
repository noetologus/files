/* U3VE decision-problem compiler — ADR-016.
   ─────────────────────────────────────────────────────────────────────────────
   The measurement that forces it (ADR-016 §1): on the live France payload 655 of 1010 math
   nodes carry LaTeX OPTIMIZATION statements, and 3047 observable rows inside them cannot be
   differentiated. The bank files such a row under `equations`, so identifiability reports a
   PARSER gap as a MODELLING gap. An optimization statement is a different kind of being: its
   meaning is an argmin mapping (data -> decision), not a solution set. `\min` has no operand to
   differentiate, `\text{s.t.}` is punctuation, and `0 \le P \le \bar P` is a feasible set to
   project onto, not a relation to evaluate.

   Three pure functions, exactly as ADR §3 specifies them:

     compileProblem(tex, ctx)      -> ProblemSpec  {kind, direction, decisions, objective,
                                                    constraints, parameters, provenance, integrity}
     solveProblem(spec, opts)      -> {status, solution, duals, objective, basis, infeasible_reason}
     problemVerdict(spec, solved)  -> {unique_argmin, sensitive_to, invisible_to, what_to_measure}

   WHY THIS FILE OWNS A TEX READER. ADR §5 rejects pushing `s.t.` handling into the LaTeX ingest
   only — `atlas-synth` keeps its own fallback converter, so an ingest-only fix makes the two paths
   disagree and the panel shows one opinion while the headless gate shows another. The compiler
   therefore sits at the bank layer, ABOVE both readers, and reads a decision statement with the
   semantics a decision statement needs. Measured against the shipped reader (probe over the 8
   distinct problem fragments of the live France payload, 2026-12-14), its lowering is unusable:

     `\sum_g P^g_t = …`          -> `sum(g,0,24,P_g_t)`  : the reader INVENTS 24 generators.
     `\|y_t-\bar y\|^{2}_{Q}`    -> `[y_t -(y_bar)`      : norm bar dropped, bracket left broken.
     `SOC_i(T^{dep}_i)\ge\SOC_i` -> `SO*C_i*(T_dep_i)`   : letters FUSED into a product that then
                                          parses — a fabricated row, the worst failure class.
     `\min_x\ 3x_1 + 2x_2`       -> `0*(…)`              : the objective becomes identically zero.

   So here: `\|…\|` and `\bigl\|…\bigr\|` are carried as named ATOMS (kept, never dropped, never
   silently multiplied), `\sum_g` keeps its index and is expanded ONLY over an index set somebody
   wrote down or bound, and every construct that could not be carried is recorded in
   `integrity.dropped_atoms` / `integrity.unresolved` with a reason naming the construct. A silent
   loss is a defect, so `dropped_atoms > 0` caps the solve status at `optimal-under-reading`.

   Explicitly absent, per ADR §5: a general nonlinear solver (this delegates to
   `U.SynthOptimize.linprog` / `qpBox` and refuses what those two can carry), fabricating an
   equation out of `\min` (a refused row is checkable, an invented one is not), and letting an LLM
   compile (the compiler is deterministic; an agent may propose a spec and must submit it through
   the same gate).

   No eval, no new Function, no fetch, no DOM, no clock, no randomness, no localStorage. ES5 style
   (`var` / `function`) to match assets/synth/ident.js. Deterministic: explicit comparators, never
   Object.keys order, no state between calls. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.problem/1.0";
  var MAX_COLUMNS = 256;
  var NAME_RE = /[A-Za-z][A-Za-z0-9_]*/g;     /* a bigger problem is refused outright, never truncated */
  var MAX_INDEX = 64;        /* an index set larger than this is not enumerated here */
  var MAX_ROWS = 400;        /* потолок ОДНОЙ таблицы решателя */
  var MAX_EXPANSION = 2048;  /* потолок развёртки по индексам: множество из 21 часа × 15 типов
                                — это 651 строка ЧЕСТНОЙ системы, а не обрезок; отказать в её
                                прочтении значило бы потерять задачу, которую решатель потом
                                всё равно разберёт по независимым частям */
  var MAX_COMPONENTS = 64;   /* выше — декомпозиция дороже монолита и не помогает автору */

  function str(x) { return x == null ? "" : String(x); }
  function norm(x) { return str(x).replace(/\s+/g, " ").trim(); }
  function cmpText(a, b) { a = str(a); b = str(b); return a < b ? -1 : a > b ? 1 : 0; }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  /* the symbolic core keeps exact rationals {n,d}; a numeric table needs a double, and a monomial
     whose coefficient is not a rational is not a number this compiler will round */
  function ratNum(c) {
    if (isNum(c)) return c;
    if (c && isNum(c.n)) return c.n / (isNum(c.d) ? c.d : 1);
    /* ЯДРО отдаёт десятичную констану честным double (`{irr:v}`), а не парой целых —
       символический слой так устроен намеренно (symbolic.js:44). Компиллятор это не читал
       и объявлял строку «коэффициент, который ядро не выражает числом»: ЗАМЕРЕНО 15.12 —
       `\min 2x_1 + 0.5x_2` давал not-compiled, т.е. любая постановка с дробной ценой
       (87.3 ГВт, 4.44 EUR/MWh) отвергалась целиком. Двойной irrational-код здесь и есть
       то число, которое возьмет eval — брать его, а не выдумывать дробь. */
    if (c && isNum(c.irr)) return c.irr;
    return NaN;
  }
  function cut(t, n) { t = norm(t); return t.length > n ? t.slice(0, n) + "…" : t; }
  function uniq(list) {
    var seen = Object.create(null), out = [];
    (list || []).forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out.sort(cmpText);
  }
  function sortedKeys(obj) { return Object.keys(obj || {}).sort(cmpText); }
  function round(v) { return isNum(v) ? Math.round(v * 1e9) / 1e9 : null; }
  function isIdent(s) { return /^[A-Za-z][A-Za-z0-9_]*$/.test(str(s).trim()); }
  function safeIdent(s, fb) {
    var t = str(s).replace(/\\([A-Za-z]+)/g, function (m, n) { return GREEK[n] || n; })
      .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (!t) return fb || "";
    return /^[0-9]/.test(t) ? "n_" + t : t;
  }
  /* letters left inside a TeX group: `\Delta P^g` -> "DeltaP" */
  function lettersOf(t) {
    var s = str(t).replace(/\\([A-Za-z]+)/g, function (m, n) { return (GREEK[n] || n) + " "; });
    return s.replace(/[^A-Za-z0-9]+/g, "");
  }
  /* Whole-token name test — the rule ident.js:tokenTest established: "c" must not match inside
     "sum", "r" must not match inside "abs". Every "does this row mention p" question uses it. */
  function tokenTest(name) {
    var esc = str(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^A-Za-z0-9_])" + esc + "([^A-Za-z0-9_]|$)");
  }
  function mentions(text, name) { return tokenTest(name).test(str(text)); }

  /* ========================================================== recognition */
  /* A binder AND a constraint keyword: the rule AtlasSystem.classifyProblem uses, so this layer and
     the system layer cannot disagree about what a decision problem is (tools/problem-check.js asserts
     they agree on every fragment of both corpora). Kept as a local copy because the compiler must run
     with only the bank loaded. An equation that merely applies min() as a function is not a problem. */
  /* A binder = `\min`/`\max`/`\sup`/`\inf` (or the ASCII `min_x` a user pastes) followed by a GROUP
     that names what is chosen. The group is read brace-aware because France writes `\min_{\{p_{i,t}\}}`
     — a group inside a group — and a regex like `_[^{}]*` truncates it to `\{p_{i,t`. */
  var BINDER_WORD = /\\arg\s*\\(min|max)(?![A-Za-z])|\\(min|max|sup|inf)(?![A-Za-z])|(?:^|[\s;(])(?:arg\s*)?(min|max)\s*_(?=[A-Za-z0-9\\{])/g;
  function readGroupOrToken(s, i) {
    while (i < s.length && /\s/.test(s.charAt(i))) i++;
    if (s.charAt(i) === "{") {
      var e = braceEnd(s, i);
      if (e < 0) return { raw: s.slice(i + 1), next: s.length, unbalanced: true };
      return { raw: s.slice(i + 1, e), next: e + 1 };
    }
    var m = /^\\[A-Za-z]+|^[A-Za-z0-9.]/.exec(s.slice(i));
    if (!m) return { raw: "", next: i };
    return { raw: m[0], next: i + m[0].length };
  }
  /* the next binder at or after `from`: {at, len, dir, group, unbalanced} or null */
  function binderAt(tex, from) {
    var s = str(tex);
    var re = new RegExp(BINDER_WORD.source, "g");
    re.lastIndex = Math.max(0, from || 0);
    var m = re.exec(s);
    if (!m) return null;
    var word = m[1] || m[2] || m[3] || "";
    var end = m.index + m[0].length;
    if (!m[3]) {
      var i = end;
      while (i < s.length && /\s/.test(s.charAt(i))) i++;
      if (s.charAt(i) === "^") i = readGroupOrToken(s, i + 1).next;      /* \min^{+}_{x} */
      while (i < s.length && /\s/.test(s.charAt(i))) i++;
      if (s.charAt(i) !== "_") return { at: m.index, len: end - m.index, dir: word.toLowerCase(), group: "", bare: true };
      end = i + 1;
    }
    var g = readGroupOrToken(s, end);
    return { at: m.index, len: g.next - m.index, dir: word.toLowerCase(), group: norm(g.raw),
      bare: false, unbalanced: !!g.unbalanced };
  }
  function hasBinder(tex) {
    var s = str(tex), from = 0, b;
    while ((b = binderAt(s, from))) { if (!b.bare) return true; from = b.at + Math.max(1, b.len); }
    return false;
  }
  /* A bare `\min` / `\max` with no subscript, when it LEADS the statement, is still an optimisation —
     the author just did not name the decision vector. Recognition must not depend on that courtesy:
     refusing to look at such a fragment leaves it in bank.equations, where rank and phantom claims get
     made over rows that were never a system. Measured on the FR/NL/fixture corpus this admits 0 extra
     fragments (every real statement writes `\min_x`), so it costs nothing in false positives and makes
     the unnamed-binder case a REPORTED failure (`binder-no-group`) instead of a silent non-problem.
     A binder that appears only after the first relation token is different: `\lambda = \arg\min_x …`
     defines λ as the output of an optimisation, and treating the definition as the problem would
     compile the wrong object. */
  var BARE_BINDER = /^\s*(?:\\(?:arg\s*)?(?:min|max|sup|inf)|(?:arg\s*)?(?:min|max))\b/;
  function isProblemStatement(tex) {
    var t = str(tex);
    if (!ST_RE.test(t)) return false;
    return hasBinder(t) || BARE_BINDER.test(t);
  }

  var ST_RE = /\bs\.\s*t\.(?![A-Za-z])|\\(?:text|textrm|mathrm|mbox|operatorname|mathit|mathsf)\s*\{\s*(?:s\.?\s*t\.?|subject\s+to|such\s+that)\s*\}|\bsubject\s+to\b|\bsuch\s+that\b/i;

  /* ======================================================= TeX: notation */
  var GREEK = {
    alpha: "alpha", beta: "beta", gamma: "gamma", delta: "Delta", epsilon: "eps", varepsilon: "eps",
    zeta: "zeta", eta: "eta", theta: "theta", vartheta: "theta", iota: "iota", kappa: "kappa",
    lambda: "lambda", mu: "mu", nu: "nu", xi: "xi", pi: "pi", rho: "rho", sigma: "sigma", tau: "tau",
    upsilon: "upsilon", phi: "phi", varphi: "phi", chi: "chi", psi: "psi", omega: "omega",
    Gamma: "Gamma", Delta: "Delta", Theta: "Theta", Lambda: "Lambda", Xi: "Xi", Pi: "Pi",
    Sigma: "Sigma", Upsilon: "Upsilon", Phi: "Phi", Psi: "Psi", Omega: "Omega"
  };
  var RELATION = {
    le: "<=", leq: "<=", leqslant: "<=", ll: "<=", ge: ">=", geq: ">=", geqslant: ">=", gg: ">=",
    lt: "<", gt: ">", ne: "!=", neq: "!=", equiv: "=", cong: "=", approx: "=", sim: "=",
    propto: "=", models: "="
  };
  var MULOP = { cdot: "*", times: "*", ast: "*", star: "*", bullet: "*", circ: "*" };
  /* an accent NAMES a variant of a quantity; it is not an operator the algebra carries */
  var ACCENT = { bar: "_bar", overline: "_bar", underline: "_under", hat: "_hat", widehat: "_hat",
    tilde: "_tilde", vec: "_vec", dot: "_dot", ddot: "_ddot", acute: "_acute", check: "_check",
    grave: "_grave" };
  var SIZING = { big: 1, Big: 1, bigg: 1, Bigg: 1, bigl: 1, bigL: 1, bigr: 1, bigR: 1, biglm: 1, bigrm: 1 };
  var SKIP = { displaystyle: 1, scriptstyle: 1, textstyle: 1, limits: 1, nolimits: 1, normalsize: 1,
    small: 1, large: 1, ensuremath: 1, noindent: 1, centering: 1, nonumber: 1, notag: 1,
    mathopen: 1, mathclose: 1, mathrel: 1, mathbin: 1, phantom: 1, strut: 1 };
  /* functions the symbolic core differentiates by rule */
  var KNOWN_FN = { exp: 1, log: 1, ln: 1, sin: 1, cos: 1, tan: 1, sinh: 1, cosh: 1, tanh: 1,
    abs: 1, sqrt: 1, floor: 1, ceil: 1 };
  /* anything else that takes an argument becomes an OPAQUE ATOM: its content survives as a name,
     the algebra inside it does not, and that is reported instead of multiplied out */
  var ATOMFN = { deg: 1, gcd: 1, det: 1, trace: 1, rank: 1, sign: 1, relu: 1, logistic: 1,
    sigmoid: 1, variance: 1 };
  var SETCMD = { mathcal: 1, mathbb: 1, mathfrak: 1, mathscr: 1 };
  var TEXTCMD = { text: 1, textrm: 1, mbox: 1, operatorname: 1, mathrm: 1, mathit: 1, mathsf: 1,
    mathtt: 1 };
  var AGGREGATE = { sum: "sum", prod: "prod", int: "integral", iint: "integral", oint: "integral",
    lim: "limit", limsup: "limit", liminf: "limit" };
  /* an operator whose NAME is written as an alphabet command: \mathbb{E} -> expect(...) */
  var OPERATOR = { E: "expect", Sigma: "sum_set", Pi: "prod_set" };
  function TEXTISH(n) { return TEXTCMD[n] === 1; }

  /* Which losses count as a DROPPED ATOM — meaning that did NOT survive transcription intact.
     Two different failures live here, and both cap the answer (ADR §4: `dropped_atoms > 0` forbids
     plain `optimal`):
       · notation that left the row — a swallowed prose clause, a dropped `\bar` suffix, a fused index;
       · notation re-presented as an ATOM this algebra cannot distribute — `\lVert P\rVert`, `A x`,
         `\sum_g` over an unenumerated g, a nested `\min`. The symbol is kept, the mathematics is not:
         a norm carried as `norm(P)` hides every coefficient inside it, so an optimum computed without
         that row is an optimum over a smaller feasible set than the author wrote.
     What is deliberately NOT a loss: `set-membership` (`x \in \{0,1\}` is re-presented faithfully as
     the decision's DOMAIN, which is where discreteness belongs) and sizing delimiters `\left[ \right]`.
     Before atoms were counted here, the France corpus reported `dropped_atoms: 0` on statements whose
     norms and matrix products were carried as atoms — the cap existed but never fired. */
  var DROPPED_ATOM_KINDS = {
    "set-name": 1, prose: 1, transpose: 1, differential: 1, ellipsis: 1, logic: 1,
    "unknown-command": 1, "unbalanced-brace": 1, "unbalanced-bracket": 1, "unpaired-bar": 1,
    "subscript-dropped": 1, "superscript-dropped": 1, "multi-index": 1, "dropped-char": 1,
    "annotation-dropped": 1, integral: 1, limit: 1,
    norm: 1, "matrix-product": 1, "index-set": 1, "nested-binder": 1
  };

  function braceEnd(s, i) {
    if (s.charAt(i) !== "{") return -1;
    var d = 0, j = i;
    for (; j < s.length; j++) {
      if (s.charAt(j) === "\\") { j++; continue; }
      if (s.charAt(j) === "{") d++;
      else if (s.charAt(j) === "}") { d--; if (!d) return j; }
    }
    return -1;
  }
  function cmdAt(s, i) {
    var m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
    return m ? { name: m[1], len: m[0].length, raw: m[0] } : null;
  }

  /* ======================================================= TeX -> algebra */
  /* The reader emits a RESTRICTED algebra string: identifiers `[A-Za-z][A-Za-z0-9_]*`, numerals,
     `+ - * / ^`, parentheses, relation tokens (`<= >= = < > !=`), `;` as a stretch separator and
     calls (`sum(i,lo,hi,body)`, `norm(body)`, `norm_Q(body)`, `min(…)`, `expect(…)`). Nothing else
     is emitted, so a downstream parse either succeeds on that vocabulary or the row is refused.
     Every construct that could not be expressed is flagged into the shared accumulator. */
  function Reader(src, st, keepCommas) {
    /* `\{0,1\}` and `\lbrace` are braces in the author's intent: a domain written as an escaped brace
       must read as the two-element set, or a discrete decision is solved as a continuous one. */
    this.s = str(src).replace(/\\\{/g, "{").replace(/\\\}/g, "}")
      .replace(/\\\{?lbrace\\\}?/g, "{").replace(/\\\{?rbrace\\\}?/g, "}");
    this.i = 0;
    this.depth = 0;
    /* inside a group, a call or a set, a comma separates ARGUMENTS — at top level it separates ROWS.
       Treating `\,` and a call's comma as row breaks is what turned `g(x_t,u_t)` into `g*(x_t ; u_t)`
       and cut `x_i\in\{0,1\}` into two constraints. */
    this.keepCommas = !!keepCommas;
    this.st = st || { acc: [], sets: [], atoms: Object.create(null), domains: [] };
  }
  Reader.prototype.flag = function (kind, tex, why) {
    this.st.atoms[kind] = (this.st.atoms[kind] || 0) + 1;
    this.st.acc.push({ kind: kind, tex: cut(tex, 46), why: why });
  };
  Reader.prototype.sub = function (src) { return new Reader(src, this.st, true); };
  Reader.prototype.skipSpace = function () {
    while (this.i < this.s.length && /\s/.test(this.s.charAt(this.i))) this.i++;
  };
  /* one TeX argument: a braced group, a command, an optional [..], or a single character */
  Reader.prototype.argument = function () {
    this.skipSpace();
    var c = this.s.charAt(this.i);
    /* A digit run after an unbraced script is ONE index value. Strict LaTeX takes a single token, so
       `x_10` renders as x₁·0 — but in these statements that reading is arithmetically absurd (a
       decision multiplied by zero), while the author's `x_{10}` and `x_10` are the same slot. Letters
       keep the one-token rule (`p_2t` is p₂·t, and folding it would invent a symbol `p_2t` nobody
       wrote). Only digits are greedy, and only in a script position. */
    if (c >= "0" && c <= "9") {
      var dm = /^[0-9]+/.exec(this.s.slice(this.i));
      if (dm && this.inScript) { this.i += dm[0].length; return dm[0]; }
    }
    if (c === "{") {
      var e = braceEnd(this.s, this.i);
      if (e < 0) {
        this.flag("unbalanced-brace", this.s.slice(this.i, this.i + 40), "a group opened but never closed: the remainder of the stretch was read as its argument");
        var rest = this.s.slice(this.i + 1); this.i = this.s.length; return rest;
      }
      var raw = this.s.slice(this.i + 1, e); this.i = e + 1; return raw;
    }
    if (c === "\\") { var cm = cmdAt(this.s, this.i); if (cm) { this.i += cm.len; return cm.raw; } }
    if (c === "[") {
      var cb = this.s.indexOf("]", this.i);
      if (cb > 0) { var o = this.s.slice(this.i + 1, cb); this.i = cb + 1; return o; }
    }
    if (c) { this.i++; return c; }
    return "";
  };
  /* trailing scripts `_…` / `^…`, in either order */
  Reader.prototype.scripts = function () {
    var got = null, guard = 0, was = this.inScript;
    this.inScript = true;
    while (guard++ < 6) {
      var c = this.s.charAt(this.i);
      if (c !== "_" && c !== "^") break;
      var save = this.i; this.i++;
      var raw = this.argument();
      if (raw === "") { this.i = save; break; }
      got = got || {};
      if (c === "_") got.sub = raw; else got.sup = raw;
    }
    this.inScript = was;
    return got;
  };
  /* A name followed by a bracket is either an application (`norm_Q(y_t - y_bar)`) or a product
     (`c_g\bigl(P^g_t\bigr)`, `\Phi\,\Delta P^g`). TeX gives no signal here: in math mode a space —
     including `\,` `\;` `\!` — is pure typography and is ignored, so `f (x)` and `f(x)` render
     identically and cannot be told apart by whitespace. The only real evidence is the name itself:
     a function word is applied, anything else (a coefficient, a variable, a subscripted symbol)
     multiplies. Reading it the other way turned `Phi\,\Delta P^g` into an unparsable row and
     `c_g(P^g_t)` into a call no engine can solve — both silent mis-reads of an author's row. */
  var FN_HEAD = /^(?:norm|abs|arg|max|min|sup|inf|exp|log|ln|sin|cos|tan|sinh|cosh|ceil|floor|sgn|sign|dist|penalty|cost|loss|value|indicator|positive|part|sum|prod|int|frac|sqrt|maximise|minimise|operatorname)/i;
  function looksApplied(name) {
    var n = str(name).replace(/^[^A-Za-z]*/, "");
    if (!n) return false;
    if (U.Expr && U.Expr.isKnownFunction && U.Expr.isKnownFunction(n)) return true;
    return FN_HEAD.test(n);
  }
  function lastWord(out) {
    var m = /([A-Za-z][A-Za-z0-9_]*(?:_[A-Za-z0-9]+)?)(?:\^\{[^}]*\})?$/.exec(out);
    return m ? m[1] : "";
  }
  function joinMul(out, emit) {
    if (!emit) return out;
    if (!out) return emit;
    /* a TeX spacing command left a trailing blank: it is typography, not a token, and joining on it
       silently drops the multiplication (`Phi` + " " + `Delta_P_g` reads as one unparsable name). */
    out = out.replace(/\s+$/, "");
    if (!out) return emit;
    var last = out.charAt(out.length - 1), first = emit.charAt(0);
    /* `R(a)` is a CALL — a name immediately followed by an opening bracket binds to it, and putting `*`
       there turns a function into a product that parses as a different row. `R (a)` with the TeX space
       the author wrote is the opposite reading: a product. The space is the only signal, so it is
       carried here instead of being swallowed. */
    if (first === "(" && /[A-Za-z0-9_\]\)]$/.test(out) && looksApplied(lastWord(out))) return out + emit;
    if (first === "[" && /[A-Za-z0-9_\]\)]$/.test(out) && looksApplied(lastWord(out))) return out + emit;
    if (/[0-9A-Za-z_\]\)]/.test(last) && /[0-9A-Za-z_([]/.test(first)) return out + "*" + emit;
    if (/[0-9A-Za-z_)\]]/.test(last) && /[0-9A-Za-z_([]/.test(first)) return out + "*" + emit;
    return out + emit;
  }

  /* body of an indexed operator: read until a construct that cannot continue a summand */
  Reader.prototype.summand = function () {
    var out = "", s = this.s;
    while (this.i < s.length) {
      var c = s.charAt(this.i);
      if (c === "\\") {
        var cm = cmdAt(s, this.i);
        if (cm) {
          var nm = cm.name;
          if (nm === "quad" || nm === "qquad") break;
          if (TEXTISH(nm)) {
            var save = this.i; this.i += cm.len;
            var g = this.argument(); this.i = save;
            if (ST_RE.test(g) || /^(?:st|s\.t\.)$/i.test(norm(g))) break;
          }
          if (RELATION[nm] || MULOP[nm] || nm === "in") break;
        }
      }
      if (c === "," || c === ";" || c === "=" || c === "<" || c === ">" || c === "&") break;
      var piece = this.step();
      if (piece === null) break;
      out = joinMul(out, piece);
    }
    return out;
  };

  /* one step: algebra text, "" for nothing, or null when a summand boundary is reached */
  Reader.prototype.step = function () {
    var s = this.s, c = s.charAt(this.i);
    if (!c) return null;
    if (/\s/.test(c) || c === "$") { this.i++; return ""; }
    if (c === "%") { var nl = s.indexOf("\n", this.i); this.i = nl < 0 ? s.length : nl; return ""; }
    if (c === "{") {
      var e = braceEnd(s, this.i);
      if (e < 0) { this.flag("unbalanced-brace", s.slice(this.i, this.i + 40), "a group opened but never closed; its content was kept ungrouped"); this.i++; return ""; }
      var inner = s.slice(this.i + 1, e); this.i = e + 1;
      var txt = this.sub(inner).run(null);
      return txt ? "(" + txt + ")" : "";
    }
    if (c === "}") { this.i++; return ""; }
    if (c === "(" || c === "[") {
      var close = c === "(" ? ")" : "]";
      var d = 0, j = this.i;
      this.depth++;
      for (; j < s.length; j++) {
        if (s.charAt(j) === "\\") { j++; continue; }
        if (s.charAt(j) === c) d++;
        else if (s.charAt(j) === close) { d--; if (!d) break; }
      }
      if (j >= s.length) {
        this.depth--;
        this.flag("unbalanced-bracket", s.slice(this.i, this.i + 40), "a bracket opened but never closed: the content was kept and the pairing lost (the shipped reader hits the same construct and emits a string that then fails to parse — `\\mathbb{E}\\left[\\sum_t …` becomes `S_E*[sum(t,0,24,…` with an unmatched `[`)");
        this.i++; return "";
      }
      var body = s.slice(this.i + 1, j); this.i = j + 1;
      var bt = this.sub(body).run(null);
      this.depth--;
      return bt ? "(" + bt + ")" : "";
    }
    if (c === "|") { this.i++; return this.normBody(this.s.charAt(this.i) === "|"); }
    if (c === "\\") {
      var cm2 = cmdAt(s, this.i);
      if (!cm2) { this.i++; return ""; }
      this.i += cm2.len;
      return this.command(cm2);
    }
    if (/[A-Za-z]/.test(c)) return this.word();
    if (c === "×") { this.i++; return "*"; }
    if (/[0-9.]/.test(c)) {
      var m = /^[0-9]+(?:\.[0-9]+)?(?:[eE][-+]?[0-9]+)?/.exec(s.slice(this.i));
      if (m) { this.i += m[0].length; return m[0]; }
      this.i++; return "";
    }
    if (c === "+" || c === "-" || c === "*" || c === "/" || c === "^") { this.i++; return c; }
    if (c === "·") { this.i++; return "*"; }
    if (c === "≤") { this.i++; return "<="; }
    if (c === "≥") { this.i++; return ">="; }
    if (c === "∑") { this.i++; return this.aggregate("sum"); }
    if (c === "_" || c === "^") { this.i++; return ""; }
    this.flag("dropped-char", c, "a character with no meaning in this algebra was dropped from the row");
    this.i++;
    return "";
  };

  /* a norm, scanned from just past its opening bar: `|x|`, `\|x\|`, `\bigl\|x\bigr\|` */
  Reader.prototype.normBody = function (vector) {
    var s = this.s, start = this.i - 1;
    var depth = 0, end = -1, j = this.i, closeLen = 1;
    for (; j < s.length; j++) {
      var ch = s.charAt(j);
      if (ch === "\\") {
        var cm = cmdAt(s, j);
        if (cm && (cm.name === "|" || cm.name === "\\|" || /^(?:Vert|vert|lVert|rVert|lvert|rvert)$/.test(cm.name))) {
          if (!depth) { end = j; closeLen = cm.len; /* the CLOSING delimiter decides: `\|`/`\Vert` are the
              norm spelling, `|`/`
vert` the absolute-value one */ if (/^(?:\||\\|)$/.test(cm.name) && cm.name !== "\|") vector = vector || true; break; }
        }
        if (cm) { j += cm.len - 1; continue; }
        continue;
      }
      if (ch === "(" || ch === "[" || ch === "{") depth++;
      else if (ch === ")" || ch === "]" || ch === "}") depth--;
      else if (ch === "|" && depth === 0) { end = j; closeLen = 1; break; }
    }
    if (end < 0) {
      this.flag("unpaired-bar", s.slice(start, start + 30), "a norm bar with no partner: nothing was invented for what lies inside it");
      this.i = s.length; return "";
    }
    var inner = s.slice(this.i, end);
    this.i = end + closeLen;
    if (closeLen === 1 && s.charAt(end + 1) === "|") this.i++;      /* `\left\| … \right\|` tail */
    var sc = this.scripts();
    var weight = "", power = "";
    if (sc) {
      if (sc.sub != null) {
        weight = safeIdent(lettersOf(sc.sub), "");
        if (!weight) this.flag("subscript-dropped", sc.sub, "a norm subscript that is not a name: the weighting matrix has no identifier to carry, so the norm is unweighted and that is a different objective");
      }
      if (sc.sup != null) {
        var pw = norm(sc.sup).replace(/[{}\\]/g, "");
        if (/^\d+$/.test(pw)) power = pw;
        else this.flag("superscript-dropped", sc.sup, "a norm superscript that is not an integer exponent: the power is not assumed to be 2");
      }
    }
    var body = this.sub(inner).run(null);
    if (!body) { this.flag("unpaired-bar", inner, "an empty norm: nothing between the bars, usually a sizing command whose content was lost"); return ""; }
    /* `|x|` and `\|x\|` are DIFFERENT mathematics and were being carried as one atom.
         single bars, no weight, no power -> ABSOLUTE VALUE of a scalar: `|u| <= b` is exactly
                              `u <= b AND -u <= b`, so the row splitter can carry it losslessly;
         double bars, or a subscripted weight (`\|y\|_Q`), or a power (`\|y\|^2`) -> a VECTOR/MATRIX
                              NORM: no exact LP image exists in this compiler, so it stays an atom
                              and is counted as loss.
       Measured on the corpus (520 bar delimiters in 360 problem fragments): the France storage nodes
       write `|u^{ch}_t| <= \bar u` (106) and the AC-OPF nodes write `|P_{ij}| <= \bar P_{ij}` (32) —
       both scalar absolute values that the old reader refused as opaque norms, which is why 106
       solvable-looking LP statements came out `unknown`. The MPC nodes write
       `\|y_t - \bar y\|^{2}_{Q}` (32), a genuine weighted squared norm, which stays refused. */
    var isAbs = !vector && !weight && !power;
    var name = isAbs ? "abs" : (weight ? "norm_" + weight : "norm");
    if (isAbs) {
      this.flag("absolute-value", "|" + cut(inner, 22) + "|", "single bars around a scalar are read as abs(body): where the row is `abs(x) <= b` it is split into the two exact linear rows x <= b and -x <= b, and where it is not (a norm inside an objective, or on the loose side of a bound) the row is refused");
    } else {
      this.flag("norm", "|" + cut(inner, 22) + "|", "the norm bars are KEPT as " + name + "(body): the algebra inside is not distributed, so a decision inside it is not differentiable here and the row is not affine");
    }
    var out = name + "(" + body + ")";
    if (power && power !== "1") out = "(" + out + ")^" + power;
    return out;
  };

  /* an identifier and its scripts */
  Reader.prototype.word = function () {
    var s = this.s;
    var wm = /^[A-Za-z]+/.exec(s.slice(this.i));
    var name = wm ? wm[0] : s.charAt(this.i);
    this.i += wm ? wm[0].length : 1;
    var sc = this.scripts();
    var out = sc ? this.applyScript(name, sc) : name;
    /* juxtaposition WITHOUT a separator is a matrix product, not a scalar one: `Ax_t`, `Bu_t`,
       `Ed_t` are A·x, B·u, E·d. Splitting them into `A*x_t` needs the dimensions of A, which the
       statement does not give, and fusing them into one name invents a symbol the author never
       wrote. So the construct is recorded and the row it lives in will be refused. */
    /* `Ax_t`, `Bu_t`, `Ed_t`: an uppercase letter glued to a lowercase word is a MATRIX times a
       vector, not one symbol. Emitting the product keeps both names (so the reader can say which
       matrix is missing) and records the construct; emitting `Ax_t` as one identifier would invent a
       symbol the author never wrote and hide a dimension that is not given. */
    var mg = /^([A-Z])([a-z][A-Za-z0-9_]*)$/.exec(name);
    if (mg) {
      this.flag("matrix-product", name, "a one-letter matrix times a vector (`" + name + "` = " + mg[1] + "·" + mg[2] + "): no entry of " + mg[1] + " is given, so the product cannot become a scalar coefficient");
      name = mg[1] + "*" + mg[2];
      out = sc ? this.applyScript(name, sc) : name;
    }
    return out;
  };
  Reader.prototype.applyScript = function (name, sc) {
    var out = name;
    if (sc.sub != null) {
      var sub = this.scriptPart(sc.sub, "sub");
      if (sub.name) out = out + "_" + sub.name;
    }
    if (sc.sup != null) {
      var sup = this.scriptPart(sc.sup, "sup");
      if (sup.power != null) out = out + "^" + sup.power;
      else if (sup.name) out = out + "_" + sup.name;
    }
    return out;
  };
  /* how a script is read: part of the NAME, a POWER, or a recorded loss */
  Reader.prototype.scriptPart = function (raw, where) {
    var t = norm(raw).replace(/[{}]/g, "");
    if (!t) return {};
    if (/^[A-Za-z][A-Za-z0-9_]*$/.test(t)) return { name: t };
    if (/^[0-9]+$/.test(t)) return where === "sup" ? { power: t } : { name: t };
    if (/,/.test(t)) {
      var mi = safeIdent(lettersOf(t), t);
      this.flag("multi-index", t, "a multi-index slot (`x_{" + cut(t, 16) + "}`) is folded into the one name `" + mi + "`: the second index is a slot dimension the statement never enumerates, so the problem is one row per (i,t) and this compile cannot size it");
      return { name: mi };
    }
    if (/\\in/.test(t) || /^[A-Za-z0-9_]+\s+in\s+/.test(t)) {
      var setm = /^([A-Za-z0-9_]+)\s*(?:\\in|in)\s*(.+)$/.exec(t);
      var setn = setm ? safeIdent(lettersOf(setm[2]), setm[2]) : safeIdent(lettersOf(t), t);
      this.flag("set-membership", t, "an index written as a set membership: the set `" + setn + "` is declared, not enumerated");
      this.st.domains.push({ index: setm ? setm[1] : "", set: setn, raw: cut(t, 30), kind: "membership" });
      return {};
    }
    if (/[<>]/.test(t) || /=/.test(t)) {
      this.flag(where === "sup" ? "superscript-dropped" : "subscript-dropped", t, "a script carrying a whole relation (a bound written inside a subscript); it was kept out of the name and listed here instead of being turned into a row");
      return {};
    }
    var letters = lettersOf(t);
    if (letters && /^[A-Za-z][A-Za-z0-9_]*$/.test(letters)) return { name: letters };
    this.flag(where === "sup" ? "superscript-dropped" : "subscript-dropped", t, "a " + where + "script that is neither a name nor an integer power; it was dropped from the identifier, so the symbol it qualified is not the symbol the author named");
    return {};
  };

  /* an identifier produced by a command still owns the scripts that FOLLOW it: `\underline{SOC}_i`
     names SOC_under_i, not SOC_under multiplied by i. The shipped reader emits `SO*C_i*(T_dep_i)` for
     `SOC_i(T^{dep}_i)\ge\SOC_i` — letters fused into a PRODUCT that then parses, a fabricated row
     rather than a loss, and the worst class of failure this compiler exists to prevent. */
  Reader.prototype.named = function (text) {
    var sc = this.scripts();
    if (!sc || !text) return text;
    var out = text;
    if (sc.sub != null) { var a = this.scriptPart(sc.sub, "sub"); if (a.name) out = out + "_" + a.name; }
    if (sc.sup != null) { var b = this.scriptPart(sc.sup, "sup"); if (b.power != null) out = out + "^" + b.power; else if (b.name) out = out + "_" + b.name; }
    return out;
  };

  Reader.prototype.command = function (cm) {
    var n = cm.name;
    /* an escaped non-letter is punctuation, not a lost symbol: `\ ` a space, `\|` a norm bar, `\%` a
       percent sign. Treating `\ ` as a loss is part of what made an objective come out `0*(…)`. */
    if (!/^[A-Za-z]+$/.test(n)) {
      /* escaped punctuation is notation, not a lost symbol: `\ ` is a space, `\|` a norm bar,
         `\[` `\]` literal delimiters around an argument that is carried anyway. Reading `\ ` as a
         loss is part of what made an objective come out `0*(…)`. */
      if (n === " " || n === "," || n === ";" || n === ":" || n === "!" || n === "_" || n === "^") return " ";
      if (n === "|" || n === "\\|") return this.normBody(n === "\\|");
      if (n === "[" || n === "]" || n === "(" || n === ")" || n === "{" || n === "}" || n === ".") return "";
      this.flag("dropped-char", cm.raw, "an escaped character this algebra has no token for: its content is lost, not re-presented");
      return "";
    }
    /* `\arg\min_x`: the \arg belongs to the binder that follows it */
    if (n === "arg") {
      var sa = this.i;
      this.skipSpace();
      var ac = cmdAt(this.s, this.i);
      if (ac && /^(?:min|max)$/.test(ac.name)) { this.i += ac.len; return this.pointwise(ac.name); }
      this.i = sa;
      this.flag("logic", "\\arg", "an \\arg that is not min or max: no rule for it, and none invented");
      return "";
    }
    /* a binder the splitter left behind is POINTWISE (`\min(a,b)`) or NESTED (`\min_{y_s}…`). Neither
     may be multiplied into the expression, and neither is dropped. */
    if (/^(?:min|max|sup|inf)$/.test(n)) return this.pointwise(n);
    if (GREEK[n]) return this.named(this.greek(GREEK[n]));
    if (n === "|" || n === "\\\\|") return this.normBody(n === "\\|");
    /* LaTeX distinguishes the two: `\lvert x \rvert` is |x| (a scalar absolute value) and
       `\lVert x \rVert` is ‖x‖ (a vector/matrix norm). Mapping both to one atom would turn an
       exactly linearizable row into a refused one. `\Vert`/`\vert` are the plain-text spellings of
       the same pair. */
    if (/^(?:lvert|rvert|vert)$/.test(n)) return this.normBody(n === "vert");
    if (/^(?:lVert|rVert|Vert)$/.test(n)) return this.normBody(true);
    if (n === "mid" || n === "parallel") return "|";
    if (n === "mathstrut" || n === "mathnormal") return "";
    if (RELATION[n]) { this.skipSpace(); return " " + RELATION[n] + " "; }
    if (MULOP[n]) return " " + MULOP[n] + " ";
    if (n === "div") return "/";
    if (n === "pm" || n === "mp") return "+";
    if (/^(?:cdots|ldots|dots|vdots|ddots)$/.test(n)) {
      this.flag("ellipsis", n, "an ellipsis stands for an unlisted number of terms: the row is a pattern, not a finite relation, so it is not counted as read");
      return "";
    }
    if (n === "in") {
      var rhs = this.argument();
      /* `\{0,1\}` names a two-element set; a safeIdent of it would read `0_1` and the domain check
         would miss, so a discrete decision would be solved as a continuous one. */
      var idn = /\b0\s*,\s*1\b/.test(norm(rhs)) ? "0,1" : (safeIdent(lettersOf(rhs) || rhs, "set"));
      this.flag("set-membership", "in " + rhs, "a domain written as set membership is carried as a declared domain for that decision, not as a row (an algebra has no membership operator)");
      this.st.domains.push({ index: "", set: idn, raw: cut("in " + rhs, 30), kind: "membership" });
      return " in " + idn + " ";
    }
    if (/^(?:forall|exists|nexists)$/.test(n)) {
      this.flag("logic", "\\" + n, "a logical quantifier: the row is asserted over an index the statement does not list");
      return "";
    }
    if (/^(?:nabla|partial)$/.test(n)) {
      this.flag("differential", "\\" + n, "a differential operator, not a product");
      return "";
    }
    if (/^(?:cup|cap|subset|subseteq|supset|supseteq|emptyset|union|intersect)$/.test(n)) {
      this.flag("set-name", "\\" + n, "a set operation on index sets, not an arithmetic operation on numbers");
      return "";
    }
    if (n === "setminus") { this.flag("set-name", n, "a set difference; read as subtraction of index sets, which is not a numeric row"); return "-"; }
    if (/^(?:wedge|vee|land|lor|neg|lnot|implies|iff|Rightarrow|rightarrow|leftrightarrow|mapsto|to)$/.test(n)) {
      this.flag("logic", "\\" + n, "a logical or arrow token inside a numeric row");
      return "";
    }
    if (SIZING[n]) {
      /* the sizing command is dropped; the bar it sizes is KEPT (ADR §3.1) */
      var save = this.i;
      this.skipSpace();
      var nc = this.s.charAt(this.i);
      if (nc === "|") { var dbl = this.s.charAt(this.i) === "|"; this.i++; return this.normBody(dbl); }
      if (nc === "\\") {
        var cg = cmdAt(this.s, this.i);
        if (cg && (cg.name === "|" || cg.name === "\\|" || /^(?:Vert|vert|lVert|rVert|lvert|rvert)$/.test(cg.name))) {
          this.i += cg.len;
          return this.normBody(/^(?:Vert|vert|lVert|rVert|\\|)$/.test(cg.name));
        }
      }
      this.i = save;
      return "";
    }
    if (n === "left" || n === "right" || n === "middle") {
      this.skipSpace();
      var dc = this.s.charAt(this.i);
      var delim = dc;
      if (dc === "\\") { var cmg = cmdAt(this.s, this.i); delim = cmg ? cmg.name : ""; if (cmg) this.i += cmg.len; }
      else if (dc) this.i++;
      if (delim === "|" || delim === "\\|") return this.normBody(delim === "\\|");
      /* `\left[` `\right]` are sizing delimiters around a group this reader already carries: they hold
         no symbol, so dropping them is not a loss and must not inflate dropped_atoms */
      return "";
    }
    if (SKIP[n]) return "";
    if (n === "quad" || n === "qquad") return " ; ";
    if (n === "hspace" || n === "hfill" || n === "kern") { this.argument(); return " "; }
    if (TEXTISH(n)) {
      var g = this.argument();
      var t = norm(g);
      if (ST_RE.test(t)) return " @ ";
      if (/^(?:if|otherwise|else|where|and|or|for|with|given|when)$/.test(t.toLowerCase())) {
        this.flag("prose", t, "a prose connective inside a formula: the row is conditional and the condition is not algebra");
        return " ; ";
      }
      var idt = lettersOf(t);
      if (t && !/[A-Za-z]/.test(t)) return "";
      /* `\text{and takes}` is two words of prose, not one identifier. lettersOf erases the space, so a
         word-count test has to run on the ORIGINAL text: folding the phrase into `andtakes` manufactured
         a quantity the author never named, and the row then read as a real constraint on it. */
      if (/\S\s+\S/.test(t)) {
        this.flag("prose", t, "several words of prose inside a formula: no single quantity answers to that phrase, so nothing is named for it");
        return "";
      }
      if (idt && /^[A-Za-z][A-Za-z0-9_]*$/.test(idt) && t.length <= 16) return this.named(idt);
      this.flag("prose", t || g, "text inside a formula was dropped: it carries meaning the row does not survive without");
      return "";
    }
    if (SETCMD[n]) {
      var gs = this.argument();
      var nm = safeIdent(lettersOf(gs) || gs, "set");
      if (OPERATOR[nm]) {
        /* `\mathbb{E}[ … ]` is an operator, not a set: the bracket that follows is its argument */
        this.flag("unknown-command", "\\mathbb{" + nm + "}", "an expectation is carried as the atom expect(...): a scenario-weighted objective is not a numeric row until the scenarios and their probabilities are listed");
        return this.expectArg();
      }
      this.flag("set-name", "\\" + n + "{" + cut(gs, 12) + "}", "a named set is carried as the identifier `" + nm + "`: its members are not enumerated by the statement, so any sum over it stays one atom");
      /* ЗАПИСЬ МНОЖЕСТВА. Имя множества — не величина: `\mathcal S` не имеет числа, и требовать
         его как параметра — категориальная ошибка (множество перечисляется или не перечисляется).
         Реестр читается collectParameters, чтобы множество не могло стать «не связанным числом». */
      if (this.st && this.st.sets && this.st.sets.indexOf(nm) < 0) this.st.sets.push(nm);
      return this.named(nm);
    }
    if (/^(?:overbrace|underbrace|overset|underset|stackrel)$/.test(n)) {
      var inr = this.argument(); this.argument();
      this.flag("annotation-dropped", n, "a layout/annotation wrapper: its content is kept, the annotation is not");
      return this.sub(inr).run(null);
    }
    if (ACCENT[n]) {
      var ga = this.argument();
      var inner2 = this.sub(ga).run(null);
      var base = lettersOf(ga);
      if (isIdent(base)) return this.named(base + ACCENT[n]);
      this.flag("unknown-command", "\\" + n, "an accent on something that is not a single name: the content `" + cut(inner2, 20) + "` was kept but the accent suffix was lost, so it names a different symbol than the author wrote");
      return inner2;
    }
    if (AGGREGATE[n]) return this.aggregate(n);
    if (/^(?:frac|dfrac|tfrac|cfrac)$/.test(n)) {
      var nu = this.argument(), de = this.argument();
      return "((" + this.sub(nu).run(null) + ")/(" + this.sub(de).run(null) + "))";
    }
    if (n === "sqrt") {
      var br = this.argument();
      return "sqrt(" + this.sub(br).run(null) + ")";
    }
    if (n === "top" || n === "transpose" || n === "dagger") {
      this.flag("transpose", "\\" + n, "a transposed product (cᵀx): projecting it onto scalar decisions needs the entries of both vectors, which the statement does not give, so no coefficient was invented for it");
      return "";
    }
    if (KNOWN_FN[n]) {
      var ka = this.argument();
      return n + "(" + this.sub(ka).run(null) + ")";
    }
    if (ATOMFN[n]) {
      var aa = this.argument();
      this.flag("unknown-command", "\\" + n, "an operator with no rule here is carried as " + n + "(arg): the names inside it survive, the row is not differentiable");
      return n + "(" + this.sub(aa).run(null) + ")";
    }
    this.flag("unknown-command", cm.raw, "a command this compiler has no rule for; it was dropped from the expression and is listed here so the loss stays visible");
    return "";
  };
  /* `\mathbb{E}[ body ]` or `\mathbb{E}\left[ … \right]` */
  Reader.prototype.expectArg = function () {
    this.skipSpace();
    var save = this.i;
    var cm = cmdAt(this.s, this.i);
    if (cm && cm.name === "left") this.i += cm.len;
    this.skipSpace();
    var c = this.s.charAt(this.i);
    if (c === "[" || c === "(") {
      var close = c === "[" ? "]" : ")";
      var d = 0, j = this.i;
      for (; j < this.s.length; j++) {
        if (this.s.charAt(j) === "\\") { j++; continue; }
        if (this.s.charAt(j) === c) d++;
        else if (this.s.charAt(j) === close) { d--; if (!d) break; }
      }
      if (j < this.s.length) {
        var inner = this.s.slice(this.i + 1, j);
        this.i = j + 1;
        var cmr = cmdAt(this.s, this.i);
        if (cmr && /^(?:right|middle)$/.test(cmr.name)) {
          this.i += cmr.len; this.skipSpace();
          var rc = this.s.charAt(this.i), rcm = cmdAt(this.s, this.i);
          if (rc === "]" || rc === ")") this.i++;
          else if (rcm && /^(?:[\]\)]|rangle|greater|rsquare|brack)$/.test(rcm.name)) this.i += rcm.len;
          else if (rcm && rcm.name.length === 1) this.i += rcm.len;
        }
        return "expect(" + this.sub(inner).run(null) + ")";
      }
      this.flag("unbalanced-bracket", this.s.slice(save, save + 40), "an expectation whose bracket never closes: the body below is carried, the expectation is not");
      this.i = save;
      return "";
    }
    /* `\mathbb{E}` with no bracket: the operator attaches to the next factor */
    this.i = save;
    var one = this.step();
    return "expect(" + (one || "") + ")";
  };

  /* `\min(a,b)` is a pointwise operator; `\min_{y_s} q^Ty_s` inside a row is a NESTED program. Both are
     carried as one atom so the names inside survive, and both are reported: a row containing either is
     not linear and is never counted as read. The inner program is listed in integrity.nested because
     replacing it with its own constraints would invent a decision the author kept inside the objective. */
  Reader.prototype.pointwise = function (name) {
    this.skipSpace();
    var hasB = this.s.charAt(this.i) === "_";
    var group = hasB ? readGroupOrToken(this.s, this.i + 1) : { raw: "", next: this.i };
    var g = norm(group.raw);
    this.i = group.next;
    this.skipSpace();
    var body = this.argument();
    var inner = this.sub(body).run(null);
    if (hasB && !g) this.flag("empty-operand", "\\" + name + "_", "a binder with no group: the statement optimises but never names what it optimises over");
    if (hasB) {
      this.st.nested = (this.st.nested || []).concat([cut("\\" + name + (g ? "_{" + g + "}" : "") + " " + body, 120)]);
      this.flag("nested-binder", "\\" + name + (g ? "_{" + cut(g, 14) + "}" : ""), "a " + name + " with a binder inside a row: an optimisation nested in this one. Carried as the atom " + name + "(…); the inner program is listed in integrity.nested and the row is refused");
      return name + "(" + inner + ")";
    }
    this.flag("unknown-command", "\\" + name, "a pointwise " + name + ": carried as " + name + "(arg), so the names inside survive and the row is not differentiable");
    return name + "(" + inner + ")";
  };

  /* `\Delta P^g` is ONE symbol (ΔP, superscript g), not Δ multiplied by P: TeX convention. Fusing the
     letters is what makes the binder family match the row family, and the shipped reader's failure to
     do it is what produced `SO*C_i*(T_dep_i)`. A greek letter followed by a Latin word with no operator
     between them is therefore one name — unless an explicit `*`/`\cdot` separates them, which the
     caller has already emitted as "* ". */
  Reader.prototype.greek = function (name) {
    var s = this.s, j = this.i, peek = /^\s*([A-Za-z][A-Za-z0-9_]{0,12})/.exec(s.slice(j));
    if (peek && /[A-Z]/.test(peek[1].charAt(0))) {
      /* `\Delta P` / `\lambda u` — a Greek symbol qualifying a Latin one is a single quantity */
      this.i = j + peek[0].length;
      return name + "_" + peek[1];
    }
    return name;
  };

  /* an indexed operator: the four claims TeX makes about an index set are not one object */
  Reader.prototype.aggregate = function (name) {
    var sc = this.scripts() || {};
    var sub = sc.sub != null ? norm(sc.sub) : "";
    var sup = sc.sup != null ? norm(sc.sup) : "";
    var set = this.readIndex(sub, sup);
    var body = this.summand();
    if (!body) {
      this.flag("empty-operand", "\\" + name + (sub ? "_" + sub : ""), "an indexed operator with no readable summand: the row states nothing about what is being added");
      return "";
    }
    if (set.kind === "unbounded" || set.kind === "opaque" || set.kind === "upper-only") {
      this.flag("index-set", "\\" + name + (sub ? "_" + sub : "") + (sup ? "^" + sup : ""), "the " + name + " has no readable index set (" + (set.needs || "bounds missing") + "). It is kept as ONE atom over the names in its body instead of being expanded over a bound this compiler would have to invent: the shipped reader turns every such sum into 0…24, which optimises over a cardinality nobody wrote");
    }
    var agg = AGGREGATE[name] || "sum";
    if (agg === "prod") return "prod(" + (set.index || "?") + ", " + (set.lo || "UNSET") + ", " + (set.hi || "UNSET") + ", " + body + ")";
    if (agg === "integral" || agg === "limit") {
      this.flag(agg, "\\" + name, "a " + agg + " is carried as an atom; nothing here integrates or takes limits, so the row it lives in is not a numeric constraint");
      return agg + "(" + (set.index || "?") + ", " + body + ")";
    }
    return "sum(" + (set.index || "?") + ", " + (set.lo || "UNSET") + ", " + (set.hi || "UNSET") + ", " + body + ")";
  };
  Reader.prototype.readIndex = function (sub, sup) {
    var e = { raw: cut(sub || sup, 30), index: "", kind: "unbounded", lo: "", hi: "", needs: "an explicit index set" };
    if (!sub) {
      if (sup) { e.kind = "upper-only"; e.hi = sup; e.needs = "a lower bound to go with `" + cut(sup, 12) + "`"; }
      else e.needs = "the enumeration of the summed index";
      this.st.sets.push(e);
      return e;
    }
    var setm = /^([A-Za-z0-9_]+)\s*(?:\\in|in)\s*(.+)$/.exec(sub);
    var rng = /^([A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(sub);
    if (setm) {
      e.index = setm[1]; e.kind = "set"; e.hi = norm(setm[2]) + (sup ? " ≤ " + sup : "");
      e.needs = "the members of `" + safeIdent(lettersOf(setm[2]), setm[2]) + "`";
    } else if (rng) {
      e.index = rng[1];
      var parts = norm(rng[2]).split(/\s*(?:\.\.|\\to|->|\bto\b)\s*/);
      e.lo = parts[0] || "";
      e.hi = parts.length > 1 ? parts[parts.length - 1] : (sup || "");
      e.kind = e.hi ? "range" : "single";
      if (!e.hi) e.needs = "an upper bound for `" + e.index + "`";
      else if (!/^[-0-9.]+$/.test(e.lo) || !/^[-0-9.]+$/.test(e.hi)) e.needs = "a numeric value for the bound(s) of `" + e.index + "`";
    } else if (/^[A-Za-z][A-Za-z0-9_]*$/.test(sub)) {
      e.index = sub; e.kind = "named"; e.hi = sup; e.needs = "how many members `" + sub + "` has";
    } else if (/,/.test(sub)) {
      e.index = safeIdent(lettersOf(sub), sub); e.kind = "multi"; e.needs = "the product of the index sets `" + cut(sub, 18) + "`";
    } else {
      e.index = safeIdent(lettersOf(sub), sub); e.kind = "opaque"; e.needs = "an index bound readable as i=lo..hi or i\\in S";
    }
    this.st.sets.push(e);
    return e;
  };

  Reader.prototype.run = function (stop) {
    var out = "";
    while (this.i < this.s.length) {
      var c = this.s.charAt(this.i);
      if (stop && c === stop) break;
      if (c === "," || c === ";" || c === "&") {
        this.i++;
        if (this.keepCommas) { out = out ? out + ", " : out; continue; }
        out = out ? out + " ; " : out;
        continue;
      }
      if (c === "=" || c === "<" || c === ">") { out = (out ? out + " " : "") + this.relation() + " "; continue; }
      /* A space in TeX math mode is typography, not structure: it is skipped, and whether a bracket
         after a name means application or multiplication is decided by the NAME (see joinMul). */
      var gap = false;
      while (/\s/.test(this.s.charAt(this.i))) { this.i++; gap = true; }
      if (this.i >= this.s.length) break;
      if (gap && /[=<>/]/.test(this.s.charAt(this.i))) continue;
      if (gap && this.s.charAt(this.i) === "!") { this.i++; continue; }
      if (gap && this.s.charAt(this.i) === ".") { this.i++; continue; }
      var piece = this.step();
      if (piece === null) continue;
      out = joinMul(out, piece);
    }
    return norm(out);
  };
  Reader.prototype.relation = function () {
    var s = this.s, i = this.i, c = s.charAt(i);
    if (c === "=") { if (s.charAt(i + 1) === "=") { this.i += 2; return "=="; } this.i++; return "="; }
    if (c === "<") {
      if (s.charAt(i + 1) === "=") { if (s.charAt(i + 2) === ">") { this.i += 3; return "in"; } this.i += 2; return "<="; }
      this.i++; return "<";
    }
    if (c === ">") { if (s.charAt(i + 1) === "=") { this.i += 2; return ">="; } this.i++; return ">"; }
    this.i++; return "=";
  };

  function toAlgebra(tex) {
    var st = { acc: [], sets: [], atoms: Object.create(null), domains: [] };
    var src = str(tex).replace(/\\\\/g, " ; ");
    var txt = new Reader(src, st).run(null);
    return { expr: txt, acc: st.acc, sets: st.sets, atoms: st.atoms, domains: st.domains };
  }

  /* ======================================================= statement structure */
  /* TeX-level split into pieces at BOTH brace and parenthesis depth. `Q(x,s)=\min_{y_s}…` has to stay
     ONE piece — a comma inside a call is not a row separator (the shipped fragmenter splits it and the
     France P0 bank gains rows whose left side is the single letter `s`) — while `, \quad` between two
     constraints is a separator. */
  function texPieces(tex) {
    var s = norm(str(tex)), out = [], buf = "", bd = 0, pd = 0, i = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === "\\") {
        var cm = cmdAt(s, i);
        if (!cm) { buf += c; i++; continue; }
        if (bd === 0 && pd === 0 && (cm.name === "quad" || cm.name === "qquad")) {
          if (norm(buf)) out.push(norm(buf));
          buf = ""; i += cm.len; continue;
        }
        /* `\{` is a brace the author typed and must open a group: without it `x_i\in\{0,1\}` splits on
           the comma INSIDE the set, and one domain becomes two bogus constraints */
        if (cm.name === "{") bd++;
        else if (cm.name === "}") bd = Math.max(0, bd - 1);
        /* a whole command is one token: `\,` is a thin space, not a row separator, and breaking on
           it is what cut `\sum_{s\in\mathcal S}p_s\,Q(x,s)` into three pieces */
        buf += cm.raw; i += cm.len; continue;
      }
      if (c === "{") bd++;
      else if (c === "}") bd = Math.max(0, bd - 1);
      else if (c === "(" || c === "[") pd++;
      else if (c === ")" || c === "]") pd = Math.max(0, pd - 1);
      if (bd === 0 && pd === 0 && (c === "," || c === ";" || c === "&")) {
        if (norm(buf)) out.push(norm(buf));
        buf = ""; i++; continue;
      }
      buf += c; i++;
    }
    if (norm(buf)) out.push(norm(buf));
    return out;
  }

  /* positions of every structural `s.t.` marker, brace-aware. The marker may only live at depth 0 and
     either bare (`s.t.`) or inside a TEXT command (`\text{s.t.}`, `\textrm{subject to}`), never inside
     an arbitrary group — otherwise a constraint that quotes the phrase would split the statement.
     `s.t.` matched BARE is what keeps `\ast_{g}` from reading as `s . t`: the pattern needs the
     `s` at a word boundary and the two dots. */
  function stPositions(tex) {
    var s = str(tex), out = [], i = 0, depth = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === "{") { depth++; i++; continue; }
      if (c === "}") { depth = Math.max(0, depth - 1); i++; continue; }
      if (c === "\\") {
        var cm = cmdAt(s, i);
        if (!cm) { i++; continue; }
        if (depth === 0 && TEXTISH(cm.name)) {
          var close = braceEnd(s, i + cm.len);
          if (close > 0) {
            var arg = s.slice(i + cm.len + 1, close);
            if (/^\s*(?:s\.?\s*t\.?|subject\s+to|such\s+that)\s*$/i.test(arg)) out.push({ at: i, len: close + 1 - i });
          }
        }
        i += cm.len; continue;
      }
      if (depth === 0) {
        var rest = s.slice(i);
        var bare = /^\bs\.\s*t\.(?![A-Za-z])/i.exec(rest) || /^\bsubject\s+to\b/i.exec(rest) || /^\bsuch\s+that\b/i.exec(rest);
        if (bare) { out.push({ at: i, len: bare[0].length }); i += bare[0].length; continue; }
      }
      i++;
    }
    return out;
  }

  /* The group after a binder names the decision vector, and it is folded the SAME WAY the row converter
     folds it: `\min_{\{p_{i,t}\}}` over rows in `p_{i,t}` must yield the identical identifier, or a
     decision and its own constraint disagree about what exists. Splitting is comma-aware at brace depth,
     so `p_{i,t}` stays one multi-index name instead of becoming two decisions `p_i` and `t`. */
  function binderNames(raw) {
    var out = [], s = norm(str(raw));
    s = s.replace(/\\(?:mathrm|mathbf|boldsymbol|mathit|text)\s*\{\s*([A-Za-z0-9]+)\s*\}/g, "$1");
    s = s.replace(/\\([{}])/g, "$1");
    /* A subscript on the binder name is read the way the ROW converter reads the same construct, or the
       decision and its own constraint disagree about what exists: `p_{i,t}` folds to `p_it` exactly as a
       row folds it, while `u_{0|T}` names a HORIZON — reading it as `u_0` would give the value at t=0, a
       different quantity from the vector over t = 0..T — so the label after the bar drops and the family
       stays `u`. */
    s = s.replace(/_\{([^{}]*)\}/g, function (m0, g) {
      if (/\|/.test(g)) return "";
      /* BRACES ARE KEPT ON PURPOSE, and this was the defect that made every multi-index decision in the
         atlas invisible to its own rows. Dropping them turned `P_{ij}` into the flat text `P_ij`, which the
         Reader then re-split as `P` subscript `i` juxtaposed with `j` — producing the name `P_i_j`. The rows
         of the very same statement go through the braced path and yield `P_ij`. Two spellings of one symbol:
         `decisionHit` never matched, so 244 France bounds `|P_ij| <= \bar P_ij`, `u_ch <= \bar u` were
         refused `no-decision`, and the compiler blamed the author for writing `\min_x`. The binder group is
         therefore handed to the same script reader as a row subscript, with only the commas and spaces
         folded away — never re-rendered as flat text. */
      return "_{" + norm(g).replace(/[\s,]/g, "") + "}";
    });
    s = s.replace(/\|\s*[A-Za-z0-9.]+/g, "");
    braceSplit(s).forEach(function (part) {
      var t = norm(part);
      if (!t) return;
      var dm = /^([^]+?)\s*(?:\\in|\bin\b)\s*([^]+)$/.exec(t);
      var head = dm ? dm[1] : t;
      var name = new Reader(head, { acc: [], sets: [], atoms: Object.create(null), domains: [], nested: [] }, true).run(null) || "";
      /* a group wrapper `(...)` is the set brace the author wrote, not a call: peel it BEFORE dropping
         arguments, or `{p_{i,t}}` reads as an argument list and the decision disappears */
      name = name.replace(/^[(\[]+|[)\]]+$/g, "");
      name = name.replace(/\([^()]*\)/g, "");
      name = safeIdent(name.replace(/\^/g, ""), "");
      if (!name) return;
      out.push({ name: name, tex: cut(t, 60), domain_tex: dm ? norm(dm[2]) : "" });
    });
    return out;
  }
  /* split on commas at brace depth 0: a multi-index comma belongs to the name, not to the list */
  function braceSplit(s) {
    var arr = [], buf = "", depth = 0, i = 0, t = str(s);
    while (i < t.length) {
      var c = t.charAt(i);
      if (c === "\\" && /[A-Za-z]/.test(t.charAt(i + 1) || "")) { buf += c + t.charAt(i + 1); i += 2; continue; }
      if (c === "{") depth++;
      else if (c === "}") depth = Math.max(0, depth - 1);
      if (depth === 0 && (c === "," || c === ";")) { arr.push(buf); buf = ""; i++; continue; }
      if (depth === 0 && /^\band\b/i.test(t.slice(i))) { arr.push(buf); buf = ""; i += 3; continue; }
      buf += c; i++;
    }
    arr.push(buf);
    return arr.map(function (x) { return norm(x); }).filter(function (x) { return x.length; });
  }

  /* A decision statement does exactly two things: name the choice (its binder) and bound the admissible
     set (everything after `s.t.`). Both are found on the TeX, BEFORE conversion — converting first is what
     turns `\min_x f` into a pointwise `min(f)` call, and that call is the fabrication ADR §5 names: 216
     rows of the France bank begin `0*` for exactly this reason. */
  function splitStatement(tex) {
    var s = norm(str(tex));
    var marks = stPositions(s);
    var head = marks.length ? s.slice(0, marks[0].at) : s;
    var tail = marks.length ? s.slice(marks[marks.length - 1].at + marks[marks.length - 1].len) : "";
    var nested = [];
    /* more than one `s.t.` = programs nested on one line. The stretch between marker k-1 and marker k
       belongs to the INNER problem, so it is set aside rather than appended to this feasible set. */
    for (var k = 1; k < marks.length; k++) {
      nested.push(cut(s.slice(marks[k - 1].at + marks[k - 1].len, marks[k].at), 150));
    }
    var hp = texPieces(head);
    var binder = null, bIdx = -1;
    for (var p = 0; p < hp.length && !binder; p++) {
      var from = 0, b;
      while ((b = binderAt(hp[p], from))) {
        if (!b.bare) { binder = b; bIdx = p; break; }
        from = b.at + Math.max(1, b.len);
      }
    }
    /* No subscripted binder, but the statement was recognised as a problem: then a LEADING bare
       `\min`/`\max` is the goal and the author simply never named the vector. Take it as the binder so
       the compile proceeds far enough to report `binder-no-group` on the decision list, rather than
       silently producing an empty objective. Only a leading one — mid-statement occurrences are values
       of an inner program (`q_{min}`, `\lambda=\arg\min`). */
    if (!binder && BARE_BINDER.test(head)) {
      var b0 = binderAt(head, 0);
      if (b0) { binder = b0; bIdx = 0; }
    }
    var pre = binder ? hp.slice(0, bIdx) : hp.slice();
    var objTex = binder ? norm(hp[bIdx].slice(binder.at + binder.len)) : "";
    var rest = binder ? hp.slice(bIdx + 1) : [];
    /* a piece whose right side carries a binder is a NESTED program: `Q(x,s)=\min_{y_s} q_s^Ty_s`
       declares a second optimisation. Reading its y_s as a top-level decision is what gave the France P0
       two decisions and an optimum of 0 for a problem whose recourse term was never modelled. */
    var definitions = [];
    pre.concat(rest).forEach(function (piece) {
      var b2 = binderAt(piece, 0);
      var eq = piece.indexOf("=");
      if (b2 && !b2.bare && eq >= 0 && eq < b2.at) { nested.push(cut(piece, 150)); return; }
      definitions.push(piece);
    });
    var constraints = [];
    texPieces(tail).forEach(function (piece) {
      var b3 = binderAt(piece, 0);
      if (b3 && !b3.bare) { nested.push(cut(piece, 150)); return; }   /* a program inside a constraint */
      constraints.push(piece);
    });
    var direction = binder ? (/max|sup/.test(binder.dir) ? "maximise" : "minimise") : "";
    return {
      ok: true, direction: direction, binder: binder, objectiveTex: objTex,
      definitions: definitions, constraints: constraints, nested: nested,
      markers: marks.length, head: head, tail: tail, tex: s,
      binder_group: binder ? binder.group : "", binder_bare: binder ? !!binder.bare : false
    };
  }

  /* =================================================== row structure helpers */
  /* depth-aware split on a separator token */
  function splitOn(text, sep) {
    var out = [], buf = "", depth = 0, i = 0, s = str(text);
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
      if (depth === 0 && c === sep) { out.push(buf); buf = ""; i++; continue; }
      buf += c; i++;
    }
    out.push(buf);
    return out.map(function (x) { return norm(x); }).filter(function (x) { return x.length; });
  }
  /* find top-level relation tokens, left to right: a chain `a <= b <= c` has TWO of them and
     becomes two rows (ADR §4: capacity limits and balance equations must be distinguishable in
     the graph instead of collapsing into one opaque atom) */
  function relationsOf(text) {
    var s = str(text), out = [], depth = 0, i = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === "(" || c === "[") { depth++; i++; continue; }
      if (c === ")" || c === "]") { depth = Math.max(0, depth - 1); i++; continue; }
      if (depth) { i++; continue; }
      if (c === "!" && s.charAt(i + 1) === "=") { out.push({ at: i, len: 2, op: "!=" }); i += 2; continue; }
      if (c === "<" || c === ">" || c === "=") {
        var two = s.slice(i, i + 2);
        if (two === "<=" || two === ">=" || two === "==") { out.push({ at: i, len: 2, op: two === "==" ? "=" : two }); i += 2; continue; }
        if (two === "<>") { out.push({ at: i, len: 2, op: "in" }); i += 2; continue; }
        out.push({ at: i, len: 1, op: c }); i++; continue;
      }
      if (c === "i" && /(^|[^A-Za-z0-9_])in([^A-Za-z0-9_]|$)/.test(s.slice(Math.max(0, i - 1), i + 3))) {
        out.push({ at: i, len: 2, op: "in" }); i += 2; continue;
      }
      i++;
    }
    return out;
  }
  /* additive top-level terms of an expression (`+` / `-`), keeping the sign */
  function addTerms(text) {
    var s = str(text), out = [], buf = "", depth = 0, sign = "+", i = 0;
    function push() { if (norm(buf)) out.push({ sign: sign, text: norm(buf) }); buf = ""; }
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
      if (depth === 0 && (c === "+" || c === "-") && i > 0 && /[0-9A-Za-z_)]/.test(s.charAt(i - 1))) {
        push(); sign = c; i++; continue;
      }
      buf += c; i++;
    }
    push();
    return out;
  }
  /* one additive term -> {coef, var} where provable */
  function termParts(text) {
    var t = norm(text);
    var factors = splitOn(t, "*").filter(function (x) { return x.length; });
    var coef = "", varName = "";
    factors.forEach(function (f) {
      if (/^[-+]?[0-9]+(?:\.[0-9]+)?$/.test(f)) { coef = coef ? coef + "*" + f : f; return; }
      if (!varName && /^[A-Za-z][A-Za-z0-9_]*$/.test(f)) { varName = f; return; }
      coef = coef ? coef + "*" + f : f;
    });
    return { coef: coef, var: varName, text: t };
  }

  /* ============================================== the row the solver reads */
  /* Every row of a problem is canonicalised by the SAME symbolic core ident.js uses (a row that
     cannot be canonicalised is never emitted as a constraint), and classified against the declared
     decisions BEFORE any solver sees it. row_kind follows ADR §3: a row with an order operator
     whose only decision factor is a bare decision name is a `bounds` row; a capacity-style bound on
     an output of the decision (`|P_ij| <= \bar P`, `\Phi\Delta P <= \bar F`) is `capacity`; an
     equality that conserves an indexed quantity is `balance`; any other read row that ties
     decisions together is `linkage`. */
  var BOUND_SUFFIX = /_(?:bar|under|max|min|upper|lower|dep|nom|rate|lim)$/;
  function classifyRowKind(lhs, op, rhs, decisions) {
    var text = lhs + " " + rhs;
    var bareL = isIdent(lhs) && decisionHit(decisions, lhs);
    var bareR = isIdent(rhs) && decisionHit(decisions, rhs);
    var numeric = /(^|[^0-9])0([^0-9]|$)/.test(lhs) || /(^|[^0-9])0([^0-9]|$)/.test(rhs);
    if (op === "=" || op === "==") {
      if (/\bsum\(/.test(text)) return "balance";
      return "linkage";
    }
    if (bareL || bareR) {
      var other = bareL ? rhs : lhs;
      if (BOUND_SUFFIX.test(other) || isNum(Number(other))) return "bounds";
      return "capacity";
    }
    /* `0 <= u <= 5` bounds u whether or not the binder declared u as a decision: a numeric clamp on a
       bare quantity is a bound, and labelling it `linkage` would hide a whole class of limits in the
       graph under the same tile as a coupling equation. */
    if (op === "<=" || op === "<" || op === ">=" || op === ">") {
      if ((isIdent(lhs) || isIdent(rhs)) && (isNum(Number(lhs)) || isNum(Number(rhs)))) return "bounds";
    }
    if (/\bnorm\(|\bsum\(/.test(text) || BOUND_SUFFIX.test(lhs) || BOUND_SUFFIX.test(rhs)) return "capacity";
    return "linkage";
  }
  /* Does a name answer to a declared decision? Exact, or an underscore-boundary prefix either way:
     the binder writes `\Delta P^g` and the rows write `\Delta P^g_t`; the binder writes `u_{0|T}` and
     the rows write `u_t`. The boundary matters — a bare prefix test would make the placeholder `x` own
     every `x_` in the statement, so `x_i` counts only when the binder really said `x`. */
  function slotMatch(name, decision) {
    var n = str(name), d = str(decision);
    if (!n || !d) return false;
    if (n === d || n.indexOf(d + "_") === 0 || d.indexOf(n + "_") === 0) return true;
    /* Families are written with the index in different places: the binder says `\Delta P^g`,
       the row says `\Delta P^g_t` (and after expansion `Delta_P_t_1`). A prefix test misses
       that, so the same family lands in `parameters` and the solver is told it needs a NUMBER
       for what is actually the column being solved for — "unbound parameter(s): Delta_P_t_1…"
       while the decision exists (замерено 15.12: 0 решённых форм при 2416 прочитанных строках).
       Compare the base: drop pure-index tokens (digits, single letters). Syntax only — no
       meaning is inferred, so `c_deg` never folds into `c` and `SOC_under_i` not into `SOC_i`. */
    var a = indexFreeKey(n), b = indexFreeKey(d);
    return !!a && !!b && a === b;
  }
  var INDEX_TOKEN = /^([0-9]+|[a-z])$/;
  /* Имя семейства без индексных сегментов. Отдельное имя, а не перезапись familyKey(name,drop)
     со стр. 2299: та чистит имена по множеству сбрасываемых индексов и отвечает за подстановку
     в суммы, здесь же нужен только «корень» для сравнения двух имён. */
  function indexFreeKey(name) {
    return str(name).toLowerCase().split("_")
      .filter(function (t) { return t && !INDEX_TOKEN.test(t); }).join("_");
  }
  function decisionHit(decisions, name) {
    var n = str(name);
    for (var i = 0; i < decisions.length; i++) {
      var d = decisions[i];
      if (d.name === n) return d.name;
      if ((d.slots || []).indexOf(n) >= 0) return d.name;
    }
    for (var j = 0; j < decisions.length; j++) if (slotMatch(n, decisions[j].name)) return decisions[j].name;
    return "";
  }
  function keepNames(spec) {
    var o = Object.create(null);
    ((spec && spec.decisions) || []).forEach(function (d) {
      o[d.name] = 1;
      (d.slots || []).forEach(function (s) { o[s] = 1; });
    });
    return o;
  }

  /* ==================================================== index expansion */
  /* `sum(g, UNSET, UNSET, body)` stays an atom; with a bound index set it becomes the explicit
     sum the author meant. Only the caller-supplied (ctx.indexSets) or statement-written numeric
     sets expand — the reader's default 0..24 never does (ADR §7.2: an invented cardinality makes
     the compiled LP dimensionally wrong). */
  function expandIndexSets(text, sets) {
    /* Развёртка идёт ДО НЕПОДВИЖНОЙ ТОЧКИ. Один проход снимает только внешнюю сумму: после
       `\sum_t` её тело превращается в `(sum(g,…) + sum(g,…))`, и внутренняя `\sum_g` остаётся
       живой (замерено 15.12: `\sum_t \sum_g c_g \Delta P^g_t` дало цель с `sum(g, UNSET, …)`
       и имена `Delta_P_1_g` — задача не решалась вовсе). Проходов нужно не больше, чем
       различных индексов, поэтому 8 — потолок защиты от петли, а не допущение о модели. */
    var cur = str(text), guard = 0;
    while (guard++ < 8) {
      var next = expandOnePass(cur, sets);
      if (next === cur) break;
      cur = next;
    }
    return cur;
  }
  function expandOnePass(text, sets) {
    /* text: algebra string; sets: {index: [values...]}. Rewrites top-level and nested sum()s. */
    var out = "", i = 0, s = str(text);
    while (i < s.length) {
      var m = /^sum\(([^,]*),([^,]*),([^,]*),/.exec(s.slice(i));
      if (!m) { out += s.charAt(i); i++; continue; }
      var idx = norm(m[1]);
      if (!sets || !sets[idx] || !sets[idx].length) {
        /* not bound: find the matching ')' and copy it across untouched */
        var d2 = 0, j = i + 4;
        for (; j < s.length; j++) {
          if (s.charAt(j) === "(") d2++;
          else if (s.charAt(j) === ")") { d2--; if (!d2) break; }
        }
        out += s.slice(i, j + 1); i = j + 1; continue;
      }
      /* body starts after the third comma, ends at the matching ')' */
      var k = i + m[0].length, body = "", depth = 1;
      for (; k < s.length; k++) {
        var ch = s.charAt(k);
        if (ch === "(") depth++;
        else if (ch === ")") { depth--; if (!depth) break; }
        body += ch;
      }
      var expanded = subIndex(body, idx, sets[idx]);
      /* the sum() itself may sit inside a product: wrap so precedence survives */
      out += "(" + expanded + ")";
      i = k + 1;
    }
    return norm(out);
  }
  /* replace the bound index token with each value inside an expression (name parts too:
     `P_g_t` with g=1 becomes `P_1_t`, and `c_g` becomes `c_1`) */
  function subIndex(text, idx, values) {
    var out = [];
    values.forEach(function (v) { out.push(substituteIndex(text, idx, v)); });
    return out.length > 1 ? "(" + out.join(") + (") + ")" : (out[0] || "0");
  }
  /* `_` is the separator this algebra folds names with, so an index letter is a SEGMENT of an
     identifier: `P_g` with g=1 becomes `P_1`, `P_g_t` becomes `P_1_t`, and `load` never matches g.
     A substring replace would leave `P_g` untouched (a word-boundary test sees `_` as a letter) and
     silently turn the expanded sum into the same term twice. */
  function substituteIndex(text, idx, value) {
    return str(text).replace(/[A-Za-z][A-Za-z0-9_]*/g, function (id) {
      var seg = id.split("_"), hit = false, i;
      /* Two guards, both learned from a regression on the live France payload (12/13/2026):
         supplying index sets made the compiled yield go DOWN, because a caller who passes
         {y:[1], x:[1]} for the fleet indices also hits the DECISION variables named y and x, and
         `A_s y_s = b_s - G_s x` was rewritten into `A_1*1_1 = b_1-G_1*1` — unparsable, and the
         statement lost a kind it had already earned.
         (a) a bare token equal to the index is not evidence of an index POSITION: in `..._idx` the
             index is a subscript segment, a standalone `x` is the author's variable name;
         (b) an identifier may not START with a digit, so a substitution that produces one is a
             collision between an index letter and a variable name — leave the token alone.
         Refusing to substitute is always safe: the row keeps its pattern and is refused by name as
         `index-sum`/pattern, which is a claim the artifact can support. */
      if (seg.length < 2) return id;
      for (i = 0; i < seg.length; i++) { if (seg[i] === idx) { seg[i] = String(value); hit = true; } }
      if (!hit) return id;
      var out = seg.join("_");
      return /^[0-9]/.test(out) ? id : out;
    });
  }

  /* ==================================================== compileProblem */
  /* compileProblem(tex, ctx) -> ProblemSpec.
     ctx: {node, item, part, record_ids, title, kind, direction, decisions, indexSets, reason}
     A statement that does not classify as a decision problem returns kind "unknown" with a
     `reason` that names the construct — never a fabricated equation (ADR §5). */
  function compileProblem(tex, ctx) {
    ctx = ctx || {};
    var raw = str(tex);
    var prov = { node: str(ctx.node), tex_fragment: cut(raw, 220), record_ids: (ctx.record_ids || []).slice(0, 24).map(str) };
    var integrity = emptyIntegrity();
    var empty = {
      kind: "unknown", direction: "", decisions: [], objective: { expr: "", sense: "", terms: [] },
      constraints: [], parameters: [], provenance: prov, integrity: integrity,
      /* a spec that refused at the door still reports its shape: a consumer walking a whole bank must
         not have to special-case "was it even a statement" before reading counts */
      counts: { rows: 0, read: 0, refused: 0, kinds: {}, causes: {} }, unsized_indices: []
    };
    if (!norm(raw)) { integrity.unresolved.push(failRow("", "no-statement", "the row is empty")); return empty; }

    /* 1. does it even state a decision problem? */
    if (!isProblemStatement(raw)) {
      integrity.unresolved.push(failRow(raw, "not-a-decision-statement",
        "no binder + constraint keyword pair: an optimization statement needs both (a bare min() is a function, not a goal)"));
      return empty;
    }

    /* 2. structure first, THEN algebra: each TeX piece is converted on its own so the head binder
       never reaches the converter, and every loss is labelled with the piece it came from. */
    var stmt = splitStatement(raw);
    if (ctx.direction && stmt.direction && ctx.direction !== str(ctx.direction)) {
      integrity.notes.push("direction: the caller says " + ctx.direction + ", the statement says " +
        stmt.direction + " — the statement wins, because the binder is the author's own word");
    }
    var direction = stmt.direction || str(ctx.direction) || "";
    var cv = { acc: [], sets: [], atoms: Object.create(null), domains: [], nested: [] };
    function convert(piece, label) {
      var st = { acc: [], sets: [], atoms: Object.create(null), domains: [], nested: [] };
      var txt = new Reader(str(piece), st, false).run(null);
      st.acc.forEach(function (a) { a.piece = label; });
      (st.nested || []).forEach(function (nn) { cv.nested.push({ tex: nn, piece: label }); });
      cv.acc = cv.acc.concat(st.acc);
      cv.sets = cv.sets.concat(st.sets);
      cv.domains = cv.domains.concat(st.domains);
      sortedKeys(st.atoms).forEach(function (k) { cv.atoms[k] = (cv.atoms[k] || 0) + st.atoms[k]; });
      return txt;
    }
    /* 3. decisions: the binder's own group first (the author's word for what is chosen) */
    var decisions = [], seen = Object.create(null);
    function addDecision(name, where, domain) {
      name = safeIdent(name, "");
      if (!name || seen[name]) return;
      seen[name] = 1;
      decisions.push({ name: name, domain: "continuous", lower: null, upper: null,
        indexed_by: "", declared_in: where, domain_tex: domain || "" });
    }
    if (stmt.binder && stmt.binder.group) {
      binderNames(stmt.binder.group).forEach(function (b) { addDecision(b.name, "binder", b.domain_tex); });
    } else if (stmt.binder) {
      integrity.unresolved.push(failRow("\\min", "binder-no-group",
        "a binder with no group: the statement optimises but never names what it optimises over, so no decision vector can be sized"));
    }
    (ctx.decisions || []).forEach(function (d) { addDecision(typeof d === "string" ? d : d.name, "ctx", d && d.domain_tex); });

    /* 4. the objective stretch and the rows, each converted from its own TeX */
    var objTex = convert(stmt.objectiveTex || "", "objective");
    var obj = { expr: objTex, sense: direction === "maximise" ? "max" : direction === "minimise" ? "min" : "", terms: [] };
    obj.terms = addTerms(objTex).map(function (t) {
      var pp = termParts(t.text);
      return { coef: (t.sign === "-" ? "-" : "") + pp.coef, var: pp.var, text: (t.sign === "-" ? "-" : "") + pp.text };
    });
    if (!norm(objTex)) {
      integrity.unresolved.push(failRow(raw, "no-objective-expression",
        "a binder and a constraint keyword are present but nothing stands between them: a feasible set alone is not a decision"));
    }
    var rows = [];
    stmt.definitions.forEach(function (p) { rows.push({ tex: p, role: "pre-definition", algebra: convert(p, "definition") }); });
    stmt.constraints.forEach(function (p) { rows.push({ tex: p, role: "constraint", algebra: convert(p, "constraint") }); });
    if (!stmt.constraints.length) {
      integrity.unresolved.push(failRow(raw, "no-constraint-stretch",
        "no `s.t.` keyword reached the splitter: the statement names a goal but bounds nothing"));
    }
    /* every nested program is recorded with its TeX — ADR §7.3 asks whether the split is binary; when
       it is not, the spec says so instead of flattening the inner problem into this one */
    cv.nested.forEach(function (nn) { stmt.nested.push(nn.tex); });
    (stmt.nested || []).forEach(function (nn) {
      integrity.nested.push({ tex: cut(nn, 140), why: "an optimisation inside this statement (a recourse or two-stage program). It is left unmodelled: reading its inner decision as a top-level one produced a France P0 with two decisions and an optimum of 0 for a problem whose recourse term was never represented" });
    });
    recordLoss(integrity, cv);

    /* 5. rows: chain split, per-constraint records, canonicalised or refused */
    var constraints = [];
    rows.forEach(function (r) {
      var text = str(r.algebra);
      var rels = relationsOf(text);
      if (!rels.length) {
        /* no relation at all: a bare name (`x_i`) or a fragment of a domain statement. It asserts
           nothing, so no row is emitted — and the omission is recorded, not dropped. */
        integrity.unresolved.push(failRow(text || r.tex, "no-relation",
          isIdent(text) ? "a bare symbol with nothing asserted against it: a fragment of a domain statement the notation split apart (x_i / 0 / 1 from x_i \\in {0,1}), so no row is emitted for it"
                        : "a stretch with no relation token: nothing to constrain"));
        return;
      }
      if (rels.length > 1) integrity.chains_split++;
      var operands = [], last = 0;
      rels.forEach(function (rel) { operands.push(norm(text.slice(last, rel.at))); last = rel.at + rel.len; });
      operands.push(norm(text.slice(last)));
      for (var k = 0; k < rels.length; k++) {
        var lhs = operands[k], rhs = operands[k + 1] || "";
        if (!lhs || !rhs) {
          integrity.unresolved.push(failRow(text, "empty-side",
            "a relation with an empty side: the author's chain was truncated by the fragmenter, and inventing the missing half would fabricate a bound"));
          continue;
        }
        constraints.push({
          id: "p" + (constraints.length + 1), lhs: lhs, op: rels[k].op, rhs: rhs,
          row_kind: classifyRowKind(lhs, rels[k].op, rhs, decisions),
          role: r.role, tex: cut(r.tex, 120),
          read: false, degree: 0, decisions: [], params: [], sum_indices: [], atoms: []
        });
      }
    });
    if (!constraints.length) {
      integrity.unresolved.push(failRow(raw, "no-constraint-row",
        "the constraint stretch produced no readable relation: the statement bounds nothing, so there is no feasible set to project onto"));
    }

    /* 6. decision SLOTS: the binder names the family, the rows name the slots that answer to it.
       Harvested here (before any index expansion) and completed in finalizeSpec, which is where the
       names are known to be parsable. */
    constraints.forEach(function (c) {
      namesOf(c.lhs + " " + c.rhs).forEach(function (nm) {
        var hit = decisionHit(decisions, nm);
        if (hit) {
          var d = findDecision(decisions, hit);
          if (d && d.declared_in === "binder" && d.name !== nm) {
            /* the row speaks a slot the binder wrote as a family: record the tier, invent nothing */
            if (!d.slots) d.slots = [];
            if (d.slots.indexOf(nm) < 0) d.slots.push(nm);
          }
        }
      });
    });

    /* 7. declared domains: `x \in \{0,1\}` makes it a MILP, `x \in \mathbb{R}` keeps it continuous.
       A membership never becomes a row — the algebra has no membership operator — so this is the only
       channel through which discreteness may enter, and it comes from what the author wrote. */
    var discrete = Object.create(null), stochastic = 0, dynamic = 0;
    cv.domains.forEach(function (d) {
      var set = norm(d.set);
      if (!/0\s*,\s*1|binary|^B$|^Z$|^integer/.test(set)) return;
      var hit = d.index ? decisionHit(decisions, d.index) : "";
      if (hit) discrete[hit] = 1;
      else decisions.forEach(function (dd) { (dd.slots || []).forEach(function (sn) { if (/^[A-Za-z]/.test(sn) && sn.indexOf(dd.name) === 0) discrete[dd.name] = 1; }); });
    });
    if (/\\in\s*\{?\s*\{?\s*0\s*,\s*1\s*\}?.*|\\mathbb\{Z/.test(raw)) {
      decisions.forEach(function (d) { discrete[d.name] = 1; });
    }
    constraints.forEach(function (c) {
      if (c.op !== "in") return;
      if (/0\s*,\s*1|binary/.test(c.rhs)) { var dn = decisionHit(decisions, c.lhs); if (dn) discrete[dn] = 1; }
      c.row_kind = "domain";
    });
    if (/(?:^|[^A-Za-z])p_s|\\mathbb\{E\}|scenario|expect\(/.test(raw)) stochastic = 1;
    if (/x_\{?t\+1|u_\{?0\|T|\\Delta u|_t\b|sum\(t,/.test(raw)) dynamic = 1;
    decisions.forEach(function (d) {
      if (discrete[d.name]) d.domain = "binary";
      d.indexed_by = indexNames(cv.sets).filter(function (x) { return mentions(obj.expr, x) || d.name.indexOf(x) >= 0; }).join(",");
    });

    /* 8. kind, ADR §3: LP / QP / MILP / stochastic-LP / dynamic-LP / unknown */
    var kind = classifyKind(raw, obj, constraints, decisions, {
      discrete: Object.keys(discrete).sort(cmpText), stochastic: stochastic, dynamic: dynamic,
      integrity: integrity
    });

    /* 9. parameters: every name the rows mention that is not a decision, with a role */
    var params = collectParameters(obj, constraints, decisions, cv, ctx);

    var spec = {
      schema: SCHEMA,
      kind: kind.kind, direction: direction || (kind.kind === "unknown" ? "" : "minimise"),
      decisions: decisions, objective: obj, constraints: constraints,
      parameters: params, provenance: prov, integrity: integrity,
      /* the classification note is a claim about WHY the kind is what it is; it survives finalize */
      classification: { declared: str(ctx.kind || ""), note: kind.note || "" }
    };
    spec.counts = { rows: constraints.length, read: 0, refused: integrity.unresolved.length,
      kinds: countKinds(constraints) };
    if (ctx.reason && !integrity.unresolved.length) integrity.notes.push("compiled from ctx.reason: " + cut(ctx.reason, 60));
    if (kind.note) integrity.notes.push(kind.note);
    /* the read is part of compiling: a spec without it would let a consumer treat an unread row as a
       constraint. finalizeSpec is guarded so an explicit second call still works. */
    return finalizeSpec(spec, ctx);
  }
  var BINDER_HEAD_RE = /^\s*(?:\\(?:arg\s*)?(?:min|max|sup|inf)|(?:arg\s*)?(?:min|max))\s*_/;
  function emptyIntegrity() {
    return { dropped_atoms: 0, unresolved: [], notes: [],
      /* the ADR schema names two fields; the rest are additive detail for the gate and the panel */
      dropped_kinds: Object.create(null), index_sets: [], chains_split: 0, nested: [], sets: [] };
  }
  function failRow(tex, cause, why, piece) {
    var r = { tex: cut(tex, 90), cause: cause, why: why };
    if (piece) r.piece = piece;
    return r;
  }
  function recordLoss(integrity, cv) {
    (cv.acc || []).forEach(function (a) {
      if (DROPPED_ATOM_KINDS[a.kind]) integrity.dropped_atoms++;
      /* EVERY loss — dropped or merely re-presented — is listed, so no silent loss survives; the kind
         histogram lets a consumer count a class without walking the list. */
      integrity.unresolved.push(failRow(a.tex, a.kind, a.why, a.piece));
      integrity.dropped_kinds[a.kind] = (integrity.dropped_kinds[a.kind] || 0) + 1;
    });
    (cv.sets || []).forEach(function (s) {
      if (!s || !s.raw) return;
      integrity.index_sets.push({ raw: s.raw, index: s.index, kind: s.kind, needs: s.needs || "" });
    });
  }
  /* namesOf(text, keep) — identifiers only. A single letter is an index (`g`, `t`, `s`) or an
     operator label, never a quantity a meter can read, so it is excluded UNLESS the caller says the
     statement used it as a decision (`\min_x` over `x_i` rows: x is the choice, not an index).
     Call heads (`sum`, `norm`, …) are excluded so `sum(` never looks like a symbol — substring
     matching is what made a `parameters_reachable` metric an artefact. */
  function namesOf(text, keep) {
    var out = [], seen = Object.create(null), re = /[A-Za-z][A-Za-z0-9_]*/g, m, s = str(text);
    keep = keep || Object.create(null);
    /* identifiers only, and function-call heads are excluded so `sum(`, `norm(` never look like
       a symbol (substring matching is what made a `parameters_reachable` metric an artefact) */
    while ((m = re.exec(s))) {
      var nm = m[0];
      /* a single letter is an index or an operator label, never a quantity a meter can read; the
         exception is a letter the statement used as a bare decision in its binder */
      if (nm.length === 1 && !keep[nm]) continue;
      if (RESERVED_ATOM[nm] === 1) continue;
      if (!seen[nm]) { seen[nm] = 1; out.push(nm); }
    }
    return out.sort(cmpText);
  }
  /* UNSET marks a bound the reader could not find. Listing it as a parameter would put an
     unmeasurable entry in the measurement list, and index letters are indices, not data. */
  var RESERVED_ATOM = { UNSET: 1, sum: 1, prod: 1, norm: 1, min: 1, max: 1, sup: 1, inf: 1, arg: 1,
    exp: 1, log: 1, ln: 1, sin: 1, cos: 1, tan: 1, sqrt: 1, abs: 1, floor: 1, ceil: 1,
    expect: 1, integral: 1, limit: 1, sign: 1, det: 1, gcd: 1, rank: 1, trace: 1, relu: 1 };
  /* Which refusals still tell us something about the algebra of the row.
     `no-decision` means the row PARSED COMPLETELY and demonstrably names no decision: as a statement
     about dependence it is inert, so it cannot defeat an invisibility claim. Every other cause
     (`index-sum`, `unparsable`, `nonlinear-atom`, `domain`, `ratio`, `quadratic`, …) means the row was
     refused before its content was known — such a row must be allowed to hide a dependence, and it
     makes the parameter UNDECIDED rather than invisible (the c6ed8cf rule, at the problem layer). */
  var DECIDING_REFUSAL = { "no-decision": 1 };
  function keepNames(spec) {
    var o = Object.create(null);
    ((spec && spec.decisions) || []).forEach(function (d) {
      o[d.name] = 1;
      (d.slots || []).forEach(function (s) { o[s] = 1; });
    });
    return o;
  }
  function findDecision(list, name) {
    for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i];
    return null;
  }
  function indexNames(sets) {
    var out = [];
    (sets || []).forEach(function (s) { if (s.index && out.indexOf(s.index) < 0) out.push(s.index); });
    return out.sort(cmpText);
  }
  function countKinds(rows) {
    var o = Object.create(null);
    rows.forEach(function (r) { o[r.row_kind] = (o[r.row_kind] || 0) + 1; });
    /* rebuilt in key order: a histogram whose JSON follows row order makes the artifact
       non-reproducible across two readings of the same statement */
    var sorted = Object.create(null);
    sortedKeys(o).forEach(function (k) { sorted[k] = o[k]; });
    return sorted;
  }

  /* |E| <= L is exactly (E <= L) AND (-E <= L): two linear rows, no gap, no new variable.
     Only the bounded side of an absolute value splits. `|E| >= L` is a DISJUNCTION (E >= L or E <= -L)
     and `|E| = L` two hyperplanes with a hole between them; neither is an LP row, so both stay refused
     rather than being relaxed into something weaker that would still report `optimal`.

     Measured reason this exists: the France payload carries 208 rows of the shape |u_ch| <= \bar u,
     |u_dis| <= \bar u and |P_ij| <= \bar P_ij — every one of them a bare scalar bound. The symbolic core
     rewrites abs(u) as (u^2)^(1/2), that fails to collapse to a monomial, so it comes back as an opaque
     power atom `pw`, and the row was refused as NONLINEAR. The atlas contains no nonlinear row at all:
     0 explicit products, 0 real powers in 360 fragments. The refusal was a notation artifact, and 106
     storage statements that are solvable LP reported kind=unknown because of it. */
  function absInner(text) {
    var t = str(text).trim();
    if (t.indexOf("abs(") !== 0) return null;
    var depth = 0;
    for (var i = 3; i < t.length; i++) {
      if (t.charAt(i) === "(") depth++;
      else if (t.charAt(i) === ")") { depth--; if (depth === 0) return i === t.length - 1 ? t.slice(4, i) : null; }
    }
    return null;
  }

  function splitAbsRows(spec) {
    var out = [], split = 0;
    (spec.constraints || []).forEach(function (c) {
      if (c.pattern) { out.push(c); return; }
      var op = c.op, lhs = c.lhs, rhs = c.rhs;
      if (op === ">=" || op === ">") { var t = lhs; lhs = rhs; rhs = t; op = "<="; }   /* L >= |E| is |E| <= L */
      if (op !== "<=" && op !== "<") { out.push(c); return; }
      var inner = absInner(lhs);
      if (inner == null || absInner(rhs) != null || lhs.indexOf("abs(") >= 0 && inner !== absInner(lhs)) { out.push(c); return; }
      if (rhs.indexOf("abs(") >= 0) { out.push(c); return; }
      var pair = [[inner, "+"], ["-(" + inner + ")", "-"]];
      pair.forEach(function (part) {
        var clone = {};
        Object.keys(c).forEach(function (k) { clone[k] = c[k]; });
        clone.id = String(c.id) + part[1];
        clone.lhs = part[0];
        clone.op = op;
        clone.abs_split = { from: String(c.id), side: part[1] };
        out.push(clone);
      });
      split++;
    });
    if (split) {
      spec.constraints = out;
      if (!spec.integrity) spec.integrity = {};
      spec.integrity.abs_split = split;
    }
    return split;
  }

  /* ============================================== row algebra (the read step)
     A row is READ when `lhs - rhs` canonicalises through the same symbolic core ident.js uses and
     the result is a polynomial whose decision factors appear to the first power with coefficients
     that are numbers or declared parameters. Everything else is refused with a cause: the row is
     still reported (so the atlas says which nodes carry it) but it never enters a feasible set. */
  function readRow(spec, c) {
    if (!U.Symbolic || typeof U.Symbolic.canonical !== "function") { c.read = false; c.cause = "no-symbolic-core"; c.why = "U.Symbolic is not loaded: nothing can be read, so nothing is claimed"; return c; }
    if (c.op === "in" || c.op == null) {
      c.read = false; c.cause = c.op === "in" ? "domain" : "not-algebraic";
      c.why = c.op === "in" ? "a set membership is a DOMAIN, not a row: this algebra has no membership operator and the set on the right (`" + cut(c.rhs, 20) + "`) is not enumerated, so nothing about feasibility follows from it. The discreteness it declares is recorded on the decision instead."
        : "no relation token: the stretch asserts nothing";
      return c;
    }
    var l = safeCall(function () { return U.Symbolic.canonical(c.lhs, {}); });
    var r = safeCall(function () { return U.Symbolic.canonical(c.rhs, {}); });
    if (!l || !l.ok || !r || !r.ok) {
      c.read = false; c.cause = "unparsable";
      c.why = "lhs-rhs could not be formed: " + str(!l || !l.ok ? (l && l.error) || "lhs" : (r && r.error) || "rhs");
      return c;
    }
    var d = safeCall(function () { return U.Symbolic.rfSub(l.rf, r.rf); });
    if (!d) { c.read = false; c.cause = "unparsable"; c.why = "the difference of the two sides is not a rational function"; return c; }
    c.canonical = safeCall(function () { return U.Symbolic.rfText(d); }) || "";
    c.lossy = ((l.lossy || []).length || (r.lossy || []).length || !l.exact || !r.exact) ? 1 : 0;
    /* an index sum that survived to this point is a row the statement did not size: refuse it.
       (expanding it would be the invention ADR §7.2 warns about) */
    var sums = atomList(d, "sum"), other = atomList(d, null);
    c.sum_indices = sums.map(function (a) { return str(a.index); }).filter(Boolean);
    c.atoms = uniq(other.map(function (a) { return str(a.kind); }));
    var names = namesOf(c.lhs + " " + c.rhs, keepNames(spec));
    c.decisions = [];
    c.params = names.filter(function (n) {
      var hit = decisionHit(spec.decisions, n);
      if (hit) { if (c.decisions.indexOf(hit) < 0) c.decisions.push(hit); return false; }
      return true;
    }).sort(cmpText);
    if (sums.length) {
      c.read = false; c.cause = "index-sum";
      /* FIX(c) 2026-12-15 (ADR-016 §6.1: a refusal must name the exact indexSets key that would
         help). The sibling `row-pattern` refusal already said which key to supply; this one named the
         letter but not the API, so 138 of 342 France index-sum refusals left the reader guessing
         where to put the set. Same sentence, plus the call shape. */
      c.why = "the row hides a sum over " + uniq(c.sum_indices).join(",") + ": it stands for one row per index value and the statement does not enumerate them, so expanding it would invent the problem's dimensions. Supply the index set (compileProblem(tex, {indexSets:{" + uniq(c.sum_indices)[0] + ":[\u2026]}}))";
      return c;
    }
    if (other.length) {
      c.read = false; c.cause = "nonlinear-atom";
      c.why = "the row carries " + c.atoms.join("/") + " — a norm, an expectation, a power or a call this algebra does not distribute, so the row is not linear as stated";
      return c;
    }
    var den = d.den;
    if (den && !denIsNumeric(den)) { c.read = false; c.cause = "ratio"; c.why = "a division by a symbol-bearing expression: not affine, whatever the numerator looks like"; return c; }
    var maxDeg = 0, bad = "";
    monomialsOf(d).forEach(function (m) {
      var p = m.p || {};
      Object.keys(p).forEach(function (key) {
        var ev = p[key], n = ev && ev.n != null ? ev.n / (ev.d || 1) : 1;
        var vname = varNameOf(key);
        if (!vname) { bad = bad || "an atom factor " + cut(key, 20); return; }
        if (decisionHit(spec.decisions, vname)) { maxDeg = Math.max(maxDeg, n); if (n !== 1) bad = bad || ("decision " + vname + " appears to the power " + n); return; }
      });
    });
    c.degree = maxDeg;
    if (bad) { c.read = false; c.cause = maxDeg > 1 ? "quadratic" : "nonlinear-atom"; c.why = bad; return c; }
    if (maxDeg > 1) {
      c.cause = "quadratic";
      c.why = "a monomial of degree " + maxDeg + " over the decisions: the LP reading of this problem is wrong wherever this row appears, so it is left out rather than linearised";
      return c;
    }
    c.read = true;
    return c;
  }
  function safeCall(fn) { try { return fn(); } catch (e) { return null; } }
  function denIsNumeric(den) {
    var list = Array.isArray(den) ? den : (den && den.num) || [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || !m.p) continue;
      if (Object.keys(m.p).length) return false;
    }
    return true;
  }
  function monomialsOf(rf) { return (rf && rf.num) || []; }
  function varNameOf(key) {
    if (U.Symbolic && U.Symbolic.rfSymbols) return /^[A-Za-z][A-Za-z0-9_]*$/.test(str(key)) ? str(key) : "";
    return /^[A-Za-z][A-Za-z0-9_]*$/.test(str(key)) ? str(key) : "";
  }
  function atomList(rf, kind) {
    var out = [], at = (rf && rf.atoms) || {}, k;
    for (k in at) {
      var a = at[k];
      if (!a) continue;
      if (a.k === "var" || a.k === "const" || a.k === "nconst") continue;
      if (kind ? a.k === kind : a.k !== "sum") out.push({ key: k, kind: a.k, index: a.index });
      else if (kind === "sum" && a.k === "sum") out.push({ key: k, kind: a.k, index: a.index });
    }
    return out;
  }

  /* ==================================================== kind classification */
  /* Decided from what the rows ACTUALLY are, not from the class name written in the atlas: a
     statement that says LP and carries a norm is not an LP. `stochastic-LP` / `dynamic-LP` are
     only claimed when the structure is otherwise linear, because a two-stage program whose recourse
     was left unmodelled is neither of those things — it is uncompiled. */
  /* Rows that ENTER the feasible set: read, and speaking a decision. A row that was read but names no
     decision is inert — known, provable, and not a restriction on the choice — so it may not be counted
     as a constraint the solver honoured, and it may not be counted as a row nobody read. */
  function eligibleRows(list) {
    return (list || []).filter(function (c) { return c.read && !c.inert; });
  }
  function classifyKind(raw, obj, constraints, decisions, flags) {
    var read = eligibleRows(constraints);
    var refused = constraints.filter(function (c) { return !c.read; });
    if (!decisions.length) return { kind: "unknown", note: "no decision could be named from the binder or the rows: nothing is being chosen" };
    if (flags.discrete.length) {
      if (!read.length) return { kind: "MILP", note: "declared discrete, and no continuous row survived to say otherwise" };
      return { kind: "MILP", note: flags.discrete.length + " decision(s) declared on {0,1}: a branch-and-bound engine is not shipped, so the LP relaxation is not reported as the answer" };
    }
    var nonlinear = constraints.filter(function (c) { return c.cause === "quadratic" || c.cause === "nonlinear-atom"; });
    var indexSums = constraints.filter(function (c) { return c.cause === "index-sum"; });
    if (!read.length) {
      return { kind: "unknown", note: "none of the " + constraints.length + " row(s) survived the read: " +
        (refused.length ? uniq(refused.map(function (c) { return c.cause || "unreadable"; })).join("/") : "no rows") };
    }
    if (flags.stochastic) return { kind: "stochastic-LP", note: "a scenario sum / expectation is present; the scenarios and their probabilities are not enumerated, so only the read rows are solved" };
    if (flags.dynamic) return { kind: "dynamic-LP", note: "time-indexed decisions are present; the horizon is not enumerated, so the compiled LP covers the rows that carry no unresolved index sum" };
    if (nonlinear.length && read.length) {
      var quad = constraints.filter(function (c) { return c.cause === "quadratic"; });
      return { kind: quad.length ? "QP" : "LP", note: nonlinear.length + " row(s) are not linear (norm/power/atom): " + read.length + " read row(s) are carried, the rest are listed as refused" };
    }
    if (indexSums.length) return { kind: "LP", note: indexSums.length + " row(s) hide an unsized index sum and are not part of the solved feasible set" };
    return { kind: "LP", note: "" };
  }

  /* ====================================================== parameter harvest */
  /* `cost` = a name multiplying a decision in the objective; `data` = a name standing alone on a
     bound side or inside a row without a decision factor; `unknown` = anything else the rows
     mention. The role is a claim about the statement, never about the physics. */
  function collectParameters(obj, constraints, decisions, cv, ctx) {
    var keepP = keepNames({ decisions: decisions });
    var byName = Object.create(null);
    var costNames = Object.create(null);
    (obj.terms || []).forEach(function (t) {
      var hit = decisionHit(decisions, t.var);
      namesOf(t.coef, keepP).forEach(function (n) { if (!decisionHit(decisions, n)) costNames[n] = 1; });
      if (!hit && t.var) namesOf(t.var, keepP).forEach(function (n) { if (!decisionHit(decisions, n)) costNames[n] = 1; });
    });
    /* имена-множества (реестр читателя) величинами не бывают: `\mathcal S`, `\mathbb N` */
    /* имена-множества величинами не бывают: индекс (`s`) и само множество (`mathcal`, `bb N`) */
    var setNames = Object.create(null);
    ((cv && cv.sets) || []).forEach(function (e) {
      if (!e) return;
      if (typeof e === "string") { setNames[e] = 1; return; }
      if (e.index) setNames[e.index] = 1;
      /* тем же экстрактором имён, которым работают параметры: `\mathcal{S}` даёт ровно то
         же слово `mathcal`, которое попало бы в parameters — иначе правило размножается */
      namesOf(str(e.hi) + " " + str(e.raw), { S: 1 }).forEach(function (w) { setNames[w] = 1; });
    });
    function note(name, role, where) {
      if (!name || RESERVED_ATOM[name] === 1 || setNames[name] === 1 || decisionHit(decisions, name)) return;
      var cur = byName[name];
      if (!cur) { byName[name] = { name: name, role: role, provenance: where, mentioned_by: [where] }; return; }
      if (cur.mentioned_by.indexOf(where) < 0) cur.mentioned_by.push(where);
      if (role === "cost" && cur.role !== "cost") cur.role = "cost";
    }
    var keep = keepNames({ decisions: decisions });
    namesOf(obj.expr, keep).forEach(function (n) { note(n, costNames[n] ? "cost" : "data", "objective"); });
    constraints.forEach(function (c) {
      var where = "constraint:" + c.id;
      namesOf(c.lhs + " " + c.rhs, keep).forEach(function (n) {
        var boundish = BOUND_SUFFIX.test(n) || /^n_/.test(n) || /_bar$|_under$/.test(n);
        note(n, boundish ? "data" : (costNames[n] ? "cost" : "unknown"), where);
      });
    });
    var out = sortedKeys(byName).map(function (k) {
      var p = byName[k];
      p.mentioned_by = uniq(p.mentioned_by);
      return p;
    });
    /* a value the caller or the bank supplies turns `unknown` into a bound number: the role stays,
       the presence is recorded, and no default is invented for a name nobody gave */
    var given = ctx && ctx.values ? ctx.values : null;
    /* откуда взялось каждое число — часть задачи, а не мелочь отчёта. Авто-обнаружение в
       assumptionProbe читает `q.via === "assumed"`, но до 15.12 via жил только в отчёте bindValues
       и до параметров не доходил: probe возвращал «no-assumptions» на форме Франции, чей ответ
       целиком держится на заглушке F_bar. Проставляется здесь — единственное место, где имена
       параметров известны (INV-3: второй копии правила не заводим); compileCorpus передаёт в ctx
       те же объявленные имена, что и в банк. */
    var assumedSet = Object.create(null);
    ((ctx && ctx.assumed) || []).forEach(function (k) {
      if (k == null || k === "") return;
      assumedSet[k] = 1; assumedSet[foldParamName(k)] = 1;
    });
    out.forEach(function (p) {
      var k = foldParamName(p.name);
      p.via = (assumedSet[p.name] || assumedSet[k]) ? "assumed"
        : (given && given[p.name] != null && given[p.name] !== "" ? "declared" : null);
    });
    if (given) out.forEach(function (p) {
      if (given[p.name] != null && given[p.name] !== "" && isNum(Number(given[p.name]))) p.value = Number(given[p.name]);
    });
    return out;
  }


  /* the first name in a refused row that answers to a declared decision — the family the pattern
     stands for. Kept separate from the slot harvest because a pattern row's names are indexed. */
  function firstSlotName(c, spec) {
    var hit = "";
    namesOf(str(c.lhs) + " " + str(c.rhs), keepNames(spec)).forEach(function (n) {
      if (hit) return;
      if (decisionHit(spec.decisions, n)) hit = n;
    });
    return hit;
  }
  /* ============================================= row patterns vs finite rows
     A row is a PATTERN when it names a decision family under an index that was never enumerated. The
     test is deliberately structural: the index must be one the statement sums over without sizing
     (`spec.unsized_indices`), and the name carrying it must fold to a declared decision. */
  function resolvePatterns(spec, sets, unsized) {
    unsized = unsized || [];
    if (!unsized.length) return { rows: spec.constraints, patterns: 0, expanded: 0, refused: 0 };
    var enumerated = Object.create(null);
    sortedKeys(sets).forEach(function (k) { enumerated[k] = sets[k].map(String); });
    spec.decisions.forEach(function (d) {
      /* slots the statement itself wrote: `x_1`, `x_2`, `x_3` enumerate the family, whatever index
         letter the binder used. A slot whose tail is an unsized index letter is the pattern, not a member. */
      (d.slots || []).forEach(function (sn) {
        if (sn === d.name || sn.indexOf(d.name + "_") !== 0) return;
        var tail = sn.slice(d.name.length + 1);
        if (!/^[A-Za-z0-9]+$/.test(tail)) return;
        if (unsized.indexOf(tail) >= 0) return;
        if (/^\d+$/.test(tail) || /^[A-Za-z]$/.test(tail) === false) {
          if (!enumerated.__family__) enumerated.__family__ = [];
          if (enumerated.__family__.indexOf(sn) < 0) enumerated.__family__.push(sn);
        }
      });
    });
    var slots = (enumerated.__family__ || []).slice().sort(cmpText);
    delete enumerated.__family__;
    var anySet = sortedKeys(enumerated).length > 0;
    var rows = [], patterns = 0, expanded = 0, refused = 0;
    spec.constraints.forEach(function (c) {
      var hitNames = namesOf(c.lhs + " " + c.rhs, keepNames(spec));
      var patternIx = uniq(unsized.filter(function (ix) {
        /* the row writes the index as a SEGMENT of a decision name (`P_g`) or as the bare family */
        return hitNames.some(function (n) {
          if (!decisionHit(spec.decisions, n)) return false;
          return n.split("_").indexOf(ix) >= 0;
        });
      }));
      if (!patternIx.length) { rows.push(c); return; }
      /* A row that still carries `sum(ix, UNSET, UNSET, …)` for an unsized ix has its dimension INSIDE
         the sum, not in a family name: duplicating it over slots would multiply an expression that is
         itself undefined. Leave it to readRow, which refuses it as `index-sum`. */
      var stuckSum = unsized.some(function (ix) { return sumOverRe(ix).test(str(c.lhs) + " " + str(c.rhs)); });
      if (stuckSum) { rows.push(c); return; }
      patterns++;
      var members = [];
      patternIx.forEach(function (ix) {
        if (enumerated[ix]) enumerated[ix].forEach(function (v) { if (members.indexOf(ix + "=" + v) < 0) members.push(ix + "=" + v); });
      });
      if (!members.length && slots.length) {
        /* the family is enumerated by the slots the statement itself wrote: substitute per slot */
        slots.forEach(function (sn) {
          var clone = cloneRow(c);
          ["lhs", "rhs", "tex"].forEach(function (fld) {
            if (!clone[fld]) return;
            var txt = String(c[fld]);
            patternIx.forEach(function (ix) {
              txt = substituteFamily(txt, ix, sn.slice(sn.lastIndexOf("_") + 1), c, spec);
            });
            clone[fld] = fld === "tex" ? cut(txt, 120) : norm(txt);
          });
          clone.for_index = "slot=" + sn;
          rows.push(clone);
        });
        expanded++;
        return;
      }
      if (members.length) {
        members.sort(cmpText).forEach(function (pair) {
          var bits = pair.split("=");
          var clone = cloneRow(c);
          ["lhs", "rhs", "tex"].forEach(function (fld) {
            if (!clone[fld]) return;
            var txt = String(c[fld]);
            txt = substituteFamily(txt, bits[0], bits[1], c, spec);
            clone[fld] = fld === "tex" ? cut(txt, 120) : norm(txt);
          });
          clone.for_index = pair;
          rows.push(clone);
        });
        expanded++;
        return;
      }
      rows.push(c);
      c.read = false;
      c.cause = "index-sum";
      c.pattern = 1;
      c.why = "the row is a PATTERN over the unsized index " + patternIx.join(",") + " (`" +
        cut(c.lhs + " " + c.op + " " + c.rhs, 46) + "`): it stands for one row per member of that family and the statement never enumerates them, so carrying it as one row would optimise over a cardinality nobody wrote. Supply the index set (compileProblem(tex, {indexSets:{" + patternIx[0] + ":[…]}})) or size the family from the node's records";
      spec.integrity.unresolved.push(failRow(c.tex, "row-pattern",
        "a constraint written against an unenumerated family is a template, not a row: the atlas must say how many members " + patternIx.join(",") + " has before the feasible set has a dimension"));
      refused++;
    });
    if (expanded || refused) {
      spec.integrity.notes.push("row patterns: " + patterns + " row(s) named a decision family under an unsized index — " +
        expanded + " expanded over the members the statement or the caller enumerated, " + refused + " refused");
    }
    return { rows: rows, patterns: patterns, expanded: expanded, refused: refused };
  }
  function cloneRow(c) {
    var out = {};
    Object.keys(c).forEach(function (k) { out[k] = c[k]; });
    out.read = false; out.inert = 0; out.cause = ""; out.why = "";
    return out;
  }
  /* replace `P_g` by the member name for one value of the index. Both spellings the reader can leave
     behind are handled: the family plus the index segment (`P_g`) and the family plus a value. */
  function substituteFamily(text, ix, value, c, spec) {
    var s = str(text);
    var hit = "";
    namesOf(c.lhs + " " + c.rhs, keepNames(spec)).forEach(function (n) {
      if (hit) return;
      if (n.split("_").indexOf(ix) < 0) return;
      if (!decisionHit(spec.decisions, n)) return;
      hit = n;
    });
    if (hit) {
      var parts = hit.split("_"), rebuilt = [];
      parts.forEach(function (seg) { rebuilt.push(seg === ix ? String(value) : seg); });
      var target = rebuilt.join("_");
      var re = new RegExp("(^|[^A-Za-z0-9_])" + hit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![A-Za-z0-9_])", "g");
      return s.replace(re, "$1" + target);
    }
    var re2 = new RegExp("(^|[^A-Za-z0-9_])" + ix + "(?![A-Za-z0-9_])", "g");
    return s.replace(re2, "$1" + String(value));
  }

  /* ==================================================== finalize: read + bind */
  /* compileProblem produced the STRUCTURE. finalizeSpec does the algebra: every row canonicalised
     through the shipped symbolic core, an index set supplied by the caller expanded into the
     explicit rows it names, decision slots harvested from the expanded names, numeric bounds and
     domains read off the rows, and the kind RE-decided from what survived. Rows the core refuses
     keep their cause; rows it accepts are the only ones a solver may see. */
  function finalizeSpec(spec, ctx) {
    ctx = ctx || {};
    if (spec && spec.finalized) return spec;
    var sets = normalizeIndexSets(ctx.indexSets);
    var drop = indexTokens(sets);
    if (sortedKeys(sets).length) {
      spec.objective.expr = expandIndexSets(spec.objective.expr, sets);
      spec.objective.terms = addTerms(spec.objective.expr).map(function (t) {
        var pp = termParts(t.text);
        return { coef: (t.sign === "-" ? "-" : "") + pp.coef, var: pp.var, text: (t.sign === "-" ? "-" : "") + pp.text };
      });
      /* A row that speaks an indexed quantity stands for ONE ROW PER INDEX VALUE — `0 <= P_g` under
         g={1,2} is two constraints, not one doubled. The statement writes the pattern; the enumerated
         set is what makes it finite. Without the duplication the compiled LP has one capacity for two
         generators, which is dimensionally wrong in the direction that flatters the answer. */
      var blown = [];
      spec.constraints.forEach(function (c) {
        expandRow(c, sets).forEach(function (v) { blown.push(v); });
      });
      if (blown.length > MAX_EXPANSION) {
        spec.integrity.notes.push("row expansion needs " + blown.length + " rows; above " + MAX_EXPANSION +
          " the statement is left as written rather than truncated — the index set is refused");
      } else {
        blown.forEach(function (c, i) { c.id = "p" + (i + 1); });
        spec.constraints = blown;
      }
      spec.integrity.notes.push(setsNote(sets));
    }
    /* Decision slots: the binder names a FAMILY (`\Delta P^g`), the rows name the slots that answer to it
       (`\Delta P^g_t`). Index letters are removed from BOTH names before comparing, because the binder
       carries the index and the row carries the index plus a time slot: a plain prefix test misses
       `Delta_P_t_g` against `Delta_P_g`, which is the ordinary France redispatch case. */
    var keep1 = Object.create(null);
    spec.decisions.forEach(function (d) { keep1[d.name] = 1; });
    var fdrop = indexDrop(spec, sets);
    /* the indices the statement sums over WITHOUT enumerating, minus any the caller sized: these decide
       both whether a name is a FAMILY PATTERN (`x_g`) or a member (`x_1`), and whether a row that still
       carries an unexpanded `sum(...)` is a row at all. */
    var sizedKeys = sortedKeys(sets);
    var unsized = uniq((spec.integrity.index_sets || [])
      .filter(function (st) { return st && st.kind !== "range" && st.index && sizedKeys.indexOf(st.index) < 0; })
      .map(function (st) { return st.index; }));
    /* a slot of a decision is either the family with its index segments dropped (`Delta_P_t_g` answers
       to `Delta_P_g`) or the family name followed by ONE index value (`x_1`, `P_2`). The second rule is
       a suffix test, not a fold, because the value need not be a declared index: `\min_x` over rows in
       `x_1 … x_400` enumerates its slots inside the rows, not in an index set, and a fold cannot see
       that. A SUFFIX is the whole safety of the rule — the boundary underscore plus a single token means
       `p_bar` is never a slot of `p`, so a barred parameter cannot be promoted into a column. */
    function isSlotOf(name, dec) {
      if (familyKey(name, fdrop) === familyKey(dec, fdrop)) return true;
      /* Третье расхождение, которое `fdrop` не накрывает: binder несёт индекс MESTA (`Delta_P^g` →
         `Delta_P_g`), а строка — индекс времени плюс позицию после развёртки (`Delta_P^g_t` →
         `Delta_P_t_1`). Множество сбрасываемых строит сам оператор суммы, поэтому `t` и цифры в нём
         нет, и ordinary France redispatch лишался всех колонок: решатель требовал ЧИСЛО для
         `Delta_P_t_1`, которая и есть его переменная (замерено 15.12: 2416 прочитанных строк,
         0 решённых форм). То же правило, что в slotMatch: имена равны с точностью индексных
         сегментов — одиночных букв и цифр. Barred-имена не сливаются (`DeltaP_bar` → `delta_p_bar`
         ≠ `delta_p`), поэтому параметр не превращается в колонку. */
      var ka = indexFreeKey(name), kd = indexFreeKey(dec);
      /* непустой корень обязателен: у имени из одних индексов (`c_1` = буква+цифра) корень пуст,
         и без проверки пустота совпала бы с пустотой любого такого же имени — каждый costs-
         параметр стал бы слотом решения (замерено на §6.2a: slots ["P_1","P_2","c_1","c_2"]) */
      if (ka && kd && ka === kd) return true;
      var s = str(name), d = str(dec);
      if (s.length <= d.length + 1 || s.indexOf(d + "_") !== 0) return false;
      var tail = s.slice(d.length + 1);
      return /^[A-Za-z0-9]+$/.test(tail);
    }
    spec.decisions.forEach(function (d) {
      var slots = Object.create(null);
      /* keep1 seeds the scan with the DECISION names, so a bare one-letter binder (`\min_x` with rows
         in `x`) still harvests: namesOf drops single letters that no decision declared, because a lone
         letter in a row is an index or an operator label. Every multi-letter name of the row is offered
         regardless — the family test, not the seed, decides membership. */
      spec.constraints.forEach(function (c) {
        namesOf(c.lhs + " " + c.rhs, keep1).forEach(function (n) { if (isSlotOf(n, d.name)) slots[n] = 1; });
      });
      namesOf(spec.objective.expr, keep1).forEach(function (n) { if (isSlotOf(n, d.name)) slots[n] = 1; });
      /* `x_g` under an unsized g is the FAMILY, not a member: letting it into the slot list gives the
         solver a column that stands for an unknown number of units — the same invention the row pattern
         refuses. Only enumerated members (x_1 … x_n) are columns. */
      d.slots = sortedKeys(slots).filter(function (sn) {
        if (sn.indexOf(d.name + "_") !== 0) return true;
        var tail = sn.slice(d.name.length + 1);
        return !(unsized.indexOf(tail) >= 0);
      });
      d.indexed_by = uniq(d.indexed_by ? str(d.indexed_by).split(",") : []).filter(Boolean).join(",");
    });
    /* ---- row PATTERNS over an unsized family ----
       `0 \le P_g` inside `\min_{P_g}` is not one constraint: it is one constraint PER MEMBER of the
       fleet g, and the statement rarely enumerates g. Two honest outcomes:
         · the family's members ARE known — the caller sized the index, or the statement itself writes
           `x_1 … x_n` — so the pattern expands to one row per enumerated slot;
         · they are NOT — the row is refused as `index-sum`, because optimising over a single invented
           unit changes the dimension of the problem, and a wrong dimension is a wrong answer that
           looks right (this is exactly what the shipped LaTeX reader did with its 0…24 default).
       Before this pass, a France dispatch statement with unsized g compiled as a ONE-generator LP —
       `solveProblem` returned `P_g = 40` as though the fleet had one unit. 561 of 678 rows the corpus
       reported as readable were patterns of this kind. */
    var patterns = resolvePatterns(spec, sets, unsized);
    spec.constraints = patterns.rows;
    /* rows: read or refused, cause named. This runs AFTER the slot harvest on purpose — whether a row is
       affine is a question about the decisions the binder declared, and the harvest is what says which
       names those are. Reading first would grade a row against a decision list that is still incomplete. */
    /* absolute values first: the split is a rewrite of the ROW, and it must happen while rows are still
       text. Once canonical() has run, |u| is an opaque power atom and the information that the row was a
       bound on a scalar is gone — which is precisely how 208 linear France rows were labelled nonlinear. */
    var absSplit = splitAbsRows(spec);
    spec.constraints.forEach(function (c) {
      if (c.pattern) return;   /* already refused as a row pattern: the algebra may be readable, the DIMENSION is not */
      readRow(spec, c);
    });
    /* A decision the rows never speak: the binder named something and the statement then constrained
       something else. France writes `\min_x` over rows in `P^g_t` and `V_i` — `x` is a placeholder, not
       a decision. Reporting it is a finding about the statement, and it is why such a problem cannot
       be solved: nothing in it depends on the named choice. */
    spec.decisions.forEach(function (d) {
      if ((d.slots || []).length) return;
      integrity_unbound(spec, d.name);
    });
    function integrity_unbound(sp2, name) {
      /* Имена, которыми говорят СТРОКИ, но которые binder не объявил: без них отказ
         `decision-unbound` неремонтопригоден — нужен именно список, иначе дефект постановки
         всю жизнь считается нехваткой данных (замерено на Франции: 2184 имени `u_*_ch/_dis`
         были записаны в дефицит чисел, хотя чисел хватало — не хватало объявления решения).
         `parameters` на этом шаге ещё пусты (они собираются ниже), поэтому имена читаются
         из строк тем же экстрактором, которым собираются параметры. */
      var keep1 = Object.create(null); keep1[name] = 1;
      var root = String(name).replace(/_[A-Za-z0-9]+$/, "") || String(name);
      var seen = Object.create(null), near = [];
      (sp2.constraints || []).forEach(function (c) {
        namesOf(str(c.lhs) + " " + str(c.rhs), keep1).forEach(hit);
      });
      if (sp2.objective) namesOf(str(sp2.objective.expr), keep1).forEach(hit);
      function hit(n) {
        if (n === name || seen[n] || n.indexOf(root + "_") !== 0) return;
        seen[n] = 1; near.push(n);
      }
      near = uniq(near).slice(0, 6);
      sp2.integrity.unresolved.push({ tex: name, cause: "decision-unbound",
        declared_elsewhere: near,
        why: "the binder declares `" + name + "` but no row of the statement mentions it or any slot of it: the named choice is a placeholder while the rows speak other names, so nothing constrains it"
          + (near.length ? "; the rows use " + near.join(", ") + " — those families must be declared by the binder, not supplied as data" : "") });
    }
    /* A row that mentions no slot of any decision is NOT an unread row. Two different claims were being
       made with one flag, and the cheaper one was winning: `c_3 <= 5` inside `\min_x c_1 x_1 + c_2 x_2`
       was parsed COMPLETELY — the algebra is known, affine, atom-free — and what it says is that it does
       not restrict the choice. Marking that `read = false` cost three things at once: it inflated the
       refusal census with rows nobody failed to read (362 of them across the corpus, larger than every
       real cause combined), it made the bank report 0 % of rows readable, and it WEAKENED the
       invisibility proof, because a row known to name no decision is exactly the evidence that a
       parameter cannot reach the argmin (the `DECIDING_REFUSAL` workaround this replaces).
       So: the row stays read, and carries `inert` — read, and outside the feasible set. A row the reader
       could NOT take (`index-sum`, `nonlinear-atom`, `unparsable`, `ratio`, `domain`) stays unread: that
       is a loss, and loss caps the answer. */
    var inertCount = 0;
    spec.constraints.forEach(function (c) {
      if (!c.read) return;
      var hit = rowDecisionSlots(spec, c);
      if (hit.length) { c.inert = 0; return; }
      c.inert = 1; inertCount++;
      c.cause = "no-decision";
      c.why = "the row was read and is " + (c.degree > 1 ? "non-linear" : "affine") +
        ", but it mentions no declared decision: it defines or bounds a parameter, so it is not part of a feasible set over the choice";
    });
    /* domains and numeric bounds written as rows: `0 <= p_{i,t} <= \bar p_i` */
    spec.constraints.forEach(function (c) {
      if (!c.read) return;
      var hits = rowDecisionSlots(spec, c);
      if (hits.length !== 1) return;
      var dec = findDecision(spec.decisions, hits[0]);
      if (!dec) return;
      /* граница семейства законна ТОЛЬКО когда строка называет ровно ОДИН слот.
         `\sum_g P_g \ge 6` называет семью целиком — это ограничение системы, а не
         нижняя граница каждой мощности; прежний разбор превращал его в `P_g \ge 6`
         для всех g (замерено 15.12: min \sum P при \sum P \ge 6 давало 12 вместо 6,
         а вместе с P_g \le 4 — ложную несовместимость). Строка остаётся в таблице
         как обычная строка, просто она не задаёт границы. */
      var rowNames = namesOf(c.lhs + " " + c.rhs, keepNames(spec));
      var slotsHit = uniq((dec.slots && dec.slots.length ? dec.slots : [dec.name])
        .filter(function (n) { return rowNames.indexOf(n) >= 0; }));
      if (slotsHit.length !== 1) return;
      var lo, hi;
      if (isNum(Number(c.rhs)) && /^[0-9.+-]+$/.test(str(c.rhs))) {
        var v = Number(c.rhs);
        if (c.op === "<=" || c.op === "<") hi = v; else if (c.op === ">=" || c.op === ">") lo = v;
      } else if (isNum(Number(c.lhs)) && /^[0-9.+-]+$/.test(str(c.lhs))) {
        var v2 = Number(c.lhs);
        if (c.op === "<=" || c.op === "<") lo = v2; else if (c.op === ">=" || c.op === ">") hi = v2;
      }
      /* граница ПРИНАДЛЕЖИТ СЛОТУ, а не семейству. Строка `x_1 \le 9` ограничивает
         первую колонку; прежний запись в dec.lower/upper распространяла её на ВСЕ слоты
         (замерено 15.12: min x_1+3x_2 при x_1+x_2=10, x_1\le9, x_2\le8 давала 14 вместо
         12 — дешёвая колонка получала дорогую границу). Семейная граница остаётся
         ОХРАНЯЮЩИМ конвертом (envelope) для UI и для слотов без своей строки. */
      var sb = dec.slot_bounds || (dec.slot_bounds = Object.create(null));
      var one = sb[slotsHit[0]] || (sb[slotsHit[0]] = { lower: null, upper: null });
      if (lo != null) {
        one.lower = isNum(one.lower) ? Math.max(one.lower, lo) : lo;
        one.lower_row = c.id;
        dec.lower = isNum(dec.lower) ? Math.max(dec.lower, lo) : lo;
      }
      if (hi != null) {
        one.upper = isNum(one.upper) ? Math.min(one.upper, hi) : hi;
        one.upper_row = c.id;
        dec.upper = isNum(dec.upper) ? Math.min(dec.upper, hi) : hi;
      }
    });
    spec.constraints.forEach(function (c) { if (c.read) c.row_kind = classifyRowKind(c.lhs, c.op, c.rhs, spec.decisions); });
    /* kind, re-decided from what survived */
    var causes = Object.create(null), readCount = 0, inertRead = 0;
    spec.constraints.forEach(function (c) {
      if (c.read) { readCount++; if (c.inert) inertRead++; return; }
      causes[c.cause || "unreadable"] = (causes[c.cause || "unreadable"] || 0) + 1;
    });
    var eligible = readCount - inertRead;
    var discrete = spec.decisions.filter(function (d) { return d.domain === "binary" || d.domain === "integer"; });
    var quadratic = !!causes.quadratic;
    var hasAtom = !!causes["nonlinear-atom"];
    var indexLeft = !!causes["index-sum"];
    var kind = spec.kind;
    if (!spec.decisions.length) kind = "unknown";
    else if (discrete.length) kind = "MILP";
    else if (quadratic || (hasAtom && /norm|pw/.test(sortedKeys(causes).join()))) kind = "QP";
    /* A class may only be claimed when at least one row RESTRICTS the choice. `\min_x c_3 <= 5` is a
       readable statement but not an optimisation problem over x — calling it LP would promise a feasible
       set that the statement never wrote. */
    else if (!eligible) kind = "unknown";
    else if (spec.kind === "stochastic-LP" || spec.kind === "dynamic-LP") kind = spec.kind;
    else kind = "LP";
    spec.kind = kind;
    /* A snapshot of the integrity findings at read time. solveProblem refuses a row it cannot bind
       and records that on the ROW; a consumer (or the verdict) that needs to know whether the whole
       statement was read cleanly must not have the list mutated underneath it. */
    spec.integrity.compiled_unresolved = spec.integrity.unresolved.length;
    spec.integrity.compiled_dropped = spec.integrity.dropped_atoms;
    spec.counts = { rows: spec.constraints.length, read: readCount, refused: spec.constraints.length - readCount,
      kinds: countKinds(spec.constraints), causes: sortedKeys(causes).reduce(function (o, k) { o[k] = causes[k]; return o; }, Object.create(null)) };
    /* parameters harvested over the expanded names, so `c_g` bound to {c_1,c_2} is visible */
    spec.parameters = collectParameters(spec.objective, spec.constraints, spec.decisions, { sets: spec.integrity.index_sets }, ctx);
    /* a declared parameter the rows no longer mention after expansion is not a gap: say which rows
       still need it */
    /* every index the statement sums over without saying how many members it has: this is the
       dimension gap, stated as data rather than as prose */
    /* FIX(b1) 2026-12-15 (ADR-016 §8 defect (b)): the same list is computed above with the sized
       letters removed, and this second computation did not remove them — `unsized_indices` reported
       `g` for a statement whose `g` the caller had just enumerated, which is the one diagnostic an
       atlas reader quotes when deciding whether to supply a set. Reuse the pre-expansion answer
       instead of recomputing a worse one; the pre-expansion line is the only place sizedKeys exists. */
    spec.unsized_indices = unsized;
    /* FIX(b2) 2026-12-15 (ADR-016 §8 defect (b)): the classification note was written by the
       PRE-expansion decision (finalize re-decides `kind` after expansion but nothing rewrote the
       note), so a statement that converted under a supplied set still read "none of the 5 row(s)
       survived the read" while its own counts said read: 61, refused: 0. Reports quote the note.
       When the note is contradicted by the counts it is replaced by one computed FROM the counts —
       nothing is asserted here that the row table does not already say. */
    if (spec.classification && spec.counts && spec.counts.rows) {
      var stale = /none of the (\d+) row\(s\) survived/.exec(str(spec.classification.note));
      if (stale && (Number(stale[1]) !== spec.counts.rows || spec.counts.read > 0)) {
        spec.classification.note = "re-decided after index expansion: " + spec.counts.read + "/" +
          spec.counts.rows + " row(s) read, " + spec.counts.refused + " refused; kind " + spec.kind;
      }
    }
    spec.integrity.notes.push("read " + readCount + "/" + spec.constraints.length + " row(s); refused causes: " +
      (sortedKeys(causes).length ? sortedKeys(causes).map(function (k) { return k + "=" + causes[k]; }).join(", ") : "none"));
    spec.finalized = 1;
    return spec;
  }
  function normalizeIndexSets(src) {
    var out = Object.create(null);
    if (!src || typeof src !== "object") return out;
    sortedKeys(src).forEach(function (k) {
      var v = src[k];
      if (!Array.isArray(v) || !v.length) return;
      out[k] = v.slice(0, MAX_INDEX).map(function (x) { return x; });
    });
    return out;
  }
  function indexTokens(sets) {
    /* the tokens family-matching must ignore: index letters and the values they take */
    var drop = Object.create(null);
    sortedKeys(sets).forEach(function (k) {
      drop[k] = 1;
      sets[k].forEach(function (v) { drop[str(v)] = 1; });
    });
    return drop;
  }
  /* every index the statement binds, plus the values a caller enumerated: these are slot dimensions,
     not parts of a name, so family matching strips them from both sides before comparing */
  function indexDrop(spec, sets) {
    var o = indexTokens(sets || {});
    (spec.integrity.index_sets || []).forEach(function (s) {
      if (!s.index) return;
      o[s.index] = 1;
      /* `\sum_{i,t}` registers under the FOLDED name `it`, but the two spellings of the same slot
         survive differently elsewhere: a row writes `p_it` (applyScript joins the letters) while the
         binder folds to `p_i_t` (the reader splits the bare underscore run). Dropping only `it`
         leaves `p` against `p_i_t` — no match, and 15 France storage nodes lost their whole decision
         set that way. The parts of a composite index drop as well, so both spellings land on `p`. */
      str(s.raw).split(/[,\s]+/).forEach(function (part) {
        var q = safeIdent(part, "");
        if (q) o[q] = 1;
      });
    });
    return o;
  }
  /* every value combination an indexed row stands for, in a deterministic order */
  function expandRow(c, sets) {
    var bound = sortedKeys(sets);
    if (!bound.length) return [c];
    /* Two different claims an index makes, and they expand OPPOSITE ways:
         `\sum_g P_g = D` under g={1,2}  ->  ONE row  `P_1 + P_2 = D`   (the sum stands for addition)
         `0 \le P_g`         under g={1,2}  ->  TWO rows `0<=P_1`, `0<=P_2`  (a free index is bound)
       Treating the first as the second is what produced two balance rows each carrying one unit and a
       feasibility verdict of infeasible for a dispatch problem that is plainly solvable. */
    var summed = bound.filter(function (ix) { return hasSumOver(c, ix); });
    if (summed.length) {
      var part = Object.create(null);
      summed.forEach(function (ix) { part[ix] = sets[ix]; });
      c.lhs = expandIndexSets(c.lhs, part);
      c.rhs = expandIndexSets(c.rhs, part);
      c.tex = cut(expandIndexSets(str(c.tex), part), 120);
      c.sum_expanded = summed.join(",");
    }
    var uses = bound.filter(function (ix) { return summed.indexOf(ix) < 0 && indexUsed(c, ix); });
    if (!uses.length) return [c];
    var combos = [{}];
    uses.forEach(function (ix) {
      var next = [];
      combos.forEach(function (cm) {
        sets[ix].forEach(function (v) {
          var cp = Object.create(null);
          sortedKeys(cm).forEach(function (kk) { cp[kk] = cm[kk]; });
          cp[ix] = String(v); next.push(cp);
        });
      });
      combos = next;
    });
    if (combos.length > MAX_ROWS) return [c];
    return combos.map(function (cm) {
      var out = {};
      Object.keys(c).forEach(function (kk) { out[kk] = c[kk]; });
      out.tex = str(c.tex);
      ["lhs", "rhs", "tex"].forEach(function (fld) {
        if (!out[fld]) return;
        var txt = String(c[fld]);
        sortedKeys(cm).forEach(function (ix) { txt = substituteIndex(expandOne(txt, ix, sets[ix].length ? [cm[ix]] : []), ix, cm[ix]); });
        out[fld] = fld === "tex" ? cut(txt, 120) : norm(txt);
      });
      out.for_index = sortedKeys(cm).map(function (ix) { return ix + "=" + cm[ix]; }).join(",");
      return out;
    });
  }
  /* replace every sum() over `ix` with the single term for one value (the row is that one value now) */
  function expandOne(text, ix, one) {
    var s = str(text), out = "", i = 0;
    while (i < s.length) {
      var m = /^sum\(([^,]*),([^,]*),([^,]*),/.exec(s.slice(i));
      if (!m || norm(m[1]) !== ix) { out += s.charAt(i); i++; continue; }
      var kk = i + m[0].length, body = "", depth = 1;
      for (; kk < s.length; kk++) {
        var ch = s.charAt(kk);
        if (ch === "(") depth++;
        else if (ch === ")") { depth--; if (!depth) break; }
        body += ch;
      }
      out += one.length ? "(" + substituteIndex(body, ix, one[0]) + ")" : s.slice(i, kk + 1);
      i = kk + 1;
    }
    return norm(out);
  }
  /* "sum(g," with the index as a whole identifier segment — never `sum(go,…)`. Built once so
     every index test in this module uses the same pattern. */
  function sumOverRe(ix) {
    return new RegExp("sum\\(\\s*" + ix + "(?![A-Za-z0-9_])");
  }
  function hasSumOver(c, ix) {
    return sumOverRe(ix).test(str(c.lhs) + " " + str(c.rhs));
  }
  function indexUsed(c, ix) {
    if (sumOverRe(ix).test(str(c.lhs) + " " + str(c.rhs))) return true;
    /* FIX(a) 2026-12-15 (ADR-016 §8 defect (a), filed by tools/index-sets-check.js's README):
       the old test counted ANY identifier whose `_`-segments contained the letter. That makes an
       applied function look like an indexed quantity: `g(x_t,u_t) \le \xi_t` renders to
       `g*(x_t,u_t)`, the token `g` matches the fleet letter, and ONE row is fanned into |g| rows
       (measured: form 4 rows 2 -> 16 at |g|=15, 65 at |g|=64; renaming `g(` to `h(` returns 2).
       The row count of a form must not depend on a set that form never uses. An index use now
       requires the letter to qualify a NAME — a whole `_`-segment of a multi-segment identifier
       (`P_g_t`, `c_g`, `x_i`) — which is exactly what an indexed quantity looks like after folding.
       A bare `g` / `g*(...)` is an operator, and `hasSumOver` above still owns the `\sum_g` case. */
    var re = /[A-Za-z][A-Za-z0-9_]*/g, m, text = str(c.lhs) + " " + str(c.rhs) + " " + str(c.tex);
    while ((m = re.exec(text))) {
      var segs = m[0].split("_");
      if (segs.length > 1 && segs.indexOf(ix) >= 0) return true;
    }
    return false;
  }
  function familyKey(name, drop) {
    /* `_` is the separator this algebra folds names with, so an index is a whole SEGMENT of an
       identifier: the same rule substituteIndex uses when it expands a sum. The first version of this
       function deleted SUBSTRINGS instead, and that is arithmetically wrong — under i={1,10} the "1"
       inside `x_{10}` was eaten, leaving a name that matched nothing, while an index letter "c" erased
       the first letter of `cost`. Dropping whole segments fixes both. A name that is nothing but
       indices (`p_it` under i,t) folds to "", which is what the bare family name folds to as well: the
       author wrote one family, and matching them is the intent, not an accident. */
    var segs = str(name).toLowerCase().split("_"), d = drop || {}, kept = [];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (!s) continue;
      if (d[s] === 1) continue;
      kept.push(s);
    }
    return kept.join("_");
  }
  /* which decisions a row speaks, by the slot list finalizeSpec just built */
  function rowDecisionSlots(spec, c) {
    var out = [], keep = keepNames(spec);
    namesOf(c.lhs + " " + c.rhs, keep).forEach(function (n) {
      for (var i = 0; i < spec.decisions.length; i++) {
        var d = spec.decisions[i];
        if (d.name === n || (d.slots || []).indexOf(n) >= 0) { if (out.indexOf(d.name) < 0) out.push(d.name); break; }
      }
    });
    return out.sort(cmpText);
  }
  function setsNote(sets) {
    var parts = sortedKeys(sets).map(function (k) { return k + "=" + sets[k].length; });
    return "index sets expanded from the caller: " + parts.join(", ") + " — an index sum is only expanded over a set somebody wrote down";
  }

  /* ============ декомпозиция системы по связным компонентам ============
     Компонента = множество слотов решений, скреплённых хотя бы одной прочитанной строкой.
     Две компоненты не имеют общей строки, следовательно их допустимые множества независимы,
     а цель (сумма по всем колонкам) распадается на сумму целей: решение по частям точно. */
  function componentsOf(spec, read, colList) {
    var parent = Object.create(null);
    colList.forEach(function (n) { parent[n] = n; });
    function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
    function union(a, b) { var ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }
    var rowSlots = read.map(function (c) {
      var seen = Object.create(null), out = [];
      NAME_RE.lastIndex = 0;
      var text = str(c.lhs) + " " + str(c.rhs), m;
      while ((m = NAME_RE.exec(text))) if (m[0] in parent && !seen[m[0]]) { seen[m[0]] = 1; out.push(m[0]); }
      out.sort(cmpText);
      for (var i = 1; i < out.length; i++) union(out[0], out[i]);
      return out;
    });
    var groups = Object.create(null);
    sortedKeys(parent).forEach(function (n) { var r = find(n); (groups[r] = groups[r] || []).push(n); });
    var lists = sortedKeys(groups).map(function (k) { return groups[k]; });
    /* детерминизм: порядок компонент не зависит от порядка имён в строках */
    lists.sort(function (a, b) { return cmpText(a[0], b[0]); });
    return lists.map(function (list, i) {
      var keep = Object.create(null);
      list.forEach(function (n) { keep[n] = 1; });
      return { index: i, slots: list, keep: keep, rows: [] };
    });
  }
  function solveComponents(spec, read, affine, dropped, objForm, values, minimise, comps, opts, shadowed) {
    /* строка принадлежит компоненте, если её слоты там; строка без слотов (данные) не разделяет
       множество: она одна и та же во всех компонентах и в монолите */
    affine.forEach(function (item) {
      var owner = -1;
      var names = sortedKeys(item.form.coefs);
      for (var j = 0; j < names.length; j++) {
        for (var k = 0; k < comps.length; k++) {
          if (comps[k].keep[names[j]]) { if (owner < 0) owner = k; else if (owner !== k) return null; }
        }
      }
      if (owner < 0) return;
      comps[owner].rows.push(item);
    });
    var live = comps.filter(function (c) { return c.rows.length || c.slots.length; });
    if (live.length < 2) return null;
    if (live.length > MAX_COMPONENTS) return null;
    var out = { status: null, solution: Object.create(null), duals: Object.create(null), basis: [],
      objective: 0, rows_used: 0, rows_refused: dropped.length, rows_inert: 0, residuals: [],
      iterations: 0, shadowed_values: shadowed, infeasible_reason: "",
      decomposition: { components: live.length,
        columns_total: comps.reduce(function (a, c) { return a + c.slots.length; }, 0),
        largest: comps.reduce(function (a, c) { return Math.max(a, c.slots.length); }, 0),
        per_component: [] } };
    var capped = false, failed = null;
    live.forEach(function (c) {
      var sub = Object.create(null);
      sub.kind = spec.kind; sub.direction = spec.direction;
      sub.decisions = spec.decisions.map(function (d) {
        var sl = (d.slots && d.slots.length ? d.slots : [d.name]).filter(function (n) { return c.keep[n]; });
        if (!sl.length) return null;
        return Object.assign(Object.create(null), d, { slots: sl });
      }).filter(Boolean);
      if (!sub.decisions.length) return;
      sub.constraints = c.rows.map(function (item) { return item.row; });
      /* integrity относится ко всей форме; в компоненте не удваиваем кап — он посчитан снаружи */
      sub.integrity = Object.assign(Object.create(null), spec.integrity, { dropped_atoms: 0 });
      sub.objective = { expr: "", sense: spec.objective.sense, terms: [] };
      sub.parameters = spec.parameters;
      sub.provenance = Object.assign(Object.create(null), spec.provenance,
        { component: c.index + 1, component_slots: c.slots.length });
      var own = Object.create(null);
      sortedKeys(objForm.coefs || {}).forEach(function (n) { if (c.keep[n]) own[n] = objForm.coefs[n]; });
      var r = solveProblem(sub, { values: values, indexSets: opts.indexSets,
        maxIterations: opts.maxIterations, __component: 1,
        __affine: c.rows, __objForm: { ok: true, coefs: own, squares: Object.create(null),
          constant: 0, unexact: 0 } });
      var good = r.status === "optimal" || r.status === "optimal-under-reading";
      out.decomposition.per_component.push({ index: c.index + 1, columns: c.slots.length,
        rows_used: r.rows_used, status: r.status, objective: r.objective,
        reason: good ? "" : cut(str(r.infeasible_reason || r.status), 110),
        sample: c.slots.slice(0, 3) });
      if (!good) { if (!failed) failed = r; return; }
      sortedKeys(r.solution || {}).forEach(function (k) { out.solution[k] = r.solution[k]; });
      sortedKeys(r.duals || {}).forEach(function (k) { out.duals[k] = r.duals[k]; });
      out.basis = out.basis.concat(r.basis || []);
      out.residuals = out.residuals.concat((r.residuals || []).slice(0, 4));
      out.objective = round(out.objective + (Number(r.objective) || 0));
      out.rows_used += r.rows_used || 0;
      out.rows_inert += r.rows_inert || 0;
      out.iterations += r.iterations || 0;
      if (r.status === "optimal-under-reading") capped = true;
    });
    if (failed) {
      var fr = out.decomposition.per_component.filter(function (x) { return x.columns === 0; });
      out.status = failed.status; out.solution = null; out.duals = null; out.objective = null;
      out.basis = []; out.residuals = [];
      out.infeasible_reason = "компонента " + (fr.length ? fr[0].index : 1) + " из " +
        live.length + " не решается: " + str(failed.infeasible_reason || failed.status) +
        " — в системе с независимыми частями отказ одной компоненты отказывает всей задаче";
      out.decomposition.failed = out.decomposition.per_component.filter(function (x) {
        return x.status !== "optimal" && x.status !== "optimal-under-reading"; });
      return out;
    }
    var unread = spec.constraints.filter(function (cc) { return !cc.read; }).length;
    out.rows_refused += unread;
    out.status = (capped || spec.integrity.dropped_atoms > 0 || dropped.length || unread)
      ? "optimal-under-reading" : "optimal";
    out.basis = uniq(out.basis).sort(cmpText);
    out.note = live.length + " независимых компонент(ы): ограничения не связывают их между собой, " +
      "поэтому оптимум суммы — сумма оптимумов, и каждая решается отдельно (самая большая — " +
      out.decomposition.largest + " колонок)";
    return out;
  }

  /* ==================================================== solveProblem */
  /* solveProblem(spec, opts) -> {status, solution, duals, objective, basis, infeasible_reason}
     opts: {values:{name:number}, maxIterations}. status is exactly
       optimal | optimal-under-reading | infeasible | unbounded | not-compiled
     and the delegation is exactly `U.SynthOptimize.linprog` / `qpBox` — no new solver.
     A solution read from a lossy transcription can never be plain `optimal`: any dropped atom or
     any refused row caps the answer at `optimal-under-reading` (ADR §4). */
  function solveProblem(spec, opts) {
    opts = opts || {};
    var refusal = function (reason, detail) {
      return { status: "not-compiled", solution: null, duals: null, objective: null, basis: [],
               infeasible_reason: reason, detail: detail || null };
    };
    if (!spec || !spec.kind) return refusal("no ProblemSpec: nothing was compiled");
    if (spec.kind === "unknown") return refusal("the statement did not compile to a solvable problem: " +
      uniq((spec.integrity.unresolved || []).map(function (u) { return u.cause; })).join(", "));
    if (!spec.decisions.length) return refusal("no decision was named");
    if (!U.SynthOptimize || !U.SynthOptimize.linprog) return refusal("U.SynthOptimize is not loaded: the compiler does not ship a solver of its own");
    /* discrete: the shipped engines are an LP and a box-QP; a branch-and-bound is not */
    var disc = spec.decisions.filter(function (d) { return d.domain === "binary" || d.domain === "integer"; });
    if (disc.length) return refusal("MILP: decisions " + disc.map(function (d) { return d.name; }).join(", ") +
      " are declared discrete and the stand ships no branch-and-bound engine; the LP relaxation would answer a different question than the one the atlas asked");
    var read = (opts.__affine ? opts.__affine.map(function (i) { return i.row; })
      : spec.constraints.filter(function (c) { return c.read && !c.inert; }));
    if (!read.length) return refusal("no row of this problem could be read: " +
      uniq(spec.constraints.map(function (c) { return c.cause || "unreadable"; })).join(", "));
    /* ---- одна семья = одна колонка (замерено 15.12: «unbounded» на решаемом redispatch) ----
       `\sum_g \Delta P^g_t = \Delta P^{imb}` после развёртки по g даёт `Delta_P_t_1 … Delta_P_t_15`,
       а строка границы `\underline{\Delta P}\le\Delta P^g\le\overline{\Delta P}` даёт `Delta_P_1 …
       Delta_P_15`: тот же парк, тот же номер, разница — незакрытый индекс `t`, оставшийся в имени.
       Без сведения ограничены оказываются 15 колонок, а балансу и цели принадлежат другие 15 —
       свободные, и LP честно отвечает «unbounded» на связную задачу.
       Правило синтаксическое и узкое: имена одного семейства (совпадающий корень без индексных
       сегментов) с ОДНИМ И ТЕМ ЖЕ числовым хвостом. Разные номера не сливаются никогда — два разных
       узла или два разных часа не могут стать одной переменной. */
    var slotAlias = Object.create(null), mergedSlots = [];
    (function () {
      var byKey = Object.create(null);
      spec.decisions.forEach(function (d) {
        (d.slots && d.slots.length ? d.slots : [d.name]).forEach(function (sn) {
          var key = indexFreeKey(sn) + "#" + (str(sn).match(/[0-9]+/g) || []).join(",");
          (byKey[key] = byKey[key] || []).push(sn);
        });
      });
      sortedKeys(byKey).forEach(function (key) {
        var list = uniq(byKey[key]);
        if (list.length < 2) return;
        var best = list.slice().sort(function (a, b) {
          return (str(a).split("_").length - str(b).split("_").length) || cmpText(a, b);
        })[0];
        list.forEach(function (n) { if (n !== best) slotAlias[n] = best; });
        mergedSlots.push({ canonical: best, spellings: list.slice().sort(cmpText) });
      });
    })();
    function canonName(n) { return str(slotAlias[n] || n); }
    /* Орфография правится ОДИН раз в алгебраическом тексте строк и цели, а не на каждом
       поиске: иначе `slots[key]` внутри affine-обхода не узнаёт написание и объявляет
       собственную колонку несвязанной переменной (замерено: «unbound parameter Delta_P_t_1»).
       Границы слова обязательны — иначе `Delta_P_t_1` съест префикс `Delta_P_t_10`. */
    var aliasRe = sortedKeys(slotAlias).sort(function (a, b) { return b.length - a.length; })
      .map(function (k) { return [new RegExp("(^|[^A-Za-z0-9_])" + k + "(?![A-Za-z0-9_])", "g"), slotAlias[k]]; });
    function canonText(t) {
      var out = str(t);
      aliasRe.forEach(function (pair) { out = out.replace(pair[0], "$1" + pair[1]); });
      return out;
    }
    /* СЫРОЙ текст цели запоминается до сведения орфографий: кап открытого индекса обязан
       смотреть на то, что написал автор, а не на то, что осталось после алиасов. Алиас
       `Delta_P_t_1 → Delta_P_1` снимает с имени букву индекса, и проверка ниже теряет след
       незакрытого `t` (замерено 15.12 на живой цели Франции: `\sum_g c_g \Delta P^g_t` при
       почасовых строках баланса решалась как «optimal −1.7045e7», хотя цель — семейство из 21
       цели, а строки её колонками баланса не связаны: оптимум сел на предположительные кап
       `F_bar` = весь парк, т.е. продукт продавал число, созданное заглушкой банка). */
    var objectiveRaw = str(spec.objective.expr);
    read.forEach(function (c) { c.lhs = canonText(c.lhs); c.rhs = canonText(c.rhs); });
    spec.objective.expr = canonText(spec.objective.expr);
    function canonCoefs(map) {
      if (!map) return map;
      var out = Object.create(null), touched = 0;
      sortedKeys(map).forEach(function (k) {
        if (!(k in slotAlias)) { out[k] = map[k]; return; }
        touched = 1;
        out[canonName(k)] = (out[canonName(k)] || 0) + map[k];
      });
      return touched ? out : map;
    }
    var values = Object.create(null), shadowed = [];
    function takeValue(name, raw) {
      if (!isNum(Number(raw))) return;
      /* Значение не может занять место решения. Имя параметра и имя слота строятся одним
         способом (`P` + `_` + позиция), поэтому почасовой ряд `P_t_1` (выработка в час 1) и
         колонка `P_t_1` (мощность узла 1) — одно и то же слово в разных смыслах. Молча
         подставить туда число значит выдать ответ, где переменная заменена данными
         (нарушение INV-1); отказ виден в `shadowed_values`, а не спрятан в решении. */
      if (decisionHit(spec.decisions, name)) { shadowed.push({ name: name, value: Number(raw) }); return; }
      values[name] = Number(raw);
    }
    (spec.parameters || []).forEach(function (q) { takeValue(q.name, q.value); });
    if (opts.values) sortedKeys(opts.values).forEach(function (k) { takeValue(k, opts.values[k]); });
    /* columns: every slot name the rows carry, free decisions split into + / - */
    var cols = Object.create(null), colList = [];
    function col(name) {
      if (!(name in cols)) { cols[name] = colList.length; colList.push(name); }
      return cols[name];
    }
    var slotOf = Object.create(null);
    spec.decisions.forEach(function (d) {
      /* слоты приводятся к одной орфографии ДО построения колонок: иначе границы ищутся по
         `Delta_P_1`, а цель несёт `Delta_P_t_1` */
      if (d.slots && d.slots.length) d.slots = uniq(d.slots.map(canonName));
      /* when the rows name the slots, the family name is a PATTERN, not a variable: giving it its own
         column would add an unconstrained degree of freedom the author never had */
      var slots = (d.slots && d.slots.length) ? uniq(d.slots.slice()) : [d.name];
      slotOf[d.name] = slots;
      slots.forEach(col);
    });
    /* the map the algebra needs: slot name -> decision. Passing `slotOf` (decision -> slots) to the
       affine walk makes every slot look like an UNBOUND PARAMETER, because the lookup is by slot. */
    var slotByName = slotMap(slotOf);
    /* кап колонок перенесён ниже, после aффинного разбора: до него неизвестно, распадается ли
       система на независимые части, а отказывать надо только когда распада нет */
    /* Only what a READ row or the objective actually needs: a parameter that appears solely in a row
       this compiler refused must not block the solve, because refusing it already removed it from the
       feasible set — and that is exactly what the status cap below then reports honestly. */
    var needed = Object.create(null);
    /* Family-aware: `Delta_P_t_1` IS the decision `\Delta P^g` at position 1, so it must not be
       demanded as a number. `slotMatch` (not a name table) is the single rule used everywhere. */
    function isCol(n) { return !!decisionHit(spec.decisions, n); }
    var keepS = keepNames(spec);
    read.forEach(function (c) {
      namesOf(c.lhs + " " + c.rhs, keepS).forEach(function (n) { if (!isCol(n)) needed[n] = (needed[n] || 0) + 1; });
    });
    namesOf(spec.objective.expr, keepS).forEach(function (n) { if (!isCol(n)) needed[n] = (needed[n] || 0) + 1; });
    var missing = sortedKeys(needed).filter(function (k) { return !isNum(values[k]) && RESERVED_ATOM[k] !== 1; });
    if (missing.length) return refusal("unbound parameter(s): " + missing.slice(0, 24).join(", ") +
      (missing.length > 24 ? " …" : "") + " — a name the statement uses without a value. No number was invented for it; solveProblem(spec, {values:{…}}) makes this answerable");
    /* ---- открытый индекс в цели = отказ, а не лишняя колонка ----
       Строки развёрнуты по всемsupply индексам, а цель `\sum_g c_g P^g_t` остаётся с живым `t`:
       у неё нет одного значения, она — семейство целей. Прежняя обработка подставляла в имена
       цифру g и оставляла букву t, из-за чего появлялись колонки `P_t_1…P_t_n` поверх уже
       существующих `P_1_1…`: лишняя степень свободы без строк → «unbounded» на связной задаче
       (замерено 15.12: g=3,t=2 давало 9 колонок вместо 6). Сумму по t компилятор тоже не
       берётся дописывать — это меняла бы задачу (INV-1: не изобретать). Правильный ответ —
       попросить автора закрыть индекс: `\sum_t \sum_g …`. */
    var sizedSets = normalizeIndexSets(opts.indexSets), sizedIdx = sortedKeys(sizedSets);
    if (sizedIdx.length) {
      var openIdx = Object.create(null);
      /* и сырая, и приведённая запись: алиас не имеет права прятать след открытого индекса */
      namesOf(objectiveRaw, keepS).concat(namesOf(spec.objective.expr, keepS)).forEach(function (n) {
        var segs = str(n).split("_");
        sizedIdx.forEach(function (ix) { if (segs.indexOf(ix) >= 0) openIdx[ix] = (openIdx[ix] || 0) + 1; });
      });
      var openList = sortedKeys(openIdx);
      if (openList.length) return refusal("the objective leaves the index " +
        openList.map(function (k) { return "`" + k + "`"; }).join(", ") +
        " open while " + (openList.length > 1 ? "they are" : "it is") + " sized (" +
        openList.map(function (k) { return k + "=" + sizedSets[k].length; }).join(", ") +
        "): the rows are one statement per value, the objective is a family of objectives. Write " +
        "\sum_{" + openList[0] + "} around the objective to price every period, or drop the set to keep a single period");
    }
    /* affine rows -> (a, op, k) triples. Компонент вызывает уже с готовыми формами: разбор
       строк был сделан снаружи, повторить его на урезанном под-спеке значило бы дважды
       считать отказавшие строки и удвоить стоимость. */
    var affine = opts.__affine || [], dropped = [], droppedRefused = [];
    /* «не влезает» считается по обоим потолкам сразу: 315 колонок при cap 4096 всё равно дают
       651 строку против MAX_ROWS=400, и отказ по строкамзакрывала бы выгоду разбиения */
    var overCap = colList.length > MAX_COLUMNS || (read.length + spec.decisions.length) > MAX_ROWS;
    if (!affine.length) {
    read.forEach(function (c) {
      var form = rowAffine(c, values, slotByName, spec);
      if (!form) { dropped.push(c); return; }
      form.coefs = canonCoefs(form.coefs);
      affine.push({ row: c, form: form });
    });
    }
    droppedRefused.length && droppedRefused.forEach(function (c) { c.read = false; });
    if (!affine.length) return refusal("every read row failed its affine extraction after binding: " +
      uniq(dropped.map(function (c) { return c.cause || "extraction"; })).join(", "));
    /* the objective, in the same walk: linear for an LP, linear-or-squared for a box-QP */
    var isQP = spec.kind === "QP";
    var objForm = opts.__objForm || objectiveForm(spec.objective.expr, values, slotByName, isQP);
    if (objForm && objForm.coefs) objForm.coefs = canonCoefs(objForm.coefs);
    if (isQP) return solveBoxQP(spec, read, affine, dropped, objForm, values, slotOf, cols, colList);
    /* размер важнее линейности: пока таблица не построима, спор о форме цели бессмыслен */
    if (!objForm.ok && overCap) return refusal("the compiled problem needs " + colList.length +
      " columns; above " + MAX_COLUMNS + " it is refused rather than truncated");
    if (!objForm.ok) return refusal("the objective is not linear as read: " + objForm.why);
    var minimise = spec.direction !== "maximise";
    /* «не влезает» — по обоим пределам сразу: 315 колонок при потолке 256 и 651 аффинная
       строка при потолке таблицы 400. Пока связность не известна, отказывать рано: та же
       система из 21 независимого часа решается по частям точно и быстрее. */
    var overCap = colList.length > MAX_COLUMNS || affine.length > MAX_ROWS;
    /* ---- независимые компоненты (узел сложности как связная компонента ограничений) ----
       Замерено 15.12 на Франции: `\sum_t \sum_g c_g \Delta P^g_t` при g=15, t=21 — 315 колонок
       и 651 строка; один плотный симплекс берёт 26,6 с и не проходит потолок 256 колонок. Но
       ни одна строка не связывает два разных часа: и баланс, и граница говорят об одном `t`.
       Тогда множество решений — прямое произведение, целевая аддитивна по колонкам, значит
       argmin произведения = произведение argmin, а оптимум суммы = сумма оптимумов: разбиение
       даёт ТОТ ЖЕ ответ, только за 21 мелкую задачу (~50 мс каждая). Разбиение синтаксическое —
       по именам слотов в прочитанных строках, без предположений о физике (INV-1). Если связность
       одна (обычная постановка узла), путь не меняется вовсе. */
    if (!opts.__component && opts.decompose !== false) {
      var comps = componentsOf(spec, read, colList);
      if (comps.length > 1) {
        if (overCap || opts.decompose === "always") {
          var dec = solveComponents(spec, read, affine, dropped, objForm, values, minimise, comps, opts, shadowed);
          if (dec) return dec;
        }
      } else if (overCap) {
        return refusal("the compiled problem needs " + colList.length + " columns; above " +
          MAX_COLUMNS + " it is refused rather than truncated, and it is ONE connected system: " +
          "no split into independently solvable parts exists, so the atlas must shrink a set " +
          "(fewer units, fewer periods) instead of letting the compiler drop rows");
      }
    }
    if (overCap) return refusal("the compiled problem needs " + colList.length +
      " columns; above " + MAX_COLUMNS + " it is refused rather than truncated");
    /* free variables split; bounded-below variables shift so x>=0 holds for the engine */
    var plan = buildLP(spec, affine, objForm, values, slotOf, cols, colList, minimise);
    if (!plan.ok) return refusal(plan.why, plan.detail);
    var res = safeCall(function () { return U.SynthOptimize.linprog({ c: plan.c, A: plan.A, b: plan.b, maxIterations: opts.maxIterations || 400 }); });
    if (!res) return refusal("the engine threw on this table");
    plan.minimise = minimise;
    if (!res.ok) {
      var st = str(res.status);
      if (st === "infeasible") return { status: "infeasible", solution: null, duals: null, objective: null,
        basis: [], infeasible_reason: "the stated rows cannot all hold at once — the feasible set is empty as written, a finding about the model, not a numerical failure",
        detail: { phase1_leftover: round(res.phase1), rows: plan.rows.length } };
      if (/unbounded/.test(st)) return { status: "unbounded", solution: null, duals: null, objective: null,
        basis: [], infeasible_reason: "the objective is unbounded over the rows as stated: a missing bound, not a solver fault",
        detail: { engine: st } };
      return refusal("engine returned " + st, { phase1: res.phase1, iterations: res.iterations });
    }
    var x = plan.unmap(res.x);
    var value = round((minimise ? -res.objective : res.objective) + (plan.constant || 0));
    plan._x = x; plan._value = value;
    /* the face probe has to pin the objective to ITS OWN optimum in engine space, so the table keeps
       the value it solved to alongside the constant that was taken out of it */
    plan.value = value;
    var active = [], residuals = [];
    affine.forEach(function (item) {
      var lhs = 0;
      sortedKeys(item.form.coefs).forEach(function (s) { lhs += item.form.coefs[s] * (x[s] || 0); });
      var slack = lhs - item.form.rhs;
      residuals.push({ id: item.row.id, op: item.row.op, lhs: round(lhs), rhs: round(item.form.rhs), slack: round(slack) });
      if (Math.abs(slack) < 1e-9) active.push(item.row.id);
    });
    /* The cap is about LOSS, not about row accounting. A row the reader could not take (`index-sum`,
       `nonlinear-atom`, `unparsable`) or an atom that was dropped means the feasible set solved is
       smaller than the one the author wrote, and that caps the answer. An INERT row is different in kind:
       it was read completely and demonstrably does not restrict the choice, so omitting it from the table
       cannot change the argmin — capping for it would report a certainty as a doubt. It is still counted,
       in `rows_inert`, because the reader is entitled to see which rows the statement wrote and the solve
       did not use. */
    var unreadRows = spec.constraints.filter(function (c) { return !c.read; }).length;
    var inertRows = spec.constraints.filter(function (c) { return c.read && c.inert; }).length;
    var cap = spec.integrity.dropped_atoms > 0 || dropped.length || unreadRows;
    var solved = {
      status: cap ? "optimal-under-reading" : "optimal",
      solution: x,
      duals: dualsFor(spec, affine, plan, minimise, value),
      objective: value,
      basis: active,
      infeasible_reason: "",
      iterations: res.iterations,
      residuals: residuals.slice(0, 24),
      rows_used: affine.length,
      rows_refused: unreadRows + dropped.length,
      rows_inert: inertRows,
      shadowed_values: shadowed,
      note: cap ? "this optimum was computed from a partial transcription: " +
        spec.integrity.dropped_atoms + " dropped atom(s) and " + unreadRows +
        " refused row(s) are recorded in integrity — the answer cannot outrank the reading it came from"
        : inertRows ? "every row of the compiled problem was read; " + inertRows +
          " row(s) name no decision and are stated about the data, not the choice, so they cannot move this argmin"
        : "every row of the compiled problem was read and solved together"
    };
    /* the table stays on the answer (not on the JSON a consumer prints) so the uniqueness test can
       re-solve a perturbed problem instead of guessing at one. It is deliberately non-enumerable. */
    try {
      Object.defineProperty(solved, "_table", { value: plan, enumerable: false, writable: false });
    } catch (e) { solved._table = plan; }
    return solved;
  }

  /* ------------------------------------------------ affine extraction */
  /* Each row is read through the symbolic core as the polynomial `lhs - rhs`. A monomial is a
     product of atom factors with rational exponents over a numeric coefficient, so:
       · exactly ONE decision factor at power 1  ->  the other factors are COEFFICIENTS: they must
         be numbers or bound parameters, evaluated exactly. `Phi*Delta_P_g` is the France redispatch
         row and reads as coefficient Phi on slot Delta_P_g;
       · two decision factors, or a decision to a power != 1 -> the row is not affine: refused, with
         the cause named (a linearisation would be the fabricated row ADR §5 forbids);
       · a factor that is not a plain name (a norm, a pw atom, an opaque call) -> refused, never
         substituted;
       · an unbound coefficient symbol -> refused as `parameter-unbound`: solveProblem refuses the
         whole problem for that reason before this is ever reached, so the message names the fix. */
  function rowAffine(c, values, slotOf, spec) {
    var f = affineForm(c.lhs, c.rhs, values, slotOf);
    if (!f.ok) { c.cause = f.cause; c.why = f.why; c.read = false; return null; }
    return { coefs: f.coefs, rhs: f.rhs, constant: f.constant, op: c.op, exact: !f.unexact };
  }
  function slotMap(slotOf) {
    var m = Object.create(null);
    sortedKeys(slotOf).forEach(function (d) { slotOf[d].forEach(function (s) { m[s] = d; }); });
    return m;
  }
  /* walk one rational function into {slot -> coefficient} + a constant */
  function walkAffine(rf, values, slots, quadratic) {
    if (rf.den && !denIsNumeric(rf.den)) return { ok: false, cause: "ratio", why: "a division by a symbol-bearing expression: not affine, whatever the numerator looks like" };
    var atoms = atomList(rf, null);
    if (atoms.length) {
      var kinds = uniq(atoms.map(function (a) { return a.kind; }));
      if (!quadratic) return { ok: false, cause: kinds.indexOf("sum") >= 0 ? "index-sum" : "nonlinear-atom",
        why: "the row still carries a " + kinds.join("/") + " atom: an unsized index sum or a norm whose algebra the statement does not distribute" };
      var only = kinds.every(function (k) { return k === "pw"; });
      if (!only) return { ok: false, cause: "nonlinear-atom", why: "the objective carries " + kinds.join("/") + ", which is neither linear nor a box-quadratic" };
    }
    var coefs = Object.create(null), squares = Object.create(null), constant = 0, unexact = 0, why = "";
    var monos = monomialsOf(rf);
    for (var i = 0; i < monos.length; i++) {
      var m = monos[i], p = m.p || {}, keys = Object.keys(p).sort(cmpText);
      var num = ratNum(m.c), slot = "", slotExp = 0, bad = "";
      if (!isNum(num)) { bad = "a coefficient the core cannot express as a number"; }
      for (var k = 0; k < keys.length && !bad; k++) {
        var key = keys[k], exp = p[key], e = exp && exp.n != null ? exp.n / (exp.d || 1) : 1;
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) { bad = "a factor that is not a plain name (" + cut(key, 22) + ")"; break; }
        if (slots[key]) {
          if (slot) { bad = "a product of two decisions (" + slot + "·" + key + ")"; break; }
          if (!quadratic && e !== 1) { bad = "the decision `" + key + "` appears to the power " + e; break; }
          if (quadratic && e !== 1 && e !== 2) { bad = "the decision `" + key + "` appears to the power " + e + ", which is not a box-quadratic"; break; }
          slot = key; slotExp = e; continue;
        }
        if (!isNum(Number(values[key]))) { bad = "the unbound parameter `" + key + "`"; break; }
        var pv = Number(values[key]);
        num *= (e === 1 ? pv : safePow(pv, e));
        if (!isNum(num)) { bad = "a coefficient that is not finite"; break; }
      }
      if (bad) return { ok: false, cause: /unbound parameter/.test(bad) ? "parameter-unbound" : "nonlinear-atom", why: bad };
      if (!slot) { constant += num; continue; }
      if (slotExp === 2) { squares[slot] = (squares[slot] || 0) + num; continue; }
      coefs[slot] = (coefs[slot] || 0) + num;
    }
    return { ok: true, coefs: coefs, squares: squares, constant: constant, unexact: unexact };
  }
  function safePow(v, e) {
    if (e === 1) return v;
    if (e === 2) return v * v;
    if (e === 3) return v * v * v;
    if (e === 0.5 || e === 1 / 2) return v >= 0 ? Math.sqrt(v) : NaN;
    return Math.pow(v, e);
  }
  function affineForm(lhs, rhs, values, slots) {
    var l = safeCall(function () { return U.Symbolic.canonical(lhs, {}); });
    var r = safeCall(function () { return U.Symbolic.canonical(rhs, {}); });
    if (!l || !l.ok || !r || !r.ok) return { ok: false, cause: "unparsable", why: "a side of the row does not canonicalise: " + str(!l || !l.ok ? (l && l.error) || "lhs" : (r && r.error) || "rhs") };
    var d = safeCall(function () { return U.Symbolic.rfSub(l.rf, r.rf); });
    if (!d) return { ok: false, cause: "unparsable", why: "lhs-rhs is not a rational function" };
    var f = walkAffine(d, values, slots, false);
    if (!f.ok) return f;
    return { ok: true, coefs: f.coefs, rhs: -f.constant, constant: f.constant };
  }
  function objectiveForm(expr, values, slots, isQP) {
    if (!norm(expr)) return { ok: false, why: "no objective expression survived the read: a feasible set alone is not a decision" };
    var c = safeCall(function () { return U.Symbolic.canonical(expr, {}); });
    if (!c || !c.ok) return { ok: false, why: "the objective does not canonicalise: " + str(c && c.error) };
    var f = walkAffine(c.rf, values, slots, !!isQP);
    if (!f.ok) return { ok: false, why: f.why };
    return { ok: true, coefs: f.coefs, squares: f.squares, constant: f.constant };
  }
  /* the degree of an expression over the decision slots, used to decide LP vs QP from the ALGEBRA
     and never from the class name written in the atlas */
  function objectiveDegree(expr, slots) {
    var c = safeCall(function () { return U.Symbolic.canonical(expr, {}); });
    if (!c || !c.ok) return { ok: false, degree: 0, why: str(c && c.error) };
    var max = 0;
    monomialsOf(c.rf).forEach(function (m) {
      var p = m.p || {};
      Object.keys(p).forEach(function (key) {
        var e = p[key] && p[key].n != null ? p[key].n / (p[key].d || 1) : 1;
        if (!slots[key]) return;
        max = Math.max(max, e);
      });
    });
    return { ok: true, degree: max };
  }

  /* ------------------------------------------------ engine hand-off */
  /* `U.SynthOptimize.linprog({c,A,b})` MAXIMISES c·x subject to A x <= b with x >= 0 (contract,
     measured in tools/kernel-check.js). Four consequences, each handled rather than papered over:
       · a stated minimisation is solved as max(-c·x) and the value is negated back;
       · a decision with no lower bound in the statement (\Delta P^g \in \R — the France redispatch)
         cannot be forced nonnegative: it is split into x⁺ - x⁻, both >= 0;
       · a decision bounded below by `a` is shifted (y = x - a >= 0) instead of dropped;
       · an equality is two inequalities; a row read in the wrong direction would report an optimum
         for an empty feasible set (the sign bug this project already fixed once in problem-lift). */
  function buildLP(spec, affine, objForm, values, slotOf, cols, colList, minimise) {
    /* a slot is free unless a numeric bound was read from the rows */
    /* Numeric bounds the statement wrote as rows (`\underline{\Delta P}\le\Delta P^g\le\overline{\Delta P}`)
       apply to the family, so to every slot of it. The reader put them on the decision in finalizeSpec. */
    var bounds = Object.create(null);
    spec.decisions.forEach(function (d) {
      (d.slots && d.slots.length ? d.slots : [d.name]).forEach(function (s) {
        /* своя граница слота важнее семейной: family bound — конверт, а не приговор */
        var own = (d.slot_bounds && d.slot_bounds[s]) || null;
        bounds[s] = own ? { lower: own.lower != null ? own.lower : d.lower,
          upper: own.upper != null ? own.upper : d.upper,
          upper_row: own.upper != null ? own.upper_row : null,
          lower_row: own.lower != null ? own.lower_row : null }
          : { lower: d.lower, upper: d.upper };
      });
    });
    var names = [], shift = Object.create(null), split = Object.create(null);
    colList.forEach(function (n) {
      var b = bounds[n] || {};
      if (isNum(b.lower) && b.lower !== 0) shift[n] = b.lower;
      var lo = isNum(b.lower) ? b.lower : 0;
      var hi = isNum(b.upper) ? b.upper : null;
      if (lo > 0 && hi == null) { names.push(n); return; }          /* bounded below only: shift */
      if (lo <= 0 && hi == null) { split[n] = 1; names.push(n + "__plus", n + "__minus"); return; }
      names.push(n);                                                /* finite window: shift + cap */
    });
    var index = Object.create(null);
    names.forEach(function (nm, i) { index[nm] = i; });
    function rowVec(map) {
      var v = new Array(names.length).fill(0);
      sortedKeys(map).forEach(function (s) {
        var c = map[s];
        if (!c) return;
        if (split[s]) { v[index[s + "__plus"]] += c; v[index[s + "__minus"]] -= c; return; }
        v[index[s]] += c;
      });
      return v;
    }
    var A = [], b = [], rowIds = [];
    affine.forEach(function (item) {
      var f = item.form, off = 0;
      var coefs = {};
      sortedKeys(f.coefs).forEach(function (s) { coefs[s] = f.coefs[s]; off += (shift[s] ? f.coefs[s] * shift[s] : 0); });
      var rhs = f.rhs - off;
      var v = rowVec(coefs);
      if (f.op === "=" || f.op === "==") { A.push(v); b.push(rhs); rowIds.push(item.row.id + "="); A.push(v.map(function (x) { return -x; })); b.push(-rhs); rowIds.push(item.row.id + "≈"); return; }
      if (f.op === ">=" || f.op === ">") { A.push(v.map(function (x) { return -x; })); b.push(-rhs); }
      else { A.push(v); b.push(rhs); }
      rowIds.push(item.row.id + (f.op === "<" || f.op === ">" ? "!" : ""));
    });
    /* finite windows become rows: x <= u  ->  y <= u - lo.
       НО только когда кап НЕ стоит самой строкой постановки. Числовая граница сюда
       попадает ИЗ строки (гарвест выше), и та же строка уже лежит в таблице; второй её
       экземпляр меняет приговор primal-у, а для возмущения несовместим с правдой:
       `dualsFor` сдвигает rhs строки `p2`, а-близнец `window:x_1` держит старое число,
       множество не двигается, конечная разность даёт 0 — и тень ограничивающей мощности
       печатается как «нулевая», т.е. ровно та фабрикация, от которой модуль отказался. */
    var liveRow = Object.create(null);
    affine.forEach(function (item) { liveRow[item.row.id] = 1; });
    colList.forEach(function (n) {
      var bd = bounds[n] || {};
      if (!isNum(bd.upper)) return;
      if (bd.upper_row && liveRow[bd.upper_row]) return;
      var hi = bd.upper - (shift[n] || 0);
      if (isNum(bd.lower) && bd.lower > 0 && bd.upper < bd.lower) {
        return;                                   /* an empty window is caught by the LP itself */
      }
      var v = new Array(names.length).fill(0);
      if (split[n]) { v[index[n + "__plus"]] = 1; }
      else if (index[n] != null) { v[index[n]] = 1; }
      A.push(v); b.push(hi); rowIds.push("window:" + n);
    });
    var cvec = new Array(names.length).fill(0);
    var objCoefs = {};
    sortedKeys(objForm.coefs).forEach(function (s) { objCoefs[s] = objForm.coefs[s]; });
    var objOff = 0;
    sortedKeys(objCoefs).forEach(function (s) { objOff += shift[s] ? objCoefs[s] * shift[s] : 0; });
    var ov = rowVec(objCoefs);
    for (var i = 0; i < names.length; i++) cvec[i] = (minimise ? -1 : 1) * ov[i];
    if (A.length > MAX_ROWS) return { ok: false, why: "the compiled problem needs " + A.length + " rows; above " + MAX_ROWS + " it is refused rather than truncated" };
    return {
      ok: true, c: cvec, A: A, b: b, names: names, index: index, rows: rowIds,
      slots: colList.slice(), shift: shift, split: split, bounds: bounds,
      constant: (objForm.constant || 0) + objOff,
      unmap: function (xv) {
        var out = Object.create(null);
        colList.forEach(function (n) {
          if (split[n]) out[n] = round((xv[index[n + "__plus"]] || 0) - (xv[index[n + "__minus"]] || 0)) || 0;
          else out[n] = round((xv[index[n]] || 0) + (shift[n] || 0));
        });
        return out;
      }
    };
  }
  /* A dual is the shadow price of a row. Claiming one from this simplex would be a fabrication:
     `linprog` reports x, the objective and the active basis, not the row multipliers, and a price
     taken from the primal by hand is wrong for a degenerate vertex. So: computed ONLY for the rows
     whose slack is exactly zero, by the perturbation the product can check — re-solving with that
     rhs moved by a fixed amount and reporting the objective change. When the re-solve is not
     optimal the entry is null, never an estimate. */
  function dualsFor(spec, affine, plan, minimise, baseValue) {
    var out = Object.create(null);
    var active = affine.filter(function (item) {
      var lhs = 0, f = item.form;
      sortedKeys(f.coefs).forEach(function (s) { lhs += f.coefs[s] * ((plan._x || {})[s] || 0); });
      return Math.abs(lhs - f.rhs) < 1e-9;
    });
    if (!active.length) return out;
    /* 1e-4: the dual is a finite difference on a double-precision tableau, and at 1e-6 the answer
       comes back -5.999999985 — a shadow price that looks measured but is rounding noise. */
    var step = 1e-4, base = baseValue;
    active.slice(0, 8).forEach(function (item, i) {
      var tail = item.form.op === "<" || item.form.op === ">" ? "!"
        : (item.form.op === "==" ? "≈" : item.form.op === "=" ? "=" : "");
      /* An equality is carried as TWO table rows — `v·x <= rhs` and its negation `-v·x <= -rhs`.
         Perturbing one of them alone leaves the other holding the old value, so the feasible set does
         not move at all and the finite difference comes back 0, which would have been printed as "the
         marginal value of serving this load is zero". Both halves shift, with opposite signs, so the
         statement row moves by exactly `step` as a constraint rather than as a pair of boxes. */
      var equal = item.form.op === "=" || item.form.op === "==";
      var hits = [], taken = Object.create(null);
      plan.rows.forEach(function (rid, ix) {
        if (rid === item.row.id + tail) { if (!taken[ix]) { hits.push({ i: ix, neg: false }); taken[ix] = 1; } return; }
        if (!equal) return;
        if (rid === item.row.id + "=") { if (!taken[ix]) { hits.push({ i: ix, neg: false }); taken[ix] = 1; } }
        else if (rid === item.row.id + "≈") { if (!taken[ix]) { hits.push({ i: ix, neg: true }); taken[ix] = 1; } }
      });
      if (!hits.length) { out[item.row.id] = null; return; }
      var A2 = plan.A.map(function (r) { return r.slice(); });
      var b2 = plan.b.slice();
      var sign = (item.form.op === ">=" || item.form.op === ">") ? -1 : 1;
      hits.forEach(function (h) { b2[h.i] += (h.neg ? -sign : sign) * step; });
      var res = safeCall(function () { return U.SynthOptimize.linprog({ c: plan.c, A: A2, b: b2 }); });
      if (!res || !res.ok) { out[item.row.id] = null; return; }
      var moved = minimise ? -res.objective : res.objective;
      var ratio = (moved - base) / step;
      out[item.row.id] = isNum(ratio) ? Math.round(ratio * 1e6) / 1e6 : null;
    });
    return out;
  }
  /* box-QP: `qpBox({H,g,lo,hi})` minimises ½x'Hx + g'x over the box. Only a problem whose objective
     is a sum of squared decision terms and whose rows are all boxes can be sent there; anything
     else is refused, because dropping the non-box rows would solve a different problem. */
  function solveBoxQP(spec, read, affine, dropped, objForm, values, slotOf, cols, colList) {
    var refusal = function (why) {
      return { status: "not-compiled", solution: null, duals: null, objective: null, basis: [],
               infeasible_reason: why, detail: null };
    };
    var box = affine.filter(function (item) {
      var ks = sortedKeys(item.form.coefs);
      return ks.length === 1 && (item.form.op === "<=" || item.form.op === ">=");
    });
    if (box.length !== affine.length) {
      return refusal("QP with " + (affine.length - box.length) + " non-box row(s): the shipped engine is a BOX-QP, so a row coupling two decisions cannot be sent to it without deleting a constraint the author wrote");
    }
    var names = colList.slice(), n = names.length;
    var lo = new Array(n).fill(-Infinity), hi = new Array(n).fill(Infinity);
    var H = [], g = new Array(n).fill(0);
    for (var i = 0; i < n; i++) { var r = new Array(n).fill(0); H.push(r); }
    box.forEach(function (item) {
      var s = sortedKeys(item.form.coefs)[0], k = names.indexOf(s);
      if (k < 0) return;
      var c = item.form.coefs[s], rhs = item.form.rhs;
      if (!c) return;
      var bound = rhs / c;
      if (c > 0) { if (item.form.op === "<=") hi[k] = Math.min(hi[k], bound); else lo[k] = Math.max(lo[k], bound); }
      else { if (item.form.op === "<=") lo[k] = Math.max(lo[k], bound); else hi[k] = Math.min(hi[k], bound); }
    });
    var constant = 0;
    (objForm.squares || []).forEach(function (q) {
      var k = names.indexOf(q.var);
      if (k < 0) return;
      H[k][k] += 2 * q.coef;                 /* ½H x² must equal coef·x² */
    });
    sortedKeys(objForm.coefs || {}).forEach(function (s) {
      var k = names.indexOf(s);
      if (k >= 0) g[k] += objForm.coefs[s];
    });
    if (spec.direction === "maximise") return refusal("a maximising QP: the shipped box engine minimises, and negating a quadratic objective changes which root is chosen, so no answer was computed");
    var res = safeCall(function () { return U.SynthOptimize.qpBox({ H: H, g: g, lo: lo.map(function (v) { return isNum(v) ? v : -1e9; }), hi: hi.map(function (v) { return isNum(v) ? v : 1e9; }), maxIterations: 2000 }); });
    if (!res) return refusal("the box engine threw");
    var x = Object.create(null);
    names.forEach(function (nm, k) { x[nm] = round(res.x[k] || 0); });
    var value = round(res.objective + constant);
    var cap = spec.integrity.dropped_atoms > 0 || dropped.length || read.length !== spec.constraints.length;
    return {
      status: cap ? "optimal-under-reading" : "optimal", solution: x, duals: Object.create(null),
      objective: value, basis: names.filter(function (nm, k) { return Math.abs((res.x[k] || 0) - lo[k]) < 1e-9 || Math.abs((res.x[k] || 0) - hi[k]) < 1e-9; }),
      infeasible_reason: "", iterations: res.iterations,
      rows_used: box.length, rows_refused: spec.constraints.length - read.length + dropped.length,
      note: "box-QP over " + n + " decision(s); " + (spec.constraints.length - read.length) + " row(s) were refused by the read and are listed in integrity"
    };
  }

  /* ==================================================== problemVerdict */
  /* The analogue of identifiability FOR A PROBLEM. identifiability asks "is this parameter
     determined by the data?"; a problem has different unknowns — the decision is CHOSEN, not
     estimated — so the questions are:
       unique_argmin  : is the argmin a single point, or a face of the feasible set the data
                        cannot pick a corner of?
       sensitive_to   : which data provably changes the decision (an exact non-zero derivative of
                        the argmin mapping, or a binding row whose slack moves with it);
       invisible_to   : which declared parameters provably never change it;
       what_to_measure: what to measure to make the decision reproducible.
     The evidence rules are the ones c6ed8cf established for phantoms: a row that was never READ
     cannot prove anything in either direction. `Symbolic.diff` says "zero" for a parameter inside an atom
     it refused to expand (d/dP of norm(P) is `0` with blocked=true), and certifying invisibility
     from that would be exactly the bug that produced 14 undecided parameters on N2G03 — so a
     blocked derivative makes the parameter UNDECIDED, never invisible. */
  function problemVerdict(spec, solved, opts) {
    opts = opts || {};
    var out = {
      unique_argmin: null, sensitive_to: [], invisible_to: [], what_to_measure: [],
      undecided: [], basis: "", note: ""
    };
    if (!spec || !spec.kind) { out.note = "no ProblemSpec: nothing was compiled, so no claim is printed"; return out; }
    if (spec.kind === "unknown") {
      out.unique_argmin = "unknown";
      out.note = "the statement did not compile to a problem: " +
        uniq((spec.integrity.unresolved || []).map(function (u) { return u.cause; })).join(", ") +
        " — a claim this artifact cannot support is not printed";
      out.what_to_measure.push({ target: spec.provenance.node || "the statement", kind: "compilation",
        why: (spec.integrity.unresolved[0] || {}).why || "the statement could not be compiled",
        would_unlock: "a compiled problem whose argmin can be discussed at all" });
      return out;
    }
    var readRows = spec.constraints.filter(function (c) { return c.read; });
    /* three states, and the evidence rules differ for each:
         read & speaking a decision  → part of the feasible set, can prove dependence
         read & inert                → fully parsed, demonstrably about the DATA; can prove ABSENCE
         not read                    → a loss; proves nothing in either direction (c6ed8cf)
       Treating `inert` as unread is what made the corpus look 0 % readable and made a provable
       invisibility claim weaker, not stronger: `c_3 <= 5` in a `\min_x` problem is known arithmetic. */
    var inert = readRows.filter(function (c) { return c.inert; });
    var live = readRows.filter(function (c) { return !c.inert; });
    var unread = spec.constraints.filter(function (c) { return !c.read; });
    var objText = spec.objective.expr || "";
    var slots = solveSlots(spec);
    var values = boundValues(spec, solved, opts);

    /* ---- sensitivity: the decision as a function of the data ---- */
    /* Where the argmin is available it is differentiated exactly: for an LP whose basis stays the
       same, the optimal basic values are (B⁻¹b), so d(argmin)/d(data) is exact wherever the row set
       is numeric. Where the problem could not be solved, sensitivity is judged on the ROWS the
       reader actually read, and the verdict says which basis it used. */
    var hasSolution = solved && solved.status === "optimal" || (solved && solved.status === "optimal-under-reading");
    var exprs = [];
    if (hasSolution && solved.solution) {
      sortedKeys(solved.solution).forEach(function (s) { exprs.push({ kind: "decision", name: s, text: s, value: solved.solution[s] }); });
    }
    spec.constraints.forEach(function (c) {
      if (!c.read) return;
      exprs.push({ kind: c.inert ? "inert" : "row", name: c.id, text: "(" + c.lhs + ") - (" + c.rhs + ")" });
    });
    exprs.push({ kind: "objective", name: "objective", text: "(" + objText + ")" });

    (spec.parameters || []).forEach(function (p) {
      var name = p.name;
      var mention = function (text) { return tokenTest(name).test(str(text)); };
      var seen = false, blocked = false, unexamined = [], where = [];
      /* An INERT row was read completely and names no decision. That is not a place the decision can
         become sensitive to a parameter — the row is a statement about the data — so it is excluded from
         the sensitivity walk and counted separately: a parameter written ONLY in inert rows is provably
         outside the argmin mapping. Calling it "sensitive" because d/dname of `(c_3) - (5)` is non-zero
         would be a category error — that derivative measures how a bound moves, not how the choice does. */
      var inertMentions = inert.filter(function (c) { return mention("(" + c.lhs + ") - (" + c.rhs + ")"); });
      var rows = exprs.filter(function (e) { return e.kind !== "inert" && mention(e.text); });
      if (!rows.length && !mention(objText)) {
        /* "the statement never writes it anywhere an optimisation could read" is only a proof if the
           rows that DO mention it are rows whose content we know. An inert row is known and demonstrably
           names no decision, so it cannot carry a dependence; a row refused as `index-sum` /
           `unparsable` / `nonlinear-atom` stands for rows nobody read, and certifying invisibility from
           them is the exact defect c6ed8cf removed from ident.js. */
        var silent = unread.filter(function (c) { return mention(c.lhs + " " + c.rhs); });
        if (silent.length) {
          out.undecided.push({ name: name, role: p.role, reason: "unread-rows",
            unexamined: silent.length, of: spec.constraints.length,
            rows: silent.map(function (c) { return c.id + ":" + c.cause; }).slice(0, 6),
            note: name + " is written nowhere the reader could parse, but it appears in " + silent.length +
              " row(s) that were refused before being read: an unread row cannot prove the decision ignores it" });
          return;
        }
        out.invisible_to.push({ name: name, role: p.role, proof: "absent", basis: "token-scan",
          note: "no row and not the objective mention it as a whole token: the decision cannot depend on a quantity the statement never writes",
          rows: spec.constraints.map(function (c) { return c.id; }).sort(cmpText).slice(0, 24),
          rows_examined: exprs.length });
        return;
      }
      if (!rows.length && inertMentions.length) {
        out.invisible_to.push({ name: name, role: p.role, proof: "inert-rows", basis: "row-structure",
          note: name + " appears only in " + inertMentions.length + " row(s) that name no decision: it bounds the data, so it cannot move the argmin",
          rows: inertMentions.map(function (c) { return c.id; }).sort(cmpText).slice(0, 24),
          rows_examined: exprs.length });
        return;
      }
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (r.kind === "decision") { continue; }
        var d = safeCall(function () { return U.Symbolic.diff(r.text, name, {}); });
        if (!d || !d.ok) {
          /* an unread row would be the usual culprit; these rows are all `read`, so a failure here
             is the core refusing the expression, and that is NOT evidence of invisibility */
          blocked = true; unexamined.push(r.name); continue;
        }
        if (d.blocked || !d.exact) {
          blocked = true; unexamined.push(r.name + ":" + (d.blocked ? "blocked-atom" : "inexact"));
          if (!d.zero) { seen = true; where.push(r.name); }
          continue;
        }
        if (!d.zero) { seen = true; where.push(r.name); continue; }
        /* exact zero derivative of a row expression: the row is affine in the decision and the
           parameter sits only in a coefficient — evaluate the coefficient to see if it moves */
        if (r.kind === "row") { seen = true; where.push(r.name + " (coefficient)"); }
      }
      if (seen && !blocked) {
        out.sensitive_to.push({ name: name, role: p.role, basis: "exact-derivative",
          via: uniq(where).slice(0, 6), note: "changing " + name + " changes " + uniq(where).join(", ") });
        return;
      }
      if (seen && blocked) {
        out.sensitive_to.push({ name: name, role: p.role, basis: "partial",
          via: uniq(where).slice(0, 6),
          note: "visible to " + uniq(where).join(", ") + ", but " + unexamined.length + " expression(s) could not be differentiated exactly" });
        return;
      }
      if (blocked) {
        out.undecided.push({ name: name, role: p.role, reason: "unreadable-expressions",
          unexamined: unexamined.length, of: rows.length,
          note: "every row that mentions it refused an exact derivative (" + unexamined.slice(0, 3).join(", ") + "), so invisibility cannot be claimed" });
        return;
      }
      /* mentioned, and provably inert in every row that was read. Invisible ONLY if the rows that
         mention it were all read — an unread row that names it defeats the claim. */
      var unreadMention = unread.filter(function (c) { return mention(c.lhs + " " + c.rhs); });
      if (unreadMention.length) {
        out.undecided.push({ name: name, role: p.role, reason: "unread-rows",
          unexamined: unreadMention.length, of: spec.constraints.length,
          rows: unreadMention.map(function (c) { return c.id + ":" + c.cause; }).slice(0, 6),
          note: name + " appears in " + unreadMention.length + " row(s) the reader refused; those rows were never examined, so they cannot prove it is invisible (the c6ed8cf rule, applied to problems)" });
        return;
      }
      if (!live.length) {
        out.undecided.push({ name: name, reason: "no-read-rows", of: spec.constraints.length, unexamined: spec.constraints.length,
          note: "no row of this problem both was read and names a decision, so nothing about the dependence structure is provable" });
        return;
      }
      out.invisible_to.push({ name: name, role: p.role, proof: "exact", basis: "exact-derivative",
        note: "every read row that mentions it differentiates to zero with the parameter confined to a place the decision does not read",
        rows: rows.map(function (e) { return e.name; }).sort(cmpText).slice(0, 24),
        rows_examined: live.length });
    });

    /* ---- slots a refused pattern row would have bounded ----
       A row refused as a pattern stands for one row PER FAMILY MEMBER. If the statement enumerates a
       slot in its objective (`c_3 x_3`) but the only row that could bound that family was never read,
       then whether x_3 is chosen at all is not knowable from this artifact: the honest entry is
       UNDECIDED, naming the slot and the row, not a silent omission. This is the c6ed8cf rule applied
       to the argmin instead of to a parameter. */
    var patRows = unread.filter(function (c) {
      if (c.pattern) return true;
      /* a row refused as an unsized `\sum` over a family also leaves that family's members unbounded:
         the cause is the same — the statement did not say how many units there are */
      return c.cause === "index-sum" && !!firstSlotName(c, spec);
    });
    if (patRows.length) {
      var objNames = tokenTest ? namesOf(objText, keepNames(spec)) : [];
      (spec.decisions || []).forEach(function (d) {
        var touched = patRows.filter(function (c) {
          return !!decisionHit([d], firstSlotName(c, spec));
        }).length;
        if (!touched) return;
        (d.slots || []).forEach(function (sn) {
          if (objNames.indexOf(sn) < 0) return;
          var bounded = live.some(function (c) { return tokenTest(sn).test(c.lhs + " " + c.rhs); });
          if (bounded) return;
          if (out.undecided.some(function (u) { return u.name === sn; })) return;
          out.undecided.push({ name: sn, role: "decision", reason: "unread-pattern-row",
            unexamined: touched, of: spec.constraints.length,
            rows: patRows.map(function (c) { return c.id + ":" + c.cause; }).slice(0, 6),
            note: sn + " is chosen by the objective, but the only row that could restrict the " + d.name +
              " family was refused as a pattern over an unsized index: the argmin over this slot is not determined by what was read" });
        });
      });
    }

    /* ---- uniqueness of the argmin ---- */
    out.unique_argmin = argminUniqueness(spec, solved, opts, slots, values);

    /* ---- what to measure ---- */
    buildMeasureAsk(spec, out, unread, hasSolution, solved);
    out.basis = (hasSolution ? "solved:" + solved.status : "structure-only") +
      "; read " + readRows.length + "/" + spec.constraints.length + " row(s); core " +
      (U.Symbolic && U.Symbolic.version ? U.Symbolic.version : "absent");
    return out;
  }
  function slotNames(spec) {
    var out = [];
    (spec.decisions || []).forEach(function (d) {
      if (out.indexOf(d.name) < 0) out.push(d.name);
      (d.slots || []).forEach(function (s) { if (out.indexOf(s) < 0) out.push(s); });
    });
    return out.sort(cmpText);
  }
  /* the names a solve actually moves: when the rows enumerated the slots, the family name is a pattern
     and forcing it is meaningless — probing it would fail and be reported as unknown */
  function solveSlots(spec) {
    var out = [];
    (spec.decisions || []).forEach(function (d) {
      if (d.slots && d.slots.length) { d.slots.forEach(function (s) { if (out.indexOf(s) < 0) out.push(s); }); return; }
      if (out.indexOf(d.name) < 0) out.push(d.name);
    });
    return out.sort(cmpText);
  }
  function boundValues(spec, solved, opts) {
    var v = Object.create(null);
    (spec.parameters || []).forEach(function (p) { if (isNum(p.value)) v[p.name] = p.value; });
    if (opts.values) sortedKeys(opts.values).forEach(function (k) { if (isNum(Number(opts.values[k]))) v[k] = Number(opts.values[k]); });
    return v;
  }

  /* ---- uniqueness of the argmin ----
     An LP's answer is unique when no non-basic direction is cost-neutral: geometrically, when the
     objective is not parallel to any edge of the feasible polytope at the optimum. Tested exactly,
     in the only form the shipped engine allows — re-solve each decision flipped and compare the
     value; a tie means a whole face is optimal and the atlas cannot name THE decision. If any row
     is unread, uniqueness is not "true", it is UNKNOWN: a constraint nobody read can be the one
     that pins the corner. */
  function argminUniqueness(spec, solved, opts, slots, values) {
    if (!slots.length) return "unknown:no-decision-slots";
    if (!solved || solved.status === "not-compiled") return "unknown:" + str(solved && solved.infeasible_reason || "not solved").slice(0, 80);
    if (solved.status === "infeasible") return "none:infeasible";
    if (solved.status === "unbounded") return "none:unbounded";
    if (spec.integrity.dropped_atoms > 0) return "unknown:dropped-atoms(" + spec.integrity.dropped_atoms + ")";
    if (spec.constraints.some(function (c) { return !c.read; })) {
      return "unknown:unread-rows(" + spec.constraints.filter(function (c) { return !c.read; }).length + ")";
    }
    if (!U.SynthOptimize || !U.SynthOptimize.linprog) return "unknown:no-engine";
    /* re-solve with each decision forced away from its optimum by one unit of slack: if the value
       does not change, a neighbouring vertex is equally good and the argmin is a face */
    if (slots.length > 12) return "not-tested:" + slots.length + " slots (the tie test is O(slots) re-solves and is refused above 12 rather than sampled)";
    var table = solved._table;
    if (!table) return "unknown:no-table";
    /* The optimal set of an LP is a face of the polytope. A face is a single POINT exactly when every
       coordinate has the same maximum and minimum over it — so: pin the objective to its optimum and
       push each decision as high and as low as the face allows. min==max for every slot <=> the argmin
       is unique. This is the criterion, not a sample: the earlier ±step probe tested a band that always
       CONTAINED the optimum, so it reported a tie for a problem with one answer. */
    if (table.qp) return "unknown:box-quadratic-face-test-not-implemented";
    var varying = [], failed = [];
    var spread = Object.create(null);
    slots.slice(0, 12).forEach(function (s) {
      var lo = faceExtreme(table, s, -1), hi = faceExtreme(table, s, 1);
      if (lo === null || hi === null) { failed.push(s); return; }
      spread[s] = round(Math.abs(hi - lo));
      if (Math.abs(hi - lo) > 1e-7) varying.push(s);
    });
    if (failed.length) return "unknown:face-probe-failed(" + failed.slice(0, 4).join(",") + ")";
    if (varying.length) return "no:face-of-dimension-" + varying.length + " over " + varying.slice(0, 4).join(",");
    if (slots.length > 12) return "yes-under-12:" + slots.length + " slots";
    return "yes";
  }
  /* max (dir=1) or min (dir=-1) of one decision over the OPTIMAL FACE: the table plus c·x = optimum.
     Returns the value in decision space, or null when the engine itself fails. */
  function faceExtreme(table, s, dir) {
    var n = table.names.length;
    var row = engineRow(table, s, 0);
    if (!row) return null;
    var target = (table.minimise ? -1 : 1) * ((table.value == null ? 0 : table.value) - (table.constant || 0));
    var A = table.A.map(function (r) { return r.slice(); });
    var b = table.b.slice();
    var oc = table.c.slice();
    A.push(oc); b.push(target);
    A.push(oc.map(function (x) { return -x; })); b.push(-target);
    var obj = row.vec.map(function (x) { return dir * x; });
    var res = safeCall(function () { return U.SynthOptimize.linprog({ c: obj, A: A, b: b, maxIterations: 400 }); });
    if (!res) return null;
    /* A pinned objective that cannot be met means the pin and the solve disagree — report the probe as
       failed. Returning 0 here would claim a zero-width face and certify uniqueness out of thin air. */
    if (!res.ok) return null;
    var xv = table.unmap(res.x);
    return xv[s] == null ? null : xv[s];
  }
  /* Force one decision to a neighbouring value and re-solve. The engine's columns are NOT the slot
     names: buildLP splits a free slot into `s__plus - s__minus` and shifts a bounded one by its lower
     bound, so the fix has to be written in that space. Getting it wrong here silently reports every
     probe as refused — which the uniqueness claim must never lean on. */
  function solveWithFix(table, s, v, eps) {
    var row = engineRow(table, s, v);
    if (!row) return null;
    var A = table.A.map(function (r) { return r.slice(); });
    var b = table.b.slice();
    A.push(row.vec); b.push(row.rhs + eps);
    A.push(row.vec.map(function (x) { return -x; })); b.push(-(row.rhs - eps));
    var res = safeCall(function () { return U.SynthOptimize.linprog({ c: table.c, A: A, b: b, maxIterations: table.iterations || 400 }); });
    if (!res) return null;
    if (!res.ok) return res.status === "infeasible" ? "infeasible" : null;
    return table.minimise ? -res.objective : res.objective;
  }
  function engineRow(table, s, v) {
    var n = table.names.length;
    if (table.index && table.index[s] != null) {
      var vec = new Array(n).fill(0); vec[table.index[s]] = 1;
      return { vec: vec, rhs: v - (table.shift[s] || 0) };
    }
    if (table.split && table.split[s] && table.index[s + "__plus"] != null) {
      var v2 = new Array(n).fill(0);
      v2[table.index[s + "__plus"]] = 1; v2[table.index[s + "__minus"]] = -1;
      return { vec: v2, rhs: v };
    }
    return null;
  }

  /* ---- what to measure ----
     The product question, not the mathematical one: which number, when bound, turns this compiled
     problem into a solvable one — or a `optimal-under-reading` answer into a plain `optimal`. */
  function buildMeasureAsk(spec, out, unread, hasSolution, solved) {
    var seen = Object.create(null);
    function ask(target, kind, why, unlock) {
      var key = kind + "|" + target;
      if (seen[key]) return;
      seen[key] = 1;
      out.what_to_measure.push({ target: target, kind: kind, why: cut(why, 200), would_unlock: unlock });
    }
    if (out.undecided.length) {
      out.undecided.forEach(function (u) {
        ask(u.name, "read-the-row", u.note, "a provable verdict on whether the decision depends on " + u.name);
      });
    }
    unread.forEach(function (c) {
      if (c.cause === "index-sum") {
        ask((c.sum_indices || []).join(",") || c.id, "index-set", c.why,
          "the row expands into one constraint per index value and the feasible set gets its true dimension");
        return;
      }
      if (c.cause === "nonlinear-atom" || c.cause === "quadratic") {
        ask(c.id, "structure", c.why, "the row becomes affine (or a genuine quadratic the box engine can carry)");
        return;
      }
      ask(c.id, "notation", c.why || "the row could not be read", "a row that enters the feasible set");
    });
    (spec.parameters || []).forEach(function (p) {
      if (isNum(p.value)) return;
      if (out.invisible_to.some(function (x) { return x.name === p.name; })) return;
      var urgent = p.role === "cost" ? "it multiplies a decision in the objective, so the choice itself is undefined without it"
        : p.role === "data" ? "it sits on a bound, so the feasible set is undefined without it"
        : "a read row uses it as a coefficient, so no numeric table can be built";
      ask(p.name, "value", urgent, hasSolution ? "the current optimum becomes the real one instead of a shape"
        : "solveProblem can build a table and return an objective");
    });
    if (spec.integrity.dropped_atoms > 0 && hasSolution) {
      ask(spec.provenance.node || "the statement", "notation",
        spec.integrity.dropped_atoms + " construct(s) were dropped or carried as atoms while transcribing this statement, so the answer is capped at optimal-under-reading",
        "status optimal: a transcription that carries the whole statement");
    }
    if (solved && solved.status === "infeasible") {
      ask((solved.basis || []).join(",") || "the row set", "feasibility",
        "the rows as stated cannot all hold: which capacity or balance number is wrong",
        "a dispatch plan that exists at all");
    }
    if (out.unique_argmin && str(out.unique_argmin).indexOf("no:face") === 0) {
      ask("the objective coefficients named by " + str(out.unique_argmin).split("over ")[1], "tie-break",
        "several decisions are equally good, so the atlas cannot report THE choice: a cost measured to a finer resolution, or the secondary objective the author left implicit",
        "a unique argmin");
    }
    out.what_to_measure.sort(function (a, b) {
      return RANK[a.kind] - RANK[b.kind] || cmpText(a.target, b.target);
    });
    if (!out.what_to_measure.length) {
      out.what_to_measure.push({ target: "none", kind: "nothing",
        why: "the compiled problem is fully read, fully bound and solved with a unique argmin: there is nothing left to measure for THIS decision",
        would_unlock: "" });
    }
  }
  var RANK = { "index-set": 1, value: 2, structure: 3, "read-the-row": 4, notation: 5,
    feasibility: 0, "tie-break": 6, compilation: 0, nothing: 9 };

  /* =================================================== цена предположения
     Задача атласа — не «решить любой ценой», а показать, ЧЕМ определён ответ. Параметр из
     `assumed` (банка значений) — число, которого в данных нет: его объявил компилятор по просьбе
     пользователя, чтобы граница вообще существовала. Такое число обязан сопровождать замер:
     насколько ответ на него опирается.
         · inactive        — цель и разрешимость не меняются при ×2 и ÷2: предположение безвредно,
                             и это ДОКАЗАНО прогоном, а не обещанием (INV-1 соблюдён);
         · load-bearing    — цель двигается: число решает ответ, значит это гипотеза, а не факт,
                             и в интерфейс оно идёт с ценой, а не в составе ответа;
         · feasibility     — при другом значении множество решений пусто/неограниченно: предположение
                             определяет саму возможность ответа.
     Никаких новых чисел здесь не появляется: берётся то же решение, что и для SolveResult. */
  function assumptionProbe(spec, opts) {
    opts = opts || {};
    if (!spec || !spec.kind || !U.SynthOptimize || !U.SynthOptimize.linprog) {
      return { available: false, why: "нет ProblemSpec или решателя: мерить нечего" };
    }
    var base = Object.create(null);
    sortedKeys(opts.values || {}).forEach(function (k) {
      if (isNum(Number(opts.values[k]))) base[k] = Number(opts.values[k]);
    });
    var assumed = (opts.names && opts.names.length) ? opts.names.slice()
      : (spec.parameters || []).filter(function (q) { return q.via === "assumed"; })
        .map(function (q) { return q.name; });
    var solveOpts = { values: base, indexSets: opts.indexSets, maxIterations: opts.maxIterations };
    var origin = solveProblem(spec, solveOpts);
    var out = { available: true, names: assumed.slice(), base: brief(origin), items: [],
      verdict: "no-assumptions", load_bearing: [], feasibility: [] };
    if (!assumed.length) return out;
    /* ЗАМЕРЕНО 15.12 на живой F3 Франции: база ОТКАЗАЛА (`leaves the index 't' open`), а зонд
       рапортовал «assumption-decides-feasibility»: каждое mutation меняло статус с отказа на
       optimal, что формально читается как «предположение решает судьбу множества». Это не цена
       предположения — мерить зависимость ответа можно, только когда ответ есть. Честный вердикт
       здесь — «not-measurable» с причиной отказа базы: иначе панель подписывает заглушкой то,
       что движок даже не собрался решать (INV-1). */
    if (origin.status === "not-compiled") {
      out.verdict = "not-measurable";
      out.why = "база не собралась в задачу: " + cut(str(origin.infeasible_reason || "").slice(0, 150), 150);
      assumed.forEach(function (name) {
        out.items.push({ name: name, value: isNum(Number(base[name])) ? Number(base[name]) : null,
          status: "not-measurable", moves: [],
          why: "ответа нет: менять нечего, сначала — причина отказа базы" });
      });
      return out;
    }
    var factors = isNum(Number(opts.factor)) && Number(opts.factor) !== 1 ? [Number(opts.factor)] : [2, 0.5];
    assumed.forEach(function (name) {
      if (!isNum(base[name])) {
        out.items.push({ name: name, value: null, status: "not-bound",
          why: "число не связано: мерить нечего, это анкета узлу" });
        return;
      }
      var row = { name: name, value: base[name], moves: [], status: "inactive" };
      factors.forEach(function (f) {
        var mut = Object.create(null);
        sortedKeys(base).forEach(function (k) { mut[k] = base[k]; });
        mut[name] = base[name] * f;
        var res = solveProblem(spec, { values: mut, indexSets: opts.indexSets,
          maxIterations: opts.maxIterations });
        var same = res.status === origin.status;
        var shift = null;
        if (same && isNum(origin.objective) && isNum(res.objective)) {
          var span = Math.abs(origin.objective) > 1e-9 ? Math.abs(origin.objective) : 1;
          shift = round((res.objective - origin.objective) / span);
        }
        row.moves.push({ factor: f, status: res.status, objective: round(res.objective),
          rel: shift });
        if (!same || (res.status === "optimal" && res.status === "optimal" && !isNum(shift))) {
          if (row.status === "inactive") row.status = "feasibility";
        }
      });
      if (row.status !== "feasibility" && row.moves.some(function (m) { return Math.abs(m.rel || 0) > 1e-9; })) {
        row.status = "load-bearing";
      }
      if (row.status === "load-bearing") out.load_bearing.push(name);
      if (row.status === "feasibility") out.feasibility.push(name);
      out.items.push(row);
    });
    if (out.feasibility.length) out.verdict = "assumption-decides-feasibility";
    else if (out.load_bearing.length) out.verdict = "assumption-dependent";
    else out.verdict = "assumption-inert";
    return out;
  }
  function brief(res) {
    return { status: res.status, objective: round(res.objective),
      rows_used: res.rows_used, reason: str(res.infeasible_reason || "").slice(0, 140) };
  }

  /* ==================================================== bank-level summary */
  /* A tiny text renderer for the panel: the same claim the object carries, in one line. */
  function explain(spec, solved, verdict) {
    if (!spec) return "no problem spec";
    var c = spec.counts || { rows: (spec.constraints || []).length, read: 0, refused: 0 };
    var head = (spec.provenance.node ? spec.provenance.node + " · " : "") + (spec.kind || "unknown") +
      (spec.direction ? " (" + spec.direction + ")" : "") + ": " +
      (spec.decisions || []).map(function (d) { return d.name; }).join(", ") + " — " +
      c.rows + " row(s), " + (c.read || 0) + " read, " + (c.refused || 0) + " refused";
    if (solved) head += "; solver: " + solved.status + (solved.objective != null ? " " + solved.objective : "");
    if (verdict) head += "; argmin " + str(verdict.unique_argmin) +
      (verdict.invisible_to.length ? ", " + verdict.invisible_to.length + " invisible" : "") +
      (verdict.undecided.length ? ", " + verdict.undecided.length + " undecided" : "");
    return head;
  }

  /* ==================================================== compileCorpus */
  /* compileCorpus(payload, ctx) -> { schema, forms, counts, headline }
     Whole-atlas walk: every node's math (string | array | {items:[{tex}]}) is offered to
     compileProblem, identical statements are folded to one FORM with the node list that carries it,
     and the report is a census of forms — not an answer for any single one. The atlas states a
     decision problem in ~655 nodes but only a handful of distinct forms; counting forms is the
     measurement that says what the ontology is missing (ADR-016 §4).
     Deterministic: forms are sorted by rows then text, node lists by name, and no node order of
     the payload can change the report. Statement detection reuses isProblemStatement, so the panel,
     the gate and the compiler can never hold three opinions about what counts as a problem. */
  function mathTexes(n) {
    var math = n && n.math, out = [];
    if (typeof math === "string") out = [math];
    else if (Array.isArray(math)) out = math.map(function (x) { return typeof x === "string" ? x : x && x.tex; });
    else if (math && Array.isArray(math.items)) out = math.items.map(function (x) { return x && x.tex; });
    return out.filter(function (t) { return !!norm(t); });
  }
  function compileCorpus(payload, ctx) {
    ctx = ctx || {};
    var nodes = (payload && payload.nodes) || [];
    var byForm = Object.create(null), rows = 0, nodesWithStatement = 0;
    nodes.forEach(function (n) {
      var id = String((n && (n.i != null ? n.i : n.id)) || "");
      /* per-node index sets win over the global ones: an atlas node knows its own
         cardinality (a series length, a fleet size), and inventing one is forbidden */
      var sets = Object.assign(Object.create(null), ctx.indexSets || {},
        (ctx.sizes && ctx.sizes[id]) || {});
      var hit = 0;
      mathTexes(n).forEach(function (tex) {
        if (!isProblemStatement(tex)) return;
        hit++; rows++;
        /* norm() is the FOLD key only. Compiling the key instead of the tex would
           collapse `\sum_t \lambda_t` into `\sum_t\lambda_t` and fuse every row of a
           statement into one — the census would report one refusal where the node
           states six, and rows would silently stop being readable (measured 2026-12-15). */
        var key = norm(tex), e = byForm[key];
        if (!e) e = byForm[key] = { tex: tex, rows: 0, nodes: [], sets: sets,
          spec: compileProblem(tex, { node: id, indexSets: sets,
            /* имена предположений и числа доезжают до компилятора: `via` параметра — часть
               постановки, и авто-обнаружение цены предположения обязано работать без того,
               чтобы каждый потребитель сам передавал names (замерено 15.12 на Франции) */
            assumed: ctx.assumed, values: ctx.values }) };
        e.rows++; e.nodes.push(id);
      });
      if (hit) nodesWithStatement++;
    });
    /* второй такт: для каждой ФОРМЫ — банк значений и попытка решить. Структура и числа —
       разные продукты компилятора, поэтому форма несёт и то, и другое отдельно: `read` говорит,
       что компилятор понял строки, `bound` — что системе хватает чисел, `status` — что
       действительно найден оптимум. Подстановка значений ведётся тем же движком (bindValues),
       а не копией правил в слое атласа. */
    var bank = ctx.bank || null;
    /* источник чисел — любой из трёх: конверты банка, явные values, объявленные массивы */
    var hasValues = !!bank || !!(ctx.values && Object.keys(ctx.values).length)
      || !!(ctx.declare && Object.keys(ctx.declare).length);
    var forms = sortedKeys(byForm).map(function (k) {
      var e = byForm[k], sp = e.spec, cs = sp.counts || {};
      var out = { form: k, tex: e.tex, kind: sp.kind, direction: sp.direction, rows: e.rows,
        nodes: uniq(e.nodes), node_count: uniq(e.nodes).length,
        read: cs.read, refused: cs.refused, unsized: (sp.unsized_indices || []).slice(0, 12),
        causes: Object.assign(Object.create(null), cs.causes || {}),
        dropped_atoms: (sp.integrity && sp.integrity.dropped_atoms) || 0,
        params: (sp.parameters || []).length, bound: 0, candidates: 0,
        status: "no-values", objective: null, reason: null };
      if (!hasValues && !ctx.solve) return out;
      var bv = { values: {}, report: { bound: 0, candidates: 0 } };
      /* times — временна́я ось узла (часы горизонта банка): без неё ряд тоньше множества
         не связывается никогда, и живая Франция стояла на нехватке чисел. */
      try { bv = bindValues(sp, bank, { indexSets: e.sets, values: ctx.values, declare: ctx.declare, times: ctx.times }); }
      catch (err) { out.reason = "bind failed: " + cut(err && err.message, 60); return out; }
      out.bound = bv.report.bound; out.candidates = bv.report.candidates;
      out.bound_names = bv.bound.slice(0, 8).map(function (x) { return x.name; });
      out.candidate_names = bv.candidates.slice(0, 8).map(function (x) { return x.name; });
      var sol = solveProblem(sp, { values: bv.values, indexSets: e.sets });
      out.status = sol.status; out.objective = sol.objective;
      out.reason = cut(sol.infeasible_reason || sol.status || "", 160) || null;
      /* что из чисел — предположение, а не факт, и на сколько компонент распалась система:
         обе величины нужны атласу, чтобы подписать ответ своей ценой (INV-1: предположение
         остаётся видимым в решении, а не растворяется в нём) */
      var assumedSet = Object.create(null);
      (ctx.assumed || []).forEach(function (k) { assumedSet[k] = 1; });
      out.assumed_used = bv.bound.filter(function (x) { return assumedSet[x.name]; })
        .map(function (x) { return x.name; }).slice(0, 8);
      out.decomposition = sol.decomposition ? { components: sol.decomposition.components,
        largest: sol.decomposition.largest, columns_total: sol.decomposition.columns_total } : null;
      out.shadowed = (sol.shadowed_values || []).length;
      return out;
    }).sort(function (a, b) { return b.rows - a.rows || (a.form < b.form ? -1 : a.form > b.form ? 1 : 0); });
    var kinds = Object.create(null), readRows = 0, refusedRows = 0, solved = 0;
    var decided = 0, withValues = 0;
    forms.forEach(function (f) {
      kinds[f.kind] = (kinds[f.kind] || 0) + 1;
      readRows += f.read * f.rows; refusedRows += f.refused * f.rows;   // carriers × rows
      if (f.kind !== "unknown") solved++;
      if (f.bound) withValues += f.rows;
      if (f.status === "optimal" || f.status === "infeasible" || f.status === "unbounded") decided += f.rows;
    });
    return {
      schema: "u3ve.problem.corpus/1.2", forms: forms,
      counts: { forms: forms.length, rows: rows, read: readRows, refused: refusedRows,
        with_values: withValues, decided: decided,
        kinds: kinds, kinds_resolved: solved, nodes_scanned: nodes.length,
        nodes_with_statement: nodesWithStatement },
      index_sets_supplied: sortedKeys(ctx.indexSets || {}),
      values_supplied: hasValues,
      /* the two numbers the atlas decision rests on: how many distinct problems the
         atlas actually states, and what share of nodes states one at all */
      diversity: forms.length ? Math.round(forms.length / Math.max(1, rows) * 100) : 0,
      coverage: nodes.length ? Math.round(nodesWithStatement / nodes.length * 100) : 0,
      headline: forms.length + " distinct form(s) carried by " + rows + " row(s) in " +
        nodesWithStatement + "/" + nodes.length + " node(s); " + solved + " form(s) reach a kind, " +
        readRows + " row-read / " + refusedRows + " row-refused (coverage " +
        (nodes.length ? Math.round(nodesWithStatement / nodes.length * 100) : 0) + "%, diversity " +
        (forms.length ? Math.round(forms.length / Math.max(1, rows) * 100) : 0) + "%)"
    };
  }

  /* ================= банк значений: параметр постановки ↔ число из атласа =================
     compileProblem читает СТРУКТУРУ (кто чем умножается), solveProblem требует ЧИСЕЛ. Между
     ними — разрыв, который и есть настоящая задача атласа: формулы здесь учебно-общие
     (`\bar{\Delta P}`, `c_g`, `F_{ij}`), а данные называются иначе (`consumption`, `capacity`,
     МВт·ч). Поэтому банк значений делает ровно два шага и ни одного лишнего:

     (а) ТОЧНОЕ имя: символ постановки совпадает с именем поля/ряда конверта `u3ve.dataset/1.0`
         после канонизации (нижний регистр, снятие черт `\bar`/`\underline`/`^\top`, склейка
         индексов). Так число попадает в систему.
     (б) ПРЕДЛОЖЕНИЕ по размерности: если имя не совпало, а у поля есть `quantityKind`/`unit`,
         совместимые с символом, параметр уходит в `candidates` с обоснованием и НЕ применяется
         молча — молча подставить «похожее МВт» значит нарушить INV-1 (не выдумывать число).
         Кандидат — это вопрос к пользователю, а не решение движка.

     Возврат: {ok, values, bound[], candidates[], missing[], report} — всегда значение, никогда
     не исключение. `bound`/`missing` названы, поэтому отчёт показывает честный процент. */
  var MARK_STRIP = ["bar", "underline", "overline", "hat", "tilde", "vec", "top", "prime", "star"];
  function foldParamName(nm) {
    var s = str(nm).toLowerCase();
    s = s.replace(/\\(?:left|right|mathrm|mathit|mathbf|boldsymbol|operatorname)\s*|[{}$\\]/g, "");
    /* `_` — разделитель индексов этой алгебры (`c_g`, `Delta_P_t_1`): снимать его значит
       потерять семейство и его мощность, а вместе с ними и возможность подставить число */
    s = s.replace(/[^a-z0-9_]/g, "").replace(/_+/g, "_").replace(/^_|_$/g, "");
    /* черта сверху/снизу — оформление, а не имя: \bar{DeltaP} и DeltaP — один и тот же символ */
    for (var i = 0; i < MARK_STRIP.length; i++) {
      var m = MARK_STRIP[i];
      if (s.slice(0, m.length) === m) s = s.slice(m.length);
      if (s.slice(-m.length) === m) s = s.slice(0, -m.length);
    }
    return s;
  }
  /* число берётся только из ряда с ровно одним значением (снимок/профиль узла):
     временной ряд с N точками — это функция, а не константа системы уравнений */
  /* Точки ряда в ЛЮБОЙ из двух привозимых форм:
       · конверт датасета  — points:[{x:…, v:…}]        (u3ve.dataset/1.0)
       · кривая атласа     — years:[…], values:[…]      (payload.series, параллельные массивы)
     Вторая форма — то, что реально приносит французский и нидерландский payload, и прежде
     flattenBank её не видел: ряд с N точками превращался в ряд с НУЛЕМ точек, и связать
     его было нечем. Здесь же: если меток нет, но есть значения, меткой считается позиция,
     чтобы позиционное правило работало и без времени. */
  function seriesPoints(s) {
    if (!s) return [];
    var pts = s.points || s.data;
    if (Array.isArray(pts) && pts.length) return pts;
    var vals = Array.isArray(s.values) ? s.values : null;
    if (!vals || !vals.length) return [];
    var xs = Array.isArray(s.years) ? s.years
      : (Array.isArray(s.times) ? s.times : (Array.isArray(s.x) ? s.x : null));
    var out = [];
    for (var i = 0; i < vals.length; i++) out.push({ x: xs && xs[i] != null ? xs[i] : (i + 1), v: vals[i] });
    return out;
  }
  function scalarOfSeries(s) {
    var pts = seriesPoints(s);
    if (pts.length !== 1) return null;
    var v = pts[0] && pts[0].v != null ? pts[0].v : pts[0];
    return isNum(Number(v)) ? Number(v) : null;
  }
  /* значения ряда по порядку: временной ряд — это функция индекса, и при
     перечисленном `t` он даёт ОДНО число на члена множества, а не одно на всех */
  function seriesValues(s) {
    var out = [];
    seriesPoints(s).forEach(function (p) {
      var v = p && p.v != null ? p.v : p;
      out.push(isNum(Number(v)) ? Number(v) : null);
    });
    return out;
  }
  var POSITIONAL_ID = /^[a-z]{1,3}[0-9]{1,4}$/;     /* s0, g12, t1 — позиция, а не имя */
  function seriesName(s) {
    /* Приоритет имени обратный «естественному»: `id` в конвертах RTE/климата схлопнут в
       позиционный (s0…s12), а семантика осталась только в `label` (BIOMASS, Germany, «T мин»).
       Брать id-first означало бы называть ряд «s7» и никогда не связать его с `nucl_t`:
       позиционный id — это отсутствие имени, а не имя. */
    var id = str(s && s.id), lab = str(s && (s.label || s.name));
    if (/^\{/.test(lab)) lab = "";                 /* dict-метка из конверта — не имя */
    var nm = (id && !POSITIONAL_ID.test(foldParamName(id))) ? id : (lab || id);
    if (!nm) return "";
    return foldParamName(nm);
  }
  /* Метка времени точки → канонический час `YYYY-MM-DDTHH` (UTC). epoch мс и ISO приходят из
     разных датасетов; нормализация одна, иначе ряд на 15 минут никогда не встретится с
     почасовым горизонтом. Минута НЕ отбрасывается молча: если в часе несколько точек,
     получатель увидит неединственность и откажется, а не выберет первую попавшуюся.
     Date в ядре запрещён (детерминизм и ES5 — то же правило, что у гейта), поэтому календарь
     считается арифметикой от эпохи: дней с 1970-01-01 → год/месяц/день. Это точнее Date,
     который трактует строку без пояса по местному времени машины сборщика. */
  var MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function civilFromDays(z) {
    /* Howard Hinnant civil_from_days: сдвиг эпохи на март делает годимость линейной */
    var za = z + 719468, era = Math.floor((za >= 0 ? za : za - 146096) / 146097);
    var doe = za - era * 146097;
    var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    var y = yoe + era * 400, doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    var mp = Math.floor((5 * doy + 2) / 153), d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    var m = mp < 10 ? mp + 3 : mp - 9;
    return [y + (m <= 2 ? 1 : 0), m, d];
  }
  function hourLabel(ms) {
    if (!isFinite(ms)) return "";
    var total = Math.floor(ms / 3600000);
    var days = Math.floor(total / 24), hour = total - days * 24;   /* floor → час всегда ≥ 0 */
    var c = civilFromDays(days);
    function p(v) { return (v < 10 ? "0" : "") + v; }
    return c[0] + "-" + p(c[1]) + "-" + p(c[2]) + "T" + p(hour);
  }
  function timeLabel(x) {
    if (x == null || x === "") return "";
    var n = Number(x);
    if (isFinite(n) && n > 1e11) return hourLabel(n);              /* epoch мс */
    if (isFinite(n) && n > 1e9) return hourLabel(n * 1000);         /* epoch с */
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}))?(?::(\d{2}))?(?:[:.]\d+)?(Z|[+-]\d{2}:?\d{2})?$/
      .exec(str(x).trim());
    if (!m) return "";
    /* дней от эпохи — суммированием годов и месяцев: Date запрещён, а поправка на пояс
       обязана учитываться, иначе ряд из +01:00 разъедется с горизонтом в UTC на час */
    var y = +m[1], mo = +m[2], d = +m[3], h = m[4] == null ? 0 : +m[4];
    var days = 0, yy, mm;
    for (yy = 1970; yy < y; yy++) days += isLeap(yy) ? 366 : 365;
    for (mm = 1; mm < mo; mm++) days += (mm === 2 && isLeap(y)) ? 29 : MDAYS[mm - 1];
    days += d - 1;
    var off = 0;
    if (m[6] && m[6] !== "Z") {
      var om = /^([+-])(\d{2}):?(\d{2})$/.exec(m[6]);
      if (om) off = (Number(om[2]) * 60 + Number(om[3])) * (om[1] === "-" ? -1 : 1);
    }
    return hourLabel(((days * 24 + h) * 60 - off) * 60000);
  }
  /* значения ряда по метке времени: метка → [значения]. Список, а не одно: повторный
     отсчёт внутри часа — это вопрос агрегата, которого в statements нет. */
  function seriesByTime(s) {
    var pts = seriesPoints(s), out = Object.create(null);
    pts.forEach(function (pt) {
      if (!pt || typeof pt !== "object") return;
      var lab = timeLabel(pt.x != null ? pt.x : pt.time);
      if (!lab) return;
      var v = pt.v != null ? pt.v : pt.value;
      if (!isNum(Number(v))) return;
      (out[lab] = out[lab] || []).push(Number(v));
    });
    return out;
  }
  /* конверт датасета (id/fields/series) против ГОЛОЙ кривой атласа (id/title/years/values) */
  function isDatasetish(x) { return !!(x && (x.series || x.fields)); }
  function seriesRow(s, did, fld) {
    fld = fld || {};
    return {
      name: seriesName(s), dataset: did, value: scalarOfSeries(s),
      kind: s && s.quantityKind || fld.quantityKind || "",
      unit: (s && s.unit) || fld.unit || "", label: str(s && s.label).slice(0, 40),
      values: seriesValues(s), labels: [foldParamName(s && s.label), foldParamName(s && s.id),
        str(s && s.label).toLowerCase()],
      times: seriesByTime(s),
      points: seriesPoints(s).length, series_id: str(s && s.id)
    };
  }
  function flattenBank(bank) {
    /* банк принимается в любой из форм: {datasets:[конверт…]} | [конверт…] | один конверт |
       [кривая…] — последний случай и есть `payload.series` атласа (кривые параллельными
       массивами years[]/values[]). Раньше элемент без `series`/`fields` не давал строк
       НИКАКИХ: банк из 21 кривой Франции превращался в пустой, и узлы стояли в
       «не хватает чисел» при полностью готовых данных. */
    var list = !bank ? [] : (Array.isArray(bank) ? bank
      : (bank.datasets ? bank.datasets : (bank.series || bank.fields ? [bank] : [])));
    var out = [];
    list.forEach(function (d) {
      if (!d) return;
      /* диспетчер по ЭЛЕМЕНТУ, а не по списку: смешанный банк (конверты датасетов + голые
         кривые payload.series) на ветвлении по списку терял кривые молча — `some(isDatasetish)`
         давал ветку конвертов, а у кривой нет `series`, и она не давала ни одной строки
         (замерено: lambda_* остались в missing при связанном series-time). */
      if (!isDatasetish(d)) {
        if (seriesPoints(d).length) out.push(seriesRow(d, foldParamName(d.id || "")));
        return;
      }
      var did = foldParamName(d.id || d.title || "");
      var fields = d.fields || [];
      var measure = fields.filter(function (f) { return f && (f.role === "measure" || f.type === "number"); });
      (d.series || []).forEach(function (s) {
        var v = scalarOfSeries(s);
        var fld = measure[0] || {};
        out.push({
          name: seriesName(s), dataset: did, value: v, kind: s && s.quantityKind || fld.quantityKind || "",
          unit: (s && s.unit) || fld.unit || "", label: str(s && s.label).slice(0, 40),
          values: seriesValues(s), labels: [foldParamName(s && s.label), str(s && s.label).toLowerCase()],
          times: seriesByTime(s),
          points: seriesPoints(s).length, series_id: str(s && s.id)
        });
      });
      /* поле-мера с одним снимком даёт именованное число (consumption=…, capacity=…) */
      measure.forEach(function (f) {
        var key = foldParamName(f.name);
        if (!key || key === "timestamp") return;
        var hit = null, n = 0;
        (d.series || []).forEach(function (s) {
          if (d.series.length > 1 && seriesName(s) !== key) return;
          var v = scalarOfSeries(s); if (v == null) return; n++; hit = v;
        });
        if (n === 1) out.push({ name: key, dataset: did, value: hit, kind: f.quantityKind || "",
          unit: f.unit || "", label: str(f.name), values: [hit], times: Object.create(null),
          points: 1, series_id: "" });
      });
      if (did) out.push({ name: did, dataset: did, value: null, kind: "", unit: "",
        label: str(d.title || d.id).slice(0, 40), points: (d.series || []).length, series_id: "" });
    });
    return out;
  }
  function bindValues(spec, bank, opts) {
    opts = opts || {};
    var list = flattenBank(bank);
    var byName = Object.create(null), byLabel = Object.create(null);
    list.forEach(function (r) {
      if (r.name && !(r.name in byName)) { byName[r.name] = r; byLabel[r.name] = r; }
      (r.labels || []).forEach(function (L) { if (L && !(L in byLabel)) byLabel[L] = r; });
    });
    var slots = Object.create(null);
    (spec && spec.decisions || []).forEach(function (d) {
      slots[foldParamName(d.name)] = 1;
      (d.slots || []).forEach(function (sn) { slots[foldParamName(sn)] = 1; });
    });
    /* ключи декларации пишутся человеком (`Delta_P_t`), имена параметров движок складывает
       в канон (`delta_p_t`) — раскладка регистра и черт должна применяться к ключам, иначе
       объявленное число просто не найдётся */
    function foldMap(src) {
      var out = Object.create(null);
      Object.keys(src || {}).forEach(function (kk) { out[foldParamName(kk)] = src[kk]; });
      return out;
    }
    var given = foldMap(opts.values), declared = foldMap(opts.declare);
    /* Единицы источника. Замер (work/unit-blind.js) показал слепое пятно канала точного имени:
       постановка хранения пишет `\sum_t \lambda_t(...)` с λ в EUR/MWh, а банк Франции отдаёт
       derived.lambda_t = 21802.905 при unit = "MW" (среднее |imports-exports|, т.е. мощность).
       Связывание по имени проходит, и размерность цели становится MW·MW — величиной, не имеющей
       физического смысла. Проверить совпадение размерностей движок не может: постановка (tex)
       единиц не несёт, а приписать их молча — значит нарушить INV-1 (не выдумывать). Значит он
       обязан хотя бы НЕ СКРЫВАТЬ: каждое связывание несёт unit источника, а число без единицы
       попадает в отдельный список отчёта. «Ложная связка невидима» перестаёт быть верой. */
    var units = foldMap(opts.units || {});
    var values = Object.create(null), bound = [], candidates = [], missing = [];
    var unitsUnknown = [];
    var seen = Object.create(null);
    var params = (spec && spec.parameters || []).filter(function (p) {
      var k = foldParamName(p.name);
      if (!k || seen[k] || slots[k]) return false;   /* решение не получает значение из данных */
      seen[k] = 1; return true;
    });
    var sets = opts.indexSets || {};
    /* Размерность семейства `base_<цифра>` = сколько таких имён компилятор ВЫНУЖДАЕТ в параметры,
       а не сколько точек в ряду: ряд обязан совпасть с требованием системы, иначе связывание
       молча изменило бы число уравнений. Считается по тому же свёрнутому ключу, что и поиск. */
    var familySize = Object.create(null);
    params.forEach(function (pp) {
      var kk = foldParamName(pp.name);
      var mm = /^(.*)_(.+)$/.exec(kk);
      if (mm && /^[0-9]+$/.test(mm[2])) familySize[mm[1]] = (familySize[mm[1]] || 0) + 1;
    });
    /* unit источника: из карты единиц, переданной потребителем (opts.units), либо из строки
       банка. Ключ ищетcя обоими написаниями — банк ключи пишет человеком, движок сворачивает. */
    function unitsOf(src) {
      if (!src) return "";
      for (var i = 1; i < arguments.length; i++) {
        var key = arguments[i];
        if (key == null) continue;
        var e = src[key] != null ? src[key] : src[foldParamName(key)];
        if (e && typeof e === "object" && e.unit != null) return str(e.unit);
        if (typeof e === "string") return e;
      }
      return "";
    }
    function put(key, orig, v, via, prov, unit) {
      values[key] = v; if (orig && orig !== key) values[orig] = v;
      var u = unit != null && unit !== "" ? str(unit) : (units[key] || units[foldParamName(orig || "")] || "");
      bound.push({ name: orig || key, value: v, via: via, dataset: prov || "", unit: u });
      if (!u) unitsUnknown.push(orig || key);
    }
    params.forEach(function (p) {
      var k = foldParamName(p.name);
      /* ключи given свёрнуты той же раскладкой, что и имена: искать по обоим вариантам,
         иначе объявленное число для `\bar{\Delta P}` не найдётся и отказ повторится */
      var gv = given[p.name] != null ? given[p.name] : given[k];
      if (gv != null && isNum(Number(gv))) {
        put(k, p.name, Number(gv), "declared", "user", unitsOf(opts.values, p.name, k)); return;
      }
      /* ключ декларации — база семейства (`c` для `c_g` и для `c_3`, куда её развернул
         компилятор) или полное имя; член множества задаёт позицию в массиве */
      var m = /^(.*)_(.+)$/.exec(k), letter = m && m[2], base = m && m[1];
      var arr = (base && declared[base]) || declared[k];
      if (Array.isArray(arr)) {
        var pos = /^\d+$/.test(letter) ? Number(letter) - 1 : -1;
        if (pos < 0) {
          var set = sets[letter] || [];
          pos = set.findIndex(function (v) { return foldParamName(v) === foldParamName(letter); });
        }
        var nv = pos >= 0 && pos < arr.length ? arr[pos] : (arr.length === 1 ? arr[0] : null);
        if (isNum(Number(nv)) && nv != null) { put(k, p.name, Number(nv), "declared-array", "user", unitsOf(opts.declare, base || k, k)); return; }
      }
      var row = byName[k];
      if (row && row.value != null) { put(k, p.name, row.value, "name", row.dataset, row.unit); return; }
      if (isNum(Number(p.value)) && p.value != null) { put(k, p.name, Number(p.value), "spec", "spec", p.unit); return; }
      /* ---- РЯД как источник индексированного параметра ----
         `lambda_t` под `\sum_t` развёрнут компилятором в `lambda_1 … lambda_21`, и для него нужно
         21 РАЗНЫХ чисел. Прежняя ветка знала только снимок: scalarOfSeries берёт значение из ряда
         ровно в ОДНУ точку, поэтому временной ряд (цена узла по часам) не связывался НИКОГДА, и
         живая Франция стояла на `read=0` при том, что ряды лежат в датасетах банка. Функция
         seriesValues для этого была написана выше (и её результат едет в row.values), но
         вызывалась только чтобы наполнить поле — ни один читатель его не трогал.
         Имя ряда ищется и по labels: flattenBank называет ряд по s.id (`s0`), а формула автора
         зовёт его по метке (`BIOENERGY`, `lambda`) — без этого ряд недоступен даже снимку.
         Дальше два правила, оба синтаксические, смысла не придумывают:
           · ВРЕМЯ — если получатель объявил временну́ю ось (opts.times = ["2026-12-12T00",…])
             РОВНО длины семейства, i-му члену берётся отсчёт ряда с i-й меткой. Это единственный
             способ связать ряд finer, чем множество: климат идёт 15-минутками (558 точек), а
             горизонт узла — 21 час, и позиция тут невозможна в принципе. Ровно один отсчёт часа;
             два = отказ series-ambiguous (агрегата постановка не задаёт), ни одного = series-gap.
           · ПОЗИЦИЯ — если ось не объявлена, ряд подходит только длиной, РАВНОЙ размерности
             семейства: тогда члену с номером i достаётся i-е значение.
         Несовпадение = отказ с причиной, а не усечение и не повтор последнего значения:
         недостающее число — это уже другая система уравнений. */
      if (/^[0-9]+$/.test(str(letter)) && base) {
        var famRow = byName[base] || byLabel[base];
        var need = familySize[base] || 0;
        if (famRow && need) {
          /* Ось: или её объявил получатель (opts.times), или её объявляет сам ряд —
             множество разных часов в ряду ровно длины семейства. Второе честнее config-а:
             ряд приходит с метками, и порядок меток (лексический = хронологический для
             `YYYY-MM-DDTHH`) задаёт, какой член семейства какой отсчёт получает.
             Оба порядка требуют РАВЕНСТВА длин: усекать или повторять — значит решать
             задачу другого размера. */
          var labs = Object.keys(famRow.times || {}).sort();
          var axis = Array.isArray(opts.times) && opts.times.length === need ? opts.times
            : (labs.length === need ? labs : null);
          if (axis) {
            var lab = axis[Number(letter) - 1];
            var bucket = (lab && famRow.times) ? (famRow.times[lab] || []) : [];
            if (bucket.length === 1) {
              put(k, p.name, bucket[0], "series-time", famRow.dataset, famRow.unit); return;
            }
            candidates.push({ name: p.name, via: "series-time",
              reason: bucket.length ? "series-ambiguous" : "series-gap",
              count: bucket.length, hour: str(lab), axis: Array.isArray(opts.times) ? "declared" : "series",
              series_hours: labs.length, family_size: need, dataset: famRow.dataset });
            missing.push(p.name); return;
          }
          var vs = famRow.values || [];
          if (vs.length === need) {
            var nv2 = vs[Number(letter) - 1];
            if (isNum(Number(nv2))) { put(k, p.name, Number(nv2), "series-index", famRow.dataset, famRow.unit); return; }
            candidates.push({ name: p.name, via: "series-index", reason: "series-hole",
              index: letter, dataset: famRow.dataset });
            missing.push(p.name); return;
          }
          candidates.push({ name: p.name, via: "series-index", reason: "series-length",
            series_points: vs.length, family_size: need, dataset: famRow.dataset });
          missing.push(p.name); return;
        }
      }
      if (letter && !(sets[letter] || []).length) {
        candidates.push({ name: p.name, via: "index", reason: "index-unsized", index: letter });
      } else {
        candidates.push({ name: p.name, via: "value", reason: "needs-declaration",
          guess: row ? row.dataset : (byLabel[k] ? byLabel[k].dataset : ""),
          points: row ? row.points : null });
      }
      missing.push(p.name);
    });
    return { ok: true, values: values, bound: bound, candidates: candidates,
      missing: missing, units_unknown: uniqList(unitsUnknown),
      report: { params: params.length, bound: bound.length,
        candidates: candidates.length, missing: missing.length, bank_rows: list.length,
        /* число связанных значений, у которых нет единицы: это мера слепого пятна, а не
           ошибка — без неё отчёт выглядит как «всё связалось» при MW вместо EUR/MWh */
        units_unknown: uniqList(unitsUnknown).length } };
  }
  function uniqList(arr) {
    var seen = Object.create(null), out = [];
    (arr || []).forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }
  function normKind(k) { return str(k).toLowerCase().replace(/[^a-z]/g, ""); }
  U.bindValues = bindValues;   /* слой атласа (мост) зовёт его, чтобы не переписывать правила */

  U.Problem = {
    SCHEMA: SCHEMA, version: "u3ve.problem/1.0",
    compileProblem: compileProblem, compileCorpus: compileCorpus,
    bindValues: bindValues, foldParamName: foldParamName,
    solveProblem: solveProblem, problemVerdict: problemVerdict,
    finalizeSpec: finalizeSpec, explain: explain,
    assumptionProbe: assumptionProbe,
    /* exposed so the gate and the panel test the same primitives the compiler uses, never a copy */
    isProblemStatement: isProblemStatement, splitStatement: splitStatement, toAlgebra: toAlgebra,
    relationsOf: relationsOf, splitOn: splitOn, addTerms: addTerms, termParts: termParts,
    classifyRowKind: classifyRowKind, expandIndexSets: expandIndexSets, namesOf: namesOf,
    slotNames: slotNames, tokenTest: tokenTest, binderNames: binderNames, familyKey: familyKey,
    indexDrop: indexDrop, MAX_ROWS: MAX_ROWS, MAX_COLUMNS: MAX_COLUMNS
  };
})(typeof window !== "undefined" ? window : globalThis);

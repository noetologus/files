/* Qualitative constraints C3: bounded, monotone, proportional, dominant.
   Rule: no quote, no constraint. Every result carries fragment + span. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var HEDGE = /\b(возможно|вероятно|может|могут|may|might|could|probably|perhaps|approximately)\b/i;

  function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function sentences(text) {
    var s = String(text || ""), out = [], start = 0;
    var re = /[.!?](?:\s+|$)/g, m;
    while ((m = re.exec(s))) {
      var end = m.index + 1;
      out.push({ start: start, end: end, text: s.slice(start, end).trim() });
      start = end;
      while (start < s.length && /\s/.test(s[start])) start++;
    }
    if (start < s.length) out.push({ start: start, end: s.length, text: s.slice(start).trim() });
    return out.filter(function (x) { return x.text; });
  }
  function confidence(sentence) { return HEDGE.test(sentence) ? 0.4 : 0.75; }
  function push(out, item) { out.push(item); }
  function number(s) { var n = Number(String(s).replace(",", ".")); return isFinite(n) ? n : null; }
  var PREP = /\s+(?:в|во|на|при|для|от|до|после|с|со|по|из|за|под|над|между|через|без|около|вокруг|during|in|on|at|for|with|from|by|to|of|as)\s+/iu;
  var DEGREE = "(?:жестко|напрямую|существенно|строго|сильно|резко|значительно|непосредственно|практически|буквально|фактически|hard|directly|significantly|substantially|strictly|strongly|greatly|dramatically)";
  function cutCircumstance(s) {
    var m = PREP.exec(String(s || ""));
    return clean(m ? String(s).slice(0, m.index) : s);
  }
  function cleanAgent(s) {
    return clean(String(s || "").replace(new RegExp("(^|\\s)" + DEGREE + "(?=\\s|$)", "giu"), "$1")).replace(/^[,;:—–-]+|[ ,;:—–-]+$/g, "").trim();
  }
  function targetHead(s) {
    var t = cutCircumstance(s);
    if (!t) return t;
    if (/[\u0400-\u04FF]/.test(t) && U.MathesisLexicon && U.MathesisLexicon.headOfPhrase) return U.MathesisLexicon.headOfPhrase(t);
    return t;
  }

  function extract(text, terms) {
    var prepared = U.MathesisLexicon && U.MathesisLexicon.preprocess ? U.MathesisLexicon.preprocess(text) : { text: String(text || ""), provenance: [] };
    var out = [], src = prepared.text;
    sentences(src).forEach(function (sent) {
      var t = sent.text, conf = confidence(t);
      var m;
      /* bounded above */
      var up = /([\p{L}][\p{L}\w _-]{0,40}?)\s+(?:не более|не выше|максимум|at most|no more than|not more than)\s+([-+]?\d+(?:[.,]\d+)?)\s*([^\s,.;]*)?/iu.exec(t);
      if (up) push(out, { kind: "bounded", subject: clean(up[1]), op: "<=", bound: number(up[2]), unit: clean(up[3] || ""), fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
      var low = /([\p{L}][\p{L}\w _-]{0,40}?)\s+(?:не менее|не ниже|минимум|at least|no less than|not less than)\s+([-+]?\d+(?:[.,]\d+)?)\s*([^\s,.;]*)?/iu.exec(t);
      if (low) push(out, { kind: "bounded", subject: clean(low[1]), op: ">=", bound: number(low[2]), unit: clean(low[3] || ""), fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
      var pos = /([\p{L}][\p{L}\w _-]{0,40}?)\s+(?:всегда\s+)?положительн\p{L}*/iu.exec(t);
      if (pos) push(out, { kind: "bounded", subject: clean(pos[1]), op: ">=", bound: 0, unit: "", fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
      var mon = /([\p{L}][\p{L}\w _-]{0,30}?)\s+(?:растёт|растут|увеличивается|повышается|increases|rises|grows)\s+(?:с\s+ростом|при\s+увеличении|с|with|as)\s+([\p{L}][\p{L}\w _-]{0,30})/iu.exec(t);
      if (mon) push(out, { kind: "monotone", subject: clean(mon[1]), wrt: clean(mon[2]), direction: 1, fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
      var mon2 = /([\p{L}][\p{L}\w _-]{0,30}?)\s+(?:падает|снижается|уменьшается|falls|decreases|drops)\s+(?:с\s+ростом|при\s+увеличении|с|with|as)\s+([\p{L}][\p{L}\w _-]{0,30})/iu.exec(t);
      if (mon2) push(out, { kind: "monotone", subject: clean(mon2[1]), wrt: clean(mon2[2]), direction: -1, fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
      var prop = /([\p{L}][\p{L}\w _-]{0,30}?)\s+(?:пропорционально|proportional to)\s+([\p{L}][\p{L}\w _-]{0,30})/iu.exec(t);
      if (prop) push(out, { kind: "proportional", subject: clean(prop[1]), wrt: clean(prop[2]), fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
      var dom = /([\p{L}][\p{L}\w _-]{0,30}?)\s+(?:в основном|главным образом)?\s*(?:из-за|обусловлен\p{L}*|due to|mostly due to)\s+([\p{L}][\p{L}\w _-]{0,30})/iu.exec(t);
      if (dom) push(out, { kind: "dominant", subject: clean(dom[1]), wrt: clean(dom[2]), fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
      /* "Operator limits grid demand" regulates demand, not the operator.
         The agent is kept as provenance; the target becomes the constrained
         variable and receives a cap symbol in C5. */
      var lim = /([\p{L}][\p{L}\w _-]{0,40}?)\s+(?:limits|constrains|ограничивает|сдерживает|лимитирует)\s+([\p{L}][\p{L}\w _-]{0,40})/iu.exec(t);
      if (lim) {
        var target = targetHead(lim[2]);
        var agent = cleanAgent(lim[1]);
        if (target && (!U.MathesisLexicon || !U.MathesisLexicon.isMetadataTerm || !U.MathesisLexicon.isMetadataTerm(target))) {
          push(out, { kind: "limit", subject: agent, target: target, symbol: sym(target), agent: agent, fragment: t, span: [sent.start, sent.end], confidence: conf, hedged: conf < 0.5 });
        }
      }
    });
    /* Deduplicate by kind/subject/op/bound; keep the first (document order). */
    var seen = Object.create(null), unique = [];
    out.forEach(function (c) {
      var k = [c.kind, c.subject.toLowerCase(), (c.target || "").toLowerCase(), c.op || "", c.bound == null ? "" : c.bound, (c.wrt || "").toLowerCase(), c.direction || ""].join("|");
      if (!seen[k]) { seen[k] = 1; unique.push(c); }
    });
    return { schema: "u3ve.qualia/1.0", constraints: unique, provenance: prepared.provenance, counts: { constraints: unique.length, hedged: unique.filter(function (x) { return x.hedged; }).length } };
  }

  var TRANSLIT = { "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "c", "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya" };
  function sym(s) {
    var raw = String(s || "").toLowerCase();
    /* The qualitative table must name the same symbol as the draft bank:
       a Russian target used to collapse to the placeholder "x". */
    if (U.MathesisEquations && U.MathesisEquations.ident) return U.MathesisEquations.ident(raw);
    if (/[\u0400-\u04FF]/.test(raw) && U.MathesisLexicon && U.MathesisLexicon.lemma) raw = U.MathesisLexicon.lemma(raw);
    var out = "";
    for (var i = 0; i < raw.length; i++) out += (TRANSLIT[raw[i]] != null ? TRANSLIT[raw[i]] : raw[i]);
    return out.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "x";
  }
  function toBankConstraints(bank) {
    return (bank || []).map(function (c, i) {
      var base = { id: "q" + (i + 1), kind: c.kind, subject: c.subject, fragment: c.fragment, span: c.span, confidence: c.confidence, source: "text" };
      if (c.kind === "bounded") { base.lhs = c.subject; base.op = c.op; base.rhs = String(c.bound); base.bound = c.bound; base.unit = c.unit || ""; }
      if (c.kind === "monotone") { base.wrt = c.wrt; base.direction = c.direction; base.lhs = c.subject; base.op = c.direction > 0 ? ">=" : "<="; base.rhs = "0"; }
      if (c.kind === "proportional") { base.wrt = c.wrt; base.lhs = c.subject; base.op = "="; base.rhs = "k*" + c.wrt; }
      if (c.kind === "dominant") { base.wrt = c.wrt; }
      if (c.kind === "limit") {
        var target = c.target || c.subject;
        var targetId = sym(target);
        base.lhs = targetId; base.symbol = targetId;
        base.op = "<="; base.rhs = "cap_" + targetId; base.agent = c.agent || c.subject;
      }
      return base;
    });
  }

  U.Qualia = { extract: extract, toBankConstraints: toBankConstraints, sentences: sentences };
  U.C3 = U.Qualia;
})(typeof window !== "undefined" ? window : globalThis);

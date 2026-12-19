/* C2 — semantic graph from a small, explicit triple grammar.
   Patterns are data; adding one requires a test row. Hyperedges are projected
   to pairs only by shared sentence instances (never by a clique). */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PATTERNS = [
    { id: "p1", re: /(увеличивает|повышает|ускоряет|increases|raises|boosts)/iu, predicate: "affects+", polarity: 1 },
    { id: "p2", re: /(уменьшает|снижает|сокращает|тормозит|decreases|reduces|cuts)/iu, predicate: "affects-", polarity: -1 },
    { id: "p2a", re: /(generates|generate|produces|produce|supplies|supply|creates|create|обеспечивает|производит|поставляет|созда[её]т)/iu, predicate: "affects+", polarity: 1 },
    { id: "p2b", re: /(consumes|consume|uses|use|потребляет|использует)/iu, predicate: "affects-", polarity: -1 },
    { id: "p4", re: /(зависит\s+от|depends\s+on)/iu, predicate: "correlates", polarity: 0 },
    { id: "p4b", re: /(balance\s+equals|balances|matches|равно|равняется|соответствует)/iu, predicate: "balance", polarity: 0 },
    { id: "p5", re: /(ограничивает|сдерживает|limits|constrains)/iu, predicate: "constrains", polarity: 0 },
    { id: "p8", re: /(минимизировать|сократить|minimize)/iu, predicate: "objective_min", polarity: 0 },
    { id: "p9", re: /(максимизировать|увеличить|maximize)/iu, predicate: "objective_max", polarity: 0 },
    { id: "p10", re: /(состоит\s+из|включает|consists\s+of|contains)/iu, predicate: "contains", polarity: 0 },
  ];

  function mentionsOf(sentence, terms) {
    var out = [], seen = Object.create(null);
    (terms || []).forEach(function (t) {
      if (!t || !t.lemma) return;
      var re = new RegExp("(^|[^\\p{L}\\d_])(" + t.lemma.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\p{L}]*)", "giu"), m;
      while ((m = re.exec(sentence))) {
        var start = m.index + m[1].length;
        var key = start + ":" + m[2].toLowerCase();
        if (!seen[key]) { seen[key] = 1; out.push({ lemma: t.lemma, raw: m[2], pos: t.pos, start: start, end: start + m[2].length }); }
        if (re.lastIndex === m.index) re.lastIndex++;
      }
    });
    var ids = /(^|[^\p{L}\d_])([a-zA-Z][a-zA-Z0-9_]{0,15})(?=$|[^\p{L}\d_])/gu, im;
    while ((im = ids.exec(sentence))) {
      var st = im.index + im[1].length, id = im[2];
      if (/^(the|and|for|with|from|this|that|km|MW|MWh|EUR|USD|RUB|at|as|in|on|of|to|is|are)$/i.test(id)) continue;
      var k = st + ":" + id;
      if (!seen[k]) { seen[k] = 1; out.push({ lemma: id, raw: id, pos: "variable", start: st, end: st + id.length }); }
    }
    out.sort(function (a, b) { return a.start - b.start || a.end - b.end; });
    return out;
  }

  function nearest(list, pos, side) {
    var best = null;
    list.forEach(function (m) {
      if (side === "before" && m.end <= pos) { if (!best || m.end > best.end) best = m; }
      if (side === "after" && m.start >= pos) { if (!best || m.end > best.end) best = m; }
    });
    return best;
  }

  function roleName(value) {
    var raw = String(value == null ? "" : value);
    var role = U.Archetypes ? U.Archetypes.roleOf(raw) : "variable";
    return role !== "variable" ? role : raw;
  }

  function run(text, termsBank, qualia) {
    var sentences = (termsBank && termsBank.sentences) || [];
    var terms = (termsBank && termsBank.terms) || [];
    var hyperedges = [], vertices = Object.create(null), journal = [];
    function addVertex(v) { if (v && v.lemma) vertices[v.lemma] = 1; }
    sentences.forEach(function (sent, si) {
      var raw = String(text || "").slice(sent.start, sent.end);
      var mentions = mentionsOf(raw, terms);
      var matched = false;
      PATTERNS.forEach(function (p) {
        p.re.lastIndex = 0;
        var m = p.re.exec(raw);
        if (!m) return;
        matched = true;
        var verbStart = m.index, verbEnd = m.index + m[0].length;
        var subj = nearest(mentions, verbStart, "before");
        var obj = nearest(mentions, verbEnd, "after");
        if (p.direct && (m[2] || m[1])) {
          if (p.id === "p14") { subj = { lemma: m[1] }; obj = { lemma: "meeting" }; }
          else { subj = { lemma: /втор/i.test(m[1]) ? "втор" : "second" }; obj = { lemma: m[2] }; }
        }
        if (!subj || !obj || subj.lemma === obj.lemma) return;
        addVertex(subj); addVertex(obj);
        hyperedges.push({
          id: "h" + (hyperedges.length + 1), predicate: p.predicate, polarity: p.polarity,
          vertices: [subj.lemma, obj.lemma], sentence: si, span: [sent.start + verbStart, sent.start + verbEnd],
          fragment: raw, confidence: 0.7
        });
      });
      if (!matched) {
        /* Generic frame: a verb with a noun on each side is a relation even
           when the verb is not in the polarity catalogue. */
        var nouns = mentions.filter(function (m) { return m.pos !== "verb"; });
        mentions.filter(function (m) { return m.pos === "verb"; }).forEach(function (v) {
          var subj = nearest(nouns, v.start, "before");
          var obj = nearest(nouns, v.end, "after");
          if (!subj || !obj || subj.lemma === obj.lemma) return;
          addVertex(subj); addVertex(obj);
          hyperedges.push({
            id: "h" + (hyperedges.length + 1), predicate: "relates", polarity: 0,
            vertices: [subj.lemma, obj.lemma], sentence: si, span: [sent.start + v.start, sent.start + v.end],
            fragment: raw, confidence: 0.5
          });
        });
      }
    });
    /* Role-based signed links come from qualitative monotonicity, never from a
       subject-specific verb list.  The sign is the constraint direction. */
    ((qualia && qualia.constraints) || []).forEach(function (c) {
      if (!c || c.kind !== "monotone") return;
      var a = roleName(c.subject), b = roleName(c.wrt);
      if (!a || !b || a === b) return;
      addVertex({ lemma: a }); addVertex({ lemma: b });
      var si = sentences.findIndex(function (sent) { return sent.start <= (c.span ? c.span[0] : 0) && (c.span ? c.span[0] : 0) <= sent.end; });
      hyperedges.push({
        id: "h" + (hyperedges.length + 1), predicate: "monotone", polarity: c.direction,
        vertices: [a, b], sentence: si < 0 ? 0 : si, span: c.span || [0, 0],
        fragment: c.fragment || "", confidence: c.confidence || 0.5
      });
    });
    var edgeSet = Object.create(null);
    hyperedges.forEach(function (h) {
      var a = h.vertices[0], b = h.vertices[1];
      edgeSet[a + "|" + b] = (edgeSet[a + "|" + b] || 0) + 1;
    });
    var isol = Object.keys(vertices).filter(function (v) { return !hyperedges.some(function (h) { return h.vertices.indexOf(v) >= 0; }); });
    var edges = Object.keys(edgeSet).map(function (k) { var p = k.split("|"); return { from: p[0], to: p[1], weight: edgeSet[k] }; });
    return {
      ok: true, schema: "u3ve.semgraph/1.0", hyperedges: hyperedges, edges: edges,
      vertices: Object.keys(vertices).sort(), isol: isol,
      stats: { vertices: Object.keys(vertices).length, edges: edges.length, isol: isol.length, hyperedges: hyperedges.length, density: Object.keys(vertices).length ? Math.round((edges.length / Math.max(1, Object.keys(vertices).length * (Object.keys(vertices).length - 1))) * 1000) / 1000 : 0 },
      journal: { patterns: PATTERNS.length, matched: hyperedges.length }
    };
  }

  U.C2 = { run: run, PATTERNS: PATTERNS, mentionsOf: mentionsOf };
})(typeof window !== "undefined" ? window : globalThis);

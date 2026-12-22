/* C1 — lexicon and grammar. Deterministic, no DOM, no clock.
   Contract: TermsBank {lang, terms[{lemma,pos,count,spec,spans}], sentences, unresolved}. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var NEUTER = ("поле время число слово тело дело множество количество качество вещество хозяйство право зерно место окно общество расстояние " +
    "time field number").split(/\s+/);
  var ADVERBS = ("навстречу всегда быстро сильно approximately roughly почти только уже ещё еще").split(/\s+/);
  var EN_NOUNS = ("path paths body bodies point points hour hours day days year years time distance speed cost costs price revenue margin volume demand capacity stock goal value rate ratio area mass force energy power work amount number period interval city town road route trip plan model system result level index source target signal state process order group part side end start step change growth flow input output").split(/\s+/);
  var EN_VERBS = ("equals equal consists consist occurs occur meets meet minimize minimise maximize maximise optimize optimise reconcile calculate compute derive solve find give gives take takes run runs move moves grow grows fall falls rise rises increase decreases add subtract multiply divide sum total reach reaches remain remains hold holds").split(/\s+/);
  var EN_NOUN_SET = Object.create(null); EN_NOUNS.forEach(function (w) { EN_NOUN_SET[w] = 1; });
  var EN_VERB_SET = Object.create(null); EN_VERBS.forEach(function (w) { EN_VERB_SET[w] = 1; });
  var STOP = ("и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь этом один почти мой тем чтобы нее сейчас были куда зачем всех никогда можно при наконец два об другой хоть после над больше тот через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно всю между the a an of to in on for with and or is are was were be by as at from that this it its into than then not no can may might".split(/\s+/));
  var STOP_SET = Object.create(null); STOP.forEach(function (w) { STOP_SET[w] = 1; });

  function detectLang(text) {
    var cyr = (String(text).match(/[А-Яа-яІіЇїЄєҐґ]/g) || []).length;
    var lat = (String(text).match(/[A-Za-z]/g) || []).length;
    return cyr / Math.max(1, cyr + lat) > 0.3 ? "ru" : "en";
  }
  function sentences(text) {
    var s = String(text || ""), out = [], start = 0, re = /[.!?](?:\s+|$)/g, m;
    while ((m = re.exec(s))) {
      var end = m.index + 1;
      out.push({ start: start, end: end, text: s.slice(start, end).trim() });
      start = end; while (start < s.length && /\s/.test(s[start])) start++;
    }
    if (start < s.length) out.push({ start: start, end: s.length, text: s.slice(start).trim() });
    return out.filter(function (x) { return x.text; });
  }
  function tokens(text) {
    var out = [], re = /[\p{L}][\p{L}\d_-]*/gu, m;
    while ((m = re.exec(text))) out.push({ raw: m[0], lower: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length });
    return out;
  }
  function hasSuffix(w, list) { return list.some(function (s) { return w.length > s.length + 1 && w.slice(-s.length) === s; }); }
  function posOf(word) {
    var w = String(word || "").toLowerCase();
    if (NEUTER.indexOf(w) >= 0) return "noun";
    if (EN_NOUN_SET[w]) return "noun";
    if (EN_VERB_SET[w]) return "verb";
    if (/^[a-z]+ly$/.test(w) && w.length > 4) return "adverb";
    if (hasSuffix(w, ["ание", "ение", "ость", "есть", "ство", "ция", "сия", "изм", "ист", "тель", "ник", "чик", "щик", "ика", "лог", "граф", "метр",
      "tion", "sion", "ness", "ment", "ity", "ance", "ence", "ship", "hood", "ism", "ist", "ics", "ology", "graphy", "metry"])) return "noun";
    if (hasSuffix(w, ["ски", "цки"])) return "adverb";
    if (hasSuffix(w, ["ый", "ий", "ой", "ая", "яя", "ое", "ее", "ые", "ие", "ого", "его", "ому", "ему", "ым", "им", "ых", "их", "ыми", "ими", "ую", "юю",
      "al", "ive", "ous", "ful", "less", "able", "ible", "ic", "ish", "ary"])) return "adjective";
    if (hasSuffix(w, ["ать", "ять", "еть", "ить", "ыть", "уть", "ться", "тся", "ает", "яет", "еет", "ует", "ит", "ат", "ят", "ут", "ют", "им", "ем", "ешь", "ишь",
      "ал", "ял", "ил", "ел", "ли", "ла", "ло", "ть", "ся", "ize", "ise", "ate", "ify", "fy", "en", "ing", "ed", "es"])) return "verb";
    if (/[аяоеиыуюь]$/.test(w) && w.length >= 5 && (ADVERBS.indexOf(w) >= 0 || /о$/.test(w))) return "adverb";
    if (ADVERBS.indexOf(w) >= 0) return "adverb";
    if (/[аяоеиыуюь]$/.test(w) || /[бвгджзйклмнпрстфхцчшщ]$/.test(w)) return "noun";
    return "other";
  }
  function lemmaOf(w, pos) {
    var s = String(w || "").toLowerCase();
    if (pos === "noun") return s.replace(/(ами|ями|ов|ев|ах|ях|ой|ей|ам|ям|ом|ем|ы|и|а|я|у|ю|е|ь)$/u, "") || s;
    if (pos === "adjective") return s.replace(/(ыми|ими|ого|его|ому|ему|ых|их|ый|ий|ой|ая|яя|ое|ее|ые|ие|ым|им|ую|юю)$/u, "") || s;
    if (pos === "verb") return s.replace(/(ться|тся|ать|ять|еть|ить|ыть|уть|ал|ял|ил|ел|ли|ла|ло|ть|ся|ing|ed|es)$/u, "") || s;
    return s;
  }
  function specOf(count, maxCount, len) {
    if (len < 3) return 0;
    return Math.min(1, (1 + Math.log2(len / 3)) * (count / Math.max(1, maxCount)));
  }

  function run(text, opts) {
    opts = opts || {};
    var raw = String(text == null ? "" : text);
    if (raw.length > 262144) return { ok: false, code: "M-01", message: "Text exceeds 256 KB; split the document." };
    var lang = detectLang(raw);
    var sents = sentences(raw);
    var map = Object.create(null), order = [];
    sents.forEach(function (sent) {
      tokens(sent.text).forEach(function (t) {
        if (STOP_SET[t.lower]) return;
        var pos = posOf(t.lower);
        if (pos === "other" && t.lower.length < 3) return;
        var lemma = lemmaOf(t.lower, pos);
        if (lemma.length < (opts.minLength || 3) && !/^[a-z]$/i.test(lemma)) return;
        var key = lemma + "|" + pos;
        if (!map[key]) { map[key] = { lemma: lemma, pos: pos, count: 0, spans: [] }; order.push(key); }
        map[key].count++;
        map[key].spans.push({ start: sent.start + t.start, end: sent.start + t.end });
      });
    });
    var list = order.map(function (k) { return map[k]; });
    var maxCount = list.reduce(function (m, x) { return Math.max(m, x.count); }, 1);
    list.forEach(function (x) { x.spec = Math.round(specOf(x.count, maxCount, x.lemma.length) * 1000) / 1000; x.spans = x.spans.slice(0, 64); });
    list.sort(function (a, b) { return b.spec - a.spec || b.count - a.count || a.lemma.localeCompare(b.lemma); });
    var max = opts.maxTerms || 500;
    var terms = list.filter(function (x) { return x.count >= (opts.minCount || 1) && x.spec > 0; }).slice(0, max);
    return {
      ok: true, schema: "u3ve.terms/1.0", lang: lang,
      terms: terms, sentences: sents.map(function (s) { return { start: s.start, end: s.end }; }),
      counts: { terms: terms.length, sentences: sents.length, dropped: Math.max(0, list.length - terms.length) },
      unresolved: list.filter(function (x) { return x.pos === "other"; }).map(function (x) { return x.lemma; }).slice(0, 50),
      journal: { dropped: Math.max(0, list.length - terms.length), minLength: opts.minLength || 3, maxTerms: max }
    };
  }

  U.C1 = { run: run, posOf: posOf, lemmaOf: lemmaOf, detectLang: detectLang, sentences: sentences, tokens: tokens };
})(typeof window !== "undefined" ? window : globalThis);

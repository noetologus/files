/* Deterministic text features for ontology alignment.
   No stemming library, no network: a small Russian/English suffix stripper and a
   transparent concept lexicon. A score produced here is evidence for a human
   decision, never a probability and never a truth claim. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var STOP = {};
  ("и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне " +
   "было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до " +
   "вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя " +
   "их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого " +
   "какой совсем ним здесь этом один почти мой тем чтобы нее сейчас были куда зачем всех никогда можно " +
   "при наконец два об другой хоть после над больше тот через эти нас про всего них какая много разве " +
   "три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда " +
   "конечно всю между нам нас нужен нужна нужно нужны пожалуйста очень вполне тоже также это этих этом " +
   "эта эти такая такие так чтобы если когда где чего чему чем кем кому кто что-то что-нибудь " +
   "the a an and or of to in for on with by from is are was were be been being this " +
   "that these those it its as at not no if then than so such can could should would may might will " +
   "just about into over under between within without using use used need needs problem problems task " +
   "tasks node nodes atlas").split(/\s+/).forEach(function (w) { STOP[w] = 1; });

  /* Concept lexicon: a token is a *witness*, not a synonym replacement.  A
     concept adds one normalised feature so that "телеметрия" and "измерения"
     can meet without pretending the atlas said either word. */
  var CONCEPTS = [
    ["observability", ["наблюдаемост", "observability", "оценк состояния", "state estim", "state-estim"]],
    ["measurement", ["телеметр", "измерен", "measurement", "сенсор", "sensor", "pmu", "ami"]],
    ["forecast", ["прогноз", "forecast", "предсказ", "prediction"]],
    ["congestion", ["конгест", "перегрузк", "congestion", "netcongestie", "пропускн", "узк"]],
    ["flexibility", ["гибкост", "flexibility", "flex", "управляем"]],
    ["renewable", ["виэ", "возобновля", "renewable", "pv", "солнеч", "ветр", "wind", "solar"]],
    ["dataquality", ["качеств данн", "пропуск", "data quality", "неполн данн", "выброс"]],
    ["uncertainty", ["неопредел", "uncertainty", "стохаст", "вероятност"]],
    ["storage", ["накопит", "хранен", "storage", "батаре", "battery", "soc"]],
    ["market", ["рынок", "market", "цен", "price", "тариф", "tariff"]],
    ["regulation", ["регулир", "regulation", "закон", "норм", "стандарт", "standard", "code"]],
    ["resilience", ["устойчив", "resilience", "надёжн", "reliability", "авар", "отказ"]],
    ["digitaltwin", ["цифров", "digital twin", "модель", "model", "симуляц", "simulation"]]
  ];

  var SUFFIXES = ("иями ями ами ией еей ого его ому ему ыми ими ых их ая яя ое ее ые ие ой ей ую юю " +
    "ом ем ам ям ах ях ов ев ий ый ья ье ьи у ю а я ы и е о ь").split(/\s+/)
    .sort(function (a, b) { return b.length - a.length; });

  function normalize(value) {
    return String(value == null ? "" : value)
      .normalize("NFKC").toLowerCase().replace(/ё/g, "е")
      .replace(/[^0-9a-zа-я]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function stem(word) {
    if (!word || word.length < 4 || /^[0-9]+$/.test(word)) return word;
    for (var i = 0; i < SUFFIXES.length; i++) {
      var s = SUFFIXES[i];
      if (word.length - s.length >= 4 && word.slice(-s.length) === s) return word.slice(0, -s.length);
    }
    if (/^[a-z]+$/.test(word)) {
      if (word.length > 5 && /(ing|ed|es|s)$/.test(word)) return word.replace(/(ing|ed|es|s)$/, "");
    }
    return word;
  }
  function conceptOf(word) {
    for (var i = 0; i < CONCEPTS.length; i++) {
      var terms = CONCEPTS[i][1];
      for (var j = 0; j < terms.length; j++) {
        var t = normalize(terms[j]).split(" ").map(stem).join(" ");
        if (word === t || (t.length >= 5 && word.indexOf(t) === 0)) return CONCEPTS[i][0];
      }
    }
    return null;
  }
  function tokens(value, opts) {
    opts = opts || {};
    var norm = normalize(value), out = [], seen = Object.create(null);
    norm.split(" ").forEach(function (raw) {
      if (!raw || STOP[raw]) return;
      var w = stem(raw);
      if (w.length < 3) return;
      if (!seen[w]) { seen[w] = 1; out.push(w); }
    });
    if (!opts.noConcepts) {
      /* Phrase-level witnesses, e.g. "оценка состояния" -> @observability.
         Terms are stemmed the same way as the text, and a short term must meet
         a whole word: otherwise "узк" fires inside "нагрузк". */
      var words = norm.split(" "), stemmed = words.map(stem);
      CONCEPTS.forEach(function (c) {
        for (var j = 0; j < c[1].length; j++) {
          var t = normalize(c[1][j]);
          if (!t) continue;
          var hit = false;
          if (t.indexOf(" ") >= 0) {
            var ts = t.split(" ").map(stem).join(" ");
            hit = (" " + stemmed.join(" ") + " ").indexOf(" " + ts + " ") >= 0;
          } else {
            var st = stem(t);
            for (var w = 0; w < words.length; w++) {
              if (words[w] === t || (st.length >= 5 && stemmed[w] === st)) { hit = true; break; }
            }
          }
          if (hit && !seen["@" + c[0]]) { seen["@" + c[0]] = 1; out.push("@" + c[0]); return; }
        }
      });
    }
    return out;
  }
  function set(value, opts) {
    var s = Object.create(null);
    tokens(value, opts).forEach(function (t) { s[t] = 1; });
    return s;
  }
  function size(s) { return Object.keys(s).length; }
  function intersect(a, b) {
    var n = 0;
    Object.keys(a).forEach(function (k) { if (b[k]) n++; });
    return n;
  }
  function union(a, b) {
    var out = Object.create(null);
    Object.keys(a).forEach(function (k) { out[k] = 1; });
    Object.keys(b).forEach(function (k) { out[k] = 1; });
    return out;
  }
  function jaccard(a, b) {
    if (!size(a) && !size(b)) return 0;
    var u = size(union(a, b));
    return u ? intersect(a, b) / u : 0;
  }
  function overlap(a, b) {
    if (!size(a) || !size(b)) return 0;
    return intersect(a, b) / Math.min(size(a), size(b));
  }
  function idf(docs) {
    var df = Object.create(null), n = docs.length || 1;
    docs.forEach(function (doc) {
      var s = set(doc);
      Object.keys(s).forEach(function (k) { df[k] = (df[k] || 0) + 1; });
    });
    var out = Object.create(null);
    Object.keys(df).forEach(function (k) { out[k] = Math.log(1 + n / df[k]); });
    return out;
  }
  function weightedOverlap(q, doc, weights) {
    var qs = set(q), ds = set(doc), num = 0, den = 0;
    Object.keys(qs).forEach(function (k) {
      var w = (weights && weights[k]) || 1;
      den += w;
      if (ds[k]) num += w;
    });
    return den ? num / den : 0;
  }
  function trigrams(value) {
    var s = " " + normalize(value) + " ", out = Object.create(null);
    for (var i = 0; i < s.length - 2; i++) out[s.slice(i, i + 3)] = 1;
    return out;
  }
  function fuzzy(a, b) { return jaccard(trigrams(a), trigrams(b)); }
  function round(x, n) { var p = Math.pow(10, n || 3); return Math.round(x * p) / p; }

  PS.Text = {
    normalize: normalize, stem: stem, tokens: tokens, set: set, jaccard: jaccard,
    overlap: overlap, idf: idf, weightedOverlap: weightedOverlap, fuzzy: fuzzy, round: round,
    concepts: CONCEPTS.map(function (c) { return c[0]; })
  };
})(typeof window !== "undefined" ? window : globalThis);

/* C4 — quantities, units, roles, scales and ranges.
   Unit conflicts are resolved by the unit, not by the locale of the number. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCALE = { "тыс": 1e3, "тысяч": 1e3, "млн": 1e6, "миллион": 1e6, "млрд": 1e9, "million": 1e6, "billion": 1e9, "thousand": 1e3 };
  var UNIT = {
    "км/ч": "km/h", "km/h": "km/h", "км": "km", "km": "km", "м": "m", "m": "m",
    "ч": "h", "час": "h", "часов": "h", "часа": "h", "h": "h", "hour": "h", "hours": "h",
    "мин": "min", "min": "min", "с": "s", "s": "s", "сек": "s",
    "руб": "RUB", "₽": "RUB", "rub": "RUB", "eur": "EUR", "€": "EUR", "usd": "USD", "$": "USD",
    "мвт": "MW", "mw": "MW", "квт": "kW", "kw": "kW", "гвт": "GW", "gw": "GW",
    "мвт·ч": "MWh", "мвтч": "MWh", "mwh": "MWh", "квт·ч": "kWh", "kwh": "kWh",
    "кг": "kg", "kg": "kg", "т": "t", "ton": "t", "тонн": "t",
    "руб/шт": "RUB/unit", "rub/unit": "RUB/unit", "руб/ед": "RUB/unit",
    "шт/год": "unit/year", "ед/год": "unit/year", "units/year": "unit/year",
    "%": "%", "процент": "%", "percent": "%", "°c": "°C", "c": "°C",
    "чел": "person", "person": "person", "people": "person", "сотрудник": "person",
    "год": "year", "лет": "year", "year": "year", "years": "year", "мес": "month", "month": "month"
  };
  function unitOf(raw) {
    var s = String(raw || "").toLowerCase().replace(/\s+/g, "");
    if (!s) return "";
    if (UNIT[s]) return UNIT[s];
    if (UNIT[s.replace(/\.$/, "")]) return UNIT[s.replace(/\.$/, "")];
    return String(raw || "").trim();
  }
  var PHYSICAL_UNITS = { distance: "km", path: "km", speed: "km/h", time: "h", power: "MW", energy: "MWh", temperature: "K", voltage: "V", mass: "kg",
    revenue: "CUR/year", cost: "CUR/year", margin: "CUR/year", unit_cost: "CUR/unit", price: "CUR/unit",
    volume: "unit/year", capacity: "unit/year", demand: "unit/year", headcount: "person" };
  function parseNumber(raw, lang) {
    var s = String(raw == null ? "" : raw).replace(/[\s\u00A0]/g, "");
    var sign = s.charAt(0) === "-" ? -1 : 1;
    s = s.replace(/^[-+]/, "");
    var value = null, alternatives = [], ambiguous = false;
    var lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
    function n(x) { var v = Number(x); return isFinite(v) ? sign * v : null; }
    if (lastDot >= 0 && lastComma >= 0) {
      var dec = Math.max(lastDot, lastComma), thou = Math.min(lastDot, lastComma);
      var a = s.slice(0, dec).replace(new RegExp("\\" + s.charAt(thou), "g"), "") + "." + s.slice(dec + 1);
      value = n(a);
      alternatives = [n(s.replace(/[.,]/g, ""))];
    } else if (lastComma >= 0) {
      var tailC = s.length - lastComma - 1;
      if (tailC === 3 && /^\d{1,3}$/.test(s.slice(0, lastComma))) {
        ambiguous = true;
        if (lang === "ru") { value = n(s.replace(",", ".")); alternatives = [n(s.replace(",", ""))]; }
        else { value = n(s.replace(",", "")); alternatives = [n(s.replace(",", "."))]; }
      } else value = n(s.replace(",", "."));
    } else if (lastDot >= 0) {
      var tailD = s.length - lastDot - 1;
      if (tailD === 3 && lang === "ru" && /^\d{1,3}$/.test(s.slice(0, lastDot))) {
        value = n(s.replace(".", ""));
        alternatives = [n(s)];
      } else value = n(s);
    } else value = n(s);
    return { value: value, alternatives: alternatives.filter(function (x) { return x != null && x !== value; }), ambiguous: ambiguous };
  }
  function locate(text, index) { return { start: index, end: index + 1 }; }
  function push(list, q) {
    if (!q) return;
    if (q.value == null && q.min == null && !q.symbol && q.kind !== "declared") return;
    var key = q.name + "|" + q.unit + "|" + (q.value == null ? "" : q.value);
    if (list.some(function (x) { return x._key === key; })) return;
    q._key = key; list.push(q);
  }
  function ordinalOf(src, index) {
    var before = src.slice(Math.max(0, index - 160), index).toLowerCase();
    var re = /(перв\p{L}*|втор\p{L}*|трет\p{L}*|четверт\p{L}*|first|second|third|fourth|1st|2nd|3rd|4th)(?![\p{L}])/giu, m, last = null;
    while ((m = re.exec(before))) last = m[1].toLowerCase();
    if (!last) return 0;
    if (/^(перв|first|1st)/.test(last)) return 1;
    if (/^(втор|second|2nd)/.test(last)) return 2;
    if (/^(трет|third|3rd)/.test(last)) return 3;
    return 4;
  }
  function explicitSymbol(src, index) {
    var before = src.slice(Math.max(0, index - 40), index);
    var m = /([A-Za-z_][A-Za-z0-9_]*)\s*(?:=|равен|равна|равно|equals?|is)\s*$/i.exec(before);
    if (!m) return "";
    var s = m[1];
    if (/^(the|and|for|with|from|this|that|at|as|in|on|of|to|is|are|равен|равна|равно|около|примерно)$/i.test(s)) return "";
    /* An explicit symbol is a short identifier, not an English noun before
       "is": "points is 200" is a measurement, not a variable named points. */
    if (!/^[A-Za-z][A-Za-z0-9]?$/.test(s) && !/^[A-Za-z]_?\d+$/.test(s)) return "";
    return s;
  }
  function nounBefore(src, index, terms, sentences) {
    var sent = null;
    (sentences || []).forEach(function (s) { if (s.start <= index && index <= s.end) sent = s; });
    var candidates = [];
    (terms || []).forEach(function (t) {
      if (!t || t.pos !== "noun" || !t.spans) return;
      t.spans.forEach(function (sp) {
        if (sent && (sp.start < sent.start || sp.end > sent.end)) return;
        if (sp.end <= index && index - sp.end <= 90) candidates.push({ term: t, span: sp });
      });
    });
    /* The head of "себестоимость единицы" is the role-bearing noun, not the
       nearest genitive dependent.  Prefer a role-bearing head, then proximity. */
    var roleHeads = candidates.filter(function (c) { return roleOf(c.term.lemma) !== "variable"; });
    roleHeads.sort(function (a, b) { return b.span.end - a.span.end; });
    if (roleHeads.length) return roleHeads[0].term;
    candidates.sort(function (a, b) { return b.span.end - a.span.end; });
    return candidates.length ? candidates[0].term : null;
  }
  function roleOf(name) { return U.Archetypes ? U.Archetypes.roleOf(name) : "variable"; }
  function nameFor(role, noun, symbol, ordinal) {
    if (symbol) return symbol;
    if (role === "distance") return "distance";
    if (role === "speed") return ordinal ? "v" + ordinal : "speed";
    if (role === "time") return "t";
    if (role === "path") return ordinal ? "path_" + ordinal : "path";
    if (role && role !== "variable") return role;
    if (noun && noun.lemma) return noun.lemma;
    return "q";
  }

  function run(text, termsBank) {
    var src = String(text || ""), terms = (termsBank && termsBank.terms) || [], sentences = (termsBank && termsBank.sentences) || [];
    var lang = (termsBank && termsBank.lang) || (U.C1 && U.C1.detectLang ? U.C1.detectLang(src) : "en");
    var list = [], sawUnit = false;
    var journal = { numbers: 0, ranges: 0, scales: 0, approx: 0, roleOnly: 0, ambiguous: 0 };
    function add(name, value, unit, start, extra) {
      var u = unitOf(unit), dim = U.Dim ? U.Dim.parse(u || "1") : null;
      var hasUnit = !!(unit && String(unit).trim());
      if (hasUnit) sawUnit = true;
      var declared = !!(extra && extra.dimensionless_declared) || u === "%";
      var q = {
        id: "q" + (list.length + 1), name: name, value: value == null ? null : value,
        unit: u || "1", dim: dim ? dim.format() : "",
        role: (extra && extra.role) || roleOf(name),
        unit_known: hasUnit && !!dim,
        dimensionless_declared: declared,
        locator: { span: [start, start + String(name).length], sourceId: "text" }
      };
      if (extra) Object.keys(extra).forEach(function (k) { if (k !== "role" && k !== "dimensionless_declared") q[k] = extra[k]; });
      push(list, q); return q;
    }
    var m;
    var numRe = /([-+]?\d{1,3}(?:[ \u00A0]\d{3})+(?:[.,]\d+)?|[-+]?\d+(?:[.,]\d+)?)\s*(тыс|тысяч|млн|миллион|млрд|million|billion|thousand)?\s*([%°]?[\p{L}²³·]+(?:\/[\p{L}²³·]+)?|%)?/giu;
    while ((m = numRe.exec(src))) {
      var parsed = parseNumber(m[1], lang);
      var value = parsed.value;
      if (value == null) continue;
      var scaleWord = (m[2] || "").toLowerCase(), unit = m[3] || "";
      var scale = SCALE[scaleWord] || 1;
      if (scale !== 1) { value *= scale; journal.scales++; }
      if (!unit) continue;
      var u = unitOf(unit);
      if (!u || /^(и|в|на|с|по|до|из|от|к|о|the|and|of|to|in|on|at|for|with|as|is|are)$/i.test(u)) continue;
      var noun = nounBefore(src, m.index, terms, sentences);
      var symbol = explicitSymbol(src, m.index);
      var role = symbol ? (roleOf(noun && noun.lemma) !== "variable" ? roleOf(noun && noun.lemma) : (u === "km" ? "path" : u === "h" ? "time" : "variable")) : roleOf(noun && noun.lemma);
      var ordinal = ordinalOf(src, m.index);
      var name = nameFor(role, noun, symbol, ordinal);
      var before = src.slice(Math.max(0, m.index - 45), m.index);
      var approx = /(около|примерно|approximately|about|around)\s*$/iu.test(before);
      var qualifiers = [];
      if (/(не\s+более|at\s+most|no\s+more\s+than)\s*$/iu.test(before)) qualifiers.push({ kind: "max", text: "at most" });
      if (/(не\s+менее|at\s+least|no\s+less\s+than)\s*$/iu.test(before)) qualifiers.push({ kind: "min", text: "at least" });
      if (approx) qualifiers.push({ kind: "approx", text: "approx" });
      var q = add(name, value, u, m.index, {
        symbol: symbol || null, ordinal: ordinal, role: role, aliases: noun ? [noun.lemma] : [],
        approx: approx, tolerance: approx ? 0.1 : null, alternatives: parsed.alternatives,
        ambiguous: parsed.ambiguous, qualifiers: qualifiers, number_raw: m[1]
      });
      if (q) { journal.numbers++; if (approx) journal.approx++; if (parsed.ambiguous) journal.ambiguous++; }
    }
    /* An explicit symbol may carry a unit without a number: "x км", "t часов". */
    var symRe = /(^|[^\p{L}\d_])([A-Za-z_][A-Za-z0-9_]*)\s+([%°]?[\p{L}²³·]+(?:\/[\p{L}²³·]+)?)/giu, sm;
    while ((sm = symRe.exec(src))) {
      var sym = sm[2], su = unitOf(sm[3]);
      if (!su || /^(the|and|for|with|from|this|that|at|as|in|on|of|to|is|are|gas|grid|power|demand|cost|price)$/i.test(sym)) continue;
      if (!/^(km|m|km\/h|h|min|s|MW|kW|GW|MWh|kWh|kg|t|RUB|EUR|USD|%|°C|person|year|month|unit\/year)$/.test(su)) continue;
      if (list.some(function (q) { return q.symbol === sym; })) continue;
      var sn = nounBefore(src, sm.index + sm[1].length, terms, sentences);
      var srole = roleOf(sn && sn.lemma);
      if (srole === "variable") srole = su === "km" ? "path" : su === "h" ? "time" : "variable";
      add(sym, null, su, sm.index + sm[1].length, { symbol: sym, role: srole, ordinal: ordinalOf(src, sm.index), kind: "symbol", aliases: sn ? [sn.lemma] : [] });
    }
    var range = /(?:от|from)\s*([-+]?\d+(?:[.,]\d+)?)\s*(?:до|to)\s*([-+]?\d+(?:[.,]\d+)?)\s*([%°]?[\p{L}²³·]+(?:\/[\p{L}²³·]+)?)?/iu.exec(src);
    if (range) {
      var rn = nounBefore(src, range.index, terms, sentences);
      var roleR = roleOf(rn && rn.lemma);
      var rq = add(nameFor(roleR, rn, "", 0), null, range[3] || "", range.index, {
        min: parseNumber(range[1], lang).value, max: parseNumber(range[2], lang).value, role: roleR, kind: "range"
      });
      if (rq) journal.ranges++;
    }
    /* A role in the text without a number is a declared quantity, not a
       fabricated unit: economics stays dimensionless until an equation
       derives its dimension. */
    terms.forEach(function (t) {
      if (!t || t.pos !== "noun") return;
      var role = roleOf(t.lemma);
      if (role === "variable") return;
      if (list.some(function (q) { return q.name === role || q.role === role; })) return;
      var unit = PHYSICAL_UNITS[role] || "";
      var q = add(role, null, unit, t.spans && t.spans[0] ? t.spans[0].start : 0, {
        role: role, kind: "declared", symbol: null, aliases: [t.lemma], unit_known: !!unit,
        dimensionless_declared: false
      });
      if (q) journal.roleOnly++;
    });
    /* Role units are inherited only when the document actually declares units;
       otherwise an abstract economic term stays unitless instead of receiving
       a guessed physical dimension. */
    if (sawUnit) {
      list.forEach(function (q) {
        if (q.unit_known || q.dimensionless_declared) return;
        var expected = PHYSICAL_UNITS[q.role];
        if (!expected) return;
        q.unit = expected; q.unit_known = true;
        var d = U.Dim ? U.Dim.parse(expected) : null;
        q.dim = d ? d.format() : "";
      });
    }
    var names = Object.create(null), unique = [];
    list.forEach(function (q) {
      if (names[q.name]) return;
      names[q.name] = 1; unique.push(q);
    });
    unique.forEach(function (q) { delete q._key; });
    return {
      ok: true, schema: "u3ve.quantities/1.0", quantities: unique,
      counts: { quantities: unique.length, withUnit: unique.filter(function (q) { return q.unit !== "1"; }).length },
      journal: journal
    };
  }

  U.C4 = { run: run, unitOf: unitOf, parseNumber: parseNumber };
})(typeof window !== "undefined" ? window : globalThis);

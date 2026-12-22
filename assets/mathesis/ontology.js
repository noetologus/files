/* U3VE Mathesis · Phase 1 ontology layer.
   Turns the lexicon into a typed upper/domain ontology with explicit evidence,
   competency questions and a measurable coverage score. It does not pretend
   that a lexical cue is a proof: every class carries confidence and sources. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var UPPER = {
    Entity: { id: "Entity", label: "Entity", parent: null, layer: "upper" },
    Agent: { id: "Agent", label: "Agent", parent: "Entity", layer: "upper" },
    Asset: { id: "Asset", label: "Asset", parent: "Entity", layer: "upper" },
    Flow: { id: "Flow", label: "Flow", parent: "Entity", layer: "upper" },
    Stock: { id: "Stock", label: "Stock", parent: "Entity", layer: "upper" },
    Quantity: { id: "Quantity", label: "Quantity", parent: "Entity", layer: "upper" },
    Goal: { id: "Goal", label: "Goal", parent: "Entity", layer: "upper" },
    Constraint: { id: "Constraint", label: "Constraint", parent: "Entity", layer: "upper" },
    Event: { id: "Event", label: "Event", parent: "Entity", layer: "upper" },
    Process: { id: "Process", label: "Process", parent: "Entity", layer: "upper" },
    Role: { id: "Role", label: "Role", parent: "Entity", layer: "upper" },
    Document: { id: "Document", label: "Document", parent: "Entity", layer: "upper" },
    Place: { id: "Place", label: "Place", parent: "Entity", layer: "upper" }
  };

  var CUES = [
    { type: "Agent", parent: "Entity", re: /(company|firm|operator|owner|user|customer|supplier|vendor|team|actor|agent|organi[sz]ation|компан|фирм|оператор|владел|клиент|поставщик|команд|агент|организац)/i },
    { type: "Asset", parent: "Entity", re: /(asset|plant|grid|network|machine|device|unit|facility|infrastructure|node|station|turbine|boiler|battery|объект|узел|станц|оборуд|установ|сет|машин|турбин|котел|батаре)/i },
    { type: "Flow", parent: "Entity", re: /(flow|energy|electricity|power|water|gas|steam|heat|money|revenue|cost|emission|waste|fuel|поток|энерг|электро|мощност|вод|газ|пар|тепл|деньг|доход|затрат|выброс|отход|топлив)/i },
    { type: "Stock", parent: "Entity", re: /(stock|inventory|storage|reserve|capacity|buffer|accumul|запас|склад|хранил|емкост|резерв|накоп)/i },
    { type: "Quantity", parent: "Entity", re: /(price|rate|demand|load|temperature|pressure|volume|mass|efficiency|share|level|value|цена|ставк|спрос|нагруз|температур|давлен|объем|масс|эффектив|доля|уровень|значен)/i },
    { type: "Goal", parent: "Entity", re: /(goal|objective|target|kpi|mission|aim|benefit|value proposition|цель|задач|показател|миссия|выгод|ценност)/i },
    { type: "Constraint", parent: "Entity", re: /(limit|constraint|budget|deadline|cap|quota|regulation|policy|огранич|бюджет|срок|квот|регулир|политик|лимит)/i },
    { type: "Event", parent: "Entity", re: /(event|failure|accident|maintenance|transaction|order|delivery|outage|событ|авар|отказ|ремонт|сделк|заказ|поставк|перерыв)/i },
    { type: "Process", parent: "Entity", re: /(process|procedure|workflow|operation|conversion|production|service|процесс|процедур|операц|преобраз|производ|сервис|работ)/i },
    { type: "Role", parent: "Entity", re: /(role|function|responsibility|actor|роль|функц|ответствен|исполнител)/i },
    { type: "Document", parent: "Entity", re: /(document|report|contract|specification|record|data sheet|документ|отчет|договор|спецификац|запис|паспорт)/i },
    { type: "Place", parent: "Entity", re: /(location|site|region|country|city|area|zone|площадк|регион|город|зон|местополож)/i }
  ];

  /* Exact physical-quantity dictionary. The old cue table was a substring
     regex: "поставка" matched "ставк" and became a price, "масштаб" matched
     "масс" and became kilograms. A unit is assigned only when the head noun is
     a known physical quantity; economics, logistics and abstract nouns stay
     dimensionless unless @param/@data declares a unit explicitly. */
  var UNIT_DICTIONARY = {
    power: "MW", "мощност": "MW",
    energy: "MWh", "энерг": "MWh", electricity: "MWh", "электроэнерг": "MWh",
    temperature: "K", "температур": "K",
    pressure: "Pa", "давлен": "Pa",
    voltage: "V", "напряжен": "V",
    current: "A", "ток": "A",
    frequency: "Hz", "частот": "Hz",
    mass: "kg", "масс": "kg", weight: "kg", "вес": "kg",
    distance: "km", "расстоян": "km", length: "km", "длин": "km",
    time: "h", "врем": "h", duration: "h", "длительност": "h",
    volume: "m^3", "объем": "m^3", "объём": "m^3", "объ": "m^3",
    area: "m^2", "площад": "m^2",
    speed: "m/s", "скорост": "m/s", velocity: "m/s",
    force: "N", "сил": "N",
    density: "kg/m^3", "плотност": "kg/m^3",
    emission: "t", "выброс": "t",
    efficiency: "1", "эффективност": "1"
  };
  /* Economic, financial and logistics vocabulary is deliberately unitless:
     a price is not EUR/MWh until the author writes EUR/MWh. */
  var NON_PHYSICAL = /(price|cost|revenue|profit|margin|budget|tariff|salary|wage|tax|invest|expense|demand|supply|цена|стоимост|затрат|доход|прибыл|бюджет|тариф|ставк|выручк|расход|инвестиц|налог|зарплат|экономик|финанс|денеж|логист|поставк|склад|запас|спрос|предложен)/i;

  function clean(s) { return String(s == null ? "" : s).trim(); }
  function unitStem(word) {
    var w = clean(word).toLowerCase();
    if (/(ies)$/.test(w) && w.length > 4) return w.slice(0, -3) + "y";
    if (/(ses|xes|zes|ches|shes)$/.test(w)) return w.slice(0, -2);
    if (/s$/.test(w) && w.length > 3 && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
    return w.replace(/(ами|ями|ов|ев|ей|ах|ях|ам|ям|ом|ем|ой|ый|ий|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ых|их|ыми|ими|ую|юю|а|я|у|ю|ы|и|ь)$/u, "") || w;
  }
  function unitHead(label) {
    var raw = clean(label).toLowerCase();
    var words = raw.split(/\s+/).filter(Boolean);
    if (!words.length) return "";
    var head = words[words.length - 1];
    if (/[\u0400-\u04FF]/.test(raw) && U.MathesisLexicon && U.MathesisLexicon.headOfPhrase) {
      var h = U.MathesisLexicon.headOfPhrase(raw);
      if (h) head = h;
    }
    return unitStem(head);
  }
  /* An explicit `12 МВт` next to a noun is stronger evidence than the
     dictionary: the author wrote the unit, so keep it verbatim. This is what
     lets L5 pass offline on ordinary engineering prose. */
  var UNIT_TOKEN = /(?:^|[\s(=])(-?\d+(?:[.,]\d+)?)\s*(МВт·ч|МВт|кВт·ч|кВт|ГВт·ч|ГВт|GWh|MWh|MW|kW|GW|EUR\/MWh|€\/MWh|EUR|USD|%|°C|Pa|kPa|MPa|bar|V|kV|A|Hz|kg|t|km|m\/s|m2|m3|h|min|s)(?=$|[\s),.;])/i;
  function unitFromText(labels, text) {
    var hay = clean(text);
    if (!hay) return "";
    var low = hay.toLowerCase();
    for (var i = 0; i < labels.length; i++) {
      var lab = clean(labels[i]).toLowerCase();
      if (!lab) continue;
      var at = low.indexOf(lab);
      while (at >= 0) {
        var win = hay.slice(Math.max(0, at - 80), at + lab.length + 80);
        var m = UNIT_TOKEN.exec(win);
        if (m) return m[2];
        at = low.indexOf(lab, at + 1);
      }
    }
    return "";
  }
  function unitFor(label, attrs, text) {
    var name = clean(label);
    var explicit = unitFromText([name, unitStem(name)], text);
    if (explicit) return explicit;
    var attrText = Object.keys(attrs || {}).join(" ");
    if (NON_PHYSICAL.test(name) || NON_PHYSICAL.test(attrText)) return "";
    var head = unitHead(name);
    return head && UNIT_DICTIONARY[head] ? UNIT_DICTIONARY[head] : "";
  }
  function typeFor(label, attrs) {
    var text = clean(label) + " " + Object.keys(attrs || {}).join(" ");
    for (var i = 0; i < CUES.length; i++) if (CUES[i].re.test(text)) return CUES[i];
    return { type: "Entity", parent: null };
  }
  function idOf(label) { return String(label || "entity").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "entity"; }

  function build(lexicon, opts) {
    opts = opts || {};
    var classes = Object.create(null);
    var byLabel = Object.create(null);
    var relations = [];
    var diagnostics = [];
    var terms = (lexicon && lexicon.terms) || {};

    Object.keys(terms).sort().forEach(function (key) {
      var t = terms[key];
      var c = typeFor(t.label, t.attributes);
      var id = idOf(t.label);
      if (classes[id] && classes[id].label !== t.label) {
        var n = 2;
        while (classes[id + "-" + n]) n++;
        id = id + "-" + n;
      }
      var attrs = Object.keys(t.attributes || {}).filter(function (k) { return k.indexOf("__rel_") !== 0; }).sort();
      classes[id] = {
        id: id, label: t.label, surface: t.surface, type: c.type, parent: c.parent || "Entity",
        layer: "domain", unit: unitFor(t.label, t.attributes, lexicon.text), aliases: [],
        attributes: attrs, evidence: (t.sentences || []).slice(), count: t.count || 1,
        confidence: c.type === "Entity" ? 0.46 : 0.7,
        provenance: { source: "lexicon", term: key }
      };
      byLabel[t.label] = id;
      if (!c.type || c.type === "Entity") diagnostics.push({ severity: "info", code: "ontology.untyped", message: "Entity '" + t.label + "' has no domain cue; kept as Entity.", fix: "add a type hint or a sentence that names its role" });
    });

    (lexicon && lexicon.relations || []).forEach(function (r) {
      var from = r.subject && classes[r.subject] ? r.subject : null;
      var to = r.object && classes[r.object] ? r.object : null;
      if (!from || !to) return;
      relations.push({
        id: r.id, from: from, to: to, verb: r.verb, mechanism: r.mechanism,
        polarity: r.polarity, qualities: r.qualities || [], circumstances: r.circumstances || [],
        evidence: r.evidence, sentence: r.sentence, confidence: r.confidence || 0.6,
        provenance: { source: "lexicon", relation: r.id }
      });
    });

    /* Synonym/merge pass: identical normalized labels become one class; the
       evidence is unioned, never discarded. */
    var labels = Object.keys(byLabel);
    labels.forEach(function (label) {
      var id = byLabel[label];
      var canonical = idOf(label);
      if (canonical !== id && classes[canonical] && classes[canonical].label === label) {
        classes[canonical].aliases = classes[canonical].aliases.concat([id]);
        classes[canonical].evidence = classes[canonical].evidence.concat(classes[id].evidence || []);
        delete classes[id];
      }
    });

    var ids = Object.keys(classes).sort();
    var typed = ids.filter(function (id) { return classes[id].type !== "Entity"; });
    var linked = Object.create(null);
    relations.forEach(function (r) { linked[r.from] = 1; linked[r.to] = 1; });
    var orphans = ids.filter(function (id) { return !linked[id]; });

    var cqs = [];
    function cq(question, kind, entities, source) {
      cqs.push({ id: "cq" + (cqs.length + 1), question: question, kind: kind, entities: entities, answered: false, source: source || "ontology" });
    }
    relations.forEach(function (r) {
      var a = classes[r.from].label, b = classes[r.to].label;
      if (r.mechanism === "positive-influence" || r.mechanism === "negative-influence" || r.mechanism === "association") cq("How does " + a + " affect " + b + "?", "influence", [r.from, r.to], r.id);
      else if (r.mechanism === "composition") cq("Which parts make up " + a + "?", "composition", [r.from, r.to], r.id);
      else if (r.mechanism === "constraint") cq("What does " + a + " constrain, and by how much?", "constraint", [r.from, r.to], r.id);
      else if (r.mechanism === "definition") cq("What is " + a + "?", "definition", [r.from, r.to], r.id);
    });
    ids.forEach(function (id) {
      var c = classes[id];
      if (c.type === "Quantity" || c.unit) cq("What is the value of " + c.label + "?", "value", [id]);
      if (c.type === "Goal") cq("Which decision maximizes " + c.label + "?", "objective", [id]);
      if (c.type === "Constraint") cq("Which feasible region does " + c.label + " define?", "feasibility", [id]);
    });

    var coverage = {
      entities: ids.length, typed: typed.length, relations: relations.length,
      typed_ratio: ids.length ? typed.length / ids.length : 0,
      linked_ratio: ids.length ? (ids.length - orphans.length) / ids.length : 0,
      evidence: ids.reduce(function (n, id) { return n + (classes[id].evidence || []).length; }, 0),
      cqs: cqs.length
    };
    var ok = ids.length >= 3 && coverage.typed_ratio >= 0.35 && relations.length >= 1;
    if (!ok) diagnostics.push({ severity: "warn", code: "ontology.thin", message: "Ontology is too thin: add more domain sentences or explicit type hints.", fix: "use the intake template in captain/TEMPLATES/intake.md" });

    return {
      schema: "u3ve.ontology/1.0", upper: UPPER, classes: classes,
      relations: relations, competencyQuestions: cqs, coverage: coverage,
      orphans: orphans, diagnostics: diagnostics, ok: ok,
      source: { lexicon: "u3ve.lexicon/1.0", terms: Object.keys(terms).length }
    };
  }

  function toText(ontology) {
    var lines = [];
    Object.keys(ontology.classes).sort().forEach(function (id) {
      var c = ontology.classes[id];
      lines.push("class " + c.label + " : " + c.type + (c.unit ? " [" + c.unit + "]" : "") + (c.aliases.length ? " alias " + c.aliases.join(", ") : ""));
    });
    (ontology.relations || []).forEach(function (r) {
      var a = ontology.classes[r.from], b = ontology.classes[r.to];
      if (a && b) lines.push(a.label + " -[" + r.verb + "]-> " + b.label);
    });
    return lines.join("\n");
  }

  U.MathesisOntology = { build: build, toText: toText, typeFor: typeFor, unitFor: unitFor, upper: UPPER, version: "u3ve.ontology/1.0" };
})(typeof window !== "undefined" ? window : globalThis);

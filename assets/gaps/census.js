/* U3VE v17 · gap census (TZ_V17 §C5, the refusal→question layer)
   assets/gaps/census.js

   The product already refuses correctly: ADR-016 §6.1 says three of the eight France problem forms
   cannot be sized because the atlas carries no cardinality for `t`, `i`, `s`, `ell`. Correct refusal
   is a dead end if nobody can act on it. This module turns the refusal ledger into an actionable,
   arithmetically closed demand list: for every index letter it computes which forms want it, how many
   corpus rows that is, and in which representation the answer must arrive — then, when an answer does
   arrive, it predicts the resulting yield, and that prediction is a testable number.

   Why this is safe rather than decorative, in three rules:

   1 · Data-driven, never invented. The input is data/gaps/fr-problem-forms.json, whose every field is
      copied from data/fixtures/fr-index-sets.README.md, and tools/gaps-check.js re-derives the README's
      own claims from it (rows sum to the corpus, covered rows equal the published 127/153, the `g`
      answer predicts exactly 4-of-8 and 69 spec rows). A letter may not enter `needs` unless the source
      verdict text names it, so an invented demand fails the gate.

   2 · Prediction, not aspiration. census() reports the rows a letter COVERS and the rows it converts on
      its own; those are different numbers on purpose, because the corpus contradicts the naive reading:
      form 4 collides on `g` (the MPC function symbol g(·,·)) and form 5 needs `g` AND `ell` jointly, so
      `g` alone unblocks neither — a demand list that ignored this would over-promise 52 rows.

   3 · The answer format is part of the demand. Measured: `t=24` with ISO time labels LOWERS what the
      compiler reads (form 0: 2/4 → 0/72, spec rows 8 → 6), while numeric 1..24 raises it to 78. So an
      answer must be ordinal, must not be silently truncated at max_index (a 179-unit fleet sliced to 64
      drops 115 members the statement never sized), and must carry source+evidence (INV-1).

   No DOM, no clock, no network, no dynamic code — deterministic in, deterministic out. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function str(x) { return x == null ? "" : String(x).trim(); }
  function isArr(x) { return Object.prototype.toString.call(x) === "[object Array]"; }
  function num(x) { x = Number(x); return isFinite(x) ? x : 0; }

  /* "61/61" -> {read:61,total:61}; anything unparseable -> null (never guessed as 0) */
  function ratio(s) {
    var m = /^(\d+)\/(\d+)$/.exec(str(s).replace(/[\s,]/g, ""));
    return m ? { read: Number(m[1]), total: Number(m[2]) } : null;
  }
  function hasKind(f, key) { return str(f[key]).toLowerCase() !== "unknown" && str(f[key]) !== ""; }

  /* Letters a form is documented as needing, verified against its source verdict text.
     `it` is a folded pair, not a letter: it demands `i` AND `t`, expanded here. */
  function needsOf(f) {
    var out = [], verdict = str(f.verdict).replace(/`/g, "");
    (f.needs || []).forEach(function (raw) {
      (raw === "it" ? ["i", "t"] : [raw]).forEach(function (L) {
        if (verdict.indexOf(L) < 0) {
          throw new Error("form " + f.i + " claims it needs `" + L + "` but its source verdict does not " +
            "name it: " + JSON.stringify(str(f.verdict)) + " — a demand must trace to the measurement");
        }
        if (out.indexOf(L) < 0) out.push(L);
      });
    });
    return out;
  }

  /* Spec rows actually READ across the corpus for one column ("spec_rows_before" / "spec_rows_after").
     Summing read counts over ALL forms, not only the classified ones — that is how the source table's
     totals (8 → 69) are built, and the gate pins it, so nobody re-defines "yield" to look better. */
  function readRows(formsData, key) {
    var read = 0, total = 0, unpinned = [];
    ((formsData && formsData.forms) || []).forEach(function (f) {
      var r = ratio(f[key]);
      if (!r) { unpinned.push(f.i); return; }
      read += r.read; total += r.total;
    });
    return { read: read, total: total, unpinned: unpinned };
  }

  /* ---- the census ---- */
  function census(formsData) {
    var forms = (formsData && formsData.forms) || [];
    var maxIndex = num(formsData && formsData.max_index);
    var byLetter = Object.create(null);

    forms.forEach(function (f) {
      needsOf(f).forEach(function (L) {
        var e = byLetter[L] || (byLetter[L] = { letter: L, forms: [], rows: 0 });
        if (e.forms.indexOf(f.i) < 0) e.forms.push(f.i);
        e.rows += num(f.rows);
      });
    });

    var demand = Object.keys(byLetter).sort().map(function (L) {
      var e = byLetter[L];
      /* supplying L ALONE converts a form only when L is its only outstanding letter and L is not the
         letter colliding with a function symbol inside that form */
      var unblocks = e.forms.filter(function (i) {
        var f = forms[i];
        return !hasKind(f, "kind_before") && needsOf(f).join(",") === L && str(f.collision) !== L;
      });
      var still = [];
      e.forms.forEach(function (i) {
        if (unblocks.indexOf(i) >= 0) return;
        needsOf(forms[i]).forEach(function (k) {
          if (k !== L && still.indexOf(k) < 0) still.push(k);
        });
      });
      return {
        letter: L,
        forms: e.forms.slice(),
        rows: e.rows,
        forms_without_kind: e.forms.filter(function (i) { return !hasKind(forms[i], "kind_before"); }).length,
        unblocks: unblocks,
        unblocks_rows: unblocks.reduce(function (n, i) { return n + num(forms[i].rows); }, 0),
        also_needs: still.sort(),
        collision: e.forms.filter(function (i) { return str(forms[i].collision) === L; }),
        representation: "ordinal 1.." + (maxIndex || "N")
      };
    });

    demand.sort(function (a, b) {
      return (b.unblocks_rows - a.unblocks_rows) || (b.rows - a.rows) || (a.letter < b.letter ? -1 : 1);
    });

    var withKind = forms.filter(function (f) { return hasKind(f, "kind_before"); });
    return {
      schema: "u3ve.gapcensus/1.0",
      corpus_rows: num(formsData && formsData.corpus_rows) || null,
      forms_total: forms.length,
      forms_with_kind_before: withKind.length,
      covered_rows_before: withKind.reduce(function (n, f) { return n + num(f.rows); }, 0),
      spec_rows_before: readRows(formsData, "spec_rows_before"),
      /* measured with the fixture's g ONLY — see scenarios[]; not a general "after" state */
      spec_rows_after_g: readRows(formsData, "spec_rows_after_g"),
      demand: demand,
      summary: demand.length
        ? demand.length + " missing index set(s): " + demand.map(function (d) {
            return d.letter + " covers " + d.rows + " row(s)" +
              (d.unblocks_rows ? ", +" + d.unblocks_rows + " alone" : ", 0 alone (joint need)");
          }).join("; ")
        : "no unsized index demand recorded",
      rules: (formsData && formsData.answer_rules) || null,
      version: VERSION
    };
  }

  /* ---- the question list ---- */
  /* One question per demand, ordered by value, phrased so a human answers it in one line and a machine
     can validate it. `value` states the measured effect, and the joint/collision cases say so openly. */
  function asks(cen) {
    return ((cen && cen.demand) || []).map(function (d) {
      return {
        id: "gap-" + d.letter,
        letter: d.letter,
        forms: d.forms.slice(),
        rows: d.rows,
        question: "Сколько элементов в множестве `" + d.letter + "` для задач " +
          d.forms.map(function (i) { return "#" + i; }).join(", ") +
          " — и из какого датасета или документа оно взято?",
        answer_format: {
          key: d.letter,
          representation: "ordinal",
          values: "числовые метки 1..N (не ISO-время)",
          max: num((cen.rules && cen.rules.bound && cen.rules.bound.max) || 64),
          require: ["source", "evidence"]
        },
        value: d.unblocks_rows
          ? "+" + d.unblocks_rows + " строк становятся решаемыми сразу (формы " +
            d.unblocks.map(function (i) { return "#" + i; }).join(", ") + ")"
          : "сразу ничего: те же формы требуют также " + d.also_needs.join(", "),
        jointly_with: d.also_needs.slice(),
        warning: d.collision.length
          ? "в формах " + d.collision.map(function (i) { return "#" + i; }).join(", ") + " буква `" +
            d.letter + "` занята функциональным символом — множество само по себе чтение не улучшит"
          : "",
        predicted_forms: d.unblocks.length
      };
    });
  }

  /* ---- answer validation (INV-1, INV-5) ---- */
  /* Never mutates the answer; rejecting is the safe direction, because a gate that only forbids
     "worse" cannot police "made up". */
  function validateAnswer(answer, opts) {
    opts = opts || {};
    var max = num(opts.max_index) || 64;
    if (!answer || typeof answer !== "object") return { ok: false, reason: "answer is not an object" };
    var key = str(answer.key);
    if (!/^[a-z][a-z0-9_]{0,7}$/.test(key)) {
      return { ok: false, reason: "key must be an index letter, got " + JSON.stringify(key) };
    }
    if (!str(answer.source)) return { ok: false, reason: "no source stated (INV-1: an unsourced set is a guess)" };
    if (!str(answer.evidence)) return { ok: false, reason: "no evidence quoted from the source (INV-1)" };
    var rep = str(answer.representation || "ordinal").toLowerCase();
    if (rep !== "ordinal") return { ok: false, reason: "representation must be ordinal, got " + rep };
    var n = isArr(answer.values) ? answer.values.length : num(answer.size);
    if (n <= 0) return { ok: false, reason: "neither size nor values give a positive cardinality" };
    if (n > max) {
      return { ok: false, reason: "cardinality " + n + " exceeds max_index " + max +
        "; refusing instead of truncating (a sliced fleet drops members the statement never sized)" };
    }
    if (isArr(answer.values)) {
      for (var i = 0; i < answer.values.length; i++) {
        if (typeof answer.values[i] === "string" && /(\d{1,2}:\d{2}|T\d{2}:)/.test(answer.values[i])) {
          return { ok: false, reason: "value " + i + " looks like a time label; measured to lower the reading" };
        }
      }
    }
    return { ok: true, size: n, key: key, reason: "" };
  }

  /* ---- what the yield becomes, given answers ---- */
  /* THE POINT OF THIS FUNCTION IS THAT IT REFUSES TO ANSWER. A demand list that predicted yield for any
     set the caller typed would be the exact failure ADR-016 was corrected for: measured on the France
     corpus, the SAME cardinality `t=24` moves spec rows 8 → 6 written as ISO labels and 8 → 78 written as
     1..24 (data/fixtures/fr-index-sets.README.md, scenarios table). So a prediction is published only for a
     set that matches a measured scenario; otherwise the result is `claim: false` with the reason, and the
     caller is asked to supply a sourced answer instead of being flattered with a number. */
  function plan(formsData, supplied, opts) {
    opts = opts || {};
    var forms = (formsData && formsData.forms) || [];
    supplied = supplied || {};
    var per = forms.map(function (f) {
      var missing = needsOf(f).filter(function (L) { return !(L in supplied); });
      var collisionHit = str(f.collision) && (str(f.collision) in supplied);
      var decidable = hasKind(f, "kind_before") ||
        (!missing.length && !collisionHit && hasKind(f, "kind_after_g"));
      return { i: f.i, rows: num(f.rows), missing: missing, collision: collisionHit,
        kind: decidable ? (hasKind(f, "kind_after_g") ? f.kind_after_g : f.kind_before) : "unknown" };
    });
    var solved = per.filter(function (p) { return p.kind !== "unknown"; });
    var covered = solved.reduce(function (n, p) { return n + p.rows; }, 0);
    var keys = Object.keys(supplied).sort();
    var scen = matchScenario(formsData, supplied);
    return {
      schema: "u3ve.gapplan/2.0",
      forms_with_kind: solved.length, forms_total: per.length,
      covered_rows: covered, corpus_rows: num(formsData && formsData.corpus_rows) || null,
      per_form: per, supplied: keys,
      /* claim = we may publish this as a yield prediction. A scenario that was MEASURED ON A FABRICATED
         AXIS does not qualify: measured on this corpus, {t:24} is recorded twice with the same cardinality
         and different label formatting, moving spec rows 6 vs 78 (scenarios[]). Only sourced=true is a claim,
         and the unsourced match is reported as what it is — a demonstration that the metric measures typing. */
      claim: !!(scen && scen.sourced),
      claim_basis: !scen ? "unmeasured combination"
        : (scen.sourced ? "measured scenario, sourced from a raw record" : "measured but UNSOURCED axis"),
      claim_reason: !scen
        ? "no measured scenario for the supplied set {" + keys.join(",") + "}; publishing a yield here would " +
          "predict from label formatting, which the corpus shows can move rows-read 6..78"
        : (scen.sourced ? "matches the recorded scenario: " + scen.effect
          : "a scenario exists for {" + keys.join(",") + "} but its axis is fabricated (labels: " +
            scen.labels + ") and " + (scen.fails_6_6 ? "it LOWERS reading — it fails ADR-016 §6.6" :
            "it only proves the metric follows the label format") + "; the honest output is a refusal"),
      degrades: !!(scen && scen.fails_6_6),
      scenario: scen || null,
      version: VERSION,
      summary: solved.length + "/" + per.length + " forms have a class; " + covered + "/" +
        (num(formsData && formsData.corpus_rows) || 0) + " corpus rows covered" +
        (scen && scen.sourced ? " (measured, sourced scenario)" : " (NOT A CLAIM: " + (scen ? "fabricated axis" : "unmeasured combination") + ")")
    };
  }

  function matchScenario(formsData, supplied) {
    var sc = (formsData && formsData.scenarios) || [];
    var want = Object.keys(supplied).sort().join(",");
    for (var i = 0; i < sc.length; i++) {
      var got = Object.keys(sc[i].sets || {}).sort().join(",");
      if (got === want) return sc[i];
    }
    return null;
  }

  /* ---- is this demand answerable with data the product is allowed to use? ---- */
  /* Three classes, kept apart because collapsing them is the defect this whole layer exists to kill:
     derived  — a raw record states it (INV-1 satisfied); the only class that may raise yield
     invented  — a number could be typed but nothing states it; it changes reading, not knowledge
     unsourceable — no artifact in either dump can state it; the honest output is a published refusal */
  function demand_for(formsData, letters, opts) {
    opts = opts || {};
    var cen = letters ? null : census(formsData);
    var demand = (cen && cen.demand) || ((formsData && formsData.demand) || []);
    var want = isArr(letters) ? letters : (letters ? [letters] : null);
    var out = demand.filter(function (d) { return !want || want.indexOf(d.letter) >= 0; }).map(function (d) {
      var sc = ((formsData && formsData.scenarios) || []).filter(function (x) {
        return x.sets && (d.letter in x.sets);
      });
      var sourced = sc.filter(function (x) { return x.sourced; });
      var degrading = sc.filter(function (x) { return x.fails_6_6; });
      var cls = sourced.length ? "derived" : (degrading.length ? "invented" : (sc.length ? "invented" : "unsourceable"));
      if (cls === "unsourceable" && opts.strict_unsourceable) {
        throw new Error("demand `" + d.letter + "` has no measured scenario at all; refusing to classify it");
      }
      return {
        letter: d.letter, forms: d.forms.slice(), rows: d.rows,
        klass: cls,
        claimable: cls === "derived",
        sourced_rows: sourced.length ? num(sourced[0].spec_rows_read.split("->")[1]) : null,
        can_degrade: degrading.length > 0,
        degrade_note: degrading.length
          ? "supplying this letter alone was measured to LOWER reading (" +
            degrading.map(function (x) { return x.spec_rows_read; }).join(", ") + ")" : "",
        answer_must_be: cls === "derived"
          ? "ordinal, <= max_index, with source+evidence"
          : "a refusal, not a number: nothing in the dumps states it",
        question: "Сколько элементов в множестве `" + d.letter + "` (задачи " +
          d.forms.map(function (i) { return "#" + i; }).join(", ") + ") и откуда оно известно?",
        evidence_needed: cls === "derived" ? "ссылка на сырую запись" : "артефакт вне обоих dump",
        unblocks_rows_alone: d.unblocks_rows, also_needs: d.also_needs.slice()
      };
    });
    return { schema: "u3ve.gapdemand/1.0", demands: out,
      claimable: out.filter(function (x) { return x.claimable; }).map(function (x) { return x.letter; }),
      not_claimable: out.filter(function (x) { return !x.claimable; }).map(function (x) { return x.letter; }),
      version: VERSION };
  }

  var VERSION = "u3ve.gaps/1.0";
  U.Gaps = { census: census, asks: asks, validateAnswer: validateAnswer, plan: plan,
    demand_for: demand_for, matchScenario: matchScenario, needsOf: needsOf,
    readRows: readRows, ratio: ratio, version: VERSION };
})(typeof window !== "undefined" ? window : globalThis);

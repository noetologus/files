/* U3VE v17 · CouplingContract kernel (TZ_V17 §C5, item 4) — typed node-to-node relations.
   assets/contracts/kernel.js

   Why this layer exists, in one sentence: the atlas links nodes only as `parent→child`, so every
   cross-node system the stand composes is glued by the hypothesis "two symbols with the same name are
   the same quantity" (AUDIT_V17 §2, pinned by 42 assertions in tools/atlas-system-check.js). A
   hypothesis that is not data cannot be confirmed, corrected or refuted. This module makes coupling a
   first-class record:

     CouplingContract = { id, a:{node,port,role,unit,domain}, b:{...}, law, basis, evidence[], status, why }

   Four rules, each one an invariant this kernel cannot violate:

   1 · INV-1 provenance. Nothing becomes `confirmed` without an evidence statement a human or a document
      supplied, and — when the caller passes the payload text — without a quote that actually occurs in
      it. A `basis:"measured"` record whose quote is not found in the payload is dropped, not trusted.
      Same discipline that made the index-sets fixture refuse `t,i,s,ell`.

   2 · A name resemblance never becomes a binding. candidates() reads only typed components — the port id
      a node declares, the unit literal the payload states for that series, the model-domain
      intersection. It never compares symbol names, and it never upgrades an untyped pair: unitless or
      domainless pairs come back as `blocked` naming the missing fact (INV-4).

   3 · Typed ports need a dimension verdict, not a guess. Two units the dimension checker parses and
      rejects are an incompatibility, and the confirmation is REFUSED (that is ADR-014's whole point).
      Two units it cannot parse — the France payload writes "МВт", which assets/nexus/units.js does not
      read — are recorded as `equal-unresolved`: the contract can be confirmed, but the weakness travels
      with it and report() counts it, so nobody can mistake it for a checked equality.

   4 · applyMerge() is the only place a contract becomes structure, and it is pure and idempotent: it
      returns a NEW merged atlas carrying one edge per `confirmed` contract and nothing else, never
      mutates its input, and applying it twice equals applying it once.

   No DOM, no clock, no network, no dynamic code. Deterministic in, deterministic out. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SCHEMA = "u3ve.coupling/1.0";
  var SIDES = ["a", "b"];
  var STATUS = { proposed: 1, confirmed: 1, rejected: 1 };
  var BASIS = { measured: 1, literature: 1, user: 1 };

  function str(x) { return x == null ? "" : String(x).trim(); }
  function isArr(x) { return Object.prototype.toString.call(x) === "[object Array]"; }
  function cmpText(a, b) { a = str(a); b = str(b); return a < b ? -1 : a > b ? 1 : 0; }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  /* Unit identity as the payload states it: literal equality after whitespace noise, NOT a dimension
     inference. "МВт·ч" vs "МВт" are different literals and stay different here. */
  function unitClass(u) { return str(u).replace(/\s+/g, "").toLowerCase(); }

  /* ---- dimension verdict, delegated to the real checker when it is loaded ----
     Five states, and the distinction between them is the point of the layer:
       missing             one side states no unit at all → the pair is untyped, nothing may be confirmed
       equal-resolved      same literal, and the dimension checker parses it → a checked equality
       equal-unresolved    same literal, unparseable (France writes "МВт") → weak, but honest and recorded
       compatible          different literals the checker says are the same dimension
       incompatible        different literals the checker PARSES and rejects → a real contradiction
       different-unresolved different literals the checker cannot parse both → not a contradiction, and
                           not comparable: confirming this would be guessing through a blind spot */
  function dimension(unitA, unitB) {
    var nu = U.NexusUnits;
    if (!str(unitA) || !str(unitB)) return { state: "missing", text: str(unitA) + " vs " + str(unitB) };
    if (unitClass(unitA) === unitClass(unitB)) {
      if (!nu || !nu.parse) return { state: "equal-unresolved", text: unitA };
      var pa = nu.parse(unitA);
      if (!pa || !pa.ok) return { state: "equal-unresolved", text: unitA };
      return { state: "equal-resolved", text: unitA };
    }
    var both = nu && nu.parse && nu.parse(unitA), bothB = nu && nu.parse && nu.parse(unitB);
    if (!(both && both.ok) || !(bothB && bothB.ok)) {
      return { state: "different-unresolved", text: unitA + " vs " + unitB };
    }
    if (nu.compatible(unitA, unitB)) return { state: "compatible", text: unitA + " ~ " + unitB };
    return { state: "incompatible", text: unitA + " vs " + unitB };
  }

  /* ================= 1. load: schema gate + provenance gate ================= */
  /* A malformed record is dropped with a reason rather than repaired: a repaired record is a record the
     source never stated, and this file's value is that it can be quoted back at the payload. */
  function load(data, opts) {
    opts = opts || {};
    var out = {
      schema: SCHEMA, ok: true, source: (data && data.source) || null,
      counts: { records: 0, kept: 0, dropped: 0, candidates: 0, proposed: 0, confirmed: 0, rejected: 0,
        blocked: 0, blocked_for_missing_unit: 0, blocked_for_missing_domain: 0,
        blocked_for_unit_mismatch: 0, blocked_for_taxonomy: 0, blocked_for_unit_incompatible: 0,
        blocked_for_unit_uncomparable: 0, blocked_for_unit_compatible: 0,
        downgraded: 0, quotes_checked: 0, quotes_unmatched: 0 },
      contracts: [], blocked: [], dropped: [], notes: []
    };
    if (!data || typeof data !== "object") {
      out.ok = false; out.notes.push("load: no document"); return out;
    }
    if (str(data.schema).indexOf("u3ve.coupling/") !== 0) {
      out.ok = false;
      out.notes.push("load: schema is " + JSON.stringify(str(data.schema)) + ", expected u3ve.coupling/*");
      return out;
    }
    var text = str(opts.payloadText);
    var list = isArr(data.candidates) ? data.candidates : [];
    out.counts.records = list.length;
    list.forEach(function (rec) { if (accept(rec, out, text)) out.counts.kept++; });
    (isArr(data.blocked) ? data.blocked : []).forEach(function (b) { bumpBlocked(out, b); });
    tally(out);
    return out;
  }

  function accept(rec, out, text) {
    if (!rec || typeof rec !== "object") return drop(out, rec, "record is not an object");
    var id = str(rec.id) || "(no id)";
    for (var i = 0; i < SIDES.length; i++) {
      var side = rec[SIDES[i]];
      if (!side || typeof side !== "object") return drop(out, rec, SIDES[i] + " is not a port");
      if (!str(side.node)) return drop(out, rec, SIDES[i] + ".node is empty");
      if (!str(side.port)) return drop(out, rec, SIDES[i] + ".port is empty");
      if (!str(side.role)) return drop(out, rec, SIDES[i] + ".role is empty: an untyped port cannot bind");
    }
    if (!str(rec.law)) return drop(out, rec, "law is empty");
    if (!BASIS[rec.basis]) return drop(out, rec, "basis must be measured|literature|user, got " +
      JSON.stringify(rec.basis));
    if (!STATUS[rec.status]) return drop(out, rec, "status must be proposed|confirmed|rejected, got " +
      JSON.stringify(rec.status));
    if (!isArr(rec.evidence)) return drop(out, rec, "evidence must be an array");

    var clean = {
      id: id, family: str(rec.family), law: str(rec.law), basis: str(rec.basis),
      why: str(rec.why), a: portOf(rec.a), b: portOf(rec.b),
      evidence: [], status: str(rec.status), notes: [],
      dimension: dimension(rec.a.unit, rec.b.unit),
      shared_models: isArr(rec.shared_models) ? rec.shared_models.slice() : [],
      unit_agreement: !!rec.unit_agreement
    };
    /* INV-1a: an evidence entry must be traceable. A CORPUS claim ("payload …", "measured …", a data/
       path) is checked against the payload bytes when the caller supplied them and dropped if it does not
       occur — a file may not certify a quote the corpus does not contain. An external claim (a handbook, an
       operator's statement) is kept and marked verified:false, because INV-1 accepts a declared user
       hypothesis as a source; silently dropping it would lose the reason a coupling was confirmed. */
    rec.evidence.forEach(function (e) {
      if (!e || typeof e !== "object") return;
      var q = str(e.quote), src = str(e.source);
      if (!q || !src) return;
      var claims = CORPUS_CLAIM.test(src);
      var found = text ? text.indexOf(q) >= 0 : null;
      if (claims && text) {
        out.counts.quotes_checked++;
        if (!found) {
          out.counts.quotes_unmatched++;
          clean.notes.push("corpus quote not found in payload, entry dropped: " + src);
          return;
        }
      }
      clean.evidence.push({ source: src, quote: q, link: str(e.link),
        verbatim: !!found, reconstructed: found === null, verified: !!found });
    });
    /* INV-1b: "measured" means the payload states it. No verified corpus quote → not measured. */
    if (clean.basis === "measured" && !clean.evidence.some(function (e) { return e.verified; })) {
      clean.basis = "user";
      clean.notes.push("basis downgraded measured→user: no evidence quote survived the payload check");
      out.counts.downgraded++;
    }
    /* INV-1c: a file cannot certify itself. An arriving `confirmed` with nothing to stand on is a claim. */
    if (clean.status === "confirmed" && !clean.evidence.length) {
      clean.status = "proposed";
      clean.notes.push("INV-1: confirmed without evidence → proposed");
      out.counts.downgraded++;
    }
    /* INV-г: a confirmed contract whose units are parsed and incompatible is a contradiction on arrival. */
    if (clean.status === "confirmed" && clean.dimension.state === "incompatible") {
      clean.status = "rejected";
      clean.rejection = "units incompatible (" + clean.dimension.text + "), so the equality cannot hold";
      clean.notes.push("INV-г: auto-rejected on a dimension contradiction");
    }
    out.contracts.push(clean);
    return true;
  }
  function portOf(p) {
    return { node: str(p.node), port: str(p.port), role: str(p.role), unit: str(p.unit),
      domain: str(p.domain), kind: str(p.kind) };
  }
  function drop(out, rec, reason) {
    out.counts.dropped++;
    out.dropped.push({ id: rec && str(rec.id) || "(no id)", reason: reason });
    return false;
  }
  function bumpBlocked(out, b) {
    out.counts.blocked++;
    if (!b || typeof b !== "object") return;
    var miss = isArr(b.missing) ? b.missing : [];
    if (miss.indexOf("unit") >= 0) out.counts.blocked_for_missing_unit++;
    if (miss.indexOf("domain") >= 0) out.counts.blocked_for_missing_domain++;
    if (miss.indexOf("unit-agreement") >= 0) out.counts.blocked_for_unit_mismatch++;
    if (miss.indexOf("taxonomy") >= 0) out.counts.blocked_for_taxonomy++;
    /* A refused pair still deserves the checker's opinion: "the literals differ" is a weak refusal next
       to "МВт and МВт·ч are power and energy". The verdict is computed here (the only unit algebra in the
       layer) instead of being written into the data file, so a builder in another language cannot drift
       from the checker. */
    var row = { family: str(b.family), a: b.a ? portOf(b.a) : null, b: b.b ? portOf(b.b) : null,
      missing: miss.slice(), why: str(b.why), status: "blocked" };
    if (row.a && row.b) {
      row.dimension = dimension(row.a.unit, row.b.unit);
      /* Counted only where the clash IS the refusal reason. A domain-blocked pair may also happen to
         carry clashing units, and folding that into this counter would make
         blocked_for_unit_incompatible (> mismatch) read as if more pairs were refused for units than the
         builder's own refusal vocabulary says. */
      if (miss.indexOf("unit-agreement") >= 0) {
        if (row.dimension.state === "incompatible") out.counts.blocked_for_unit_incompatible++;
        if (row.dimension.state === "different-unresolved") out.counts.blocked_for_unit_uncomparable++;
        if (row.dimension.state === "compatible") out.counts.blocked_for_unit_compatible++;
      }
    }
    out.blocked.push(row);
  }
  function tally(out) {
    out.contracts.forEach(function (c) {
      if (c.status === "confirmed") out.counts.confirmed++;
      else if (c.status === "rejected") out.counts.rejected++;
      else out.counts.proposed++;
    });
    out.counts.candidates = out.contracts.length;
    return out;
  }

  /* ================= 2. candidates: typed proposals from the payload itself ================= */
  /* Ports are what the payload declares: node.ds lists the series a node claims as its data, and the
     series record states the unit. node.mdls is the only domain the France canon carries. A pair must
     agree on role, unit literal and domain to be proposed at all — name resemblance is not consulted. */
  function portsOf(node, series) {
    var out = [];
    (isArr(node.ds) ? node.ds : []).forEach(function (pid) {
      var s = series[pid];
      if (!s) return; /* a declaration with no shipped series is a hole, not a port */
      out.push({ node: str(node.i), port: str(pid), role: "declared-series",
        unit: str(s.unit), domain: "", kind: str(s.kind) });
    });
    return out;
  }
  function isAncestor(index, x, y) {
    var guard = 0;
    while (y && guard++ < 64) { if (y === x) return true; y = index[y] && index[y].p; }
    return false;
  }
  function candidates(payload, opts) {
    opts = opts || {};
    var nodes = (payload && payload.nodes) || [];
    var index = Object.create(null), series = Object.create(null);
    nodes.forEach(function (n) { if (n && str(n.i) && !index[str(n.i)]) index[str(n.i)] = n; });
    ((payload && payload.series) || []).forEach(function (s) {
      if (s && str(s.id) && !series[str(s.id)]) series[str(s.id)] = s;
    });

    var ports = Object.create(null);
    Object.keys(index).sort(cmpText).forEach(function (id) {
      var p = portsOf(index[id], series);
      if (p.length) ports[id] = p;
    });

    var contracts = [], blocked = [], examined = 0;
    var ids = Object.keys(ports).sort(cmpText);
    for (var ia = 0; ia < ids.length; ia++) {
      for (var ib = ia + 1; ib < ids.length; ib++) {
        var aId = ids[ia], bId = ids[ib];
        var shared = sharedModels(index[aId], index[bId]);
        var domain = shared.join(",");
        var pa = ports[aId], pb = ports[bId];
        for (var x = 0; x < pa.length; x++) {
          for (var y = 0; y < pb.length; y++) {
            examined++;
            var A = copy(pa[x]), B = copy(pb[y]);
            A.domain = domain; B.domain = domain;
            var fam = A.port === B.port ? "declared-dataset" : "unit-domain-match";
            var shape = { family: fam, a: portOf(A), b: portOf(B) };
            if (isAncestor(index, aId, bId) || isAncestor(index, bId, aId)) {
              blocked.push(mkBlocked(shape, ["taxonomy"], "one side is the other's ancestor: the payload " +
                "already states parent→child, a coupling would restate a taxonomy edge as physics"));
              continue;
            }
            if (!A.unit || !B.unit) {
              blocked.push(mkBlocked(shape, ["unit"], "payload.series unit is empty for " +
                (!A.unit ? A.port : B.port) + "; a coupling without a unit cannot be dimension-checked"));
              continue;
            }
            if (!shared.length) {
              blocked.push(mkBlocked(shape, ["domain"], "no shared model id in node.mdls: the payload " +
                "states no domain in which these two quantities would meet"));
              continue;
            }
            if (unitClass(A.unit) !== unitClass(B.unit)) {
              blocked.push(mkBlocked(shape, ["unit-agreement"], "unit literals differ (" + A.unit +
                " vs " + B.unit + "); this layer does not translate units, so the pair is refused"));
              continue;
            }
            contracts.push(proposal(fam, A, B, index, series, shared, str(opts.payloadText)));
          }
        }
      }
    }
    contracts.sort(function (l, r) { return cmpText(l.id, r.id); });
    blocked.sort(function (l, r) {
      return cmpText(l.family, r.family) || cmpText(l.a.node, r.a.node) ||
        cmpText(l.a.port, r.a.port) || cmpText(l.b.node, r.b.node) || cmpText(l.b.port, r.b.port);
    });
    /* Nothing this function produces is confirmed: a proposal needs a human or a document. */
    contracts.forEach(function (c) { c.status = "proposed"; });
    var links = (payload && payload.links) || [];
    var counted = countBlocked(blocked);
    return {
      schema: SCHEMA, generated_by: "assets/contracts/kernel.js candidates()",
      source: { payload: "the payload object given by the caller",
        corpus: str(payload && payload.meta && payload.meta.source) },
      deficiency: {
        typed_links: typedLinks(links),
        role: "the payload declares no ADR-014 flow/potential role; `declared-series` is the role node.ds " +
          "actually states, so the discriminating facts are unit + domain",
        units: "unit literals are payload text; a pair whose literals differ is refused, and a pair whose " +
          "literal the dimension checker cannot parse is proposed but flagged equal-unresolved"
      },
      symbol_family: symbolFamily(payload),
      counts: {
        nodes_in_payload: Object.keys(index).length, nodes_with_declared_series: ids.length,
        ports: ids.reduce(function (n, k) { return n + ports[k].length; }, 0),
        port_pairs_examined: examined, candidates: contracts.length,
        by_family: famCount(contracts), blocked: blocked.length, confirmed: 0,
        links_total: links.length, links_typed: typedLinks(links),
        blocked_for_missing_unit: counted.blocked_for_missing_unit,
        blocked_for_missing_domain: counted.blocked_for_missing_domain,
        blocked_for_unit_mismatch: counted.blocked_for_unit_mismatch,
        blocked_for_taxonomy: counted.blocked_for_taxonomy
      },
      candidates: contracts, blocked: blocked
    };
  }
  function countBlocked(blocked) {
    var c = { blocked_for_missing_unit: 0, blocked_for_missing_domain: 0,
      blocked_for_unit_mismatch: 0, blocked_for_taxonomy: 0 };
    blocked.forEach(function (b) {
      if (b.missing.indexOf("unit") >= 0) c.blocked_for_missing_unit++;
      if (b.missing.indexOf("domain") >= 0) c.blocked_for_missing_domain++;
      if (b.missing.indexOf("unit-agreement") >= 0) c.blocked_for_unit_mismatch++;
      if (b.missing.indexOf("taxonomy") >= 0) c.blocked_for_taxonomy++;
    });
    return c;
  }
  function mkBlocked(shape, missing, why) {
    return { family: shape.family, a: shape.a, b: shape.b, missing: missing, why: why, status: "blocked" };
  }
  function sharedModels(a, b) {
    var ma = isArr(a.mdls) ? a.mdls : [], mb = isArr(b.mdls) ? b.mdls : [], out = [];
    ma.forEach(function (m) { if (mb.indexOf(m) >= 0 && out.indexOf(m) < 0) out.push(m); });
    return out.sort(cmpText);
  }
  function typedLinks(links) {
    var n = 0;
    (links || []).forEach(function (l) {
      if (!l) return;
      var extra = Object.keys(l).filter(function (k) { return k !== "s" && k !== "t"; });
      if (extra.length && /rel|type|kind|role|edge|link|weight|flow/i.test(extra.join(" "))) n++;
    });
    return n;
  }
  /* The symbol family, measured rather than asserted: a bank symbol carries a role, and a unit only when
     a payload series label/id hits its name. If no symbol carries a unit, no (role,unit,domain) triple is
     typeable from names — which is the finding, and it has to be recomputed, not quoted. */
  function symbolFamily(payload) {
    if (!U.AtlasSynth || !U.AtlasSynth.bankForNode) {
      return { checked: false, candidates: 0,
        why: "assets/atlas/atlas-synth.js is not loaded, so the symbol family was not measured" };
    }
    var ids = ((payload && payload.nodes) || []).map(function (n) { return str(n.i); })
      .filter(Boolean).sort(cmpText);
    var syms = 0, withUnit = 0, withDomain = 0, banks = 0;
    ids.forEach(function (id) {
      var bank;
      try { bank = U.AtlasSynth.bankForNode(payload, id, { selfOnly: true }); } catch (e) { bank = null; }
      if (!bank || bank.error) return;
      banks++;
      Object.keys(bank.symbols || {}).forEach(function (name) {
        var s = bank.symbols[name] || {};
        syms++;
        if (str(s.unit)) withUnit++;
        if (str(s.domain)) withDomain++;
      });
    });
    return {
      checked: true, banks: banks, symbols: syms, symbols_with_unit: withUnit,
      symbols_with_domain: withDomain, candidates: 0,
      why: "a bank symbol has a name and a role; its unit is set only when a payload series label or id " +
        "matches the name, and none does, so two of the three typing components are empty and a " +
        "cross-node port built from symbol names would be untyped"
    };
  }
  function famCount(list) {
    var out = Object.create(null);
    list.forEach(function (c) { out[c.family] = (out[c.family] || 0) + 1; });
    return out;
  }
  function pairId(A, B, fam) {
    var sa = A.node + "." + A.port, sb = B.node + "." + B.port;
    var lo = sa <= sb ? sa : sb, hi = sa <= sb ? sb : sa;
    return "CC-" + fam + "-" + lo + "--" + hi;
  }
  /* Evidence for a proposal is a quote from the payload. When the caller has not given the payload TEXT
     (a browser page holds it as an object, not as bytes), the quote is rebuilt from the payload's own
     field values and marked `reconstructed`, so a reader can tell a byte-level trace from a value-level
     one and the kernel never claims more than it holds. */
  function proposal(fam, A, B, index, series, shared, text) {
    var evidence = [];
    function push(src, quote, link) {
      var vb = !!text && text.indexOf(quote) >= 0;
      evidence.push({ source: src, quote: quote, link: link, verbatim: vb, reconstructed: !vb });
    }
    [[A, "a"], [B, "b"]].forEach(function (pair) {
      var side = pair[0], node = index[side.node];
      push("payload · node.ds", '"ds":' + JSON.stringify(isArr(node.ds) ? node.ds : []),
        "#/nodes/" + side.node + "/ds");
    });
    var pid = series[A.port] ? A.port : B.port;
    var su = series[pid] || {};
    /* The quote is the payload's own bytes for that record's head, so it must end where the last value
       ends: JSON.stringify(unit) already carries its closing quote, and appending another one makes a
       string the payload does not contain (measured: the JS rebuild and the Python builder differed on
       exactly this character, which is what A4 of tools/coupling-check.js is for). */
    push("payload · series.unit", '{"id":' + JSON.stringify(pid) + ',"title":' +
      JSON.stringify(str(su.title)) + ',"unit":' + JSON.stringify(str(su.unit)), "#/series/" + pid);
    [[A, "a"], [B, "b"]].forEach(function (pair) {
      var side = pair[0], node = index[side.node];
      if (!isArr(node.mdls)) return;
      push("payload · node.mdls", '"mdls":' + JSON.stringify(node.mdls), "#/nodes/" + side.node + "/mdls");
    });
    var same = fam === "declared-dataset";
    return {
      id: pairId(A, B, fam), family: fam, a: portOf(A), b: portOf(B),
      law: same ? A.node + "." + A.port + " = " + B.node + "." + B.port
        : A.node + "." + A.port + " ≡ " + B.node + "." + B.port + " (same quantity, identity not sourced)",
      basis: "measured", evidence: evidence, status: "proposed",
      why: same ? "both nodes declare the same series record, so one measured quantity is already the " +
        "argument of two node banks; the payload states the shared reference and the equality is the law"
        : "the unit literal and the model domain coincide but the datasets are different records: the " +
          "signature match is measured, the identity is not",
      shared_models: shared.slice(), unit_agreement: true,
      dimension: dimension(A.unit, B.unit)
    };
  }

  /* ================= 3. confirm / reject: the human decision, recorded ================= */
  /* Pure: returns a NEW contract. The rules enforced here are the ones a UI gets wrong:
     - evidence is required, and it must SAY something (INV-1): restating the proposed law is not a reason;
     - an entry that CLAIMS corpus provenance (source "payload"/"measured"/"fixture", or a data/ path) must
       quote text that occurs in the payload when the caller supplies it — a fabricated trace is refused.
       An honest external statement (an operator's metering-point knowledge, a handbook reference) is not
       refused for being absent from the corpus: INV-1 accepts an explicitly declared user hypothesis, and
       the entry is marked verified:false so a reader sees which kind of claim closed the loop;
     - incompatible dimensions are refused (INV-г); two equal literals the checker cannot parse are
       confirmed with unit_check:"equal-unresolved" recorded, because refusing every Cyrillic unit would
       hide the real coupling instead of reporting its weakness. Differing unparseable literals are
       refused too: a layer may not confirm what it cannot even compare;
     - a refusal must name why (INV-4). */
  var CORPUS_CLAIM = /^\s*(payload|measured|atlas|fixture|data\/)/i;
  function normLaw(t) { return String(t == null ? "" : t).toLowerCase().replace(/[^a-z0-9\u0400-\u04ff]+/gi, ""); }
  function confirm(contract, evidence, opts) {
    opts = opts || {};
    if (!contract || typeof contract !== "object") return { ok: false, code: "contract.missing",
      reason: "no contract given", contract: null };
    var c = copy(contract);
    if (c.status === "confirmed") return { ok: true, code: "already-confirmed", contract: c,
      note: "idempotent: the contract was already confirmed, nothing changed" };
    var text = str(opts.payloadText);
    var lines = evidence == null ? [] : (isArr(evidence) ? evidence : [evidence]);
    var kept = [];
    lines.forEach(function (e) {
      if (typeof e === "string") {
        if (str(e)) kept.push({ source: "operator statement", quote: str(e), link: "" });
        return;
      }
      if (e && typeof e === "object" && str(e.quote)) {
        kept.push({ source: str(e.source) || "operator statement", quote: str(e.quote), link: str(e.link) });
      }
    });
    if (!kept.length) return { ok: false, code: "evidence.required", contract: c,
      reason: "INV-1: a coupling cannot be confirmed without a statement of what makes it true" };
    /* Evidence must be a claim, not an echo: too short to carry a fact, or the law itself typed again. */
    var law = normLaw(c.law);
    var substantive = kept.filter(function (e) {
      var q = normLaw(e.quote);
      return q.length >= 8 && q !== law;
    });
    if (!substantive.length) return { ok: false, code: "evidence.thin", contract: c,
      reason: "the evidence repeats the proposed law instead of naming a fact outside it: an equality " +
        "between two ports is not its own reason (INV-1)" };
    kept.forEach(function (e) { e.verified = !!text && text.indexOf(e.quote) >= 0; });
    var lying = null;
    kept.forEach(function (e) {
      if (!lying && CORPUS_CLAIM.test(e.source) && text && !e.verified) lying = e.source;
    });
    if (lying) return { ok: false, code: "evidence.not-in-payload", contract: c,
      reason: "evidence cites corpus provenance (" + lying + ") whose quote does not occur in the payload: " +
        "a measured claim must trace to a raw record (INV-1)" };
    var dim = dimension(c.a.unit, c.b.unit);
    if (dim.state === "incompatible") return { ok: false, code: "units.incompatible", contract: c,
      reason: "units " + dim.text + " are parsed and incompatible: the equality cannot hold (ADR-014)" };
    if (dim.state === "different-unresolved") return { ok: false, code: "units.unverified", contract: c,
      reason: "units " + dim.text + " differ and the dimension checker cannot parse them: this layer will " +
        "not confirm a coupling it is unable to compare" };
    if (dim.state === "missing") return { ok: false, code: "units.missing", contract: c,
      reason: "at least one side carries no unit, so the coupling is untyped and cannot be confirmed" };
    c.status = "confirmed";
    c.basis = "user";
    c.confirmed_by = kept;
    c.unit_check = dim.state;
    c.why = str(c.why) + (dim.state === "equal-unresolved"
      ? " · confirmed on equal unit literals the dimension checker cannot parse, so the equality is " +
        "verified no further than the literal" : "");
    return { ok: true, code: "confirmed", contract: c,
      note: dim.state === "equal-unresolved" ? "weak equality: recorded, not hidden" : "" };
  }

  function reject(contract, why) {
    if (!contract || typeof contract !== "object") return { ok: false, code: "contract.missing",
      reason: "no contract given", contract: null };
    if (!str(why)) return { ok: false, code: "reason.required", contract: contract,
      reason: "a refusal must name why, or it is indistinguishable from silence (INV-4)" };
    var c = copy(contract);
    c.status = "rejected";
    c.rejection = str(why);
    delete c.confirmed_by;
    return { ok: true, code: "rejected", contract: c };
  }

  /* ================= 4. applyMerge: the only place a contract becomes structure ================= */
  /* The merged atlas from U.AtlasSystem.merge() carries symbols, relations, datasets and the merge
     assumption. A confirmed coupling adds ONE explicit, typed, cross-node edge per contract — a relation
     the payload never stated. Unconfirmed contracts add nothing, and that is the difference between this
     layer and the name-merge it is meant to replace.

     Edges go into merged.couplings, NOT into merged.relations: a relation is a statement the scalar
     engine parses, and "N2G01.rte-fr-…" is not an expression. Putting the edge in the equation bank would
     either fabricate a parse defect or silently weld two node banks into one component — the exact move
     this layer exists to make deliberate and visible. */
  function applyMerge(merged, confirmed) {
    if (!merged || !isArr(merged.relations) || !merged.symbols) {
      return { ok: false, code: "merge.shape", merged: merged,
        reason: "applyMerge needs the object returned by U.AtlasSystem.merge() (symbols + relations)" };
    }
    var base = copy(merged);
    var seen = Object.create(null), edges = [], skipped = [];
    /* Idempotence has to survive being applied to a merge that already carries the edges — that is what
       "applyMerge twice = one" means for a UI whose Apply button can be pressed again. Starting from the
       existing couplings (instead of overwriting them) also stops a re-apply from silently deleting edges
       a previous apply legitimately created. */
    (isArr(base.couplings) ? base.couplings : []).forEach(function (e) {
      if (e && e.contract) { seen[e.contract] = 1; edges.push(e); }
    });
    var carried = edges.length;
    (isArr(confirmed) ? confirmed : []).forEach(function (c) {
      if (!c || typeof c !== "object") { skipped.push({ id: "(no id)", reason: "not a contract object" }); return; }
      if (c.status !== "confirmed") {
        skipped.push({ id: str(c.id) || "(no id)", reason: "status is " + JSON.stringify(str(c.status)) +
          ": only a confirmed contract creates an edge" });
        return;
      }
      if (!c.a || !c.b || !str(c.a.node) || !str(c.b.node)) {
        skipped.push({ id: str(c.id) || "(no id)", reason: "contract has no typed sides" });
        return;
      }
      if (!isArr(c.evidence) || !c.evidence.length) {
        skipped.push({ id: str(c.id), reason: "INV-1: confirmed without evidence — edge refused" });
        return;
      }
      if (seen[c.id]) { skipped.push({ id: str(c.id), reason: "edge already present, nothing added" }); return; }
      seen[c.id] = 1;
      edges.push(edge(c));
    });
    edges.sort(function (l, r) { return cmpText(l.id, r.id); });
    base.couplings = edges;
    base.coupling_skipped = skipped;
    base.coupling = {
      schema: SCHEMA, applied: edges.length, skipped: skipped.length, carried: carried,
      /* a reader must not be able to confuse an applied coupling with the name-merge hypothesis */
      note: edges.length
        ? edges.length + " cross-node edge(s) added from CONFIRMED typed contracts; every other coupling in " +
          "this merge still rests on the name hypothesis below"
        : "no confirmed typed contract: every cross-node coupling in this merge rests on the name " +
          "hypothesis below",
      assumption: str(merged.assumption)
    };
    base.counts = copy(merged.counts || {});
    base.counts.couplings = edges.length;
    base.counts.coupling_skipped = skipped.length;
    return { ok: true, merged: base };
  }
  function edge(c) {
    return {
      id: str(c.id), kind: "coupling", contract: str(c.id), law: str(c.law), family: str(c.family),
      basis: str(c.basis),
      unit_check: str(c.unit_check || (c.dimension && c.dimension.state) || ""),
      from: { node: str(c.a.node), port: str(c.a.port), role: str(c.a.role), unit: str(c.a.unit),
        domain: str(c.a.domain) },
      to: { node: str(c.b.node), port: str(c.b.port), role: str(c.b.role), unit: str(c.b.unit),
        domain: str(c.b.domain) },
      evidence: copy(c.evidence || []),
      /* say it where a consumer will read it: this edge is structure, not an equation */
      engine: "structure only — a typed identity between two node ports, not a scalar relation"
    };
  }

  /* ================= 5. report + signature: counters a panel and a gate can both check ======= */
  /* A projection that compares what matters — the typed pairs, their ids, their law and their evidence
     quotes — and ignores the wrapper prose (source note, deficiency text, generation stamp). Used by the
     panel's live recount and by tools/coupling-check.js to prove the JS rebuild and the JSON agree. */
  function signature(data) {
    var list = (data && data.candidates) || [];
    return {
      ids: list.map(function (c) { return str(c.id); }).sort(cmpText),
      typed: list.map(function (c) {
        return [c.id, c.a && c.a.node, c.a && c.a.port, c.a && c.a.role, c.a && c.a.unit, c.a && c.a.domain,
          c.b && c.b.node, c.b && c.b.port, c.b && c.b.role, c.b && c.b.unit, c.b && c.b.domain,
          c.law, c.status, c.basis].join("|");
      }).sort(cmpText),
      quotes: list.reduce(function (acc, c) {
        ((c && c.evidence) || []).forEach(function (e) { acc.push(str(c.id) + " " + str(e.quote)); });
        return acc.sort(cmpText);
      }, []),
      blocked: ((data && data.blocked) || []).map(function (b) {
        return [b.family, b.a && b.a.node, b.a && b.a.port, b.b && b.b.node, b.b && b.b.port,
          (b.missing || []).join("+")].join("|");
      }).sort(cmpText)
    };
  }
  function sameSignature(a, b) {
    var x = signature(a), y = signature(b);
    var diff = [];
    ["ids", "typed", "quotes", "blocked"].forEach(function (k) {
      if (x[k].join("\n") !== y[k].join("\n")) diff.push(k);
    });
    return { same: !diff.length, differs: diff, live: y, file: x };
  }
  function report(src, opts) {
    /* opts carries payloadText: quote verification has to be reachable from report(), otherwise a caller
       that only wants counters silently gets quotes_checked:0 and cannot tell "verified" from "not looked". */
    var loaded = src && src.contracts ? src : load(src || {}, opts || {});
    var c = loaded.counts || {};
    var byDim = Object.create(null);
    (loaded.contracts || []).forEach(function (x) {
      var k = (x.dimension && x.dimension.state) || "unknown";
      byDim[k] = (byDim[k] || 0) + 1;
    });
    return {
      schema: SCHEMA,
      counters: {
        candidates: c.candidates || 0,
        confirmed: c.confirmed || 0,
        rejected: c.rejected || 0,
        proposed: c.proposed || 0,
        blocked: c.blocked || 0,
        blocked_for_missing_unit: c.blocked_for_missing_unit || 0,
        blocked_for_missing_domain: c.blocked_for_missing_domain || 0,
        blocked_for_unit_mismatch: c.blocked_for_unit_mismatch || 0,
        blocked_for_taxonomy: c.blocked_for_taxonomy || 0,
        /* the checker's own opinion about each refusal, so a "units differ" line can be told apart
           from a real dimension contradiction (incompatible) or a blind spot (uncomparable) */
        blocked_for_unit_incompatible: c.blocked_for_unit_incompatible || 0,
        blocked_for_unit_uncomparable: c.blocked_for_unit_uncomparable || 0,
        blocked_for_unit_compatible: c.blocked_for_unit_compatible || 0,
        dropped: c.dropped || 0,
        downgraded: c.downgraded || 0,
        quotes_checked: c.quotes_checked || 0,
        quotes_unmatched: c.quotes_unmatched || 0
      },
      by_dimension: byDim,
      summary: (c.candidates || 0) + " typed candidate(s) · " + (c.confirmed || 0) + " confirmed · " +
        (c.rejected || 0) + " rejected · " + (c.blocked_for_missing_unit || 0) +
        " blocked for a missing unit · " + (c.blocked_for_missing_domain || 0) +
        " blocked for a missing domain"
    };
  }

  U.Coupling = {
    SCHEMA: SCHEMA, load: load, candidates: candidates, confirm: confirm, reject: reject,
    applyMerge: applyMerge, report: report, signature: signature, sameSignature: sameSignature,
    dimension: dimension, unitClass: unitClass, typedLinks: typedLinks, pairId: pairId, version: SCHEMA
  };
})(typeof window !== "undefined" ? window : globalThis);

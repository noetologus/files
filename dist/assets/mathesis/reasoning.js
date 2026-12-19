/* U3VE Mathesis · systematic reasoning layer.
   Not a oracle and not a random idea generator. It applies deterministic
   creativity operators (archetypes, contradiction, morphological box,
   SCAMPER, inversion, assumption audit) and ranks the resulting moves with a
   transparent decision matrix. Every move has a first experiment and a kill
   criterion, so "genius" means testable, not merely surprising. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function label(ontology, id) { return ontology.classes[id] ? ontology.classes[id].label : id; }
  function uniq(list) { var seen = Object.create(null), out = []; list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }

  function archetypes(ontology, causal) {
    var out = [];
    var roles = causal.byRole || {};
    if ((roles.stock || []).length && (roles.flow || []).length) out.push({ id: "stock-flow", label: "Stock–flow accumulation", why: "stocks buffer flows; delays create overshoot and oscillation" });
    if ((causal.loops || []).some(function (l) { return l.polarity === "reinforcing"; })) out.push({ id: "reinforcing", label: "Reinforcing feedback", why: "a positive loop amplifies small changes; find the gain and the delay" });
    if ((causal.loops || []).some(function (l) { return l.polarity === "balancing"; })) out.push({ id: "balancing", label: "Balancing feedback", why: "a negative loop resists change; it sets the equilibrium and the response time" });
    if ((roles.constraint || []).length) out.push({ id: "bottleneck", label: "Constraint / bottleneck", why: "the binding constraint determines the achievable region" });
    if ((roles.agent || []).length >= 2) out.push({ id: "game", label: "Multi-actor game", why: "agents optimize different objectives; equilibrium is not the same as optimum" });
    if ((roles.goal || []).length && (roles.constraint || []).length) out.push({ id: "optimization", label: "Constrained optimization", why: "objective + feasible set is the canonical decision model" });
    if (causal.counts && causal.counts.edges >= 6) out.push({ id: "network", label: "Network propagation", why: "shocks travel through the graph; centrality predicts exposure" });
    if ((roles.flow || []).length && (roles.quantity || []).length) out.push({ id: "queue", label: "Queue / service process", why: "arrival rate, service rate and utilization explain waiting and congestion" });
    if (!out.length) out.push({ id: "unknown", label: "Unclassified system", why: "the evidence is too thin for an archetype; collect more relations" });
    return out;
  }

  function contradictions(ontology, causal) {
    var out = [];
    var edges = causal.edges || [];
    for (var i = 0; i < edges.length; i++) {
      for (var j = i + 1; j < edges.length; j++) {
        var a = edges[i], b = edges[j];
        if (a.from === b.from && a.to === b.to && a.sign * b.sign < 0) {
          out.push({ id: "ctr" + (out.length + 1), kind: "opposite-effects", a: a, b: b, statement: label(ontology, a.from) + " both increases and decreases " + label(ontology, a.to) + " (" + a.verb + " / " + b.verb + ")." });
        }
      }
    }
    var goals = causal.byRole.goal || [], cons = causal.byRole.constraint || [];
    goals.forEach(function (g) {
      cons.forEach(function (c) {
        out.push({ id: "ctr" + (out.length + 1), kind: "goal-vs-constraint", a: g, b: c, statement: "Goal '" + label(ontology, g) + "' is limited by constraint '" + label(ontology, c) + "'." });
      });
    });
    return out.slice(0, 12);
  }

  function morphological(ontology, causal) {
    var top = (causal.leverage || []).slice(0, 4).map(function (x) { return x.label; });
    var dims = [
      { id: "source", question: "Where does the input come from?", options: ["primary source", "recovered waste", "substitute input", "shared infrastructure"] },
      { id: "conversion", question: "How is input converted?", options: ["current process", "higher efficiency", "cascade use", "new technology"] },
      { id: "storage", question: "What buffers variability?", options: ["none", "physical stock", "contractual reserve", "demand response"] },
      { id: "control", question: "What closes the loop?", options: ["manual", "rule-based", "model predictive", "adaptive"] },
      { id: "governance", question: "Who owns the decision?", options: ["single actor", "market", "cooperative", "regulator"] }
    ];
    return { dimensions: dims, anchors: top };
  }

  function scamper(ontology, causal) {
    var top = (causal.leverage || []).slice(0, 3);
    var prompts = [
      { op: "Substitute", q: "Replace the input, actor or technology in {x} with a cheaper or cleaner equivalent." },
      { op: "Combine", q: "Combine {x} with a complementary flow or service to share fixed costs." },
      { op: "Adapt", q: "Adapt {x} to a different time scale, geography or customer." },
      { op: "Modify", q: "Change the magnitude or frequency of {x}; find the nonlinear threshold." },
      { op: "Put to other use", q: "Use the waste, data or capacity of {x} as an input elsewhere." },
      { op: "Eliminate", q: "Remove {x} entirely; what function must replace it?" },
      { op: "Reverse", q: "Reverse the direction of {x}: make the consumer a producer, or the cost a revenue." }
    ];
    var out = [];
    top.forEach(function (t) {
      prompts.forEach(function (p) { out.push({ id: "sc-" + t.id + "-" + p.op.toLowerCase().replace(/\s+/g, "-"), op: p.op, entity: t.id, entityLabel: t.label, question: p.q.replace("{x}", t.label) }); });
    });
    return out;
  }

  function inversions(ontology, causal) {
    return (causal.edges || []).slice(0, 6).map(function (e, i) {
      return {
        id: "inv" + (i + 1), edge: e.id,
        question: "What if " + label(ontology, e.from) + " did not " + e.verb + " " + label(ontology, e.to) + ", or the direction reversed?",
        test: "Remove/reverse the edge and compare the predicted outcome with the observed one."
      };
    });
  }

  function assumptions(equations) {
    var out = [];
    (equations.candidates || []).forEach(function (c) {
      (c.assumptions || []).forEach(function (a) { out.push({ id: "asm" + (out.length + 1), relation: c.id, assumption: a, status: "untested", test: "design a measurement that can falsify: " + a }); });
    });
    return out;
  }

  function decisionMatrix(ontology, causal, arch, sc, contradictionsList) {
    var moves = [];
    function add(id, title, rationale, impact, feasibility, evidence, cost, source) {
      moves.push({
        id: id, title: title, rationale: rationale, source: source,
        impact: impact, feasibility: feasibility, evidence: evidence, cost: cost,
        score: 0.4 * impact + 0.3 * feasibility + 0.2 * evidence + 0.1 * (1 - cost),
        experiment: "change the lever by ±10% for one baseline period and measure the named signal",
        kill: "stop if the signal does not move in the predicted direction or the effect is below the minimum useful size"
      });
    }
    arch.forEach(function (a) {
      if (a.id === "stock-flow") add("mv-stock", "Instrument the stock and its flows", "A stock–flow model turns the narrative into a conservation law and a measurable delay.", 0.9, 0.8, 0.7, 0.35, a.id);
      if (a.id === "reinforcing") add("mv-loop", "Measure loop gain and delay", "The sign is known; the gain and delay decide stability and overshoot.", 0.95, 0.6, 0.55, 0.4, a.id);
      if (a.id === "balancing") add("mv-balance", "Find the binding balancing loop", "The equilibrium and response time are set by the dominant negative loop.", 0.8, 0.75, 0.6, 0.3, a.id);
      if (a.id === "bottleneck") add("mv-bottleneck", "Relax or relocate the binding constraint", "Throughput is set by the constraint, not by average utilization.", 0.9, 0.7, 0.65, 0.45, a.id);
      if (a.id === "game") add("mv-game", "Model the other actors' objectives", "A single-actor optimum can be unstable when other agents react.", 0.75, 0.5, 0.45, 0.5, a.id);
      if (a.id === "optimization") add("mv-opt", "Write objective, variables and feasible set", "This is the minimal structure for a decision twin.", 0.85, 0.8, 0.6, 0.35, a.id);
      if (a.id === "network") add("mv-network", "Rank exposure by graph centrality", "Propagation paths and hubs determine where a shock becomes systemic.", 0.7, 0.85, 0.6, 0.25, a.id);
      if (a.id === "queue") add("mv-queue", "Measure arrival, service and utilization", "Waiting time is nonlinear near saturation; averages hide the risk.", 0.75, 0.75, 0.55, 0.3, a.id);
    });
    if (contradictionsList.length) add("mv-contradiction", "Resolve the contradiction explicitly", "Name the trade-off, then search for a design that dissolves it rather than balances it.", 0.9, 0.65, 0.7, 0.4, "contradiction");
    if (sc.length) add("mv-scamper", "Run the SCAMPER pass on the leverage point", "The highest-leverage entity is the cheapest place to search for a non-obvious move.", 0.7, 0.9, 0.35, 0.2, "scamper");
    moves.sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); });
    var best = moves.length ? moves[0].score : 0;
    moves.forEach(function (m) { m.pareto = m.score >= best - 0.08; });
    return moves;
  }

  function build(ontology, causal, equations, opts) {
    opts = opts || {};
    var arch = archetypes(ontology, causal);
    var ctr = contradictions(ontology, causal);
    var morph = morphological(ontology, causal);
    var sc = scamper(ontology, causal);
    var inv = inversions(ontology, causal);
    var asm = assumptions(equations);
    var moves = decisionMatrix(ontology, causal, arch, sc, ctr);
    return {
      schema: "u3ve.reasoning/1.0", archetypes: arch, contradictions: ctr,
      morphological: morph, scamper: sc, inversions: inv, assumptions: asm,
      moves: moves, pareto: moves.filter(function (m) { return m.pareto; }),
      counts: { archetypes: arch.length, contradictions: ctr.length, scamper: sc.length, inversions: inv.length, assumptions: asm.length, moves: moves.length },
      ok: moves.length > 0,
      note: "Moves are hypotheses with a first experiment and a kill criterion; they are not claims of optimality."
    };
  }

  U.MathesisReasoning = { build: build, archetypes: archetypes, contradictions: contradictions, morphological: morphological, scamper: scamper, version: "u3ve.reasoning/1.0" };
})(typeof window !== "undefined" ? window : globalThis);

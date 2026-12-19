/* Next-step planner: first open deficit (lowest level) -> operator with the
   highest effect/cost among those that can close it. A named action, never a
   generic "improve the model". */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var OPERATORS = [
    { id: "O-CQ", name: "Form competency questions", requires: [], produces: "cqs", effect: 0.9, cost: 1, level: 0 },
    { id: "O-INGEST", name: "Collect located facts", requires: ["cqs"], produces: "evidence", effect: 0.8, cost: 3, level: 0 },
    { id: "O-LEX", name: "Extend the lexicon", requires: ["evidence"], produces: "terms", effect: 0.7, cost: 2, level: 1 },
    { id: "O-ONTO", name: "Type sorts; split taxonomy/mereology", requires: ["terms"], produces: "sorts", effect: 0.8, cost: 2, level: 2 },
    { id: "O-GRAPH", name: "Link entities with verb patterns", requires: ["terms"], produces: "graph", effect: 0.7, cost: 2, level: 3 },
    { id: "O-SIGN", name: "Assign polarities", requires: ["graph"], produces: "signed", effect: 0.8, cost: 1, level: 4 },
    { id: "O-QUANT", name: "Add units and quantity roles", requires: ["terms"], produces: "quantities", effect: 0.8, cost: 2, level: 5 },
    { id: "O-BALANCE", name: "Write balances", requires: ["quantities"], produces: "laws", effect: 0.9, cost: 2, level: 6 },
    { id: "O-CLOSURE", name: "Write closures", requires: ["laws"], produces: "equations", effect: 0.8, cost: 2, level: 7 },
    { id: "O-CALIB", name: "Bind data, calibrate, hold out", requires: ["equations"], produces: "validation", effect: 0.9, cost: 3, level: 8 },
    { id: "O-ASSIM", name: "Assemble state estimation", requires: ["validation"], produces: "twin", effect: 0.8, cost: 4, level: 9 }
  ];
  function nextAction(report) {
    var levels = report && report.levels || [];
    var first = null;
    for (var i = 0; i < levels.length; i++) if (!levels[i].pass) { first = levels[i]; break; }
    if (!first) return { done: true, deficit: 0, action: null, options: [] };
    var options = OPERATORS.filter(function (o) { return o.level === first.level; }).sort(function (a, b) {
      return (b.effect / b.cost) - (a.effect / a.cost) || a.id.localeCompare(b.id);
    });
    return {
      done: false, level: first.level, label: first.label, deficit: Math.round((1 - first.score) * 1000) / 1000,
      missing: first.missing || [], action: options[0] || null, options: options
    };
  }
  U.Planner = { OPERATORS: OPERATORS, nextAction: nextAction };
})(typeof window !== "undefined" ? window : globalThis);

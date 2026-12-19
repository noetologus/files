/* Universal chart basis.
   A model does not need to know how a chart is drawn. It declares which basis
   views are valid for its data; the planner/runtime emits those view shapes and
   the renderer dispatches by type. New charts are registered here once. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var DEFINITIONS = [
    { id: "line", label: "Line", family: "timeseries", renderer: "svg", accepts: "series", note: "Ordered values over time." },
    { id: "stacked", label: "Stacked", family: "composition", renderer: "svg", accepts: "series", note: "How components build a total." },
    { id: "radar", label: "Radar", family: "snapshot", renderer: "svg", accepts: "axes", note: "Several criteria at one cursor." },
    { id: "bar", label: "Bar", family: "snapshot", renderer: "svg", accepts: "series", note: "Current value per output." },
    { id: "scatter", label: "Scatter", family: "relation", renderer: "canvas", accepts: "points", note: "Joint distribution of two outputs." },
    { id: "heatmap", label: "Heatmap", family: "matrix", renderer: "svg", accepts: "matrix", note: "Intensity across outputs and time." },
    { id: "histogram", label: "Histogram", family: "distribution", renderer: "svg", accepts: "bins", note: "Distribution of one output." },
    { id: "area", label: "Area", family: "timeseries", renderer: "svg", accepts: "series", note: "Filled ordered series." },
    { id: "parallel", label: "Parallel", family: "multivariate", renderer: "svg", accepts: "rows", note: "All variables in one view; one line per solved sample." }
  ];
  var byId = {};
  DEFINITIONS.forEach(function (d) { byId[d.id] = d; });

  U.ChartBasis = {
    definitions: DEFINITIONS,
    byId: byId,
    supports: function (type) { return !!byId[type]; },
    renderer: function (type) { return byId[type] ? byId[type].renderer : "canvas"; },
    label: function (type) { return byId[type] ? byId[type].label : type; },
    forFamily: function (family) {
      if (family === "sim" || family === "data") return ["line", "stacked", "radar", "bar", "scatter", "heatmap", "histogram"];
      if (family === "synthesis") return ["line", "heatmap", "parallel"];
      return ["line", "scatter", "histogram", "heatmap"];
    }
  };
})(window);

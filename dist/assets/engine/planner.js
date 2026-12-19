/* Visualization Planner.
   Receives a model + analysis and returns a VisualPlan with a primary view,
   secondary views, reasons, assumptions and confidence. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var FAMILY_LABEL = {
    explicit: "Explicit function z = f(x,y)",
    parametric: "Parametric surface / curve",
    implicit2d: "Implicit curve F(x,y)=0",
    implicit3d: "Implicit surface F(x,y,z)=0",
    vector: "Vector field",
    ode: "Dynamical system (ODE)",
    map: "Iterative map",
    optimization: "Optimization landscape",
    probability: "Probability / statistics",
    matrix: "Matrix / linear operator",
    graph: "Graph / network",
    regression: "Regression / data",
    data: "Data series",
    sim: "Simulation scenario",
    synthesis: "Synthesized equation bank"
  };

  function v(type, title, why, priority, extra) {
    return Object.assign({ type: type, title: title, why: why, priority: priority || 1 }, extra || {});
  }

  function plan(model, analysis) {
    var f = analysis.family;
    var primary = null, secondary = [], warnings = [], explanation = [];
    var stateCount = (analysis.state || []).length;

    if (f === "explicit") {
      primary = v("surface3d", "Function surface", "Two independent coordinates x and y with one scalar output z. A height field is the canonical, unambiguous representation.", 1);
      secondary = [
        v("contour2d", "Level sets", "Contours expose extrema, saddles and level structure that a shaded surface can hide.", 0.9),
        v("slice2d", "1D slice", "A slice isolates how z changes along one coordinate while the other is fixed.", 0.7)
      ];
      explanation = ["The model has two independent variables (x, y) and one dependent output z.", "The output is a scalar function of position, so z is mapped to height.", "Contours and a slice are added because shading alone is not a measurement."];
    } else if (f === "parametric") {
      var curve = model.curve === true;
      primary = v(curve ? "curve3d" : "mesh3d", curve ? "Space curve" : "Parametric surface",
        curve ? "A single parameter t defines a curve in 3D." : "x(u,v), y(u,v), z(u,v) define a surface directly; no implicit solve is needed.", 1);
      secondary = [
        v("projection2d", "Coordinate projections", "Projections onto XY, XZ and YZ reveal the parameterization and symmetry.", 0.8)
      ];
      explanation = [curve ? "The model is a one-parameter curve." : "The model is a two-parameter surface.", "The geometry is built directly from the parameter equations.", "Projections are added to make the parameterization legible."];
    } else if (f === "implicit2d") {
      primary = v("contour2d", "Zero level set", "F(x,y)=0 defines the object as a level set; the zero contour is the mathematically correct representation.", 1);
      secondary = [
        v("surface3d", "F as a height field", "Rendering F as a surface shows sign regions and where the zero crossing occurs.", 0.85)
      ];
      explanation = ["The model is an implicit relation F(x,y)=0.", "The object is the zero level set, so a contour extractor is used.", "The height field is added as context, not as the primary object."];
    } else if (f === "implicit3d") {
      primary = v("isosurface3d", "Isosurface F=0", "F(x,y,z)=0 is a surface in 3D; an isosurface extractor is the correct visualizer.", 1);
      secondary = [
        v("slice2d", "Plane slice", "A slice through the volume reveals the interior and the sign change.", 0.8)
      ];
      explanation = ["The model is an implicit relation in three variables.", "The object is the zero isosurface.", "A plane slice is added to expose the interior."];
    } else if (f === "vector") {
      primary = v("vector3d", "Vector field + magnitude", "Two components define a planar vector field. Magnitude is lifted to height and direction is shown with arrows.", 1);
      secondary = [
        v("field2d", "Arrow field & streamlines", "A flat field with streamlines is the clearest way to read direction and flow.", 0.95),
        v("heatmap2d", "Magnitude map", "A magnitude heatmap shows where the field is strong or weak.", 0.7)
      ];
      explanation = ["The model returns two components (Fx, Fy).", "Direction is encoded by arrows, magnitude by height and colour.", "Streamlines and a magnitude map are added because arrows alone are sparse."];
    } else if (f === "ode") {
      if (stateCount >= 3) {
        primary = v("trajectory3d", "3D trajectory", "The system has three state variables; the trajectory lives in 3D phase space.", 1);
        secondary = [v("timeseries", "State vs time", "Time series show transient behaviour and settling.", 0.95), v("phase2d", "Phase projection", "A 2D projection makes the attractor readable.", 0.8)];
      } else {
        primary = v("phase2d", "Phase portrait", "Two state variables define a phase plane; trajectories and the vector field are the canonical view.", 1);
        secondary = [v("timeseries", "State vs time", "Time series show damping, oscillation and steady state.", 0.95), v("field2d", "Direction field", "The direction field shows the flow everywhere, not only on one trajectory.", 0.75)];
      }
      explanation = ["The model is a system of ODEs integrated with RK4.", stateCount >= 3 ? "Three state variables are mapped to a 3D trajectory." : "Two state variables are mapped to a phase plane.", "A time series is added to separate transient from steady behaviour."];
    } else if (f === "map") {
      primary = v("bifurcation2d", "Bifurcation diagram", "Sweeping the control parameter exposes period doubling and chaos.", 1);
      secondary = [v("cobweb2d", "Cobweb plot", "The cobweb shows the iteration geometrically against y=x.", 0.9), v("timeseries", "Iterate sequence", "The sequence shows convergence, cycles or chaos over time.", 0.85)];
      explanation = ["The model is a discrete iteration x_{n+1}=f(x_n).", "The bifurcation diagram is the primary because it reveals the global parameter behaviour.", "The cobweb and the sequence are added for local explanation."];
    } else if (f === "optimization") {
      primary = v("landscape3d", "Objective landscape", "The objective is a scalar function of two variables; the surface shows the optimisation landscape.", 1);
      secondary = [v("contour2d", "Contours + path", "Contours with the descent path show convergence and local minima.", 0.95), v("convergence", "Convergence", "The objective value per iteration shows whether the method converges.", 0.8)];
      explanation = ["The model is an optimisation problem over two variables.", "The objective surface is the primary landscape.", "The contour view carries the optimisation path and the convergence plot."];
    } else if (f === "probability") {
      var bivar = (model.dimension === 2);
      primary = v(bivar ? "density3d" : "density2d", bivar ? "Joint density surface" : "Probability density", bivar ? "A bivariate distribution is a density over two variables; a surface is the natural view." : "A univariate distribution is a density over one variable.", 1);
      secondary = [v("histogram", "Sample histogram", "Samples make the distribution concrete and expose Monte Carlo noise.", 0.9), v("samples", "Sample cloud", "A sample cloud shows spread, tails and correlation.", 0.75)];
      explanation = ["The model is probabilistic.", bivar ? "Two random variables produce a joint density surface." : "One random variable produces a density curve.", "Histogram and samples are added to separate the theoretical density from a finite sample."];
    } else if (f === "matrix") {
      primary = v("transform2d", "Matrix as a transformation", "A 2x2 matrix acts on the plane; showing the unit circle mapped to an ellipse is the correct geometric view.", 1);
      secondary = [v("heatmap2d", "Matrix heatmap", "The heatmap shows the operator's entries and scale.", 0.8), v("spectrum", "Eigenvalues", "The eigenvalue spectrum explains stretch, rotation and stability.", 0.9)];
      explanation = ["The model is a linear operator on R^2.", "The unit circle is transformed to expose the geometry of the map.", "The heatmap and spectrum explain the entries and eigenstructure."];
    } else if (f === "graph") {
      primary = v("graph2d", "Network layout", "A graph is a set of nodes and edges; a force-directed layout reveals structure.", 1);
      secondary = [v("heatmap2d", "Adjacency / weights", "The adjacency matrix shows connectivity independently of layout.", 0.8), v("centrality", "Centrality", "Centrality ranks nodes by structural importance.", 0.75)];
      explanation = ["The model is a graph.", "A force-directed layout is the primary structural view.", "Adjacency and centrality are added because layout alone can mislead."];
    } else if (f === "sim") {
      primary = v("line", "Scenario over time", "The model is a set of named outputs over a time-like cursor; a multi-series line chart is the canonical reading.", 1);
      secondary = [
        v("stacked", "Structure / composition", "A stacked area shows how the active scales compose the total instead of hiding the mix behind one line.", 0.95),
        v("radar", "Snapshot across scales", "A radar compares the current snapshot with the baseline across several criteria at once.", 0.9),
        v("bar", "Current values", "A bar snapshot makes the value at the cursor concrete.", 0.8),
        v("scatter", "Cross-scale relation", "A scatter of two outputs exposes correlation and operating regimes.", 0.7)
      ];
      explanation = ["The model exposes named outputs over a time-like cursor.", "The line view is the primary because it preserves the order of the scenario.", "Stacked, radar and bar views are added because a single line cannot show composition, a multi-criteria snapshot and current values at the same time."];
    } else if (f === "data") {
      primary = v("line", "Data series", "The model is a numeric series; a line view preserves order, scale and missing samples.", 0.9);
      secondary = [v("scatter", "Scatter", "A scatter shows the joint distribution and outliers without implying continuity.", 0.7)];
      explanation = ["The model is a data-driven series, not a symbolic function.", "A line view is the primary because the x order is meaningful.", "A scatter is added to expose outliers and gaps."];
    } else if (f === "synthesis") {
      primary = v("surface3d", "Synthesized solution surface", "The bank defines two sampled axes and a solved output. The surface is the canonical view of the solved system.", 1);
      secondary = [
        v("heatmap2d", "Solution heatmap", "A heatmap shows the output without perspective distortion and makes invalid solver regions visible.", 0.95),
        v("contour2d", "Level sets", "Level sets expose where the solved output crosses a threshold.", 0.85),
        v("parallel", "Parallel coordinates", "Parallel coordinates keep all solved variables visible when more than three symbols are present.", 0.75)
      ];
      explanation = ["The model is a deterministic equation bank, not a single closed-form expression.", "Explicit assignments are evaluated in dependency order; the remaining square system is solved with damped Newton.", "The surface is sampled on a finite grid; failed or constraint-rejected points are reported as holes."];
    } else if (f === "regression") {
      primary = v("scatter2d", "Observations + fit", "The model is a relation between observed x and y; a scatter with a fitted line is canonical.", 1);
      secondary = [v("residuals", "Residuals", "Residuals reveal bias and heteroscedasticity that R² hides.", 0.9)];
      explanation = ["The model is a regression over observed data.", "The scatter and fit are the primary view.", "Residuals are added as the diagnostic view."];
    } else {
      primary = v("line2d", "Data series", "The model is a numeric series; a line chart is the safe fallback.", 0.6);
      warnings.push("No specialised visualizer matched this family; a generic data view is used.");
      explanation = ["The family is not in the specialised support matrix.", "A generic line view is used and explicitly marked as a fallback."];
    }

    var confidence = analysis.confidence != null ? analysis.confidence : 0.8;
    if (warnings.length) confidence = Math.min(confidence, 0.55);

    return {
      planId: "plan-" + model.id,
      modelId: model.id,
      modelVersion: model.version || "1.0",
      family: f,
      familyLabel: FAMILY_LABEL[f] || f,
      primary: primary,
      secondary: secondary,
      candidates: [primary].concat(secondary),
      assumptions: analysis.assumptions || [],
      warnings: warnings.concat(analysis.warnings || []),
      confidence: Math.max(0.3, Math.min(0.99, confidence)),
      explanation: explanation,
      layout: primary.type.indexOf("3d") >= 0 || ["mesh3d", "trajectory3d", "isosurface3d", "landscape3d", "vector3d", "density3d"].indexOf(primary.type) >= 0 ? "stage-left" : "stage-full",
      camera: primary.type === "line" || primary.type === "stacked" || primary.type === "radar" ? null : { autoRotate: true, yaw: -0.6, pitch: 0.95 },
      performance: { mode: "immediate", budgetMs: 60 }
    };
  }

  U.Planner = { plan: plan, FAMILY_LABEL: FAMILY_LABEL };
})(window);

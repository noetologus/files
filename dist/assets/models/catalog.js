/* U3VE model catalog. Each entry is a declarative mathematical model.
   The analysis layer discovers variables, ranges and controls; the runtime
   executes the family; the planner chooses the views. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var FAMILIES = [
    { id: "explicit", label: "Functions & surfaces", glyph: "◈", note: "z = f(x,y)" },
    { id: "parametric", label: "Geometry & parametric", glyph: "◉", note: "x(u,v), y(u,v), z(u,v)" },
    { id: "implicit2d", label: "Implicit curves", glyph: "◇", note: "F(x,y) = 0" },
    { id: "implicit3d", label: "Implicit surfaces", glyph: "⬡", note: "F(x,y,z) = 0" },
    { id: "vector", label: "Vector fields", glyph: "↗", note: "F(x,y)" },
    { id: "ode", label: "Dynamical systems", glyph: "∿", note: "dx/dt = f(x,t)" },
    { id: "map", label: "Iterative maps", glyph: "⋰", note: "xₙ₊₁ = f(xₙ)" },
    { id: "optimization", label: "Optimization", glyph: "⌄", note: "min f(x,y)" },
    { id: "probability", label: "Probability", glyph: "◒", note: "p(x), p(x,y)" },
    { id: "matrix", label: "Linear algebra", glyph: "▦", note: "A : R² → R²" },
    { id: "graph", label: "Graphs & networks", glyph: "⬢", note: "G = (V,E)" },
    { id: "regression", label: "Regression", glyph: "⟋", note: "y = a + bx + ε" },
    { id: "data", label: "Data series", glyph: "▤", note: "x, y · imported CSV" },
    { id: "sim", label: "Simulation scenarios", glyph: "∿", note: "outputs(t) · drivers · snapshot" },
    { id: "synthesis", label: "Equation-bank synthesis", glyph: "∑", note: "fragments → system → solved model" }
  ];

  function P(label, min, max, step, value, unit, group, priority) {
    return { label: label, min: min, max: max, step: step, value: value, unit: unit || "", group: group || "Parameters", priority: priority };
  }

  var MODELS = [
    /* ---------------- explicit ---------------- */
    {
      id: "explicit-wave", family: "explicit", title: "Interference wave",
      description: "A tunable trigonometric surface: amplitude a and linear tilt b.",
      formulaText: "z = a·sin(x)·cos(y) + b·x",
      exprs: { z: "a*sin(x)*cos(y)+b*x" }, domain: { x: [-5, 5], y: [-5, 5] },
      params: { a: P("Amplitude a", 0.1, 3, 0.05, 1, "", "Geometry", 0.9), b: P("Tilt b", -1, 1, 0.02, 0.2, "", "Geometry", 0.7) },
      fixtures: [{ vars: { x: 0, y: 0 }, expected: 0, tolerance: 1e-9 }],
      sources: ["Elementary analysis"]
    },
    {
      id: "explicit-sinc", family: "explicit", title: "Sinc surface",
      description: "The radial sinc function, with a removable singularity at the origin.",
      formulaText: "z = sin(√(x²+y²)) / √(x²+y²)",
      exprs: { z: "sin(sqrt(x^2+y^2)+1e-9)/(sqrt(x^2+y^2)+1e-9)" }, domain: { x: [-10, 10], y: [-10, 10] },
      params: {}, fixtures: [{ vars: { x: 0, y: 0 }, expected: 1, tolerance: 1e-6 }], sources: ["Signal analysis"]
    },
    {
      id: "explicit-saddle", family: "explicit", title: "Hyperbolic saddle",
      description: "A canonical saddle: one stable and one unstable direction.",
      formulaText: "z = x² − y²",
      exprs: { z: "x^2-y^2" }, domain: { x: [-3, 3], y: [-3, 3] },
      params: {}, fixtures: [{ vars: { x: 1, y: 1 }, expected: 0, tolerance: 1e-9 }, { vars: { x: 2, y: 1 }, expected: 3, tolerance: 1e-9 }], sources: ["Calculus"]
    },
    {
      id: "explicit-gaussian", family: "explicit", title: "Gaussian bump",
      description: "An anisotropic-free Gaussian with amplitude a and width b.",
      formulaText: "z = a·exp(−b·(x²+y²))",
      exprs: { z: "a*exp(-b*(x^2+y^2))" }, domain: { x: [-3, 3], y: [-3, 3] },
      params: { a: P("Amplitude a", 0.1, 3, 0.05, 1, "", "Geometry", 0.9), b: P("Width b", 0.05, 2, 0.01, 0.5, "", "Geometry", 0.8) },
      fixtures: [{ vars: { x: 0, y: 0 }, expected: 1, tolerance: 1e-9 }], sources: ["Probability theory"]
    },
    {
      id: "explicit-product", family: "explicit", title: "Product surface",
      description: "The simplest bilinear surface z = x·y.",
      formulaText: "z = x·y",
      exprs: { z: "x*y" }, domain: { x: [-3, 3], y: [-3, 3] }, params: {},
      fixtures: [{ vars: { x: 2, y: 3 }, expected: 6, tolerance: 1e-9 }], sources: ["Algebra"]
    },
    {
      id: "explicit-ripple", family: "explicit", title: "Radial ripple",
      description: "Concentric waves with tunable amplitude and frequency.",
      formulaText: "z = a·sin(b·√(x²+y²))",
      exprs: { z: "a*sin(b*sqrt(x^2+y^2))" }, domain: { x: [-6, 6], y: [-6, 6] },
      params: { a: P("Amplitude a", 0.1, 2, 0.05, 1, "", "Geometry", 0.9), b: P("Frequency b", 0.2, 4, 0.05, 1.5, "", "Geometry", 0.85) },
      fixtures: [{ vars: { x: 0, y: 0 }, expected: 0, tolerance: 1e-9 }], sources: ["Wave physics"]
    },

    /* ---------------- parametric ---------------- */
    {
      id: "param-sphere", family: "parametric", title: "Sphere",
      description: "A sphere parameterised by polar and azimuthal angles.",
      formulaText: "x=R·sin(u)cos(v), y=R·sin(u)sin(v), z=R·cos(u)",
      exprs: { x: "R*sin(u)*cos(v)", y: "R*sin(u)*sin(v)", z: "R*cos(u)" },
      domain: { u: [0, Math.PI], v: [0, Math.PI * 2] },
      params: { R: P("Radius R", 0.5, 2, 0.01, 1, "", "Geometry", 0.95) }, sources: ["Analytic geometry"]
    },
    {
      id: "param-torus", family: "parametric", title: "Torus",
      description: "A torus with major radius R and tube radius r.",
      formulaText: "x=(R+r·cos v)cos u, y=(R+r·cos v)sin u, z=r·sin v",
      exprs: { x: "(R+r*cos(v))*cos(u)", y: "(R+r*cos(v))*sin(u)", z: "r*sin(v)" },
      domain: { u: [0, Math.PI * 2], v: [0, Math.PI * 2] },
      params: { R: P("Major radius R", 1, 2.5, 0.01, 1.7, "", "Geometry", 0.9), r: P("Tube radius r", 0.2, 0.9, 0.01, 0.55, "", "Geometry", 0.9) },
      sources: ["Analytic geometry"]
    },
    {
      id: "param-helix", family: "parametric", title: "Helix", curve: true,
      description: "A space curve with radius a and pitch b.",
      formulaText: "x=a·cos t, y=a·sin t, z=b·t",
      exprs: { x: "a*cos(t)", y: "a*sin(t)", z: "b*t" }, domain: { t: [0, Math.PI * 6] },
      params: { a: P("Radius a", 0.2, 2, 0.01, 1, "", "Geometry", 0.9), b: P("Pitch b", 0.05, 1, 0.01, 0.25, "", "Geometry", 0.8) },
      sources: ["Differential geometry"]
    },
    {
      id: "param-mobius", family: "parametric", title: "Möbius strip",
      description: "A non-orientable surface with a half twist.",
      formulaText: "x=(1+v/2·cos(u/2))cos u, y=(1+v/2·cos(u/2))sin u, z=v/2·sin(u/2)",
      exprs: { x: "(1+v/2*cos(u/2))*cos(u)", y: "(1+v/2*cos(u/2))*sin(u)", z: "v/2*sin(u/2)" },
      domain: { u: [0, Math.PI * 2], v: [-1, 1] }, params: {}, sources: ["Topology"]
    },
    {
      id: "param-trefoil", family: "parametric", title: "Trefoil knot", curve: true,
      description: "A knotted space curve.",
      formulaText: "x=sin t+2sin 2t, y=cos t−2cos 2t, z=−sin 3t",
      exprs: { x: "sin(t)+2*sin(2*t)", y: "cos(t)-2*cos(2*t)", z: "-sin(3*t)" },
      domain: { t: [0, Math.PI * 2] }, params: {}, sources: ["Knot theory"]
    },

    /* ---------------- implicit 2D ---------------- */
    {
      id: "imp-circle", family: "implicit2d", title: "Circle",
      description: "The implicit circle x²+y²=r².",
      formulaText: "x² + y² − r² = 0",
      exprs: { F: "x^2+y^2-r^2" }, domain: { x: [-3, 3], y: [-3, 3] },
      params: { r: P("Radius r", 0.5, 2.5, 0.01, 1.4, "", "Geometry", 0.95) }, sources: ["Analytic geometry"]
    },
    {
      id: "imp-ellipse", family: "implicit2d", title: "Ellipse",
      description: "An ellipse with semi-axes a and b.",
      formulaText: "x²/a² + y²/b² − 1 = 0",
      exprs: { F: "x^2/a^2+y^2/b^2-1" }, domain: { x: [-3, 3], y: [-3, 3] },
      params: { a: P("Semi-axis a", 0.5, 2.5, 0.01, 1.6, "", "Geometry", 0.9), b: P("Semi-axis b", 0.5, 2.5, 0.01, 1.0, "", "Geometry", 0.9) },
      sources: ["Analytic geometry"]
    },
    {
      id: "imp-lemniscate", family: "implicit2d", title: "Lemniscate",
      description: "A figure-eight curve.",
      formulaText: "(x²+y²)² − a²(x²−y²) = 0",
      exprs: { F: "(x^2+y^2)^2-a^2*(x^2-y^2)" }, domain: { x: [-2, 2], y: [-2, 2] },
      params: { a: P("Scale a", 0.4, 2, 0.01, 1.1, "", "Geometry", 0.9) }, sources: ["Algebraic curves"]
    },
    {
      id: "imp-heart", family: "implicit2d", title: "Heart curve",
      description: "The classical implicit heart.",
      formulaText: "(x²+y²−1)³ − x²y³ = 0",
      exprs: { F: "(x^2+y^2-1)^3-x^2*y^3" }, domain: { x: [-1.6, 1.6], y: [-1.6, 1.6] }, params: {}, sources: ["Algebraic curves"]
    },

    /* ---------------- implicit 3D ---------------- */
    {
      id: "imp3-sphere", family: "implicit3d", title: "Implicit sphere",
      description: "The zero isosurface of x²+y²+z²−r².",
      formulaText: "x² + y² + z² − r² = 0",
      exprs: { F: "x^2+y^2+z^2-r^2" }, domain: { x: [-2, 2], y: [-2, 2], z: [-2, 2] }, resolution: 24,
      params: { r: P("Radius r", 0.5, 1.8, 0.01, 1.2, "", "Geometry", 0.95) }, sources: ["Analytic geometry"]
    },
    {
      id: "imp3-torus", family: "implicit3d", title: "Implicit torus",
      description: "A torus as a quartic isosurface.",
      formulaText: "(x²+y²+z²+R²−r²)² − 4R²(x²+y²) = 0",
      exprs: { F: "(x^2+y^2+z^2+R^2-r^2)^2-4*R^2*(x^2+y^2)" },
      domain: { x: [-2, 2], y: [-2, 2], z: [-1.5, 1.5] }, resolution: 24,
      params: { R: P("Major R", 0.6, 1.4, 0.01, 1, "", "Geometry", 0.9), r: P("Tube r", 0.15, 0.55, 0.01, 0.35, "", "Geometry", 0.9) },
      sources: ["Algebraic surfaces"]
    },
    {
      id: "imp3-gyroid", family: "implicit3d", title: "Gyroid",
      description: "A triply periodic minimal surface.",
      formulaText: "sin(ax)cos(ay)+sin(ay)cos(az)+sin(az)cos(ax)=0",
      exprs: { F: "sin(a*x)*cos(a*y)+sin(a*y)*cos(a*z)+sin(a*z)*cos(a*x)" },
      domain: { x: [-3.14, 3.14], y: [-3.14, 3.14], z: [-3.14, 3.14] }, resolution: 22,
      params: { a: P("Frequency a", 0.6, 2.2, 0.01, 1.2, "", "Geometry", 0.9) },
      sources: ["Minimal surfaces"]
    },

    /* ---------------- vector fields ---------------- */
    {
      id: "vec-radial", family: "vector", title: "Radial field",
      description: "A source field F = (x, y).",
      formulaText: "Fx = x, Fy = y",
      exprs: { fx: "x", fy: "y" }, domain: { x: [-3, 3], y: [-3, 3] }, params: {}, sources: ["Vector calculus"]
    },
    {
      id: "vec-vortex", family: "vector", title: "Vortex field",
      description: "A rotational field F = (−y, x).",
      formulaText: "Fx = −y, Fy = x",
      exprs: { fx: "-y", fy: "x" }, domain: { x: [-3, 3], y: [-3, 3] }, params: {}, sources: ["Vector calculus"]
    },
    {
      id: "vec-saddle", family: "vector", title: "Saddle field",
      description: "A hyperbolic field F = (x, −y).",
      formulaText: "Fx = x, Fy = −y",
      exprs: { fx: "x", fy: "-y" }, domain: { x: [-3, 3], y: [-3, 3] }, params: {}, sources: ["Dynamical systems"]
    },

    /* ---------------- ODE ---------------- */
    {
      id: "ode-harmonic", family: "ode", title: "Harmonic oscillator",
      description: "A conservative oscillator with tunable frequency.",
      formulaText: "ẋ = y, ẏ = −ω²x",
      exprs: { dx: "y", dy: "-omega^2*x" }, state: ["x", "y"],
      domain: { t: [0, 20] },
      params: {
        omega: P("Frequency ω", 0.3, 3, 0.01, 1, "rad/s", "Dynamics", 0.9),
        x0: P("Initial x", -2, 2, 0.01, 1, "", "Initial state", 0.8), y0: P("Initial y", -2, 2, 0.01, 0, "", "Initial state", 0.7),
        tmax: P("Time horizon", 2, 60, 1, 20, "s", "Integration", 0.6), dt: P("Step dt", 0.002, 0.05, 0.001, 0.01, "s", "Integration", 0.4)
      },
      observables: [{ label: "Energy", expr: "0.5*(y^2+omega^2*x^2)", dec: 3 }],
      sources: ["Classical mechanics"]
    },
    {
      id: "ode-damped", family: "ode", title: "Damped oscillator",
      description: "A damped oscillator with damping ratio ζ.",
      formulaText: "ẋ = y, ẏ = −2ζωy − ω²x",
      exprs: { dx: "y", dy: "-2*zeta*omega*y-omega^2*x" }, state: ["x", "y"],
      domain: { t: [0, 30] },
      params: {
        omega: P("Frequency ω", 0.3, 3, 0.01, 1, "rad/s", "Dynamics", 0.85),
        zeta: P("Damping ζ", 0.01, 1, 0.01, 0.12, "", "Dynamics", 0.95),
        x0: P("Initial x", -2, 2, 0.01, 1, "", "Initial state", 0.8), y0: P("Initial y", -2, 2, 0.01, 0, "", "Initial state", 0.7),
        tmax: P("Time horizon", 2, 60, 1, 30, "s", "Integration", 0.6), dt: P("Step dt", 0.002, 0.05, 0.001, 0.01, "s", "Integration", 0.4)
      },
      observables: [{ label: "Final amplitude", expr: "hypot(x,y)", dec: 3 }],
      sources: ["Classical mechanics"]
    },
    {
      id: "ode-lorenz", family: "ode", title: "Lorenz attractor",
      description: "The Lorenz system: deterministic chaos in three dimensions.",
      formulaText: "ẋ=σ(y−x), ẏ=x(ρ−z)−y, ż=xy−βz",
      exprs: { dx: "sigma*(y-x)", dy: "x*(rho-z)-y", dz: "x*y-beta*z" }, state: ["x", "y", "z"],
      domain: { t: [0, 40] },
      params: {
        sigma: P("σ", 1, 20, 0.1, 10, "", "Dynamics", 0.85),
        rho: P("ρ", 5, 50, 0.1, 28, "", "Dynamics", 0.95),
        beta: P("β", 0.5, 5, 0.05, 2.667, "", "Dynamics", 0.8),
        x0: P("Initial x", -15, 15, 0.1, 0.1, "", "Initial state", 0.7), y0: P("Initial y", -15, 15, 0.1, 0, "", "Initial state", 0.6), z0: P("Initial z", -5, 30, 0.1, 0, "", "Initial state", 0.6),
        tmax: P("Time horizon", 5, 60, 1, 35, "s", "Integration", 0.5), dt: P("Step dt", 0.001, 0.02, 0.001, 0.005, "s", "Integration", 0.35)
      },
      sources: ["Lorenz (1963)"]
    },
    {
      id: "ode-pendulum", family: "ode", title: "Damped pendulum",
      description: "A nonlinear pendulum with damping.",
      formulaText: "ẋ = y, ẏ = −sin(x) − d·y",
      exprs: { dx: "y", dy: "-sin(x)-d*y" }, state: ["x", "y"],
      domain: { t: [0, 30] },
      params: {
        d: P("Damping d", 0, 1, 0.01, 0.1, "", "Dynamics", 0.95),
        x0: P("Initial angle", -3.14, 3.14, 0.01, 2.4, "rad", "Initial state", 0.85), y0: P("Initial velocity", -2, 2, 0.01, 0, "", "Initial state", 0.7),
        tmax: P("Time horizon", 2, 60, 1, 30, "s", "Integration", 0.6), dt: P("Step dt", 0.002, 0.05, 0.001, 0.01, "s", "Integration", 0.4)
      },
      sources: ["Nonlinear dynamics"]
    },

    /* ---------------- map ---------------- */
    {
      id: "map-logistic", family: "map", title: "Logistic map",
      description: "The route to chaos in xₙ₊₁ = r·xₙ(1−xₙ).",
      formulaText: "xₙ₊₁ = r·xₙ·(1−xₙ)",
      exprs: { map: "r*x*(1-x)" }, state: ["x"], mapType: "logistic",
      domain: { x: [0, 1], n: [0, 120] }, bifurcation: [2.4, 4], bifurcationSamples: 520,
      params: {
        r: P("Control r", 2.4, 4, 0.001, 3.7, "", "Map", 0.95),
        x0: P("Initial x₀", 0.01, 0.99, 0.01, 0.4, "", "Initial state", 0.8),
        n: { label: "Iterations n", min: 10, max: 300, step: 1, value: 80, unit: "", group: "Map", priority: 0.6, dataType: "integer" }
      },
      sources: ["May (1976)"]
    },

    /* ---------------- optimization ---------------- */
    {
      id: "opt-paraboloid", family: "optimization", title: "Paraboloid descent",
      description: "Gradient descent on a convex quadratic.",
      formulaText: "min f = x² + y²",
      exprs: { f: "x^2+y^2" }, domain: { x: [-3, 3], y: [-3, 3] },
      params: {
        x0: P("Start x", -3, 3, 0.01, -2.2, "", "Start", 0.85), y0: P("Start y", -3, 3, 0.01, 1.8, "", "Start", 0.85),
        lr: P("Step scale", 0.05, 1.5, 0.05, 1.0, "", "Algorithm", 0.9),
        iterations: { label: "Iterations", min: 5, max: 300, step: 1, value: 60, unit: "", group: "Algorithm", priority: 0.5, dataType: "integer" }
      },
      sources: ["Convex optimization"]
    },
    {
      id: "opt-rosenbrock", family: "optimization", title: "Rosenbrock valley",
      description: "The classic narrow, curved valley of the Rosenbrock function.",
      formulaText: "min f = (1−x)² + 100(y−x²)²",
      exprs: { f: "(1-x)^2+100*(y-x^2)^2" }, domain: { x: [-2, 2], y: [-1, 3] },
      params: {
        x0: P("Start x", -2, 2, 0.01, -1.2, "", "Start", 0.85), y0: P("Start y", -1, 3, 0.01, 1, "", "Start", 0.85),
        lr: P("Step scale", 0.05, 1.5, 0.05, 1.0, "", "Algorithm", 0.9),
        iterations: { label: "Iterations", min: 20, max: 600, step: 1, value: 220, unit: "", group: "Algorithm", priority: 0.5, dataType: "integer" }
      },
      sources: ["Rosenbrock (1960)"]
    },
    {
      id: "opt-constrained", family: "optimization", title: "Constrained quadratic",
      description: "A quadratic objective with a linear feasible half-plane.",
      formulaText: "min (x−1)²+(y−1)²  s.t.  x+y ≤ 1",
      exprs: { f: "(x-1)^2+(y-1)^2", constraint: "x+y-1" }, domain: { x: [-3, 3], y: [-3, 3] },
      params: {
        x0: P("Start x", -3, 3, 0.01, -1.8, "", "Start", 0.8), y0: P("Start y", -3, 3, 0.01, -1.8, "", "Start", 0.8),
        lr: P("Step scale", 0.05, 1.5, 0.05, 1.0, "", "Algorithm", 0.9),
        iterations: { label: "Iterations", min: 5, max: 300, step: 1, value: 80, unit: "", group: "Algorithm", priority: 0.5, dataType: "integer" }
      },
      sources: ["Constrained optimization"]
    },

    /* ---------------- probability ---------------- */
    {
      id: "prob-normal", family: "probability", title: "Normal distribution",
      description: "Gaussian density with location μ and scale σ.",
      formulaText: "p(x) = 1/(σ√(2π))·exp(−(x−μ)²/(2σ²))",
      distribution: "normal", independent: ["x"], domain: { x: [-6, 6] },
      params: { mu: P("Mean μ", -3, 3, 0.01, 0, "", "Distribution", 0.9), sigma: P("Std σ", 0.2, 3, 0.01, 1, "", "Distribution", 0.95) },
      sources: ["Probability theory"]
    },
    {
      id: "prob-mixture", family: "probability", title: "Gaussian mixture",
      description: "A two-component mixture with weight w.",
      formulaText: "p(x) = w·N(μ₁,σ₁) + (1−w)·N(μ₂,σ₂)",
      distribution: "mixture", independent: ["x"], domain: { x: [-7, 7] },
      params: {
        mu1: P("Mean μ₁", -4, 1, 0.01, -1.8, "", "Distribution", 0.85), sigma1: P("Std σ₁", 0.2, 2, 0.01, 0.6, "", "Distribution", 0.8),
        mu2: P("Mean μ₂", 0, 4, 0.01, 1.6, "", "Distribution", 0.85), sigma2: P("Std σ₂", 0.2, 2, 0.01, 0.9, "", "Distribution", 0.8),
        w: P("Weight w", 0.01, 0.99, 0.01, 0.45, "", "Distribution", 0.9)
      },
      sources: ["Mixture models"]
    },
    {
      id: "prob-bivariate", family: "probability", title: "Bivariate normal",
      description: "A correlated joint density over two variables.",
      formulaText: "p(x,y) = N(μ,Σ)",
      distribution: "bivariate", dimension: 2, independent: ["x", "y"], domain: { x: [-6, 6], y: [-6, 6] },
      params: {
        mux: P("Mean μx", -3, 3, 0.01, 0, "", "Distribution", 0.8), muy: P("Mean μy", -3, 3, 0.01, 0, "", "Distribution", 0.8),
        sx: P("Std σx", 0.2, 3, 0.01, 1, "", "Distribution", 0.85), sy: P("Std σy", 0.2, 3, 0.01, 1, "", "Distribution", 0.85),
        rho: P("Correlation ρ", -0.95, 0.95, 0.01, 0.5, "", "Distribution", 0.95)
      },
      sources: ["Multivariate statistics"]
    },

    /* ---------------- matrix ---------------- */
    {
      id: "matrix-transform", family: "matrix", title: "Linear operator on R²",
      description: "A 2×2 matrix acting on the unit circle and the plane.",
      formulaText: "A = [[a,b],[c,d]]",
      params: {
        a: P("a", -2, 2, 0.01, 1.2, "", "Matrix", 0.85), b: P("b", -2, 2, 0.01, 0.6, "", "Matrix", 0.85),
        c: P("c", -2, 2, 0.01, -0.4, "", "Matrix", 0.85), d: P("d", -2, 2, 0.01, 1.1, "", "Matrix", 0.85)
      },
      sources: ["Linear algebra"]
    },
    {
      id: "matrix-shear", family: "matrix", title: "Shear operator",
      description: "A shear matrix with tunable strength.",
      formulaText: "A = [[1,k],[0,1]]",
      params: { a: P("a", 1, 1, 1, 1, "", "Matrix", 0.4), b: P("Shear k", -2, 2, 0.01, 0.8, "", "Matrix", 0.95), c: P("c", 0, 0, 1, 0, "", "Matrix", 0.3), d: P("d", 1, 1, 1, 1, "", "Matrix", 0.4) },
      sources: ["Linear algebra"]
    },

    /* ---------------- graph ---------------- */
    {
      id: "graph-energy", family: "graph", title: "Energy system network",
      description: "A small weighted network of energy-system assets.",
      data: {
        nodes: [
          { id: "wind", label: "Wind", group: 1 }, { id: "solar", label: "Solar", group: 1 },
          { id: "grid", label: "Grid", group: 2 }, { id: "storage", label: "Storage", group: 2 },
          { id: "h2", label: "Electrolyser", group: 3 }, { id: "industry", label: "Industry", group: 4 },
          { id: "heat", label: "Heat", group: 4 }, { id: "gas", label: "Gas", group: 4 },
          { id: "market", label: "Market", group: 5 }, { id: "demand", label: "Demand", group: 5 }
        ],
        edges: [
          { source: "wind", target: "grid", weight: 5 }, { source: "solar", target: "grid", weight: 4 },
          { source: "grid", target: "storage", weight: 3 }, { source: "storage", target: "grid", weight: 3 },
          { source: "grid", target: "h2", weight: 2 }, { source: "h2", target: "industry", weight: 2 },
          { source: "grid", target: "heat", weight: 2 }, { source: "gas", target: "heat", weight: 3 },
          { source: "gas", target: "industry", weight: 3 }, { source: "grid", target: "market", weight: 5 },
          { source: "market", target: "demand", weight: 5 }, { source: "industry", target: "demand", weight: 2 }
        ]
      },
      sources: ["Energy systems"]
    },
    {
      id: "graph-dependency", family: "graph", title: "U3VE pipeline graph",
      description: "The dependency graph of the U3VE processing pipeline.",
      data: {
        nodes: [
          { id: "atlas", label: "Atlas", group: 1 }, { id: "parser", label: "Parser", group: 2 },
          { id: "analysis", label: "Analysis", group: 2 }, { id: "planner", label: "Planner", group: 3 },
          { id: "controls", label: "Controls", group: 3 }, { id: "spec", label: "SceneSpec", group: 4 },
          { id: "compiler", label: "Compiler", group: 4 }, { id: "renderer", label: "Renderer", group: 5 },
          { id: "validator", label: "Validator", group: 5 }, { id: "experiment", label: "Experiment", group: 6 }
        ],
        edges: [
          { source: "atlas", target: "parser", weight: 1 }, { source: "parser", target: "analysis", weight: 1 },
          { source: "analysis", target: "planner", weight: 1 }, { source: "analysis", target: "controls", weight: 1 },
          { source: "planner", target: "spec", weight: 1 }, { source: "controls", target: "spec", weight: 1 },
          { source: "spec", target: "compiler", weight: 1 }, { source: "compiler", target: "renderer", weight: 1 },
          { source: "renderer", target: "validator", weight: 1 }, { source: "validator", target: "experiment", weight: 1 }
        ]
      },
      directed: true, sources: ["U3VE architecture"]
    },
    {
      id: "graph-flow", family: "graph", title: "Flow network",
      description: "A directed supply network with capacities.",
      data: {
        nodes: [
          { id: "source", label: "Supply", group: 1 }, { id: "n1", label: "Node 1", group: 2 },
          { id: "n2", label: "Node 2", group: 2 }, { id: "n3", label: "Node 3", group: 3 },
          { id: "n4", label: "Node 4", group: 3 }, { id: "sink", label: "Sink", group: 4 }
        ],
        edges: [
          { source: "source", target: "n1", weight: 8, flow: 6 }, { source: "source", target: "n2", weight: 6, flow: 4 },
          { source: "n1", target: "n3", weight: 6, flow: 5 }, { source: "n2", target: "n3", weight: 4, flow: 2 },
          { source: "n2", target: "n4", weight: 4, flow: 2 }, { source: "n3", target: "sink", weight: 7, flow: 6 },
          { source: "n4", target: "sink", weight: 4, flow: 2 }
        ]
      },
      directed: true, sources: ["Network flow"]
    },

    /* ---------------- regression ---------------- */
    {
      id: "reg-linear", family: "regression", title: "Linear regression",
      description: "Least-squares fit to noisy observations.",
      data: {
        points: [
          { x: 0.5, y: 2.1 }, { x: 1.0, y: 3.0 }, { x: 1.5, y: 5.2 }, { x: 2.0, y: 5.8 },
          { x: 2.5, y: 7.4 }, { x: 3.0, y: 8.1 }, { x: 3.5, y: 10.2 }, { x: 4.0, y: 10.8 },
          { x: 4.5, y: 12.4 }, { x: 5.0, y: 13.1 }, { x: 5.5, y: 15.0 }, { x: 6.0, y: 15.6 }
        ]
      },
      independent: ["x"], sources: ["Least squares"]
    }
  ];

  var BY_ID = {};
  MODELS.forEach(function (m) { m.version = m.version || "1.0"; BY_ID[m.id] = m; });

  function inferFamily(m) {
    if (m.family) return m.family;
    if (m.synth) return "synthesis";
    if (m.sim) return "sim";
    var e = m.exprs || {};
    if (e.fx && e.fy) return "vector";
    if (e.dx || e.dy || e.dz) return "ode";
    if (e.map) return "map";
    if (e.F) return (m.domain && m.domain.z) || m.dimension === 3 ? "implicit3d" : "implicit2d";
    if (e.x && e.y && e.z) return "parametric";
    if (e.f) return "optimization";
    if (e.z) return "explicit";
    return m.data ? "data" : "explicit";
  }
  function normalizeData(data) {
    if (!data) return {};
    if (Array.isArray(data)) {
      if (!data.length) return { x: [], series: [] };
      if (typeof data[0] === "number") return { x: data.map(function (_, i) { return i; }), series: [{ label: "value", data: data.slice() }] };
      if (data[0] && data[0].x != null && data[0].y != null) {
        return { x: data.map(function (d) { return d.x; }), series: [{ label: "value", data: data.map(function (d) { return d.y; }) }] };
      }
      var keys = Object.keys(data[0]);
      var xk = keys[0], yk = keys[1] || keys[0];
      return { x: data.map(function (d) { return d[xk]; }), series: [{ label: yk, data: data.map(function (d) { return d[yk]; }) }] };
    }
    var out = {};
    Object.keys(data).forEach(function (k) { out[k] = data[k]; });
    if (!out.series && out.y) out.series = [{ label: out.yLabel || "value", data: out.y }];
    if (!out.x && Array.isArray(out.series) && out.series[0] && Array.isArray(out.series[0].data)) {
      out.x = out.series[0].data.map(function (_, i) { return i; });
    }
    return out;
  }
  function normalize(model) {
    if (!model || typeof model !== "object") throw new Error("ModelSpec must be an object");
    if (!model.id) throw new Error("ModelSpec needs an id");
    var m = {};
    Object.keys(model).forEach(function (k) { m[k] = model[k]; });
    m.id = String(model.id);
    m.title = m.title || m.id;
    m.family = inferFamily(m);
    m.params = Array.isArray(m.params) ? m.params.reduce(function (acc, p) {
      if (p && p.id) acc[p.id] = p; return acc;
    }, {}) : (m.params || {});
    m.exprs = m.exprs || {};
    if (m.formula && !m.exprs.z && !m.exprs.f && !m.exprs.F) {
      if (m.family === "optimization") m.exprs.f = m.formula;
      else if (m.family === "implicit2d" || m.family === "implicit3d") m.exprs.F = m.formula;
      else m.exprs.z = m.formula;
    }
    if (m.family === "data") m.data = normalizeData(m.data);
    if (m.family === "sim") {
      m.sim = m.sim === true ? {} : (m.sim || {});
      m.sim.steps = m.sim.steps || 121;
      if (!m.sim.series) {
        var colors = ["#5ef2ff", "#ffb15c", "#3ddc97", "#ff6b9d", "#a78bfa"];
        m.sim.series = Object.keys(m.exprs).map(function (id, i) {
          return { id: id, label: id, unit: "", color: colors[i % colors.length] };
        });
      }
      if (!m.sim.stacked) m.sim.stacked = m.sim.series.map(function (s) { return s.id; }).slice(0, 3);
      if (!m.sim.radar) m.sim.radar = m.sim.series.map(function (s) { return s.id; }).slice(0, 5);
    }
    m.domain = m.domain || {};
    m.presentation = m.presentation || {};
    m.version = m.version || "1.0";
    return m;
  }

  function register(model) {
    model = normalize(model);
    var at = -1;
    for (var i = 0; i < MODELS.length; i++) if (MODELS[i].id === model.id) { at = i; break; }
    if (at >= 0) MODELS[at] = model; else MODELS.push(model);
    BY_ID[model.id] = model;
    return model;
  }
  function replace(models) {
    MODELS.length = 0;
    Object.keys(BY_ID).forEach(function (id) { delete BY_ID[id]; });
    (models || []).forEach(register);
    return U.Catalog;
  }

  U.Catalog = {
    families: FAMILIES, models: MODELS, byId: BY_ID,
    familyLabel: function (id) { var f = FAMILIES.filter(function (x) { return x.id === id; })[0]; return f ? f.label : id; },
    normalize: normalize, register: register, replace: replace
  };
})(window);

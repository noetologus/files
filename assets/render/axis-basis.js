/* Axis-basis contract for 3D scenes.
   The vertical axis is the computed value; the two horizontal axes are chosen
   by the user. Sim and data runtimes build their surface directly from the
   basis, while generic x/y/z scenes are permuted after compute. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function dim(id, label, unit, kind) {
    return { id: id, label: label || id, unit: unit || "", kind: kind || "axis" };
  }
  function unique(list) {
    var seen = {}, out = [];
    list.forEach(function (d) { if (d && d.id && !seen[d.id]) { seen[d.id] = 1; out.push(d); } });
    return out;
  }
  function paramId(id) { return "param:" + id; }
  function outputId(id) { return "out:" + id; }
  function isParam(id) { return String(id).indexOf("param:") === 0; }
  function isOutput(id) { return String(id).indexOf("out:") === 0; }
  function bare(id) { return String(id).replace(/^(param|out):/, ""); }

  function simOutputs(model, analysis) {
    var defs = (model && model.sim && model.sim.series) || [];
    var list = defs.length
      ? defs.map(function (d) { return { id: d.id, label: d.label || d.id, unit: d.unit || "" }; })
      : Object.keys((model && model.exprs) || {}).map(function (id) { return { id: id, label: id, unit: "" }; });
    /* v32.6 §2.2: a Workbench projection names several curves "P" — the axis
       list showed "P · MW" three times with no way to tell them apart. A label
       that repeats in the list is qualified with its own variable id. */
    var counts = {};
    list.forEach(function (o) { var k = String(o.label).toLowerCase(); counts[k] = (counts[k] || 0) + 1; });
    return list.map(function (o) {
      var dup = counts[String(o.label).toLowerCase()] > 1;
      return dup ? { id: o.id, label: o.id, unit: o.unit } : o;
    });
  }

  function info(analysis, result, model) {
    if (!analysis) return null;
    if (analysis.family === "sim") {
      var tvar = (analysis.independents || []).filter(function (v) { return v.symbol === "t"; })[0];
      var domain = (tvar && tvar.domain) || { min: 0, max: 24 };
      var dims = [dim("time", "t", "h", "time")];
      var editable = (analysis.parameters || []).filter(function (p) { return p.editable !== false; });
      editable.forEach(function (p) { dims.push(dim(paramId(p.id), p.name, p.unit, "param")); });
      var outputs = simOutputs(model, analysis);
      outputs.forEach(function (o) { dims.push(dim(outputId(o.id), o.label, o.unit, "output")); });
      var holo = (model && model.sim && model.sim.holo) || {};
      var wantedOut = holo.output || (model && model.presentation && model.presentation.metric);
      var out = outputs.filter(function (o) { return o.id === wantedOut; })[0] || outputs[0];
      var surface = analysis.surfaceParam || (editable[1] && editable[1].id) || (editable[0] && editable[0].id);
      return {
        kind: "sim", dims: unique(dims), time: domain,
        x: dims.filter(function (d) { return d.kind !== "output"; }),
        y: dims.filter(function (d) { return d.kind !== "output"; }),
        z: dims.filter(function (d) { return d.kind === "output"; }),
        defaultBasis: { x: "time", y: paramId(surface), z: outputId(out ? out.id : "gas") },
        defaultOutput: out ? out.id : null
      };
    }
    if ((analysis.family || (model && model.family)) === "synthesis") {
      var sy = (model && model.synth) || {};
      var bank = sy.bank || {};
      var inputs = (sy.inputs || analysis.axes || []).slice();
      var outputs = (sy.outputs || analysis.outputs || []).slice();
      var meta = function (id) {
        var s = (bank.symbols && bank.symbols[id]) || {};
        return { id: id, label: s.label || id, unit: s.unit || "" };
      };
      var inputDims = inputs.map(function (id) { var m = meta(id); return dim(paramId(id), m.label, m.unit, "param"); });
      var outputDims = outputs.map(function (id) { var m = meta(id); return dim(outputId(id), m.label, m.unit, "output"); });
      var allDims = inputDims.concat(outputDims);
      var want = sy.axes || {};
      var defX = want.x && inputs.indexOf(want.x) >= 0 ? want.x : (inputs[0] || null);
      var defY = want.y && inputs.indexOf(want.y) >= 0 && want.y !== defX ? want.y : (inputs.filter(function (id) { return id !== defX; })[0] || defX);
      var defZ = want.z && outputs.indexOf(want.z) >= 0 ? want.z : (outputs[0] || null);
      return {
        kind: "synthesis", dims: allDims,
        x: inputDims.length ? inputDims : allDims,
        y: inputDims.length ? inputDims : allDims,
        z: outputDims.length ? outputDims : allDims,
        defaultBasis: { x: defX ? paramId(defX) : "x", y: defY ? paramId(defY) : "y", z: defZ ? outputId(defZ) : "z" }
      };
    }
    if (analysis.family === "data") {
      var d = (model && model.data) || {};
      return {
        kind: "data",
        dims: [dim("x", d.xLabel || "x", "", "x"), dim("series", "series", "", "series"), dim("value", d.yLabel || "value", "", "value")],
        x: [dim("x", d.xLabel || "x", "", "x"), dim("series", "series", "", "series")],
        y: [dim("x", d.xLabel || "x", "", "x"), dim("series", "series", "", "series")],
        z: [dim("value", d.yLabel || "value", "", "value")],
        defaultBasis: { x: "x", y: "series", z: "value" }
      };
    }
    if (result && result.scene && result.scene.axes) {
      var ax = result.scene.axes;
      return {
        kind: "axes",
        dims: [dim("x", ax.x || "x", "", "x"), dim("y", ax.y || "y", "", "y"), dim("z", ax.z || "z", "", "z")],
        x: [dim("x", ax.x || "x", "", "x"), dim("y", ax.y || "y", "", "y"), dim("z", ax.z || "z", "", "z")],
        y: [dim("x", ax.x || "x", "", "x"), dim("y", ax.y || "y", "", "y"), dim("z", ax.z || "z", "", "z")],
        z: [dim("x", ax.x || "x", "", "x"), dim("y", ax.y || "y", "", "y"), dim("z", ax.z || "z", "", "z")],
        defaultBasis: { x: "x", y: "y", z: "z" }
      };
    }
    return null;
  }

  function allowed(list, id) {
    return !!list.filter(function (d) { return d.id === id; })[0];
  }
  function normalize(basis, spec) {
    if (!spec) return { x: "x", y: "y", z: "z" };
    var b = basis || {};
    var x = allowed(spec.x, b.x) ? b.x : spec.defaultBasis.x;
    var y = allowed(spec.y, b.y) && b.y !== x ? b.y : null;
    if (!y) {
      y = allowed(spec.y, spec.defaultBasis.y) && spec.defaultBasis.y !== x ? spec.defaultBasis.y : null;
    }
    if (!y) {
      y = (spec.y.filter(function (d) { return d.id !== x; })[0] || {}).id || spec.defaultBasis.y;
    }
    var z = allowed(spec.z, b.z) ? b.z : spec.defaultBasis.z;
    if (spec.kind === "axes" && (z === x || z === y)) {
      z = spec.z.filter(function (d) { return d.id !== x && d.id !== y; })[0];
      z = z ? z.id : spec.defaultBasis.z;
    }
    return { x: x, y: y, z: z };
  }

  function label(spec, id) {
    if (!spec) return id;
    var d = spec.dims.filter(function (x) { return x.id === id; })[0];
    return d ? d.label : id;
  }
  function unit(spec, id) {
    if (!spec) return "";
    var d = spec.dims.filter(function (x) { return x.id === id; })[0];
    return d ? d.unit : "";
  }

  function transformPoint(p, basis) {
    var src = { x: p[0], y: p[1], z: p[2] };
    return [src[basis.x], src[basis.y], src[basis.z]];
  }
  function transformVector(p, basis) {
    var src = { x: p[0], y: p[1], z: p[2] };
    return [src[basis.x], src[basis.y], src[basis.z]];
  }
  function permuteScene(scene, basis, spec) {
    if (!scene || !basis || !spec || spec.kind !== "axes") return scene;
    if (basis.x === "x" && basis.y === "y" && basis.z === "z") return scene;
    (scene.meshes || []).forEach(function (m) {
      if (m.vertices) m.vertices = m.vertices.map(function (p) { return transformPoint(p, basis); });
      if (m.normals) m.normals = m.normals.map(function (p) { return transformVector(p, basis); });
    });
    (scene.lines || []).forEach(function (l) { if (l.points) l.points = l.points.map(function (p) { return transformPoint(p, basis); }); });
    (scene.points || []).forEach(function (g) { if (g.points) g.points = g.points.map(function (p) { return transformPoint(p, basis); }); });
    (scene.arrows || []).forEach(function (a) {
      if (a.from) a.from = transformPoint(a.from, basis);
      if (a.to) a.to = transformPoint(a.to, basis);
    });
    if (scene.bounds) {
      scene.bounds = {
        x: scene.bounds[basis.x] || scene.bounds.x,
        y: scene.bounds[basis.y] || scene.bounds.y,
        z: scene.bounds[basis.z] || scene.bounds.z
      };
    }
    if (scene.axes) {
      scene.axes = {
        x: scene.axes[basis.x] || scene.axes.x,
        y: scene.axes[basis.y] || scene.axes.y,
        z: scene.axes[basis.z] || scene.axes.z
      };
    }
    scene.basis = { x: basis.x, y: basis.y, z: basis.z };
    return scene;
  }

  U.AxisBasis = {
    info: info, normalize: normalize, label: label, unit: unit,
    paramId: paramId, outputId: outputId, isParam: isParam, isOutput: isOutput, bare: bare,
    permuteScene: permuteScene
  };
})(window);

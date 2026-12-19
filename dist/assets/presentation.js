/* Atlas presentation contract.
   A tree node owns identity and context; a model owns the mathematical meaning.
   This module resolves both into the small, renderer-agnostic payload used by
   the 3D caption, axis labels and model picker. The same contract is used by
   the Atlas iframe, the standalone build and any future Atlas API. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function modelById(id) { return id && U.Catalog && U.Catalog.byId ? U.Catalog.byId[id] : null; }
  function atlasNode(id) { return id && U.AtlasData && U.AtlasData.byId ? U.AtlasData.byId[id] : null; }
  function labNode(id) { return id && U.Nodes && U.Nodes.byId ? U.Nodes.byId[id] : null; }

  var FAMILY_AXES = {
    explicit: { x: ["x", ""], y: ["y", ""], z: ["z", ""] },
    parametric: { x: ["u", ""], y: ["v", ""], z: ["surface", ""] },
    implicit2d: { x: ["x", ""], y: ["y", ""], z: ["F(x,y)", ""] },
    implicit3d: { x: ["x", ""], y: ["y", ""], z: ["F(x,y,z)", ""] },
    vector: { x: ["x", ""], y: ["y", ""], z: ["|F|", ""] },
    ode: { x: ["state x", ""], y: ["state y", ""], z: ["state z", ""] },
    map: { x: ["xₙ", ""], y: ["xₙ₊₁", ""], z: ["parameter", ""] },
    optimization: { x: ["x", ""], y: ["y", ""], z: ["f(x,y)", ""] },
    probability: { x: ["x", ""], y: ["y", ""], z: ["density", ""] },
    matrix: { x: ["input x", ""], y: ["input y", ""], z: ["output", ""] },
    graph: { x: ["node", ""], y: ["node", ""], z: ["weight", ""] },
    regression: { x: ["observed x", ""], y: ["observed y", ""], z: ["residual", ""] },
    data: { x: ["index", ""], y: ["value", ""], z: ["series", ""] }
  };
  function familyAxes(model) {
    var f = (FAMILY_AXES[model && model.family]) || { x: ["x", ""], y: ["y", ""], z: ["value", ""] };
    return {
      x: { label: f.x[0], unit: f.x[1], field: "x" },
      y: { label: f.y[0], unit: f.y[1], field: "y" },
      z: { label: f.z[0], unit: f.z[1], field: "z" }
    };
  }

  function merge(a, b) {
    var out = {}, k;
    for (k in (a || {})) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = a[k];
    for (k in (b || {})) if (Object.prototype.hasOwnProperty.call(b, k)) out[k] = b[k];
    return out;
  }
  function axis(raw, fallbackLabel, fallbackUnit, fallbackField) {
    raw = raw || {};
    return {
      label: raw.label || fallbackLabel || "value",
      unit: raw.unit != null ? raw.unit : (fallbackUnit || ""),
      field: raw.field || fallbackField || ""
    };
  }

  function modelList(opts) {
    opts = opts || {};
    var node = atlasNode(opts.treeNode) || labNode(opts.nodeId);
    var ids = opts.modelIds || (node && node.modelIds);
    var list = [];
    if (ids && ids.length) {
      list = ids.map(modelById).filter(Boolean);
    } else if (node) {
      var modelNode = node.modelNode || node.id;
      list = (U.Nodes && U.Nodes.modelsFor) ? U.Nodes.modelsFor(modelNode) : [];
    }
    if (!list.length && U.Catalog) list = U.Catalog.models.slice();
    var seen = {};
    return list.filter(function (m) {
      if (!m || seen[m.id]) return false;
      seen[m.id] = 1;
      return true;
    });
  }

  function fallbackCaption(model, axes, node) {
    var who = (node && (node.presentation && node.presentation.context)) || (node && node.label) || "Atlas";
    return who + " · " + (model ? model.title : "model") +
      ". Поверхность показывает " + axes.z.label +
      " как функцию " + axes.x.label + " и " + axes.y.label + ".";
  }

  function resolve(opts) {
    opts = opts || {};
    var node = atlasNode(opts.treeNode) || labNode(opts.nodeId) || null;
    var model = opts.model || modelById(opts.modelId) || null;
    var mp = (model && model.presentation) || {};
    var np = merge(node && node.presentation, opts.presentationOverride);
    var scene = opts.result && opts.result.scene;
    var hm = scene && scene.holoMeta;
    var nodeAxes = np.axes || {};
    var modelAxes = mp.axes || {};
    var fa = familyAxes(model);

    var x = axis(modelAxes.x || nodeAxes.x, hm ? "t" : fa.x.label, hm ? "h" : fa.x.unit, hm ? "t" : fa.x.field);
    var y = axis(modelAxes.y || nodeAxes.y, hm ? hm.paramLabel : fa.y.label, hm ? hm.paramUnit : fa.y.unit, hm ? hm.param : fa.y.field);
    var z = axis(modelAxes.z || nodeAxes.z, hm ? hm.outputLabel : fa.z.label, hm ? hm.outputUnit : fa.z.unit, hm ? hm.output : fa.z.field);

    var context = np.context || (node && node.label) || "";
    var title = np.title || (context && model ? context + " · " + (mp.title || model.title) : (mp.title || (model && model.title) || "Model"));
    var captionParts = [np.caption, mp.caption].filter(Boolean);
    var caption = captionParts.join(" ") || fallbackCaption(model, { x: x, y: y, z: z }, node);
    var analysis = mp.analysis || np.analysis ||
      ("Анализируется совместное влияние " + x.label.toLowerCase() + " и " + y.label.toLowerCase() +
       " на " + z.label.toLowerCase() + ". Пересечение осей показывает текущий срез.");
    var source = np.source || mp.source || ((model && model.sources && model.sources[0]) || "Atlas · U3VE");

    return {
      modelId: model ? model.id : (opts.modelId || ""),
      modelTitle: model ? model.title : "",
      formulaText: model ? (model.formulaText || "") : "",
      context: context,
      title: title,
      caption: caption,
      analysis: analysis,
      source: source,
      metric: mp.metric || np.metric || (hm && hm.output) || "",
      axes: { x: x, y: y, z: z },
      basis: (mp.chartBasis || np.chartBasis || ["line", "stacked", "radar", "bar", "scatter", "heatmap", "histogram"]),
      models: modelList({ treeNode: opts.treeNode, nodeId: opts.nodeId, modelIds: np.modelIds })
    };
  }

  U.Presentation = {
    resolve: resolve,
    modelList: modelList,
    axis: axis
  };
})(window);

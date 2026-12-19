/* XML-family adapters: MathML, SBML and CellML.
   A tiny dependency-free XML tree is enough for the subset used by these
   formats; binary packages and full schema validation are deliberately out of
   scope. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function decode(s) {
    return String(s == null ? "" : s)
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(parseInt(d, 10)); });
  }

  function parseAttrs(src) {
    var attrs = {}, re = /([:\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g, m;
    while ((m = re.exec(src))) attrs[m[1]] = decode(m[2] != null ? m[2] : (m[3] != null ? m[3] : m[4]));
    return attrs;
  }

  function parseXML(src) {
    var text = String(src || "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<\?[\s\S]*?\?>/g, "")
      .replace(/<!DOCTYPE[\s\S]*?>/gi, "");
    var root = { tag: "#document", local: "#document", attrs: {}, children: [], text: "" };
    var stack = [root], re = /<[^>]+>|[^<]+/g, m;
    while ((m = re.exec(text))) {
      var tok = m[0];
      if (tok.slice(0, 2) === "</") {
        if (stack.length > 1) stack.pop();
      } else if (tok[0] === "<") {
        var self = /\/\s*>$/.test(tok);
        var inner = tok.replace(/^<\s*/, "").replace(/\/\s*>$/, "").replace(/>$/, "");
        var sp = inner.search(/\s/);
        var tag = sp < 0 ? inner : inner.slice(0, sp);
        var node = {
          tag: tag, local: tag.split(":").pop(), attrs: sp < 0 ? {} : parseAttrs(inner.slice(sp)),
          children: [], text: "", parent: stack[stack.length - 1]
        };
        stack[stack.length - 1].children.push(node);
        if (!self) stack.push(node);
      } else {
        var parent = stack[stack.length - 1];
        var value = decode(tok);
        parent.text += value;
        parent.children.push({ tag: "#text", local: "#text", attrs: {}, children: [], text: value, parent: parent });
      }
    }
    return root;
  }

  function childNodes(node, name) {
    if (!node) return [];
    return (node.children || []).filter(function (c) {
      return c.tag !== "#text" && (!name || c.local === name || c.tag === name);
    });
  }
  function first(node, name) {
    return childNodes(node, name)[0] || null;
  }
  function descendants(node, name, out) {
    out = out || [];
    (node.children || []).forEach(function (c) {
      if (c.tag === "#text") return;
      if (!name || c.local === name || c.tag === name) out.push(c);
      descendants(c, name, out);
    });
    return out;
  }
  function ownText(node) {
    if (!node) return "";
    var own = (node.children || []).filter(function (c) { return c.tag === "#text"; })
      .map(function (c) { return c.text; }).join("");
    return own || node.text || "";
  }
  function textOf(node) {
    if (!node) return "";
    if (node.tag === "#text") return node.text;
    return (node.children || []).map(textOf).join("");
  }
  function attr(node, name) {
    if (!node) return null;
    if (node.attrs && node.attrs[name] != null) return node.attrs[name];
    var keys = Object.keys(node.attrs || {});
    for (var i = 0; i < keys.length; i++) if (keys[i].split(":").pop() === name) return node.attrs[keys[i]];
    return null;
  }

  var CONTENT_OPS = {
    plus: "+", times: "*", minus: "-", divide: "/", power: "^", root: "root",
    eq: "=", leq: "<=", geq: ">=", lt: "<", gt: ">", neq: "!=",
    sin: "sin", cos: "cos", tan: "tan", arcsin: "asin", arccos: "acos", arctan: "atan",
    sinh: "sinh", cosh: "cosh", tanh: "tanh", exp: "exp", ln: "ln", log: "log",
    abs: "abs", floor: "floor", ceiling: "ceil", min: "min", max: "max",
    and: "&&", or: "||", not: "!"
  };

  function contentApply(node) {
    var kids = childNodes(node);
    if (!kids.length) return "";
    var op = kids[0].local, args = kids.slice(1);
    if (op === "diff") {
      var bvar = first(kids[0], "bvar"), exprNode = args.filter(function (n) { return n.local !== "bvar"; })[0];
      var b = bvar ? mathmlToExpr(first(bvar, "ci") || bvar) : "t";
      return "d(" + mathmlToExpr(exprNode) + ")/d(" + b + ")";
    }
    if (op === "piecewise") {
      var pairs = childNodes(node, "piece").map(function (p) {
        return "if(" + mathmlToExpr(first(p, "condition")) + ", " + mathmlToExpr(first(p, "value")) + ", 0)";
      });
      return pairs.length ? pairs.join(" + ") : "";
    }
    if (op === "apply") return contentApply(kids[0]);
    var mapped = CONTENT_OPS[op];
    if (!mapped) {
      if (op === "ci" || op === "cn") return mathmlToExpr(kids[0]);
      return mathmlToExpr(kids[0]);
    }
    var vals = args.map(mathmlToExpr).filter(function (x) { return x !== ""; });
    if (op === "root") return vals.length > 1 ? "(" + vals[1] + ")^(1/(" + vals[0] + "))" : "sqrt(" + vals[0] + ")";
    if (op === "minus" && vals.length === 1) return "-" + vals[0];
    if (op === "not") return "!" + vals[0];
    if (["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "exp", "ln", "log", "abs", "floor", "ceil", "sqrt", "cbrt"].indexOf(mapped) >= 0) {
      return mapped + "(" + vals.join(", ") + ")";
    }
    if (op === "min" || op === "max") return mapped + "(" + vals.join(", ") + ")";
    return "(" + vals.join(" " + mapped + " ") + ")";
  }

  function mathmlToExpr(node) {
    if (!node) return "";
    if (node.tag === "#text") return node.text.trim();
    var tag = node.local;
    var kids = childNodes(node);
    if (tag === "math" || tag === "mrow" || tag === "mstyle" || tag === "mpadded" ||
        tag === "mphantom" || tag === "menclose" || tag === "mtd" || tag === "mtr") {
      return kids.map(mathmlToExpr).join(" ").replace(/\s+/g, " ").trim();
    }
    if (tag === "semantics") return mathmlToExpr(kids[0]);
    if (tag === "annotation" || tag === "annotation-xml") return "";
    if (tag === "mi" || tag === "mn" || tag === "mo" || tag === "mtext" || tag === "ci" || tag === "cn" || tag === "csymbol") {
      return textOf(node).trim();
    }
    if (tag === "mfrac") return "((" + mathmlToExpr(kids[0]) + ")/(" + mathmlToExpr(kids[1]) + "))";
    if (tag === "msup") return "(" + mathmlToExpr(kids[0]) + ")^(" + mathmlToExpr(kids[1]) + ")";
    if (tag === "msub") return mathmlToExpr(kids[0]) + "_" + mathmlToExpr(kids[1]).replace(/[^A-Za-z0-9_]/g, "");
    if (tag === "msubsup") return mathmlToExpr(kids[0]) + "_" + mathmlToExpr(kids[1]).replace(/[^A-Za-z0-9_]/g, "") + "^(" + mathmlToExpr(kids[2]) + ")";
    if (tag === "msqrt") return "sqrt(" + kids.map(mathmlToExpr).join(" ") + ")";
    if (tag === "mroot") return "(" + mathmlToExpr(kids[0]) + ")^(1/(" + mathmlToExpr(kids[1]) + "))";
    if (tag === "mfenced") return "(" + kids.map(mathmlToExpr).join(", ") + ")";
    if (tag === "mtable") return kids.map(function (r) { return childNodes(r).map(mathmlToExpr).join(", "); }).join("; ");
    if (tag === "apply") return contentApply(node);
    if (tag === "piecewise") return contentApply(node);
    if (tag === "diff") return "d(" + mathmlToExpr(kids[1] || kids[0]) + ")/d(" + mathmlToExpr(first(node, "bvar") || kids[0]) + ")";
    if (CONTENT_OPS[tag]) {
      var vals = kids.map(mathmlToExpr).filter(Boolean);
      var op = CONTENT_OPS[tag];
      if (["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "exp", "ln", "log", "abs", "floor", "ceil"].indexOf(op) >= 0) return op + "(" + vals.join(", ") + ")";
      if (op === "root") return vals.length > 1 ? "(" + vals[1] + ")^(1/(" + vals[0] + "))" : "sqrt(" + vals[0] + ")";
      return "(" + vals.join(" " + op + " ") + ")";
    }
    return kids.map(mathmlToExpr).join(" ");
  }

  function parseMathML(text) {
    var root = parseXML(text);
    var maths = descendants(root, "math");
    if (!maths.length) maths = [root];
    var exprs = maths.map(mathmlToExpr).filter(Boolean);
    return {
      format: "mathml", expressions: exprs, equations: exprs.map(function (e) { return e; }),
      declarations: { params: [], domains: {}, initial: {}, units: {} },
      meta: { title: "MathML model" }, warnings: []
    };
  }

  function collect(node, name, parentName) {
    return descendants(node, name).filter(function (n) {
      return !parentName || (n.parent && (n.parent.local === parentName || n.parent.tag === parentName));
    });
  }

  function parseSBML(text) {
    var root = parseXML(text), model = first(root, "model") || root;
    var params = collect(model, "parameter", "listOfParameters").map(function (p) {
      return { name: attr(p, "id") || attr(p, "name"), value: parseFloat(attr(p, "value")), label: attr(p, "name") || attr(p, "id"), unit: attr(p, "units") || "" };
    }).filter(function (p) { return p.name && isFinite(p.value); });
    var species = collect(model, "species", "listOfSpecies").map(function (s) {
      return { name: attr(s, "id") || attr(s, "name"), initial: parseFloat(attr(s, "initialConcentration") != null ? attr(s, "initialConcentration") : attr(s, "initialAmount")), label: attr(s, "name") || attr(s, "id"), unit: attr(s, "units") || "" };
    }).filter(function (s) { return s.name; });
    var equations = [];
    collect(model, "rateRule", "listOfRules").forEach(function (r) {
      var v = attr(r, "variable"), m = first(r, "math");
      if (v && m) equations.push("d" + v + "/dt = " + mathmlToExpr(m));
    });
    collect(model, "assignmentRule", "listOfRules").forEach(function (r) {
      var v = attr(r, "variable"), m = first(r, "math");
      if (v && m) equations.push(v + " = " + mathmlToExpr(m));
    });
    collect(model, "reaction", "listOfReactions").forEach(function (r) {
      var kinetic = first(r, "kineticLaw"), math = kinetic && first(kinetic, "math");
      if (!math) return;
      var rate = mathmlToExpr(math);
      var terms = {};
      childNodes(first(r, "listOfReactants")).forEach(function (sr) {
        var id = attr(sr, "species"); if (id) terms[id] = (terms[id] || 0) - (parseFloat(attr(sr, "stoichiometry")) || 1);
      });
      childNodes(first(r, "listOfProducts")).forEach(function (sr) {
        var id = attr(sr, "species"); if (id) terms[id] = (terms[id] || 0) + (parseFloat(attr(sr, "stoichiometry")) || 1);
      });
      Object.keys(terms).forEach(function (id) {
        equations.push("d" + id + "/dt = (" + terms[id] + ") * (" + rate + ")");
      });
    });
    var initial = {};
    species.forEach(function (s) { if (isFinite(s.initial)) initial[s.name] = s.initial; });
    return {
      format: "sbml", equations: equations,
      declarations: { params: params, initial: initial, units: {} },
      meta: { title: attr(model, "name") || attr(model, "id") || "SBML model", description: "Imported from SBML." },
      warnings: equations.length ? [] : ["SBML contains no rateRule, assignmentRule or reaction kinetic law."]
    };
  }

  function parseCellML(text) {
    var root = parseXML(text), model = first(root, "model") || root;
    var variables = collect(model, "variable", "listOfVariables").map(function (v) {
      return { name: attr(v, "name"), initial: parseFloat(attr(v, "initial_value")), unit: attr(v, "units") || "" };
    }).filter(function (v) { return v.name; });
    var equations = [];
    descendants(model, "math").forEach(function (m) {
      descendants(m, "apply").forEach(function (a) {
        var kids = childNodes(a);
        if (!kids.length || kids[0].local !== "eq") return;
        var lhs = mathmlToExpr(kids[1]), rhs = mathmlToExpr(kids[2]);
        if (lhs && rhs) equations.push(lhs + " = " + rhs);
      });
    });
    var initial = {}, units = {};
    variables.forEach(function (v) {
      if (isFinite(v.initial)) initial[v.name] = v.initial;
      if (v.unit) units[v.name] = v.unit;
    });
    return {
      format: "cellml", equations: equations,
      declarations: { params: [], initial: initial, units: units },
      meta: { title: attr(model, "name") || "CellML model", description: "Imported from CellML." },
      warnings: equations.length ? [] : ["CellML contains no equation math."]
    };
  }

  U.IngestXML = {
    parseXML: parseXML, parseMathML: parseMathML, parseSBML: parseSBML, parseCellML: parseCellML,
    mathmlToExpr: mathmlToExpr, descendants: descendants, childNodes: childNodes, first: first,
    attr: attr, textOf: textOf, decode: decode
  };
})(typeof window !== "undefined" ? window : globalThis);

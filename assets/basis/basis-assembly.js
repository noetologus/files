/* Group assembly — one explicit, reviewable bridge from a coupled bundle group
   to a single Solver draft. It never invents equations: it joins the member
   drafts, exposes interfaces and refuses unsafe symbol collisions. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var A = {};

  A.SCHEMA = "u3ve.model.assembly/1.0";
  A.POLICY_SCHEMA = "u3ve.model.assembly.policy/1.0";

  function str(x) { return x == null ? "" : String(x); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function digest(v) {
    if (U.BasisCore && U.BasisCore.digestOf) return U.BasisCore.digestOf(v);
    if (U.CanonicalJSON && U.FNV1a) return "fnv1a-64:" + U.FNV1a.hex64(U.CanonicalJSON.stringify(v));
    return "";
  }
  function contentForDigest(x) { var c = clone(x); delete c.digest; return c; }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function add(list, code, message, extra) {
    var row = { code: code, message: message };
    Object.keys(extra || {}).forEach(function (k) { row[k] = extra[k]; });
    list.push(row);
  }
  function paramLines(text) {
    var out = [];
    str(text).split(/\r?\n/).forEach(function (line) {
      var m = /^@param\s+([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/.exec(line.trim());
      if (m) out.push({ symbol: m[1], line: line.trim(), tail: m[2] });
    });
    return out;
  }
  function portsOf(m) {
    var p = m && m.ports || {};
    return (p.inputs || []).concat(p.outputs || [], p.parameters || []);
  }
  function portBySymbol(m, symbol) {
    var rows = portsOf(m).filter(function (p) { return p.symbol === symbol; });
    return rows[0] || null;
  }
  function sameText(a, b) { return str(a).trim() === str(b).trim(); }
  function equationLines(text) {
    return str(text).split(/\r?\n/).map(function (x) { return x.trim(); }).filter(function (x) {
      return x && x.charAt(0) !== "#" && x.charAt(0) !== "@";
    });
  }

  A.build = function (bundle, groupId, opts) {
    opts = opts || {};
    var B = U.BasisBundle;
    if (!bundle || !B) return fail("E-ASSEMBLY", "Bundle is not loaded");
    if (B.validate && !B.validate(bundle).ok) return fail("E-ASSEMBLY-BUNDLE", "Bundle is invalid");
    var groups = bundle.groups || [];
    var group = groups.filter(function (g) { return g.id === groupId; })[0];
    if (!group) return fail("E-ASSEMBLY-GROUP", "Group not found: " + str(groupId));
    var byId = Object.create(null);
    (bundle.models || []).forEach(function (m) { byId[m.id] = m; });
    var blockers = [], warnings = [], bindings = [];
    if (group.status !== "coupled") add(blockers, "E-ASSEMBLY-STATUS", "Group is " + str(group.status) + "; only a coupled group may be assembled.", { groupId: group.id });
    var models = (group.modelIds || []).map(function (id) { return byId[id]; }).filter(Boolean);
    if (models.length !== (group.modelIds || []).length) add(blockers, "E-ASSEMBLY-MODEL", "A group points to an unknown model.");
    if (models.length < 2) add(blockers, "E-ASSEMBLY-SIZE", "A group needs at least two models.");
    var params = Object.create(null), seenPorts = Object.create(null), sections = [];
    models.forEach(function (m) {
      if (!(m.drafts || []).length) add(blockers, "E-ASSEMBLY-DRAFT", "Model " + m.id + " has no draft.", { modelId: m.id });
      if (m.ports && (m.ports.conflicts || []).length) add(blockers, "E-ASSEMBLY-PORT", "Model " + m.id + " has a port conflict.", { modelId: m.id });
      ((m.ports && (m.ports.inputs || []).concat(m.ports.outputs || [], m.ports.parameters || [])) || []).forEach(function (p) {
        if (!p.symbol) return;
        var key = p.symbol + "|" + str(p.direction) + "|" + str(p.unit) + "|" + str(p.scale);
        if (!seenPorts[p.symbol]) seenPorts[p.symbol] = { symbol: p.symbol, rows: [] };
        seenPorts[p.symbol].rows.push({ ownerId: m.id, direction: p.direction || "", unit: p.unit || "", scale: p.scale || "" });
        if (key) seenPorts[p.symbol].key = seenPorts[p.symbol].key || key;
      });
      var text = (m.drafts || []).map(function (d) { return str(d.text); }).join("\n");
      paramLines(text).forEach(function (p) {
        if (!params[p.symbol]) { p.modelId = m.id; params[p.symbol] = p; }
        else if (params[p.symbol].line !== p.line) add(blockers, "E-ASSEMBLY-PARAM", "Parameter " + p.symbol + " is declared differently in " + params[p.symbol].modelId + " and " + m.id + ".", { symbol: p.symbol });
      });
      sections.push("# --- " + m.id + " · " + (m.mr || "MR-0") + " · " + (m.members || []).join(", ") + " ---\n" + text);
    });
    Object.keys(seenPorts).forEach(function (symbol) {
      var row = seenPorts[symbol];
      var keys = {};
      row.rows.forEach(function (p) { keys[str(p.unit).trim() + "|" + str(p.scale).trim()] = 1; });
      if (Object.keys(keys).length > 1) add(blockers, "E-ASSEMBLY-SYMBOL", "Symbol " + symbol + " has incompatible ports across members.", { symbol: symbol });
    });
    var interfaceById = Object.create(null);
    (bundle.interfaces || []).forEach(function (x) { interfaceById[x.id] = x; });
    (group.interfaceIds || []).forEach(function (id) {
      var x = interfaceById[id];
      if (!x) { add(blockers, "E-ASSEMBLY-INTERFACE-MISSING", "Group points to an unknown interface: " + id + ".", { interfaceId: id }); return; }
      bindings.push({ id: x.id, symbol: x.symbol, fromModelId: x.fromModelId, fromPort: x.fromPort, toModelId: x.toModelId, toPort: x.toPort, status: x.status, unit: clone(x.unit), scale: clone(x.scale), direction: clone(x.direction) });
      if (x.status === "conflict") add(blockers, "E-ASSEMBLY-INTERFACE", "Interface " + x.id + " conflicts.", { interfaceId: x.id });
      var fromModel = byId[x.fromModelId], toModel = byId[x.toModelId];
      if (!fromModel || !toModel || (group.modelIds || []).indexOf(x.fromModelId) < 0 || (group.modelIds || []).indexOf(x.toModelId) < 0) {
        add(blockers, "E-ASSEMBLY-INTERFACE-SCOPE", "Interface " + x.id + " connects a model outside the group.", { interfaceId: x.id });
      } else {
        if (!portBySymbol(fromModel, x.fromPort)) add(blockers, "E-ASSEMBLY-PORT-MISSING", "Interface " + x.id + " names a missing source port " + x.fromPort + ".", { interfaceId: x.id });
        if (!portBySymbol(toModel, x.toPort)) add(blockers, "E-ASSEMBLY-PORT-MISSING", "Interface " + x.id + " names a missing target port " + x.toPort + ".", { interfaceId: x.id });
      }
      if (x.unit && !sameText(x.unit.from, x.unit.to)) add(blockers, "E-ASSEMBLY-UNIT", "Interface " + x.id + " has different units.", { interfaceId: x.id });
      if (x.scale && !sameText(x.scale.from, x.scale.to)) add(blockers, "E-ASSEMBLY-SCALE", "Interface " + x.id + " has different scales.", { interfaceId: x.id });
      if (x.direction && x.direction.from && x.direction.to && sameText(x.direction.from, x.direction.to)) add(blockers, "E-ASSEMBLY-DIRECTION", "Interface " + x.id + " connects equal directions.", { interfaceId: x.id });
      if (x.unit && (!str(x.unit.from).trim() || !str(x.unit.to).trim())) warnings.push({ code: "E-ASSEMBLY-UNIT-UNKNOWN", message: "Interface " + x.id + " has an empty unit side." });
    });
    if (!bindings.length) add(blockers, "E-ASSEMBLY-NO-INTERFACE", "A coupled group needs at least one explicit interface.");
    if (models.every(function (m) { return (m.drafts || []).every(function (d) { return equationLines(d.text).length === 0; }); })) {
      warnings.push({ code: "E-ASSEMBLY-NO-EQUATIONS", message: "Drafts contain no equations; Solver will report diagnostics until an engineer adds them." });
    }
    var text = [
      "# GROUP " + group.id + " · " + group.kind + " · " + group.status,
      "# MEMBERS " + models.map(function (m) { return m.id; }).join(" · "),
      "# INTERFACES " + bindings.map(function (b) { return b.symbol + " " + b.fromModelId + ":" + b.fromPort + " -> " + b.toModelId + ":" + b.toPort; }).join(" · "),
      "# Equations are not built. This is one reviewable group draft, not a certified model.",
      ""
    ].concat(sections).join("\n");
    var ports = Object.keys(seenPorts).sort().map(function (s) { return seenPorts[s]; });
    var assembly = {
      schema: A.SCHEMA,
      policy: { schema: A.POLICY_SCHEMA, structuralOnly: true, equations: "not-built", autoMerge: false, note: "Assembly joins drafts; it never invents equations or silently merges symbols." },
      identity: { id: "assembly-" + digest([group.id, group.modelIds, text]).slice(7, 17), groupId: group.id, topologyId: bundle.identity && bundle.identity.topologyId || null, bundleId: bundle.identity && bundle.identity.id || null },
      group: { id: group.id, kind: group.kind, status: group.status, modelIds: clone(group.modelIds || []), atlasNodeIds: clone(group.atlasNodeIds || []), requirementIds: clone(group.requirementIds || []) },
      models: models.map(function (m) { return { id: m.id, mr: m.mr, members: clone(m.members || []), atlasNodeIds: clone(m.atlasNodeIds || []), requirementIds: clone(m.requirementIds || []) }; }),
      bindings: bindings,
      unitCheck: bindings.map(function (b) {
        return { interfaceId: b.id, symbol: b.symbol, from: b.unit && b.unit.from || "", to: b.unit && b.unit.to || "", ok: !(b.unit && !sameText(b.unit.from, b.unit.to)) };
      }),
      ports: ports,
      blockers: blockers,
      warnings: warnings,
      ready: blockers.length === 0,
      text: text,
      digest: ""
    };
    assembly.digest = digest(contentForDigest(assembly));
    return ok({ assembly: assembly, summary: A.summary(assembly) });
  };

  A.summary = function (a) {
    if (!a) return null;
    return { schema: a.schema, id: a.identity && a.identity.id, groupId: a.group && a.group.id, ready: a.ready === true, models: (a.models || []).length, bindings: (a.bindings || []).length, blockers: (a.blockers || []).length, warnings: (a.warnings || []).length, digest: a.digest };
  };

  A.validate = function (a) {
    var errors = [];
    if (!a || typeof a !== "object") return { ok: false, errors: ["assembly is not an object"] };
    if (a.schema !== A.SCHEMA) errors.push("schema must be " + A.SCHEMA);
    if (!a.identity || !str(a.identity.id)) errors.push("identity.id is required");
    if (!a.group || !str(a.group.id)) errors.push("group is required");
    if (!Array.isArray(a.models) || a.models.length < 2) errors.push("assembly needs two models");
    if (!Array.isArray(a.blockers) || !Array.isArray(a.warnings)) errors.push("blockers and warnings must be arrays");
    if (a.ready === true && a.blockers.length) errors.push("ready assembly cannot have blockers");
    if (a.policy && a.policy.equations !== "not-built") errors.push("assembly must not pretend to build equations");
    if (a.digest && a.digest !== digest(contentForDigest(a))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  A.toMarkdown = function (a) {
    if (!a) return "";
    var L = ["# Сборка группы", "", "- Схема: `" + a.schema + "`", "- Группа: `" + (a.group && a.group.id) + "`", "- Готовность: **" + (a.ready ? "можно отправить как черновик" : "заблокирована") + "**", "- Уравнения: **не построены**", ""];
    L.push("## Модели", "");
    (a.models || []).forEach(function (m) { L.push("- `" + m.id + "` · " + (m.mr || "MR-0") + " · " + (m.members || []).join(", ")); });
    L.push("", "## Интерфейсы", "");
    (a.bindings || []).forEach(function (b) { L.push("- `" + b.symbol + "` · " + b.fromModelId + ":" + b.fromPort + " → " + b.toModelId + ":" + b.toPort + " · " + b.status); });
    if (!(a.bindings || []).length) L.push("- нет");
    L.push("", "## Блокеры", "");
    (a.blockers || []).forEach(function (b) { L.push("- **" + b.code + "**: " + b.message); });
    if (!(a.blockers || []).length) L.push("- нет");
    L.push("", "## Предупреждения", "");
    (a.warnings || []).forEach(function (w) { L.push("- **" + w.code + "**: " + w.message); });
    if (!(a.warnings || []).length) L.push("- нет");
    return L.join("\n");
  };

  U.BasisAssembly = A;
  if (typeof module !== "undefined" && module.exports) module.exports = A;
})(typeof window !== "undefined" ? window : globalThis);

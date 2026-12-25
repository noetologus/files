/* Экраны B: паспорт элемента, извлечение, сопоставление, композиция (§13). */
(function () {
  "use strict";
  const U = window.UOEE;
  const t = U.t;
  const h = U.h;
  const table = U.table;
  const pill = U.pill;
  const jsonBlock = U.jsonBlock;
  const api = window.API;
  const state = U.state;
  const H = U.helpers;

  const PASSPORT_BLOCKS = ["identity", "definition", "properties", "relations", "logic",
    "dependencies", "provenance", "integration", "validation", "history"];
  const BLOCK_KEYS = {
    identity: "element.identity", definition: "element.payload", properties: "element.payload",
    relations: "element.neighbors", logic: "validation.title", dependencies: "element.incoming",
    provenance: "element.provenance", integration: "matching.title",
    validation: "validation.title", history: "element.chain",
  };
  const PP_AI = {
    explain: "ui.pp.btn.explain", find_similar: "ui.pp.btn.find_similar",
    find_deps: "ui.pp.btn.find_deps", suggest_rel: "ui.pp.btn.suggest_rel",
    improve_def: "ui.pp.btn.improve_def", find_dup: "ui.pp.btn.find_dup",
    check_sem: "ui.pp.btn.check_sem", find_other: "ui.pp.btn.find_other",
    gen_tests: "ui.pp.btn.gen_tests", gen_doc: "ui.pp.btn.gen_doc",
  };

  async function element() {
    if (!U.needRevision()) { return h("p", { class: "muted", i18n: "element.select" }); }
    if (!state.selectedUid) {
      const list = await api.elements(state.revisionId, null, null).catch(function () { return { elements: [] }; });
      return h("div", { class: "stack" },
        h("p", { class: "muted", i18n: "element.select" }),
        H.table([t("graph.nodes"), "type", t("catalog.open")],
          (list.elements || []).slice(0, 50).map(function (item) {
            return [item.label, item.type,
              h("button", { class: "secondary", text: t("catalog.open"), act: "minimap.navigate",
                data: { uid: item.uid } })];
          })));
    }
    let payload = null;
    try {
      payload = await api.passport(state.selectedUid, state.revisionId);
    } catch (error) { U.fail(error); return h("p", { class: "muted", i18n: "app.error" }); }
    const identity = payload.identity || {};
    const item = {
      native_id: identity.native_id, canonical_type: identity.canonical_type,
      native_type: identity.native_type, identity_key: identity.identity_key,
      content_hash: identity.content_hash, internal_uid: payload.uid,
      preferred_label: identity.preferred_label, payload: (payload.payload || {}).payload || {},
      annotations: (payload.payload || {}).annotations || {},
      role_flags: (payload.flags || {}).role_flags || [],
      mapping_status: (payload.mapping || {}).status,
      validation_status: (payload.validation || {}).status,
      version: identity.version, created_at: identity.created_at, updated_at: identity.updated_at,
    };
    const neighbours = payload.relations || {};
    const provenance = payload.provenance || {};
    state.selectedLabel = item.preferred_label || item.native_id || "";
    state.lastProvenance = provenance;
    const blocks = {
      identity: H.table([t("app.model"), t("element.identity")], [
        ["native_id", item.native_id], ["canonical_type", item.canonical_type],
        ["native_type", item.native_type], ["identity_key", item.identity_key],
        ["content_hash", item.content_hash], ["uid", item.internal_uid],
      ]),
      definition: h("div", { class: "stack" },
        state.passportEdit ? h("div", { class: "stack" },
          h("label", {}, t("element.identity"), h("input", { id: "pp-label", type: "text",
            value: item.preferred_label || "" })),
          h("label", {}, t("element.payload"), h("textarea", { id: "pp-definition", rows: "3" },
            item.payload && item.payload.definition ? item.payload.definition : ""))) : null,
        H.jsonBlock(item.payload || {})),
      properties: H.jsonBlock({ role_flags: item.role_flags || [], annotations: item.annotations || {},
        version: item.version, created_at: item.created_at }),
      relations: h("div", { class: "grid two" },
        h("div", {}, h("h4", { i18n: "element.parents" }), H.table([t("graph.nodes")],
          (neighbours.parents || []).map(function (entry) { return [entry.label]; }))),
        h("div", {}, h("h4", { i18n: "element.children" }), H.table([t("graph.nodes")],
          (neighbours.children || []).map(function (entry) { return [entry.label]; }))),
        h("div", {}, h("h4", { i18n: "element.outgoing" }), H.table(["kind", "predicate", "target"],
          (neighbours.outgoing || []).map(function (entry) { return [entry.kind, entry.predicate, entry.target]; }))),
        h("div", {}, h("h4", { i18n: "element.incoming" }), H.table(["kind", "predicate", "source"],
          (neighbours.incoming || []).map(function (entry) { return [entry.kind, entry.predicate, entry.source]; })))),
      logic: H.jsonBlock(item.payload && item.payload.axioms ? item.payload.axioms : {}),
      dependencies: H.table(["kind", "target"], (neighbours.outgoing || [])
        .filter(function (entry) { return entry.kind === "dependency"; })
        .map(function (entry) { return [entry.kind, entry.target]; })),
      provenance: h("div", { class: "stack" },
        H.table([t("element.chain")], [
          [h("a", { href: "#/import", ui: "ui.pp.link.source_file", act: "provenance.source_file",
            text: provenance.source_id || t("app.none") })],
          [h("span", { ui: "ui.pp.link.native_locator", class: "mono", act: "provenance.native_locator",
            text: provenance.native_locator || t("app.none") })],
          [h("span", { ui: "ui.pp.link.operation", class: "mono", act: "provenance.operation",
            text: provenance.operation_id || t("app.none") })],
        ]),
        H.jsonBlock(provenance.statements || [])),
      integration: H.pill(item.mapping_status || "unmapped"),
      validation: H.pill(item.validation_status || "unknown",
        item.validation_status === "valid" ? "ok" : "warn"),
      history: H.jsonBlock({ version: item.version, created_at: item.created_at,
        updated_at: item.updated_at }),
    };
    const tabs = h("div", { class: "row", ui: "ui.pp.tab.blocks", help: "pp" },
      PASSPORT_BLOCKS.map(function (block) {
        return h("button", {
          class: state.passportTab === block ? "" : "secondary", text: t(BLOCK_KEYS[block]),
          act: "passport.tab", data: { value: block },
        });
      }));
    return h("div", { class: "stack" },
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.passport.edit", ui: "ui.pp.btn.edit", act: "passport.edit" }),
        h("button", { i18n: "act.passport.save", ui: "ui.pp.btn.save", act: "passport.save" }),
        h("button", { class: "secondary", i18n: "act.passport.cancel", ui: "ui.pp.btn.cancel", act: "passport.cancel" })),
      h("div", { class: "row" },
        Object.keys(PP_AI).map(function (name) {
          return h("button", { class: "secondary", text: t("act.ai." + name),
            ui: PP_AI[name], act: "ai." + name, help: "ai" });
        })),
      tabs,
      h("div", { class: "card" }, h("h3", { text: t(BLOCK_KEYS[state.passportTab]) }), blocks[state.passportTab]),
      state.lastAi ? h("details", { open: "open" }, h("summary", { i18n: "ai.proposal" }),
        H.jsonBlock(state.lastAi)) : null);
  }

  const CLOSURE_OPS = ["C_exact", "C_parent", "C_descendant", "C_relation", "C_dependency",
    "C_logical", "C_import", "C_custom"];
  const CLUSTER_OPS = ["extract", "hide", "duplicate_to_branch", "merge", "keep", "package",
    "submodel", "export_fragment", "analyze_deps", "ai_review"];
  const EX_PANELS = ["selected", "required_deps", "external_refs", "excluded", "logical_deps",
    "imported", "broken_refs", "loss_risks"];
  const PRESETS = ["exact", "parent", "descendant", "relation", "dependency", "logical",
    "import", "extended", "minimal", "custom"];
  const BOUNDARY = ["include", "reference", "stub", "exclude", "require_resolution"];

  async function extraction() {
    if (!U.needRevision()) { return h("p", { class: "muted", i18n: "element.select" }); }
    const options = await api.extractionOptions().catch(function () {
      return { seeds: [], presets: {}, boundary_policies: [], guarantees: [] };
    });
    const seedRows = h("div", { class: "stack" });
    const seedNames = options.seeds && options.seeds.length ? options.seeds
      : ["single", "multi", "by_type", "by_namespace"];
    const seedSelect = h("select", { ui: "ui.ex.sel.seed_predicate", act: "extraction.seed",
      help: "ex" },
      seedNames.map(function (name) { return h("option", { value: name, text: name }); }));
    if (seedNames.indexOf("multi") >= 0) { seedSelect.value = "multi"; }
    const seedParams = h("input", { type: "text", ui: "ui.ex.inp.seed_params", act: "extraction.seed",
      help: "ex",
      value: JSON.stringify(seedSelect.value === "multi" ? { uids: state.selection } : { type: "Class" }) });
    seedRows.append(h("div", { class: "row" }, seedSelect, seedParams),
      seedMissing()
        ? h("p", { class: "muted" }, t("extraction.seed.hint") + " · " + t("extraction.seed.count") + ": 0")
        : null);
    const presetNames = PRESETS.filter(function (name) {
      return !options.presets || !Object.keys(options.presets).length || options.presets[name];
    });
    const preset = h("select", { ui: "ui.ex.sel.closure_preset", act: "extraction.preset", help: "ex" },
      presetNames.map(function (name) { return h("option", { value: name, text: name }); }));
    const guarantee = h("select", { ui: "ui.ex.sel.guarantee", act: "extraction.guarantee" },
      (options.guarantees && options.guarantees.length ? options.guarantees : ["G0", "G1", "G2", "G3"])
        .map(function (name) { return h("option", { value: name, text: name }); }));
    guarantee.value = state.extractionGuarantee || "G2";
    const boundaryNames = BOUNDARY.filter(function (name) {
      return !options.boundary_policies || !options.boundary_policies.length
        || options.boundary_policies.indexOf(name) >= 0;
    });
    const boundary = h("select", { ui: "ui.ex.sel.boundary_policy", act: "extraction.boundary" },
      boundaryNames.map(function (name) { return h("option", { value: name, text: name }); }));
    const depth = h("input", { type: "number", min: "0", max: "10", value: String(state.extractionDepth || 1),
      ui: "ui.ex.inp.depth", act: "extraction.depth" });
    const ops = h("div", { class: "row", ui: "ui.ex.chk.closure_ops", help: "ex" },
      CLOSURE_OPS.map(function (name) {
        return h("label", {}, h("input", { type: "checkbox", value: name, data: { op: name },
          checked: name === "C_logical" ? "checked" : null, act: "extraction.ops" }), " " + name);
      }));
    function seedMissing() {
      return (seedSelect.value || "multi") === "multi" && !seedUids().length;
    }

    function ensureSeeds() {
      if (!seedMissing()) { return true; }
      U.toast(t("extraction.seed.required"), true);
      return false;
    }

    function seedUids() {
      if (state.selection && state.selection.length) { return state.selection.slice(); }
      return state.selectedUid ? [state.selectedUid] : [];
    }

    function body() {
      const chosen = [];
      ops.querySelectorAll("input").forEach(function (input) { if (input.checked) { chosen.push(input.value); } });
      let params = {};
      try { params = JSON.parse(seedParams.value || "{}"); } catch (error) { params = {}; }
      const predicate = seedSelect.value || "single";
      if (predicate === "multi") { params = { uids: seedUids() }; }
      return {
        revision_id: state.revisionId,
        seeds: [{ predicate: predicate, params: params }],
        closure_ops: chosen, closure_preset: preset.value || null,
        guarantee: guarantee.value, boundary_policy: boundary.value,
        depth: Number(depth.value) || 1, relation_kinds: [], custom: {}, control_queries: [],
      };
    }
    U.extractionPreview = async function () {
      if (!ensureSeeds()) { return; }
      try {
        state.lastExtraction = await api.extractionPreview(body());
        U.setScreen("extraction");
      } catch (error) { U.fail(error); }
    };
    U.extractionApply = async function () {
      if (!ensureSeeds()) { return; }
      try {
        const payload = await api.extractionApply(body());
        state.lastExtraction = payload;
        if (payload.revision_id) { await U.applyMutation(payload); }
        U.toast(t("app.ok"));
        U.setScreen("extraction");
      } catch (error) { U.fail(error); }
    };
    const result = state.lastExtraction;
    const summary = result ? h("div", { class: "stack" },
      U.trainer("extraction"),
      h("div", { class: "grid" },
        Object.keys(result.counters || {}).slice(0, 8).map(function (key) {
          const label = "extraction.counter." + key;
          return H.kpi(t(label) === label ? "extraction.counters" : label, result.counters[key]);
        })),
      h("p", {}, H.pill(result.guarantee_level || "G0", "ok"),
        result.blocking ? " " + t("extraction.blocking") : ""),
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.extraction.export_module", ui: "ui.ex.btn.export_module",
          act: "extraction.export_module" }),
        h("button", { class: "secondary", i18n: "act.extraction.impact_report", ui: "ui.ex.btn.impact_report",
          act: "extraction.impact_report" })),
      moduleList(result),
      H.jsonBlock({ counters: result.counters || {}, loss_report: result.loss_report || {},
        impact: result.impact || {} })) : h("p", { class: "muted", i18n: "app.empty" });
    const panels = h("div", { class: "row", ui: "ui.ex.acc.panels", help: "ex" },
      EX_PANELS.map(function (name) {
        const value = result && result.counters ? (result.counters[name] || 0) : 0;
        return h("span", { class: "pill", text: name + ": " + value });
      }));
    return h("div", { class: "stack" },
      h("div", { class: "stack" },
        h("h4", { i18n: "extraction.seeds" }), seedRows),
      panels,
      h("div", { class: "row" }, preset, guarantee, boundary, depth),
      ops,
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.extraction.preview", ui: "ui.ex.btn.preview",
          act: "extraction.preview", help: "ex" }),
        h("button", { i18n: "act.extraction.apply", ui: "ui.ex.btn.apply", act: "extraction.apply", help: "guarantee" }),
        h("button", { class: "secondary", i18n: "act.extraction.cancel", ui: "ui.ex.btn.cancel",
          act: "extraction.cancel" }),
        h("select", { ui: "ui.ex.menu.cluster", act: "cluster.op", help: "ex" },
          h("option", { value: "", text: t("act.cluster.op") }),
          CLUSTER_OPS.map(function (name) { return h("option", { value: name, text: name }); }))),
      summary);
  }

  const MAPPING_DECISIONS = ["accept", "reject", "defer", "split", "merge", "create_new",
    "keep_a", "keep_b", "preserve_both"];
  const CONFIDENCE = ["all", "high", "medium", "low"];

  function openElement(uid) {
    state.selectedUid = uid;
    U.persist();
    U.setScreen("passport");
  }

  function moduleList(result) {
    const rows = (result && result.elements) || [];
    if (!rows.length) { return h("p", { class: "muted", i18n: "extraction.module.none" }); }
    return h("div", { class: "stack" },
      h("h4", { i18n: "extraction.module.elements" }),
      h("div", { class: "row" }, h("span", { class: "muted", i18n: "extraction.module.selected" }),
        h("span", { class: "pill", text: String((result.module_uids || []).length) }),
        rows.length < (result.module_uids || []).length
          ? h("span", { class: "muted", i18n: "extraction.module.truncated" }) : null),
      h("div", { class: "scroll" }, h("table", {},
        h("thead", {}, h("tr", {},
          ["extraction.module.label", "extraction.module.id", "extraction.module.type",
            "extraction.module.seed"].map(function (key) { return h("th", { text: t(key) }); }))),
        h("tbody", {}, rows.map(function (row) {
          return h("tr", { "data-uid": row.uid, onclick: function () { openElement(row.uid); } },
            h("td", { text: row.label || t("app.none") }),
            h("td", { class: "mono", text: row.native_id }),
            h("td", { text: row.type }),
            h("td", { text: row.seed ? t("extraction.module.yes") : t("extraction.module.no") }));
        })))));
  }

  async function matching() {
    if (!U.needRevision()) { return h("p", { class: "muted", i18n: "element.select" }); }
    const typeFilter = h("select", { ui: "ui.map.sel.filter_type", act: "mapping.filter_type" },
      h("option", { value: "", text: t("graph.filter_types") }),
      ["Equivalent", "SubClassOf", "SuperClassOf", "Related", "Disjoint", "ExactMapping",
        "TransformationMapping", "ManualMapping", "Unresolved"]
        .map(function (name) { return h("option", { value: name, text: name }); }));
    const confFilter = h("select", { ui: "ui.map.sel.filter_confidence", act: "mapping.filter_conf" },
      CONFIDENCE.map(function (name) { return h("option", { value: name, text: name }); }));
    confFilter.value = state.mappingConf || "all";
    let report = state.lastMatching;
    if (!report || !(report.candidates || []).length) {
      report = await api.matchingRun({
        source_revision_id: state.revisionId,
        target_revision_id: state.matchTarget || state.revisionId, threshold: 0.4,
      }).catch(function () { return { mapping_table: [], candidates: [], scores: {} }; });
      state.lastMatching = report;
    }
    const rows = (report.candidates || []).filter(function (candidate) {
      const conf = candidate.score || 0;
      const mode = state.mappingConf || "all";
      if (mode === "high" && conf < 0.85) { return false; }
      if (mode === "medium" && (conf < 0.6 || conf >= 0.85)) { return false; }
      if (mode === "low" && conf >= 0.6) { return false; }
      return true;
    }).slice(0, 60).map(function (candidate) {
      return [
        h("button", { class: "ghost mono", text: candidate.source_uid, act: "mapping.select",
          data: { uid: candidate.source_uid } }),
        h("button", { class: "ghost mono", text: candidate.target_uid, act: "mapping.select",
          data: { uid: candidate.target_uid } }),
        candidate.tier, candidate.score,
        h("div", { class: "row" },
          h("button", { class: "secondary", text: t("act.ai.explain_mapping"),
            ui: "ui.map.btn.explain_candidate", act: "ai.explain_mapping",
            data: { uid: candidate.source_uid } }),
          h("select", { ui: "ui.map.menu.decision", act: "mapping.decide",
            data: { mapping: candidate.id || candidate.source_uid } },
            h("option", { value: "", text: t("act.mapping.decide") }),
            MAPPING_DECISIONS.map(function (name) { return h("option", { value: name, text: name }); }))),
      ];
    });
    const left = h("div", { class: "card mono scroll", ui: "ui.map.canvas.left", help: "map" },
      h("p", { text: (report.unmatched_source || []).slice(0, 40).join(", ") || t("app.none") }));
    const right = h("div", { class: "card mono scroll", ui: "ui.map.canvas.right", help: "map" },
      h("p", { text: (report.unmatched_target || []).slice(0, 40).join(", ") || t("app.none") }));
    return h("div", { class: "stack" },
      h("div", { class: "row" },
        h("button", { i18n: "act.mapping.cascade", ui: "ui.map.btn.run_cascade", act: "mapping.cascade", help: "map" }),
        h("button", { class: "secondary", i18n: "act.mapping.connect", ui: "ui.map.link.visual_connect",
          act: "mapping.connect" }),
        h("button", { class: "secondary", i18n: "act.mapping.left", act: "mapping.left" }),
        h("button", { class: "secondary", i18n: "act.mapping.right", act: "mapping.right" }),
        typeFilter, confFilter),
      h("div", { class: "split" }, left, right),
      h("div", { class: "grid" },
        Object.keys(report.scores || {}).filter(function (key) { return typeof report.scores[key] !== "object"; })
          .map(function (key) { return H.kpi("app.count", report.scores[key]); })),
      h("div", { ui: "ui.map.tbl.candidates", help: "map" },
        H.table(["source", "target", "tier", "score", t("app.more")], rows)));
  }

  const CMP_MODES = ["linked", "integrated", "normalized_merge", "custom_hybrid", "overlay"];
  const CMP_TABS = ["snapshot", "mapping_set", "transformations", "result", "loss", "conflicts",
    "reasoner", "shacl", "regression"];

  async function composition() {
    if (!U.needRevision()) { return h("p", { class: "muted", i18n: "element.select" }); }
    const mode = h("select", { ui: "ui.cmp.sel.mode", act: "composition.mode", help: "cmp" },
      CMP_MODES.map(function (name) { return h("option", { value: name, text: name }); }));
    mode.value = state.compositionMode || "linked";
    const tabs = h("div", { class: "row", ui: "ui.cmp.tab.sandbox", help: "cmp" },
      CMP_TABS.map(function (name) {
        return h("button", { class: state.cmpTab === name ? "" : "secondary", text: name,
          act: "composition.artifact", data: { value: name } });
      }));
    let preview = state.lastComposition;
    if (!preview) {
      preview = await api.compositionPreview({ revision_ids: [state.revisionId], mode: mode.value })
        .catch(function () { return null; });
      state.lastComposition = preview;
    }
    const detail = h("div", { class: "stack" }, U.trainer("composition"),
      h("div", { class: "card" }, H.jsonBlock(preview || {})));
    return h("div", { class: "stack" },
      h("div", { class: "row" }, mode,
        h("button", { class: "secondary", i18n: "act.composition.create_branch", ui: "ui.cmp.btn.create_branch",
          act: "composition.create_branch" }),
        h("button", { class: "secondary", i18n: "act.composition.apply_mappings", ui: "ui.cmp.btn.apply_mappings",
          act: "composition.apply_mappings" }),
        h("button", { class: "secondary", i18n: "act.composition.validate", ui: "ui.cmp.btn.validate",
          act: "composition.validate" }),
        h("button", { class: "secondary", i18n: "act.composition.diff", ui: "ui.cmp.btn.diff", act: "composition.diff" }),
        h("button", { i18n: "act.composition.publish", ui: "ui.cmp.btn.publish", act: "composition.publish" }),
        h("button", { class: "secondary", i18n: "act.composition.discard", ui: "ui.cmp.btn.discard",
          act: "composition.discard" }),
        h("button", { class: "secondary", i18n: "act.composition.score", ui: "ui.cmp.btn.score_detail",
          act: "composition.score" })),
      tabs, detail);
  }

  U.screens.passport = element;
  U.screens.extraction = extraction;
  U.screens.mapping = matching;
  U.screens.composition = composition;
})();

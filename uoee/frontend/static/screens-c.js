/* Экраны C: валидация, сравнение, ИИ, журнал операций, настройки и справка (§13). */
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

  const LABS = ["syntax", "structure", "logic", "constraint", "mapping", "data", "query",
    "regression", "performance", "interop"];
  const LAB_LEVEL = {
    syntax: "L0", structure: "L2", logic: "L6", constraint: "L8", mapping: "L2",
    data: "L9", query: "L7", regression: "L3", performance: "L10", interop: "L11",
  };

  function profileValue(profile, key) {
    if (!profile) { return t("app.empty"); }
    const counts = profile.counts || {};
    const hierarchy = profile.hierarchy || {};
    const semantics = profile.semantics || {};
    const quality = profile.quality || {};
    const expressivity = profile.expressivity || {};
    const score = profile.score || {};
    const map = {
      classes: counts.classes,
      properties: counts.properties,
      individuals: semantics.individuals,
      axioms: semantics.axioms_total,
      restrictions: semantics.restrictions,
      depth: hierarchy.max_depth,
      roots: hierarchy.roots,
      cycles: hierarchy.cycles,
      profile: expressivity.profile,
      labels: percent(quality.label_coverage),
      descriptions: percent(quality.description_coverage),
      score: percent(score.value),
    };
    const value = map[key];
    return value === undefined || value === null || value === "" ? t("app.empty") : String(value);
  }

  function percent(value) {
    return typeof value === "number" ? Math.round(value * 100) + "%" : undefined;
  }

  function profileBlock(profile) {
    const keys = ["classes", "properties", "individuals", "axioms", "restrictions", "depth",
      "roots", "cycles", "profile", "labels", "descriptions", "score"];
    return h("div", { class: "card", ui: "ui.val.tbl.profile", help: "val" },
      h("h3", { i18n: "profile.title" }),
      H.table([t("profile.metric"), t("profile.value")],
        keys.map(function (key) { return [t("profile." + key), profileValue(profile, key)]; })),
      profile && profile.warnings && profile.warnings.length
        ? h("p", { class: "muted", text: profile.warnings.map(function (item) { return item.message_ru; }).join("; ") })
        : null);
  }

  async function validation() {
    if (!U.needRevision()) { return h("p", { class: "muted", i18n: "element.select" }); }
    const lab = state.valLab || "syntax";
    state.valLevel = LAB_LEVEL[lab] || "L3";
    const report = state.lastValidation || null;
    const pending = !report
      ? h("div", { class: "card", ui: "ui.val.panel.idle", help: "val" },
        h("p", { text: t("validation.idle") }),
        h("button", { text: t("act.validation.run_all"), ui: "ui.val.btn.run_idle",
          act: "validation.run_all", help: "val" }))
      : null;
    if (state.profileRevision !== state.revisionId) {
      state.ontologyProfile = await api.ontologyProfile(state.revisionId).catch(function () { return null; });
      state.profileRevision = state.revisionId;
    }
    const profile = state.ontologyProfile;
    const allFindings = (report && report.findings) || [];
    const labFindings = allFindings.filter(function (finding) {
      return finding.level === state.valLevel;
    });
    const findings = labFindings.length ? labFindings : allFindings;
    const tabs = h("div", { class: "row", ui: "ui.val.tab.labs", help: "val" },
      LABS.map(function (name) {
        return h("button", { class: state.valLab === name ? "" : "secondary", text: name,
          act: "validation.lab", data: { value: name } });
      }));
    const rows = findings.slice(0, 80).map(function (finding) {
      return [
        finding.code, finding.severity || "", finding.message_ru || "",
        h("div", { class: "row" },
          h("button", { class: "secondary", text: t("act.validation.goto_element"),
            ui: "ui.val.btn.goto_element", act: "validation.goto_element", data: { uid: finding.element || "" } }),
          h("button", { class: "secondary", text: t("act.validation.explain_error"),
            ui: "ui.val.btn.explain_error", act: "validation.explain_error",
            data: { code: finding.code } })),
      ];
    });
    const gaps = state.unsupported;
    const gapsRows = ((gaps && gaps.items) || []).slice(0, 60).map(function (item) {
      return [item.kind, item.construct, item.reason_ru || "", item.action_ru || ""];
    });
    const gapsBlock = h("div", { class: "card", ui: "ui.val.panel.unsupported", help: "val" },
      h("div", { class: "row" },
        h("strong", { i18n: "validation.unsupported" }),
        h("button", { class: "secondary", i18n: "act.validation.unsupported",
          ui: "ui.val.btn.unsupported", act: "validation.unsupported" })),
      gaps ? h("p", { class: "muted",
        text: t("validation.unsupported.summary") + ": " + gaps.count + " · " +
          Object.keys(gaps.by_kind || {}).map(function (key) { return key + "=" + gaps.by_kind[key]; }).join(", ") })
        : h("p", { class: "muted", i18n: "validation.unsupported.idle" }),
      gaps && gapsRows.length
        ? h("div", { ui: "ui.val.tbl.unsupported", act: "validation.unsupported" },
          H.table([t("validation.unsupported.kind"), t("validation.unsupported.construct"),
            t("validation.unsupported.reason"), t("validation.unsupported.action")], gapsRows))
        : null);
    return h("div", { class: "stack" },
      U.trainer("validation"),
      h("div", { class: "row" },
        h("button", { i18n: "act.validation.run_all", ui: "ui.val.btn.run_all", act: "validation.run_all", help: "val" }),
        h("button", { class: "secondary", i18n: "act.validation.run_level", ui: "ui.val.btn.run_level",
          act: "validation.run_level" }),
        h("button", { class: "secondary", i18n: "act.validation.export_report", ui: "ui.val.btn.export_report",
          act: "validation.export_report" }),
        h("button", { class: "secondary", i18n: "act.validation.gen_tests", ui: "ui.val.btn.gen_tests",
          act: "validation.gen_tests" }),
        h("button", { class: "secondary", i18n: "act.validation.counterexample", ui: "ui.val.btn.counterexample",
          act: "validation.counterexample" }),
        h("button", { class: "secondary", i18n: "act.validation.mutation", ui: "ui.val.btn.mutation",
          act: "validation.mutation" }),
        h("button", { class: "secondary", i18n: "act.validation.profile", ui: "ui.val.link.profile",
          act: "validation.profile" })),
      tabs,
      pending,
      report ? badgesBlock(report) : null,
      report ? h("div", { class: "grid" },
        H.kpi("validation.status", report.status),
        H.kpi("validation.findings", (report.findings || []).length),
        H.kpi("validation.level", report.level)) : null,
      state.errorArticle ? h("div", { class: "card", ui: "ui.val.panel.article", help: "val" },
        h("div", { class: "row" },
          h("strong", { text: state.errorArticle.code + " — " + state.errorArticle.what_ru }),
          h("button", { class: "secondary", text: "×", ui: "ui.val.btn.explain_close",
            act: "validation.explain_close" })),
        h("p", {}, h("strong", { text: t("validation.why") + ": " }), state.errorArticle.why_ru),
        h("p", {}, h("strong", { text: t("validation.what_to_do") + ": " })),
        h("ol", { class: "list" }, (state.errorArticle.todo_ru || []).map(function (step) {
          return h("li", { text: step });
        })),
        h("p", { class: "muted", text: state.errorArticle.example_ru }),
        h("p", { class: "muted",
          text: (state.errorArticle.related || []).join(", ") })) : null,
      h("div", { ui: "ui.val.tbl.findings", help: "val" },
        H.table([t("validation.findings"), t("validation.mechanisms"), "message", t("app.more")], rows)),
      gapsBlock,
      profileBlock(profile));
  }

  function badgesBlock(report) {
    const badges = report.badges || {};
    const order = ["structural", "logical_open_world", "constraint_closed_world", "data"];
    if (!order.some(function (name) { return badges[name]; })) { return null; }
    return h("div", { class: "card", ui: "ui.val.panel.badges", help: "val" },
      h("strong", { i18n: "validation.badges" }),
      H.table([t("validation.mechanisms"), t("validation.status"), t("validation.findings"),
        t("validation.covered"), t("app.more")],
        order.filter(function (name) { return badges[name]; }).map(function (name) {
          const badge = badges[name];
          return [badge.label || name, badge.status, String(badge.findings || 0),
            (badge.levels || []).join(", "),
            [badge.engine, badge.checked, badge.reason].filter(function (part) {
              return part;
            }).join(" · ")];
        })));
  }

  const CHANGE_TYPES = ["added", "removed", "renamed", "type_changed", "property_changed",
    "relation_changed", "axiom_changed", "constraint_changed", "import_changed",
    "namespace_changed", "dependency_changed", "consequence_delta"];
  const DIFF_VIEWS = ["graph", "table", "report"];

  async function diff() {
    if (!state.modelId) { return h("p", { class: "muted", i18n: "app.empty" }); }
    const revisions = state.revisions.length ? state.revisions : [];
    if (!state.diffLeft) { state.diffLeft = revisions.length > 1 ? revisions[1].id : state.revisionId; }
    if (!state.diffRight) { state.diffRight = state.revisionId || (revisions[0] && revisions[0].id); }
    const left = h("select", { ui: "ui.diff.sel.left", act: "diff.left", help: "diff" },
      revisions.map(function (item) {
        return h("option", { value: item.id, text: "#" + item.rev_no + " " + item.branch });
      }));
    left.value = state.diffLeft || "";
    const right = h("select", { ui: "ui.diff.sel.right", act: "diff.right" },
      revisions.map(function (item) {
        return h("option", { value: item.id, text: "#" + item.rev_no + " " + item.branch });
      }));
    right.value = state.diffRight || "";
    const changeType = h("select", { ui: "ui.diff.sel.change_type", act: "diff.filter" },
      h("option", { value: "all", text: t("app.count") }),
      CHANGE_TYPES.map(function (name) { return h("option", { value: name, text: name }); }));
    changeType.value = state.diffFilter || "all";
    const tabs = h("div", { class: "row", ui: "ui.diff.tab.views", help: "diff" },
      DIFF_VIEWS.map(function (name) {
        return h("button", { class: state.diffView === name ? "" : "secondary", text: name,
          act: "diff.view", data: { value: name } });
      }));
    let report = state.lastDiff;
    const sameRevision = state.diffLeft && state.diffLeft === state.diffRight;
    if (!report && sameRevision) {
      report = { changes: [], scores: {}, identical: true };
    } else if (!report && state.diffLeft && state.diffRight) {
      report = await api.diff({ source_revision_id: state.diffLeft, target_revision_id: state.diffRight })
        .catch(function () { return null; });
      state.lastDiff = report;
    }
    const changes = ((report && report.changes) || []).filter(function (change) {
      return (state.diffFilter || "all") === "all" || change.change_type === state.diffFilter;
    });
    const body = state.diffView === "graph"
      ? H.jsonBlock({ scores: (report && report.scores) || {} })
      : state.diffView === "report"
        ? h("pre", { class: "mono scroll", text: "GET /api/v1/diff/report?source_revision_id=" +
          state.diffLeft + "&target_revision_id=" + state.diffRight })
        : H.table([t("diff.changes"), "kind", t("app.more")], changes.slice(0, 100).map(function (change) {
          return [change.element, change.change_type,
            h("button", { class: "secondary", text: t("act.operation.open"), act: "operation.open",
              data: { op: change.element } })];
        }));
    return h("div", { class: "stack" },
      U.trainer("diff"),
      h("div", { class: "row" }, left, right, changeType,
        h("button", { class: "secondary", i18n: "act.diff.compare_branches", ui: "ui.diff.btn.compare_branches",
          act: "diff.compare_branches" }),
        h("button", { class: "secondary", i18n: "act.diff.restore", ui: "ui.diff.btn.restore", act: "diff.restore" }),
        h("button", { class: "secondary", i18n: "act.diff.export", ui: "ui.diff.btn.export", act: "diff.export" })),
      tabs,
      report && report.identical ? h("p", { class: "muted", ui: "ui.diff.note.identical",
        help: "diff", i18n: "diff.identical" }) : null,
      report ? h("div", { class: "grid" },
        Object.keys(report.scores || {}).map(function (key) { return H.kpi("app.count", report.scores[key]); })) : null,
      body);
  }

  const AI_MODES = ["passive", "advisory", "autonomous"];

  async function ai() {
    const functions = await api.aiFunctions().catch(function () { return { functions: [] }; });
    const mode = h("select", { ui: "ui.ai.sel.mode", act: "ai.mode", help: "ai" },
      AI_MODES.map(function (name) { return h("option", { value: name, text: name }); }));
    mode.value = state.aiMode || "advisory";
    const response = state.lastAi;
    const functionSelect = h("select", { ui: "ui.ai.sel.function", act: "ai.function", help: "ai" },
      (functions.functions || []).map(function (item) {
        const name = item.id || item.name || item;
        return h("option", { value: name, text: name });
      }));
    functionSelect.value = state.aiFunction || functionSelect.value;
    const trainerBlock = U.trainer("ai");
    const proposals = h("ul", { class: "list", ui: "ui.ai.list.proposals", help: "ai" },
      (response ? [response] : []).map(function (item) {
        return h("li", {}, h("button", { class: "ghost", text: item.function + " · " +
          (item.confidence !== undefined ? item.confidence : ""), act: "ai.select",
          data: { ledger: item.ledger_id || "" } }));
      }));
    return h("div", { class: "stack" },
      trainerBlock,
      h("div", { class: "row" }, mode, functionSelect,
        h("button", { i18n: "act.ai.run", ui: "ui.ai.btn.run", act: "ai.run" }),
        h("button", { class: "secondary", i18n: "act.ai.approve", ui: "ui.ai.btn.approve", act: "ai.approve" }),
        h("button", { class: "secondary", i18n: "act.ai.reject", ui: "ui.ai.btn.reject", act: "ai.reject" }),
        h("button", { class: "secondary", i18n: "act.ai.explain", ui: "ui.ai.btn.explain", act: "ai.explain" }),
        h("button", { class: "secondary", i18n: "act.ai.rerun", ui: "ui.ai.btn.rerun", act: "ai.rerun" }),
        h("button", { class: "secondary", i18n: "act.ai.engine", ui: "ui.ai.link.engine", act: "ai.engine" })),
      proposals,
      response ? h("div", { class: "card", ui: "ui.ai.row.proposal", help: "ai" },
        h("p", { class: "strong", text: (response.proposal || {}).text_ru || response.function }),
        h("p", { class: "muted", text: t("ai.confidence") + ": " + response.confidence +
          " · " + t("ai.function") + ": " + response.function + " · " + t("ai.ledger") + ": " +
          (response.ledger_id || "") }),
        h("details", {}, h("summary", { i18n: "ai.evidence" }), H.jsonBlock(response))) : null,
      response ? h("div", { class: "card", ui: "ui.ai.row.ledger", help: "ai" }, H.jsonBlock(response)) : null,
      h("details", {}, h("summary", { i18n: "ai.function" }), H.jsonBlock(functions)));
  }

  async function ops() {
    const [operations, jobs] = await Promise.all([
      api.operations().catch(function () { return { operations: [] }; }),
      api.get("/jobs").catch(function () { return { jobs: [] }; }),
    ]);
    const rows = (operations.operations || []).slice(0, 60).map(function (operation) {
      return [
        h("button", { class: "ghost mono", text: operation.kind + " · " + operation.state,
          ui: "ui.tl.row.operation", act: "operation.open", data: { op: operation.id } }),
        operation.state, operation.created_at || "",
        h("div", { class: "row" },
          h("button", { class: "secondary", text: t("act.operation.rollback"), act: "operation.rollback",
            data: { op: operation.id } }),
          h("button", { class: "secondary", text: t("act.operation.restore"), act: "operation.restore",
            data: { revision: (operation.result || {}).revision_id || "" } })),
      ];
    });
    const jobRows = (jobs.jobs || []).slice(0, 20).map(function (job) {
      return [job.id, job.kind, job.state, job.progress,
        h("button", { class: "secondary", text: t("act.job.cancel"), act: "job.cancel", data: { job: job.id } })];
    });
    return h("div", { class: "stack" },
      U.trainer("snapshot"),
      U.trainer("rollback"),
      h("div", { class: "row" },
        h("button", { i18n: "act.operation.undo", ui: "ui.tl.btn.undo", act: "operation.undo", help: "tl" }),
        h("button", { class: "secondary", i18n: "act.operation.redo", ui: "ui.tl.btn.redo", act: "operation.redo" }),
        h("button", { class: "secondary", i18n: "act.operation.rollback", ui: "ui.tl.btn.rollback",
          act: "operation.rollback" }),
        h("button", { class: "secondary", i18n: "act.operation.snapshot", ui: "ui.tl.btn.snapshot",
          act: "operation.snapshot" }),
        h("button", { class: "secondary", i18n: "act.operation.branch", ui: "ui.tl.btn.branch",
          act: "operation.branch" }),
        h("button", { class: "secondary", i18n: "act.operation.restore", ui: "ui.tl.btn.restore",
          act: "operation.restore" }),
        h("button", { class: "secondary", i18n: "act.job.cancel", ui: "ui.tl.btn.job_cancel", act: "job.cancel" })),
      H.table([t("ops.kind"), t("ops.state"), t("ops.created"), t("ops.actions")], rows),
      h("h3", { i18n: "dashboard.operations" }),
      H.table(["ID", "kind", "state", "progress", t("ops.actions")], jobRows));
  }

  const HELP_SECTIONS = ["quickstart", "scenarios", "operations", "glossary", "formats",
    "validation", "shortcuts", "faq", "limits"];
  const HELP_SECTION_KEY = {
    quickstart: "act.help.quick", scenarios: "act.help.section", operations: "act.help.section",
    glossary: "act.help.quick", formats: "act.help.section", validation: "act.help.section",
    shortcuts: "act.help.quick", faq: "act.help.quick", limits: "act.help.section",
  };
  const QUICK_TABS = ["glossary", "faq", "shortcuts"];
  const SHORTCUTS = (window.KEYMAP && window.KEYMAP.shortcuts
    ? window.KEYMAP.shortcuts.map(function (item) { return [item.combo, item.label]; })
    : [["Ctrl+K", "act.palette.open"], ["F1", "act.help.context"]]);

  async function settings() {
    const values = state.settings || {};
    const theme = h("select", { ui: "ui.set.sel.theme", act: "settings.theme", help: "set" },
      ["dark", "dawn", "paper", "contrast"].map(function (name) { return h("option", { value: name, text: name }); }));
    theme.value = values.theme || localStorage.getItem("uoee.theme") || "dark";
    const mode = h("select", { ui: "ui.set.sel.mode", act: "settings.mode" },
      ["compact", "spatial"].map(function (name) { return h("option", { value: name, text: name }); }));
    mode.value = values.ui_mode || "compact";
    const language = h("select", { ui: "ui.set.sel.language", act: "settings.language" },
      [["ru", t("app.lang.ru")], ["en", t("app.lang.en")]].map(function (pair) {
        return h("option", { value: pair[0], text: pair[1] });
      }));
    language.value = window.I18N.state.lang;
    const llm = h("input", { type: "password", ui: "ui.set.inp.llm_key", act: "settings.llm",
      placeholder: t("act.settings.llm"), autocomplete: "off" });
    const allowlist = h("input", { type: "text", ui: "ui.set.inp.allowlist", act: "settings.allowlist",
      value: values.allowlist || "", placeholder: "example.org, data.local" });
    const effects = h("label", { class: "row" }, h("input", { type: "checkbox",
      ui: "ui.set.chk.effects", act: "settings.effects", checked: values.effects ? "checked" : null }),
    " " + t("act.settings.effects"));
    const telemetry = h("label", { class: "row" }, h("input", { type: "checkbox",
      ui: "ui.set.chk.telemetry", act: "settings.telemetry", checked: values.telemetry ? "checked" : null }),
    " " + t("act.settings.telemetry"));
    const hints = h("label", { class: "row" }, h("input", { type: "checkbox",
      ui: "ui.set.chk.hints", act: "settings.hints", checked: state.hints ? "checked" : null }),
    " " + t("act.settings.hints"));
    return h("div", { class: "stack" },
      h("div", { class: "card" },
        h("h3", { i18n: "settings.title" }),
        h("div", { class: "row" }, theme, mode, language),
        h("div", { class: "row" }, llm, allowlist),
        h("div", { class: "row" }, effects, telemetry, hints),
        h("div", { class: "row" },
          h("button", { i18n: "act.settings.save", ui: "ui.set.btn.save", act: "settings.save", help: "set" }),
          h("button", { class: "secondary", i18n: "act.settings.reset", ui: "ui.set.btn.reset",
            act: "settings.reset" }))),
      await capabilitiesCard());
  }

  async function capabilitiesCard() {
    let payload = state.capabilities;
    if (!payload) {
      payload = await api.get("/capabilities").catch(function () { return null; });
      state.capabilities = payload;
    }
    if (!payload) { return null; }
    return h("div", { class: "card", ui: "ui.set.panel.capabilities", help: "set" },
      h("h3", { i18n: "capabilities.title" }),
      h("p", { class: "muted", i18n: "capabilities.policy" }),
      table([t("capabilities.name"), t("capabilities.section"), t("capabilities.port"),
        t("capabilities.reason")],
        (payload.capabilities || []).map(function (item) {
          return [item.title_ru, item.section, item.port || "—", item.reason_ru];
        })),
      h("div", { class: "row" },
        h("button", { class: "secondary", i18n: "act.capabilities.refresh",
          ui: "ui.set.btn.capabilities", act: "capabilities.refresh" })));
  }

  async function helpCenter() {
    const glossary = await api.get("/help/glossary").catch(function () { return { terms: [] }; });
    if (!state.helpCenter) {
      state.helpCenter = await api.get("/help/center").catch(function () { return { sections: [] }; });
    }
    if (!state.helpExamples) {
      state.helpExamples = (await api.get("/help/examples").catch(function () { return { examples: [] }; })).examples || [];
    }
    const searchInput = h("input", { type: "search", ui: "ui.hp.inp.search", act: "help.search",
      placeholder: t("act.help.search"), value: state.helpQuery || "" });
    const sections = h("ul", { class: "tree", ui: "ui.hp.tree.sections", help: "hp" },
      HELP_SECTIONS.map(function (name) {
        return h("li", {}, h("button", { class: state.helpSection === name ? "" : "ghost",
          text: t(HELP_SECTION_KEY[name]) + " · " + name, act: "help.section",
          data: { value: name } }));
      }));
    const quick = h("div", { class: "row", ui: "ui.hp.tab.quick", help: "hp" },
      QUICK_TABS.map(function (name) {
        return h("button", { class: state.helpTab === name ? "" : "secondary", text: name,
          act: "help.quick", data: { value: name } });
      }));
    const query = (state.helpQuery || "").toLowerCase();
    const terms = (glossary.terms || []).filter(function (term) {
      const text = JSON.stringify(term).toLowerCase();
      return !query || text.indexOf(query) >= 0;
    }).slice(0, 40);
    const termRows = terms.map(function (term) {
      return [term.term || term.id || "", term.definition_ru || term.definition || "",
        h("button", { class: "secondary", text: t("act.help.article"), ui: "ui.hp.btn.open_article",
          act: "help.article", data: { topic: term.id || term.term || "" } })];
    });
    const centerSection = ((state.helpCenter || {}).sections || []).filter(function (section) {
      return section.id === state.helpSection;
    })[0];
    const sectionBody = centerSection
      ? h("div", { class: "stack", ui: "ui.hp.panel.article", help: "hp" },
        h("h4", { text: state.lang === "en" ? centerSection.title_en : centerSection.title_ru }),
        h("p", { class: "muted",
          text: state.lang === "en" ? centerSection.intro_en : centerSection.intro_ru }),
        h("ol", { class: "list" }, (centerSection.items || []).map(function (entry) {
          const jump = entry.act
            ? h("button", { class: "ghost", text: t("app.more"), act: entry.act,
              data: { value: entry.title_ru } })
            : null;
          return h("li", {},
            h("strong", { text: state.lang === "en" ? entry.title_en : entry.title_ru }),
            " ",
            h("span", { text: state.lang === "en" ? entry.body_en : entry.body_ru }),
            jump);
        })))
      : null;
    const irTypes = ((window.IR_TYPES || {}).types || []).filter(function (entry) {
      return !query || (entry.type + " " + entry.title_ru + " " + entry.what_ru).toLowerCase()
        .indexOf(query) >= 0;
    });
    const irBody = irTypes.length
      ? h("div", { class: "stack", ui: "ui.hp.panel.ir_types", help: "hp" },
        h("h4", { i18n: "help.ir_types" }),
        h("p", { class: "muted", i18n: "help.ir_types.hint" }),
        H.table([t("element.identity"), "RU", ""], irTypes.map(function (entry) {
          return [entry.type, entry.title_ru, entry.what_ru];
        })))
      : null;
    const quickBody = state.helpTab === "shortcuts"
      ? H.table([t("app.more"), "action"], SHORTCUTS.map(function (pair) {
        return [pair[0], t(pair[1])];
      }))
      : state.helpTab === "faq"
        ? h("ul", { class: "list" },
          ["import", "extraction", "validation", "matching", "composition", "diff", "ai", "export"]
            .map(function (name) {
              return h("li", {}, h("button", { class: "ghost", text: t("help." + name),
                act: "help.article", data: { topic: name } }));
            }))
        : H.table([t("app.more"), t("element.identity"), ""], termRows);
    return h("div", { class: "stack" },
      h("div", { class: "card" },
        h("h3", { i18n: "app.help_title" }),
        h("div", { class: "row" }, searchInput, quick),
        h("div", { class: "split" }, sections,
          h("div", { class: "stack" },
            h("div", { class: "row" },
              h("button", { class: "secondary", i18n: "act.help.tour", ui: "ui.hp.btn.start_tour",
                act: "help.tour" }),
              h("button", { class: "secondary", i18n: "act.help.copy", ui: "ui.hp.btn.copy_example",
                act: "help.copy" }),
              h("button", { class: "secondary", i18n: "act.help.run_example", ui: "ui.hp.btn.run_example",
                act: "help.run_example" }),
              h("button", { class: "secondary", i18n: "act.help.feedback", ui: "ui.hp.btn.report_issue",
                act: "help.feedback" }),
              h("a", { href: "/docs", target: "_blank", ui: "ui.hp.link.external_doc",
                text: t("act.help.external") })),
            h("label", { class: "row" }, h("input", { type: "checkbox",
              ui: "ui.hp.chk.hints_toggle", act: "help.hints", checked: state.hints ? "checked" : null }),
            " " + t("act.help.hints")),
            sectionBody,
            irBody,
            quickBody,
            h("h4", { i18n: "example.title" }),
            h("div", { class: "row" },
              h("select", { ui: "ui.hp.sel.example", act: "help.example_select", help: "hp" },
                (state.helpExamples || []).map(function (example) {
                  return h("option", { value: example.id, text: example.title_ru || example.id,
                    selected: state.helpExampleId === example.id ? "selected" : null });
                }))),
            state.helpExampleResult ? H.table([t("element.identity"), t("app.more")],
              (state.helpExampleResult.checks || []).map(function (check) {
                return [check.path + " " + check.op + " " + JSON.stringify(check.expected),
                  (check.ok ? "OK " : "FAIL ") + JSON.stringify(check.actual)];
              })) : null))));
  }

  U.screens.validation = validation;
  U.screens.diff = diff;
  U.screens.ai = ai;
  U.screens.timeline = ops;
  U.screens.settings = settings;
  U.screens.help = helpCenter;
})();

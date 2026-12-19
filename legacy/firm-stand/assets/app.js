(function () {
  "use strict";

  var State = {
    view: "overview",
    firmId: "tennet",
    modelId: "merit",
    params: {},
    autoRotate: true,
    mode: "surface",
    specOpen: false,
    pipeTimer: null
  };
  var App = { scene: null, heroScene: null };
  var viewEl, modalEl, modalBody, modalTitle;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }
  function fmtVal(v, dec) {
    if (typeof v === "number") { if (!isFinite(v)) return "—"; return v.toFixed(dec == null ? 1 : dec); }
    return String(v);
  }
  function pct(x) { return (x * 100).toFixed(1) + "%"; }
  function lin(a, b, n) { var o = [], d = (b - a) / (n - 1); for (var i = 0; i < n; i++) o.push(a + i * d); return o; }

  /* ---------------- init ---------------- */
  function initParams() {
    Models.list.forEach(function (m) {
      State.params[m.id] = {};
      m.params.forEach(function (p) { State.params[m.id][p.id] = p.value; });
    });
  }

  function updateChip() {
    var model = Models.byId[State.modelId];
    var firm = Firms.byId[State.firmId] || Firms.list[0];
    if (State.view === "stand" && model && Firms.byId[model.firmId]) firm = Firms.byId[model.firmId];
    $("#chip-firm").textContent = firm.short;
    $("#chip-id").textContent = Firms.standId(firm, model);
  }

  function teardown() {
    if (App.scene) { App.scene.stop(); App.scene = null; }
    if (App.heroScene) { App.heroScene.stop(); App.heroScene = null; }
    if (State.pipeTimer) { clearTimeout(State.pipeTimer); State.pipeTimer = null; }
  }

  function setView(v) {
    if (["overview", "dossier", "stand", "pipeline", "architecture"].indexOf(v) < 0) v = "overview";
    State.view = v;
    teardown();
    $$(".nav-item").forEach(function (b) { b.classList.toggle("active", b.dataset.view === v); });
    render();
    updateChip();
    try { history.replaceState(null, "", "#" + v); } catch (e) {}
    window.scrollTo(0, 0);
    viewEl.focus({ preventScroll: true });
  }

  function render() {
    if (State.view === "overview") renderOverview();
    else if (State.view === "dossier") renderDossier();
    else if (State.view === "stand") renderStand();
    else if (State.view === "pipeline") renderPipeline();
    else renderArchitecture();
  }

  /* ---------------- overview ---------------- */
  function renderOverview() {
    var stats = [
      ["32,620", "domain nodes", "reference graph"],
      ["31,584", "model nodes", "formulas & models"],
      ["2,045", "numeric series", "linked data"],
      ["2,826", "sections", "energy system of NL"]
    ];
    var cards = Firms.list.map(function (f) {
      var m = Firms.matchesFor(f, 1)[0];
      var model = Firms.primaryModel(f);
      return '<article class="firm-card" data-firm="' + f.id + '">' +
        '<div class="fc-top"><div><div class="fc-name">' + esc(f.short) + '</div><div class="fc-sector">' + esc(f.sector) + '</div></div>' +
        '<span class="status-pill ready">' + esc(f.status) + '</span></div>' +
        '<div class="fc-model">' + esc(model.title) + '<br><span class="faint mono" style="font-size:9px;letter-spacing:.08em">' + esc(model.atlasNode) + '</span></div>' +
        '<div class="fc-foot"><span class="fc-score">' + (m ? (m.score * 100).toFixed(1) + "% match" : "—") + '</span><span class="mono faint" style="font-size:9px">open dossier →</span></div>' +
        '</article>';
    }).join("");

    var flow = [
      ["01", "Company intelligence", "Public profile, products, strategy and hiring signals."],
      ["02", "Atlas node match", "Rank the knowledge graph against the firm's language."],
      ["03", "Model aggregation", "Collect every model linked to the matched nodes."],
      ["04", "Stand composition", "Bind one model to the universal runtime."],
      ["05", "Personal offer", "A reference, a working stand and a specific hypothesis."]
    ].map(function (s) {
      return '<div class="flow-step"><div class="fs-num">' + s[0] + '</div><h4>' + s[1] + '</h4><p>' + s[2] + '</p></div>';
    }).join("");

    viewEl.innerHTML =
      '<section class="hero">' +
        '<div class="hero-copy">' +
          '<p class="kicker">Demonstration prototype · Atlas → firm</p>' +
          '<h1 class="display">The <em>mathematical</em><br>stand of the Atlas.</h1>' +
          '<p class="lede">31,584 model nodes are a reference book. This is the other half: one runtime that turns any node into an interactive, firm-specific demonstration — sliders, indicators, charts and a 3D parameter landscape.</p>' +
          '<div class="hero-actions"><button class="btn primary" data-go="stand">Open the stand →</button><button class="btn" data-go="pipeline">Run the pipeline</button></div>' +
        '</div>' +
        '<div class="hero-stage"><canvas id="hero-canvas"></canvas><span class="stage-tag">U3VE · live</span><span class="stage-label">z = sin(1.7x)·cos(1.5y) + 0.4·sin(3.1x+y)</span></div>' +
      '</section>' +
      '<div class="stat-row">' + stats.map(function (s) {
        return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span><em>' + s[2] + '</em></div>';
      }).join("") + '</div>' +
      '<div class="section-head"><h2>How a stand is produced</h2><span class="section-note">one pipeline · not eight separate jobs</span></div>' +
      '<div class="flow">' + flow + '</div>' +
      '<div class="section-head"><h2>Firm dossiers</h2><span class="section-note">real Dutch energy companies · illustrative models</span></div>' +
      '<div class="firm-grid">' + cards + '</div>' +
      '<div class="note cyan" style="margin-top:22px"><b>Read this as a prototype.</b> The firms are real and their public domain language is used for matching. The models are standard, source-cited energy models with illustrative parameters. Nothing here is a claim of a pre-existing client product.</div>';

    var canvas = $("#hero-canvas");
    if (canvas) {
      var xs = lin(-1, 1, 40), ys = lin(-1, 1, 40);
      var z = ys.map(function (y) { return xs.map(function (x) { return Math.sin(1.7 * x) * Math.cos(1.5 * y) + 0.4 * Math.sin(3.1 * x + y); }); });
      App.heroScene = new Scene3D(canvas, { auto: true, yaw: -0.7, pitch: 0.95, scale: 0.92 });
      App.heroScene.setSurface({ x: xs, y: ys, z: z, xLabel: "x", yLabel: "y", zLabel: "f(x,y)", unit: "", dec: 2, marker: { x: 0.2, y: -0.35 } });
    }
  }

  /* ---------------- dossier ---------------- */
  function renderDossier() {
    var firm = Firms.byId[State.firmId] || Firms.list[0];
    var model = Models.byId[State.modelId];
    if (!model || model.firmId !== firm.id) { model = Firms.primaryModel(firm); State.modelId = model.id; }
    var pack = Firms.portfolioFor(firm);
    var matches = pack.matches;
    var maxScore = matches.length ? matches[0].score : 1;
    var id = Firms.standId(firm, model);

    var matchHTML = matches.map(function (m) {
      var w = Math.max(4, m.score / maxScore * 100);
      var tags = m.node.models.map(function (mid) {
        var mm = Models.byId[mid];
        return mm ? '<span class="tag' + (mm.firmId === firm.id ? " warm" : "") + '">' + esc(mm.title) + '</span>' : "";
      }).join("");
      return '<div class="match"><div class="match-top"><span class="match-title">' + esc(m.node.title) + '</span><span class="match-score">' + (m.score * 100).toFixed(1) + '%</span></div>' +
        '<div class="match-sub">' + esc(m.node.section) + ' · ' + esc(m.node.id) + '</div>' +
        '<div class="match-bar"><i style="width:' + w.toFixed(1) + '%"></i></div>' +
        (tags ? '<div class="match-models">' + tags + '</div>' : "") + '</div>';
    }).join("");

    var portfolioHTML = pack.portfolio.map(function (a) {
      var mm = Models.byId[a.id];
      if (!mm) return "";
      var sel = mm.id === model.id ? " selected" : "";
      return '<div class="model-pick-card' + sel + '" data-model="' + mm.id + '">' +
        '<div class="mp-meta">' + esc(mm.sector) + ' · ' + esc(mm.family) + '</div>' +
        '<div class="mp-title">' + esc(mm.title) + '</div>' +
        '<div class="mp-score">relevance ' + a.score.toFixed(3) + ' · ' + a.nodes.length + ' node(s)</div>' +
        '</div>';
    }).join("");

    viewEl.innerHTML =
      '<div class="dossier">' +
        '<div class="dossier-col">' +
          '<div class="panel">' +
            '<div class="firm-head"><p class="kicker">Firm dossier · ' + esc(firm.code) + '</p><h1>' + esc(firm.name) + '</h1></div>' +
            '<div class="firm-meta"><span>' + esc(firm.sector) + '</span><span>' + esc(firm.hq) + '</span><span>' + esc(firm.size) + '</span></div>' +
            '<p class="profile-text" style="margin-top:16px">' + esc(firm.profile) + '</p>' +
            '<div class="divider"></div>' +
            '<div class="panel-title" style="margin-bottom:10px">Signals detected</div>' +
            '<div class="row">' + firm.signals.map(function (s) { return '<span class="tag">' + esc(s) + '</span>'; }).join("") + '</div>' +
            '<div class="divider"></div>' +
            '<div class="panel-title" style="margin-bottom:8px">Public sources</div>' +
            '<div class="stack" style="gap:5px">' + firm.sources.map(function (s) { return '<a class="src" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a>'; }).join("") + '</div>' +
          '</div>' +
          '<div class="panel">' +
            '<div class="panel-head"><span class="panel-title">Pain hypotheses</span><span class="panel-tag">to validate</span></div>' +
            '<ul class="pain-list">' + firm.pains.map(function (p) { return '<li class="pain"><span class="pain-mark">▸</span><p>' + esc(p) + '</p></li>'; }).join("") + '</ul>' +
          '</div>' +
        '</div>' +
        '<div class="dossier-col">' +
          '<div class="panel">' +
            '<div class="panel-head"><span class="panel-title">Atlas node match</span><span class="panel-tag">tf-idf · top 6</span></div>' +
            '<div class="stack" style="gap:0">' + matchHTML + '</div>' +
            '<div class="note" style="margin-top:14px"><b>Production:</b> replace TF-IDF with a domain embedding index and a human-reviewed gold set. The interface stays the same.</div>' +
          '</div>' +
        '</div>' +
        '<div class="dossier-col">' +
          '<div class="panel">' +
            '<div class="panel-head"><span class="panel-title">Model portfolio</span><span class="panel-tag">' + pack.portfolio.length + ' modules</span></div>' +
            '<div class="model-pick">' + portfolioHTML + '</div>' +
          '</div>' +
          '<div class="panel">' +
            '<div class="id-block"><div class="id-label">unique stand reference</div><div class="id-value">' + esc(id) + '</div><div class="id-note">folder /firms/' + esc(firm.id) + '/ · model ' + esc(model.id) + '<br>' + esc(Firms.standUrl(firm, model)) + '</div></div>' +
            '<div class="row" style="margin-top:14px">' +
              '<button class="btn small primary" data-go="stand">Open stand →</button>' +
              '<button class="btn small" data-email>Preview offer</button>' +
            '</div>' +
            '<button class="btn small ghost" data-pipeline style="margin-top:8px;width:100%;justify-content:center">Run full pipeline</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    updateChip();
  }

  /* ---------------- universal stand ---------------- */
  function renderStand() {
    teardown();
    var model = Models.byId[State.modelId] || Models.list[0];
    State.modelId = model.id;
    var firm = Firms.byId[model.firmId] || Firms.list[0];
    var params = State.params[model.id];
    var preview = model.compute(params);

    var groups = {};
    Models.list.forEach(function (m) { (groups[m.sector] = groups[m.sector] || []).push(m); });
    var listHTML = Object.keys(groups).map(function (g) {
      return '<div class="ml-group">' + esc(g) + '</div>' + groups[g].map(function (m) {
        return '<button class="ml-item' + (m.id === model.id ? " active" : "") + '" data-model="' + m.id + '"><span class="ml-name">' + esc(m.title) + '</span><span class="ml-firm">' + esc(m.firm) + '</span></button>';
      }).join("");
    }).join("");

    var ctrlHTML = model.params.map(function (p) {
      return '<div class="ctrl">' +
        '<div class="ctrl-top"><span class="ctrl-label">' + esc(p.label) + '</span><span class="ctrl-value" data-val="' + p.id + '">' + fmtVal(params[p.id], p.dec) + ' <small>' + esc(p.unit) + '</small></span></div>' +
        '<input type="range" data-param="' + p.id + '" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' + params[p.id] + '">' +
        '<div class="ctrl-scale"><span>' + p.min + '</span><span>' + p.max + '</span></div>' +
        '</div>';
    }).join("");

    var sources = model.sources.map(function (s) { return '<a class="src" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a>'; }).join(" · ");

    viewEl.innerHTML =
      '<div class="stand-top">' +
        '<div><p class="kicker">Universal stand · one runtime</p><h1 class="stand-title">' + esc(model.title) + '</h1>' +
          '<div class="stand-sub"><span>' + esc(model.firm) + '</span><span>' + esc(model.atlasNode) + '</span><span>' + esc(model.family) + '</span><span>' + esc(Firms.standId(firm, model)) + '</span></div></div>' +
        '<div class="row"><button class="btn small" data-go="dossier">← dossier</button><button class="btn small" data-email>offer</button></div>' +
      '</div>' +
      '<div class="stand-grid">' +
        '<aside class="panel"><div class="panel-title" style="margin-bottom:8px">Modules</div><div class="model-list">' + listHTML + '</div><div class="note cyan" style="margin-top:16px;font-size:10.5px">The engine is domain-blind. Every module below conforms to the same contract.</div></aside>' +
        '<div class="stage-wrap">' +
          '<div class="stage">' +
            '<canvas id="stage-canvas"></canvas>' +
            '<div class="stage-hud"><span class="hud-tag">surface · <b id="hud-z">' + esc(model.surface ? "" : "") + '</b></span><span class="hud-tag">grid 34 × 34</span></div>' +
            '<div class="stage-tools"><button data-mode="surface" class="on">surface</button><button data-mode="wire">wire</button><button data-rotate class="' + (State.autoRotate ? "on" : "") + '">auto</button><button data-reset>reset</button></div>' +
            '<div class="stage-legend"><span><i style="background:#5ef2ff"></i>low</span><span><i style="background:#ffd9a0"></i>high</span><span><i style="background:#ffb15c"></i>current</span></div>' +
            '<div class="stage-hint">drag to orbit · wheel to zoom</div>' +
          '</div>' +
          '<div class="chart-grid" id="charts"></div>' +
          '<div class="panel">' +
            '<div class="panel-head"><span class="panel-title">Model · ' + esc(model.id) + '</span><span class="panel-tag">' + esc(model.family) + '</span></div>' +
            '<p class="mono" style="font-size:11.5px;line-height:1.6;color:#9fd8e4;margin:0 0 12px">' + esc(model.math) + '</p>' +
            '<p class="profile-text" style="font-size:12.5px;margin:0 0 12px">' + esc(model.summary) + '</p>' +
            '<div class="mono small faint" style="line-height:1.7">' + preview.notes.map(function (n) { return "· " + esc(n); }).join("<br>") + '</div>' +
            '<div class="divider"></div><div class="mono small" style="line-height:1.9">' + sources + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="controls">' +
          '<div class="panel"><div class="panel-head"><span class="panel-title">Parameters</span><span class="panel-tag">live</span></div><div class="ctrl-group" id="controls">' + ctrlHTML + '</div></div>' +
          '<div class="panel"><div class="panel-head"><span class="panel-title">Indicators</span><span class="panel-tag">computed</span></div><div class="ind-list" id="indicators"></div></div>' +
          '<div class="panel"><button class="spec-toggle" data-spec-toggle><span class="panel-title">Model spec</span><span class="mono small">' + (State.specOpen ? "▾" : "▸") + '</span></button><pre class="spec-code" id="spec" style="display:' + (State.specOpen ? "block" : "none") + '"></pre></div>' +
        '</div>' +
      '</div>';

    // scene
    var canvas = $("#stage-canvas");
    App.scene = new Scene3D(canvas, { auto: State.autoRotate, yaw: -0.6, pitch: 0.94 });
    App.scene.setMode(State.mode);

    // controls
    var ctrlBox = $("#controls");
    var pending = null;
    ctrlBox.addEventListener("input", function (e) {
      var inp = e.target.closest("input[data-param]");
      if (!inp) return;
      var pid = inp.dataset.param, val = parseFloat(inp.value);
      params[pid] = val;
      var p = model.params.filter(function (x) { return x.id === pid; })[0];
      var valEl = ctrlBox.querySelector('[data-val="' + pid + '"]');
      if (valEl) valEl.innerHTML = fmtVal(val, p.dec) + " <small>" + esc(p.unit) + "</small>";
      if (pending) clearTimeout(pending);
      pending = setTimeout(function () { updateStand(model, params); }, 40);
    });

    // stage tools
    $$(".stage-tools [data-mode]").forEach(function (b) {
      b.addEventListener("click", function () {
        State.mode = b.dataset.mode;
        $$(".stage-tools [data-mode]").forEach(function (x) { x.classList.toggle("on", x === b); });
        if (App.scene) App.scene.setMode(State.mode);
      });
    });
    var rot = $(".stage-tools [data-rotate]");
    if (rot) rot.addEventListener("click", function () {
      State.autoRotate = !State.autoRotate;
      rot.classList.toggle("on", State.autoRotate);
      if (App.scene) App.scene.setAuto(State.autoRotate);
    });
    var reset = $(".stage-tools [data-reset]");
    if (reset) reset.addEventListener("click", function () { if (App.scene) App.scene.reset(); });

    var st = $("[data-spec-toggle]");
    if (st) st.addEventListener("click", function () {
      State.specOpen = !State.specOpen;
      $("#spec").style.display = State.specOpen ? "block" : "none";
      st.querySelector("span:last-child").textContent = State.specOpen ? "▾" : "▸";
    });

    updateStand(model, params);
    updateChip();
  }

  function updateStand(model, params) {
    var res = model.compute(params);
    var indEl = $("#indicators");
    if (indEl) {
      indEl.innerHTML = res.indicators.map(function (i) {
        return '<div class="ind ' + (i.tone || "") + '"><span class="ind-label">' + esc(i.label) + '</span><span class="ind-val">' + fmtVal(i.value, i.dec) + (i.unit ? ' <small>' + esc(i.unit) + '</small>' : '') + '</span></div>';
      }).join("");
    }
    var chartEl = $("#charts");
    if (chartEl) {
      chartEl.innerHTML = res.charts.map(function (c) {
        var svg = c.type === "bar" ? Charts.bar(c) : Charts.line(c);
        return '<div class="chart-card"><h5>' + esc(c.title) + '</h5>' + svg + '</div>';
      }).join("");
    }
    if (App.scene) App.scene.setSurface(res.surface);
    var specEl = $("#spec");
    if (specEl) specEl.innerHTML = highlightJSON(specObject(model, params, res));
    var hud = $("#hud-z");
    if (hud) hud.textContent = res.surface.zLabel;
  }

  function specObject(model, params, res) {
    return {
      spec_version: "1.0",
      runtime: "umio-stand/1.0",
      model_id: model.id,
      atlas_node: model.atlasNode,
      firm: model.firm,
      family: model.family,
      formula: model.math,
      params: params,
      outputs: {
        indicators: res.indicators.map(function (i) { return i.label; }),
        charts: res.charts.map(function (c) { return { title: c.title, type: c.type }; }),
        surface: { x: res.surface.xLabel, y: res.surface.yLabel, z: res.surface.zLabel, grid: [res.surface.x.length, res.surface.y.length] }
      },
      sources: model.sources.map(function (s) { return s.label; })
    };
  }

  function highlightJSON(obj) {
    var s = JSON.stringify(obj, null, 2);
    return s.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, function (m) {
      var cls = "n";
      if (/^"/.test(m)) cls = /:$/.test(m) ? "k" : "s";
      return '<span class="' + cls + '">' + m + '</span>';
    });
  }

  /* ---------------- pipeline ---------------- */
  function renderPipeline() {
    var firm = Firms.byId[State.firmId] || Firms.list[0];
    if (!Models.byId[State.modelId] || Models.byId[State.modelId].firmId !== firm.id) {
      State.modelId = firm.modelId;
    }
    var steps = Firms.pipeline(firm);
    var chips = Firms.list.map(function (f) {
      return '<button class="tag" data-pipe-firm="' + f.id + '" style="cursor:pointer;padding:6px 9px;' + (f.id === firm.id ? 'color:#5ef2ff;border-color:#5ef2ff' : '') + '">' + esc(f.short) + '</button>';
    }).join("");

    viewEl.innerHTML =
      '<p class="kicker">Pipeline · simulated end to end</p>' +
      '<h1 class="display" style="font-size:clamp(34px,4.4vw,54px)">From a company<br>to a <em>working stand</em>.</h1>' +
      '<p class="lede">Six deterministic stages. In production stages 1–3 call public sources, the Atlas index and an embedding model; stage 4 binds a module to this runtime; stages 5–6 create identity and the offer. The demo simulates the network calls and logs every decision.</p>' +
      '<div class="row" style="margin:24px 0 18px">' +
        '<span class="mono small faint" style="letter-spacing:.14em;text-transform:uppercase">firm</span>' + chips +
        '<button class="btn primary small" id="run-pipe" style="margin-left:auto">Run pipeline →</button>' +
      '</div>' +
      '<div class="pipe-grid">' +
        '<div class="panel"><div class="pipe-steps" id="pipe-steps">' + steps.map(function (s, i) {
          return '<div class="pipe-step" data-step="' + i + '"><div class="ps-num">' + (i + 1) + '</div><div><h4>' + esc(s.title) + '</h4><p>' + esc(s.detail) + '</p></div><div class="ps-state">queued</div></div>';
        }).join("") + '</div></div>' +
        '<div class="panel"><div class="panel-head"><span class="panel-title">Run log</span><span class="panel-tag">' + esc(firm.short) + '</span></div><div class="console" id="pipe-console"><div class="ln"><span class="t">[--]</span> ready. press run.</div></div></div>' +
      '</div>' +
      '<div id="pipe-result"></div>';

    $("#run-pipe").addEventListener("click", runPipeline);
    updateChip();
  }

  function runPipeline() {
    var firm = Firms.byId[State.firmId] || Firms.list[0];
    State.modelId = firm.modelId;
    var steps = Firms.pipeline(firm);
    var consoleEl = $("#pipe-console");
    consoleEl.innerHTML = "";
    $$(".pipe-step").forEach(function (el) { el.classList.remove("active", "done"); el.querySelector(".ps-state").textContent = "queued"; });
    $("#pipe-result").innerHTML = "";
    var btn = $("#run-pipe"); if (btn) { btn.disabled = true; btn.textContent = "Running…"; }
    var i = 0;

    function log(txt, cls) {
      var d = document.createElement("div");
      d.className = "ln";
      d.innerHTML = '<span class="t">[' + String(i + 1).padStart(2, "0") + ']</span> ' + (cls ? '<span class="' + cls + '">' + esc(txt) + "</span>" : esc(txt));
      consoleEl.appendChild(d);
      consoleEl.scrollTop = consoleEl.scrollHeight;
    }

    function step() {
      if (i > 0) {
        var prev = $('.pipe-step[data-step="' + (i - 1) + '"]');
        if (prev) { prev.classList.remove("active"); prev.classList.add("done"); prev.querySelector(".ps-state").textContent = "done"; }
      }
      if (i >= steps.length) { finish(firm, steps); return; }
      var el = $('.pipe-step[data-step="' + i + '"]');
      if (el) { el.classList.add("active"); el.querySelector(".ps-state").textContent = "running"; }
      log("▸ " + steps[i].title, "hi");
      steps[i].log.forEach(function (l) { log(l); });
      i++;
      State.pipeTimer = setTimeout(step, 780);
    }
    step();
  }

  function finish(firm, steps) {
    var model = Firms.primaryModel(firm);
    var matches = Firms.matchesFor(firm, 5);
    var id = Firms.standId(firm, model);
    var offer = Firms.email(firm, model, matches);
    var allDone = $$(".pipe-step");
    allDone.forEach(function (el) { el.classList.remove("active"); el.classList.add("done"); el.querySelector(".ps-state").textContent = "done"; });
    var consoleEl = $("#pipe-console");
    var d = document.createElement("div"); d.className = "ln"; d.innerHTML = '<span class="ok">✓ pipeline complete — stand ' + esc(id) + " is ready</span>"; consoleEl.appendChild(d);
    consoleEl.scrollTop = consoleEl.scrollHeight;
    var btn = $("#run-pipe"); if (btn) { btn.disabled = false; btn.textContent = "Run again →"; }

    var matchHTML = matches.map(function (m) {
      return '<div class="match"><div class="match-top"><span class="match-title">' + esc(m.node.title) + '</span><span class="match-score">' + (m.score * 100).toFixed(1) + '%</span></div><div class="match-sub">' + esc(m.node.section) + ' · ' + esc(m.node.id) + '</div></div>';
    }).join("");

    $("#pipe-result").innerHTML =
      '<div class="grid-2" style="margin-top:18px">' +
        '<div class="panel"><div class="panel-head"><span class="panel-title">Matched nodes</span><span class="panel-tag">top 5</span></div>' + matchHTML + '</div>' +
        '<div class="panel"><div class="panel-head"><span class="panel-title">Produced artefacts</span><span class="panel-tag">ready</span></div>' +
          '<dl class="kv"><dt>stand</dt><dd>' + esc(model.title) + '</dd><dt>model</dt><dd>' + esc(model.id) + ' · ' + esc(model.family) + '</dd><dt>subject</dt><dd>' + esc(offer.subject) + '</dd><dt>compliance</dt><dd>opt-out included · public data only</dd></dl>' +
          '<div class="id-block" style="margin-top:14px"><div class="id-label">unique stand reference</div><div class="id-value">' + esc(id) + '</div><div class="id-note">' + esc(offer.url) + '</div></div>' +
          '<div class="row" style="margin-top:14px"><button class="btn small primary" data-go="stand">Open stand →</button><button class="btn small" data-email>Preview offer</button></div>' +
        '</div>' +
      '</div>';
  }

  /* ---------------- architecture ---------------- */
  function renderArchitecture() {
    var layers = [
      ["DRE / ONTO-MATH", "Knowledge", "32,620 domain nodes, 2,826 sections, 2,045 numeric series. Each node carries an identity, a section, a description and the models attached to it."],
      ["Mathematical Atlas", "Models", "31,584 model nodes. A model is a formula, its variables, its domain of validity and the data series it consumes."],
      ["UMM", "Execution", "A module exposes parameters and a compute function. The engine calls it; it does not care whether the domain is heat, wind or hydrogen."],
      ["UMIO", "Interface", "A declarative output contract: indicators, charts and a 2D parameter surface. The stand builds its UI from this description, not from bespoke code."],
      ["U3VE", "Visualisation", "A scene compiler turns the parameter surface into geometry, then a holographic renderer draws it. One engine, every model."],
      ["Dossier + Offer", "Commerce", "Matcher, portfolio, unique reference and a personalised offer. The commercial layer, separated from the mathematics."]
    ];
    var layerHTML = layers.map(function (l) {
      return '<div class="arch-layer"><div class="al-head"><h4>' + esc(l[1]) + '</h4><span class="al-code">' + esc(l[0]) + '</span></div><p>' + esc(l[2]) + '</p></div>';
    }).join("");

    var rows = [
      ["Declarative stand runtime", "working in this page", "2–4 weeks", "low"],
      ["3D parameter surface (U3VE-mini)", "working in this page", "3–6 weeks", "medium"],
      ["Atlas node matching", "TF-IDF, working", "2–4 weeks + eval set", "low"],
      ["Automatic model synthesis by AI", "not implemented", "research / human-in-loop", "high"],
      ["Live firm + ENTSO-E ingestion", "simulated", "4–8 weeks", "medium"],
      ["Per-firm isolation and deployment", "not implemented", "2–4 weeks", "medium"],
      ["Cold email at 100/day", "simulated", "1–2 weeks + legal", "high"]
    ];
    var tableHTML = rows.map(function (r) {
      var badge = r[3] === "low" ? "low" : r[3] === "medium" ? "mid" : "high";
      return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td><td><span class="badge ' + badge + '">' + esc(r[3]) + '</span></td></tr>';
    }).join("");

    var spec = '{\n  "model_id": "heat",\n  "atlas_node": "ATL-HEAT-DISTRICT",\n  "family": "degree-day model",\n  "params": { "ua": 8, "indoor": 20, "hw": 25 },\n  "outputs": {\n    "indicators": ["Annual heat demand", "Peak load", "..."],\n    "charts": ["Monthly heat demand", "Load-duration curve"],\n    "surface": { "x": "UA", "y": "indoor", "z": "GWh/yr" }\n  }\n}';

    viewEl.innerHTML =
      '<p class="kicker">Architecture · what is actually running</p>' +
      '<h1 class="display" style="font-size:clamp(34px,4.6vw,58px)">One contract,<br><em>many</em> models.</h1>' +
      '<p class="lede">The stand is not a folder of bespoke applications. It is three contracts — knowledge, computation, interaction — plus a commercial layer. Five different mathematical families already run on the same engine in this page.</p>' +
      '<div class="arch-grid" style="margin-top:28px">' + layerHTML + '</div>' +
      '<div class="section-head"><h2>The module contract</h2><span class="section-note">params in · indicators + charts + surface out</span></div>' +
      '<div class="grid-2">' +
        '<div class="panel"><div class="panel-head"><span class="panel-title">Model spec</span><span class="panel-tag">umio/1.0</span></div><pre class="spec-code" style="max-height:none">' + esc(spec) + '</pre></div>' +
        '<div class="panel"><div class="panel-head"><span class="panel-title">Why this is the hard part</span></div>' +
          '<p class="profile-text" style="font-size:12.5px">The universal layer is not the hologram. It is the <b>safe, validated translation</b> from a mathematical model into a UI: which variables become sliders, which become indicators, what ranges are meaningful, and how a chart is checked against the formula.</p>' +
          '<div class="note" style="margin-top:12px"><b>Do not</b> compile arbitrary formulas into JavaScript or GLSL without a parser, an allow-list of operations, range checks and computation limits. This demo uses a small safe expression parser for exactly that reason.</div>' +
          '<div class="note cyan" style="margin-top:10px"><b>Do not</b> claim a pre-existing product. The honest framing is: existing platform + new demonstration prototype + scoped production solution.</div>' +
        '</div>' +
      '</div>' +
      '<div class="section-head"><h2>Feasibility, honestly</h2><span class="section-note">estimate · not a promise</span></div>' +
      '<div class="panel" style="padding:0;overflow:auto"><table class="table"><thead><tr><th>Component</th><th>Status here</th><th>Rough effort</th><th>Risk</th></tr></thead><tbody>' + tableHTML + '</tbody></table></div>' +
      '<div class="section-head"><h2>What this proves</h2><span class="section-note">and what it does not</span></div>' +
      '<div class="grid-2">' +
        '<div class="note cyan"><b>Proves:</b> a single runtime can host merit-order optimisation, a wind power curve, a degree-day heat model, an electrolyser cost model and a PV response surface — with live sliders, indicators, charts and a 3D landscape, from declarative specs.</div>' +
        '<div class="note"><b>Does not prove:</b> automatic model synthesis, live scraping, multi-tenant isolation, deliverability of 100 cold emails/day, or that any firm will convert. Those are the next pilots, not features of this page.</div>' +
      '</div>';
  }

  /* ---------------- modal ---------------- */
  function showModal(title, html) {
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modalEl.hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    modalEl.hidden = true;
    modalBody.innerHTML = "";
    document.body.style.overflow = "";
  }

  function showOffer(firm, model) {
    var matches = Firms.matchesFor(firm, 6);
    var e = Firms.email(firm, model, matches);
    showModal("Personalised offer · " + firm.short,
      '<div class="spread" style="margin-bottom:12px;align-items:flex-start"><div><div class="mono small faint" style="letter-spacing:.16em">SUBJECT</div><div class="subj" style="font-size:13px;margin-top:4px">' + esc(e.subject) + '</div></div><button class="btn small" id="copy-offer">Copy</button></div>' +
      '<pre class="email">' + esc(e.body) + '</pre>' +
      '<div class="note cyan" style="margin-top:14px"><b>Demo only — nothing is sent.</b> Production requires a lawful basis, a suppression list, an opt-out, and SPF/DKIM/DMARC. Cold B2B email in the Netherlands is constrained by the Telecommunications Act and GDPR.</div>' +
      '<div class="mono small faint" style="margin-top:10px">' + esc(e.id) + " · " + esc(e.url) + '</div>');
    var copy = $("#copy-offer");
    if (copy) copy.addEventListener("click", function () {
      var txt = e.subject + "\n\n" + e.body;
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { copy.textContent = "Copied"; });
      else { copy.textContent = "Select manually"; }
    });
  }

  function showFirmPicker() {
    var html = '<div class="stack">' + Firms.list.map(function (f) {
      return '<button class="model-pick-card" data-pick-firm="' + f.id + '" style="text-align:left"><div class="mp-meta">' + esc(f.sector) + ' · ' + esc(f.hq) + '</div><div class="mp-title">' + esc(f.name) + '</div><div class="mp-score">' + esc(Firms.primaryModel(f).title) + '</div></button>';
    }).join("") + '</div>';
    showModal("Select firm dossier", html);
  }

  function openFirm(id) {
    var f = Firms.byId[id]; if (!f) return;
    State.firmId = id;
    State.modelId = f.modelId;
    setView("dossier");
  }

  /* ---------------- events ---------------- */
  function bind() {
    $("#nav").addEventListener("click", function (e) {
      var b = e.target.closest(".nav-item");
      if (b) setView(b.dataset.view);
    });
    $("#firm-chip").addEventListener("click", showFirmPicker);
    modalEl.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) { closeModal(); return; }
      var pf = e.target.closest("[data-pick-firm]");
      if (pf) { closeModal(); openFirm(pf.dataset.pickFirm); }
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !modalEl.hidden) closeModal(); });

    viewEl.addEventListener("click", function (e) {
      var go = e.target.closest("[data-go]");
      if (go) { setView(go.dataset.go); return; }
      var f = e.target.closest("[data-firm]");
      if (f) { openFirm(f.dataset.firm); return; }
      var m = e.target.closest("[data-model]");
      if (m) {
        State.modelId = m.dataset.model;
        if (Models.byId[State.modelId]) State.firmId = Models.byId[State.modelId].firmId;
        if (State.view === "stand") renderStand();
        else renderDossier();
        updateChip();
        return;
      }
      var em = e.target.closest("[data-email]");
      if (em) {
        var model = Models.byId[State.modelId] || Firms.primaryModel(Firms.byId[State.firmId]);
        var firm = Firms.byId[model.firmId] || Firms.byId[State.firmId];
        showOffer(firm, model);
        return;
      }
      var pl = e.target.closest("[data-pipeline]");
      if (pl) { setView("pipeline"); setTimeout(runPipeline, 260); return; }
      var pf = e.target.closest("[data-pipe-firm]");
      if (pf) {
        State.firmId = pf.dataset.pipeFirm;
        State.modelId = Firms.byId[State.firmId].modelId;
        renderPipeline();
        return;
      }
    });
  }

  function init() {
    viewEl = $("#view");
    modalEl = $("#modal");
    modalBody = $("#modal-body");
    modalTitle = $("#modal-title");
    initParams();
    bind();
    var hash = (location.hash || "").replace("#", "");
    State.view = ["overview", "dossier", "stand", "pipeline", "architecture"].indexOf(hash) >= 0 ? hash : "overview";
    $$(".nav-item").forEach(function (b) { b.classList.toggle("active", b.dataset.view === State.view); });
    render();
    updateChip();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

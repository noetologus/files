/* ДаБазис UI — one page, five views, one inspector. No framework, no network,
   no eval. All data is escaped before it reaches innerHTML. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var C = U.BasisCore, O = U.BasisOPE, A = U.BasisAtlas, ST = U.BasisStore, EX = U.BasisExport, DM = U.BasisDemo, P = U.BasisPositioning, D = U.BasisDiscovery, UN = U.BasisUnits, PZ = U.BasisPositions;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function now() { return new Date().toISOString(); }
  function toast(msg, kind) { var t = $("#toast"); if (!t) return; t.textContent = msg; t.dataset.show = "1"; t.dataset.kind = kind || "ok"; clearTimeout(toast._t); toast._t = setTimeout(function () { t.dataset.show = "0"; }, 2600); }
  function fmt(n) { return n == null ? "—" : String(n); }
  function short(s, n) { s = String(s || ""); return s.length > (n || 16) ? s.slice(0, n) + "…" : s; }
  function pct(v) { return v == null ? "—" : Math.round(v * 100) + "%"; }
  function uniq(a) { return Array.from(new Set(a)); }
  var S = { basket: null, catalog: [], index: {}, reg: null, eval: null, gates: [], view: "cat", node: null, selected: null, tab: "summary", realityTab: "context", lang: "ru", sort: "id", pareto: false, status: "", q: "", block: "", layer: "", math: false, series: false, catLimit: 120, busy: false, aggregate: null, aggKey: "", twin: null, twinKey: "", twinError: "", topology: null, topologyKey: "", topologyError: "", position: null, positionKey: "", positionError: "" };
  var I18N = { ru: {}, en: {}, nl: {} };
  I18N.ru = {
    "nav.cat": "Каталог", "nav.basket": "Корзина", "nav.basis": "Базис", "nav.reg": "Реестры", "nav.rej": "Отклонения", "nav.aggregate": "Агрегат", "nav.reality": "Реальность", "agg.eyebrow": "БАЗИС КАК ЦЕЛОЕ · ЭМЕРДЖЕНТНЫЙ АГРЕГАТ", "agg.title": "Агрегат", "agg.lead": "Не сумма узлов. Левый базис, правый базис и соответствие между ними на уровне кластеров и всего базиса.", "agg.emergent": "эмерджентных теорий",
    "rail.note": "Вектор из 8 осей. Без свёртки в один балл.",
    "cat.eyebrow": "АТЛАС · КАНОНИЧЕСКИЕ ТИПЫ", "cat.title": "Каталог проблем", "cat.lead": "Выберите несколько узлов. Один узел — это точка, не базис.",
    "cat.nodes": "узлов", "cat.search": "Поиск", "cat.allBlocks": "Все блоки", "cat.allLayers": "Все слои", "cat.withMath": "с формулами", "cat.withSeries": "с рядами", "cat.choose": "Выберите узел.",
    "basket.eyebrow": "ОТБОР · ОЦЕНКА · ЗАМЫКАНИЕ", "basket.title": "Корзина", "basket.lead": "Восемь независимых осей. Никакой свёртки.",
    "basket.active": "активных", "basket.sortId": "по id", "basket.sortMr": "по МР", "basket.sortBlock": "по блоку", "basket.sortImp": "по важности", "basket.sortUrg": "по срочности",
    "basket.pareto": "только Парето-фронт", "basket.all": "все статусы",
    "basis.eyebrow": "ПОКРЫТИЕ · ИЗБЫТОЧНОСТЬ · ТРАССИРОВКА", "basis.title": "Базис", "basis.lead": "Базис — это несколько узлов с покрытием, замыканием и трассировкой.",
    "basis.readiness": "готовность",
    "reg.eyebrow": "ШЕСТЬ РЕЕСТРОВ", "reg.title": "Реестры", "reg.lead": "PRB · Grammar · UFKB · Patterns · Alignment · Operators.",
    "rej.eyebrow": "ОТКЛОНЕНИЯ НЕ ПРЯЧУТСЯ", "rej.title": "Отклонения", "rej.lead": "Отклонение — такой же полноправный акт, как добавление.",
    "rej.count": "отклонений", "insp.empty": "Выберите экземпляр в корзине.",
    "tab.positions": "Позиции", "tab.summary": "Сводка", "tab.record": "Запись", "tab.position": "Позиция", "tab.correspondences": "Соответствия", "tab.neighbours": "Соседи", "tab.ports": "Порты", "tab.gates": "Гейты", "tab.trace": "Трассировка", "tab.history": "История",
    "pos.units": "Единицы из формул", "pos.missing": "Величины без единиц", "pos.unitPlaceholder": "MW, 1, EUR/MWh", "pos.unitSave": "Записать", "pos.unitHint": "Единица не выводится автоматически. Укажите её из словаря или 1 для счёта."
  };
  I18N.en = {
    "nav.cat": "Catalog", "nav.basket": "Basket", "nav.basis": "Basis", "nav.reg": "Registries", "nav.rej": "Rejections", "nav.reality": "Reality",
    "rail.note": "An 8-axis vector. Never collapsed into one score.",
    "cat.eyebrow": "ATLAS · CANONICAL TYPES", "cat.title": "Problem catalog", "cat.lead": "Choose several nodes. One node is a point, not a basis.",
    "cat.nodes": "nodes", "cat.search": "Search", "cat.allBlocks": "All blocks", "cat.allLayers": "All layers", "cat.withMath": "with formulas", "cat.withSeries": "with series", "cat.choose": "Choose a node.",
    "basket.eyebrow": "SELECTION · SCORING · CLOSURE", "basket.title": "Basket", "basket.lead": "Eight independent axes. No collapse.",
    "basket.active": "active", "basket.sortId": "by id", "basket.sortMr": "by MR", "basket.sortBlock": "by block", "basket.sortImp": "by importance", "basket.sortUrg": "by urgency", "nav.aggregate": "aggregate", "agg.eyebrow": "THE BASIS AS A WHOLE · EMERGENT AGGREGATE", "agg.title": "Aggregate", "agg.lead": "Not a sum of nodes. Left basis, right basis and their correspondence at cluster and whole-basis level.", "agg.emergent": "emergent theories",
    "basket.pareto": "Pareto front only", "basket.all": "all statuses",
    "basis.eyebrow": "COVERAGE · REDUNDANCY · TRACE", "basis.title": "Basis", "basis.lead": "A basis is several nodes with coverage, closure and trace.",
    "basis.readiness": "readiness",
    "reg.eyebrow": "SIX REGISTRIES", "reg.title": "Registries", "reg.lead": "PRB · Grammar · UFKB · Patterns · Alignment · Operators.",
    "rej.eyebrow": "REJECTIONS ARE NOT HIDDEN", "rej.title": "Rejections", "rej.lead": "A rejection is a full act, like an addition.",
    "rej.count": "rejections", "insp.empty": "Select an instance in the basket.",
    "tab.positions": "Positions", "tab.summary": "Summary", "tab.record": "Record", "tab.position": "Position", "tab.correspondences": "Correspondences", "tab.neighbours": "Neighbours", "tab.ports": "Ports", "tab.gates": "Gates", "tab.trace": "Trace", "tab.history": "History",
    "pos.units": "Units from formulas", "pos.missing": "Quantities without units", "pos.unitPlaceholder": "MW, 1, EUR/MWh", "pos.unitSave": "Set", "pos.unitHint": "A unit is not inferred automatically. Use a dictionary unit, or 1 for a count."
  };
  I18N.nl = {
    "nav.cat": "Catalogus", "nav.basket": "Mandje", "nav.basis": "Basis", "nav.reg": "Registers", "nav.rej": "Afwijkingen", "nav.aggregate": "Aggregaat", "nav.reality": "Realiteit", "agg.eyebrow": "HET BASIS ALS GEHEEL · EMERGENT AGGREGAAT", "agg.title": "Aggregaat", "agg.lead": "Geen som van knopen. Linkerbasis, rechterbasis en hun correspondentie op cluster- en basisniveau.", "agg.emergent": "emergente theorieën",
    "rail.note": "Een vector van 8 assen. Nooit tot één score.",
    "cat.eyebrow": "ATLAS · CANONIEKE TYPEN", "cat.title": "Probleemcatalogus", "cat.lead": "Kies meerdere knopen. Eén knoop is een punt, geen basis.",
    "cat.nodes": "knopen", "cat.search": "Zoeken", "cat.allBlocks": "Alle blokken", "cat.allLayers": "Alle lagen", "cat.withMath": "met formules", "cat.withSeries": "met reeksen", "cat.choose": "Kies een knoop.",
    "basket.eyebrow": "SELECTIE · SCORING · SLUITING", "basket.title": "Mandje", "basket.lead": "Acht onafhankelijke assen. Geen samenvatting.",
    "basket.active": "aktief", "basket.sortId": "op id", "basket.sortMr": "op MR", "basket.sortBlock": "op blok", "basket.sortImp": "op belang", "basket.sortUrg": "op urgentie",
    "basket.pareto": "alleen Paretoo-front", "basket.all": "alle statussen",
    "basis.eyebrow": "DEKKING · OVERBODIGHEID · TRACE", "basis.title": "Basis", "basis.lead": "Een basis is meerdere knopen met dekking, sluiting en trace.",
    "basis.readiness": "gereedheid",
    "reg.eyebrow": "SES REGISTERS", "reg.title": "Registers", "reg.lead": "PRB · Grammar · UFKB · Patterns · Alignment · Operators.",
    "rej.eyebrow": "AFWIJKINGEN WORDEN NIET VERBORGEN", "rej.title": "Afwijkingen", "rej.lead": "Een afwijking is een volwaardige akt, net als toevoeging.",
    "rej.count": "afwijkingen", "insp.empty": "Kies een eksemplaar in het mandje.",
    "tab.positions": "Posities", "tab.summary": "Overzicht", "tab.record": "Record", "tab.position": "Positie", "tab.correspondences": "Correspondenties", "tab.neighbours": "Buren", "tab.ports": "Poorten", "tab.gates": "Gates", "tab.trace": "Trace", "tab.history": "Geschiedenis",
    "pos.units": "Eenheden uit formules", "pos.missing": "Grootheden zonder eenheden", "pos.unitPlaceholder": "MW, 1, EUR/MWh", "pos.unitSave": "Instellen", "pos.unitHint": "Een eenheid wordt niet automatisch afgeleid. Gebruik een woordenboekeeneheid, of 1 voor een telling."
  };
  function t(k) { return (I18N[S.lang] && I18N[S.lang][k]) || I18N.ru[k] || k; }
  function applyI18n() {
    $$("[data-i18n]").forEach(function (el) { el.textContent = t(el.dataset.i18n); });
    document.documentElement.lang = S.lang;
  }
  function setLang(l) { S.lang = I18N[l] ? l : "ru"; try { localStorage.setItem("u3ve.basis.lang", S.lang); } catch (e) {} applyI18n(); renderAll(); }

  /* ---------------- state helpers ---------------- */
  function activeInstances() {
    return (S.basket.instances || []).filter(function (x) { return x.status === "in-basket" || x.status === "candidate" || x.status === "deferred"; });
  }
  function findInst(id) { return (S.basket.instances || []).filter(function (x) { return x.id === id; })[0] || null; }
  function nodeById(id) { return S.index[id] || null; }
  function saveNow() {
    if (!S.basket || !S.store) return;
    var r = S.store.save(S.basket);
    if (!r.ok) toast(r.message || r.code || "Не удалось сохранить базис.", "error");
    return r;
  }
  function saveSoon() {
    clearTimeout(S._saveT);
    S._saveT = setTimeout(saveNow, 450);
  }
  function refresh() {
    if (!S.basket) return;
    S.eval = C.evaluateBasket(S.basket, { catalogIndex: S.index });
    Object.keys(S.eval.perInstance || {}).forEach(function (id) { var inst = findInst(id); if (inst) inst.gates = S.eval.perInstance[id]; });
    S.gates = S.eval.items || [];
    renderAll();
    return saveNow();
  }
  function renderAll() {
    updateHeader();
    if (S.view === "cat") renderCatalog();
    if (S.view === "basket") renderBasket();
    if (S.view === "basis") renderBasis();
    if (S.view === "registries") renderRegistries();
    if (S.view === "aggregate") renderAggregate();
    if (S.view === "reality") renderReality();
    if (S.view === "reject") renderRejections();
    renderInspector();
  }
  function updateHeader() {
    if (!S.basket) return;
    var st = S.basket.status === "sealed" ? "запечатан" : "черновик";
    $("#bz-status-text").textContent = st;
    $("#bz-rev").textContent = "рев. " + (S.basket.revision || 1);
    $("#bz-digest").textContent = S.basket.digest ? short(S.basket.digest, 22) : "—";
    $("#bz-seal").textContent = S.basket.status === "sealed" ? "Распечатать" : "Запечатать";
    $("#bz-count-basket").textContent = activeInstances().length;
    $("#bz-count-rej").textContent = (S.basket.rejections || []).filter(function (r) { return r.state !== "reconsidered"; }).length;
    $("#basket-count").textContent = activeInstances().length;
    $("#rej-count").textContent = (S.basket.rejections || []).length;
    $("#basis-mr").textContent = S.eval ? (S.eval.sealable ? "ГОТОВ" : "НЕ ГОТОВ") : "—";
    $("#reality-count").textContent = (C.eprpOf(S.basket).assertions || []).length;
  }
  function selectView(v) {
    S.view = v;
    $$(".bz-nav").forEach(function (b) { b.setAttribute("aria-current", b.dataset.view === v ? "page" : "false"); });
    ["cat", "basket", "basis", "registries", "aggregate", "reality", "reject"].forEach(function (k) { var el = $("#view-" + k); if (el) el.hidden = k !== v; });
    renderAll();
  }
  function selectNode(n) { S.node = n; renderCatalog(); }
  function selectInstance(id) {
    S.selected = id; S.tab = "summary";
    renderBasket(); renderInspector();
    if (global.innerWidth < 1100) { var ins = $("#inspector"); if (ins) ins.scrollIntoView({ behavior: "smooth", block: "start" }); }
  }

  /* ---------------- catalog ---------------- */
  function fillFacets() {
    var f = A.facets(S.catalog);
    var b = $("#cat-block"), l = $("#cat-layer");
    if (!b || b.dataset.filled) return;
    Object.keys(f.blocks).sort().forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = k + " · " + f.blocks[k]; b.appendChild(o); });
    Object.keys(f.layers).sort().forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = k + " · " + f.layers[k]; l.appendChild(o); });
    b.dataset.filled = "1";
  }
  function renderCatalog() {
    if (!S.catalog.length) { $("#cat-list").innerHTML = '<div class="bz-empty">Каталог не загружен.</div>'; return; }
    fillFacets();
    var rows = A.search(S.catalog, S.q, { block: S.block, layer: S.layer, hasMath: S.math, hasSeries: S.series });
    $("#cat-count").textContent = rows.length.toLocaleString("ru-RU");
    var slice = rows.slice(0, S.catLimit);
    var html = slice.map(function (n) {
      var id = n.i || n.nodeId;
      return '<div class="bz-row" role="listitem" data-node="' + esc(id) + '" aria-selected="' + (S.node && (S.node.i || S.node.nodeId) === id ? "true" : "false") + '">' +
        '<div class="bz-row-code">' + esc(short(id, 8)) + '</div>' +
        '<div><div class="bz-row-title">' + esc(n.l || id) + '</div><div class="bz-row-sub">' + esc(n.b || "—") + ' · ' + esc(n.y || "—") + '</div></div>' +
        '<div class="bz-row-tag">' + ((n.math || []).length ? "ƒ " + (n.math || []).length : (n.series || []).length ? "∿ " + (n.series || []).length : esc(n.t || "")) + '</div>' +
        '</div>';
    }).join("");
    if (rows.length > slice.length) html += '<div style="padding:12px;text-align:center"><button class="bz-btn" data-act="more">Показать ещё ' + Math.min(120, rows.length - slice.length) + '</button></div>';
    $("#cat-list").innerHTML = html || '<div class="bz-empty">Ничего не найдено.</div>';
    renderNodeDetail();
  }
  function renderNodeDetail() {
    var box = $("#cat-node");
    if (!S.node) { box.innerHTML = '<div class="bz-empty">' + esc(t("cat.choose")) + '</div>'; return; }
    var n = S.node, sum = A.summary(n);
    var facts = '<div class="bz-facts">' +
      '<div class="bz-fact"><b>' + (sum.math.length || 0) + '</b><span>формул</span></div>' +
      '<div class="bz-fact"><b>' + (sum.series.length || 0) + '</b><span>рядов</span></div>' +
      '<div class="bz-fact"><b>' + (sum.klir == null ? "—" : sum.klir) + '</b><span>Клир</span></div>' +
      '</div>';
    var formulas = (sum.math || []).slice(0, 3).map(function (m) { return '<div class="bz-formula">' + esc(m.tex || m.title || "—") + '</div>'; }).join("");
    box.innerHTML =
      '<div class="bz-eyebrow">' + esc(sum.block || "—") + ' · ' + esc(sum.layer || "—") + ' · ' + esc(sum.type || "—") + '</div>' +
      '<h2>' + esc(sum.label || sum.nodeId) + '</h2>' +
      '<div class="bz-node-meta"><span class="bz-chip bz-chip-amber">' + esc(sum.nodeId) + '</span>' + (sum.tags || []).map(function (x) { return '<span class="bz-chip">' + esc(x) + '</span>'; }).join("") + '</div>' +
      facts +
      '<p>' + esc(sum.problem || "Паспорт не содержит формулировки проблемы.") + '</p>' +
      (sum.drivers ? '<p><b>Драйверы:</b> ' + esc(sum.drivers) + '</p>' : '') +
      (sum.risks && sum.risks.length ? '<p><b>Риски:</b> ' + esc(sum.risks.join(" · ")) + '</p>' : '') +
      (formulas ? '<div class="bz-section"><h3>Формулы</h3>' + formulas + '</div>' : '') +
      '<div class="bz-node-actions">' +
      '<button class="bz-btn bz-btn-accent" data-act="add-node" type="button">В корзину</button>' +
      '<button class="bz-btn" data-act="node-neighbours" type="button">Соседи</button>' +
      '<button class="bz-btn" data-act="open-processor" type="button">Открыть в процессоре</button>' +
      '</div>';
  }
  function addNode(node) {
    if (!node) return;
    if (S.basket.status === "sealed") { toast("Базис запечатан: сначала распечатайте.", "error"); return; }
    var inst = C.newInstance(node, { now: now() });
    var res = O.applyToInstance(inst, node, S.reg);
    if (!res.ok) toast(res.message || "OPE не загружен", "error");
    C.addInstance(S.basket, inst, { now: now(), actor: "engineer" });
    S.selected = inst.id;
    refresh();
    openScoreModal(inst);
    selectView("basket");
  }
  function addNeighbour(nodeId) {
    var node = nodeById(nodeId);
    if (!node) { toast("Узел не найден в каталоге.", "error"); return; }
    var inst = C.newInstance(node, { now: now() });
    var res = O.applyToInstance(inst, node, S.reg);
    if (!res.ok) toast(res.message || "OPE не загружен", "error");
    C.addInstance(S.basket, inst, { now: now(), actor: "engineer" });
    C.setNeighbourDecision(S.basket, S.selected, nodeId, "add", "Добавлен как сосед.", { now: now(), actor: "engineer", newInstanceId: inst.id });
    S.selected = inst.id;
    refresh();
    openScoreModal(inst);
  }

  /* ---------------- basket ---------------- */
  function sortRows(rows) {
    var out = rows.slice();
    if (S.sort === "mr") out.sort(function (a, b) { return String(b.gates && b.gates.mr).localeCompare(String(a.gates && a.gates.mr)) || String(a.id).localeCompare(String(b.id)); });
    else if (S.sort === "block") out.sort(function (a, b) { return String(a.canonical.block).localeCompare(String(b.canonical.block)) || String(a.id).localeCompare(String(b.id)); });
    else if (S.sort === "importance" || S.sort === "urgency") out.sort(function (a, b) { var av = a.scores && a.scores[S.sort] ? a.scores[S.sort].value : null, bv = b.scores && b.scores[S.sort] ? b.scores[S.sort].value : null; return (bv == null ? -1 : bv) - (av == null ? -1 : av) || String(a.id).localeCompare(String(b.id)); });
    else out.sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
    return out;
  }
  function scoreBars(inst) {
    return '<div class="bz-scores" title="' + esc(C.AXES.map(function (a) { return C.AXIS_META[a][S.lang] + ": " + (inst.scores[a] && inst.scores[a].value != null ? inst.scores[a].value : "—"); }).join(" · ")) + '">' +
      C.AXES.map(function (a) { var v = inst.scores[a] && inst.scores[a].value; return '<span class="bz-bar" data-empty="' + (v == null ? "1" : "0") + '"><i style="height:' + (v == null ? 0 : (v / 5) * 100) + '%"></i></span>'; }).join("") + '</div>';
  }
  function miniGates(inst) {
    var items = inst.gates && inst.gates.items || [];
    return '<div class="bz-gates-mini">' + items.map(function (g) { return '<span class="bz-g" data-s="' + esc(g.state) + '" title="' + esc(g.id + ": " + g.detail) + '"></span>'; }).join("") + '</div>';
  }
  function renderBasket() {
    var rows = activeInstances();
    if (S.status) rows = rows.filter(function (x) { return x.status === S.status; });
    if (S.pareto) { var front = C.paretoFront(rows); rows = rows.filter(function (x) { return front.indexOf(x.id) >= 0; }); }
    rows = sortRows(rows);
    if (!rows.length) { $("#basket-table").innerHTML = '<div class="bz-empty" style="padding:28px">Корзина пуста. Добавьте несколько узлов из каталога.</div>'; return; }
    var html = '<table class="bz-table"><thead><tr><th>Экземпляр</th><th>Блок</th><th>8 осей</th><th>МР</th><th>Гейты</th><th>Статус</th><th>Владелец</th></tr></thead><tbody>' +
      rows.map(function (x) {
        return '<tr data-inst="' + esc(x.id) + '" aria-selected="' + (S.selected === x.id ? "true" : "false") + '">' +
          '<td><div class="bz-t-title">' + esc(x.title) + '</div><div class="bz-t-sub">' + esc(x.id) + ' · ' + esc(x.canonical.nodeId) + '</div></td>' +
          '<td><div class="bz-t-sub">' + esc(x.canonical.block) + '</div><div class="bz-t-sub">' + esc(x.canonical.layer) + '</div></td>' +
          '<td>' + scoreBars(x) + '</td>' +
          '<td><span class="bz-mr" data-mr="' + esc(x.gates && x.gates.mr || "MR-0") + '">' + esc(x.gates && x.gates.mr || "MR-0") + '</span></td>' +
          '<td>' + miniGates(x) + '</td>' +
          '<td><span class="bz-t-sub">' + esc(x.status) + '</span></td>' +
          '<td><span class="bz-t-sub">' + esc(x.owner || "—") + '</span></td>' +
          '</tr>';
      }).join("") + '</tbody></table>';
    $("#basket-table").innerHTML = html;
  }

  /* ---------------- inspector ---------------- */
  function radarSVG(inst) {
    var cx = 130, cy = 108, r = 78, n = C.AXES.length;
    function pt(i, v) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * r * v, cy + Math.sin(a) * r * v]; }
    var grid = [0.25, 0.5, 0.75, 1].map(function (v) {
      return '<polygon points="' + C.AXES.map(function (_, i) { var p = pt(i, v); return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '" fill="none" stroke="currentColor" stroke-opacity=".12"/>';
    }).join("");
    var axes = C.AXES.map(function (_, i) { var p = pt(i, 1); return '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0].toFixed(1) + '" y2="' + p[1].toFixed(1) + '" stroke="currentColor" stroke-opacity=".12"/>'; }).join("");
    var pts = C.AXES.map(function (a, i) { var v = inst.scores[a] && inst.scores[a].value != null ? inst.scores[a].value / 5 : 0; var p = pt(i, v); return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ");
    var labels = C.AXES.map(function (a, i) { var p = pt(i, 1.18); return '<text x="' + p[0].toFixed(1) + '" y="' + (p[1] + 3).toFixed(1) + '" text-anchor="middle" font-size="7.5" fill="currentColor" fill-opacity=".62">' + esc(C.AXIS_META[a][S.lang] || a) + '</text>'; }).join("");
    return '<svg class="bz-radar" viewBox="0 0 260 220" role="img" aria-label="Вектор восьми осей">' + grid + axes +
      '<polygon points="' + pts + '" fill="rgba(89,230,255,.14)" stroke="currentColor" stroke-width="1.4"/>' + labels + '</svg>';
  }
  function scoreRead(inst) {
    return '<div class="bz-score-grid">' + C.AXES.map(function (a) {
      var s = inst.scores[a] || { value: null, basis: "" };
      return '<div class="bz-score"><span class="bz-score-label">' + esc(C.AXIS_META[a][S.lang] || a) + '</span>' +
        '<span class="bz-score-dots">' + [0, 1, 2, 3, 4, 5].map(function (v) { return '<span class="bz-dot-btn" data-on="' + (s.value === v ? "1" : "0") + '" style="pointer-events:none">' + v + '</span>'; }).join("") + '</span>' +
        '<span class="bz-score-val">' + (s.value == null ? "—" : s.value) + '</span></div>' +
        (s.basis ? '<div style="grid-column:1/-1;color:var(--bz-dim);font-size:10px;margin:-2px 0 4px 104px">' + esc(s.basis) + '</div>' : '');
    }).join("") + '</div>';
  }
  function renderInspector() {
    var inst = S.selected ? findInst(S.selected) : null;
    $("#inspector-empty").hidden = !!inst;
    $("#inspector-body").hidden = !inst;
    if (!inst) return;
    $("#insp-id").textContent = inst.id + " · " + inst.canonical.nodeId;
    $("#insp-title").textContent = inst.title || inst.canonical.label;
    $("#insp-block").textContent = inst.canonical.block || "—";
    $("#insp-layer").textContent = inst.canonical.layer || "—";
    $("#insp-mr").textContent = inst.gates && inst.gates.mr || "MR-0";
    $("#insp-mr").dataset.mr = inst.gates && inst.gates.mr || "MR-0";
    $("#insp-status").textContent = inst.status;
    $$(".bz-tab").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.tab === S.tab ? "true" : "false"); });
    var fn = { summary: renderSummary, record: renderRecord, position: renderPosition, correspondences: renderCorrespondences, neighbours: renderNeighbours, ports: renderPorts, gates: renderGates, trace: renderTrace, history: renderHistory }[S.tab] || renderSummary;
    $("#inspector-content").innerHTML = fn(inst);
  }
  function renderSummary(inst) {
    return '<div class="bz-section">' + radarSVG(inst) + '</div>' +
      '<div class="bz-section"><h3>Вектор оценок</h3>' + scoreRead(inst) + '<button class="bz-btn" data-act="score-modal" type="button" style="margin-top:10px">Изменить оценки</button></div>' +
      '<div class="bz-section"><h3>Карточка</h3>' +
      '<label class="bz-label" for="sum-owner">Владелец</label><input class="bz-input" id="sum-owner" value="' + esc(inst.owner || "") + '"/>' +
      '<label class="bz-label" for="sum-comment">Комментарий</label><textarea class="bz-textarea" id="sum-comment">' + esc(inst.comment || "") + '</textarea>' +
      '<label class="bz-label" for="sum-status">Статус</label><select class="bz-select" id="sum-status" style="width:100%">' + C.STATES.map(function (s) { return '<option value="' + esc(s) + '"' + (inst.status === s ? " selected" : "") + '>' + esc(s) + '</option>'; }).join("") + '</select>' +
      '<label class="bz-check" style="padding-left:0"><input id="sum-oos" type="checkbox"' + (inst.outOfScope ? " checked" : "") + '/> <span>вне области (outOfScope)</span></label>' +
      '<label class="bz-check" style="padding-left:0"><input id="sum-modelable" type="checkbox"' + (inst.modelable !== false ? " checked" : "") + '/> <span>моделируемый</span></label>' +
      '<label class="bz-label" for="sum-reason">Причина немоделируемости</label><input class="bz-input" id="sum-reason" value="' + esc(inst.modelableReason || "") + '"/>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="bz-btn bz-btn-accent" data-act="save-summary" type="button">Сохранить</button><button class="bz-btn" data-act="to-solver" type="button">В Солвер</button><button class="bz-btn" data-act="brief" type="button">Бриф</button><button class="bz-btn" data-act="open-atlas" type="button">В Атлас</button><button class="bz-btn bz-btn-danger" data-act="remove-inst" type="button">Удалить</button></div>' +
      '</div>';
  }
  function renderRecord(inst) {
    var rec = inst.record;
    if (!rec) return '<div class="bz-empty">Запись OPE отсутствует. Пересоберите позицию.</div>';
    var counts = '<div class="bz-listline"><span>сущности</span><b>' + (rec.entities || []).length + '</b></div><div class="bz-listline"><span>состояния</span><b>' + (rec.states || []).length + '</b></div><div class="bz-listline"><span>причины</span><b>' + (rec.causes || []).length + '</b></div><div class="bz-listline"><span>нормы</span><b>' + (rec.norms || []).length + '</b></div><div class="bz-listline"><span>цели</span><b>' + (rec.goals || []).length + '</b></div><div class="bz-listline"><span>вмешательства</span><b>' + (rec.interventions || []).length + '</b></div>';
    return '<div class="bz-section"><h3>Запись OPE</h3>' + counts + '<p style="color:var(--bz-dim);font-size:10.5px;margin:10px 0">Редактор записи. Изменения пересчитываются детерминированным ядром. Не выдумывайте факты: неизвестное оставляйте null.</p><textarea class="bz-textarea" id="rec-json" style="min-height:300px;font-family:var(--bz-mono);font-size:10px">' + esc(JSON.stringify(rec, null, 2)) + '</textarea><div style="display:flex;gap:8px;margin-top:8px"><button class="bz-btn bz-btn-accent" data-act="save-record" type="button">Пересчитать</button><button class="bz-btn" data-act="reposition" type="button">Сбросить к Атласу</button></div></div>';
  }
  function renderPosition(inst) {
    var p = inst.positioning;
    if (!p) return '<div class="bz-empty">Позиция не построена. <button class="bz-btn" data-act="reposition" type="button">Построить</button></div>';
    var dims = p.signature.dims || {};
    var dimHtml = '<div class="bz-grid3">' + Object.keys(dims).map(function (k) { return '<div class="bz-fact"><b>' + (dims[k] == null ? "—" : Math.round(dims[k] * 100) / 100) + '</b><span>' + esc(k) + '</span></div>'; }).join("") + '</div>';
    var ue = inst.unitEvidence;
    var unitHtml = ue ? '<div class="bz-listline" style="margin-top:8px"><span>' + esc(t("pos.units")) + '</span><b>' + esc(ue.filled) + ' / ' + esc((ue.filled || 0) + (ue.skipped || 0)) + '</b></div>' : '';
    var miss = UN && inst.record ? UN.missing(inst.record) : [];
    var unitEditor = "";
    if (miss.length) {
      var rows = miss.slice(0, 20).map(function (x) {
        return '<div class="bz-listline" style="gap:8px"><span><b>' + esc(x.variable || x.id) + '</b> · ' + esc(x.label || "—") + '<span class="bz-t-sub">' + esc(x.src || "") + '</span></span><input class="bz-input" data-unit-state="' + esc(x.id) + '" placeholder="' + esc(t("pos.unitPlaceholder")) + '" style="max-width:150px" /><button class="bz-mini" data-act="set-unit" data-id="' + esc(x.id) + '" type="button">' + esc(t("pos.unitSave")) + '</button></div>';
      }).join("");
      unitEditor = '<div class="bz-section"><h3>' + esc(t("pos.missing")) + ' · ' + miss.length + '</h3><p style="color:var(--bz-dim);font-size:10.5px;margin:0 0 8px">' + esc(t("pos.unitHint")) + '</p>' + rows + (miss.length > 20 ? '<div class="bz-t-sub">… ' + (miss.length - 20) + '</div>' : '') + '</div>';
    }
    var patterns = (p.alignment.patterns || []).filter(function (x) { return x.status !== "EXCLUDED"; }).slice(0, 8).map(function (x) { return '<div class="bz-theory"><b>' + esc(x.id) + '</b><span>' + esc(x.status) + ' · ' + esc(x.score) + '</span></div>'; }).join("");
    var theories = (p.alignment.theories || []).filter(function (x) { return x.status !== "INCOMPATIBLE"; }).slice(0, 8).map(function (x) { return '<div class="bz-theory"><b>' + esc(x.id) + '</b><span>' + esc(x.status) + ' · ' + esc(x.score) + '</span></div>'; }).join("");
    var ddd = (p.ddd.objects || []).map(function (o) {
      var dec = inst.contradictionDecisions && inst.contradictionDecisions[o.id];
      return '<div class="bz-question"><b>' + esc(o.type || "DDD") + '</b> ' + esc(o.name) + '<div style="margin-top:5px;display:flex;gap:4px;flex-wrap:wrap">' + ["accept", "resolve", "reject"].map(function (d) { return '<button class="bz-mini" data-act="ddd-decide" data-id="' + esc(o.id) + '" data-decision="' + d + '" data-on="' + (dec && dec.decision === d ? "1" : "0") + '">' + d + '</button>'; }).join("") + '</div></div>';
    }).join("");
    var qs = (p.questions.questions || []).slice(0, 14).map(function (q) {
      var key = C.gapKey(q), dec = inst.gapDecisions && inst.gapDecisions[key];
      return '<div class="bz-question"><b>P' + esc(q.priority) + '</b> ' + esc(q.text) + '<div style="margin-top:4px"><button class="bz-mini" data-act="gap-accept" data-key="' + esc(key) + '" data-on="' + (dec ? "1" : "0") + '">' + (dec ? "принято" : "принять") + '</button></div></div>';
    }).join("");
    var diag = (p.diagnostics || []).map(function (d) { return '<div class="bz-question"><b>' + esc(d.rule || d.code) + '</b> ' + esc(d.msg) + '</div>'; }).join("");
    return '<div class="bz-section"><h3>Позиция · ' + esc(p.status) + '</h3><div class="bz-grid3"><div class="bz-fact"><b>' + esc(p.signature.klir == null ? "—" : p.signature.klir) + '</b><span>Клир</span></div><div class="bz-fact"><b>' + esc(p.signature.time || "—") + '</b><span>время</span></div><div class="bz-fact"><b>' + esc(p.questions.count) + '</b><span>вопросов</span></div></div><div style="margin-top:10px">' + dimHtml + '</div>' + unitHtml + '</div>' + unitEditor +
      '<div class="bz-section"><h3>Паттерны</h3>' + (patterns || '<div class="bz-empty">—</div>') + '</div>' +
      '<div class="bz-section"><h3>Теории</h3>' + (theories || '<div class="bz-empty">—</div>') + '</div>' +
      (ddd ? '<div class="bz-section"><h3>Противоречия</h3>' + ddd + '</div>' : '') +
      '<div class="bz-section"><h3>Вопросы</h3>' + (qs || '<div class="bz-empty">—</div>') + '</div>' +
      '<div class="bz-section"><h3>Диагностика</h3>' + (diag || '<div class="bz-empty">Ошибок нет.</div>') + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bz-btn" data-act="copy-tz" type="button">Фрагмент ТЗ</button><button class="bz-btn" data-act="reposition" type="button">Пересчитать</button></div>';
  }
  function renderCorrespondences(inst) {
    var p = inst.positioning;
    if (!p) return '<div class="bz-empty">Соответствия не построены. <button class="bz-btn" data-act="reposition" type="button">Построить</button></div>';
    var dims = p.signature.dims || {};
    var meta = {};
    ((S.reg && S.reg.prb && S.reg.prb.dimensions) || []).concat((S.reg && S.reg.prb && (S.reg.prb.transversal || S.reg.prb.transversals)) || []).forEach(function (d) { meta[d.id] = d; });
    var famMeta = {};
    ((S.reg && S.reg.ufkb && S.reg.ufkb.families) || []).forEach(function (f) { famMeta[f[0]] = f[1]; });
    var dimRows = Object.keys(dims).map(function (k) {
      var d = meta[k] || { name: k }, v = dims[k];
      return '<div class="bz-listline"><span><b>' + esc(k) + '</b> · ' + esc(d.name || k) + '</span><b>' + (v == null ? "—" : Math.round(v * 100) + "%") + '</b></div>';
    }).join("");
    var fam = {};
    (p.alignment.theories || []).forEach(function (t) {
      var codes = String(t.families || (t.id || "").split(".")[0] || "—").split("");
      codes.forEach(function (f) {
        var x = fam[f] || (fam[f] = { n: 0, reach: 0, best: 0, ids: [] });
        x.n++;
        if (t.status && t.status !== "EXCLUDED" && t.status !== "INCOMPATIBLE") x.reach++;
        var sc = Number(t.score) || 0; if (sc > x.best) x.best = sc;
        if (x.ids.length < 4 && x.ids.indexOf(t.id) < 0) x.ids.push(t.id);
      });
    });
    var famRows = Object.keys(fam).sort(function (a, b) { return fam[b].best - fam[a].best; }).map(function (f) {
      var x = fam[f];
      return '<div class="bz-theory"><b>' + esc(f) + ' · ' + esc(famMeta[f] || "—") + '</b><span>' + x.reach + '/' + x.n + ' · ' + x.best.toFixed(2) + ' · ' + esc(x.ids.join(", ")) + '</span></div>';
    }).join("");
    var pats = (p.alignment.patterns || []).filter(function (x) { return x.status === "MATCHED"; }).length;
    var total = (p.alignment.theories || []).length;
    var reach = (p.alignment.theories || []).filter(function (t) { return t.status && t.status !== "EXCLUDED" && t.status !== "INCOMPATIBLE"; }).length;
    var stages = [
      ["01 · Реконструкция", (inst.record ? (inst.record.entities || []).length + " носителей · " + (inst.record.causes || []).length + " причин" : "запись отсутствует")],
      ["02 · Подпись PRB", Object.keys(dims).length + " измерений · Клир " + (p.signature.klir == null ? "—" : p.signature.klir)],
      ["03 · Согласование PFSAE", pats + " паттернов · " + reach + "/" + total + " теорий достижимо"],
      ["04 · Вопросы", (p.questions.count || 0) + " вопросов к инженеру"],
      ["05 · ТЗ", "фрагмент формируется из записи и позиции"]
    ].map(function (s) { return '<div class="bz-listline"><span>' + esc(s[0]) + '</span><b>' + esc(s[1]) + '</b></div>'; }).join("");
    return '<div class="bz-section"><h3>Пространство соответствий · PRB → UFKB</h3>' + stages + '</div>' +
      '<div class="bz-section"><h3>PRB · измерения экземпляра</h3>' + (dimRows || '<div class="bz-empty">—</div>') + '</div>' +
      '<div class="bz-section"><h3>UFKB · семейства теорий</h3>' + (famRows || '<div class="bz-empty">—</div>') + '</div>' +
      '<div class="bz-section"><h3>Действие</h3><button class="bz-btn" data-act="copy-tz" type="button">Фрагмент ТЗ</button> <button class="bz-btn" data-act="reposition" type="button">Пересчитать</button></div>';
  }
  function renderNeighbours(inst) {
    var cands = inst.neighbourCandidates || [];
    var rows = cands.map(function (c) {
      var d = inst.neighbours && inst.neighbours[c.nodeId];
      return '<div class="bz-neigh"><div class="bz-neigh-top"><div class="bz-neigh-title">' + esc(c.label) + '</div><span class="bz-chip">' + esc(c.score) + '</span></div>' +
        '<div class="bz-neigh-reasons">' + (c.reasons || []).map(function (r) { return '<span class="bz-reason">' + esc(r) + '</span>'; }).join("") + '</div>' +
        '<div class="bz-neigh-actions">' + ["add", "reject", "defer", "request-data"].map(function (s) { return '<button class="bz-mini" data-act="neigh" data-node="' + esc(c.nodeId) + '" data-state="' + esc(s) + '" data-on="' + (d && d.state === s ? s : "0") + '">' + esc(s) + '</button>'; }).join("") + '</div>' +
        (d && d.reason ? '<div style="color:var(--bz-dim);font-size:10px;margin-top:5px">' + esc(d.reason) + '</div>' : '') + '</div>';
    }).join("");
    return '<div class="bz-section"><h3>Соседи · фронтир</h3>' +
      (inst.neighboursExploredAt ? '<div class="bz-listline"><span>исследовано</span><b>' + esc(inst.neighboursExploredAt) + '</b></div>' : '<div class="bz-callout">Соседи ещё не исследованы. Это блокирует <b>B-CLOSURE</b>.</div>') +
      '<button class="bz-btn" data-act="find-neigh" type="button" style="margin:8px 0">' + (cands.length ? "Пересобрать соседей" : "Найти соседей") + '</button>' +
      (rows || '<div class="bz-empty">Кандидатов нет.</div>') + '</div>';
  }
  function renderPorts(inst) {
    var rows = (inst.ports || []).map(function (p) {
      return '<div class="bz-port-row"><span class="bz-port-dir">' + esc(p.direction) + '</span><span>' + esc(p.symbol || "—") + ' · ' + esc(p.name || "") + '</span><span class="bz-port-unit">' + esc(p.unit || "—") + '</span><span class="bz-t-sub">' + esc(p.scale) + '</span><button class="bz-x" data-act="remove-port" data-id="' + esc(p.id) + '" type="button" aria-label="Удалить порт">×</button></div>';
    }).join("");
    return '<div class="bz-section"><h3>Порты</h3>' + (rows || '<div class="bz-empty">Портов нет.</div>') + '<button class="bz-btn" data-act="add-port" type="button" style="margin-top:8px">Добавить порт</button></div>';
  }
  function renderGates(inst) {
    var g = inst.gates && inst.gates.items || [];
    var b = S.gates || [];
    function row(x) { return '<div class="bz-gate"><b>' + esc(x.id) + '</b><span data-s="' + esc(x.state) + '">' + esc(x.state) + '</span><div>' + esc(x.detail) + (x.fix ? '<em>' + esc(x.fix) + '</em>' : '') + '</div></div>'; }
    return '<div class="bz-section"><h3>Гейты экземпляра · ' + esc(inst.gates && inst.gates.mr || "MR-0") + '</h3>' + g.map(row).join("") + '</div>' +
      '<div class="bz-section"><h3>Гейты базиса</h3>' + b.map(row).join("") + '</div>';
  }
  function renderTrace(inst) {
    var reqs = S.basket.requirements || [];
    var rows = reqs.map(function (r) {
      var linked = (inst.requirements || []).indexOf(r.id) >= 0;
      return '<div class="bz-listline"><span>' + esc(r.id) + ' · ' + esc(r.text) + '</span><button class="bz-mini" data-act="toggle-req" data-req="' + esc(r.id) + '" data-on="' + (linked ? "1" : "0") + '">' + (linked ? "связано" : "связать") + '</button></div>';
    }).join("");
    var ev = (inst.evidence || []).map(function (e) { return '<div class="bz-listline"><span>' + esc(e.kind || e.schema) + '</span><b>' + esc(short(e.digest || e.modelRef || "—", 24)) + '</b></div>'; }).join("");
    return '<div class="bz-section"><h3>Требования</h3>' + (rows || '<div class="bz-empty">Требований нет.</div>') + '<button class="bz-btn" data-act="add-req" type="button" style="margin-top:8px">Добавить требование</button></div>' +
      '<div class="bz-section"><h3>Доказательства</h3>' + (ev || '<div class="bz-empty">Доказательств нет. МР-3 недостижим без сертификата.</div>') +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="bz-btn" data-act="to-solver" type="button">В Солвер</button><button class="bz-btn" data-act="import-evidence" type="button">Импорт доказательства</button><button class="bz-btn" data-act="import-local-evidence" type="button">Из браузера</button></div></div>';
  }
  function renderHistory(inst) {
    var rows = (S.basket.audit || []).filter(function (a) { return a.target === inst.id || String(a.detail || "").indexOf(inst.id) >= 0; }).slice(-40).reverse().map(function (a) { return '<div class="bz-audit"><b>' + esc(a.at || "—") + '</b> · ' + esc(a.action) + ' · ' + esc(a.detail) + '</div>'; }).join("");
    return '<div class="bz-section"><h3>История</h3>' + (rows || '<div class="bz-empty">Записей нет.</div>') + '</div>';
  }

  /* ---------------- basis ---------------- */
  function renderBasis() {
    if (!S.eval) S.eval = C.evaluateBasket(S.basket, { catalogIndex: S.index });
    var an = S.eval.analytics, active = activeInstances();
    var agg = null;
    try { agg = aggData(); } catch (e) { agg = null; }
    var nature = agg && U.BasisAggregate && U.BasisAggregate.nature ? U.BasisAggregate.nature(agg) : null;
    var natureText = nature === "emergent" ? "Эмерджентный базис: есть теории, достижимые только объединением узлов." : nature === "aggregate" ? "Агрегатный базис: объединение даёт реляционные признаки или прирост покрытия." : nature === "portfolio" ? "Портфель экземпляров: агрегатного прироста пока нет. Это честная стадия, но ещё не эмерджентный базис." : "";
    var ep = C.eprpOf(S.basket), cctx = ep && ep.context || {};
    var hasEnterprise = !!(cctx.enterprise && cctx.enterprise.name);
    var hasScope = !!(cctx.scope && Object.keys(cctx.scope).some(function (k) { return (cctx.scope[k] || []).length; }));
    var contextText = !hasEnterprise ? "Контекст предприятия не задан: это базис проблем, но ещё не базис конкретного предприятия." : !hasScope ? "Предприятие названо, но границы, процессы и активы не заданы." : "";
    var mrCounts = { "MR-0": 0, "MR-1": 0, "MR-2": 0, "MR-3": 0 };
    active.forEach(function (x) { mrCounts[x.gates && x.gates.mr || "MR-0"]++; });
    var targetBlocks = S.basket.policy.targetBlocks || [];
    var covered = targetBlocks.filter(function (b) { return an.byBlock[b]; }).length;
    var blocks = uniq(active.map(function (x) { return x.canonical.block || "—"; })).sort();
    var layers = uniq(active.map(function (x) { return x.canonical.layer || "—"; })).sort();
    var heat = '<div class="bz-heat"><div class="bz-heat-h">блок \\ слой</div>' + layers.map(function (l) { return '<div class="bz-heat-h">' + esc(l) + '</div>'; }).join("") + '</div>' +
      blocks.map(function (b) { return '<div class="bz-heat"><div class="bz-heat-h" style="color:var(--bz-muted)">' + esc(b) + '</div>' + layers.map(function (l) { var n = active.filter(function (x) { return (x.canonical.block || "—") === b && (x.canonical.layer || "—") === l; }).length; return '<div class="bz-heat-c" data-n="' + Math.min(4, n) + '">' + (n || "·") + '</div>'; }).join("") + '</div>'; }).join("");
    var gates = (S.gates || []).map(function (g) { return '<div class="bz-gate"><b>' + esc(g.id) + '</b><span data-s="' + esc(g.state) + '">' + esc(g.state) + '</span><div>' + esc(g.detail) + (g.fix ? '<em>' + esc(g.fix) + '</em>' : '') + '</div></div>'; }).join("");
    var patterns = Object.keys(an.patterns || {}).slice(0, 8).map(function (k) { var p = an.patterns[k]; return '<div class="bz-listline"><span>' + esc(k) + '</span><b>' + p.matched + ' / ' + p.partial + '</b></div>'; }).join("");
    var theories = Object.keys(an.theories || {}).slice(0, 8).map(function (k) { return '<div class="bz-listline"><span>' + esc(k) + '</span><b>' + an.theories[k] + '</b></div>'; }).join("");
    var tensions = (an.tension || []).map(function (x) { return '<div class="bz-listline"><span>' + esc(x.type) + ' · ' + esc(x.key || (x.a + " ↔ " + x.b)) + '</span><b>' + esc(x.detail) + '</b></div>'; }).join("");
    var overlaps = (an.overlaps || []).map(function (x) { return '<div class="bz-listline"><span>' + esc(x.a) + ' ↔ ' + esc(x.b) + '</span><b>J ' + esc(x.jaccard) + '</b></div>'; }).join("");
    var html = '<div class="bz-grid3">' +
      '<div class="bz-card"><h2>Состав</h2><p>Несколько узлов, не один.</p><div class="bz-metric"><b>' + active.length + '</b><span>экземпляров</span></div>' + Object.keys(mrCounts).map(function (k) { return '<div class="bz-listline"><span>' + k + '</span><b>' + mrCounts[k] + '</b></div>'; }).join("") + (nature ? '<div class="bz-callout" style="margin-top:10px"><b>Природа: ' + esc(nature) + '.</b> ' + esc(natureText) + '</div>' : '') + (contextText ? '<div class="bz-callout" style="margin-top:10px"><b>Контекст.</b> ' + esc(contextText) + '</div>' : '') + '</div>' +
      '<div class="bz-card"><h2>Покрытие</h2><p>Целевые блоки и слои.</p><div class="bz-metric"><b>' + (targetBlocks.length ? Math.round(covered / targetBlocks.length * 100) + "%" : "—") + '</b><span>блоков</span></div>' + targetBlocks.map(function (b) { return '<div class="bz-listline"><span>' + esc(b) + '</span><b>' + (an.byBlock[b] || 0) + '</b></div>'; }).join("") + '</div>' +
      '<div class="bz-card"><h2>Замыкание</h2><p>Соседи без решения — фронтир.</p><div class="bz-metric"><b>' + pct(an.closure.pct) + '</b><span>закрыто</span></div><div class="bz-listline"><span>обнаружено</span><b>' + an.closure.discovered + '</b></div><div class="bz-listline"><span>решение</span><b>' + an.closure.decided + '</b></div><div class="bz-listline"><span>отклонено</span><b>' + an.closure.rejected + '</b></div></div>' +
      '</div>' +
      '<div class="bz-grid3" style="margin-top:14px">' +
      '<div class="bz-card"><h2>Трассировка</h2><p>Требование → экземпляр → модель.</p><div class="bz-metric"><b>' + an.trace.reqCovered + '/' + an.trace.reqTotal + '</b><span>требований</span></div><div class="bz-listline"><span>сироты-требования</span><b>' + an.trace.orphanRequirements.length + '</b></div><div class="bz-listline"><span>сироты-экземпляры</span><b>' + an.trace.orphanInstances.length + '</b></div><div class="bz-listline"><span>доказательства</span><b>' + an.trace.models + '</b></div></div>' +
      '<div class="bz-card"><h2>Избыточность</h2><p>Дубли и близкие пары.</p><div class="bz-metric"><b>' + (an.overlaps || []).length + '</b><span>пар</span></div>' + (overlaps || '<div class="bz-empty">Нет близких пар.</div>') + '</div>' +
      '<div class="bz-card"><h2>Противоречия</h2><p>Конфликты портов и связей.</p><div class="bz-metric"><b>' + (an.tension || []).length + '</b><span>конфликтов</span></div>' + (tensions || '<div class="bz-empty">Конфликтов нет.</div>') + '</div>' +
      '</div>' +
      '<div class="bz-grid2" style="margin-top:14px"><div class="bz-card"><h2>Гейты базиса</h2><p>Печать возможна только при отсутствии fail.</p>' + (gates || '<div class="bz-empty">—</div>') + '</div><div class="bz-card"><h2>Матрица блок × слой</h2><p>Покрытие пространства проблем.</p>' + heat + '</div></div>' +
      '<div class="bz-grid2" style="margin-top:14px"><div class="bz-card"><h2>Паттерны</h2><p>MATCHED / PARTIAL по экземплярам.</p>' + (patterns || '<div class="bz-empty">—</div>') + '</div><div class="bz-card"><h2>Теории</h2><p>Кандидаты не ниже POTENTIAL_MATCH.</p>' + (theories || '<div class="bz-empty">—</div>') + '</div></div>' +
      '<div class="bz-card" style="margin-top:14px"><h2>Печать</h2><p>Ревизия и дайджест фиксируют базис. После печати редактирование требует распечатывания.</p><div class="bz-listline"><span>статус</span><b>' + esc(S.basket.status) + '</b></div><div class="bz-listline"><span>ревизия</span><b>' + esc(S.basket.revision) + '</b></div><div class="bz-listline"><span>дайджест</span><b style="font-family:var(--bz-mono);font-size:10px">' + esc(S.basket.digest || "—") + '</b></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="bz-btn bz-btn-accent" data-act="seal" type="button">' + (S.basket.status === "sealed" ? "Распечатать" : "Запечатать базис") + '</button><button class="bz-btn" data-act="export-portfolio" type="button">Экспорт в Атлас</button></div>' + (S.eval.sealable ? '<div class="bz-callout" style="margin-top:10px"><b>Готово к печати.</b> Все блокирующие гейты пройдены.</div>' : '<div class="bz-callout" style="margin-top:10px"><b>Печать заблокирована.</b> Исправьте fail-гейты выше.</div>') + '</div>';
    $("#basis-content").innerHTML = html;
  }

  /* ---------------- EPRP reality ---------------- */
  function eprpData() { return C.eprpOf(S.basket); }
  function allInstances() {
    return (S.basket.instances || []).slice().sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
  }
  function instanceOptions(value) {
    return '<option value="">—</option>' + allInstances().map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (value === x.id ? " selected" : "") + '>' + esc(x.id + " · " + x.title) + '</option>';
    }).join("");
  }
  function contextOptions(kind, value) {
    var ctx = eprpData().context;
    var items = ctx && ctx.scope && ctx.scope[kind] || [];
    return '<option value="">—</option>' + items.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (value === x.id ? " selected" : "") + '>' + esc(x.label) + '</option>';
    }).join("");
  }
  function contextRefFields(prefix, ref) {
    ref = ref || {};
    return P.CONTEXT_KINDS.map(function (k) {
      return '<div><label class="bz-label" for="' + prefix + '-' + k + '">' + esc(P.CONTEXT_LABELS[k]) + '</label><select class="bz-select" id="' + prefix + '-' + k + '" style="width:100%">' + contextOptions(k, ref[k]) + '</select></div>';
    }).join("");
  }
  function scopeLines(ctx, kind) {
    return ctx && ctx.scope && ctx.scope[kind] ? ctx.scope[kind].map(function (x) { return x.label; }).join("\n") : "";
  }
  function linesOf(list, field) {
    return (list || []).map(function (x) { return x[field] || x.text || ""; }).filter(Boolean).join("\n");
  }
  function inputValue(id) { var el = $("#" + id); return el ? el.value.trim() : ""; }
  function numberValue(id) { var v = inputValue(id); return v === "" ? null : Number(v); }
  function selectedValues(id) {
    var el = $("#" + id); if (!el) return [];
    return Array.prototype.slice.call(el.selectedOptions || []).map(function (o) { return o.value; }).filter(Boolean);
  }
  function renderContext() {
    var ctx = eprpData().context;
    var e = ctx && ctx.enterprise || {};
    var t = ctx && ctx.timeContext || {};
    var counts = P.CONTEXT_KINDS.map(function (k) {
      return '<div class="bz-fact"><b>' + (ctx && ctx.scope && ctx.scope[k] ? ctx.scope[k].length : 0) + '</b><span>' + esc(P.CONTEXT_LABELS[k]) + '</span></div>';
    }).join("");
    return '<div class="bz-card"><h2>Контекст предприятия</h2><p>Без контекста «10 %» не имеет смысла: 10 % чего? Контекст задаёт знаменатель реальности.</p>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="ctx-name">Название</label><input class="bz-input" id="ctx-name" value="' + esc(e.name || "") + '" placeholder="Energy Holland 3"/></div>' +
      '<div><label class="bz-label" for="ctx-industry">Отрасль</label><input class="bz-input" id="ctx-industry" value="' + esc(e.industry || "") + '" placeholder="energy"/></div></div>' +
      '<label class="bz-label" for="ctx-desc">Описание</label><textarea class="bz-textarea" id="ctx-desc" style="min-height:56px">' + esc(e.description || "") + '</textarea>' +
      '<div class="bz-grid2" style="gap:10px;margin-top:8px"><div><label class="bz-label" for="ctx-from">Период с</label><input class="bz-input" id="ctx-from" type="date" value="' + esc(t.from || "") + '"/></div><div><label class="bz-label" for="ctx-to">по</label><input class="bz-input" id="ctx-to" type="date" value="' + esc(t.to || "") + '"/></div></div>' +
      '<div class="bz-grid2" style="gap:10px;margin-top:8px">' + P.CONTEXT_KINDS.map(function (k) {
        return '<div><label class="bz-label" for="ctx-' + k + '">' + esc(P.CONTEXT_LABELS[k]) + ' · по одному на строку</label><textarea class="bz-textarea" id="ctx-' + k + '" style="min-height:66px">' + esc(scopeLines(ctx, k)) + '</textarea></div>';
      }).join("") + '</div>' +
      '<div class="bz-grid2" style="gap:10px;margin-top:8px"><div><label class="bz-label" for="ctx-objectives">Цели · по одной на строку</label><textarea class="bz-textarea" id="ctx-objectives" style="min-height:66px">' + esc(linesOf(ctx && ctx.objectives, "text")) + '</textarea></div><div><label class="bz-label" for="ctx-constraints">Ограничения · по одному на строку</label><textarea class="bz-textarea" id="ctx-constraints" style="min-height:66px">' + esc(linesOf(ctx && ctx.constraints, "text")) + '</textarea></div></div>' +
      '<div class="bz-facts" style="margin-top:12px">' + counts + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="bz-btn bz-btn-accent" data-act="save-context" type="button">Сохранить контекст</button><span class="bz-t-sub">Контекст не заменяет Атлас; он задаёт границы реальности.</span></div></div>';
  }
  function renderAssertions() {
    var e = eprpData();
    var rows = (e.assertions || []).map(function (a) {
      var inst = C.findInstance(S.basket, a.instanceId);
      return '<tr><td><div class="bz-t-title">' + esc(inst ? inst.title : a.instanceId) + '</div><div class="bz-t-sub">' + esc(a.id) + '</div></td>' +
        '<td>' + esc(a.statement) + '</td><td><span class="bz-chip">' + esc(a.manifestation && a.manifestation.mode || "—") + '</span> ' + esc(P.presenceLabel(a.manifestation)) + '</td>' +
        '<td>' + esc(a.epistemic && a.epistemic.status || "—") + (a.epistemic && a.epistemic.confidence != null ? " · " + esc(a.epistemic.confidence) : "") + '</td>' +
        '<td>' + (a.evidenceRefs || []).length + '</td><td><button class="bz-mini" data-act="del-assertion" data-id="' + esc(a.id) + '" type="button">удалить</button></td></tr>';
    }).join("");
    var modes = P.PRESENCE_MODES.map(function (m) { return '<option value="' + m + '">' + m + '</option>'; }).join("");
    var statuses = P.EPISTEMIC_STATUS.map(function (s) { return '<option value="' + s + '"' + (s === "reported" ? " selected" : "") + '>' + s + '</option>'; }).join("");
    return '<div class="bz-card"><h2>Утверждения о реальности</h2><p>Узел в корзине — не доказательство проблемы. Утверждение фиксирует, где, когда и насколько проблема проявляется.</p>' +
      (rows ? '<div class="bz-table-wrap"><table class="bz-table"><thead><tr><th>Экземпляр</th><th>Утверждение</th><th>Проявление</th><th>Статус</th><th>Evidence</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="bz-empty" style="padding:18px">Утверждений пока нет. Добавьте первое.</div>') +
      '<div class="bz-section" style="margin-top:16px"><h3>Новое утверждение</h3>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="ass-instance">Экземпляр</label><select class="bz-select" id="ass-instance" style="width:100%">' + instanceOptions("") + '</select></div>' +
      '<div><label class="bz-label" for="ass-mode">Режим проявления</label><select class="bz-select" id="ass-mode" style="width:100%">' + modes + '</select><div class="bz-t-sub" style="margin-top:4px">crisp — 0/1; extent — value + denominator; probability / fuzzy — 0…1; interval — lower…upper.</div></div></div>' +
      '<label class="bz-label" for="ass-statement">Что именно наблюдается</label><textarea class="bz-textarea" id="ass-statement" placeholder="Например: в зимнем пике доступная гибкость падает на 10 %."></textarea>' +
      '<div class="bz-grid3" style="gap:10px"><div><label class="bz-label" for="ass-value">value</label><input class="bz-input" id="ass-value" type="number" step="any"/></div><div><label class="bz-label" for="ass-lower">lower</label><input class="bz-input" id="ass-lower" type="number" step="any"/></div><div><label class="bz-label" for="ass-upper">upper</label><input class="bz-input" id="ass-upper" type="number" step="any"/></div></div>' +
      '<div class="bz-grid3" style="gap:10px"><div><label class="bz-label" for="ass-denominator">denominator</label><input class="bz-input" id="ass-denominator" placeholder="fleet, capacity…"/></div><div><label class="bz-label" for="ass-unit">unit</label><input class="bz-input" id="ass-unit" placeholder="share, MW, 1"/></div><div><label class="bz-label" for="ass-universe">universe · fuzzy</label><input class="bz-input" id="ass-universe" placeholder="problem_state"/></div></div>' +
      '<label class="bz-label" for="ass-reason">Причина unknown / комментарий</label><input class="bz-input" id="ass-reason" placeholder="Нет измерений; источник не найден."/>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="ass-status">Эпистемический статус</label><select class="bz-select" id="ass-status" style="width:100%">' + statuses + '</select></div><div><label class="bz-label" for="ass-confidence">confidence 0…1</label><input class="bz-input" id="ass-confidence" type="number" min="0" max="1" step="0.01"/></div></div>' +
      '<div class="bz-grid2" style="gap:10px;margin-top:8px">' + contextRefFields("ass-ctx", {}) + '</div>' +
      '<div style="margin-top:12px"><button class="bz-btn bz-btn-accent" data-act="add-assertion" type="button">Добавить утверждение</button></div></div></div>';
  }
  function renderEvidence() {
    var e = eprpData();
    var rows = (e.evidence || []).map(function (x) {
      return '<tr><td><div class="bz-t-title">' + esc(x.source && x.source.title || "—") + '</div><div class="bz-t-sub">' + esc(x.id) + '</div></td><td>' + esc(x.kind) + '</td><td>' + (x.supports || []).length + ' / ' + (x.contradicts || []).length + '</td><td>' + (x.verified ? "verified" : "reported") + '</td><td><button class="bz-mini" data-act="del-evidence" data-id="' + esc(x.id) + '" type="button">удалить</button></td></tr>';
    }).join("");
    var kinds = P.EVIDENCE_KINDS.map(function (k) { return '<option value="' + k + '">' + k + '</option>'; }).join("");
    var ass = (e.assertions || []).map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(a.id + " · " + a.statement) + '</option>'; }).join("");
    return '<div class="bz-card"><h2>Доказательная база</h2><p>Документ, измерение, интервью или расчёт. Доказательство не становится фактом автоматически; verified требует digest.</p>' +
      (rows ? '<div class="bz-table-wrap"><table class="bz-table"><thead><tr><th>Источник</th><th>Тип</th><th>supports / contradicts</th><th>Статус</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="bz-empty" style="padding:18px">Доказательств пока нет.</div>') +
      '<div class="bz-section" style="margin-top:16px"><h3>Новое доказательство</h3>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="ev-kind">Тип</label><select class="bz-select" id="ev-kind" style="width:100%">' + kinds + '</select></div><div><label class="bz-label" for="ev-title">Название</label><input class="bz-input" id="ev-title"/></div></div>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="ev-uri">URI</label><input class="bz-input" id="ev-uri" placeholder="https://…"/></div><div><label class="bz-label" for="ev-docref">Document ref</label><input class="bz-input" id="ev-docref"/></div></div>' +
      '<label class="bz-label" for="ev-desc">Описание</label><textarea class="bz-textarea" id="ev-desc" style="min-height:52px"></textarea>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="ev-reliability">reliability 0…1</label><input class="bz-input" id="ev-reliability" type="number" min="0" max="1" step="0.01"/></div><div><label class="bz-label" for="ev-relevance">relevance 0…1</label><input class="bz-input" id="ev-relevance" type="number" min="0" max="1" step="0.01"/></div></div>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="ev-supports">Подтверждает</label><select class="bz-select" id="ev-supports" multiple size="4" style="width:100%">' + ass + '</select></div><div><label class="bz-label" for="ev-contradicts">Опровергает</label><select class="bz-select" id="ev-contradicts" multiple size="4" style="width:100%">' + ass + '</select></div></div>' +
      '<div style="margin-top:12px"><button class="bz-btn bz-btn-accent" data-act="add-evidence" type="button">Добавить доказательство</button></div></div></div>';
  }
  function renderRelations() {
    var e = eprpData();
    var rows = (e.relations || []).map(function (r) {
      return '<tr><td><span class="bz-chip">' + esc(r.type) + '</span></td><td>' + esc(r.sourceId) + ' → ' + esc(r.targetId) + '</td><td>' + esc(r.epistemicStatus) + '</td><td>' + esc(r.mechanism || "—") + '</td><td><button class="bz-mini" data-act="del-relation" data-id="' + esc(r.id) + '" type="button">удалить</button></td></tr>';
    }).join("");
    var types = P.RELATION_TYPES.map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join("");
    var statuses = P.EPISTEMIC_STATUS.map(function (s) { return '<option value="' + s + '"' + (s === "hypothesized" ? " selected" : "") + '>' + s + '</option>'; }).join("");
    var ev = (e.evidence || []).map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.id + " · " + (x.source && x.source.title || x.kind)) + '</option>'; }).join("");
    return '<div class="bz-card"><h2>Типизированные связи</h2><p>Сходство — не зависимость, корреляция — не причинность. Причинная связь без механизма остаётся гипотезой.</p>' +
      (rows ? '<div class="bz-table-wrap"><table class="bz-table"><thead><tr><th>Тип</th><th>Связь</th><th>Статус</th><th>Механизм</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="bz-empty" style="padding:18px">Связей пока нет.</div>') +
      '<div class="bz-section" style="margin-top:16px"><h3>Новая связь</h3>' +
      '<div class="bz-grid3" style="gap:10px"><div><label class="bz-label" for="rel-type">Тип</label><select class="bz-select" id="rel-type" style="width:100%">' + types + '</select></div><div><label class="bz-label" for="rel-source">Источник</label><select class="bz-select" id="rel-source" style="width:100%">' + instanceOptions("") + '</select></div><div><label class="bz-label" for="rel-target">Цель</label><select class="bz-select" id="rel-target" style="width:100%">' + instanceOptions("") + '</select></div></div>' +
      '<div class="bz-grid3" style="gap:10px"><div><label class="bz-label" for="rel-strength">strength 0…1</label><input class="bz-input" id="rel-strength" type="number" min="0" max="1" step="0.01"/></div><div><label class="bz-label" for="rel-confidence">confidence 0…1</label><input class="bz-input" id="rel-confidence" type="number" min="0" max="1" step="0.01"/></div><div><label class="bz-label" for="rel-status">Статус</label><select class="bz-select" id="rel-status" style="width:100%">' + statuses + '</select></div></div>' +
      '<label class="bz-label" for="rel-mechanism">Механизм · для CAUSES/FEEDBACK_TO</label><textarea class="bz-textarea" id="rel-mechanism" style="min-height:52px"></textarea>' +
      '<label class="bz-label" for="rel-evidence">Evidence</label><select class="bz-select" id="rel-evidence" multiple size="4" style="width:100%">' + ev + '</select>' +
      '<div style="margin-top:12px"><button class="bz-btn bz-btn-accent" data-act="add-relation" type="button">Добавить связь</button></div></div></div>';
  }
  function renderLenses() {
    var inst = S.selected ? C.findInstance(S.basket, S.selected) : null;
    if (!inst) return '<div class="bz-empty">Выберите экземпляр в корзине, чтобы увидеть восемь линз.</div>';
    var e = eprpData();
    var cards = P.LENSES.map(function (id) {
      var r = P.lensView(e, inst.id, id, { instance: inst });
      if (!r.ok) return '<div class="bz-card"><div class="bz-eyebrow">' + esc(id) + '</div><div class="bz-empty">' + esc(r.message || r.code) + '</div></div>';
      var findings = (r.findings || []).map(function (f) { return '<span class="bz-chip">' + esc(f.code) + '</span>'; }).join(" ");
      var gaps = (r.gaps || []).map(function (g) { return '<span class="bz-chip">' + esc(g.code) + '</span>'; }).join(" ");
      var rec = (r.recommendations || []).map(function (x) { return '<div class="bz-t-sub">' + esc(x) + '</div>'; }).join("");
      return '<div class="bz-card"><div class="bz-eyebrow">' + esc(id) + ' · ' + esc(r.status) + '</div><h2>' + esc(id) + '</h2>' +
        '<div class="bz-listline"><span>findings</span><b>' + (r.findings || []).length + '</b></div>' +
        '<div class="bz-listline"><span>gaps</span><b>' + (r.gaps || []).length + '</b></div>' +
        (findings ? '<div style="margin-top:8px">' + findings + '</div>' : '') +
        (gaps ? '<div style="margin-top:4px">' + gaps + '</div>' : '') +
        (rec ? '<div style="margin-top:8px">' + rec + '</div>' : '') + '</div>';
    }).join("");
    return '<div class="bz-card"><h2>Линзы позиционирования</h2><p>Один экземпляр, восемь точек зрения. Линза показывает находки, пробелы и рекомендации; она не заменяет оценки и не выставляет причинность.</p></div>' +
      '<div class="bz-grid3" style="margin-top:12px">' + cards + '</div>';
  }
  function positionsData() {
    if (!PZ) return null;
    var key = (S.basket.id || "") + "|" + (S.basket.updatedAt || "") + "|" + (S.basket.editSeq || 0) + "|" + (S.basket.digest || "") + "|" + (S.basket.bases || []).length;
    if (S.position && S.positionKey === key) return S.position;
    var r = PZ.position(S.basket, { now: now(), aggregate: aggData() });
    S.positionKey = key;
    S.position = r.ok ? r.position : null;
    S.positionError = r.ok ? "" : (r.message || r.code || "Позиционирование не построено");
    return S.position;
  }
  function posChip(status) {
    var map = { positioned: "позиционирован", partial: "частично", unknown: "неизвестно", outside: "вне", boundary: "граница", inside: "внутри", blocked: "заблокирован", empty: "пусто", conflicted: "конфликт", unpositioned: "не позиционирован" };
    return '<span class="bz-chip">' + esc(map[status] || status || "—") + '</span>';
  }
  function renderCreatedBasis(b) {
    var rows = (b.members || []).map(function (m) {
      return '<tr><td><div class="bz-t-title">' + esc(m.title) + '</div><div class="bz-t-sub">' + esc(m.instanceId) + ' · ' + esc(m.mr) + '</div></td><td>' + posChip(m.status) + '</td><td>' + (m.coverage == null ? "—" : Math.round(m.coverage * 100) + "%") + '</td><td class="bz-t-sub">' + esc((m.missing || []).slice(0, 3).join(", ") || "—") + '</td></tr>';
    }).join("");
    var criteria = (b.criteria || []).filter(function (x) { return x.required; }).slice(0, 18).map(function (x) {
      return '<span class="bz-chip" title="' + esc(x.matchedBy.join(", ")) + '">' + esc(x.kind + ":" + x.id) + ' · ' + esc(x.status) + '</span>';
    }).join(" ");
    return '<div class="bz-card"><div class="bz-eyebrow">СОЗИДАЕМЫЙ БАЗИС · v' + esc(b.version) + ' · ' + esc(b.origin) + '</div><h2>' + esc(b.name) + '</h2><p>' + esc(b.purpose || "Без описания.") + '</p>' +
      '<div class="bz-facts"><div class="bz-fact"><b>' + esc(b.status) + '</b><span>статус</span></div><div class="bz-fact"><b>' + (b.coverage.ratio == null ? "—" : Math.round(b.coverage.ratio * 100) + "%") + '</b><span>покрытие критериев</span></div><div class="bz-fact"><b>' + (b.ensemble.counts.inside || 0) + '</b><span>внутри</span></div><div class="bz-fact"><b>' + (b.ensemble.counts.boundary || 0) + '</b><span>граница</span></div><div class="bz-fact"><b>' + (b.ensemble.counts.outside || 0) + '</b><span>вне</span></div><div class="bz-fact"><b>' + (b.ensemble.counts.unknown || 0) + '</b><span>неизвестно</span></div></div>' +
      (rows ? '<div class="bz-table-wrap"><table class="bz-table"><thead><tr><th>Экземпляр</th><th>Позиция</th><th>Критерии</th><th>Чего нет</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="bz-empty">Нет выбранных экземпляров.</div>') +
      (criteria ? '<div style="margin-top:10px">' + criteria + '</div>' : '') +
      (b.uncovered.length ? '<div class="bz-t-sub" style="margin-top:8px">Не покрыто: ' + esc(b.uncovered.join(", ")) + '</div>' : '') +
      (b.novelty && (b.novelty.dims.length || b.novelty.theories.length || b.novelty.patterns.length) ? '<div class="bz-t-sub" style="margin-top:8px">Эмерджентно вне базиса: dims ' + esc(b.novelty.dims.join(", ") || "—") + '; theories ' + b.novelty.theories.length + '; patterns ' + b.novelty.patterns.length + '</div>' : '') +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button class="bz-mini" data-act="edit-basis" data-id="' + esc(b.id) + '" type="button">Изменить критерии</button><button class="bz-mini" data-act="export-created-basis" data-id="' + esc(b.id) + '" type="button">JSON</button><button class="bz-mini" data-act="delete-basis" data-id="' + esc(b.id) + '" type="button">Удалить</button></div></div>';
  }
  function renderPositions() {
    var p = positionsData();
    if (!p) return '<div class="bz-empty">Позиционирование не построено. ' + esc(S.positionError || "Нужны позиционированные экземпляры.") + '</div>';
    var s = p.summary, g = p.general, w = p.weighted, c = p.created, r = p.reality;
    var dimRows = (g.dimensions || []).map(function (d) {
      return '<tr><td><b>' + esc(d.id) + '</b></td><td>' + posChip(d.status) + '</td><td>' + (d.max == null ? "—" : Math.round(d.max * 100) + "%") + '</td><td>' + (d.mean == null ? "—" : Math.round(d.mean * 100) + "%") + '</td><td>' + d.unknown + '</td><td class="bz-t-sub">' + esc((d.members || []).join(", ") || "—") + '</td></tr>';
    }).join("");
    var axisRows = (w.axes || []).map(function (a) {
      return '<tr><td><b>' + esc(a.id) + '</b></td><td>' + (a.mean == null ? "—" : a.mean) + '</td><td>' + (a.min == null ? "—" : a.min) + '</td><td>' + (a.max == null ? "—" : a.max) + '</td><td>' + a.known + '</td></tr>';
    }).join("");
    var created = (c.bases || []).map(renderCreatedBasis).join("");
    var unknownRows = (p.unknowns || []).slice(0, 24).map(function (x) { return '<span class="bz-chip">' + esc(x) + '</span>'; }).join(" ");
    var conflictRows = (p.conflicts || []).slice(0, 12).map(function (x) { return '<span class="bz-chip">' + esc(x.instanceId || x.kind || "conflict") + '</span>'; }).join(" ");
    return '<div class="bz-card"><div class="bz-eyebrow">ПОЗИЦИОНИРОВАНИЕ АНСАМБЛЯ · ОБЩИЙ И СОЗИДАЕМЫЕ БАЗИСЫ</div><h2>Позиции</h2><p>Ансамбль позиционируется одновременно в общем базисе, во взвешенном базисе из восьми осей и в каждом созидаемом базисе. Внутри, граница, вне, блокировка и неизвестность — разные состояния; они не сворачиваются в один балл.</p>' +
      '<div class="bz-facts"><div class="bz-fact"><b>' + esc(s.status) + '</b><span>статус</span></div><div class="bz-fact"><b>' + s.general.covered + '/' + s.general.total + '</b><span>измерений общего базиса</span></div><div class="bz-fact"><b>' + s.weighted.axes + '/' + s.weighted.total + '</b><span>осей взвешенного</span></div><div class="bz-fact"><b>' + s.created.total + '</b><span>созидаемых базисов</span></div><div class="bz-fact"><b>' + s.unknowns + '</b><span>неизвестных</span></div><div class="bz-fact"><b>' + s.conflicts + '</b><span>конфликтов</span></div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="bz-btn bz-btn-accent" data-act="create-basis" type="button">Создать базис из текущего отбора</button><button class="bz-btn" data-act="export-positions" type="button">Позиции JSON</button><button class="bz-btn" data-act="export-positions-md" type="button">Позиции Markdown</button><button class="bz-btn" data-act="export-created-bases" type="button">Созидаемые базисы JSON</button></div></div>' +
      '<div class="bz-grid2" style="margin-top:12px"><div class="bz-card"><h2>Общий базис · 10 измерений</h2><div class="bz-table-wrap"><table class="bz-table"><thead><tr><th>ID</th><th>Статус</th><th>Max</th><th>Mean</th><th>Unknown</th><th>Кто покрывает</th></tr></thead><tbody>' + (dimRows || '<tr><td colspan="6">Нет данных.</td></tr>') + '</tbody></table></div><div class="bz-t-sub" style="margin-top:8px">Теорий достижимо: ' + g.coverage.theories.reachable + '/' + g.coverage.theories.total + '; паттернов: ' + g.coverage.patterns.matched + '/' + g.coverage.patterns.total + '.</div></div>' +
      '<div class="bz-card"><h2>Взвешенный базис · 8 осей</h2><div class="bz-table-wrap"><table class="bz-table"><thead><tr><th>Ось</th><th>Mean</th><th>Min</th><th>Max</th><th>N</th></tr></thead><tbody>' + (axisRows || '<tr><td colspan="5">Нет оценок.</td></tr>') + '</tbody></table></div><div class="bz-t-sub" style="margin-top:8px">Свёртка запрещена: каждая ось остаётся отдельной.</div></div></div>' +
      '<div class="bz-card" style="margin-top:12px"><h2>Реальность</h2><p>Контекст, утверждения, доказательства и связи — отдельный слой позиционирования, не замена базису.</p><div class="bz-facts"><div class="bz-fact"><b>' + r.coverage.context.covered + '/' + r.coverage.context.total + '</b><span>контекст</span></div><div class="bz-fact"><b>' + r.counts.assertions + '</b><span>утверждений</span></div><div class="bz-fact"><b>' + r.counts.evidence + '</b><span>доказательств</span></div><div class="bz-fact"><b>' + r.counts.verified + '</b><span>verified</span></div><div class="bz-fact"><b>' + r.counts.relations + '</b><span>связей</span></div><div class="bz-fact"><b>' + r.counts.contradictions + '</b><span>противоречий</span></div></div><div class="bz-t-sub" style="margin-top:8px">Статус: ' + esc(r.status) + '. Unknowns: ' + esc((r.unknowns || []).join(", ") || "—") + '.</div></div>' +
      '<div class="bz-card" style="margin-top:12px"><h2>Созидаемые базисы</h2><p>Базис — это именованное и версионированное определение, а не просто текущий отбор. Критерии можно менять; каждый вариант получает новую версию и дайджест.</p>' + (created || '<div class="bz-empty">Ни одного созидаемого базиса. Создайте его из текущего отбора.</div>') + '</div>' +
      '<div class="bz-card" style="margin-top:12px"><h2>Неизвестное и конфликты</h2><div class="bz-listline"><span>Unknowns</span><b>' + s.unknowns + '</b></div><div style="margin-top:6px">' + (unknownRows || '<span class="bz-t-sub">Нет явных неизвестных.</span>') + '</div><div class="bz-listline" style="margin-top:10px"><span>Conflicts</span><b>' + s.conflicts + '</b></div><div style="margin-top:6px">' + (conflictRows || '<span class="bz-t-sub">Конфликтов между базисами нет.</span>') + '</div></div>';
  }
  function renderEnsemble() {
    if (!D) return '<div class="bz-empty">Модуль ансамбля не загружен.</div>';
    var r = D.ensemble(S.basket, { now: now(), aggregate: aggData() });
    if (!r.ok) return '<div class="bz-empty">' + esc(r.message || r.code) + '</div>';
    var e = r.ensemble, c = e.coverage;
    var members = e.members.map(function (m) {
      return '<div class="bz-card"><div class="bz-eyebrow">' + esc(m.status) + ' · ' + esc(m.mr) + '</div><h2>' + esc(m.title || m.id) + '</h2>' +
        '<div class="bz-listline"><span>покрытие</span><b>' + m.coverage.length + '</b></div>' +
        '<div class="bz-listline"><span>связи</span><b>' + m.relations + '</b></div>' +
        '<div class="bz-listline"><span>статус реальности</span><b>' + esc(m.presence.status) + '</b></div>' +
        '<div class="bz-t-sub">' + esc(m.why) + '</div></div>';
    }).join("");
    var rec = (e.recommendations || []).map(function (x) { return '<div class="bz-listline"><span>' + esc(x) + '</span></div>'; }).join("");
    return '<div class="bz-card"><h2>Ансамбль проблемной реальности</h2><p>Один объект: контекст, участники, покрытие, структура. Не очередь узлов.</p>' +
      '<div class="bz-facts"><div class="bz-fact"><b>' + e.members.length + '</b><span>участников</span></div><div class="bz-fact"><b>' + c.context.covered.length + '</b><span>контекст покрыт</span></div><div class="bz-fact"><b>' + c.prb.covered.length + '</b><span>PRB покрыто</span></div><div class="bz-fact"><b>' + c.prb.unknown.length + '</b><span>PRB unknown</span></div><div class="bz-fact"><b>' + (e.structure.components || []).length + '</b><span>компонент</span></div><div class="bz-fact"><b>' + (e.structure.cycles || []).length + '</b><span>циклов</span></div></div>' +
      '<div class="bz-grid3" style="margin-top:12px">' + members + '</div>' +
      '<div class="bz-callout" style="margin-top:12px"><b>Покрытие.</b> Контекст: ' + c.context.covered.length + ' / ' + (c.context.covered.length + c.context.partial.length + c.context.unknown.length + c.context.absent.length + c.context.contradictory.length) + '; PRB: ' + c.prb.covered.length + ' / ' + (c.prb.covered.length + c.prb.partial.length + c.prb.unknown.length + c.prb.absent.length + c.prb.contradictory.length) + '. Unknown не равен нулю.</div>' +
      (rec ? '<div class="bz-section" style="margin-top:12px"><h3>Что закрыть</h3>' + rec + '</div>' : '') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="bz-btn bz-btn-accent" data-act="export-eprp" type="button">EPRP handoff</button><button class="bz-btn" data-act="export-eprp-md" type="button">EPRP Markdown</button><button class="bz-btn" data-act="send-eprp-atlas" type="button">В Атлас с EPRP</button><button class="bz-btn" data-act="import-eprp-atlas" type="button">EPRP из Атласа</button></div></div>';
  }
  function renderReadiness() {
    if (!D) return '<div class="bz-empty">Модуль готовности не загружен.</div>';
    var r = D.readiness(S.basket, { now: now(), aggregate: aggData() });
    if (!r.ok) return '<div class="bz-empty">' + esc(r.message || r.code) + '</div>';
    var dims = r.readiness.dimensions || {};
    var rows = Object.keys(dims).map(function (k) {
      var d = dims[k];
      return '<div class="bz-card"><div class="bz-eyebrow">' + esc(d.status) + '</div><h2>' + esc(k) + '</h2><p>' + esc(d.action || "") + '</p>' +
        '<div class="bz-listline"><span>missing</span><b>' + esc((d.missing || []).join(", ") || "—") + '</b></div></div>';
    }).join("");
    return '<div class="bz-card"><h2>Готовность к модели</h2><p>Вектор из десяти измерений. MR не повышается автоматически; общий балл не заменяет вектор.</p><div class="bz-metric"><b>' + esc(r.readiness.mr) + '</b><span>текущий MR</span></div></div>' +
      '<div class="bz-grid3" style="margin-top:12px">' + rows + '</div>';
  }
  function renderDiscovery() {
    if (!D) return '<div class="bz-empty">Модуль фронтира не загружен.</div>';
    var r = D.discovery(S.basket, { now: now(), aggregate: aggData() });
    if (!r.ok) return '<div class="bz-empty">' + esc(r.message || r.code) + '</div>';
    var decisions = eprpData().discoveryDecisions || {};
    var items = (r.discovery.items || []).map(function (x) {
      var d = decisions[x.id];
      var actions = d ? '<div class="bz-listline"><span>решение</span><b>' + esc(d.decision) + '</b></div>' + (d.note ? '<div class="bz-t-sub">' + esc(d.note) + '</div>' : '') :
        '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:8px">' +
        '<button class="bz-mini" data-act="disc-decide" data-id="' + esc(x.id) + '" data-decision="accepted" type="button">Принять гипотезу</button>' +
        '<button class="bz-mini" data-act="disc-decide" data-id="' + esc(x.id) + '" data-decision="deferred" type="button">Отложить</button>' +
        '<button class="bz-mini" data-act="disc-decide" data-id="' + esc(x.id) + '" data-decision="requested" type="button">Запросить данные</button>' +
        '<button class="bz-mini" data-act="disc-decide" data-id="' + esc(x.id) + '" data-decision="rejected" type="button">Отклонить</button></div>';
      return '<div class="bz-card"><div class="bz-eyebrow">' + esc(x.type) + ' · priority ' + x.priority + '</div><h2>' + esc(x.title) + '</h2><p>' + esc(x.description) + '</p>' +
        '<div class="bz-listline"><span>статус</span><b>' + esc(x.status) + '</b></div><div class="bz-t-sub">' + esc(x.why.calculation) + '</div>' + actions + '</div>';
    }).join("");
    return '<div class="bz-card"><h2>Фронтир исследования</h2><p>Кандидаты — гипотезы. Они не добавляются в корзину автоматически и не меняют MR без решения инженера.</p><div class="bz-metric"><b>' + (r.discovery.items || []).length + '</b><span>кандидатов</span></div></div>' +
      '<div class="bz-grid3" style="margin-top:12px">' + (items || '<div class="bz-empty">Пробелов не найдено. Это не доказательство полноты.</div>') + '</div>';
  }
  function twinData() {
    if (!U.BasisTwin) return null;
    var a = aggData();
    var key = (S.basket.id || "") + "|" + (S.basket.updatedAt || "") + "|" + (S.basket.editSeq || 0) + "|" + (S.basket.digest || "") + "|" + (a ? a.digest : "") + "|" + C.eprpDigestOfSources(S.basket);
    if (S.twin && S.twinKey === key) return S.twin;
    var r = U.BasisTwin.build(S.basket, { now: now(), registry: S.reg, aggregate: a });
    S.twinKey = key;
    S.twin = r.ok ? r.twin : null;
    if (!r.ok) S.twinError = r.message || r.code;
    return S.twin;
  }
  function renderTwin() {
    var tw = twinData();
    if (!tw) return '<div class="bz-empty">Двойник не построен. ' + esc(S.twinError || "Нужны позиционированные экземпляры.") + '</div>';
    var b = tw.basis || {}, g = b.general && b.general.summary || {}, w = b.weights && b.weights.summary || {};
    var weightRows = (w.axes || []).map(function (axis) {
      return '<div class="bz-listline"><span>' + esc(axis) + '</span><b>' + (w.means && w.means[axis] != null ? w.means[axis] : "—") + ' · ' + (w.coverage && w.coverage[axis] != null ? Math.round(w.coverage[axis] * 100) + "%" : "—") + '</b></div>';
    }).join("");
    var positionRows = (tw.instances || []).map(function (i) {
      var sp = i.selected || {}, cov = sp.coverage && sp.coverage.dims || {};
      return '<tr><td><div class="bz-t-title">' + esc(i.title || i.id) + '</div><div class="bz-t-sub">' + esc(i.id) + ' · ' + esc(i.mr || "MR-0") + '</div></td>' +
        '<td><b>' + esc(sp.status || "unknown") + '</b></td>' +
        '<td>' + esc(sp.match && sp.match.nearest || "—") + '</td>' +
        '<td>' + (cov.covered || []).length + '/' + (cov.total || 0) + '</td>' +
        '<td>' + esc(i.reality && i.reality.reality && i.reality.reality.status || "—") + '</td></tr>';
    }).join("");
    var rd = tw.readiness || {}, dims = rd.dimensions || {};
    var gateCounts = { ready: 0, partial: 0, blocked: 0, unknown: 0 };
    Object.keys(dims).forEach(function (k) { var st = dims[k] && dims[k].status; if (gateCounts[st] != null) gateCounts[st]++; });
    var blockedActions = Object.keys(dims).filter(function (k) { return dims[k] && dims[k].status === "blocked"; }).slice(0, 3).map(function (k) { return dims[k].action; }).filter(Boolean);
    var comp = tw.composition || {};
    var compRows = (comp.components || []).map(function (c) {
      return '<div class="bz-card"><div class="bz-eyebrow">' + esc(c.id) + ' · КАНДИДАТ В ОДНУ МОДЕЛЬ</div><h2>' + esc(c.members.join(" · ")) + '</h2><p>' + esc(c.note) + '</p><div class="bz-listline"><span>связи</span><b>' + esc(uniq(c.edges.map(function (e) { return e.reasons.join("/"); })).join("; ")) + '</b></div></div>';
    }).join("");
    var coexist = (comp.coexist || []).slice(0, 24).map(function (p) { return '<div class="bz-listline"><span>' + esc(p.a) + ' ↔ ' + esc(p.b) + '</span><b>' + esc((p.reasons || []).join(", ")) + '</b></div>'; }).join("");
    return '<div class="bz-grid3">' +
      '<div class="bz-card"><h2>Двойник</h2><p>Фирма в пространстве проблем, не корзина с аналитикой.</p><div class="bz-listline"><span>id</span><b>' + esc(tw.identity && tw.identity.id || "—") + '</b></div><div class="bz-listline"><span>организация</span><b>' + esc(tw.identity && tw.identity.org || "—") + '</b></div><div class="bz-listline"><span>экземпляров</span><b>' + (tw.instances || []).length + '</b></div><div class="bz-listline"><span>дайджест</span><b>' + esc(short(tw.digest, 24)) + '</b></div><div class="bz-listline"><span>гейты ready / partial / blocked</span><b>' + gateCounts.ready + ' / ' + gateCounts.partial + ' / ' + gateCounts.blocked + '</b></div>' + (blockedActions.length ? '<p class="bz-t-sub">' + esc(blockedActions.join(" ")) + '</p>' : '') + '</div>' +
      '<div class="bz-card"><h2>Общий базис</h2><p>Левая сторона и правая сторона.</p><div class="bz-listline"><span>измерений</span><b>' + (g.dimensions || 0) + '</b></div><div class="bz-listline"><span>теорий</span><b>' + (g.theories || 0) + '</b></div><div class="bz-listline"><span>паттернов</span><b>' + (g.patterns || 0) + '</b></div><div class="bz-listline"><span>дайджест</span><b>' + esc(short(g.digest || "—", 20)) + '</b></div></div>' +
      '<div class="bz-card"><h2>Взвешенный базис</h2><p>Восемь осей. Без свёртки.</p><div class="bz-listline"><span>экземпляров</span><b>' + (w.members || 0) + '</b></div>' + weightRows + '</div>' +
      '</div>' +
      '<div class="bz-grid2" style="margin-top:14px"><div class="bz-card"><h2>Позиции в выбранном базисе</h2><p>Общая позиция остаётся в узле; выбранная считается отдельно.</p><div class="bz-table-wrap"><table class="bz-table" style="min-width:680px"><thead><tr><th>Проблема</th><th>Статус</th><th>Ближайший</th><th>Покрытие D</th><th>Реальность</th></tr></thead><tbody>' + (positionRows || '<tr><td colspan="5">Нет экземпляров.</td></tr>') + '</tbody></table></div></div>' +
      '<div class="bz-card"><h2>Композиция</h2><p>Одна модель или только сосуществование.</p><div class="bz-metric"><b>' + (comp.summary && comp.summary.modelComponents || 0) + '</b><span>кандидатов в модель</span></div><div class="bz-listline"><span>только сосуществуют</span><b>' + (comp.summary && comp.summary.coexistPairs || 0) + '</b></div><div class="bz-listline"><span>конфликты</span><b>' + (comp.summary && comp.summary.conflictPairs || 0) + '</b></div><div class="bz-listline"><span>блокировки</span><b>' + (comp.summary && comp.summary.blockedPairs || 0) + '</b></div><div style="margin-top:8px">' + (coexist || '<span class="bz-t-sub">Пар сосуществования нет.</span>') + '</div></div></div>' +
      '<div class="bz-grid3" style="margin-top:14px">' + (compRows || '<div class="bz-empty">Связных кандидатов в одну модель нет. Это не ошибка: без сильных типизированных связей проблемы только сосуществуют.</div>') + '</div>' +
      '<div class="bz-card" style="margin-top:14px"><h2>Действие</h2><p>Двойник — контракт, не подмена корзины.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bz-btn bz-btn-accent" data-act="export-twin" type="button">Экспорт двойника</button><button class="bz-btn" data-act="export-twin-md" type="button">Markdown</button><button class="bz-btn" data-act="export-weights" type="button">Веса</button><button class="bz-btn" data-act="export-composition" type="button">Композиция</button><button class="bz-btn" data-act="export-candidates" type="button">Кандидаты</button><button class="bz-btn" data-act="send-twin-atlas" type="button">В Атлас</button></div></div>';
  }
  function topologyData() {
    if (!U.BasisTopology) return null;
    var tw = twinData();
    var key = (S.basket.id || "") + "|" + (S.basket.updatedAt || "") + "|" + (S.basket.editSeq || 0) + "|" + (S.basket.digest || "") + "|" + (tw ? tw.digest : "");
    if (S.topology && S.topologyKey === key) return S.topology;
    var r = U.BasisTopology.build(S.basket, { now: now(), twin: tw });
    S.topologyKey = key;
    S.topology = r.ok ? r.topology : null;
    if (!r.ok) S.topologyError = r.message || r.code;
    return S.topology;
  }
  function renderTopology() {
    var t = topologyData();
    if (!t) return '<div class="bz-empty">Топология не построена. ' + esc(S.topologyError || "Нужны композиция и кандидаты.") + '</div>';
    var models = (t.models || []).map(function (m) {
      return '<tr><td><div class="bz-t-title">' + esc(m.id) + '</div><div class="bz-t-sub">' + esc(m.members.join(" · ")) + '</div></td>' +
        '<td>' + esc(m.mr) + '</td><td>' + (m.atlasNodeIds || []).length + '</td><td>' + (m.requirementIds || []).length + '</td><td>' + (m.ports.inputs || []).length + ' / ' + (m.ports.outputs || []).length + '</td></tr>';
    }).join("");
    var groups = (t.groups || []).map(function (g) {
      return '<div class="bz-card"><div class="bz-eyebrow">' + esc(g.id) + ' · ' + esc(g.kind) + ' · ' + esc(g.status) + '</div><h2>' + esc(g.modelIds.join(" · ")) + '</h2><p>' + esc(g.note) + '</p><div class="bz-listline"><span>блокеры</span><b>' + esc((g.blockers || []).join(", ") || "—") + '</b></div></div>';
    }).join("");
    var ints = (t.interfaces || []).slice(0, 24).map(function (x) {
      return '<div class="bz-listline"><span>' + esc(x.fromModelId) + '.' + esc(x.fromPort) + ' → ' + esc(x.toModelId) + '.' + esc(x.toPort) + '</span><b>' + esc(x.symbol) + ' · ' + esc(x.status) + '</b></div>';
    }).join("");
    var gaps = (t.gaps || []).slice(0, 24).map(function (g) { return '<div class="bz-listline"><span>' + esc(g.code) + '</span><b>' + esc(g.message) + '</b></div>'; }).join("");
    return '<div class="bz-grid3">' +
      '<div class="bz-card"><h2>Топология моделей</h2><p>Двойник — карта локальных моделей, не один bank.</p><div class="bz-listline"><span>моделей</span><b>' + (t.models || []).length + '</b></div><div class="bz-listline"><span>интерфейсов</span><b>' + (t.interfaces || []).length + '</b></div><div class="bz-listline"><span>групп</span><b>' + (t.groups || []).length + '</b></div><div class="bz-listline"><span>пробелов</span><b>' + (t.gaps || []).length + '</b></div><div class="bz-listline"><span>дайджест</span><b>' + esc(short(t.digest, 24)) + '</b></div></div>' +
      '<div class="bz-card"><h2>План</h2><p>Собрать можно только разрешённые группы.</p><div class="bz-listline"><span>assemble</span><b>' + esc((t.plan.assemble || []).join(", ") || "—") + '</b></div><div class="bz-listline"><span>blocked</span><b>' + esc((t.plan.blocked || []).join(", ") || "—") + '</b></div><div class="bz-listline"><span>compare</span><b>' + esc((t.plan.compare || []).join(", ") || "—") + '</b></div><div class="bz-listline"><span>unmodeled</span><b>' + (t.unmodeled || []).length + '</b></div></div>' +
      '<div class="bz-card"><h2>Действие</h2><p>Bundle — манифест для Стенда, не уравнения.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bz-btn bz-btn-accent" data-act="export-topology" type="button">Топология JSON</button><button class="bz-btn" data-act="export-topology-md" type="button">Топология MD</button><button class="bz-btn" data-act="export-bundle" type="button">Bundle JSON</button><button class="bz-btn" data-act="export-bundle-md" type="button">Bundle MD</button></div></div>' +
      '</div>' +
      '<div class="bz-card" style="margin-top:14px"><h2>Модели</h2><div class="bz-table-wrap"><table class="bz-table" style="min-width:760px"><thead><tr><th>Модель / члены</th><th>MR</th><th>узлы</th><th>требования</th><th>входы / выходы</th></tr></thead><tbody>' + (models || '<tr><td colspan="5">Моделей нет: проблемы пока сосуществуют.</td></tr>') + '</tbody></table></div></div>' +
      '<div class="bz-grid3" style="margin-top:14px">' + (groups || '<div class="bz-empty">Групп нет.</div>') + '</div>' +
      '<div class="bz-grid2" style="margin-top:14px"><div class="bz-card"><h2>Интерфейсы</h2>' + (ints || '<span class="bz-t-sub">Совместимых интерфейсов нет.</span>') + '</div><div class="bz-card"><h2>Пробелы</h2>' + (gaps || '<span class="bz-t-sub">Пробелов нет.</span>') + '</div></div>';
  }
  function renderReality() {
    var e = eprpData();
    $("#reality-count").textContent = (e.assertions || []).length;
    $$("#reality-tabs .bz-tab").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.realityTab === S.realityTab ? "true" : "false"); });
    var html = S.realityTab === "assertions" ? renderAssertions() : S.realityTab === "evidence" ? renderEvidence() : S.realityTab === "relations" ? renderRelations() : S.realityTab === "lenses" ? renderLenses() : S.realityTab === "positions" ? renderPositions() : S.realityTab === "ensemble" ? renderEnsemble() : S.realityTab === "readiness" ? renderReadiness() : S.realityTab === "discovery" ? renderDiscovery() : S.realityTab === "twin" ? renderTwin() : S.realityTab === "topology" ? renderTopology() : renderContext();
    $("#reality-content").innerHTML = html;
  }

  function readContextForm() {
    var prev = eprpData().context;
    var scope = {};
    P.CONTEXT_KINDS.forEach(function (k) {
      scope[k] = inputValue("ctx-" + k).split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    });
    return P.newContext({
      id: prev ? prev.id : undefined,
      enterprise: { name: inputValue("ctx-name"), industry: inputValue("ctx-industry"), description: inputValue("ctx-desc") },
      scope: scope,
      objectives: inputValue("ctx-objectives").split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean),
      constraints: inputValue("ctx-constraints").split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean),
      from: inputValue("ctx-from") || null, to: inputValue("ctx-to") || null,
      now: now()
    });
  }
  function readAssertionForm() {
    var mode = inputValue("ass-mode") || "unknown";
    var m = P.emptyPresence(mode);
    m.value = numberValue("ass-value");
    m.lower = numberValue("ass-lower");
    m.upper = numberValue("ass-upper");
    m.denominator = inputValue("ass-denominator");
    m.unit = inputValue("ass-unit");
    m.universe = inputValue("ass-universe");
    m.reason = inputValue("ass-reason");
    var ref = {};
    P.CONTEXT_KINDS.forEach(function (k) { var v = inputValue("ass-ctx-" + k); if (v) ref[k] = v; });
    if (!Object.keys(ref).length) ref.scope = "enterprise";
    return P.newAssertion({
      instanceId: inputValue("ass-instance"), statement: inputValue("ass-statement"),
      contextRef: ref, manifestation: m, status: inputValue("ass-status") || "hypothesized",
      confidence: numberValue("ass-confidence"), now: now()
    });
  }
  function readEvidenceForm() {
    return P.newEvidence({
      kind: inputValue("ev-kind"), title: inputValue("ev-title"),
      source: { title: inputValue("ev-title"), uri: inputValue("ev-uri") || null, documentRef: inputValue("ev-docref") || null },
      description: inputValue("ev-desc"), reliability: numberValue("ev-reliability"),
      relevance: numberValue("ev-relevance"), supports: selectedValues("ev-supports"),
      contradicts: selectedValues("ev-contradicts"), now: now()
    });
  }
  function readRelationForm() {
    return P.newRelation({
      type: inputValue("rel-type"), sourceId: inputValue("rel-source"), targetId: inputValue("rel-target"),
      strength: numberValue("rel-strength"), confidence: numberValue("rel-confidence"),
      epistemicStatus: inputValue("rel-status") || "hypothesized", mechanism: inputValue("rel-mechanism"),
      evidenceRefs: selectedValues("rel-evidence"), now: now()
    });
  }

  /* ---------------- aggregate ---------------- */
  function aggData() {
    if (!U.BasisAggregate) return null;
    var key = (S.basket.id || "") + "|" + (S.basket.updatedAt || "") + "|" + (S.basket.editSeq || 0) + "|" + (S.basket.instances || []).length + "|" + (S.basket.digest || "") + "|" + C.eprpDigestOfSources(S.basket);
    if (S.aggregate && S.aggKey === key) return S.aggregate;
    var r = U.BasisAggregate.analyze(S.basket, { now: now(), catalogIndex: S.index, registry: S.reg });
    S.aggKey = key;
    S.aggregate = r.ok ? r.aggregate : null;
    if (!r.ok) S.aggError = r.message || r.code;
    return S.aggregate;
  }
  function renderAggregate() {
    var a = aggData();
    if (!a) {
      $("#aggregate-content").innerHTML = '<div class="bz-empty">Агрегат не построен. ' + esc(S.aggError || "Нужны позиционированные экземпляры.") + '</div>';
      $("#agg-emergent").textContent = "—";
      return;
    }
    var coords = a.left.coordinates.coords, dims = a.left.dims || {};
    var dimRows = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"].map(function (d) {
      var c = coords[d] || { value: 0 }, v = c.value || 0;
      return '<div class="bz-listline"><span><b>' + esc(d) + '</b> · ' + esc((dims[d] && dims[d].max) != null ? Math.round(dims[d].max * 100) + "%" : "—") + '</span><b>' + (v ? Math.round(v * 100) + "%" : "—") + '</b></div>';
    }).join("");
    var structRows = G_STRUCT_ROWS(a);
    var famRows = Object.keys(a.right.families || {}).map(function (k) {
      var f = a.right.families[k];
      return '<div class="bz-listline"><span><b>' + esc(k) + '</b> · ' + esc(f.name) + '</span><b>' + f.reachable + '/' + f.total + (f.emergent ? ' · +' + f.emergent : '') + '</b></div>';
    }).join("");
    var emergent = (a.emergence.emergentTheories || []).slice(0, 12).map(function (id) {
      var t = (a.right.theories || []).filter(function (x) { return x.id === id; })[0] || {};
      return '<div class="bz-theory"><b>' + esc(id) + '</b><span>' + esc(t.name || "") + '</span></div>';
    }).join("");
    var rel = (a.emergence.relationalFeatures || []).map(function (x) { return '<span class="bz-chip">' + esc(x) + '</span>'; }).join(" ");
    var clusters = (a.structure.clusters || []).map(function (c) {
      return '<div class="bz-card"><div class="bz-eyebrow">' + esc(c.id) + ' · КЛАСТЕР</div><h2>' + esc(c.label || "—") + '</h2>' +
        '<p>' + esc(c.members.join(" · ")) + '</p>' +
        '<div class="bz-listline"><span>левое покрытие</span><b>' + c.leftCovered + '</b></div>' +
        '<div class="bz-listline"><span>правые теории</span><b>' + c.rightReachable + '</b></div>' +
        '<div class="bz-listline"><span>эмерджентные</span><b>' + c.emergent + '</b></div>' +
        '<div style="margin-top:8px;display:flex;gap:4px;flex-wrap:wrap">' + (c.families || []).map(function (f) { return '<span class="bz-chip">' + esc(f) + '</span>'; }).join("") + '</div></div>';
    }).join("");
    var matrix = (a.correspondence && a.correspondence.rows || []).map(function (r) {
      return '<tr><td><div class="bz-t-title">' + esc(r.id) + '</div><div class="bz-t-sub">' + esc(r.members.join(", ")) + '</div></td>' +
        (a.correspondence.families || []).map(function (f) {
          var c = r.cells[f] || { reachable: 0, total: 0, emergent: 0 };
          return '<td><b>' + c.reachable + '</b>/' + c.total + (c.emergent ? ' <span class="bz-chip">+' + c.emergent + '</span>' : '') + '</td>';
        }).join("") + '</tr>';
    }).join("");
    var p = a.emergence.profile || {};
    var weightRows = a.weights ? Object.keys(a.weights.aggregate || {}).map(function (k) {
      var x = a.weights.aggregate[k];
      return '<div class="bz-listline"><span>' + esc(k) + '</span><b>' + (x.mean == null ? "—" : x.mean) + ' · ' + x.known + '/' + (a.weights.members || []).length + '</b></div>';
    }).join("") : "";
    var blockRows = a.weighted && a.weighted.byBlock ? Object.keys(a.weighted.byBlock.groups || {}).map(function (k) {
      var g = a.weighted.byBlock.groups[k], imp = g.axes.importance || {};
      return '<div class="bz-listline"><span>' + esc(k) + '</span><b>' + (imp.mean == null ? "—" : imp.mean) + ' · ' + (g.members || []).length + '</b></div>';
    }).join("") : "";
    var html = '<div class="bz-grid3">' +
      '<div class="bz-card"><h2>Состав</h2><p>Агрегат, не очередь узлов.</p><div class="bz-metric"><b>' + (a.provenance.members || []).length + '</b><span>экземпляров</span></div><div class="bz-listline"><span>природа</span><b>' + esc(U.BasisAggregate.nature(a)) + '</b></div><div class="bz-listline"><span>кластеров</span><b>' + (a.structure.clusters || []).length + '</b></div><div class="bz-listline"><span>левых координат</span><b>' + a.left.coordinates.covered + '/' + a.left.coordinates.total + '</b></div><div class="bz-listline"><span>правых теорий</span><b>' + a.right.reachable + '</b></div><div class="bz-listline"><span>эмерджентных</span><b>' + a.right.emergent + '</b></div>' + (weightRows ? '<div class="bz-eyebrow" style="margin-top:10px">ВЕСА · БЕЗ СВЁРТКИ</div>' + weightRows + (blockRows ? '<div class="bz-eyebrow" style="margin-top:10px">ПО БЛОКАМ · ВАЖНОСТЬ</div>' + blockRows : '') : '') + '</div>' +
      '<div class="bz-card"><h2>Левый базис</h2><p>PRB + структурные координаты агрегата.</p><div class="bz-metric"><b>' + a.left.coordinates.covered + '/' + a.left.coordinates.total + '</b><span>покрыто</span></div>' + dimRows + '</div>' +
      '<div class="bz-card"><h2>Правый базис</h2><p>UFKB: теории и семейства.</p><div class="bz-metric"><b>' + a.right.reachable + '</b><span>достижимо</span></div>' + famRows + '</div>' +
      '</div>' +
      '<div class="bz-grid2" style="margin-top:14px"><div class="bz-card"><h2>Эмерджентность</h2><p>Не сумма: что появляется только у агрегата.</p>' +
      Object.keys(p).map(function (k) { return '<div class="bz-listline"><span>' + esc(k) + '</span><b>' + p[k] + '</b></div>'; }).join("") +
      '<div class="bz-listline"><span>реляционные признаки</span><b>' + (a.emergence.relationalFeatures || []).length + '</b></div><div style="margin-top:8px">' + (rel || '<span class="bz-t-sub">нет</span>') + '</div>' +
      (a.right.emergent === 0 ? '<div class="bz-callout" style="margin-top:10px"><b>Ноль здесь — не ошибка.</b> Каждая достижимая теория уже имеет носителя в одном узле. Реляционные признаки и кластеры всё равно показывают агрегатную структуру; эмерджентная теория появится, когда требования теории покрываются только объединением разных узлов.</div>' : '') +
      '<div class="bz-eyebrow" style="margin-top:12px">ЭМЕРДЖЕНТНЫЕ ТЕОРИИ</div>' + (emergent || '<div class="bz-empty">Ни одна теория не требует объединения измерений двух разных узлов.</div>') + '</div>' +
      '<div class="bz-card"><h2>Структура</h2><p>Гиперграф, комплекс, матроид, пучок.</p>' + structRows + '</div></div>' +
      '<div class="bz-card" style="margin-top:14px"><h2>Кластеры</h2><p>Формальные понятия: экстент × интент. Кластеры пересекаются — это не раздел, а решётка.</p><div class="bz-grid3">' + (clusters || '<div class="bz-empty">Кластеров нет.</div>') + '</div></div>' +
      '<div class="bz-card" style="margin-top:14px"><h2>Соответствие · кластер × семейство</h2><p>Агрегатный уровень, не сумма узловых пар.</p><div class="bz-table-wrap"><table class="bz-table" style="min-width:760px"><thead><tr><th>Ряд</th>' + (a.correspondence.families || []).map(function (f) { return '<th>' + esc(f) + '</th>'; }).join("") + '</tr></thead><tbody>' + matrix + '</tbody></table></div></div>' +
      '<div class="bz-card" style="margin-top:14px"><h2>Действие</h2><p>Агрегат — отдельный контракт. Он не подменяет базис и не меняет узлы Атласа.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bz-btn bz-btn-accent" data-act="export-aggregate" type="button">Экспорт агрегата</button><button class="bz-btn" data-act="export-aggregate-md" type="button">Markdown</button><button class="bz-btn" data-act="send-to-atlas" type="button">В Атлас с агрегатом</button></div></div>';
    $("#aggregate-content").innerHTML = html;
    $("#agg-emergent").textContent = a.right.emergent;
  }
  function G_STRUCT_ROWS(a) {
    var s = a.structure || {}, g = s.graph || {}, sp = s.simplicial || {}, m = s.matroid || {}, sh = s.sheaf || {};
    return '<div class="bz-listline"><span>гиперграф</span><b>' + (g.nodes || []).length + ' узлов · ' + (g.edges || []).length + ' связей</b></div>' +
      '<div class="bz-listline"><span>компоненты</span><b>' + (s.components || []).length + '</b></div>' +
      '<div class="bz-listline"><span>симплициальный комплекс</span><b>V' + sp.vertices + ' · E' + sp.edges + ' · T' + sp.triangles + '</b></div>' +
      '<div class="bz-listline"><span>Бетти B0/B1/B2</span><b>' + (sp.betti || []).join(' / ') + '</b></div>' +
      '<div class="bz-listline"><span>Эйлер</span><b>' + sp.euler + '</b></div>' +
      '<div class="bz-listline"><span>матроид · ранг</span><b>' + m.rank + ' · базис ' + (m.basis || []).length + ' · избыточных ' + m.redundant + '</b></div>' +
      '<div class="bz-listline"><span>замыкание</span><b>' + (m.closurePct != null ? Math.round(m.closurePct * 100) + '%' : '—') + '</b></div>' +
      '<div class="bz-listline"><span>пучок H0/H1</span><b>' + sh.h0 + ' / ' + sh.h1 + '</b></div>' +
      '<div class="bz-listline"><span>глобальное сечение</span><b>' + (sh.globalSection ? 'есть' : 'нет') + ' · обструкций ' + ((sh.obstructions || []).length) + '</b></div>' +
      '<div class="bz-listline"><span>копредел</span><b>' + (s.colimit ? (s.colimit.components + ' комп. · ' + s.colimit.clusters + ' кластеров') : '—') + '</b></div>' +
      '<div class="bz-listline"><span>замыкание требований · fixed points</span><b>' + (a.correspondence && a.correspondence.requirementClosure ? a.correspondence.requirementClosure.fixedPoints.length : '—') + '</b></div>';
  }

  /* ---------------- registries ---------------- */
  function renderRegistries() {
    var r = S.reg || {}, prb = r.prb || {}, ufkb = r.ufkb || {};
    var cards = [
      { n: "PRB", t: "Problem Reality Basis", d: "16 категорий, 8 измерений, 2 трансверсали.", v: Object.keys(prb.categories16_map || {}).length + " категорий" },
      { n: "GRAMMAR", t: "Problem Grammar", d: "Исполнимые правила типизации и запреты.", v: ((prb.typing_rules_executable || prb.typing_rules || []).length) + " правил" },
      { n: "UFKB", t: "Universal Formal Knowledge Basis", d: "Семьи теорий, уровни Клира, паспорта.", v: (ufkb.theories || []).length + " теорий" },
      { n: "PATTERNS", t: "Formal Pattern Registry", d: "Предикаты, запреты, теории, вопросы.", v: (r.patterns || []).length + " паттернов" },
      { n: "ALIGNMENT", t: "Alignment Registry", d: "20 L1-соответствий, 7 критериев, 6 несовместимостей.", v: (r.alignment_L1 || []).length + " соответствий" },
      { n: "OPERATORS", t: "Operator Registry", d: "ОП-1…ОП-7 и операторы корзины.", v: (r.tools || []).length + " операторов" }
    ];
    var html = '<div class="bz-grid3">' + cards.map(function (c) { return '<div class="bz-card"><div class="bz-eyebrow">' + esc(c.n) + '</div><h2>' + esc(c.t) + '</h2><p>' + esc(c.d) + '</p><div class="bz-metric"><b style="font-size:22px">' + esc(c.v) + '</b></div></div>'; }).join("") + '</div>' +
      '<div class="bz-card" style="margin-top:14px"><h2>Что корзина добавляет</h2><p>Шесть реестров уже есть в ОП-0.3. Корзина добавляет седьмой слой — Alignment Registry экземпляров.</p><div class="bz-listline"><span>PRB Registry</span><b>dual_basis_registry_v02.json → prb</b></div><div class="bz-listline"><span>Problem Grammar</span><b>OPE.validate + G-*</b></div><div class="bz-listline"><span>UFKB Registry</span><b>70 теорий</b></div><div class="bz-listline"><span>Formal Patterns</span><b>27 паттернов</b></div><div class="bz-listline"><span>Alignment Registry</span><b>instance.positioning + links + scores</b></div><div class="bz-listline"><span>Operator Registry</span><b>ОП-1…ОП-7 + add/reject/defer/request-data/seal/export</b></div></div>' +
      '<div class="bz-callout" style="margin-top:14px"><b>Инвариант.</b> Корзина не меняет канонические узлы. Она хранит ссылку, снимок паспорта и свои оценки.</div>';
    $("#registries-content").innerHTML = html;
  }

  /* ---------------- rejections ---------------- */
  function renderRejections() {
    var rows = S.basket.rejections || [];
    if (!rows.length) { $("#rejections-content").innerHTML = '<div class="bz-empty">Отклонений нет. Это не значит, что соседи закрыты: проверьте фронтир в корзине.</div>'; return; }
    var html = '<div class="bz-table-wrap"><table class="bz-table" style="min-width:760px"><thead><tr><th>Узел</th><th>Причина</th><th>От</th><th>Дата</th><th>Статус</th><th></th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><td><div class="bz-t-title">' + esc(r.nodeLabel || r.nodeId) + '</div><div class="bz-t-sub">' + esc(r.nodeId) + '</div></td><td>' + esc(r.reason) + '</td><td>' + esc(r.fromInstanceId) + '</td><td class="bz-t-sub">' + esc(r.at || "—") + '</td><td><span class="bz-chip">' + esc(r.state || "rejected") + '</span></td><td>' + (r.state !== "reconsidered" ? '<button class="bz-btn" data-act="reconsider" data-id="' + esc(r.id) + '" type="button">Пересмотреть</button>' : '<span class="bz-t-sub">история</span>') + '</td></tr>'; }).join("") + '</tbody></table></div>';
    $("#rejections-content").innerHTML = html;
  }

  /* ---------------- modals ---------------- */
  function openModal(html, mount) {
    $("#modal-root").innerHTML = '<div class="bz-modal-back" data-close-backdrop="1"><div class="bz-modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    document.body.style.overflow = "hidden";
    if (mount) mount();
  }
  function closeModal() { $("#modal-root").innerHTML = ""; document.body.style.overflow = ""; }
  function openScoreModal(inst) {
    var draft = {};
    C.AXES.forEach(function (a) { draft[a] = { value: inst.scores[a] ? inst.scores[a].value : null, basis: inst.scores[a] ? inst.scores[a].basis : "" }; });
    var rows = C.AXES.map(function (a) {
      var meta = C.AXIS_META[a];
      return '<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;gap:10px"><b style="font-size:12px">' + esc(meta[S.lang] || a) + '</b><span style="color:var(--bz-dim);font-size:10px">' + esc(meta.question) + '</span></div>' +
        '<div style="display:flex;gap:4px;margin:6px 0">' + [0, 1, 2, 3, 4, 5].map(function (v) { return '<button class="bz-dot-btn" data-score-axis="' + esc(a) + '" data-score-value="' + v + '" type="button">' + v + '</button>'; }).join("") + '<button class="bz-dot-btn" data-score-axis="' + esc(a) + '" data-score-value="null" type="button" style="width:28px">?</button></div>' +
        '<input class="bz-input" data-score-basis="' + esc(a) + '" placeholder="Основание (обязательно для 4–5)" value="' + esc(draft[a].basis || "") + '"/></div>';
    }).join("");
    openModal('<div class="bz-eyebrow">ВЕКТОР · 8 ОСЕЙ</div><h2>' + esc(inst.title) + '</h2><p>Оценки не сворачиваются в один балл. Для 4–5 нужно основание.</p>' + rows +
      '<div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Отмена</button><button class="bz-btn bz-btn-accent" id="score-save" type="button">Сохранить</button></div>',
      function () {
        $$("[data-score-axis]").forEach(function (b) {
          var a = b.dataset.scoreAxis, v = b.dataset.scoreValue === "null" ? null : Number(b.dataset.scoreValue);
          if (draft[a].value === v) b.dataset.on = "1";
          b.addEventListener("click", function () {
            draft[a].value = v;
            $$('[data-score-axis="' + a + '"]').forEach(function (x) { x.dataset.on = x === b ? "1" : "0"; });
          });
        });
        $("#score-save").addEventListener("click", function () {
          $$("[data-score-basis]").forEach(function (inp) { draft[inp.dataset.scoreBasis].basis = inp.value; });
          var sr = C.setScores(S.basket, inst.id, draft, { now: now(), actor: "engineer" });
          if (!sr.ok) { toast(sr.message || sr.code, "error"); return; }
          closeModal(); refresh(); toast(sr.changed.length ? "Оценки сохранены." : "Оценки не изменились.");
        });
      });
  }
  function openReasonModal(title, hint, cb) {
    openModal('<div class="bz-eyebrow">РЕШЕНИЕ</div><h2>' + esc(title) + '</h2><p>' + esc(hint) + '</p><label class="bz-label" for="reason-text">Причина</label><textarea class="bz-textarea" id="reason-text"></textarea><div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Отмена</button><button class="bz-btn bz-btn-accent" id="reason-ok" type="button">Сохранить</button></div>',
      function () { $("#reason-ok").addEventListener("click", function () { var v = $("#reason-text").value.trim(); if (!v) { toast("Причина обязательна.", "error"); return; } closeModal(); cb(v); }); });
  }
  function openRequirementModal() {
    var next = "REQ-" + ("00" + ((S.basket.requirements || []).length + 1)).slice(-3);
    openModal('<div class="bz-eyebrow">ТРАССИРОВКА</div><h2>Новое требование</h2><p>Требование связывает экземпляр с ТЗ и моделью.</p><label class="bz-label" for="req-id">ID</label><input class="bz-input" id="req-id" value="' + esc(next) + '"/><label class="bz-label" for="req-text">Текст</label><textarea class="bz-textarea" id="req-text"></textarea><label class="bz-label" for="req-src">Источник</label><input class="bz-input" id="req-src" placeholder="TZ §…"/><label class="bz-label" for="req-prio">Приоритет</label><select class="bz-select" id="req-prio" style="width:100%"><option value="must">must</option><option value="should" selected>should</option><option value="could">could</option></select><div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Отмена</button><button class="bz-btn bz-btn-accent" id="req-save" type="button">Добавить</button></div>',
      function () { $("#req-save").addEventListener("click", function () { var text = $("#req-text").value.trim(); if (!text) { toast("Текст обязателен.", "error"); return; } var req = C.newRequirement({ id: $("#req-id").value.trim() || next, text: text, source: $("#req-src").value.trim(), priority: $("#req-prio").value, now: now() }); var r = C.addRequirement(S.basket, req, { now: now(), actor: "engineer" }); if (!r.ok) { toast(r.message, "error"); return; } if (S.selected) C.linkRequirement(S.basket, S.selected, r.requirement.id, { now: now(), actor: "engineer" }); closeModal(); refresh(); toast("Требование добавлено."); }); });
  }
  function openPortModal(inst) {
    openModal('<div class="bz-eyebrow">ПОРТ</div><h2>Новый порт</h2><p>Порт — типизированный вход, выход, управление или ограничение.</p><div class="bz-modal-grid"><div><label class="bz-label" for="port-dir">Направление</label><select class="bz-select" id="port-dir" style="width:100%">' + C.PORT_DIRECTIONS.map(function (d) { return '<option value="' + d + '">' + d + '</option>'; }).join("") + '</select></div><div><label class="bz-label" for="port-scale">Шкала</label><select class="bz-select" id="port-scale" style="width:100%"><option value="numeric">numeric</option><option value="ordinal">ordinal</option><option value="binary">binary</option></select></div><div><label class="bz-label" for="port-name">Имя</label><input class="bz-input" id="port-name"/></div><div><label class="bz-label" for="port-symbol">Символ</label><input class="bz-input" id="port-symbol"/></div><div><label class="bz-label" for="port-unit">Единица</label><input class="bz-input" id="port-unit" placeholder="MW, MWh, EUR/MWh, 1"/></div><div><label class="bz-label" for="port-op">Ограничение: op</label><input class="bz-input" id="port-op" placeholder="&lt;=, &gt;=, ="/></div><div><label class="bz-label" for="port-value">Ограничение: value</label><input class="bz-input" id="port-value" type="number"/></div><div><label class="bz-label" for="port-bounds">Управление: bounds</label><input class="bz-input" id="port-bounds" placeholder="0, 100"/></div></div><div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Отмена</button><button class="bz-btn bz-btn-accent" id="port-save" type="button">Добавить</button></div>',
      function () { $("#port-save").addEventListener("click", function () { var dir = $("#port-dir").value; var bv = $("#port-bounds").value.split(",").map(function (x) { return Number(x.trim()); }); var bounds = bv.length === 2 && isFinite(bv[0]) && isFinite(bv[1]) ? bv : null; var port = C.newPort({ direction: dir, name: $("#port-name").value, symbol: $("#port-symbol").value, unit: $("#port-unit").value, scale: $("#port-scale").value, op: $("#port-op").value, value: $("#port-value").value === "" ? null : Number($("#port-value").value), bounds: bounds }); var r = C.addPort(S.basket, inst.id, port, { now: now(), actor: "engineer" }); if (!r.ok) { toast(r.message, "error"); return; } closeModal(); refresh(); toast("Порт добавлен."); }); });
  }
  function openEvidenceModal(inst) {
    openModal('<div class="bz-eyebrow">ДОКАЗАТЕЛЬСТВО</div><h2>Импорт доказательства</h2><p>Сертификат Солвера должен иметь дайджест и подтверждение. Без него МР-3 недостижим.</p><textarea class="bz-textarea" id="ev-json" style="min-height:220px;font-family:var(--bz-mono);font-size:10px" placeholder="Вставьте u3ve.solver.report/1.0 или u3ve.basis.evidence/1.0"></textarea><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="bz-btn" id="ev-file" type="button">Из файла</button><button class="bz-btn" id="ev-local" type="button">Из браузера</button></div><div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Отмена</button><button class="bz-btn bz-btn-accent" id="ev-apply" type="button">Применить</button></div>',
      function () {
        $("#ev-apply").addEventListener("click", function () { var r = EX.importEvidenceText(S.basket, inst.id, $("#ev-json").value, { now: now() }); if (!r.ok) { toast(r.message || r.code, "error"); return; } closeModal(); refresh(); toast("Доказательство принято."); });
        $("#ev-file").addEventListener("click", function () { $("#file-evidence").click(); });
        $("#ev-local").addEventListener("click", function () { var r = EX.importLocalEvidence(S.basket, inst.id, { now: now() }); if (!r.ok) { toast(r.message || r.code, "error"); return; } closeModal(); refresh(); toast("Доказательство принято."); });
      });
  }
  function csv(v) { return String(v || "").split(/[,\n;]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function critLine(list, field) { return (list || []).map(function (x) { if (field === "ports") return [x.symbol || x.id, x.unit || "", x.direction || ""].filter(Boolean).join("|"); if (field === "scores") return (x.axis || x.id) + (x.min != null ? ">=" + x.min : "") + (x.max != null ? "<=" + x.max : ""); return x.id || x.symbol || ""; }).join(", "); }
  function openBasisModal(basisId) {
    if (!PZ) { toast("Модуль позиционирования не загружен.", "error"); return; }
    var existing = basisId ? C.findCreatedBasis(S.basket, basisId) : null;
    var selected = C.selectEnsemble(S.basket, {}).selected || [];
    var base = existing;
    if (!base) {
      if (!selected.length) { toast("Сначала выберите экземпляры в корзине.", "error"); return; }
      var d = PZ.derive(S.basket, selected, { now: now() });
      if (!d.ok) { toast(d.message || d.code, "error"); return; }
      base = d.basis;
    }
    var def = base.definition || {};
    var statuses = C.STATES.map(function (s) { return '<label class="bz-check"><input type="checkbox" data-basis-status="' + esc(s) + '"' + ((def.statuses || []).indexOf(s) >= 0 ? " checked" : "") + '/> <span>' + esc(s) + '</span></label>'; }).join("");
    var mrs = C.MR.map(function (m) { return '<option value="' + esc(m) + '"' + (def.minMR === m ? " selected" : "") + '>' + esc(m) + '</option>'; }).join("");
    openModal('<div class="bz-eyebrow">СОЗИДАЕМЫЙ БАЗИС · ' + (existing ? "ВЕРСИЯ " + esc(existing.version) : "НОВЫЙ") + '</div><h2>' + esc(existing ? existing.name : "Базис из текущего отбора") + '</h2><p>Критерии задают, что значит «внутри базиса». Теории, паттерны и контекст по умолчанию необязательны: они описывают аппарат, а не членство. Изменение критериев создаёт новую версию.</p>' +
      '<label class="bz-label" for="basis-name">Название</label><input class="bz-input" id="basis-name" value="' + esc(base.name || "") + '"/>' +
      '<label class="bz-label" for="basis-purpose">Назначение</label><textarea class="bz-textarea" id="basis-purpose" style="min-height:54px">' + esc(base.purpose || "") + '</textarea>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="basis-dims">Измерения · через запятую</label><input class="bz-input" id="basis-dims" value="' + esc(critLine(def.dimensions)) + '" placeholder="D1, D2, D5"/></div><div><label class="bz-label" for="basis-minmr">Минимальный MR</label><select class="bz-select" id="basis-minmr" style="width:100%">' + mrs + '</select></div></div>' +
      '<div class="bz-grid2" style="gap:10px"><div><label class="bz-label" for="basis-theories">Теории · необязательные</label><input class="bz-input" id="basis-theories" value="' + esc(critLine(def.theories)) + '" placeholder="T-..."/></div><div><label class="bz-label" for="basis-patterns">Паттерны · необязательные</label><input class="bz-input" id="basis-patterns" value="' + esc(critLine(def.patterns)) + '" placeholder="P-..."/></div></div>' +
      '<label class="bz-label" for="basis-features">Признаки · обязательные, через запятую</label><input class="bz-input" id="basis-features" value="' + esc(critLine(def.features)) + '"/>' +
      '<label class="bz-label" for="basis-context">Контекст · необязательные виды</label><input class="bz-input" id="basis-context" value="' + esc(critLine(def.contextKinds)) + '" placeholder="departments, assets"/>' +
      '<label class="bz-label" for="basis-ports">Порты · symbol|unit|direction, через запятую</label><input class="bz-input" id="basis-ports" value="' + esc(critLine(def.ports, "ports")) + '"/>' +
      '<label class="bz-label" for="basis-scores">Оценки · ось>=n или ось<=n, через запятую</label><input class="bz-input" id="basis-scores" value="' + esc(critLine(def.scores, "scores")) + '" placeholder="importance>=4, dataCompleteness<=2"/>' +
      '<div class="bz-label" style="margin-top:8px">Статусы, которые входят в базис</div><div style="display:flex;gap:10px;flex-wrap:wrap">' + statuses + '</div>' +
      '<div class="bz-t-sub" style="margin-top:8px">Сид: ' + esc((base.seed && base.seed.instanceIds || []).join(", ") || "—") + '. Сид фиксирует происхождение; критерии можно менять.</div>' +
      '<div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Отмена</button><button class="bz-btn bz-btn-accent" id="basis-save" type="button">' + (existing ? "Сохранить версию" : "Создать базис") + '</button></div>',
      function () {
        $("#basis-save").addEventListener("click", function () {
          var name = $("#basis-name").value.trim();
          if (!name) { toast("Название обязательно.", "error"); return; }
          var statuses = $$("[data-basis-status]").filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.basisStatus; });
          var ports = csv($("#basis-ports").value).map(function (x) { var p = x.split("|"); return { symbol: p[0] || "", unit: p[1] || "", direction: p[2] || "", required: true }; });
          var scores = csv($("#basis-scores").value).map(function (x) {
            var m = x.match(/^([A-Za-z]+)\s*(>=|<=)?\s*([0-9.]+)?$/);
            if (!m) return null;
            return { axis: m[1], min: m[2] === ">=" && m[3] ? Number(m[3]) : null, max: m[2] === "<=" && m[3] ? Number(m[3]) : null, required: true };
          }).filter(Boolean);
          var definition = {
            dimensions: csv($("#basis-dims").value).map(function (id) { return { id: id, threshold: 0.3, required: true }; }),
            theories: csv($("#basis-theories").value).map(function (id) { return { id: id, required: false }; }),
            patterns: csv($("#basis-patterns").value).map(function (id) { return { id: id, required: false }; }),
            features: csv($("#basis-features").value).map(function (id) { return { id: id, required: true }; }),
            contextKinds: csv($("#basis-context").value).map(function (id) { return { id: id, required: false }; }),
            ports: ports, scores: scores, minMR: $("#basis-minmr").value,
            statuses: statuses.length ? statuses : ["in-basket"]
          };
          if (existing) {
            var ur = C.updateCreatedBasis(S.basket, existing.id, { name: name, purpose: $("#basis-purpose").value.trim(), definition: definition }, { now: now(), actor: "engineer" });
            if (!ur.ok) { toast(ur.message || ur.code, "error"); return; }
            closeModal(); refresh(); toast("Базис обновлён: версия " + ur.basis.version + ".");
          } else {
            var nr = PZ.newBasis({ name: name, purpose: $("#basis-purpose").value.trim(), seed: { instanceIds: selected }, definition: definition, origin: "engineer", now: now() });
            if (!nr.ok) { toast(nr.message || nr.code, "error"); return; }
            var ar = C.addCreatedBasis(S.basket, nr.basis, { now: now(), actor: "engineer" });
            if (!ar.ok) { toast(ar.message || ar.code, "error"); return; }
            closeModal(); refresh(); toast("Базис создан: " + nr.basis.id + ".");
          }
        });
      });
  }
  function confirmDialog(msg, cb) {
    openModal('<div class="bz-eyebrow">ПОДТВЕРЖДЕНИЕ</div><h2>Вы уверены?</h2><p>' + esc(msg) + '</p><div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Отмена</button><button class="bz-btn bz-btn-danger" id="confirm-ok" type="button">Да</button></div>',
      function () { $("#confirm-ok").addEventListener("click", function () { closeModal(); cb(); }); });
  }

  /* ---------------- actions ---------------- */
  function exportBy(kind) {
    if (kind === "basis") { EX.exportBasket(S.basket, S.store); return; }
    if (kind === "portfolio") { EX.exportPortfolio(S.basket); return; }
    if (kind === "aggregate") { var ar = EX.exportAggregate(S.basket); if (!ar.ok) toast(ar.message || ar.code, "error"); return; }
    if (kind === "aggregate-md") { var am = EX.exportAggregateMarkdown(S.basket); if (!am.ok) toast(am.message || am.code, "error"); return; }
    if (kind === "positions") { var ep = EX.exportPositions(S.basket); if (!ep.ok) toast(ep.message || ep.code, "error"); return; }
    if (kind === "positions-md") { var epm = EX.exportPositionsMarkdown(S.basket); if (!epm.ok) toast(epm.message || epm.code, "error"); return; }
    if (kind === "created-bases") { var ecb = EX.exportCreatedBases(S.basket); if (!ecb.ok) toast(ecb.message || ecb.code, "error"); return; }
    var inst = S.selected ? findInst(S.selected) : null;
    if (!inst) { toast("Выберите экземпляр.", "error"); return; }
    if (kind === "brief") EX.exportBrief(S.basket, inst);
    if (kind === "markdown") EX.exportMarkdown(S.basket, inst);
  }
  function doSeal() {
    if (S.basket.status === "sealed") {
      openReasonModal("Распечатать базис", "Печать фиксирует ревизию. Распечатывание — явный акт с причиной.", function (reason) {
        var r = C.unsealBasket(S.basket, reason, { now: now(), actor: "engineer" });
        if (!r.ok) { toast(r.message, "error"); return; }
        S.basket = r.basket; refresh(); toast("Базис распечатан.");
      });
      return;
    }
    var r = C.sealBasket(S.basket, { now: now(), actor: "engineer", catalogIndex: S.index });
    if (!r.ok) { toast("Печать заблокирована: " + (r.gates || []).filter(function (g) { return g.state === "fail"; }).map(function (g) { return g.id; }).join(", "), "error"); return; }
    S.basket = r.basket; refresh(); toast("Базис запечатан. Ревизия " + S.basket.revision + ".");
  }
  function doFindNeighbours(inst) {
    var node = nodeById(inst.canonical.nodeId);
    if (!node) { toast("Узел не найден.", "error"); return; }
    inst.neighbourCandidates = C.neighbourCandidates(node, S.catalog, { limit: 12 });
    inst.neighboursExploredAt = now();
    refresh(); toast("Найдено соседей: " + inst.neighbourCandidates.length + ".");
  }
  function doNeighbour(inst, nodeId, state) {
    if (state === "add") { addNeighbour(nodeId); return; }
    var label = (inst.neighbourCandidates || []).filter(function (c) { return c.nodeId === nodeId; })[0];
    openReasonModal(state + " · " + (label ? label.label : nodeId), "Отклонение, отсрочка и запрос данных требуют причины. Она сохранится в реестре.", function (reason) {
      var r = C.setNeighbourDecision(S.basket, inst.id, nodeId, state, reason, { now: now(), actor: "engineer", nodeLabel: label ? label.label : nodeId });
      if (!r.ok) { toast(r.message, "error"); return; }
      refresh(); toast("Решение сохранено.");
    });
  }
  function doSaveRecord(inst) {
    try {
      var rec = JSON.parse($("#rec-json").value);
      inst.record = rec;
      var pos = U.OPE.position(rec, S.reg);
      inst.positioning = O.compact(pos);
      inst.unitEvidence = UN ? (function () { var c = UN.coverage(rec); return { schema: c.schema, filled: c.filled, skipped: c.missing.length }; })() : null;
      refresh();
      toast("Запись пересчитана.");
    } catch (e) { toast("JSON не разобран: " + e.message, "error"); }
  }
  function doReposition(inst) {
    var node = nodeById(inst.canonical.nodeId);
    if (!node) { toast("Узел не найден.", "error"); return; }
    var r = O.applyToInstance(inst, node, S.reg);
    if (!r.ok) { toast(r.message, "error"); return; }
    refresh(); toast("Позиция пересобрана.");
  }
  function doCopyTZ(inst) {
    if (!inst.record) { toast("Записи нет.", "error"); return; }
    var pos = U.OPE.position(inst.record, S.reg);
    var r = EX.copy(U.OPE.toTZ(inst.record, pos));
    toast(r.ok ? "Фрагмент ТЗ скопирован." : "Не удалось скопировать.", r.ok ? "ok" : "error");
  }
  function doToggleReq(inst, reqId) {
    var linked = (inst.requirements || []).indexOf(reqId) >= 0;
    if (linked) { inst.requirements = inst.requirements.filter(function (x) { return x !== reqId; }); var req = (S.basket.requirements || []).filter(function (r) { return r.id === reqId; })[0]; if (req) req.instanceIds = (req.instanceIds || []).filter(function (x) { return x !== inst.id; }); refresh(); return; }
    var r = C.linkRequirement(S.basket, inst.id, reqId, { now: now(), actor: "engineer" });
    if (!r.ok) { toast(r.message, "error"); return; }
    refresh();
  }

  /* ---------------- events ---------------- */
  function bind() {
    document.addEventListener("click", function (e) {
      var nav = e.target.closest("[data-view]"); if (nav) { selectView(nav.dataset.view); return; }
      var rt = e.target.closest("[data-reality-tab]"); if (rt) { S.realityTab = rt.dataset.realityTab; renderReality(); return; }
      var node = e.target.closest("[data-node]"); if (node && !e.target.closest("[data-act]")) { selectNode(nodeById(node.dataset.node)); return; }
      var inst = e.target.closest("[data-inst]"); if (inst && !e.target.closest("[data-act]")) { selectInstance(inst.dataset.inst); return; }
      var tab = e.target.closest("[data-tab]"); if (tab) { S.tab = tab.dataset.tab; renderInspector(); return; }
      var exp = e.target.closest("[data-export]"); if (exp) { $("#bz-export-menu").hidden = true; exportBy(exp.dataset.export); return; }
      var back = e.target.closest("[data-close-backdrop]"); if (back && e.target === back) { closeModal(); return; }
      var close = e.target.closest("[data-close]"); if (close) { closeModal(); return; }
      var act = e.target.closest("[data-act]"); if (!act) return;
      var a = act.dataset.act, cur = S.selected ? findInst(S.selected) : null;
      if (a === "more") { S.catLimit += 120; renderCatalog(); return; }
      if (a === "add-node") { addNode(S.node); return; }
      if (a === "node-neighbours") { if (!S.node) return; var n = C.neighbourCandidates(S.node, S.catalog, { limit: 12 }); openModal('<div class="bz-eyebrow">СОСЕДИ УЗЛА</div><h2>' + esc(S.node.l) + '</h2><p>Кандидаты по блоку, тегам, рядам, паттернам и названию.</p>' + (n.map(function (x) { return '<div class="bz-listline"><span>' + esc(x.label) + '</span><b>' + esc(x.score) + '</b></div>'; }).join("") || '<div class="bz-empty">Нет кандидатов.</div>') + '<div class="bz-modal-actions"><button class="bz-btn" data-close="1" type="button">Закрыть</button></div>'); return; }
      if (a === "open-processor") { if (S.node) EX.openProcessor(S.node.i || S.node.nodeId); return; }
      if (a === "send-twin-atlas") { var sta = EX.sendTwinToAtlas(S.basket); if (!sta.ok) toast(sta.message || sta.code || "Не удалось передать двойника в Атлас.", "error"); else toast("Двойник передан в Атлас."); return; }
      if (a === "export-candidates") { var ec = EX.exportCandidates(S.basket); if (!ec.ok) toast(ec.message || ec.code || "Не удалось экспортировать кандидатов.", "error"); return; }
      if (a === "export-topology") { var etp = EX.exportTopology(S.basket); if (!etp.ok) toast(etp.message || etp.code || "Не удалось экспортировать топологию.", "error"); return; }
      if (a === "export-topology-md") { var etm = EX.exportTopologyMarkdown(S.basket); if (!etm.ok) toast(etm.message || etm.code || "Не удалось экспортировать топологию.", "error"); return; }
      if (a === "export-bundle") { var eb = EX.exportBundle(S.basket); if (!eb.ok) toast(eb.message || eb.code || "Не удалось экспортировать bundle.", "error"); return; }
      if (a === "export-bundle-md") { var ebm = EX.exportBundleMarkdown(S.basket); if (!ebm.ok) toast(ebm.message || ebm.code || "Не удалось экспортировать bundle.", "error"); return; }
      if (a === "export-twin") { var et = EX.exportTwin(S.basket); if (!et.ok) toast(et.message || et.code || "Не удалось экспортировать двойника.", "error"); return; }
      if (a === "export-twin-md") { var etm = EX.exportTwinMarkdown(S.basket); if (!etm.ok) toast(etm.message || etm.code || "Не удалось экспортировать Markdown.", "error"); return; }
      if (a === "export-weights") { var ew = EX.exportWeights(S.basket); if (!ew.ok) toast(ew.message || ew.code || "Не удалось экспортировать веса.", "error"); return; }
      if (a === "export-composition") { var ec = EX.exportComposition(S.basket); if (!ec.ok) toast(ec.message || ec.code || "Не удалось экспортировать композицию.", "error"); return; }
      if (a === "create-basis") { openBasisModal(null); return; }
      if (a === "edit-basis") { openBasisModal(act.dataset.id); return; }
      if (a === "delete-basis") { var bid = act.dataset.id; confirmDialog("Удалить созидаемый базис " + bid + "?", function () { var dr = C.removeCreatedBasis(S.basket, bid, { now: now(), actor: "engineer" }); if (!dr.ok) { toast(dr.message || dr.code, "error"); return; } refresh(); toast("Базис удалён."); }); return; }
      if (a === "export-created-basis") { var eob = EX.exportCreatedBasis(S.basket, act.dataset.id); if (!eob.ok) toast(eob.message || eob.code, "error"); return; }
      if (a === "export-positions") { var eop = EX.exportPositions(S.basket); if (!eop.ok) toast(eop.message || eop.code, "error"); return; }
      if (a === "export-positions-md") { var eopm = EX.exportPositionsMarkdown(S.basket); if (!eopm.ok) toast(eopm.message || eopm.code, "error"); return; }
      if (a === "export-created-bases") { var eob2 = EX.exportCreatedBases(S.basket); if (!eob2.ok) toast(eob2.message || eob2.code, "error"); return; }
      if (a === "score-modal" && cur) { openScoreModal(cur); return; }
      if (a === "save-summary" && cur) {
        var sr = C.updateInstance(S.basket, cur.id, {
          owner: $("#sum-owner").value,
          comment: $("#sum-comment").value,
          status: $("#sum-status").value,
          outOfScope: $("#sum-oos").checked,
          modelable: $("#sum-modelable").checked,
          modelableReason: $("#sum-reason").value
        }, { now: now(), actor: "engineer" });
        if (!sr.ok) { toast(sr.message || sr.code, "error"); return; }
        refresh();
        toast("Карточка сохранена.");
        return;
      }
      if (a === "remove-inst" && cur) { confirmDialog("Удалить экземпляр " + cur.id + "? Это действие попадёт в аудит.", function () { var r = C.removeInstance(S.basket, cur.id, { now: now(), actor: "engineer" }); if (!r.ok) { toast(r.message, "error"); return; } S.selected = null; refresh(); toast("Экземпляр удалён."); }); return; }
      if (a === "seal") { doSeal(); return; }
      if (a === "export-portfolio") { EX.exportPortfolio(S.basket); return; }
      if (a === "export-aggregate") { var ea = EX.exportAggregate(S.basket); if (!ea.ok) toast(ea.message || ea.code, "error"); return; }
      if (a === "export-aggregate-md") { var em = EX.exportAggregateMarkdown(S.basket); if (!em.ok) toast(em.message || em.code, "error"); return; }
      if (a === "export-eprp") { var ee = EX.exportEprp(S.basket); if (!ee.ok) toast(ee.message || ee.code, "error"); return; }
      if (a === "export-eprp-md") { var eem = EX.exportEprpMarkdown(S.basket); if (!eem.ok) toast(eem.message || eem.code, "error"); return; }
      if (a === "send-eprp-atlas") { var se = EX.sendEprpToAtlas(S.basket); toast(se.ok ? "EPRP передан в Атлас." : (se.message || "Не удалось открыть Атлас."), se.ok ? "ok" : "error"); return; }
      if (a === "import-eprp-atlas") {
        var ie = EX.importEprpFromAtlas(S.basket, { now: now(), actor: "engineer" });
        if (!ie.ok) { toast(ie.message || ie.code, "error"); return; }
        refresh();
        toast("EPRP из Атласа: утверждения +" + ie.added.assertions + ", доказательства +" + ie.added.evidence + ", связи +" + ie.added.relations + ", пропущено " + ie.skipped.length + ".");
        return;
      }
      if (a === "send-to-atlas") { var sa = EX.sendToAtlas(S.basket); toast(sa.ok ? "Портфель и агрегат переданы в Атлас." : (sa.message || "Не удалось открыть Атлас."), sa.ok ? "ok" : "error"); return; }
      if (a === "to-solver" && cur) { var r = EX.sendToSolver(S.basket, cur); toast(r.ok ? "Задача передана в Солвер." : (r.message || "Солвер недоступен."), r.ok ? "ok" : "error"); return; }
      if (a === "brief" && cur) { EX.exportBrief(S.basket, cur); return; }
      if (a === "find-neigh" && cur) { doFindNeighbours(cur); return; }
      if (a === "neigh" && cur) { doNeighbour(cur, act.dataset.node, act.dataset.state); return; }
      if (a === "disc-decide") {
        var cid = act.dataset.id, dec = act.dataset.decision;
        var apply = function (note) {
          var dr = C.setDiscoveryDecision(S.basket, cid, dec, note || "", { now: now(), actor: "engineer" });
          if (!dr.ok) { toast(dr.message || dr.code, "error"); return; }
          refresh(); toast("Решение по кандидату сохранено: " + dec + ".");
        };
        if (dec === "accepted") apply("");
        else openReasonModal("Кандидат " + cid, "Отклонение, отложение и запрос данных сохраняются с причиной.", apply);
        return;
      }
      if (a === "save-record" && cur) { doSaveRecord(cur); return; }
      if (a === "set-unit" && cur) {
        var sid = act.dataset.id;
        var input = $$("[data-unit-state]").filter(function (x) { return x.dataset.unitState === sid; })[0];
        var ur = C.setRecordUnit(S.basket, cur.id, sid, input ? input.value : "", { now: now(), actor: "engineer" });
        if (!ur.ok) { toast(ur.message || ur.code, "error"); return; }
        try { cur.positioning = O.compact(U.OPE.position(cur.record, S.reg)); } catch (e) { toast("Единица записана, но позиция не пересчитана: " + (e && e.message || e), "error"); return; }
        refresh();
        toast("Единица записана: " + ur.unit + ".");
        return;
      }
      if (a === "reposition" && cur) { doReposition(cur); return; }
      if (a === "copy-tz" && cur) { doCopyTZ(cur); return; }
      if (a === "gap-accept" && cur) { C.setGapDecision(S.basket, cur.id, act.dataset.key, "accepted", "Принято инженером.", { now: now() }); refresh(); return; }
      if (a === "ddd-decide" && cur) { C.setContradictionDecision(S.basket, cur.id, act.dataset.id, act.dataset.decision, "", { now: now() }); refresh(); return; }
      if (a === "save-context") {
        var ctx = readContextForm();
        var cr = C.setEprpContext(S.basket, ctx, { now: now(), actor: "engineer" });
        if (!cr.ok) { toast(cr.message || cr.code, "error"); return; }
        var sr = refresh();
        if (sr && !sr.ok) { toast("Контекст обновлён в памяти, но хранилище отказало: " + (sr.message || sr.code) + ". Экспортируйте базис.", "error"); return; }
        toast("Контекст сохранён.");
        return;
      }
      if (a === "add-assertion") { var aa = readAssertionForm(); var ar = C.addAssertion(S.basket, aa, { now: now(), actor: "engineer" }); if (!ar.ok) { toast(ar.message || ar.code, "error"); return; } refresh(); toast("Утверждение добавлено."); return; }
      if (a === "del-assertion") { var aid = act.dataset.id; confirmDialog("Удалить утверждение " + aid + "?", function () { var dr = C.removeAssertion(S.basket, aid, { now: now(), actor: "engineer" }); if (!dr.ok) { toast(dr.message || dr.code, "error"); return; } refresh(); toast("Утверждение удалено."); }); return; }
      if (a === "add-evidence") { var ev = readEvidenceForm(); var er = C.addEvidence(S.basket, ev, { now: now(), actor: "engineer" }); if (!er.ok) { toast(er.message || er.code, "error"); return; } refresh(); toast("Доказательство добавлено."); return; }
      if (a === "del-evidence") { var eid = act.dataset.id; confirmDialog("Удалить доказательство " + eid + "?", function () { var der = C.removeEvidence(S.basket, eid, { now: now(), actor: "engineer" }); if (!der.ok) { toast(der.message || der.code, "error"); return; } refresh(); toast("Доказательство удалено."); }); return; }
      if (a === "add-relation") { var rr = readRelationForm(); var rr2 = C.addRelation(S.basket, rr, { now: now(), actor: "engineer" }); if (!rr2.ok) { toast(rr2.message || rr2.code, "error"); return; } refresh(); toast("Связь добавлена."); return; }
      if (a === "del-relation") { var rid = act.dataset.id; confirmDialog("Удалить связь " + rid + "?", function () { var drr = C.removeRelation(S.basket, rid, { now: now(), actor: "engineer" }); if (!drr.ok) { toast(drr.message || drr.code, "error"); return; } refresh(); toast("Связь удалена."); }); return; }
      if (a === "add-port" && cur) { openPortModal(cur); return; }
      if (a === "remove-port" && cur) { var rr = C.removePort(S.basket, cur.id, act.dataset.id, { now: now(), actor: "engineer" }); if (!rr.ok) { toast(rr.message, "error"); return; } refresh(); return; }
      if (a === "toggle-req" && cur) { doToggleReq(cur, act.dataset.req); return; }
      if (a === "add-req") { openRequirementModal(); return; }
      if (a === "open-atlas" && cur) { var oa = EX.openAtlas(cur.canonical.nodeId); if (!oa.ok) toast(oa.message || "Не удалось открыть Атлас", "error"); return; }
      if (a === "import-evidence" && cur) { openEvidenceModal(cur); return; }
      if (a === "import-local-evidence" && cur) { var ir = EX.importLocalEvidence(S.basket, cur.id, { now: now() }); if (!ir.ok) { toast(ir.message || ir.code, "error"); return; } refresh(); toast("Доказательство принято."); return; }
      if (a === "reconsider") { var rid = act.dataset.id; openReasonModal("Пересмотреть отклонение", "Вернуть узел во фронтир. История сохранится.", function (reason) { var rr = C.reconsiderRejection(S.basket, rid, { now: now(), actor: "engineer", reason: reason }); if (!rr.ok) { toast(rr.message, "error"); return; } refresh(); toast("Отклонение пересмотрено."); }); return; }
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });
    $("#cat-q").addEventListener("input", function (e) { clearTimeout(S._qT); S._qT = setTimeout(function () { S.q = e.target.value; S.catLimit = 120; renderCatalog(); }, 120); });
    $("#cat-block").addEventListener("change", function (e) { S.block = e.target.value; S.catLimit = 120; renderCatalog(); });
    $("#cat-layer").addEventListener("change", function (e) { S.layer = e.target.value; S.catLimit = 120; renderCatalog(); });
    $("#cat-math").addEventListener("change", function (e) { S.math = e.target.checked; renderCatalog(); });
    $("#cat-series").addEventListener("change", function (e) { S.series = e.target.checked; renderCatalog(); });
    $("#basket-sort").addEventListener("change", function (e) { S.sort = e.target.value; renderBasket(); });
    $("#basket-pareto").addEventListener("change", function (e) { S.pareto = e.target.checked; renderBasket(); });
    $("#basket-status").addEventListener("change", function (e) { S.status = e.target.value; renderBasket(); });
    $("#bz-save").addEventListener("click", function () { var r = S.store.save(S.basket); toast(r.ok ? "Сохранено (" + Math.round((r.bytes || 0) / 1024) + " КБ)." : (r.message || "Ошибка сохранения."), r.ok ? "ok" : "error"); });
    $("#bz-export").addEventListener("click", function (e) { e.stopPropagation(); var m = $("#bz-export-menu"); m.hidden = !m.hidden; $("#bz-export").setAttribute("aria-expanded", m.hidden ? "false" : "true"); });
    $("#bz-import").addEventListener("click", function () { $("#file-import").click(); });
    $("#bz-import-atlas").addEventListener("click", function () {
      var r = EX.importFromAtlas(S.basket, { catalogIndex: S.index, now: now() });
      if (!r.ok) { toast(r.message || r.code, "error"); return; }
      refresh(); toast("Из Атласа: +" + r.added.length + ", пропущено " + r.skipped.length + ".");
    });
    $("#bz-seal").addEventListener("click", doSeal);
    $("#bz-lang").addEventListener("change", function (e) { setLang(e.target.value); });
    $("#file-import").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      EX.readFile(f, function (r) {
        if (!r.ok) { toast(r.message, "error"); return; }
        var parsed = null; try { parsed = JSON.parse(r.text); } catch (e) {}
        if (parsed && parsed.schema === C.PORTFOLIO_SCHEMA) {
          var pi = C.importPortfolio(S.basket, parsed, { catalogIndex: S.index, now: now() });
          if (!pi.ok) { toast(pi.message || pi.code, "error"); return; }
          refresh();
          toast("Портфель импортирован: +" + pi.added.length + ", пропущено " + pi.skipped.length + ".");
          return;
        }
        if (parsed && parsed.schema === C.EPRP_HANDOFF_SCHEMA) {
          var ei = C.importEprpHandoff(S.basket, parsed, { now: now() });
          if (!ei.ok) { toast(ei.message || ei.code, "error"); return; }
          refresh();
          toast("EPRP принят: утверждения +" + ei.added.assertions + ", доказательства +" + ei.added.evidence + ", связи +" + ei.added.relations + ", пропущено " + ei.skipped.length + ".");
          return;
        }
        var imp = S.store.importText(r.text);
        if (!imp.ok) { toast(imp.message || imp.code, "error"); return; }
        S.basket = imp.basket; S.selected = activeInstances()[0] ? activeInstances()[0].id : null; refresh(); toast("Базис импортирован.");
      });
      e.target.value = "";
    });
    $("#file-evidence").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0]; if (!f || !S.selected) return;
      EX.readFile(f, function (r) { if (!r.ok) { toast(r.message, "error"); return; } var imp = EX.importEvidenceText(S.basket, S.selected, r.text, { now: now() }); if (!imp.ok) { toast(imp.message || imp.code, "error"); return; } closeModal(); refresh(); toast("Доказательство принято."); });
      e.target.value = "";
    });
    document.addEventListener("click", function (e) { if (!e.target.closest("#bz-export") && !e.target.closest("#bz-export-menu")) { var m = $("#bz-export-menu"); if (m) m.hidden = true; } });
  }

  /* ---------------- boot ---------------- */
  function afterCatalog() {
    S.reg = U.BasisRegistryData || null;
    var saved = S.store.load();
    if (saved.ok) S.basket = saved.basket;
    else {
      var demo = DM.build(S.catalog, S.reg, { now: now() });
      if (demo.ok) S.basket = demo.basket;
    }
    if (!S.basket) S.basket = C.newBasket({ id: "basis-1", title: "Новый базис", org: "", now: now() });
    S.selected = activeInstances()[0] ? activeInstances()[0].id : null;
    var fromAtlas = new URLSearchParams(global.location.search || "").get("from") === "atlas";
    if (fromAtlas) {
      var back = EX.importFromAtlas(S.basket, { catalogIndex: S.index, now: now() });
      if (!back.ok) back = EX.importEprpFromAtlas(S.basket, { now: now() });
      if (back.ok) {
        var added = Array.isArray(back.added) ? back.added.length : (back.added ? Object.keys(back.added).reduce(function (n, k) { return n + (back.added[k] || 0); }, 0) : 0);
        toast("Из Атласа: +" + added + ", пропущено " + (back.skipped || []).length + ".");
      } else toast(back.message || back.code, "error");
    }
    if (!S.node && S.catalog.length) S.node = S.catalog.filter(function (n) { return (n.i || n.nodeId) !== "ROOT"; })[0] || S.catalog[0];
    S.eval = C.evaluateBasket(S.basket, { catalogIndex: S.index });
    Object.keys(S.eval.perInstance || {}).forEach(function (id) { var inst = findInst(id); if (inst) inst.gates = S.eval.perInstance[id]; });
    S.gates = S.eval.items || [];
    applyI18n();
    updateHeader();
    selectView("cat");
    if (!fromAtlas) toast(saved.ok ? "Базис загружен из браузера." : "Демо-базис: 3 узла, 3 блока, МР-2.");
  }
  function boot() {
    S.store = ST.create({});
    try { S.lang = localStorage.getItem("u3ve.basis.lang") || "ru"; } catch (e) { S.lang = "ru"; }
    $("#bz-lang").value = S.lang;
    bind();
    A.load(U.BasisCatalogData).then(function (data) { S.catalog = data.nodes || []; S.index = A.index(S.catalog); afterCatalog(); }).catch(function (err) { S.catalog = U.BasisCatalogFallback || []; S.index = A.index(S.catalog); toast("Каталог сжат: используется 3-узловой резерв. " + (err && err.message || ""), "error"); afterCatalog(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
 })(typeof window !== "undefined" ? window : globalThis);

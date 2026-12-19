/* U3VE data panel: upload, URL, live stream and dataset inspection.
   The panel is a thin host UI over U3VE.DataCore, U3VE.Streams and U3VE.App. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var state = { dataset: null, datasets: [], stream: null, tab: "upload" };

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function T(k, v) { return U.T ? U.T(k, v) : k; }
  function fmt(v, d) { return isFinite(v) ? Number(v).toFixed(d == null ? 1 : d) : "—"; }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function addI18n() {
    if (!U.I18N || !U.I18N.add) return;
    U.I18N.add("en", {
      "data.open": "Data", "data.title": "Data fabric", "data.lead": "Upload a table, connect a URL or stream observations. The stand detects the time axis, units and quality, then scales the real series.",
      "data.upload": "Upload", "data.url": "URL", "data.stream": "Stream", "data.drop": "Drop CSV, JSON or NDJSON here, or choose files",
      "data.load": "Load as model", "data.bind": "Bind to current model", "data.exportCsv": "Export CSV", "data.exportJson": "Export dataset", "data.exportPackage": "Data Package",
      "data.quality": "Quality", "data.points": "points", "data.fields": "fields", "data.series": "series", "data.noDataset": "No dataset selected.",
      "data.parsed": "Dataset parsed", "data.error": "Data error", "data.connect": "Connect", "data.disconnect": "Disconnect", "data.live": "live",
      "data.stopped": "stopped", "data.urlPlaceholder": "https://…/data.csv or /api/series", "data.streamUrl": "wss://… or https://…/events",
      "data.format": "Format", "data.transport": "Transport", "data.interval": "Poll interval, ms", "data.topic": "MQTT topic", "data.close": "Close",
      "data.bindHint": "The first numeric series is overlaid on the current model; units are converted when dimensions match."
    });
    U.I18N.add("ru", {
      "data.open": "Данные", "data.title": "Фабрика данных", "data.lead": "Загрузите таблицу, подключите URL или поток наблюдений. Стенд сам определит время, единицы и качество, затем отмасштабирует реальные ряды.",
      "data.upload": "Загрузка", "data.url": "URL", "data.stream": "Поток", "data.drop": "Перетащите CSV, JSON или NDJSON сюда или выберите файлы",
      "data.load": "Загрузить как модель", "data.bind": "Привязать к текущей модели", "data.exportCsv": "Экспорт CSV", "data.exportJson": "Экспорт датасета", "data.exportPackage": "Data Package",
      "data.quality": "Качество", "data.points": "точек", "data.fields": "полей", "data.series": "рядов", "data.noDataset": "Датасет не выбран.",
      "data.parsed": "Датасет разобран", "data.error": "Ошибка данных", "data.connect": "Подключить", "data.disconnect": "Отключить", "data.live": "live",
      "data.stopped": "остановлен", "data.urlPlaceholder": "https://…/data.csv или /api/series", "data.streamUrl": "wss://… или https://…/events",
      "data.format": "Формат", "data.transport": "Транспорт", "data.interval": "Интервал опроса, мс", "data.topic": "MQTT-топик", "data.close": "Закрыть",
      "data.bindHint": "Первый числовой ряд накладывается на текущую модель; единицы конвертируются при совпадении размерности."
    });
  }

  function modalHTML() {
    return '<div class="modal data-modal" id="data-modal" aria-hidden="true">' +
      '<div class="modal-scrim" data-data-close></div>' +
      '<div class="modal-card data-modal-card" role="dialog" aria-modal="true" aria-labelledby="data-title">' +
      '<div class="modal-head"><div><div class="eyebrow">U3VE · DATA FABRIC</div><h2 id="data-title">' + esc(T("data.title")) + '</h2></div>' +
      '<button class="btn ghost" data-data-close aria-label="' + esc(T("data.close")) + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="data-lead">' + esc(T("data.lead")) + '</p>' +
      '<div class="data-tabs" role="tablist" aria-label="' + esc(T("data.title")) + '">' +
      '<button class="btn ghost active" data-data-tab="upload" role="tab" aria-selected="true" aria-controls="data-pane-upload" tabindex="0">' + esc(T("data.upload")) + '</button>' +
      '<button class="btn ghost" data-data-tab="url" role="tab" aria-selected="false" aria-controls="data-pane-url" tabindex="-1">' + esc(T("data.url")) + '</button>' +
      '<button class="btn ghost" data-data-tab="stream" role="tab" aria-selected="false" aria-controls="data-pane-stream" tabindex="-1">' + esc(T("data.stream")) + '</button>' +
      '</div>' +
      '<section data-data-pane="upload" id="data-pane-upload" role="tabpanel">' +
      '<label class="data-drop" id="data-drop"><span>' + esc(T("data.drop")) + '</span><input type="file" id="data-file" multiple accept=".csv,.tsv,.txt,.json,.ndjson,.jsonl,text/csv,application/json"></label>' +
      '<div class="data-file-list" id="data-file-list"></div>' +
      '</section>' +
      '<section data-data-pane="url" id="data-pane-url" role="tabpanel" hidden>' +
      '<div class="data-form"><input id="data-url" type="url" placeholder="' + esc(T("data.urlPlaceholder")) + '"><select id="data-format"><option value="">auto</option><option value="csv">CSV</option><option value="json">JSON</option><option value="ndjson">NDJSON</option></select><button class="btn primary" id="data-url-load">' + esc(T("data.load")) + '</button></div>' +
      '</section>' +
      '<section data-data-pane="stream" id="data-pane-stream" role="tabpanel" hidden>' +
      '<div class="data-form"><select id="data-transport"><option value="sse">SSE</option><option value="websocket">WebSocket</option><option value="polling">Polling</option><option value="mqtt">MQTT (adapter)</option></select><input id="data-stream-url" type="text" placeholder="' + esc(T("data.streamUrl")) + '"><button class="btn primary" id="data-stream-connect">' + esc(T("data.connect")) + '</button><button class="btn ghost" id="data-stream-stop">' + esc(T("data.disconnect")) + '</button></div>' +
      '<div class="data-form small"><label>' + esc(T("data.interval")) + ' <input id="data-interval" type="number" min="500" step="500" value="5000"></label><label>' + esc(T("data.topic")) + ' <input id="data-topic" type="text" placeholder="plant/rotterdam/load"></label></div>' +
      '<div class="data-stream-status" id="data-stream-status" role="status" aria-live="polite">—</div>' +
      '</section>' +
      '<div id="data-summary" class="data-summary" aria-live="polite"></div>' +
      '<div class="data-panel-actions"><button class="btn primary" id="data-load-model" disabled>' + esc(T("data.load")) + '</button><button class="btn" id="data-bind-model" disabled title="' + esc(T("data.bindHint")) + '">' + esc(T("data.bind")) + '</button><button class="btn ghost" id="data-export-csv" disabled>' + esc(T("data.exportCsv")) + '</button><button class="btn ghost" id="data-export-json" disabled>' + esc(T("data.exportJson")) + '</button><button class="btn ghost" id="data-export-package" disabled>' + esc(T("data.exportPackage")) + '</button><button class="btn ghost" id="data-export-jsonld" disabled>JSON-LD</button></div>' +
      '</div></div></div>';
  }

  function preview(ds) {
    var s = (ds.series || [])[0];
    if (!s || !s.points || !s.points.length) return "";
    var vals = s.points.map(function (p) { return p.v; }).filter(isFinite);
    if (!vals.length) return "";
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals), span = max - min || 1;
    var d = "";
    s.points.forEach(function (p, i) {
      var x = 8 + i / Math.max(1, s.points.length - 1) * 584;
      var y = 90 - (p.v - min) / span * 70;
      d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1) + " ";
    });
    return '<svg viewBox="0 0 600 100" preserveAspectRatio="none" class="data-preview-svg" role="img" aria-label="data preview"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  }

  function fmtStep(ms) {
    if (ms == null || !isFinite(ms)) return "";
    if (ms < 1000) return Math.round(ms) + " ms";
    if (ms < 60000) return +(ms / 1000).toFixed(2) + " s";
    if (ms < 3600000) return +(ms / 60000).toFixed(2) + " min";
    if (ms < 86400000) return +(ms / 3600000).toFixed(2) + " h";
    return +(ms / 86400000).toFixed(2) + " d";
  }

  function renderSummary() {
    var host = $("#data-summary"); if (!host) return;
    var ds = state.dataset;
    if (!ds) { host.innerHTML = '<div class="data-empty">' + esc(T("data.noDataset")) + "</div>"; return; }
    var q = ds.quality || (U.DataCore ? U.DataCore.quality(ds) : null);
    var fields = ds.fields || [];
    var series = ds.series || [];
    var units = q && q.units ? q.units : [];
    var rows = [
      '<div class="data-summary-head"><div><div class="eyebrow">' + esc(ds.id) + '</div><h3>' + esc(ds.title) + '</h3></div><span class="tag ' + (q && q.score >= 80 ? "green" : "warm") + '">' + esc(T("data.quality")) + " " + (q ? q.score : "—") + '</span></div>',
      '<div class="data-kpis"><span><b>' + (q ? q.points : series.length) + "</b> " + esc(T("data.points")) + '</span><span><b>' + series.length + "</b> " + esc(T("data.series")) + '</span><span><b>' + fields.length + "</b> " + esc(T("data.fields")) + '</span><span><b>' + (units.join(" / ") || "—") + "</b></span></div>",
      '<div class="data-preview">' + preview(ds) + '</div>',
      '<div class="data-units">' + series.map(function (s) { return '<span class="tag">' + esc(s.label) + (s.unit ? " · " + esc(s.unit) : "") + "</span>"; }).join("") + "</div>"
    ];
    if (q && q.issues && q.issues.length) rows.push('<div class="data-issues">' + q.issues.map(function (i) { return '<span class="tag ' + (i.severity === "warn" ? "warm" : "dim") + '">' + esc(i.code) + " · " + i.count + "</span>"; }).join("") + "</div>");
    var validation = ds.validation || (U.DataCore && U.DataCore.validate ? U.DataCore.validate(ds) : null);
    if (validation && (validation.errors.length || validation.warnings.length)) {
      var findings = validation.errors.concat(validation.warnings).slice(0, 4);
      rows.push('<div class="data-issues">' + findings.map(function (f) { return '<span class="tag warm" title="' + esc(f.path || "") + '">' + esc(f.code) + '</span>'; }).join("") + '</div>');
    }
    if (ds.temporal && ds.temporal.kind === "time" && ds.temporal.start) {
      rows.push('<div class="data-range">' + esc(U.Ontology.formatTime(ds.temporal.start)) + " → " + esc(U.Ontology.formatTime(ds.temporal.end)) + " · " + esc(fmtStep(ds.temporal.resolution) || "") + "</div>");
    }
    host.innerHTML = rows.join("");
    ["data-load-model", "data-bind-model", "data-export-csv", "data-export-json", "data-export-package", "data-export-jsonld"].forEach(function (id) {
      var b = $("#" + id); if (b) b.disabled = false;
    });
  }

  function setDataset(ds) {
    state.dataset = ds;
    if (ds && U.DataCore && U.DataCore.validate) ds.validation = U.DataCore.validate(ds);
    if (ds && (!state.datasets.length || state.datasets[state.datasets.length - 1].id !== ds.id)) state.datasets.push(ds);
    renderSummary();
    if (U.App && U.App.toast) U.App.toast(T("data.parsed") + " · " + ds.title);
  }

  function parseFile(file) {
    return new Promise(function (resolve, reject) {
      if (file.size > 50 * 1024 * 1024) { reject(new Error("File is larger than 50 MB")); return; }
      var r = new FileReader();
      r.onload = function () {
        try { resolve(U.DataCore.fromAny(String(r.result), { title: file.name, source: { kind: "upload", provider: "Local file", mode: "snapshot" } })); }
        catch (e) { reject(e); }
      };
      r.onerror = function () { reject(new Error("Could not read " + file.name)); };
      r.readAsText(file);
    });
  }

  function bind() {
    if (!$("#data-modal")) {
      var host = document.createElement("div");
      host.innerHTML = modalHTML();
      document.body.appendChild(host.firstChild);
    }
    var btn = $("#btn-data");
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.textContent = T("data.open");
      btn.addEventListener("click", function () { open(); });
    }
    var modal = $("#data-modal");
    if (modal && !modal.dataset.bound) {
      modal.dataset.bound = "1";
      modal.addEventListener("click", function (e) {
        if (e.target.closest("[data-data-close]")) { close(); return; }
        var tab = e.target.closest("[data-data-tab]");
        if (tab) { showTab(tab.getAttribute("data-data-tab")); return; }
      });
      modal.addEventListener("keydown", function (e) {
        var tab = e.target.closest && e.target.closest("[data-data-tab]");
        if (!tab) return;
        var tabs = Array.prototype.slice.call(modal.querySelectorAll("[data-data-tab]"));
        var at = tabs.indexOf(tab), next = null;
        if (e.key === "ArrowRight") next = tabs[(at + 1) % tabs.length];
        else if (e.key === "ArrowLeft") next = tabs[(at - 1 + tabs.length) % tabs.length];
        else if (e.key === "Home") next = tabs[0];
        else if (e.key === "End") next = tabs[tabs.length - 1];
        if (!next) return;
        e.preventDefault(); showTab(next.getAttribute("data-data-tab")); next.focus();
      });
      $("#data-file").addEventListener("change", function (e) { handleFiles(e.target.files); });
      var drop = $("#data-drop");
      ["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
      ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
      drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files); });
      $("#data-url-load").addEventListener("click", function () {
        var url = $("#data-url").value.trim(); if (!url) return;
        try {
          var parsed = new URL(url, location.href);
          if (!/^https?:$/.test(parsed.protocol)) throw new Error("Only http(s) URLs are supported");
        } catch (e) { error(e); return; }
        U.DataCore.fromURL(url, { format: $("#data-format").value || undefined }).then(setDataset).catch(function (e) { error(e); });
      });
      $("#data-stream-connect").addEventListener("click", function () {
        var cfg = {
          transport: $("#data-transport").value,
          url: $("#data-stream-url").value.trim(),
          interval: Number($("#data-interval").value) || 5000,
          topic: $("#data-topic").value.trim(),
          title: "Live stream"
        };
        if (!cfg.url) { error(new Error("Stream URL is required")); return; }
        try {
          if (!/^(wss?|https?):/i.test(cfg.url) && cfg.url.charAt(0) !== "/") throw new Error("Stream URL must use ws, wss, http, https or a same-origin path");
          if (U.App && U.App.connectStream) state.stream = U.App.connectStream(cfg);
          else if (U.Streams) state.stream = U.Streams.open(cfg);
          if (state.stream && state.stream.on) {
            state.stream.on("status", function (st) {
              var text = (st.transport || cfg.transport) + " · " + (st.state || "?") + (st.count != null ? " · " + st.count + " " + T("data.points") : "");
              if (st.error) text += " · " + st.error;
              status(text);
            });
            state.stream.on("error", function (e) { error(e); });
          }
          var current = state.stream && state.stream.status ? state.stream.status() : null;
          status(current ? current.transport + " · " + current.state : "connecting…");
        } catch (e) { error(e); }
      });
      $("#data-stream-stop").addEventListener("click", function () {
        if (U.App && U.App.disconnectStream) U.App.disconnectStream();
        else if (state.stream) state.stream.stop();
        state.stream = null; status(T("data.stopped"));
      });
      $("#data-load-model").addEventListener("click", function () {
        if (!state.dataset) return;
        try { if (U.App && U.App.loadDataset) U.App.loadDataset(state.dataset, {}); close(); } catch (e) { error(e); }
      });
      $("#data-bind-model").addEventListener("click", function () {
        if (!state.dataset) return;
        try {
          var s = (state.dataset.series || [])[0];
          if (U.App && U.App.bindDataset) U.App.bindDataset(state.dataset, { series: s && s.id, mode: "overlay" });
          close();
        } catch (e) { error(e); }
      });
      $("#data-export-csv").addEventListener("click", function () { if (state.dataset) download((state.dataset.id || "dataset") + ".csv", U.DataCore.toCSV(state.dataset, { bom: true }), "text/csv;charset=utf-8"); });
      $("#data-export-json").addEventListener("click", function () { if (state.dataset) download((state.dataset.id || "dataset") + ".json", JSON.stringify(state.dataset, null, 2), "application/json"); });
      $("#data-export-package").addEventListener("click", function () { if (state.dataset) download((state.dataset.id || "dataset") + ".datapackage.json", JSON.stringify(U.DataCore.toDataPackage(state.dataset), null, 2), "application/json"); });
      $("#data-export-jsonld").addEventListener("click", function () { if (state.dataset && U.DataCore.toJSONLD) download((state.dataset.id || "dataset") + ".jsonld", JSON.stringify(U.DataCore.toJSONLD(state.dataset), null, 2), "application/ld+json"); });
    }
  }

  function appendFileRow(list, html) {
    if (!list) return;
    var row = document.createElement("div");
    row.innerHTML = html;
    list.appendChild(row.firstChild);
  }
  function handleFiles(files) {
    if (!files || !files.length) return;
    if (files.length > 10) { error(new Error("Select at most 10 files at a time")); return; }
    var list = $("#data-file-list"); if (list) list.innerHTML = "";
    Promise.all(Array.prototype.slice.call(files).map(function (f) {
      return parseFile(f).then(function (ds) {
        appendFileRow(list, '<div class="data-file-row"><b>' + esc(f.name) + '</b><span>' + esc(ds.title) + " · " + (ds.quality ? ds.quality.points : 0) + " " + esc(T("data.points")) + '</span><button class="btn ghost" data-pick="' + esc(ds.id) + '">' + esc(T("data.load")) + '</button></div>');
        return ds;
      }).catch(function (e) { appendFileRow(list, '<div class="data-file-row error"><b>' + esc(f.name) + '</b><span>' + esc(e.message) + '</span></div>'); return null; });
    })).then(function (all) {
      var good = all.filter(Boolean);
      if (good.length) setDataset(good[good.length - 1]);
      if (list) list.querySelectorAll("[data-pick]").forEach(function (b) {
        b.addEventListener("click", function () {
          var ds = state.datasets.filter(function (d) { return d.id === b.getAttribute("data-pick"); })[0];
          if (ds) setDataset(ds);
        });
      });
    });
  }

  function showTab(name) {
    state.tab = name || "upload";
    document.querySelectorAll("[data-data-tab]").forEach(function (b) {
      var on = b.getAttribute("data-data-tab") === state.tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
    document.querySelectorAll("[data-data-pane]").forEach(function (p) { p.hidden = p.getAttribute("data-data-pane") !== state.tab; });
  }
  function status(text) { var el = $("#data-stream-status"); if (el) el.textContent = text; }
  function error(e) { if (U.App && U.App.toast) U.App.toast(T("data.error") + ": " + (e && e.message ? e.message : e)); }
  function open() {
    var m = $("#data-modal"); if (!m) return;
    m.classList.add("open"); m.setAttribute("aria-hidden", "false");
    showTab(state.tab);
    renderSummary();
    if (U.A11y) U.A11y.trap(m, { onClose: close, initial: m.querySelector("[data-data-tab].active") });
  }
  function close() {
    var m = $("#data-modal"); if (!m) return;
    if (U.A11y) U.A11y.release(m);
    m.classList.remove("open"); m.setAttribute("aria-hidden", "true");
  }
  function init() {
    addI18n();
    if (U.I18N && U.I18N.apply) U.I18N.apply(document);
    bind();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  U.DataPanel = { open: open, close: close, setDataset: setDataset, init: init, state: state };
})(window);

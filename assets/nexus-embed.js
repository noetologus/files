/* Mountable Nexus editor (v31 §3.1; v32.4 interactive engine; v32.5 industrial).

   Renders a materialized Nexus model into any container and reports edits. It
   never touches the journal: every gesture becomes an editEvent, the shell maps
   it through U.NexusEditMap and appends the op. That keeps the adapter contract
   testable and stops a UI gesture from mutating the IR directly.

   v32.5:
   - drag is 1:1 with the cursor at any zoom: the offset is taken from the
     START position of the box, never from the already-moved one (that made the
     node run ahead of the pointer by a growing factor);
   - a light engineering canvas with a grid; white cards with a domain-coloured
     header, the type, 1–2 engineering parameters with units;
   - ports are coloured, labelled (.nx-port-label), inputs on the left edge,
     outputs/bidirectional on the right, 24 px apart; the card grows with them;
   - clicking a port arms it (pulsing ring + rubber band to the cursor), marks
     every valid target port (green, larger) and dims the incompatible ones;
   - edges are cubic Béziers in the domain colour with an arrow head and a
     hover title; the Netcongestie overlay colours them by load fraction. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var doc = global.document;
  var NS = "http://www.w3.org/2000/svg";
  var DRAG_PX = 3, NODE_W = 190, NODE_H = 62;
  var HEAD_H = 22, PORT_STEP = 24, PARAM_LINE = 13, PAD_TOP = 4;
  var VIEW_W = 820, VIEW_H = 460;
  var DOMAIN_COLOR = { electrical: "#2563eb", heat: "#ea580c", fuel: "#d97706", gas: "#d97706", signal: "#7c3aed", storage: "#059669" };
  var DOMAIN_SHORT = { electrical: "elec", heat: "heat", fuel: "fuel", signal: "signal" };
  var state = { container: null, opts: null, model: null, pending: null, selected: null, suppressClick: false,
    mounted: false, view: { x: 0, y: 0, w: VIEW_W, h: VIEW_H }, drag: null, note: null,
    boxes: {}, lines: [], suppressClick: false };

  function svg(tag, attrs) {
    var n = doc.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function pos(id) {
    var p = (state.opts.presentation || {})[id];
    return p ? { x: p.x, y: p.y } : null;
  }
  /* client pixels -> SVG viewBox units, 1:1 at any zoom */
  function boardPoint(board, ev) {
    var m = board.getScreenCTM && board.getScreenCTM();
    if (m && m.inverse) {
      var pt = board.createSVGPoint();
      pt.x = ev.clientX; pt.y = ev.clientY;
      var u = pt.matrixTransform(m.inverse());
      return { x: u.x, y: u.y };
    }
    var r = board.getBoundingClientRect(), k = state.view.w / (r.width || 1);
    return { x: state.view.x + (ev.clientX - r.left) * k, y: state.view.y + (ev.clientY - r.top) * k };
  }
  function componentBox(c, i) {
    var p = pos(c.id);
    return { x: p ? p.x : 40 + (i % 4) * 210, y: p ? p.y : 40 + Math.floor(i / 4) * 150 };
  }
  function readOnly() { return !!(state.opts && state.opts.readOnly); }
  function emit(event) {
    if (readOnly()) { note("read-only view: edits are disabled here", true); return; }
    if (state.opts.onEdit) state.opts.onEdit(event);
  }
  function note(text, bad) {
    state.note = { text: String(text == null ? "" : text), bad: !!bad };
    var n = state.container && state.container.querySelector(".nx-embed-note");
    if (!n) return;
    n.textContent = state.note.text;
    n.className = "nx-embed-note" + (bad ? " bad" : "");
  }
  function defaultNote() {
    return readOnly() ? "read-only" : "click a palette type, then two ports to connect";
  }
  function connectionsOf(id) {
    var model = state.model || {};
    return (model.connections || []).filter(function (e) {
      return e && e.from && e.to && (e.from.component === id || e.to.component === id);
    });
  }
  function portOf(c, portId) {
    return U.NexusOntology && c && U.NexusOntology.portOf ? U.NexusOntology.portOf(c, portId) : null;
  }
  function domainColor(domain) { return DOMAIN_COLOR[domain] || "#2563eb"; }

  /* The 1–2 parameters the card shows: number first, with its unit. */
  function cardParams(c) {
    var type = (U.NexusOntology && U.NexusOntology.types && U.NexusOntology.types[c.type]) || { params: {} };
    var out = [];
    Object.keys(type.params || {}).forEach(function (k) {
      if (out.length >= 2) return;
      var prm = type.params[k], v = c.params ? c.params[k] : null;
      if (v == null || v === "" || prm.unit === "text") return;
      var unit = prm.unit && prm.unit !== "p.u." ? " " + prm.unit : "";
      out.push(String(prm.label || k).slice(0, 14) + ": " + String(v).slice(0, 8) + unit);
    });
    return out;
  }
  /* Card geometry: height grows with the port rows and the parameter lines. */
  function nodeLayout(c, i) {
    var box = componentBox(c, i);
    var ports = U.NexusOntology ? U.NexusOntology.portsOf(c) : [];
    var left = [], right = [];
    ports.forEach(function (p) {
      var side = (p.sign < 0 && p.kind !== "bus") ? "left" : "right";
      (side === "left" ? left : right).push(p);
    });
    var params = cardParams(c);
    var top = HEAD_H + 10 + params.length * PARAM_LINE;
    var rows = Math.max(left.length, right.length, 1);
    var h = top + rows * PORT_STEP + PAD_TOP;
    var slot = {};
    left.forEach(function (p, k) { slot[p.id] = { side: "left", cx: 6, cy: top + k * PORT_STEP + 8 }; });
    right.forEach(function (p, k) { slot[p.id] = { side: "right", cx: NODE_W - 6, cy: top + k * PORT_STEP + 8 }; });
    return { x: box.x, y: box.y, w: NODE_W, h: h, params: params, ports: ports, slot: slot };
  }
  function portPoint(cid, portId) {
    var lay = state.layouts && state.layouts[cid];
    if (!lay) return null;
    var s = lay.slot[portId];
    return s ? { x: lay.x + s.cx, y: lay.y + s.cy } : null;
  }
  function fitView() {
    var model = state.model || { components: [] };
    var lays = (model.components || []).map(function (c, i) { return nodeLayout(c, i); });
    if (!lays.length) { state.view = { x: 0, y: 0, w: VIEW_W, h: VIEW_H }; return; }
    var minX = Math.min.apply(null, lays.map(function (b) { return b.x; }));
    var minY = Math.min.apply(null, lays.map(function (b) { return b.y; }));
    var maxX = Math.max.apply(null, lays.map(function (b) { return b.x + b.w; }));
    var maxY = Math.max.apply(null, lays.map(function (b) { return b.y + b.h; }));
    var pad = 30;
    state.view = { x: Math.max(0, minX - pad), y: Math.max(0, minY - pad),
      w: Math.max(200, maxX - minX + pad * 2), h: Math.max(160, maxY - minY + pad * 2) };
  }
  function zoomBy(factor) {
    var v = state.view;
    var cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    var w = Math.min(4000, Math.max(200, v.w * factor));
    var h = Math.min(3000, Math.max(160, v.h * factor));
    state.view = { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
    render();
  }
  /* Longest-path depth per component (sources left, loads right). */
  function relaxDepth(model, byId, depth) {
    var changed = false;
    (model.connections || []).forEach(function (e) {
      if (!e || !e.from || !e.to || !byId[e.from.component] || !byId[e.to.component]) return;
      var d = depth[e.from.component] + 1;
      if (d > depth[e.to.component]) { depth[e.to.component] = d; changed = true; }
    });
    return changed;
  }
  function depthOf(model, comps) {
    var byId = {}, depth = {};
    comps.forEach(function (c) { byId[c.id] = c; depth[c.id] = 0; });
    for (var pass = 0; pass < comps.length; pass++) if (!relaxDepth(model, byId, depth)) break;
    return depth;
  }
  /* Layer grid: one column per depth, wrap an over-tall layer, step >= the box. */
  function layerMoves(comps, depth) {
    var layers = {}, moves = [];
    comps.forEach(function (c) { var d = depth[c.id] || 0; (layers[d] = layers[d] || []).push(c); });
    var rows = Math.max(1, Math.floor((VIEW_H - 20) / (NODE_H + 40)));
    var col = 0;
    Object.keys(layers).map(Number).sort(function (a, b) { return a - b; }).forEach(function (d, li) {
      if (li > 0) col++;
      layers[d].forEach(function (c, i) {
        if (i > 0 && i % rows === 0) col++;
        moves.push({ id: c.id, x: Math.round(20 + col * (NODE_W + 50)),
          y: Math.round(20 + (i % rows) * (NODE_H + 60)) });
      });
    });
    return moves;
  }
  function tidy() {
    if (readOnly()) return;
    var model = state.model || { components: [], connections: [] };
    var comps = model.components || [];
    layerMoves(comps, depthOf(model, comps)).forEach(function (m) {
      emit({ kind: "move", id: m.id, x: m.x, y: m.y });
    });
    note("graph tidied: nodes placed by dependency depth");
    fitView();
    render();
  }

  function selectEdge(ev, id) {
    ev.stopPropagation();
    state.selected = "conn:" + id;
    state.pending = null;
    render();
  }
  function selectNode(ev, id) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    if (state.pending) return;
    state.selected = id;
    if (state.opts.onSelect) state.opts.onSelect(id);
    render();
  }
  function removeSelected() {
    if (readOnly() || !state.selected) return;
    var id = state.selected;
    state.selected = null;
    if (String(id).indexOf("conn:") === 0) {
      emit({ kind: "remove-connection", id: String(id).slice(5) });
    } else {
      connectionsOf(id).forEach(function (e) { emit({ kind: "remove-connection", id: e.id }); });
      emit({ kind: "remove-component", id: id });
    }
    render();
  }
  function portClick(ev, c, p) {
    ev.stopPropagation();
    if (readOnly()) { note("read-only view: edits are disabled here", true); return; }
    if (state.pending && state.pending.component === c.id && state.pending.port === p.id) {
      state.pending = null; note("port selection cleared"); render(); return;
    }
    if (!state.pending) {
      state.pending = { component: c.id, port: p.id };
      note(portHint(c, p));
      render(); return;
    }
    var from = state.pending;
    state.pending = null;
    var bad = validateConnection(from, { component: c.id, port: p.id });
    if (bad) { note(bad.code + " · " + bad.why, true); render(); return; }
    emit({ kind: "add-connection", from: from, to: { component: c.id, port: p.id } });
    note("connected " + from.component + "." + from.port + " → " + c.id + "." + p.id);
    render();
  }
  function portHint(c, p) {
    var dom = DOMAIN_SHORT[p.domain] || p.domain;
    return "port " + c.id + "." + p.id + " (" + dom + ") selected — click a highlighted compatible port";
  }
  function validateConnection(from, to) {
    if (!U.NexusEditMap || typeof U.NexusEditMap.validate !== "function") return null;
    var diags = U.NexusEditMap.validate(state.model, { kind: "add-connection", from: from, to: to }) || [];
    for (var i = 0; i < diags.length; i++) if (diags[i].severity === "error") return diags[i];
    return null;
  }
  /* A port is a valid target when U.NexusEditMap.validate accepts the pair. */
  function compatible(c, p) {
    if (!state.pending) return false;
    if (state.pending.component === c.id && state.pending.port === p.id) return true;
    return !validateConnection(state.pending, { component: c.id, port: p.id });
  }
  function portClass(p, pending, ok) {
    var blocked = state.pending && !ok && !pending;
    return "nx-port nx-domain-" + p.domain + (pending ? " pend" : "") + (ok && !pending ? " compat" : "") + (blocked ? " blocked" : "");
  }
  function portLabel(p, g, s, pending, ok) {
    var blocked = state.pending && !ok && !pending;
    var short = DOMAIN_SHORT[p.domain] || p.domain;
    var lab = svg("text", { x: s.side === "left" ? s.cx + 12 : s.cx - 12, y: s.cy + 3,
      "text-anchor": s.side === "left" ? "start" : "end",
      class: "nx-port-label" + (pending ? " pend" : "") + (blocked ? " blocked" : "") });
    lab.textContent = (p.label || p.id) + " (" + short + ")";
    g.appendChild(lab);
  }
  function portElement(c, p, g, lay) {
    var s = lay.slot[p.id];
    if (!s) return;
    var pending = state.pending && state.pending.component === c.id && state.pending.port === p.id;
    var ok = compatible(c, p);
    var port = svg("circle", { cx: s.cx, cy: s.cy, r: (pending || (ok && !pending)) ? 7 : 5,
      class: portClass(p, pending, ok), "data-comp": c.id, "data-port": p.id });
    port.appendChild(svg("title")).textContent = p.id + " · " + p.domain + "/" + p.kind + (p.unit ? " · " + p.unit : "");
    port.addEventListener("click", function (ev) { portClick(ev, c, p); });
    g.appendChild(port);
    portLabel(p, g, s, pending, ok);
  }
  function attachDrag(g, c, lay, board) {
    var drag = null;
    g.addEventListener("pointerdown", function (ev) {
      if (readOnly()) return;
      if (ev.button != null && ev.button !== 0) return;
      if (ev.target && ev.target.closest && ev.target.closest(".nx-port")) return;
      var pt = boardPoint(board, ev);
      /* Remember the START of the box: computing the offset from the live
         box made every step add the whole travel again (the node ran ahead of
         the cursor 2.5–5x and the look was a jump). */
      drag = { px: pt.x, py: pt.y, bx: lay.x, by: lay.y, moved: false };
      try { g.setPointerCapture(ev.pointerId); } catch (e) { /* no capture */ }
    });
    g.addEventListener("pointermove", function (ev) {
      if (!drag) return;
      var pt = boardPoint(board, ev);
      if (!drag.moved && Math.abs(pt.x - drag.px) + Math.abs(pt.y - drag.py) < DRAG_PX) return;
      drag.moved = true;
      var nx = Math.min(state.view.x + state.view.w - lay.w, Math.max(state.view.x, drag.bx + (pt.x - drag.px)));
      var ny = Math.min(state.view.y + state.view.h - lay.h, Math.max(state.view.y, drag.by + (pt.y - drag.py)));
      lay.x = nx; lay.y = ny;
      g.setAttribute("transform", "translate(" + nx + "," + ny + ")");
      syncLines(c.id);
    });
    g.addEventListener("pointerup", function () {
      if (!drag) return;
      var moved = drag.moved;
      drag = null;
      if (!moved) return;                       /* a click, not a drag: no move op */
      state.suppressClick = true;
      emit({ kind: "move", id: c.id, x: Math.round(lay.x), y: Math.round(lay.y) });
    });
    g.addEventListener("pointercancel", function () { drag = null; });
  }
  /* Edge endpoints follow the port slot, not the card centre. */
  function syncLines(id) {
    (state.lines || []).forEach(function (rec) {
      if (rec.from !== id && rec.to !== id) return;
      placeEdge(rec);
    });
  }
  function placeEdge(rec) {
    var a = portPoint(rec.from, rec.fromPort), b = portPoint(rec.to, rec.toPort);
    if (!a || !b) return;
    rec.a = a; rec.b = b;
    rec.edge.setAttribute("d", curve(a, b));
    if (rec.badge) {
      rec.badge.setAttribute("x", (a.x + b.x) / 2);
      rec.badge.setAttribute("y", (a.y + b.y) / 2 - 4);
    }
  }
  function edgeMid(rec) {
    return rec && rec.a && rec.b ? { x: (rec.a.x + rec.b.x) / 2, y: (rec.a.y + rec.b.y) / 2 } : { x: 0, y: 0 };
  }
  function curve(a, b) {
    var dx = Math.abs(b.x - a.x), mx = Math.max(30, dx / 2);
    var c1 = a.x + (b.x >= a.x ? mx : -mx), c2 = b.x - (b.x >= a.x ? mx : -mx);
    return "M" + a.x + " " + a.y + " C" + c1 + " " + a.y + " " + c2 + " " + b.y + " " + b.x + " " + b.y;
  }
  function loadClass(frac) {
    if (frac == null || !isFinite(frac)) return "";
    if (frac > 0.95) return " nx-over";
    if (frac >= 0.7) return " nx-warn";
    return " nx-ok";
  }
  function buildHead() {
    var head = el("div", "nx-embed-head");
    head.appendChild(el("span", "wb-eyebrow", "Nexus editor · typed ports → journal"));
    var nt = state.note || { text: defaultNote(), bad: false };
    head.appendChild(el("span", "nx-embed-note" + (nt.bad ? " bad" : ""), nt.text));
    return head;
  }
  function buildTools() {
    var bar = el("div", "nx-embed-tools");
    [["Tidy graph", "tidy"], ["+", "zoom-in"], ["−", "zoom-out"], ["Fit", "zoom-fit"]].forEach(function (x) {
      var b = el("button", "wb-btn ghost", x[0]);
      b.type = "button"; b.setAttribute("data-nx-tool", x[1]); b.disabled = readOnly() && x[1] === "tidy";
      if (x[1] === "tidy") b.setAttribute("data-action", "tidy-graph");
      b.addEventListener("click", function () {
        if (x[1] === "tidy") tidy();
        else if (x[1] === "zoom-in") zoomBy(0.8);
        else if (x[1] === "zoom-out") zoomBy(1.25);
        else { fitView(); render(); }
      });
      bar.appendChild(b);
    });
    return bar;
  }
  function buildPalette(model) {
    var palette = el("div", "nx-embed-palette");
    (state.opts.palette || []).forEach(function (type) {
      var b = el("button", "wb-btn ghost", type);
      b.type = "button"; b.setAttribute("data-nx-type", type); b.disabled = readOnly();
      b.addEventListener("click", function () {
        emit({ kind: "add-component", type: type,
          x: 40 + (model.components.length % 4) * 210, y: 40 + Math.floor(model.components.length / 4) * 150 });
      });
      palette.appendChild(b);
    });
    return palette;
  }
  function buildNode(c, i, index, board) {
    var lay = nodeLayout(c, i);
    index[c.id] = lay;
    var type = (U.NexusOntology && U.NexusOntology.types && U.NexusOntology.types[c.type]) || { label: c.type, color: "#2563eb" };
    var dom = (lay.ports[0] && lay.ports[0].domain) || "electrical";
    var accent = domainColor(dom);
    var g = svg("g", { class: "nx-node", "data-comp": c.id, "data-type": c.type,
      transform: "translate(" + lay.x + "," + lay.y + ")", tabindex: "0" });
    g.appendChild(svg("rect", { width: lay.w, height: lay.h, rx: 8,
      class: "nx-node-box" + (state.selected === c.id ? " sel" : "") }));
    g.appendChild(svg("rect", { width: lay.w, height: HEAD_H, rx: 8, class: "nx-node-head-band",
      "data-accent": accent, style: "fill:" + accent + ";opacity:.9" }));
    var title = svg("text", { x: 10, y: 15, class: "nx-node-title" });
    title.textContent = (c.label || c.id).slice(0, 18);
    g.appendChild(title);
    var sub = svg("text", { x: 10, y: HEAD_H + 11, class: "nx-node-type" });
    sub.textContent = (c.type + " · " + c.id).slice(0, 24);
    g.appendChild(sub);
    lay.params.forEach(function (line, pi) {
      var t = svg("text", { x: 10, y: HEAD_H + 23 + pi * PARAM_LINE, class: "nx-node-param" });
      t.textContent = line.slice(0, 26);
      g.appendChild(t);
    });
    lay.ports.forEach(function (p) { portElement(c, p, g, lay); });
    g.addEventListener("click", function (ev) {
      if (state.suppressClick) { state.suppressClick = false; return; }
      selectNode(ev, c.id);
    });
    if (!readOnly()) attachDrag(g, c, lay, board);
    return g;
  }
  function buildEdges(board, index) {
    var lines = [];
    var loads = state.opts.loads || {};
    (state.model.connections || []).forEach(function (c) {
      if (!c.from || !c.to || !index[c.from.component] || !index[c.to.component]) return;
      var sel = state.selected === "conn:" + c.id;
      var frac = loads[c.id] != null ? Number(loads[c.id]) : null;
      var cls = "nx-edge nx-domain-" + (c.domain || "electrical") + (sel ? " sel" : "") + loadClass(frac);
      var edge = svg("path", { class: cls, "data-conn": c.id, "data-domain": c.domain || "electrical" });
      edge.appendChild(svg("title")).textContent = c.id + " · " + (c.domain || "") + " · " + (c.kind || "flow")
        + (frac != null ? " · load " + Math.round(frac * 100) + "%" : "");
      edge.addEventListener("click", function (ev) { selectEdge(ev, c.id); });
      var rec = { edge: edge, id: c.id, from: c.from.component, fromPort: c.from.port,
        to: c.to.component, toPort: c.to.port };
      placeEdge(rec);
      if (frac != null && frac > 0.95) {
        var mid = edgeMid(rec);
        var badge = svg("text", { class: "nx-edge-badge nx-badge-over", "text-anchor": "middle",
          x: mid.x, y: mid.y - 4 });
        badge.textContent = Math.round(frac * 100) + "%";
        rec.badge = badge;
        board.appendChild(badge);
      }
      lines.push(rec);
      board.appendChild(edge);
    });
    return lines;
  }
  function buildActions() {
    var bar = el("div", "nx-embed-actions");
    var model = state.model || { components: [] };
    if (state.selected && model.components.some(function (c) { return c.id === state.selected; })) {
      var rm = el("button", "wb-btn ghost", "Remove " + state.selected);
      rm.type = "button"; rm.disabled = readOnly();
      rm.addEventListener("click", function () { var id = state.selected; state.selected = null;
        connectionsOf(id).forEach(function (e) { emit({ kind: "remove-connection", id: e.id }); });
        emit({ kind: "remove-component", id: id }); render(); });
      bar.appendChild(rm);
    }
    if (state.selected && String(state.selected).indexOf("conn:") === 0) {
      var cid = String(state.selected).slice(5);
      var rmConn = el("button", "wb-btn ghost", "Remove connection");
      rmConn.type = "button"; rmConn.disabled = readOnly();
      rmConn.addEventListener("click", function () { state.selected = null; emit({ kind: "remove-connection", id: cid }); render(); });
      bar.appendChild(rmConn);
    }
    return bar;
  }
  function attachRubber(board) {
    var a = portPoint(state.pending.component, state.pending.port);
    if (!a) return;
    var line = svg("line", { x1: a.x, y1: a.y, x2: a.x, y2: a.y, class: "nx-rubber" });
    board.appendChild(line);
    board.addEventListener("pointermove", function (ev) {
      var pt = boardPoint(board, ev);
      line.setAttribute("x2", pt.x); line.setAttribute("y2", pt.y);
    });
  }

  function render() {
    if (!state.container) return;
    var model = state.model || { components: [], connections: [] };
    clear(state.container);
    state.container.appendChild(buildHead());
    state.container.appendChild(buildTools());
    state.container.appendChild(buildPalette(model));
    var v = state.view;
    var board = svg("svg", { viewBox: v.x + " " + v.y + " " + v.w + " " + v.h,
      class: "nx-embed-board", role: "img", "aria-label": "Nexus model canvas", tabindex: "0" });
    board.appendChild(svg("rect", { x: v.x, y: v.y, width: v.w, height: v.h, fill: "transparent", class: "nx-board-bg" }));
    board.addEventListener("click", function () { state.selected = null; state.pending = null; render(); });
    var index = {};
    state.layouts = index;
    var nodes = model.components.map(function (c, i) { return buildNode(c, i, index, board); });
    /* edges under the cards: a cubic path over a port stole the click */
    var edgeLayer = svg("g", { class: "nx-edge-layer" });
    state.lines = buildEdges(edgeLayer, index);
    board.appendChild(edgeLayer);
    nodes.forEach(function (g) { board.appendChild(g); });
    if (state.pending) attachRubber(board);
    state.container.appendChild(board);
    state.container.appendChild(buildActions());
    board.addEventListener("keydown", function (ev) {
      if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); removeSelected(); }
      else if (ev.key === "Escape") { state.pending = null; state.selected = null; render(); }
    });
    board.addEventListener("wheel", function (ev) {
      if (!ev.ctrlKey && !ev.metaKey) return;
      ev.preventDefault(); zoomBy(ev.deltaY < 0 ? 0.9 : 1.1);
    }, { passive: false });
  }

  function mount(container, opts) {
    if (!container) return null;
    state.container = container; state.opts = Object.assign({ readOnly: false, presentation: {}, palette: [], loads: {} }, opts || {});
    state.model = state.opts.getModel ? state.opts.getModel() : null;
    state.mounted = true; state.pending = null; state.selected = null; state.note = null;
    container.classList.add("nx-embed");
    fitView();
    render();
    return { setModel: setModel, setSelected: setSelected, setReadOnly: setReadOnly, setLoads: setLoads,
      destroy: destroy, render: render, tidy: tidy };
  }
  /* The presentation map is rebuilt by every materialization. Keeping the one
     captured at mount is why a dragged node snapped back to the grid: the move
     was journalled correctly and then ignored on the next render. */
  function setModel(ir, presentation) {
    state.model = ir;
    if (presentation) state.opts.presentation = presentation;
    if (state.mounted) { fitView(); render(); }
  }
  /* Netcongestie overlay: connection id -> load fraction (0..1+, >0.95 is red). */
  function setLoads(loads) {
    state.opts.loads = loads || {};
    if (state.mounted) render();
  }
  function setSelected(id) { state.selected = id || null; if (state.mounted) render(); }
  function setReadOnly(flag) { if (!state.opts) return; state.opts.readOnly = !!flag; if (state.mounted) render(); }
  function destroy() { if (state.container) clear(state.container); state.container = null; state.opts = null; state.model = null; state.mounted = false; }
  U.NexusEmbed = { mount: mount, setModel: setModel, setReadOnly: setReadOnly, setLoads: setLoads, destroy: destroy };
  U.NexusEditor = { mount: mount, setModel: setModel, setSelected: setSelected, setReadOnly: setReadOnly,
    setLoads: setLoads, destroy: destroy };
})(typeof window !== "undefined" ? window : globalThis);

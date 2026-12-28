/* Mountable Nexus editor (v31 §3.1; v32.4 interactive engine).

   Renders a materialized Nexus model into any container and reports edits. It
   never touches the journal: every gesture becomes an editEvent, the shell maps
   it through U.NexusEditMap and appends the op. That keeps the adapter contract
   testable and stops a UI gesture from mutating the IR directly.

   v32.4: the canvas is an editor, not a picture. A node drags by its header
   (travel under 3px is a select, never a `move` op), ports connect with two
   clicks and a rubber-band line, a rejected connection shows its reason, edges
   select and can be removed, Delete removes the selection, removing a component
   emits its connection removals first (no dangling line is left behind), and
   Tidy / zoom sit on the panel. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var doc = global.document;
  var NS = "http://www.w3.org/2000/svg";
  var DRAG_PX = 3, NODE_W = 150, NODE_H = 62;
  var VIEW_W = 820, VIEW_H = 460;
  var state = { container: null, opts: null, model: null, pending: null, selected: null,
    mounted: false, view: { x: 0, y: 0, w: VIEW_W, h: VIEW_H }, drag: null, note: null };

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
  function boardPoint(board, ev) {
    var m = board.getScreenCTM && board.getScreenCTM();
    if (m && m.inverse) {
      var pt = board.createSVGPoint();
      pt.x = ev.clientX; pt.y = ev.clientY;
      var u = pt.matrixTransform(m.inverse());
      return { x: u.x, y: u.y };
    }
    var r = board.getBoundingClientRect(), k = VIEW_W / (r.width || 1);
    return { x: (ev.clientX - r.left) * k, y: (ev.clientY - r.top) * k };
  }
  function componentBox(c, i) {
    var p = pos(c.id);
    return { x: p ? p.x : 40 + (i % 4) * 190, y: p ? p.y : 40 + Math.floor(i / 4) * 130 };
  }
  function readOnly() { return !!(state.opts && state.opts.readOnly); }
  function emit(event) {
    if (readOnly()) { note("read-only view: edits are disabled here", true); return; }
    if (state.opts.onEdit) state.opts.onEdit(event);
  }
  /* The note is state, not a DOM write: render() rebuilds the header, and a
     message written into the old node vanished on the very next render. */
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
  function fitView() {
    var model = state.model || { components: [] };
    var boxes = (model.components || []).map(function (c, i) { return componentBox(c, i); });
    if (!boxes.length) { state.view = { x: 0, y: 0, w: VIEW_W, h: VIEW_H }; return; }
    var minX = Math.min.apply(null, boxes.map(function (b) { return b.x; }));
    var minY = Math.min.apply(null, boxes.map(function (b) { return b.y; }));
    var maxX = Math.max.apply(null, boxes.map(function (b) { return b.x + NODE_W; }));
    var maxY = Math.max.apply(null, boxes.map(function (b) { return b.y + NODE_H + 16; }));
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
    var rows = Math.max(1, Math.floor((VIEW_H - 20) / (NODE_H + 24)));
    var col = 0;
    Object.keys(layers).map(Number).sort(function (a, b) { return a - b; }).forEach(function (d, li) {
      if (li > 0) col++;
      layers[d].forEach(function (c, i) {
        if (i > 0 && i % rows === 0) col++;
        moves.push({ id: c.id, x: Math.round(20 + col * (NODE_W + 40)),
          y: Math.round(20 + (i % rows) * (NODE_H + 24)) });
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
      note("port " + c.id + "." + p.id + " selected — click a matching port (same domain)");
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
  function validateConnection(from, to) {
    if (!U.NexusEditMap || typeof U.NexusEditMap.validate !== "function") return null;
    var diags = U.NexusEditMap.validate(state.model, { kind: "add-connection", from: from, to: to }) || [];
    for (var i = 0; i < diags.length; i++) if (diags[i].severity === "error") return diags[i];
    return null;
  }
  function compatible(c, p) {
    if (!state.pending) return false;
    if (state.pending.component === c.id && state.pending.port === p.id) return true;
    var a = portOf(state.model.components.filter(function (x) { return x.id === state.pending.component; })[0], state.pending.port);
    return !!(a && a.domain === p.domain);
  }
  function portCircle(c, p, g, pi) {
    var pending = state.pending && state.pending.component === c.id && state.pending.port === p.id;
    var ok = compatible(c, p);
    var cls = "nx-port" + (pending ? " pend" : "") + (ok && !pending ? " compat" : "");
    var port = svg("circle", { cx: 14 + pi * 24, cy: 48, r: 6, class: cls, "data-comp": c.id, "data-port": p.id });
    port.appendChild(svg("title")).textContent = p.id + " · " + p.domain + "/" + p.kind + (p.unit ? " · " + p.unit : "");
    port.addEventListener("click", function (ev) { portClick(ev, c, p); });
    g.appendChild(port);
  }
  function attachDrag(g, c, box, board) {
    var drag = null;
    g.addEventListener("pointerdown", function (ev) {
      if (readOnly()) return;
      if (ev.button != null && ev.button !== 0) return;
      if (ev.target && ev.target.closest && ev.target.closest(".nx-port")) return;
      var pt = boardPoint(board, ev);
      drag = { x: pt.x, y: pt.y, moved: false };
      try { g.setPointerCapture(ev.pointerId); } catch (e) { /* no capture */ }
    });
    g.addEventListener("pointermove", function (ev) {
      if (!drag) return;
      var pt = boardPoint(board, ev);
      if (!drag.moved && Math.abs(pt.x - drag.x) + Math.abs(pt.y - drag.y) < DRAG_PX) return;
      drag.moved = true;
      var nx = Math.min(state.view.x + state.view.w - NODE_W, Math.max(state.view.x, pt.x - (drag.x - box.x)));
      var ny = Math.min(state.view.y + state.view.h - NODE_H, Math.max(state.view.y, pt.y - (drag.y - box.y)));
      box.x = nx; box.y = ny;
      g.setAttribute("transform", "translate(" + nx + "," + ny + ")");
      syncLines(c.id);
    });
    g.addEventListener("pointerup", function () {
      if (!drag) return;
      var moved = drag.moved;
      drag = null;
      if (!moved) return;                       /* a click, not a drag: no move op */
      state.suppressClick = true;
      emit({ kind: "move", id: c.id, x: Math.round(box.x), y: Math.round(box.y) });
    });
    g.addEventListener("pointercancel", function () { drag = null; });
  }
  function syncLines(id) {
    (state.lines || []).forEach(function (rec) {
      if (rec.from !== id && rec.to !== id) return;
      var a = state.boxes[rec.from], b = state.boxes[rec.to];
      if (!a || !b) return;
      rec.line.setAttribute("x1", a.x + NODE_W / 2); rec.line.setAttribute("y1", a.y + 48);
      rec.line.setAttribute("x2", b.x + NODE_W / 2); rec.line.setAttribute("y2", b.y + 48);
    });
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
          x: 40 + (model.components.length % 4) * 190, y: 40 + Math.floor(model.components.length / 4) * 130 });
      });
      palette.appendChild(b);
    });
    return palette;
  }
  function buildNode(c, i, index, board) {
    var box = componentBox(c, i);
    index[c.id] = box;
    var g = svg("g", { class: "nx-node", "data-comp": c.id,
      transform: "translate(" + box.x + "," + box.y + ")", tabindex: "0" });
    g.appendChild(svg("rect", { width: NODE_W, height: NODE_H, rx: 8,
      class: "nx-node-box" + (state.selected === c.id ? " sel" : "") }));
    var label = svg("text", { x: 10, y: 22, class: "nx-node-label" });
    label.textContent = c.id + " · " + c.type;
    g.appendChild(label);
    var ports = U.NexusOntology ? U.NexusOntology.portsOf(c) : [];
    ports.slice(0, 6).forEach(function (p, pi) { portCircle(c, p, g, pi); });
    g.addEventListener("click", function (ev) {
      if (state.suppressClick) { state.suppressClick = false; return; }
      selectNode(ev, c.id);
    });
    if (!readOnly()) attachDrag(g, c, box, board);
    return g;
  }
  function buildEdges(board, index) {
    var lines = [];
    (state.model.connections || []).forEach(function (c) {
      var a = index[c.from && c.from.component], b = index[c.to && c.to.component];
      if (!a || !b) return;
      var sel = state.selected === "conn:" + c.id;
      var line = svg("line", { x1: a.x + NODE_W / 2, y1: a.y + 48, x2: b.x + NODE_W / 2, y2: b.y + 48,
        class: "nx-edge" + (sel ? " sel" : "") });
      line.appendChild(svg("title")).textContent = c.id + " · " + (c.domain || "") + " · " + (c.kind || "flow");
      line.addEventListener("click", function (ev) { selectEdge(ev, c.id); });
      lines.push({ line: line, from: c.from.component, to: c.to.component });
      board.appendChild(line);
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
  function attachRubber(board, index) {
    var box = index[state.pending.component];
    if (!box) return;
    var line = svg("line", { x1: box.x + NODE_W / 2, y1: box.y + 48, x2: box.x + NODE_W / 2, y2: box.y + 48,
      class: "nx-edge nx-rubber" });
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
    var opts = state.opts;
    state.container.appendChild(buildHead());
    state.container.appendChild(buildTools());
    state.container.appendChild(buildPalette(model));
    var v = state.view;
    var board = svg("svg", { viewBox: v.x + " " + v.y + " " + v.w + " " + v.h,
      class: "nx-embed-board", role: "img", "aria-label": "Nexus model canvas", tabindex: "0" });
    board.appendChild(svg("rect", { x: v.x, y: v.y, width: v.w, height: v.h, fill: "transparent",
      class: "nx-board-bg" }));
    board.addEventListener("click", function () { state.selected = null; state.pending = null; render(); });
    var index = {};
    state.boxes = index;
    model.components.forEach(function (c, i) { board.appendChild(buildNode(c, i, index, board)); });
    state.lines = buildEdges(board, index);
    /* Rubber-band line from the pending port to the cursor: without it the
       "click a matching port" note was the only hint that a port was armed. */
    if (state.pending) attachRubber(board, index);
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
    state.container = container; state.opts = Object.assign({ readOnly: false, presentation: {}, palette: [] }, opts || {});
    state.model = state.opts.getModel ? state.opts.getModel() : null;
    state.mounted = true; state.pending = null; state.selected = null; state.note = null;
    container.classList.add("nx-embed");
    fitView();
    render();
    return { setModel: setModel, setSelected: setSelected, setReadOnly: setReadOnly, destroy: destroy, render: render, tidy: tidy };
  }
  /* The presentation map is rebuilt by every materialization. Keeping the one
     captured at mount is why a dragged node snapped back to the grid: the move
     was journalled correctly and then ignored on the next render. */
  function setModel(ir, presentation) {
    state.model = ir;
    if (presentation) state.opts.presentation = presentation;
    if (state.mounted) { fitView(); render(); }
  }
  function setSelected(id) { state.selected = id || null; if (state.mounted) render(); }
  function setReadOnly(flag) { if (!state.opts) return; state.opts.readOnly = !!flag; if (state.mounted) render(); }
  function destroy() { if (state.container) clear(state.container); state.container = null; state.opts = null; state.model = null; state.mounted = false; }
  U.NexusEmbed = { mount: mount, setModel: setModel, setReadOnly: setReadOnly, destroy: destroy };
  U.NexusEditor = { mount: mount, setModel: setModel, setSelected: setSelected, setReadOnly: setReadOnly, destroy: destroy };
})(typeof window !== "undefined" ? window : globalThis);

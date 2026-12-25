/* Mountable Nexus editor (v31 §3.1).
   Renders a materialized Nexus model into any container and reports edits. It
   never touches the journal: every gesture becomes an editEvent, the shell maps
   it through U.NexusEditMap and appends the op. That keeps the adapter contract
   testable and stops a UI gesture from mutating the IR directly. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var doc = global.document;
  var NS = "http://www.w3.org/2000/svg";
  var state = { container: null, opts: null, model: null, pending: null, selected: null, mounted: false };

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
  /* The board is an 820×460 viewBox stretched to 100% width, so a client pixel
     is not a board unit. Dragging with raw clientX made the node jump away from
     the cursor by the scale factor, and stored that wrong number in the journal. */
  function boardPoint(board, ev) {
    var m = board.getScreenCTM && board.getScreenCTM();
    if (m && m.inverse) {
      var pt = board.createSVGPoint();
      pt.x = ev.clientX; pt.y = ev.clientY;
      var u = pt.matrixTransform(m.inverse());
      return { x: u.x, y: u.y };
    }
    var r = board.getBoundingClientRect(), k = r.width ? 820 / r.width : 1;
    return { x: (ev.clientX - r.left) * k, y: (ev.clientY - r.top) * k };
  }
  function componentBox(c, i) {
    var p = pos(c.id);
    return { x: p ? p.x : 40 + (i % 4) * 190, y: p ? p.y : 40 + Math.floor(i / 4) * 130 };
  }
  function emit(event) {
    if (state.opts.readOnly) { note("read-only view: edits are disabled here", true); return; }
    if (state.opts.onEdit) state.opts.onEdit(event);
  }
  function note(text, bad) {
    var n = state.container && state.container.querySelector(".nx-embed-note");
    if (!n) return;
    n.textContent = text;
    n.className = "nx-embed-note" + (bad ? " bad" : "");
  }

  function render() {
    if (!state.container) return;
    var model = state.model || { components: [], connections: [] };
    clear(state.container);
    var head = el("div", "nx-embed-head");
    head.appendChild(el("span", "wb-eyebrow", "Nexus editor · typed ports → journal"));
    var noteEl = el("span", "nx-embed-note", state.opts.readOnly ? "read-only" : "click a palette type, then two ports to connect");
    head.appendChild(noteEl);
    state.container.appendChild(head);

    var palette = el("div", "nx-embed-palette");
    (state.opts.palette || []).forEach(function (type) {
      var b = el("button", "wb-btn ghost", type);
      b.type = "button"; b.setAttribute("data-nx-type", type); b.disabled = !!state.opts.readOnly;
      b.addEventListener("click", function () {
        emit({ kind: "add-component", type: type, x: 40 + (model.components.length % 4) * 190, y: 40 + Math.floor(model.components.length / 4) * 130 });
      });
      palette.appendChild(b);
    });
    state.container.appendChild(palette);

    var board = svg("svg", { viewBox: "0 0 820 460", class: "nx-embed-board", role: "img", "aria-label": "Nexus model canvas" });
    board.appendChild(svg("rect", { x: 0, y: 0, width: 820, height: 460, fill: "transparent" }));
    var index = {};
    var lines = [];
    function syncLines(id) {
      lines.forEach(function (rec) {
        if (rec.from !== id && rec.to !== id) return;
        var a = index[rec.from], b = index[rec.to];
        if (!a || !b) return;
        rec.line.setAttribute("x1", a.x + 75); rec.line.setAttribute("y1", a.y + 48);
        rec.line.setAttribute("x2", b.x + 75); rec.line.setAttribute("y2", b.y + 48);
      });
    }
    model.components.forEach(function (c, i) {
      var box = componentBox(c, i);
      index[c.id] = box;
      var g = svg("g", { class: "nx-node", "data-comp": c.id, transform: "translate(" + box.x + "," + box.y + ")", tabindex: "0" });
      g.appendChild(svg("rect", { width: 150, height: 62, rx: 8, class: "nx-node-box" + (state.selected === c.id ? " sel" : "") }));
      var label = svg("text", { x: 10, y: 22, class: "nx-node-label" });
      label.textContent = c.id + " · " + c.type;
      g.appendChild(label);
      var ports = U.NexusOntology ? U.NexusOntology.portsOf(c) : [];
      ports.slice(0, 6).forEach(function (p, pi) {
        var cx = 14 + pi * 24;
        var port = svg("circle", { cx: cx, cy: 48, r: 6, class: "nx-port" + (state.pending && state.pending.component === c.id && state.pending.port === p.id ? " pend" : ""), "data-comp": c.id, "data-port": p.id });
        port.appendChild(svg("title")).textContent = p.id + " · " + p.domain + "/" + p.kind + (p.unit ? " · " + p.unit : "");
        port.addEventListener("click", function (ev) {
          ev.stopPropagation();
          if (state.opts.readOnly) return;
          if (!state.pending) { state.pending = { component: c.id, port: p.id }; note("port " + c.id + "." + p.id + " selected — click the target port"); render(); return; }
          if (state.pending.component === c.id && state.pending.port === p.id) { state.pending = null; render(); return; }
          var from = state.pending; state.pending = null;
          emit({ kind: "add-connection", from: from, to: { component: c.id, port: p.id } });
        });
        g.appendChild(port);
      });
      g.addEventListener("click", function () {
        state.selected = c.id;
        if (state.opts.onSelect) state.opts.onSelect(c.id);
        render();
      });
      if (!state.opts.readOnly) {
        var drag = { on: false, dx: 0, dy: 0 };
        g.addEventListener("pointerdown", function (ev) {
          if (ev.button != null && ev.button !== 0) return;
          var pt = boardPoint(board, ev);
          drag.on = true; drag.dx = pt.x - box.x; drag.dy = pt.y - box.y;
          g.classList.add("dragging");
          try { g.setPointerCapture(ev.pointerId); } catch (e) {}
          ev.preventDefault();
        });
        g.addEventListener("pointermove", function (ev) {
          if (!drag.on) return;
          var pt = boardPoint(board, ev);
          var nx = Math.min(820 - 150, Math.max(0, pt.x - drag.dx));
          var ny = Math.min(460 - 62, Math.max(0, pt.y - drag.dy));
          g.setAttribute("transform", "translate(" + nx + "," + ny + ")");
          box.x = nx; box.y = ny;
          /* A node that moves must take its edges with it; without this the
             lines stayed where they were drawn until the next full render. */
          syncLines(c.id);
        });
        g.addEventListener("pointerup", function () {
          if (!drag.on) return; drag.on = false;
          g.classList.remove("dragging");
          emit({ kind: "move", id: c.id, x: Math.round(box.x), y: Math.round(box.y) });
        });
        g.addEventListener("pointercancel", function () { drag.on = false; g.classList.remove("dragging"); });
      }
      board.appendChild(g);
    });
    (model.connections || []).forEach(function (c) {
      var a = index[c.from && c.from.component], b = index[c.to && c.to.component];
      if (!a || !b) return;
      var line = svg("line", { x1: a.x + 75, y1: a.y + 48, x2: b.x + 75, y2: b.y + 48, class: "nx-edge" });
      line.appendChild(svg("title")).textContent = c.id + " · " + (c.domain || "") + " · " + (c.kind || "flow");
      line.addEventListener("click", function (ev) { ev.stopPropagation(); state.selected = "conn:" + c.id; render(); });
      lines.push({ line: line, from: c.from.component, to: c.to.component });
      board.appendChild(line);
    });
    state.container.appendChild(board);

    var bar = el("div", "nx-embed-actions");
    if (state.selected && model.components.some(function (c) { return c.id === state.selected; })) {
      var rm = el("button", "wb-btn ghost", "Remove " + state.selected);
      rm.type = "button"; rm.disabled = !!state.opts.readOnly;
      rm.addEventListener("click", function () { var id = state.selected; state.selected = null; emit({ kind: "remove-component", id: id }); });
      bar.appendChild(rm);
    }
    if (state.selected && String(state.selected).indexOf("conn:") === 0) {
      var cid = String(state.selected).slice(5);
      var rmConn = el("button", "wb-btn ghost", "Remove connection");
      rmConn.type = "button"; rmConn.disabled = !!state.opts.readOnly;
      rmConn.addEventListener("click", function () { state.selected = null; emit({ kind: "remove-connection", id: cid }); });
      bar.appendChild(rmConn);
    }
    state.container.appendChild(bar);
  }

  function mount(container, opts) {
    if (!container) return null;
    state.container = container; state.opts = Object.assign({ readOnly: false, presentation: {}, palette: [] }, opts || {});
    state.model = state.opts.getModel ? state.opts.getModel() : null;
    state.mounted = true;
    container.classList.add("nx-embed");
    render();
    return { setModel: setModel, setSelected: setSelected, setReadOnly: setReadOnly, destroy: destroy, render: render };
  }
  /* The presentation map is rebuilt by every materialization. Keeping the one
     captured at mount is why a dragged node snapped back to the grid: the move
     was journalled correctly and then ignored on the next render. */
  function setModel(ir, presentation) {
    state.model = ir;
    if (presentation) state.opts.presentation = presentation;
    if (state.mounted) render();
  }
  function setSelected(id) { state.selected = id || null; if (state.mounted) render(); }
  function setReadOnly(flag) { if (!state.opts) return; state.opts.readOnly = !!flag; if (state.mounted) render(); }
  function destroy() { if (state.container) clear(state.container); state.container = null; state.opts = null; state.model = null; state.mounted = false; }

  U.NexusEmbed = { mount: mount, setModel: setModel, setReadOnly: setReadOnly, destroy: destroy };
  U.NexusEditor = { mount: mount, setModel: setModel, setSelected: setSelected, setReadOnly: setReadOnly, destroy: destroy };
})(typeof window !== "undefined" ? window : globalThis);
